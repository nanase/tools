/**
 * ハロのページのシェーダ: 光線の追跡（頂点シェーダで 1 点 = 1 光線）、空と雲の照らされ方の表（大気の散乱）、
 * 表示（投影し直して合成）。座標は z が天頂、光源（太陽か月）は方位 0（+x）
 */
import { SRGB_ENCODE_GLSL, WAVELENGTH_RGB_GLSL } from '@lib/gfx/glsl-color';
import { MAX_POP } from './scene';

/** 追跡: 結晶 1 個（錐面つきの六角柱、平面 20 枚まで）を通し、確率 p2 で 2 個目の結晶にも通す */
export const TRACE_VERT = `#version 300 es
precision highp float;
precision highp int;
uniform uint uSeed;
uniform int uNPop;
/* 姿勢・傾き [rad]・回転 [rad]・回折の径 [µm] */
uniform vec4 uPopA[${MAX_POP}];
/* 選ぶ確率の累積・外接球の半径・底面までの距離・側面までの距離 */
uniform vec4 uPopB[${MAX_POP}];
/* 錐面までの距離・錐面の有無（平面の数） */
uniform vec4 uPopC[${MAX_POP}];
uniform float uElev;
uniform float uSrcR;
uniform float uP2;
uniform vec3 uNorm;
/* 結晶の中で反射する回数の上限（17。定数にすると Windows の ANGLE がループを展開し、コンパイルに数秒かかる） */
uniform int uNB;
flat out vec3 vCol;

const float PI = 3.14159265358979;
const float ST = 0.8829476, CT = 0.4694716;
const vec3 NRM[20] = vec3[20](vec3(0.0, 0.0, 1.0), vec3(0.0, 0.0, -1.0),
  vec3(1.0, 0.0, 0.0), vec3(0.5, 0.8660254, 0.0), vec3(-0.5, 0.8660254, 0.0), vec3(-1.0, 0.0, 0.0), vec3(-0.5, -0.8660254, 0.0), vec3(0.5, -0.8660254, 0.0),
  vec3(ST, 0.0, CT), vec3(0.5 * ST, 0.8660254 * ST, CT), vec3(-0.5 * ST, 0.8660254 * ST, CT), vec3(-ST, 0.0, CT), vec3(-0.5 * ST, -0.8660254 * ST, CT), vec3(0.5 * ST, -0.8660254 * ST, CT),
  vec3(ST, 0.0, -CT), vec3(0.5 * ST, 0.8660254 * ST, -CT), vec3(-0.5 * ST, 0.8660254 * ST, -CT), vec3(-ST, 0.0, -CT), vec3(-0.5 * ST, -0.8660254 * ST, -CT), vec3(0.5 * ST, -0.8660254 * ST, -CT));

uint st;
uint pcg() {
  st = st * 747796405u + 2891336453u;
  uint w = ((st >> ((st >> 28u) + 4u)) ^ st) * 277803737u;
  return (w >> 22u) ^ w;
}
float rnd() { return float(pcg() >> 8u) * (1.0 / 16777216.0); }
float gauss() { return sqrt(-2.0 * log(1.0 - rnd())) * cos(2.0 * PI * rnd()); }

mat3 rz(float t) { float c = cos(t), s = sin(t); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
mat3 ry(float t) { float c = cos(t), s = sin(t); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rx(float t) { float c = cos(t), s = sin(t); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }

/* 姿勢（結晶 → 世界）: 0 ランダム、1 板、2 柱、3 Parry、4 Lowitz */
mat3 orient(vec4 a) {
  int o = int(a.x + 0.5);
  float tw = 2.0 * PI;
  if (o == 0) {
    float u1 = rnd(), u2 = tw * rnd(), u3 = tw * rnd(), p = sqrt(1.0 - u1), q = sqrt(u1);
    float x = p * sin(u2), y = p * cos(u2), z = q * sin(u3), w = q * cos(u3);
    return transpose(mat3(1.0 - 2.0 * (y * y + z * z), 2.0 * (x * y - z * w), 2.0 * (x * z + y * w),
      2.0 * (x * y + z * w), 1.0 - 2.0 * (x * x + z * z), 2.0 * (y * z - x * w),
      2.0 * (x * z - y * w), 2.0 * (y * z + x * w), 1.0 - 2.0 * (x * x + y * y)));
  }
  if (o == 1) {
    float th = min(a.y * sqrt(-2.0 * log(1.0 - rnd())), 0.5 * PI);
    return rz(tw * rnd()) * rx(th) * rz(tw * rnd());
  }
  if (o == 2 || o == 3) {
    float el = a.y * gauss(), psi = o == 3 ? a.z * gauss() : tw * rnd();
    return rz(tw * rnd()) * ry(-el) * ry(0.5 * PI) * rz(psi);
  }
  float al = a.z > 1.5 ? tw * rnd() : a.z * gauss(), th = a.y * sqrt(-2.0 * log(1.0 - rnd())), ph = tw * rnd();
  return rz(tw * rnd()) * (rz(ph) * rx(th) * rz(-ph)) * ry(al);
}

float fresnel(float ci, float eta) {
  float s2 = eta * eta * (1.0 - ci * ci);
  if (s2 >= 1.0) return 1.0;
  float ct = sqrt(1.0 - s2), rs = (eta * ci - ct) / (eta * ci + ct), rp = (eta * ct - ci) / (eta * ct + ci);
  return 0.5 * (rs * rs + rp * rp);
}

int pick() {
  float q = rnd();
  int k = 0;
  for (int i = 0; i < ${MAX_POP} - 1; i++) if (i < uNPop - 1 && uPopB[i].x < q) k = i + 1;
  return k;
}

/* 母集団 k の結晶 1 個に、進む向き dw（世界の座標）の光を通す。当たって出れば dw を出ていく向きにして true */
bool through(int k, inout vec3 dw, float n) {
  vec4 B = uPopB[k], C = uPopC[k];
  int np = C.y > 0.5 ? 20 : 8;
  float H[20];
  H[0] = B.z;
  H[1] = B.z;
  for (int i = 2; i < 8; i++) H[i] = B.w;
  for (int i = 8; i < 20; i++) H[i] = C.x;
  mat3 M = orient(uPopA[k]);
  vec3 d = transpose(M) * dw;
  float rb = B.y;
  vec3 ax = abs(d.x) < 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
  vec3 u = normalize(cross(ax, d)), v = cross(d, u);
  float rr = rb * sqrt(rnd()), pp = 2.0 * PI * rnd();
  vec3 p = rr * cos(pp) * u + rr * sin(pp) * v - 2.0 * rb * d;
  float t0 = -1e30, t1 = 1e30;
  int f0 = -1;
  bool miss = false;
  for (int i = 0; i < 20; i++) {
    if (i < np) {
      float dn = dot(NRM[i], d), num = H[i] - dot(NRM[i], p);
      if (dn < 0.0) {
        float t = num / dn;
        if (t > t0) { t0 = t; f0 = i; }
      } else if (dn > 0.0) t1 = min(t1, num / dn);
      else if (num < 0.0) miss = true;
    }
  }
  if (miss || f0 < 0 || t0 >= t1) return false;
  p += t0 * d;
  vec3 N = NRM[f0];
  float ci = -dot(N, d), eta = 1.0 / n;
  if (rnd() < fresnel(ci, eta)) {
    dw = M * (d + 2.0 * ci * N);
    return true;
  }
  float ct = sqrt(1.0 - eta * eta * (1.0 - ci * ci));
  d = eta * d + (eta * ci - ct) * N;
  int cur = f0;
  bool done = false, ok = false;
  for (int b = 0; b < uNB; b++) {
    if (done) break;
    float tm = 1e30;
    int fm = -1;
    for (int i = 0; i < 20; i++) {
      if (i < np && i != cur) {
        float dn = dot(NRM[i], d);
        if (dn > 0.0) {
          float t = (H[i] - dot(NRM[i], p)) / dn;
          if (t < tm) { tm = t; fm = i; }
        }
      }
    }
    if (fm < 0) {
      done = true;
    } else {
      p += tm * d;
      cur = fm;
      N = NRM[fm];
      ci = dot(N, d);
      if (rnd() >= fresnel(ci, n)) {
        float c2 = sqrt(1.0 - n * n * (1.0 - ci * ci));
        dw = M * (n * d + (c2 - n * ci) * N);
        ok = true;
        done = true;
      } else d -= 2.0 * ci * N;
    }
  }
  return ok;
}

${WAVELENGTH_RGB_GLSL}
void main() {
  st = uint(gl_VertexID) * 2654435761u + uSeed * 2246822519u;
  pcg();
  pcg();
  gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
  gl_PointSize = 1.0;
  vCol = vec3(0.0);
  float nm = 380.0 + 400.0 * rnd(), l2 = nm * nm * 1e-6, n = 1.299589 + 0.0037589 / l2 - 0.00009708 / (l2 * l2);
  float r = uSrcR * sqrt(rnd()), ph = 2.0 * PI * rnd();
  vec3 src = vec3(cos(uElev), 0.0, sin(uElev)), tu = vec3(-sin(uElev), 0.0, cos(uElev));
  vec3 d = -normalize(src + r * cos(ph) * tu + r * sin(ph) * vec3(0.0, 1.0, 0.0));
  /* 結晶に通す（確率 uP2 で 2 個目にも）。through を 1 か所から呼び、シェーダを小さく保つ */
  float dia = 0.0;
  int nc = 1;
  for (int c = 0; c < nc; c++) {
    int k = pick();
    if (!through(k, d, n)) return;
    dia = uPopA[k].w;
    if (c == 0 && uP2 > 0.0 && rnd() < uP2) nc = 2;
  }
  vec3 s = -d;
  if (dia > 0.0) {
    float sg = 3.2 * nm * 1e-3 / dia / 2.3548;
    vec3 a2 = abs(s.x) < 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
    vec3 e1 = normalize(cross(a2, s)), e2 = cross(s, e1);
    s = normalize(s + sg * gauss() * e1 + sg * gauss() * e2);
  }
  float kk = inversesqrt(1.0 + abs(s.z));
  vec2 uv = s.xy * kk;
  gl_Position = vec4(((uv.x * 0.5 + 0.5) * 0.5 + (s.z >= 0.0 ? 0.0 : 0.5)) * 2.0 - 1.0, uv.y, 0.0, 1.0);
  vCol = wlRgb(nm) * uNorm;
}`;

