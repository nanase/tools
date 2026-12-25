/** 部屋・影・赤外線を描くシェーダ */
import { LOBE } from './room';
import { WINDOW } from './shell';

/** 影の地図の一辺 */
export const SHADOW = 1024;
/** 光の届く距離の地図の一辺 */
export const MAP = 96;
/** 地図に入れる向きの広さ。リモコンから直接の光は軸から 52° まで、照り返しは 90° まで */
export const SPREAD = [Math.tan((52 * Math.PI) / 360), 1] as const;
/** 光の出る所の数。0・1 はリモコンから直接、2・3 は初めに当たった面からの照り返し */
export const LIGHTS = 4;

const f = (v: number): string => v.toFixed(5);
const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
precision highp sampler2DArray;
`;

/** 光の点滅と、さえぎられずに届く距離。w は光の出る所の番号 */
const LIGHT = `
uniform sampler2D env;       // 点滅の並び。行はリモコンごと
uniform sampler2DArray reach; // 向きごとの、初めに当たるまでの距離
uniform vec3 from[${LIGHTS}], axis[${LIGHTS}], side[${LIGHTS}];
uniform vec4 now, span, power, before; // before はリモコンから光の出る所までの道のり
uniform float idle, flight;

// 道のり d の所に、いま届いている光
float blink(float d, int w){
  float t = now[w] - (before[w] + d)*flight;
  if (t < 0. || t > span[w]) return idle;
  return max(idle, texture(env, vec2(t/span[w], (w & 1) == 0 ? .25 : .75)).r);
}
// 向き v の、地図の上の位置（0〜1）
vec2 place(vec3 v, int w){
  float k = w < 2 ? ${f(SPREAD[0])} : ${f(SPREAD[1])};
  vec2 q = vec2(dot(v, side[w]), dot(v, cross(axis[w], side[w])));
  return q/(1. + max(-.5, dot(v, axis[w])))/k*.5 + .5;
}
float lobe(float c){ return c > 0. ? pow(c, ${f(LOBE)}) : 0.; }`;

export const ROOM_V = `${HEAD}
layout(location=0) in vec3 p;
layout(location=1) in vec3 n;
layout(location=2) in vec3 c;
layout(location=3) in vec3 k;
uniform mat4 m, sm;
out vec3 P, N, C;
out vec4 Q;
out vec2 U;
flat out int K;
void main(){
  P = p; N = n; C = c; K = int(k.x + .5); U = k.yz;
  Q = sm*vec4(p + n*.012, 1.);
  gl_Position = m*vec4(p, 1.);
}`;

export const ROOM_F = `${HEAD}
in vec3 P, N, C;
in vec4 Q;
in vec2 U;
flat in int K;
out vec4 o;
uniform vec3 eye, sun, room;
uniform float day, tv, expo, show, dim;
uniform sampler2DShadow shadow;
uniform sampler2D scr;
${LIGHT}
float shade(){
  vec3 q = Q.xyz/Q.w*.5 + .5;
  if (any(lessThan(q.xy, vec2(0.))) || any(greaterThan(q, vec3(1.)))) return 1.;
  float s = 0.;
  for (int i = 0; i < 4; i++) s += texture(shadow, vec3(q.xy + (vec2(i & 1, i >> 1)*1.6 - .8)/${SHADOW}., q.z - .0012));
  return s*.25;
}
// 距離 d の所まで届いているか。隣の 4 つの向きをならす
float open(vec3 v, float d, int w){
  vec2 q = place(v, w)*${MAP}. - .5;
  vec2 f = fract(q);
  ivec2 i = ivec2(floor(q));
  float s = 0.;
  for (int a = 0; a < 2; a++) for (int b = 0; b < 2; b++) {
    ivec2 j = i + ivec2(a, b);
    if (j.x < 0 || j.y < 0 || j.x >= ${MAP} || j.y >= ${MAP}) continue;
    s += (a == 0 ? 1. - f.x : f.x)*(b == 0 ? 1. - f.y : f.y)*step(d, texelFetch(reach, ivec3(j, w), 0).r + .05);
  }
  return s;
}
// 窓から差す日の光。床や壁の点から太陽の向きへたどり、窓を通るかを見る
float sunny(){
  vec3 w = P + sun*(room.x - P.x)/sun.x;
  float z = abs(w.z - ${f((WINDOW.z0 + WINDOW.z1) / 2)});
  vec2 e = vec2(min(w.y - ${f(WINDOW.y0)}, ${f(WINDOW.y1)} - w.y), min(${f((WINDOW.z1 - WINDOW.z0) / 2)} - z, z - .02));
  e = smoothstep(vec2(0.), vec2(.05), e);
  return e.x*e.y;
}
vec3 tone(vec3 x){
  x *= expo;
  return pow(clamp((x*(2.51*x + .03))/(x*(2.43*x + .59) + .14), 0., 1.), vec3(1./2.2));
}
void main(){
  vec3 v = normalize(eye - P), n = normalize(N);
  if (dot(n, v) < 0.) n = -n;
  vec3 L;
  if (K == 1) L = C;
  else if (K == 2) {
    vec3 e = texture(scr, U).rgb;
    L = e*e*1.5/expo;
  } else {
    float s = shade(), up = n.y*.5 + .5;
    if (day > .5) {
      vec3 sky = vec3(.30, .34, .38)*max(0., n.x)*smoothstep(-1., 5.6, P.x);
      L = C*(mix(vec3(.34, .32, .30), vec3(.42, .45, .5), up) + sky);
      L += C*vec3(4.2, 3.7, 2.9)*max(0., dot(n, sun))*s*sunny();
    } else {
      L = C*mix(vec3(.17, .14, .12), vec3(.25, .23, .22), up);
      // 天井の照明と、つやのある面の照り
      vec3 l = vec3(2.7, 2.42, 2.6) - P;
      float d2 = dot(l, l);
      l /= sqrt(d2);
      L += C*vec3(3.5, 2.95, 2.3)*max(0., dot(n, l))/(d2 + .7)*s;
      if (K == 3) L += vec3(.5, .42, .33)*s*pow(max(0., dot(n, normalize(l + v))), 70.)*.55;
      // 床に立てた照明
      vec3 f = vec3(4.98, 1.3, .42) - P;
      float g = dot(f, f);
      L += C*vec3(1.3, .85, .45)*(.25 + .75*max(0., dot(n, f/sqrt(g))))/(g*2. + .25)*.42;
    }
    // テレビの画面の明かり
    vec3 t = vec3(3.55, 1.02, .34) - P;
    float g = dot(t, t);
    t /= sqrt(g);
    L += C*vec3(.55, .8, 1.)*tv*max(0., dot(n, t))*max(0., -t.z)/(g + .35)*(day > .5 ? .1 : .34);
  }
  vec3 k = tone(L)*(K == 2 ? mix(1., dim, .4) : dim);
  // 赤外線が当たった面
  if (show > 0.) {
    float ir = 0.;
    for (int w = 0; w < ${LIGHTS}; w++) {
      if (power[w] <= 0.) continue;
      vec3 u = P - from[w];
      float d = length(u);
      u /= d;
      float c = dot(u, axis[w]), cs = max(0., -dot(n, u));
      if (c <= 0.) continue;
      float I = w < 2 ? lobe(c)*(.3 + .7*cs)/(d*d*.3 + .45) : .5*c*cs/(d*d + .5);
      if (I < .004) continue;
      ir += I*power[w]*open(u, d, w)*blink(d, w);
    }
    k = 1. - (1. - k)*exp(-ir*vec3(.95, .42, 1.7));
  }
  o = vec4(k, 1.);
}`;

/** 光の進む向きに沿った面。点滅の並びが、進む光のしま模様になる */
export const FAN_V = `${HEAD}
layout(location=0) in vec4 a; // 軸に沿った距離・軸からの距離・軸のまわりの向き・光の出る所
uniform mat4 m;
uniform vec3 from[${LIGHTS}], axis[${LIGHTS}], side[${LIGHTS}];
out vec3 P;
flat out vec3 N;
flat out int W;
void main(){
  W = int(a.w + .5);
  vec3 e = side[W]*cos(a.z) + cross(axis[W], side[W])*sin(a.z);
  N = cross(axis[W], e);
  P = from[W] + axis[W]*a.x + e*a.y;
  gl_Position = m*vec4(P, 1.);
}`;
export const FAN_F = `${HEAD}
in vec3 P;
flat in vec3 N;
flat in int W;
out vec4 o;
uniform vec3 eye;
uniform float gain;
${LIGHT}
void main(){
  if (power[W] <= 0.) discard;
  vec3 v = P - from[W];
  float d = length(v);
  if (d < .015) discard;
  v /= d;
  vec2 q = place(v, W);
  if (any(lessThan(q, vec2(0.))) || any(greaterThan(q, vec2(1.)))) discard;
  if (d > texelFetch(reach, ivec3(min(ivec2(q*${MAP}.), ivec2(${MAP - 1})), W), 0).r) discard;
  float c = dot(v, axis[W]);
  // 面を真横から見る向きでは薄くする
  float k = abs(dot(normalize(eye - P), N));
  float I = W < 2
    ? lobe(c)*smoothstep(.8, .9, c)/(d*.42 + .62)*smoothstep(.02, .45, k)
    : .3*c*smoothstep(0., .25, c)/(d*d*.7 + .55)*smoothstep(.05, .6, k);
  I = 1. - exp(-1.6*I*power[W]*blink(d, W)*gain);
  o = vec4(vec3(.66, .34, 1.)*I, 0.);
}`;

/** 正面の光線と、受光部に届く光の道すじ。画面の上で決まった太さの線にする */
export const RAY_V = `${HEAD}
layout(location=0) in vec3 p;
layout(location=1) in vec3 q; // 線の少し先
layout(location=2) in vec4 a; // 道のり・線の左右・光の出る所・明るさ
layout(location=3) in float wide; // 太さの割合
uniform mat4 m;
uniform vec2 px;
out vec2 F;
out float G;
flat out int W;
void main(){
  vec4 A = m*vec4(p, 1.), B = m*vec4(q, 1.);
  vec2 d = normalize((B.xy/B.w - A.xy/A.w)*px);
  F = a.xy; W = int(a.z + .5); G = a.w;
  A.xy += vec2(-d.y, d.x)*a.y/px*A.w*2.*wide*max(2.6, px.y*.017/A.w);
  A.z -= .004*A.w;
  gl_Position = A;
}`;
export const RAY_F = `${HEAD}
in vec2 F;
in float G;
flat in int W;
out vec4 o;
${LIGHT}
void main(){
  // 送っていない間は、道すじだけを点線で示す
  if (now[W] < 0.) {
    o = vec4(vec3(.315, .277, .378)*step(.5, fract(F.x*8.))*step(abs(F.y), .45)*sqrt(min(1., G*1.25)), 0.);
    return;
  }
  float y = 1. - F.y*F.y;
  o = vec4(mix(vec3(.62, .24, 1.), vec3(1., .9, 1.), smoothstep(.55, .95, y))*blink(F.x, W)*G*smoothstep(0., .5, y), 0.);
}`;

export const DEPTH_V = `${HEAD}
layout(location=0) in vec3 p;
uniform mat4 sm;
void main(){ gl_Position = sm*vec4(p, 1.); }`;
export const DEPTH_F = `${HEAD}
void main(){}`;
