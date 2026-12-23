/**
 * ローリングシャッターの描画のシェーダ（GLSL ES 3.00）。画素ごとに読み出す行 s を決め、その行の露光の間
 * [t0 + s·Tr, t0 + s·Tr + Te] を uK 個の時刻に分けて、それぞれの時刻の題材を描いて平均する。
 * 走査のスロー再生では、まだ読み出していない行（s > uCut）に今の様子を暗く描く。
 * uTex0 は背景、uTex1〜4 は題材の絵、uTex5 は手前の絵。立体を焼いて作る（art.ts）。どれも下の行が先
 */
import { parseRgb } from '@lib/gfx/color';
import { G, GOLF, GOLF_BALL0, HELI, MOTO, MOTO_W, PROP_R } from './motion';

/** 題材の番号（uS） */
export const SUBJECT_ID = { prop: 0, train: 1, car: 2, golf: 3, moto: 4, heli: 5 } as const;

export const VERT = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const f = (v: number): string => {
  const s = Number(v.toFixed(6)).toString();
  return s.includes('.') || s.includes('e') ? s : `${s}.0`;
};
const v2 = (p: readonly number[]): string => `vec2(${f(p[0])}, ${f(p[1])})`;
const col = (hex: string): string => {
  const [r, g, b] = parseRgb(hex);
  return `lin(vec3(${f(r / 255)}, ${f(g / 255)}, ${f(b / 255)}))`;
};