export const TRACE_FRAG = `#version 300 es
precision highp float;
flat in vec3 vCol;
out vec4 o;
void main() { o = vec4(vCol, 1.0); }`;

export const FULL_VERT = `#version 300 es
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main() { vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;

/** 大気（Hillaire 2020 の定数）。距離は km、係数は 1/km */
const ATMOS = `
const float PI = 3.14159265358979;
const float RE = 6360.0, RT = 6420.0;
const vec3 BR = vec3(5.802e-3, 13.558e-3, 33.1e-3);
const float HR = 8.0;
const float BMS = 3.996e-3, BME = 4.44e-3, HM = 1.2, GM = 0.8;
const vec3 BO = vec3(0.650e-3, 1.881e-3, 0.085e-3);
uniform float uAod;

/* 高さ h [km] の密度: Rayleigh・Mie・オゾン（25 km を頂点にした三角形） */
vec3 dens(float h) { return vec3(exp(-h / HR), exp(-h / HM), max(0.0, 1.0 - abs(h - 25.0) / 15.0)); }
vec3 ext(vec3 dn) { return BR * dn.x + vec3(BME * uAod) * dn.y + BO * dn.z; }

/* 中心からの位置 p から向き d に進み、半径 r の球に当たるまでの距離（当たらなければ −1） */
float hitSphere(vec3 p, vec3 d, float r) {
  float b = dot(p, d), c = dot(p, p) - r * r, disc = b * b - c;
  if (disc < 0.0) return -1.0;
  float s = sqrt(disc), t0 = -b - s, t1 = -b + s;
  return t0 > 0.0 ? t0 : (t1 > 0.0 ? t1 : -1.0);
}
/*
 * p から光源の向き L へ大気の上端までの透過率。地面をかすめる光は大気差で約 1° 曲がり、影の縁が約 0.9° 延びる
 * （高さ 8 km の雲で）。これを、まっすぐな光線が地面の下 1〜6 km まで潜れるとして近似する（このツールで決めたこと）
 */
