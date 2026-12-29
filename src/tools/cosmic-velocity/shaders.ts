/** 背景を描くシェーダ。長さは、どれも縮尺（図の短い辺の半分）を 1 とする */
import { FOCAL } from './camera';

const HEAD = '#version 300 es\nprecision highp float;\n';
const F = FOCAL.toFixed(2);

/** 画面の一部だけを塗る四角。box は左下と右上（-1〜1） */
export const BOX_V = `${HEAD}
in vec2 p;
uniform vec4 box;
out vec2 q;
void main(){
  q = mix(box.xy, box.zw, p);
  gl_Position = vec4(q, 0., 1.);
}`;

/**
 * 地球。大砲の足もとの地面から地球全体までを、同じ式で描く。
 * 目の位置を地球の中心からではなく、大砲の下の地面からの距離で持ち、球との交点を (K/2)t² + bt + C = 0 で解く。
 * 地球の半径と比べて小さい距離でも桁が落ちないので、近づいても地平線が崩れない。
 * O は地面から見た目の位置、u・hd・sd は大砲の上・水平・奥の向き、bx・by・bz は地図の座標軸
 */
export const EARTH_F = `${HEAD}
in vec2 q;
out vec4 o;
uniform vec2 res, ctr;
uniform float size, K, C, scale, air, near;
uniform vec3 Q, O, u, hd, sd, sun, bx, by, bz;
uniform sampler2D day, night;

float hash(vec2 p){
  p = mod(p, 311.);
  vec3 a = fract(vec3(p.xyx) * .1031);
  a += dot(a, a.yzx + 33.33);
  return fract((a.x + a.y) * a.z);
}
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y);
}
/* 画面の 1 点の長さ ft に合わせた細かさのむら。縮尺を変えても見た目の細かさが変わらない */
float grain(vec2 p, float ft){
  float l = log2(max(ft, 1e-7) * 2.5), b = floor(l), r = l - b, s = 0., a = 0.;
  for (int i = 0; i < 6; i++) {
    float e = b + float(i), w = i == 0 ? 1. - r : i == 5 ? r : 1.;
    s += w * (noise(p * exp2(-e) + e * 17.3) - .5);
    a += w;
  }
  return s / a * 2.;
}
float fbm(vec2 p){
  float s = 0., a = .5;
  for (int i = 0; i < 5; i++) {
    s += a * noise(p);
    p = p * 2.03 + 7.1;
    a *= .5;
  }
  return s;
}

void main(){
  vec2 px = (q * .5 + .5) * res;
  vec3 d = normalize(vec3((px - ctr) / size, -${F}));
  float b = dot(Q, d), D2 = b * b - 2. * K * C;
  float cov = b < 0. ? clamp(D2 / max(fwidth(D2), 1e-12) + .5, 0., 1.) : 0.;
  float tg = b < 0. ? min(2. * C / (-b + sqrt(max(D2, 0.))), sqrt(2. * C / K)) : 1e9;
  vec3 col = vec3(0.);
  float a = 0.;

  if (cov > 0.) {
    vec3 X = O + tg * d, n = normalize(u + K * X);
    float ft = tg * scale / (size * ${F}), mu = max(0., -dot(n, d));
    vec2 uv = vec2(atan(dot(n, by), dot(n, bx)) / 6.2831853 + .5, .5 - asin(clamp(dot(n, bz), -1., 1.)) / 3.14159265);
    float lod = max(0., log2(ft / 9.78) + .5);
    vec3 D = pow(textureLod(day, uv, lod).rgb, vec3(2.2)), N = pow(textureLod(night, uv, lod).rgb, vec3(2.2));
    float l = dot(n, sun), s = smoothstep(-.12, .28, l);
    float sea = smoothstep(.02, .10, D.b - D.r * 1.05);
    D = mix(D, D * .45 + vec3(.008, .050, .115), sea);
    /* 近くでは写真の 1 点が大きくなりすぎるので、草地の色と細かなむらを足す */
    vec2 g = vec2(dot(X, hd), dot(X, sd)) * scale;
    D = mix(D, vec3(.085, .135, .04), near * exp(-dot(g, g) / 2.2e4) * .85);
    D *= 1. + grain(g, ft / sqrt(max(mu, .03))) * mix(.10, .75, near) * (1. - sea * .7);
    vec3 hv = normalize(sun - d);
    col = D * (max(l, 0.) * 2.1 * s + .05);
    col += vec3(.9, .85, .7) * pow(max(dot(n, hv), 0.), 60.) * .35 * sea * s;
    col += N * vec3(1., .82, .55) * 1.4 * (1. - smoothstep(-.18, .06, l));
    col *= cov;
    a = cov;
  }

  /* 高さ 2.5 km の雲 */
  float cC = C - 2.5 / scale, kc = 1. - smoothstep(${Math.log(120).toFixed(3)}, ${Math.log(900).toFixed(3)}, log(scale));
  float D4 = b * b - 2. * K * cC;
  if (kc > 0. && D4 > 0.) {
    float s4 = sqrt(D4);
    float tc = cC > 0. ? (b < 0. ? 2. * cC / (-b + s4) : -1.) : (b > 0. ? -2. * cC / (b + s4) : -1.);
    if (tc > 0. && tc < tg) {
      vec3 X = O + tc * d;
      vec2 g = vec2(dot(X, hd), dot(X, sd));
      float ca = smoothstep(.50, .72, fbm(g * scale / 7. + vec2(3.7, 1.9))) * kc * exp(-tc * scale / 160.) * .9;
      if (cC > 0.) ca *= smoothstep(.12, .6, length(g));
      col = mix(col, vec3(.86, .88, .9), ca);
      a = max(a, ca);
    }
  }

  /* 大気。高さ air ごとに薄くなる空気を、視線に沿って足す */
  float cA = C - 7. * air, D3 = b * b - 2. * K * cA;
  if (D3 > 0. && !(cA > 0. && b > 0.)) {
    float s3 = sqrt(D3), t0 = cA > 0. ? 2. * cA / (-b + s3) : 0.;
    float t1 = cA < 0. && b > 0. ? -2. * cA / (b + s3) : (-b + s3) / K;
    if (cov > 0.) t1 = mix(t1, min(t1, tg), cov);
    float dt = (t1 - t0) / 22., tau = 0., lg = 0.;
    for (int i = 0; i < 22; i++) {
      float t = t0 + (float(i) + .5) * dt, h = C + b * t + .5 * K * t * t, e = exp(-max(h, 0.) / air) * dt / air;
      tau += e;
      lg += e * smoothstep(-.18, .32, dot(normalize(u + K * (O + t * d)), sun));
    }
    lg /= max(tau, 1e-6);
    vec3 T = exp(-tau * mix(.30, 1., near) * vec3(.085, .20, .48));
    col = col * T + (1. - T) * lg * vec3(.80, .86, .92);
    a = max(a, clamp(max(max(1. - T.r, 1. - T.g), 1. - T.b) * lg * 1.25, 0., 1.));
  }
  o = vec4(pow(max(col, 0.), vec3(1. / 2.2)), a);
}`;