const GOLF_GLSL = `/* ---------- ゴルフ ---------- */
float logi(float x) { return 1.0 / (1.0 + exp(-x)); }
vec2 golfAng(float tau) {
  float pa = -PI/2.0 + 2.4*tanh(tau/0.2);
  return vec2(pa, pa - 1.7*logi(-(tau + 0.035)/0.03) + 1.1*logi((tau - 0.06)/0.05));
}
/* 太さの変わる丸い棒を重ねる。面の向きを丸みから決めて照らす */
vec3 rod(vec3 c, vec2 m, vec2 a, vec2 b, float ra, float rb, vec3 k, float gloss) {
  vec2 ba = b - a, pa = m - a;
  float h = clamp(dot(pa, ba)/dot(ba, ba), 0.0, 1.0), r = mix(ra, rb, h);
  vec2 e = pa - ba*h;
  float l = length(e), al = fill(l - r);
  if (al <= 0.0) return c;
  float u = min(l/r, 1.0);
  vec3 n = vec3(l > 1e-5 ? e/l*u : vec2(0.0), sqrt(1.0 - u*u));
  return mix(c, lit(n, k, gloss), al);
}
/* 腕や袖の 1 本。面の向きは軸に直角な向きだけで決め、ひじで明るさが途切れないようにする。cut は先を平らに切るか */
vec3 limb(vec3 c, vec2 m, vec2 a, vec2 b, float ra, float rb, vec3 k, bool cut) {
  vec2 ba = b - a, pa = m - a;
  float L = length(ba);
  vec2 d = ba/L;
  float s = dot(pa, d), h = clamp(s/L, 0.0, 1.0), r = mix(ra, rb, h);
  float al = fill(length(pa - ba*h) - r);
  if (cut) al *= fill(s - L);
  if (al <= 0.0) return c;
  float u = clamp(dot(pa, vec2(-d.y, d.x))/r, -1.0, 1.0);
  return mix(c, lit(vec3(u*vec2(-d.y, d.x), sqrt(1.0 - u*u)), k, 0.015), al);
}
/* 肩から手への腕（袖と肌）。手が肩に近いときは、ひじを曲げる */
vec3 arm(vec3 c, vec2 m, vec2 s, vec2 h) {
  vec2 d = h - s;
  float D = length(d);
  d /= D;
  float bend = sqrt(max(0.0, 0.0812 - 0.25*D*D));
  // ひじは下へ向ける。手が真下を通るときは手前へ突き出すので、曲がりが見えない
  vec2 e = 0.5*(s + h) + bend*vec2(d.y, -d.x)*clamp(d.x*2.2, -1.0, 1.0);
  float q = 0.62;
  vec2 cuff = mix(s, e, q);
  vec3 sk = ${col('#d9a27c')}, sh = ${col('#b92a24')};
  c = limb(c, m, s, e, 0.046, 0.038, sk, false);
  c = limb(c, m, e, h, 0.038, 0.026, sk, false);
  // 肩は胴へ少し入れて、つなぎ目を隠す
  s += vec2(-sign(s.x)*0.02, -0.012);
  // 袖口の影
  c *= 1.0 - 0.35*fill(length(m - cuff) - 0.05)*step(0.0, dot(m - cuff, e - s));
  c = limb(c, m, s, cuff, 0.066, 0.058, sh, true);
  return c;
}
vec3 club(vec3 c, vec2 m, vec2 H, vec2 dir) {
  vec2 E = H + ${f(GOLF.lc)}*dir;
  c = rod(c, m, H + 0.17*dir, E - 0.022*dir, 0.0075, 0.0058, lin(vec3(0.42, 0.45, 0.49)), 0.62);
  c = rod(c, m, H - 0.05*dir, H + 0.2*dir, 0.0145, 0.0105, lin(vec3(0.09, 0.09, 0.10)), 0.02);
  // ヘッド: 丸い金属の胴と、球に当たる平らな面
  vec2 n = vec2(-dir.y, dir.x);
  vec2 q = vec2(dot(m - E, dir) - 0.012, dot(m - E, n) + 0.026);
  vec2 g = q / vec2(0.037, 0.056);
  float l = length(g), e = (l - 1.0)*0.037;
  float al = fill(e)*(1.0 - smoothstep(0.0, PX, q.y - 0.030));
  float u = min(l, 1.0);
  vec2 gd = (dir*g.x + n*g.y);
  vec3 N = normalize(vec3(gd*u, sqrt(max(0.02, 1.0 - u*u))));
  vec3 hc = lit(N, lin(vec3(0.16, 0.17, 0.20)), 0.12);
  hc = mix(hc, lin(vec3(0.30, 0.31, 0.34)), smoothstep(0.022 - PX, 0.022 + PX, q.y));
  return mix(c, hc, al);
}
vec3 ball(vec3 c, vec2 m, vec2 p, float r) {
  vec2 e = (m - p)/r;
  float l = length(e), u = min(l, 1.0);
  return mix(c, lit(vec3(e/max(l, 1e-4)*u, sqrt(1.0 - u*u)), vec3(0.92), 0.04), fill((l - 1.0)*r));
}
vec3 golf(vec2 m, float t, vec3 bg) {
  float tau = t * uP.x;
  vec2 A = golfAng(tau);
  vec2 H = ${v2(GOLF.pivot)} + ${f(GOLF.la)}*vec2(cos(A.x), sin(A.x));
  vec2 dir = vec2(cos(A.y), sin(A.y));
  vec3 c = bg;
  bool behind = tau < -0.12;
  if (behind) c = club(c, m, H, dir);
  c = over(sprite(uTex1, uRect1, m), c);
  if (!behind) c = club(c, m, H, dir);
  // 胴に落ちる腕の影
  vec2 sm = m + vec2(-0.02, 0.045);
  float sd = min(seg(sm, ${v2(GOLF.shoulders[0])}, H).x, seg(sm, ${v2(GOLF.shoulders[1])}, H).x);
  c *= 1.0 - 0.32*(1.0 - smoothstep(0.02, 0.075, sd))*sprite(uTex1, uRect1, m).a;
  c = arm(c, m, ${v2(GOLF.shoulders[0])}, H);
  c = arm(c, m, ${v2(GOLF.shoulders[1])}, H);
  c = rod(c, m, H + 0.02*dir, H + 0.065*dir, 0.036, 0.034, ${col('#d9a27c')}, 0.02);
  c = rod(c, m, H - 0.045*dir, H + 0.0*dir, 0.036, 0.037, lin(vec3(0.94, 0.93, 0.90)), 0.02);
  vec2 B = ${v2(GOLF_BALL0)};
  if (t > 0.0) B += uP.y * t * ${v2([Math.cos(GOLF.launch), Math.sin(GOLF.launch)])};
  return ball(c, m, B, ${f(GOLF.ball)});
}
`;