vec3 sunT(vec3 p, vec3 L) {
  float tc = -dot(p, L), hmin = tc > 0.0 ? length(p + tc * L) - RE : length(p) - RE;
  float sh = smoothstep(-6.0, -1.0, hmin);
  if (sh <= 0.0) return vec3(0.0);
  float tt = hitSphere(p, L, RT);
  if (tt <= 0.0) return vec3(sh);
  vec3 od = vec3(0.0);
  for (int i = 0; i < 12; i++) {
    float t = tt * (float(i) + 0.5) / 12.0;
    od += ext(dens(max(length(p + t * L) - RE, 0.0))) * (tt / 12.0);
  }
  return sh * exp(-od);
}
float phaseR(float c) { return 3.0 / (16.0 * PI) * (1.0 + c * c); }
float phaseM(float c) { float g2 = GM * GM; return 3.0 / (8.0 * PI) * (1.0 - g2) * (1.0 + c * c) / ((2.0 + g2) * pow(1.0 + g2 - 2.0 * GM * c, 1.5)); }
vec3 scat(vec3 dn) { return BR * dn.x + vec3(BMS * uAod) * dn.y; }
`;

/** 多重散乱の表の大きさ（光源の天頂角の余弦 × 高さ） */
export const MS_W = 64,
  MS_H = 32;

/**
 * 多重散乱の表（Hillaire 2020 の近似）。高さ h と光源の天頂角の余弦 μ ごとに、点のまわり 64 方向から届く 2 回散った光 L2 と、
 * 散った光がもう一度散る割合 fms を求め、何度でも散った光を L2 / (1 − fms) とみなす。向きによらない明るさとして空の計算に足す。
 * 地面（反射率 0.3）で返る光も含める。横は x = sign(μ)·√|μ|（薄明の近くを細かく）、縦は高さ 0〜60 km
 */
export const MS_FRAG = `#version 300 es
precision highp float;
${ATMOS}
/* 方向と区間の数（定数にすると、Windows の ANGLE がループを展開してコンパイルに数秒かかる） */
uniform int uND, uNS;
in vec2 vUv;
out vec4 o;
void main() {
  float x = vUv.x * 2.0 - 1.0, mu = sign(x) * x * x, h = max(vUv.y * (RT - RE), 0.01);
  vec3 p = vec3(0.0, 0.0, RE + h), L = vec3(sqrt(max(0.0, 1.0 - mu * mu)), 0.0, mu);
  vec3 l2 = vec3(0.0), fms = vec3(0.0);
  int ND = uND, NS = uNS;
  for (int k = 0; k < ND; k++) {
    /* 球面の Fibonacci 格子 */
    float z = 1.0 - (2.0 * float(k) + 1.0) / float(ND), r = sqrt(1.0 - z * z), ph = float(k) * 2.39996323;
    vec3 d = vec3(r * cos(ph), r * sin(ph), z);
    float tg = hitSphere(p, d, RE), tt = hitSphere(p, d, RT), len = tg > 0.0 ? tg : tt;
    if (len <= 0.0) continue;
    vec3 thr = vec3(1.0);
    float prev = 0.0;
    for (int i = 0; i < NS; i++) {
      float f = (float(i) + 1.0) / float(NS), t = len * f * f, ds = t - prev;
      vec3 q = p + (prev + 0.5 * ds) * d;
      prev = t;
      vec3 dn = dens(length(q) - RE), sc = scat(dn), ex = ext(dn), tr = exp(-ex * ds);
      /* 区間の中での減衰を解析的に積分する */
      vec3 integ = (1.0 - tr) / max(ex, vec3(1e-7));
      l2 += thr * sc * sunT(q, L) * integ / (4.0 * PI);
      fms += thr * sc * integ;
      thr *= tr;
    }
    if (tg > 0.0) {
      vec3 g = p + tg * d, n = normalize(g);
      l2 += thr * sunT(g + n * 0.01, L) * max(dot(n, L), 0.0) * 0.3 / PI;
    }
  }
  l2 /= float(ND);
  fms /= float(ND);
  o = vec4(l2 / (1.0 - min(fms, vec3(0.99))), 1.0);
}`;

/**
 * 空と雲の照らされ方の表（方位 0〜180° × 高度 −10〜90°。高度は地平線の近くを細かく）。
 * 出力 0: 空の放射輝度（光源の放射照度 = 1。単散乱＋多重散乱、雲の層より上は雲で減光し、雲が散らす空の光を足す）
 * 出力 1: 雲の層の点に届く光源の光 × そこから目までの透過率（RGB）と、雲が散らす割合 1 − exp(−τ/μ)（A）
 */
export const SKY_FRAG = `#version 300 es
precision highp float;
${ATMOS}
uniform float uElev;
uniform float uHc;
uniform float uTau;
uniform highp sampler2D uMs;
in vec2 vUv;
layout(location = 0) out vec4 oSky;
layout(location = 1) out vec4 oIll;