/** 太陽。円のまわりに光をにじませる */
export const SUN_F = `${HEAD}
in vec2 q;
out vec4 o;
uniform vec2 res, ctr;
uniform float r, al;
void main(){
  float d = length((q * .5 + .5) * res - ctr) / r;
  float g = exp(-max(0., d - 1.) * 1.1) * .55 + .20 / (1. + pow(d * .42, 2.6));
  vec3 c = mix(vec3(1., .72, .30) * g * smoothstep(15., 4., d), vec3(1., .96, .84), smoothstep(1., .86, d));
  o = vec4(c * al, 0.);
}`;

/** 点。p の座標軸を M で向け、O を足す。dir なら位置ではなく向きとして扱う（遠くの星） */
export const DOT_V = `${HEAD}
in vec3 p;
in vec4 c;
in float s;
uniform mat3 M;
uniform vec3 O;
uniform vec2 res, ctr;
uniform float size, k, mn, mx, dir;
out vec4 v;
void main(){
  vec3 q = M * p + O;
  float z = dir > .5 ? -q.z : ${F} - q.z;
  if (z < .05) {
    gl_Position = vec4(2., 2., 2., 1.);
    gl_PointSize = 1.;
    v = vec4(0.);
    return;
  }
  vec2 px = ctr + q.xy * (${F} / z) * size;
  gl_Position = vec4(px / res * 2. - 1., 0., 1.);
  float S = s * k * (dir > .5 ? 1. : ${F} / z), t = clamp(S, mn, mx);
  gl_PointSize = t;
  v = vec4(c.rgb, c.a * min(1., S * S / (t * t)));
}`;
export const DOT_F = `${HEAD}
in vec4 v;
out vec4 o;
uniform float al, soft;
void main(){
  vec2 d = gl_PointCoord * 2. - 1.;
  float r = dot(d, d);
  if (r > 1.) discard;
  float f = soft > .5 ? exp(-r * 3.6) - .027 : smoothstep(1., .2, r);
  o = vec4(v.rgb * v.a * f * al, 0.);
}`;
