/** ピットの並びとレーザーの光を、読み取り側から見た立体で描くシェーダ。長さの単位は µm で、Y が読み取り側を向く */
import { INDEX, PIT_WIDTH, SPOT_N, SPOT_STEP, SUB } from './optics';
import { BIT, BITS } from './tracks';
import { TRACK } from './travel';

/** ピットの端までの距離の表の、1 ビットあたりの数と画像の大きさ */
export const EDGE_N = BITS * SUB,
  EDGE_W = 1024,
  EDGE_H = Math.ceil(EDGE_N / EDGE_W);

export const VERT = `#version 300 es
in vec2 aPos;
void main() { gl_Position = vec4(aPos, 0., 1.); }`;

export const FRAG = `#version 300 es
precision highp float;
uniform sampler2D uEdge, uSpot;
uniform vec2 uRes;
uniform vec3 uEye, uX, uY, uZ;
uniform float uAt, uDepth, uFocus, uOff, uLens;
out vec4 color;
const float PER = ${(SUB / BIT).toFixed(6)}, HALF = ${(PIT_WIDTH / 2).toFixed(3)}, GAP = ${TRACK.toFixed(2)};
const vec3 LIGHT = vec3(1., .10, .055);

vec3 ends(int i) {
  i = int(mod(float(i), ${EDGE_N}.));
  return texelFetch(uEdge, ivec2(i % ${EDGE_W}, i / ${EDGE_W}), 0).rgb;
}
/* ピットのふちまでの距離。内側が正 */
float inside(vec2 q) {
  float k = round(q.y / GAP), z = abs(q.y - k * GAP),
        u = (q.x + uAt + 7.3 * step(1.5, abs(k))) * PER - .5, f = floor(u);
  vec3 s = mix(ends(int(f)), ends(int(f) + 1), u - f);
  float m = mod(k + 1., 3.), x = m < .5 ? s.r : m < 1.5 ? s.g : s.b;
  return HALF - length(vec2(max(HALF - x, 0.), z));
}
float high(vec2 q) { return uDepth * smoothstep(-.07, .07, inside(q)); }
float spot(float r) { return texture(uSpot, vec2((r / ${SPOT_STEP} + .5) / ${SPOT_N}., .5)).r; }

void main() {
  vec2 v = (gl_FragCoord.xy * 2. - uRes) / uRes.y;
  vec3 d = normalize(uX * v.x + uY * v.y - uZ * uLens);
  /* ピットの頂の高さから面まで進み、当たった所を求める */
  float t = (uDepth - uEye.y) / d.y, t1 = -uEye.y / d.y, dt = (t1 - t) / 28.;
  vec3 p = uEye + d * t1;
  if (uDepth > .004) for (int i = 0; i < 28; i++) {
    vec3 q = uEye + d * (t + dt * float(i));
    if (q.y <= high(q.xz)) { p = q; break; }
  }
  const float E = .012;
  float h[3];
  for (int i = 0; i < 3; i++) h[i] = high(p.xz + E * vec2(i == 1, i == 2));
  vec3 n = normalize(vec3(h[0] - h[1], E, h[0] - h[2])), r = reflect(d, n);
  /* 反射膜に、明るい所と暗い所が映る */
  float sky = smoothstep(-.1, 1., r.y), lamp = smoothstep(.35, 1., dot(r, normalize(vec3(-.5, .75, -.45))));
  vec3 c = mix(vec3(.045, .05, .06), vec3(.30, .33, .37), sky) + vec3(.62, .64, .66) * lamp * lamp;
  c *= .72 + .28 * smoothstep(-.35, .1, inside(p.xz) + step(uDepth * .5, h[0]));
  c *= exp(-max(0., length(p - uEye) - 7.) * .055);
  /* 読むトラックを明るくする */
  c *= mix(.66, 1., smoothstep(.8, .62, abs(p.z)));
  vec2 s = p.xz - vec2(0., uOff);
  float a = 1. - exp(-spot(length(s)) * (1.3 + uFocus * 2.5));
  c += LIGHT * a * 1.15 + vec3(1., .5, .32) * pow(a, 6.) * .9;
  /* 降りてくる光の円すい。目までの間に通る所の明るさを足す */
  float from = (4.2 - uEye.y) / d.y, st = (length(p - uEye) - from) / 26., sum = 0.;
  for (int i = 0; i < 26; i++) {
    vec3 q = uEye + d * (from + st * (float(i) + .5));
    vec2 o = q.xz - vec2(0., uOff);
    float y = q.y - uFocus * ${INDEX}, w = .17 + .0918 * y * y;
    sum += st * exp(-2. * dot(o, o) / w) / pow(w, .72) * smoothstep(4.2, 2.6, q.y);
  }
  c += LIGHT * sum * .24;
  c /= 1. + .28 * max(c.r, max(c.g, c.b));
  color = vec4(pow(c, vec3(1. / 2.2)), 1.);
}`;