/* 点 p で何度も散った光（多重散乱の表を引く） */
vec3 ms(vec3 p, vec3 L) {
  float r = length(p), mu = dot(p, L) / r;
  return texture(uMs, vec2((sign(mu) * sqrt(abs(mu)) + 1.0) * 0.5, (r - RE) / (RT - RE))).rgb;
}

void main() {
  /* 高度 = sign(x)·90°·x²（x = −1/3〜1）: 地平線の近くほど細かい */
  float x = vUv.y * 4.0 / 3.0 - 1.0 / 3.0;
  float az = vUv.x * PI, alt = sign(x) * x * x * 0.5 * PI;
  vec3 d = vec3(cos(alt) * cos(az), cos(alt) * sin(az), sin(alt));
  vec3 L = vec3(cos(uElev), 0.0, sin(uElev));
  vec3 o = vec3(0.0, 0.0, RE + 0.002);
  float tg = hitSphere(o, d, RE), tt = hitSphere(o, d, RT);
  float len = tg > 0.0 ? tg : tt;
  /* 雲の層（高さ uHc の球面）までの距離と、そこでの向きの余弦 */
  float tc = hitSphere(o, d, RE + uHc);
  bool cl = tc > 0.0 && (tg < 0.0 || tc < tg);
  vec3 pc = o + tc * d;
  float muc = cl ? max(dot(d, normalize(pc)), 0.02) : 1.0;
  float cosT = dot(d, L), pr = phaseR(cosT), pm = phaseM(cosT);
  vec3 sum = vec3(0.0), od = vec3(0.0), tv = vec3(1.0), tvc = vec3(1.0);
  const int N = 40;
  float prev = 0.0;
  bool passed = false;
  for (int i = 0; i < N; i++) {
    float f = (float(i) + 1.0) / float(N), t = len * f * f, ds = t - prev;
    float tm = prev + 0.5 * ds;
    prev = t;
    vec3 p = o + tm * d;
    vec3 dn = dens(length(p) - RE);
    od += ext(dn) * ds;
    float cloudT = 1.0;
    if (cl && tm > tc) {
      cloudT = exp(-uTau / muc);
      if (!passed) { passed = true; tvc = exp(-od); }
    }
    vec3 T = exp(-od) * cloudT;
    sum += T * (sunT(p, L) * (BR * dn.x * pr + vec3(BMS * uAod) * dn.y * pm) + scat(dn) * ms(p, L)) * ds;
  }
  if (cl && !passed) tvc = exp(-od);
  /*
   * 雲の層より上の空の光も雲で散って目に届く。上の空の明るさを雲の点から天頂を見た明るさで代表させ、
   * 前方へ散る雲（g = 0.62）が上半球からの光を下へ送る割合を 0.8 とする（このツールで決めたこと）。
   * 夕方は赤い直射に青い空の光が混ざり、雲が桃色になる
   */
  if (cl) {
    vec3 up = normalize(pc), su = vec3(0.0), odu = vec3(0.0);
    float lu = hitSphere(pc, up, RT), cu = dot(up, L), pu = 0.0;
    for (int i = 0; i < 10; i++) {
      float f = (float(i) + 1.0) / 10.0, t = lu * f * f, ds = t - pu, tm = pu + 0.5 * ds;
      pu = t;
      vec3 p = pc + tm * up, dn = dens(length(p) - RE);
      odu += ext(dn) * ds;
      su += exp(-odu) * (sunT(p, L) * (BR * dn.x * phaseR(cu) + vec3(BMS * uAod) * dn.y * phaseM(cu)) + scat(dn) * ms(p, L)) * ds;
    }
    sum += tvc * su * 0.8 * (1.0 - exp(-uTau / muc));
  }
  oSky = vec4(sum, 1.0);
  oIll = cl ? vec4(sunT(pc, L) * tvc, 1.0 - exp(-uTau / muc)) : vec4(0.0);
}`;

/** 針葉樹の林の決まり。木の表（TREE_FRAG）と空の映像（SHOW_FRAG）で同じ式を使う */
const WOOD = `
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p) {
  vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
}
/* 林の濃さ（0〜1）。m は場所ごとのむら、l は足元からの距離 [m]。林の縁ほどまばらにし、足元の近くには生やさない */
float woodM(vec2 p) { return 0.62 * vn(p / 620.0 + 7.3) + 0.38 * vn(p / 170.0 + 2.1); }
float wood(float m, float l) { return smoothstep(0.43, 0.54, m) * smoothstep(110.0, 180.0, l); }
/* ます目 i に木があるか（濃さ以下なら木がある） */
float firAt(vec2 i) { return h21(i + 3.7); }
/* ます目 i の木の、足元の位置（ます目の中の 0〜1）と高さ [m] */
vec3 fir(vec2 i) { return vec3(0.5 + 0.3 * vec2(h21(i + 11.3) - 0.5, h21(i + 29.1) - 0.5), 11.0 + 7.0 * h21(i)); }
`;

/** 木の表の一辺 [ます目]。1 ますは 5 m で、中央が見る人の足元 */
export const TREE_N = 512;
/**
 * 木の表。xy 足元の位置、z 高さ（0 木なし、負 表では決まらないので、描くときに場所ごとに調べる）、w いちばん近い木までのます目の数（15 まで）。
 * 3 回に分けて描く: uPass 0 木、1 横の近さ、2 縦の近さ
 */
export const TREE_FRAG = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform int uPass;
uniform sampler2D uTree;
out vec4 o;
${WOOD}
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  if (uPass == 0) {
    /* ます目の 9 か所で調べ、その間で変わりうる分（むらは 1 m に 0.0069 まで、間隔の半分は 1.78 m）を足し引きする */
    vec2 i = vec2(c - ${TREE_N / 2}), m = vec2(1.0, 0.0), l = vec2(1e9, 0.0);
    for (int k = 0; k < 9; k++) {
      vec2 p = (i + 0.5 * vec2(k % 3, k / 3)) * 5.0;
      float a = woodM(p), b = length(p);
      m = vec2(min(m.x, a - 0.0125), max(m.y, a + 0.0125));
      l = vec2(min(l.x, b - 1.78), max(l.y, b + 1.78));
    }
    float h = firAt(i);
    vec3 f = fir(i);
    float lo = wood(m.x, l.x) - 0.01, hi = wood(m.y, l.y);
    /* 乱数は、別のシェーダで計算すると丸めで少し変わり、0 と 1 の境目をまたぐと木が別の姿になる。境目に近い木も描くときに調べる */
    vec4 u = vec4(h, (f.xy - 0.35) / 0.3, (f.z - 11.0) / 7.0);
    bool near = any(greaterThan(abs(u - 0.5), vec4(0.49)));
    o = vec4(f.xy, hi <= 0.0 || h > hi + 0.01 && !near ? 0.0 : h <= lo && !near ? f.z : -f.z, 0.0);
    return;
  }
  o = texelFetch(uTree, c, 0);
  float n = 15.0;
  for (int k = -15; k <= 15; k++) {
    ivec2 q = c + (uPass == 1 ? ivec2(k, 0) : ivec2(0, k));
    /* 表の外は分からないので、木があるとみなす */
    bool inside = all(greaterThanEqual(q, ivec2(0))) && all(lessThan(q, ivec2(${TREE_N})));
    vec4 t = inside ? texelFetch(uTree, q, 0) : vec4(0.0, 0.0, 1.0, 0.0);
    float d = float(abs(k));
    if (uPass == 2) n = min(n, max(d, t.w));
    else if (t.z != 0.0) n = min(n, d);
  }
  o.w = n;
}`;

