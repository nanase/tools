/**
 * 川の絵のシェーダ。座標は CSS の px で、X が右、Y が上、Z が手前。平行投影なので、図の横の位置はどの奥行きでも同じ。
 * 動かない景色（岸・川底）は大きさと配色が変わったときだけ描いて絵に残し、水面は毎コマ重ねる
 */

import { PALETTE_GLSL, STERN } from './river-scene';

const COMMON = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 size;      // 図の大きさ [CSS px]
uniform float dpr;
uniform vec2 pitch;     // 見下ろす角の sin・cos
uniform float zc;       // Z = 0 の水面が映る縦の位置
uniform float zNear;    // 手前の護岸の Z
uniform vec3 light;
${PALETTE_GLSL}
const float HM = 64.; // alpha に入れる深さの幅
float h1(ivec2 p){
  uint n = uint(p.x)*1597334677u ^ uint(p.y)*3812015801u;
  n = (n ^ (n >> 15u))*2654435769u; n ^= n >> 13u;
  return float(n & 0xffffffu)/16777215.;
}
int wrap(int a, int n){ return n > 0 ? ((a % n) + n) % n : a; }
// n > 0 なら横に n マスで繰り返す
float vn(vec2 p, int n){
  ivec2 i = ivec2(floor(p)); vec2 f = fract(p); f = f*f*f*(f*(f*6. - 15.) + 10.);
  int a = wrap(i.x, n), b = wrap(i.x + 1, n);
  return mix(mix(h1(ivec2(a, i.y)), h1(ivec2(b, i.y)), f.x), mix(h1(ivec2(a, i.y + 1)), h1(ivec2(b, i.y + 1)), f.x), f.y);
}
float vn(vec2 p){ return vn(p, 0); }
float fbm(vec2 p){ return vn(p)*.5 + vn(p*2.03 + 7.1)*.28 + vn(p*4.1 + 3.7)*.15 + vn(p*8.3)*.07; }
`;

const TERRAIN = `
// 護岸の高さ・岸の高さ・水の深さと深まり方・茂みの丈と、茂みのある Z と半径の範囲
const float QUAY_H = 9., BANK = 8., DEPTH = 42., SLOPE = 46., TALL = 1.15;
const vec2 BUSH_Z = vec2(-62., -17.), BUSH_R = vec2(8., 17.);
// 向こう岸の水際の Z
float shore(float x){ return 9.*(vn(vec2(x/61., 3.5)) - .5) + 5.*(vn(vec2(x/19., 9.5)) - .5); }
// 川底の高さ。d は水際からの距離
float bedOf(float d){ return d < 0. ? .4 : -DEPTH*(1. - exp(-d/SLOPE)); }
// 石: 近い 3 マスのうち最も高い所。y は石の番号（色）
vec2 rocks(vec2 p, float cell, float zLo, float zHi, float rLo, float rHi, float keep, int seed){
  float best = -99., id = 0.;
  int c = int(floor(p.x/cell));
  for(int i = c - 1; i <= c + 1; i++){
    float a = h1(ivec2(i, seed)), b = h1(ivec2(i, seed + 1)), r = mix(rLo, rHi, h1(ivec2(i, seed + 2)));
    if(h1(ivec2(i, seed + 3)) > keep) continue;
    vec2 q = p - vec2((float(i) + .2 + .6*a)*cell, 0.);
    float zz = mix(zLo, zHi, b), base = bedOf(zz);
    q.y -= shore(p.x - q.x) + zz;
    q = mat2(.8, .6, -.6, .8)*q; q.y *= 1.35;
    q += 1.6*(vec2(vn(p/4.), vn(p/4. + 9.)) - .5);
    float k = 1. - dot(q, q)/(r*r);
    float y = k > 0. ? base + r*1.05*sqrt(k) - r*.2 : -99.;
    if(y > best){ best = y; id = h1(ivec2(i, seed + 5)); }
  }
  return vec2(best, id);
}
// 茂み（丸い葉の塊）
float bushes(vec2 p, float cell, float zLo, float zHi, float rLo, float rHi, float keep, int seed){
  float best = -99.;
  int c = int(floor(p.x/cell));
  for(int i = c - 2; i <= c + 2; i++){
    float a = h1(ivec2(i, seed)), b = h1(ivec2(i, seed + 1)), r = mix(rLo, rHi, h1(ivec2(i, seed + 2)));
    if(h1(ivec2(i, seed + 3)) > keep) continue;
    vec2 q = p - vec2((float(i) + a)*cell, mix(zLo, zHi, b));
    float k = 1. - dot(q, q)/(r*r);
    if(k > 0.) best = max(best, r*TALL*sqrt(k)*(.8 + .4*vn(p/3.2 + float(i))));
  }
  return best;
}
// 河床の小石（ボロノイの丸い山）
vec2 pebble(vec2 p){
  ivec2 c = ivec2(floor(p)); float d = 9., id = 0.;
  for(int j = -1; j <= 1; j++) for(int i = -1; i <= 1; i++){
    ivec2 g = c + ivec2(i, j);
    vec2 q = vec2(g) + vec2(h1(g), h1(g + 77)) - p; float e = dot(q, q);
    if(e < d){ d = e; id = h1(g + 131); }
  }
  return vec2(sqrt(max(0., 1. - d*1.5)), id);
}
// 高さ（y）・材質（0 草 1 茂み 2 砂と小石 3 石 4 手前の護岸）・色の番号
vec3 land(vec2 p){
  float s = shore(p.x), d = p.y - s;
  float h, m; float id = 0.;
  if(d < 0.){
    float e = -d;
    h = BANK*smoothstep(0., BANK*1.5, e) + .06*e;
    h += 1.6*(vn(p/2.6) - .3)*smoothstep(2., 8., e);
    m = e < 3.5 + 3.*vn(p/7.) ? 2. : 0.;
  } else {
    h = -DEPTH*(1. - exp(-d/SLOPE));
    h -= 3.*(vn(p/vec2(60., 26.)) - .5)*smoothstep(4., 40., d);
    m = 2.;
  }
  if(m == 2.){ vec2 q = pebble(p/5.5); h += 1.5*q.x; id = q.y; }
  vec2 r = rocks(p, 58., -2., 9., 6., 11.5, .72, 11);
  vec2 r2 = rocks(p, 29., -3., 26., 3., 6., .7, 41);
  if(r2.x > r.x) r = r2;
  r.x += .8*vn(p/3.5);
  if(r.x > h && r.x > -40.){ h = r.x; m = 3.; id = r.y; }
  float b = bushes(p, 24., BUSH_Z.x, BUSH_Z.y, BUSH_R.x, BUSH_R.y, .8, 71);
  if(b > h){ h = b; m = 1.; }
  if(p.y > zNear){ h = QUAY_H; m = 4.; }
  return vec3(h, m, id);
}
vec3 normalAt(vec2 p){
  const float e = .7;
  return normalize(vec3(land(p - vec2(e, 0)).x - land(p + vec2(e, 0)).x, 2.*e, land(p - vec2(0, e)).x - land(p + vec2(0, e)).x));
}
vec3 albedo(vec3 l, vec2 p){
  if(l.y < .5) return mix(GRASS, BUSH, clamp(fbm(p/vec2(9., 7.))*1.5 - .25 + .35*(vn(p/1.7) - .5), 0., 1.));
  if(l.y < 1.5) return mix(BUSH, GRASS, .25 + .6*vn(p/2.4))*.86;
  if(l.y < 2.5) return mix(SAND, STONE, .75*l.z)*(.8 + .3*l.z);
  if(l.y < 3.5) return STONE*(.72 + .42*l.z)*(.9 + .2*vn(p/1.6));
  // 護岸の天端。縦の継ぎ目は目盛りと紛れるので描かない
  float q = p.y - zNear;
  return QUAY*(q < 9. ? 1.04 : .96)*(.96 + .08*vn(p/1.5))*(abs(q - 9.) < .5 ? .84 : 1.);
}
vec3 lit(vec3 l, vec2 p, float y){
  vec3 n = normalAt(p);
  if(l.y > 3.5) n = vec3(0, 1, 0);
  float sh = 1.;
  for(int i = 1; i <= 14; i++){
    float t = float(i*i)*.32 + .8;
    vec3 q = vec3(p.x, y, p.y) + light*t;
    sh = min(sh, 1. - smoothstep(-.2, 1.8, land(q.xz).x - q.y));
    if(sh < .02) break;
  }
  float k = max(0., dot(n, light));
  float occ = .62 + .38*smoothstep(-.2, 1., n.y);
  return albedo(l, p)*(AMBIENT*occ + SUN*k*sh);
}
`;

export const SCREEN_VERT = `#version 300 es
void main(){ gl_Position = vec4(vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.), 0., 1.); }`;

/** 動かない景色。rgb は光の当たった色、alpha は水面から測った高さ（0.5 が水面） */
export const STILL_FRAG = `${COMMON}
${TERRAIN}
out vec4 o;
void main(){
  vec2 s = vec2(gl_FragCoord.x, size.y*dpr - gl_FragCoord.y)/dpr;
  vec3 dir = vec3(0., -pitch.x, -pitch.y); // 視線の向き
  float yTop = 46.;
  // 高さ yTop の面から視線に沿って下りる
  float z0 = (s.y - zc + yTop*pitch.y)/pitch.x;
  vec3 p = vec3(s.x, yTop, z0);
  vec3 a = p; vec3 l;
  for(int i = 0; i < 260; i++){
    l = land(p.xz);
    if(p.y <= l.x) break;
    a = p;
    p += dir*max(.35, (p.y - l.x)*.32);
  }
  for(int i = 0; i < 7; i++){ vec3 m = .5*(a + p); if(m.y <= land(m.xz).x) p = m; else a = m; }
  l = land(p.xz);
  float y = l.x;
  vec3 c = lit(l, p.xz, y);
  // 濡れた水際は暗い
  if(y < 2.2 && l.y > 1.5 && l.y < 3.5) c *= mix(.72, 1., smoothstep(-.3, 2.2, y));
  o = vec4(c, clamp(.5 + y/(2.*HM), 0., 1.));
}`;

/** 水面。still の絵に、流れ・反射・航跡を重ねる */
export const WATER_FRAG = `${COMMON}
const float ROW = 21.; // 流れの筋の行の間隔
uniform sampler2D still;
uniform vec2 adv;       // 水の進んだ距離 [px]（7680 で折り返す）。y は少し遅い層
uniform float time;
uniform vec2 streak;    // 筋の長さ [px]（流れがなければ 0）・向き
uniform vec4 boat;      // X・Z・水に対する速さ（−1〜1）・推力（−1〜1）
uniform vec3 foam[40];  // X・経った割合 0〜1・濃さ
uniform vec3 wob[40];   // Z のずれ・大きさ
uniform int foams;
out vec4 o;
const int PER = 7680;
float layer(vec2 p, float a, vec2 l, float k){ return vn(vec2((p.x - a)/l.x, p.y/l.y + k), PER/int(l.x)); }
float wave(vec2 p){
  float h = 1.5*layer(p, adv.x, vec2(48., 13.), 0.) + .8*layer(p, adv.y, vec2(24., 7.), 40.)
    + .42*layer(p, adv.x, vec2(12., 4.), 90.) + .3*layer(p + time*vec2(.0, .9), adv.y, vec2(8., 5.), 140.);
  // 航跡: 船の後ろへ開く 2 本の波
  float v = boat.z, q = -(p.x - boat.x)*sign(v) - 8.;
  if(q > -26. && q < 230.){
    float dz = abs(p.y - boat.y), arm = dz - max(0., q + 24.)*.34 - 3., a = abs(v)*exp(-max(q, 0.)/75.);
    h += a*(2.6*exp(-arm*arm/9.) + .9*cos(q*.42 + dz*.25)*(1. - smoothstep(-3., 3., arm))*exp(-dz/40.));
  }
  return h;
}
float caustic(vec2 p){
  float a = layer(p, 0., vec2(12., 9.), time*.35), b = layer(p + 5., 0., vec2(8., 7.), 60. - time*.3);
  return pow(1. - abs(a + b - 1.), 7.);
}
// 流れの筋。頭（下流の側）が濃く、尾が消える
float streaks(vec2 p){
  if(streak.x < .5) return 0.;
  float z = p.y + 3.*(vn(vec2(p.x/70., p.y/40.)) - .5), r = floor(z/ROW), s = 0.;
  const float C = 96.;
  float x = (p.x - adv.x + h1(ivec2(int(r), 3))*C);
  for(int k = -1; k <= 1; k++){
    int c = int(floor(x/C)) + k, cw = wrap(c, PER/96);
    float a = h1(ivec2(cw, int(r) + 200)), b = h1(ivec2(cw, int(r) + 400));
    if(a > .72) continue;
    float len = streak.x*(.6 + .8*b), u = (x - (float(c) + b)*C)*streak.y/len; // 0 が頭、−1 が尾
    if(u > .04 || u < -1.) continue;
    float w = 1.05*(1. + u*.6), y = (z - (r + .3 + .4*a)*ROW);
    s = max(s, (1. - smoothstep(w*.25, w, abs(y)))*(1. + u)*(1. - smoothstep(-.04, .04, u)));
  }
  return s;
}
float foamAt(vec2 p){
  float s = 0.;
  for(int i = 0; i < foams; i++){
    vec2 q = p - vec2(foam[i].x, boat.y + wob[i].x);
    float r = wob[i].y; q.x *= .72;
    float d = dot(q, q)/(r*r);
    if(d < 1.) s += (1. - d)*foam[i].z*pow(1. - foam[i].y, 1.6);
  }
  return s;
}
void main(){
  vec2 s = vec2(gl_FragCoord.x, size.y*dpr - gl_FragCoord.y)/dpr;
  vec2 uv = vec2(gl_FragCoord.xy)/(size*dpr);
  vec4 b = texture(still, uv);
  if(b.a >= .5){ o = vec4(b.rgb, 1.); return; }
  vec2 p = vec2(s.x, (s.y - zc)/pitch.x);
  float d = (.5 - b.a)*2.*HM;
  const float e = .8;
  float h0 = wave(p);
  vec2 g = vec2(wave(p + vec2(e, 0.)) - h0, wave(p + vec2(0., e)) - h0)/e;
  vec3 n = normalize(vec3(-g.x*1.1, 1.6, -g.y*.8));
  vec4 bb = texture(still, uv - vec2(n.x, -n.z*pitch.x)*min(d, 24.)*.35/size);
  if(bb.a < .5){ b = bb; d = (.5 - b.a)*2.*HM; }
  vec3 T = exp(-d*vec3(.105, .058, .050)*1.1);
  float ca = caustic(p + n.xz*6.)*exp(-d*.06)*smoothstep(0., 4., d);
  vec3 c = b.rgb*(1. + .55*ca)*T + mix(SHALLOW, DEEP, smoothstep(4., 36., d))*(1. - T);
  // 空の映り込み。面の傾きで明暗が変わる
  vec3 view = vec3(0., pitch.x, pitch.y), r = reflect(-view, n);
  float fres = .04 + .96*pow(1. - max(0., dot(n, view)), 5.);
  c = mix(c, SKY, clamp(fres*1.2 + .22*clamp(dot(n.xz, normalize(light.xz)), -.4, .8), 0., .5));
  c *= 1. + .20*dot(n.xz, light.xz);
  c += SUN*.16*pow(max(0., dot(r, light)), 40.);
  // 水際の白い縁
  float rim = 1. - smoothstep(.2, 2.6, d + 1.2*(vn(vec2((p.x - adv.x)/8., p.y/5.), PER/8) - .3));
  c = mix(c, FOAM, .42*rim);
  c = mix(c, FOAM, .52*streaks(p)*smoothstep(3., 12., d));
  c *= mix(.62, 1., smoothstep(0., 9., zNear - p.y));
  // 航跡の泡
  if(abs(p.y - boat.y) < 34.){
    float f = foamAt(p), wx = p.x - adv.x + 5.*vn(vec2((p.x - adv.x)/6., p.y/3. + 20.), PER/6), wy = p.y + 5.*vn(vec2((p.x - adv.x)/8., p.y/5. + 70.), PER/8),
      nn = .3 + .55*vn(vec2(wx/3., wy/1.9), PER/3) + .45*vn(vec2(wx/10., wy/4.), PER/10);
    float v = boat.z, q = -(p.x - boat.x)*sign(v) - 8., dz = abs(p.y - boat.y), arm = dz - max(0., q + 24.)*.34 - 3.;
    float bow = q > -28. && q < 120. ? abs(v)*exp(-arm*arm/2.6)*exp(-max(0., q + 20.)/38.) : 0.;
    c = mix(c, FOAM, clamp(.6*(1. - exp(-1.3*f))*mix(.35, 1., smoothstep(.55, 1., nn)) + bow*.75*nn, 0., .8));
    // プロペラの水流: 推力と逆の向きへ伸びる
    float th = boat.w, u = -(p.x - (boat.x - ${STERN}.))*sign(th), L = 14. + 34.*abs(th);
    if(u > 0. && u < L){ float w = 2.2 + u*.13; c = mix(c, FOAM, .85*(1. - u/L)*exp(-dz*dz/(w*w))*nn*min(1., abs(th)*9.)); }
  }
  o = vec4(c, 1.);
}`;

export const MESH_VERT = `#version 300 es
layout(location=0) in vec3 p;
layout(location=1) in vec3 n;
layout(location=2) in vec3 c;
uniform vec2 size, pitch;
uniform float zc;
uniform vec3 at;     // 置く位置
uniform vec2 tilt;   // 前後・左右の傾き
uniform float grow;
uniform vec3 light;
uniform int pass;    // 0 影・1 映り込み・2 本体
out vec3 color; out vec3 nn; out float y;
vec3 turn(vec3 q){
  q = vec3(q.x*cos(tilt.x) - q.y*sin(tilt.x), q.x*sin(tilt.x) + q.y*cos(tilt.x), q.z);
  return vec3(q.x, q.y*cos(tilt.y) - q.z*sin(tilt.y), q.y*sin(tilt.y) + q.z*cos(tilt.y));
}
void main(){
  vec3 q = turn(p)*grow + at;
  y = q.y; color = c; nn = turn(n);
  if(pass == 0) q = vec3(q.xz - light.xz/light.y*max(0., q.y), 0.).xzy;
  if(pass == 1){ q.y = -q.y; }
  float sy = zc + q.z*pitch.x - q.y*pitch.y, d = q.z*pitch.y + q.y*pitch.x;
  gl_Position = vec4(q.x/size.x*2. - 1., 1. - sy/size.y*2., -d/900., 1.);
}`;
export const MESH_FRAG = `#version 300 es
precision highp float;
in vec3 color; in vec3 nn; in float y;
uniform highp vec3 light;
uniform vec3 amb, sun, deep;
uniform highp int pass;
out vec4 o;
void main(){
  if(pass == 0){ if(y < 0.) discard; o = vec4(deep*.25, .34); return; }
  vec3 n = normalize(nn);
  vec3 c = color*(amb*(.72 + .28*n.y) + sun*max(0., dot(n, light)));
  if(pass == 1){ if(y < 0.) discard; o = vec4(mix(c, deep, .35), .34*exp(-y/16.)); return; }
  if(y < 0.){ o = vec4(mix(deep, c, .75*exp(y/12.)), exp(y/12.)*.88); return; }
  o = vec4(c, 1.);
}`;