export const FRAG = `#version 300 es
precision highp float;
out vec4 outColor;
uniform vec2 uR;
uniform int uS, uDir, uK;
/* 1 なら、映り込みを付けない面塗り */
uniform int uFlat;
uniform float uT0, uTr, uTe, uCut, uNow;
uniform vec4 uView, uP;
/* 絵の範囲（左下 x・y、幅、高さ）。uRect1 は uTex1 と uTex3、uRect4 は uTex4 */
uniform vec4 uRect1, uRect4;
/* 車輪: 中心 x・y・半径。uW は 1 台目、uW2 は 2 台目 */
uniform vec3 uW[4], uW2[2];
uniform float uPeriod;
/* 手前へ 1 m 出た点が画面で動く量 */
uniform vec2 uO;
/* 焼いた時刻の車体の傾き（モトクロス） */
uniform float uBase;
uniform sampler2D uTex0, uTex1, uTex2, uTex3, uTex4, uTex5;
const float PI = 3.14159265;
const vec3 SUN = normalize(vec3(-0.5, 0.86, 0.55));
float PX;
vec3 lin(vec3 c) { return pow(max(c, 0.0), vec3(2.2)); }
float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float fill(float d) { return clamp(0.5 - d / PX, 0.0, 1.0); }
vec2 rot(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c*p.x - s*p.y, s*p.x + c*p.y); }
vec2 seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-8), 0.0, 1.0); return vec2(length(pa - ba*h), h); }
vec3 over(vec4 s, vec3 d) { return lin(s.rgb) + (1.0 - s.a) * d; }
vec4 sprite(sampler2D T, vec4 r, vec2 p) {
  vec2 u = (p - r.xy) / r.zw;
  if (u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0) return vec4(0.0);
  return textureGrad(T, u, vec2(PX / r.z, 0.0), vec2(0.0, PX / r.w));
}
/* 車輪の絵を、中心からの位置 q で角 a だけ回して重ねる（前へ進むと時計回り） */
vec3 wheel(vec3 c, sampler2D W, vec2 q, float r, float a) {
  if (length(q) >= r * 1.04) return c;
  q = rot(q, a);
  float du = PX / (2.1*r);
  return over(textureGrad(W, 0.5 + q / (2.1*r), vec2(du, 0.0), vec2(0.0, du)), c);
}
/* 面の向き n の、昼の光での明るさと映り込み */
vec3 lit(vec3 n, vec3 k, float gloss) {
  if (uFlat == 1) return k * (0.42 + 0.62*max(dot(n, SUN), 0.0) + 0.16*n.y);
  vec3 r = reflect(vec3(0.0, 0.0, -1.0), n);
  float y = r.y;
  vec3 e = mix(vec3(0.62, 0.76, 0.9), vec3(0.2, 0.4, 0.82), sqrt(clamp(y, 0.0, 1.0)));
  e = mix(vec3(0.16, 0.15, 0.12), e, smoothstep(-0.05, 0.12, y));
  float s = pow(max(dot(r, SUN), 0.0), 24.0);
  return k * (0.30 + 0.12*n.y + 0.95*max(dot(n, SUN), 0.0)) + gloss*(e + 2.4*s);
}

/* ---------- プロペラ ---------- */
/* 羽の幅の半分（付け根から先へ、太くなってから丸く終わる） */
float bladeW(float u) {
  return mix(0.05, 0.088, smoothstep(0.10, 0.45, u)) * mix(1.0, 0.70, smoothstep(0.5, 1.0, u)) * sqrt(clamp((1.0 - u)/0.05, 0.0, 1.0));
}
vec4 blades(vec2 q, float t) {
  float L = ${f(PROP_R)};
  float r = length(q);
  if (r > L + 0.01) return vec4(0.0);
  float sec = 2.0*PI / uP.y, sg = sign(uP.x);
  float w = 2.0*PI*uP.x*t;
  float th = atan(q.y, q.x) - w;
  float k = floor((th + 0.5*sec) / sec);
  float d = th - k*sec;
  float al = r*cos(d), pe = r*sin(d)*sg, u = al/L;
  float hw = bladeW(clamp(u, 0.0, 1.0));
  float sd = max(abs(pe) - hw, -al);
  float a = clamp(0.5 - sd / PX, 0.0, 1.0);
  if (a <= 0.0) return vec4(0.0);
  // 羽のねじれ（付け根ほど立つ）と、断面のふくらみで、面の向きを決める
  float beta = atan(0.62 / (2.0*PI*max(u, 0.08)))*1.25 + (-0.30 + 0.55*(pe/max(hw, 1e-3)))*0.85;
  float ang = k*sec + w;
  vec2 et = vec2(-sin(ang), cos(ang))*sg;
  vec3 n = normalize(vec3(et*sin(beta), cos(beta)));
  float tip = smoothstep(L - 0.15 - PX, L - 0.15 + PX, al);
  float ring = clamp(0.5 - (abs(al - L + 0.185) - 0.013)/PX, 0.0, 1.0);
  vec3 k0 = mix(mix(lin(vec3(0.15, 0.16, 0.18)), lin(vec3(0.98, 0.72, 0.08)), tip), vec3(0.85), ring);
  return vec4(lit(n, k0*1.1, 0.0), a);
}
vec3 propeller(vec2 q, float t, vec3 bg) {
  float r = length(q);
  vec3 c = bg;
  // 機首に落ちる羽の影
  float m = 1.0 - smoothstep(0.386, 0.42, length(q*vec2(0.92, 1.0)));
  if (m > 0.0) c *= 1.0 - 0.5*m*blades(q + vec2(-0.045, 0.075), t).a;
  vec4 b = blades(q, t);
  c = mix(c, b.rgb, b.a);
  return over(sprite(uTex1, uRect1, q), c);
}

/* ---------- 電車・自動車・自転車 ---------- */
vec3 mover(vec2 m, float t, vec3 c, float x0, float v) {
  vec2 p = vec2(m.x - x0 - v*t, m.y);
  int n = uPeriod > 0.0 ? 2 : 1;
  float q0 = uPeriod > 0.0 ? floor((p.x - uRect1.x)/uPeriod) : 0.0;
  // 隣の車両の絵が重なるところは、奥から順に重ねる
  for (int i = n - 1; i >= 0; i--) {
    vec2 q = p - vec2((q0 - float(i))*uPeriod, 0.0);
    c = over(sprite(uTex1, uRect1, q), c);
    for (int k = 0; k < 4; k++) if (uW[k].z > 0.0) c = wheel(c, uTex2, q - uW[k].xy, uW[k].z, v*t/uW[k].z);
    if (uPeriod > 0.0) c = over(sprite(uTex3, uRect1, q), c);
  }
  return c;
}
vec3 bike(vec2 m, float t, vec3 c, float x0, float v) {
  vec2 q = vec2(m.x - x0 - v*t, m.y);
  for (int k = 0; k < 2; k++) c = wheel(c, uTex5, q - uW2[k].xy, uW2[k].z, v*t/uW2[k].z);
  return over(sprite(uTex4, uRect4, q), c);
}

${GOLF_GLSL}
/* ---------- モトクロス ---------- */
vec3 moto(vec2 m, float t, vec3 bg) {
  vec2 pos = ${v2(MOTO.lip)} + vec2(${f(MOTO.vx)}*t, ${f(MOTO.vy)}*t - ${f(G / 2)}*t*t);
  float a = ${f(MOTO.pitch0)} + ${f(MOTO_W)}*t;
  vec2 d = m - pos;
  // 土に落ちる影（真下、高いほど淡く広い）
  vec2 e = (m - vec2(pos.x + 0.25*pos.y, 0.0)) / (vec2(0.95, 0.13)*(1.0 + 0.10*pos.y));
  if (m.y < 0.6) bg *= 1.0 - 0.72*exp(-0.10*pos.y - dot(e, e))*(1.0 - smoothstep(0.35, 0.6, m.y));
  vec2 p = rot(d, -a);
  float s = ${f(MOTO.spin)}*t;
  // 車輪は、車体と一緒に回した向きから、さらに回す
  vec3 c = bg;
  for (int k = 0; k < 2; k++) c = wheel(c, uTex2, p - vec2(k == 0 ? ${f(MOTO.hubs[0])} : ${f(MOTO.hubs[1])}, 0.0), ${f(MOTO.wr)}, s);
  return over(sprite(uTex1, uRect1, rot(d, uBase - a)), c);
}
/* ---------- ヘリコプター ---------- */
/* 主ローター: 画面の点を水平な円盤の上の点（X、奥行き）に戻し、羽の上かを見る */
vec4 rotor(vec2 m, float t) {
  vec2 d = m - ${v2(HELI.mast)};
  float z = d.y/uO.y, sq = -uO.y;
  vec2 P = vec2(d.x - uO.x*z, -z);
  float r = length(P);
  if (r > ${f(HELI.R + 0.1)} || r < 0.12) return vec4(0.0);
  float sec = 2.0*PI / ${f(HELI.blades)};
  float th = atan(P.y, P.x) - 2.0*PI*uP.x*t;
  float k = floor((th + 0.5*sec) / sec);
  float dd = th - k*sec;
  float al = r*cos(dd), pe = r*sin(dd);
  // 付け根は細い腕、その先が羽
  float hw = mix(0.06, ${f(HELI.chord / 2)}, smoothstep(0.55, 0.85, al));
  float sd = max(max(abs(pe) - hw, al - ${f(HELI.R)}), 0.12 - al);
  float ax = k*sec + 2.0*PI*uP.x*t;
  float w = PX / mix(1.0, sq, abs(cos(ax)));
  float a = clamp(0.5 - sd / w, 0.0, 1.0);
  vec3 bc = al > ${f(HELI.R - 0.4)} ? lin(vec3(0.98, 0.76, 0.10)) : lin(vec3(0.17, 0.18, 0.2));
  if (abs(al - ${f(HELI.R - 0.62)}) < 0.07) bc = vec3(0.8);
  // 上の面のふくらみで、前の縁が明るく光る
  float q = pe/hw;
  vec3 n = normalize(vec3(-sin(ax)*q*0.55, 1.0, -cos(ax)*q*0.55 + 0.25));
  return vec4(lit(n, bc, 0.0), a);
}
vec3 tailRotor(vec3 c, vec2 m, float t) {
  vec2 q = m - ${v2(HELI.tail)};
  float r = length(q);
  if (r > ${f(HELI.Rt + 0.05)}) return c;
  float sec = 2.0*PI / ${f(HELI.tailBlades)};
  float w = 2.0*PI*uP.x*${f(HELI.tailRatio)}*t;
  float th = atan(q.y, q.x) + w;
  float k = floor((th + 0.5*sec)/sec), dd = th - k*sec, ang = k*sec - w;
  float al = r*cos(dd), pe = r*sin(dd);
  float hw = mix(0.075, 0.06, al / ${f(HELI.Rt)})*smoothstep(0.02, 0.18, al);
  float sd = max(max(abs(pe) - hw, al - ${f(HELI.Rt)}), -al);
  vec3 bc = mix(lin(vec3(0.82, 0.13, 0.10)), lin(vec3(0.95)), step(0.5, fract(al / ${f(HELI.Rt)} * 2.5)));
  vec3 n = normalize(vec3(vec2(-sin(ang), cos(ang))*(pe/max(hw, 1e-3))*0.6, 1.0));
  c = mix(c, lit(n, bc, 0.04), fill(sd));
  c = rod(c, m, ${v2(HELI.tail)} - 0.08*vec2(cos(ang), sin(ang)), ${v2(HELI.tail)} + 0.08*vec2(cos(ang), sin(ang)), 0.03, 0.03, lin(vec3(0.5, 0.52, 0.55)), 0.2);
  return rod(c, m, ${v2(HELI.tail)}, ${v2(HELI.tail)} + vec2(1e-3), 0.055, 0.055, lin(vec3(0.4, 0.42, 0.45)), 0.2);
}
vec3 heli(vec2 m, float t, vec3 bg) {
  vec4 rt = rotor(m, t);
  bool far = m.y > ${f(HELI.mast[1])};
  vec3 c = far ? mix(bg, rt.rgb, rt.a) : bg;
  c = over(sprite(uTex1, uRect1, m), c);
  c = tailRotor(c, m, t);
  if (!far) c = mix(c, rt.rgb, rt.a);
  // 羽を束ねる中心の金具
  vec2 o = ${v2(HELI.mast)};
  c = rod(c, m, o - vec2(0.17, -0.01), o + vec2(0.17, 0.01), 0.075, 0.075, lin(vec3(0.33, 0.35, 0.38)), 0.0);
  return rod(c, m, o + vec2(0.0, 0.05), o + vec2(0.0, 0.10), 0.075, 0.055, lin(vec3(0.52, 0.55, 0.58)), 0.0);
}

vec3 scene(vec2 q, vec2 m, float t, vec3 bg) {
  if (uS == 0) return propeller(q, t, bg);
  if (uS == 1) return mover(m, t, bg, uP.y, uP.x);
  if (uS == 2) return bike(m, t, mover(m, t, bg, uP.y, uP.x), uP.w, uP.z);
  if (uS == 3) return golf(m, t, bg);
  if (uS == 4) return moto(m, t, bg);
  return heli(m, t, bg);
}

void main() {
  vec2 fc = gl_FragCoord.xy;
  vec2 q = (fc - 0.5*uR) / uR.y * 2.0;
  vec2 m = uView.xy + fc / uR * uView.zw;
  PX = uS == 0 ? 2.0 / uR.y : uView.w / uR.y;
  vec2 tu = fc / uR;
  vec3 bg = lin(texture(uTex0, tu).rgb);
  vec4 fg = uS == 1 ? texture(uTex5, tu) : vec4(0.0);
  float s = uDir == 0 ? 1.0 - fc.y / uR.y : fc.x / uR.x;
  vec3 c;
  if (s > uCut) {
    c = 0.12*scene(q, m, uNow, bg);
  } else {
    float a = uT0 + s*uTr;
    float j = hash(fc);
    vec3 acc = vec3(0.0);
    int K = uTe > 0.0 ? uK : 1;
    for (int k = 0; k < 64; k++) {
      if (k >= K) break;
      acc += scene(q, m, a + uTe * (float(k) + j) / float(K), bg);
    }
    c = acc / float(K);
  }
  c = over(fg, c);
  outColor = vec4(pow(clamp(c, 0.0, 1.0), vec3(1.0/2.2)), 1.0);
  if (uCut < 1.0) {
    float dp = uDir == 0 ? abs((1.0 - uCut)*uR.y - fc.y) : abs(uCut*uR.x - fc.x);
    outColor.rgb = mix(outColor.rgb, vec3(1.0), clamp(1.6 - dp, 0.0, 1.0));
  }
}
`;