/**
 * 表示: 画面の画素の見かけの向き → 大気差を戻した真の向き → 全天図と空の表を引いて合成する。
 * 投影 0 等立体角の魚眼、1 天頂が中心の全天（等立体角）、2 ふつうのカメラ（透視）
 */
export const SHOW_FRAG = `#version 300 es
precision highp float;
${ATMOS}
uniform highp sampler2D uMap;
uniform highp sampler2D uSky;
uniform highp sampler2D uIll;
uniform int uN;
/* 投影・画角 [rad]・視線の方位 [rad]・視線の高度 [rad] */
uniform vec4 uView;
uniform float uAspect;
uniform float uElev;
/* 大気差で浮いた光源の見かけの高度 [rad] */
uniform float uElevApp;
/* 光源の視半径 [rad]・光源の放射照度・地上での光源の透過率の輝度（使わない）・光源が月か */
uniform vec4 uSrc;
uniform vec3 uSrcCol;
uniform vec3 uSrcT;
/* 滑らかな結晶の割合・映像（0 写真風、1 ハロだけ）・露出・回折の広がり [rad] */
uniform vec4 uMode;
uniform float uScale;
uniform float uNight;
in vec2 vUv;
out vec4 o;

vec4 tex(ivec2 p) { return texelFetch(uMap, clamp(p, ivec2(0), ivec2(2 * uN - 1, uN - 1)), 0); }
vec3 halo(vec3 s) {
  float k = inversesqrt(1.0 + abs(s.z));
  vec2 uv = s.xy * k;
  vec2 f = vec2((uv.x * 0.5 + 0.5) * float(uN), (uv.y * 0.5 + 0.5) * float(uN)) - 0.5;
  ivec2 i = ivec2(floor(f));
  vec2 a = f - vec2(i);
  int off = s.z >= 0.0 ? 0 : uN;
  i = clamp(i, ivec2(0), ivec2(uN - 2));
  ivec2 b = ivec2(i.x + off, i.y);
  vec3 c = mix(mix(tex(b).rgb, tex(b + ivec2(1, 0)).rgb, a.x), mix(tex(b + ivec2(0, 1)).rgb, tex(b + ivec2(1, 1)).rgb, a.x), a.y);
  return c * uScale;
}
vec2 skyUv(vec3 s) {
  float az = abs(atan(s.y, s.x)) / PI, a = clamp(asin(clamp(s.z, -1.0, 1.0)) / (0.5 * PI), -1.0 / 9.0, 1.0);
  return vec2(az, (sign(a) * sqrt(abs(a)) + 1.0 / 3.0) * 0.75);
}
float hg(float c, float g) { return (1.0 - g * g) / (4.0 * PI * pow(1.0 + g * g - 2.0 * g * c, 1.5)); }
/* 大気差（Bennett 1982）: 見かけの高度 [°] → 真の高度 [°]。−1° より下は −2° で 0 になるよう減らす */
float trueAlt(float a) {
  float b = max(a, -1.0), r = 1.0 / tan((b + 7.31 / (b + 4.4)) * PI / 180.0) / 60.0;
  return a - r * clamp(a + 2.0, 0.0, 1.0);
}
/* 地平線の下: 0 雪原と林、1 海 */
uniform int uSea;
/* 木の表（TREE_FRAG） */
uniform highp sampler2D uTree;
${WOOD}/* 模様 vn の傾き: x と y へそれぞれ 0.25 進んだときの差。となりのます目へ入らなければ、格子点の値を使い回す */
vec2 dvn(vec2 q) {
  vec2 i = floor(q), f = q - i, e = f + 0.25, s = f * f * (3.0 - 2.0 * f);
  float a = h21(i), b = h21(i + vec2(1.0, 0.0)), c = h21(i + vec2(0.0, 1.0)), d = h21(i + vec2(1.0, 1.0));
  float o = mix(mix(a, b, s.x), mix(c, d, s.x), s.y);
  vec4 x = vec4(a, b, c, d), y = x;
  if (e.x >= 1.0) { e.x -= 1.0; x = vec4(b, h21(i + vec2(2.0, 0.0)), d, h21(i + vec2(2.0, 1.0))); }
  if (e.y >= 1.0) { e.y -= 1.0; y = vec4(c, d, h21(i + vec2(0.0, 2.0)), h21(i + vec2(1.0, 2.0))); }
  e = e * e * (3.0 - 2.0 * e);
  return vec2(mix(mix(x.x, x.y, e.x), mix(x.z, x.w, e.x), s.y), mix(mix(y.x, y.y, s.x), mix(y.z, y.w, s.x), e.y)) - o;
}
/* p を含むます目の木の、足元の位置と高さ [m]（なければ高さ 0）と、いちばん近い木までのます目の数 */
vec4 tree(vec2 p) {
  vec2 i = floor(p / 5.0);
  ivec2 c = ivec2(i) + ${TREE_N / 2};
  if (all(greaterThanEqual(c, ivec2(0))) && all(lessThan(c, ivec2(${TREE_N})))) {
    vec4 t = texelFetch(uTree, c, 0);
    if (t.z == 0.0) return vec4(0.0, 0.0, 0.0, t.w);
    if (t.z > 0.0) return vec4((i + t.xy) * 5.0, t.z, 0.0);
  }
  /* 表の外（遠く）か、表では決まらない木 */
  float w = wood(woodM(p), length(p));
  if (w <= 0.0 || firAt(i) > w) return vec4(0.0);
  vec3 f = fir(i);
  return vec4((i + f.xy) * 5.0, f.z, 0.0);
}
/* p から向き e（単位ベクトル）へ進むと、そのます目の木にいちばん近づく所まで何 m か（x）と、そこでの木の高さ（y）。
   z は、どの向きへ進んでも木がないと分かっている距離 [m]。w は円錐の足元の半径 [m] */
vec3 near(vec2 p, vec2 e, float w) {
  vec4 k = tree(p);
  if (k.z <= 0.0) return vec3(0.0, 0.0, max(0.0, (k.w - 1.0) * 5.0 - 0.01));
  float s = dot(k.xy - p, e);
  return vec3(s, k.z * max(0.0, 1.0 - length(p + e * s - k.xy) / w), 0.0);
}
/* かすみの濃さ。近くでは 2 乗で薄くし、低い光源の下の明るい地平線の色が手前に筋を引かないようにする */
float fog(float x) { float w = 1.0 - exp(-x); return w * w; }
/* 雪原と針葉樹の林を、高さ 60 m の丘から見下ろす。s は真下寄りの向き、px は 1 画素の角 */
vec3 snowland(vec3 s, vec3 L, vec3 sun, vec3 amb, vec3 haze, float px) {
  const float EYE = 60.0, HT = 18.0;
  float dz = max(-s.z, 1e-4), t = EYE / dz, t1 = (EYE - HT) / dz, foot = t * px / dz, hit = -1.0;
  vec2 dir = s.xy;
  float hl = max(length(dir), 1e-3);
  vec2 dn = dir / hl;
  /* 調べる所は地面に決めた間隔に置く（画素ごとにずらすと、隣の行で当たる木が変わって縞になる） */
  float r0 = hl * t1, st = 2.5 * exp2(ceil(log2(max(hl * (t - t1) / 47.5, 1.0)))), k0 = floor(r0 / st);
  if (t < 30000.0) for (int i = 0; i < 21; i++) {
    float u = (k0 + float(i) + 0.5) * st / hl;
    if (u > t + st / hl) break;
    vec3 k = near(dir * u, dn, 2.6);
    float v = u + k.x / hl;
    if (k.y > 0.0 && EYE - dz * v < k.y) { hit = v; break; }
    i += int(k.z / st);
  }
  vec3 c;
  float d = hit > 0.0 ? hit : t;
  vec2 p = dir * d;
  float up = max(L.z, 0.0);
  if (hit > 0.0) {
    /* 木: 日の当たる梢に雪が乗る */
    float z = (EYE - dz * hit) / HT, sn = smoothstep(0.45, 0.95, z + 0.35 * vn(p / 2.6) - 0.1);
    vec3 al = mix(vec3(0.018, 0.028, 0.027), vec3(0.34, 0.37, 0.41), 0.6 * sn);
    c = al * (sun * (0.25 + 0.75 * up) * (0.35 + 0.65 * z) + amb);
  } else {
    /* 雪: なだらかなうねりと風紋。画素より細かい起伏は消す */
    vec2 g = vec2(0.0);
    for (int i = 0; i < 4; i++) {
      float w = i == 0 ? 95.0 : i == 1 ? 27.0 : i == 2 ? 7.0 : 2.2, a = (i == 0 ? 0.42 : i == 1 ? 0.22 : 0.11) * clamp(1.5 - 3.0 * foot / w, 0.0, 1.0);
      if (a <= 0.0) break;
      vec2 q = p * vec2(1.0, i > 1 ? 2.1 : 1.0) / w;
      g += a * dvn(q);
    }
    vec3 n = normalize(vec3(-g * 1.6, 1.0));
    /* 影: 画素より細かい縞にならないよう、遠いほど円錐を太らせ、その分だけ薄くする */
    float sh = 1.0, w = 2.6 + 1.5 * foot;
    vec2 le = normalize(L.xy + 1e-5);
    float sl = max(up / max(length(L.xy), 1e-3), 0.06), ss = min(HT / sl, 44.0) / 11.0, a = dot(p, le), a0 = floor(a / ss);
    for (int i = 0; i < 12 && sh > 0.0; i++) {
      float q = (a0 + float(i) + 0.5) * ss - a;
      vec3 k = near(p + le * q, le, w);
      i += int(k.z / ss);
      q += k.x;
      sh *= 1.0 - 2.6 / w * smoothstep(-0.4 - foot, 0.4 + foot, k.y - q * sl) * step(0.01, k.y) * step(-0.5, q) * (1.0 - smoothstep(20.0, 44.0, q));
    }
    c = vec3(0.5, 0.545, 0.6) * (sun * sh * max(dot(n, L), 0.0) * 1.25 + amb * vec3(0.86, 0.96, 1.1) * (0.9 + 0.5 * n.x));
  }
  return mix(c, haze, fog(d / 3600.0));
}
/* 海面: 波の傾きごとに空を映し、光源の側にきらめきの道を作る */
vec3 sea(vec3 s, vec3 L, vec3 sun, vec3 haze, float px) {
  const float EYE = 24.0;
  float dz = max(-s.z, 1e-4), t = EYE / dz, foot = t * px / dz, v2 = 0.007;
  vec2 p = s.xy * t, g = vec2(0.0);
  for (int i = 0; i < 5; i++) {
    float w = i == 0 ? 46.0 : i == 1 ? 15.0 : i == 2 ? 4.6 : i == 3 ? 1.7 : 0.7, f = clamp(1.5 - 3.0 * foot / w, 0.0, 1.0), a = (i == 0 ? 0.07 : i == 1 ? 0.12 : 0.27) * f, r = float(i) * 1.1 + 0.4;
    /* 画素より細かい波は、きらめきの広がりに回す */
    v2 += (1.0 - f) * 0.006;
    vec2 q = mat2(cos(r), sin(r), -sin(r), cos(r)) * p * vec2(1.0, 0.6) / w;
    g += a * dvn(q);
  }
  vec3 n = normalize(vec3(-g, 1.0)), r = reflect(s, n);
  r.z = abs(r.z) + 0.03;
  float cv = max(-dot(s, n), 0.02), F = 0.02 + 0.98 * pow(1.0 - cv, 5.0) * 0.75;
  vec3 zen = texture(uSky, vec2(0.5, 1.0)).rgb, c = texture(uSky, skyUv(normalize(r))).rgb * F + zen * vec3(0.05, 0.12, 0.16);
  vec3 h = normalize(L - s);
  float c2 = max(dot(h, n), 0.05), t2 = (1.0 - c2 * c2) / (c2 * c2);
  float gl = 0.17 * F * exp(-t2 / v2) / (PI * v2) / (4.0 * max(cv, 0.1));
  c += sun * gl / (1.0 + gl / 0.16) * smoothstep(0.0, 0.16, dz);
  return mix(c, haze, fog(t / 6200.0));
}
${SRGB_ENCODE_GLSL}
void main() {
  vec2 q = (vUv * 2.0 - 1.0) * vec2(1.0, uAspect);
  vec3 s;
  bool inside = true;
  int pj = int(uView.x + 0.5);
  /* 画面の中央の 1 画素の角 */
  float px = (pj == 2 ? 2.0 * tan(uView.y / 2.0) : uView.y) * dFdx(vUv.x);
  if (pj == 1) {
    /* 全天は円が画面の短い辺に収まるように */
    if (uAspect < 1.0) q /= uAspect;
    float R = length(q);
    inside = R <= 1.0;
    float th = 2.0 * asin(min(R, 1.0) / sqrt(2.0)), a = atan(-q.x, -q.y) + uView.z;
    s = vec3(sin(th) * cos(a), -sin(th) * sin(a), cos(th));
  } else {
    float al = uView.w, az = uView.z;
    vec3 f = vec3(cos(al) * cos(az), -cos(al) * sin(az), sin(al)), r = normalize(vec3(-sin(az), -cos(az), 0.0)), u = cross(r, f);
    float R = length(q), th, ph = atan(q.y, q.x);
    if (pj == 0) th = 2.0 * asin(clamp(R * sin(uView.y / 4.0), 0.0, 1.0));
    else th = atan(R * tan(uView.y / 2.0));
    s = cos(th) * f + sin(th) * (cos(ph) * r + sin(ph) * u);
  }
  if (!inside) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
  /* 見かけの向き → 真の向き（全天図は真の向きで引く。空・雲・光源の円盤は見かけの向きどうしで比べる） */
  float aApp = asin(clamp(s.z, -1.0, 1.0)) * 180.0 / PI, aTrue = trueAlt(aApp) * PI / 180.0;
  vec2 hz = normalize(s.xy + 1e-9);
  vec3 sv = vec3(hz * cos(aTrue), sin(aTrue));
  vec3 L = vec3(cos(uElevApp), 0.0, sin(uElevApp));
  float cosT = clamp(dot(s, L), -1.0, 1.0), th = acos(cosT);
  float E = uSrc.y;
  vec3 col;
  bool only = uMode.y > 0.5;
  if (aApp < 0.0) {
    /* 「ハロだけ」の間は、計算したハロのない地平線の下を黒くする */
    vec3 zen = texture(uSky, vec2(0.5, 1.0)).rgb;
    vec3 hzc = texture(uSky, skyUv(vec3(hz, 0.02))).rgb;
    col = vec3(0.0);
    if (!only) {
      vec3 dl = uSrcT * (1.0 - texture(uIll, skyUv(L)).a * 0.6), hz2 = hzc * 0.9;
      col = E * (uSea == 0 ? snowland(s, L, dl * 0.22, zen * 1.1, hz2, px) : sea(s, L, dl, hz2, px));
    }
  } else {
    vec2 uv = skyUv(s);
    vec4 il = texture(uIll, uv);
    vec3 sky = texture(uSky, uv).rgb;
    float fs = uMode.x, sd = uMode.w;
    float diff = 0.5 * exp(-th * th / (2.0 * sd * sd)) / (2.0 * PI * sd * sd);
    vec3 h = halo(sv);
    if (only) col = E * il.rgb * il.a * 0.5 * h;
    else col = E * (sky + il.rgb * il.a * (0.5 * ((1.0 - fs) * hg(cosT, 0.62) + fs * h) + diff)) + uNight;
    /* 光源の円盤（雲で弱まる） */
    if (th < uSrc.x && !only) col += E * uSrcT * (1.0 - texture(uIll, skyUv(L)).a) / (PI * uSrc.x * uSrc.x);
  }
  col *= uSrcCol * uMode.z;
  float m = min(col.r, min(col.g, col.b));
  if (m < 0.0) {
    float y = max(0.0, dot(col, vec3(0.2126, 0.7152, 0.0722)));
    col = y + (y / (y - m)) * (col - y);
  }
  vec3 v = 1.0 - exp(-max(col, 0.0));
  o = vec4(srgbEncode(v), 1.0);
}`;
