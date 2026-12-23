#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform vec2 uRes;
uniform int uFrame;
uniform sampler2D uPrev;
uniform sampler2D uTex;
out vec4 outC;

const float PI = 3.14159265;
uint seed;
uint pcg() {
  uint s = seed;
  seed = s * 747796405u + 2891336453u;
  uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
float rnd() { return float(pcg() >> 8u) / 16777216.0; }
vec2 rnd2() { return vec2(rnd(), rnd()); }

mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
float h11(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { return .5 * noise(p) + .25 * noise(p * 2.03 + 7.1) + .125 * noise(p * 4.1 + 3.7) + .0625 * noise(p * 8.2 + 1.3); }

float sdBox(vec3 p, vec3 b) { vec3 q = abs(p) - b; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.); }
float sdBoxR(vec3 p, vec3 b, float r) { return sdBox(p, b - r) - r; }
float sdBox2(vec2 p, vec2 b) { vec2 q = abs(p) - b; return length(max(q, 0.)) + min(max(q.x, q.y), 0.); }
float sdSeg(vec3 p, vec3 a, vec3 b, float r) { vec3 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0., 1.)) - r; }
/* y 軸の円柱 */
float sdCyl(vec3 p, float r, float h) { vec2 d = vec2(length(p.xz) - r, abs(p.y) - h); return min(max(d.x, d.y), 0.) + length(max(d, 0.)); }
/* z 軸の輪 */
float sdTorus(vec3 p, float R, float r) { return length(vec2(length(p.xy) - R, p.z)) - r; }
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }

/** 当たった所の材質。gl は艶のある膜の強さ、ro はその粗さ、em は光る色 */
struct Mat { vec3 al; float gl; float ro; vec3 em; vec3 n; };

float D;
int M;
void add(float d, int m) { if (d < D) { D = d; M = m; } }
vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }
vec3 lin(float r, float g, float b) { return pow(vec3(r, g, b), vec3(2.2)); }
