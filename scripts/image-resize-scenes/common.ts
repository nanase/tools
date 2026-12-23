/** 見本の画像の経路追跡の共通部分（GLSL）。場面は map・material・sky・camera を書く */
export const HEAD = `#version 300 es
precision highp float;
precision highp int;
uniform vec2 R;
uniform int F;
uniform sampler2D prev;
out vec4 o;
const float PI = 3.14159265;
uvec4 S;
void pcg(){ S = S * 1664525u + 1013904223u; S.x += S.y*S.w; S.y += S.z*S.x; S.z += S.x*S.y; S.w += S.y*S.z; S ^= S >> 16u; S.x += S.y*S.w; S.y += S.z*S.x; S.z += S.x*S.y; S.w += S.y*S.z; }
vec2 rnd2(){ pcg(); return vec2(S.xy) / 4294967296.0; }
float rnd(){ return rnd2().x; }
/* 決まった種のノイズ */
float h11(float n){ uint x = uint(int(floor(n)) + 32768) * 1597334677u; x ^= x >> 15u; x *= 2246822519u; x ^= x >> 13u; return float(x & 0xffffffu) / 16777216.0; }
float h21(vec2 p){ ivec2 q = ivec2(floor(p)); uint x = uint(q.x + 40000) * 1597334677u ^ uint(q.y + 40000) * 3812015801u; x ^= x >> 15u; x *= 2246822519u; x ^= x >> 13u; return float(x & 0xffffffu) / 16777216.0; }
float vn(vec2 p){ vec2 i = floor(p), f = p - i; f = f*f*(3.0-2.0*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++){ s += a * vn(p); p = mat2(1.6,1.2,-1.2,1.6) * p; a *= 0.5; } return s; }
float vn3(vec3 p){ float z = floor(p.z), f = p.z - z; f = f*f*(3.0-2.0*f); return mix(vn(p.xy + z*37.3), vn(p.xy + (z+1.0)*37.3), f); }
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c,-s,s,c); }
/* 距離の関数 */
float box(vec3 p, vec3 b){ vec3 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0); }
float rbox(vec3 p, vec3 b, float r){ return box(p, b - r) - r; }
float box2(vec2 p, vec2 b){ vec2 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }
float cylY(vec3 p, float r, float h){ vec2 q = vec2(length(p.xz) - r, abs(p.y) - h); return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }
float cap(vec3 p, vec3 a, vec3 b, float r){ vec3 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0.0, 1.0)) - r; }
float coneY(vec3 p, float r, float h){ vec2 q = vec2(length(p.xz), p.y), n = normalize(vec2(h, r)); return max(dot(q - vec2(r, 0.0), n), -p.y); }
/* いちばん近い物。x は距離、y は材質の番号 */
void add(inout vec2 r, float d, float m){ if (d < r.x) r = vec2(d, m); }
struct Mat { vec3 col; float f0; float rough; vec3 emit; };
`;

export const TAIL = `
vec2 march(vec3 ro, vec3 rd, float tmax, int steps){
  float t = 0.0, m = -1.0;
  for (int i = 0; i < steps; i++){
    vec2 h = map(ro + rd * t);
    if (h.x < EPS * (1.0 + t * EPSK)) { m = h.y; break; }
    t += h.x * STEP;
    if (t > tmax) break;
  }
  return vec2(t, t > tmax ? -1.0 : m);
}
vec3 normalAt(vec3 p, float t){
  vec2 e = vec2(1.0, -1.0) * max(0.0004, EPS * (1.0 + t * EPSK) * 0.8);
  return normalize(e.xyy*map(p+e.xyy).x + e.yyx*map(p+e.yyx).x + e.yxy*map(p+e.yxy).x + e.xxx*map(p+e.xxx).x);
}
vec3 basis(vec3 n, vec3 l){ vec3 a = abs(n.y) < 0.99 ? vec3(0,1,0) : vec3(1,0,0), u = normalize(cross(a, n)); return u*l.x + cross(n,u)*l.y + n*l.z; }
vec3 trace(vec3 ro, vec3 rd){
  vec3 L = vec3(0), T = vec3(1);
  bool spec = true;
  for (int b = 0; b < BOUNCES; b++){
    vec2 h = march(ro, rd, TMAX, b == 0 ? 400 : 160);
    if (h.y < 0.0){ vec3 s = sky(ro, rd, spec); L += T * (b == 0 ? s : min(s, vec3(6))); break; }
    vec3 p = ro + rd * h.x, n = normalAt(p, h.x);
    if (dot(n, rd) > 0.0) n = -n;
    vec3 ng = n;
    Mat m = material(h.y, p, n, h.x);
    L += T * m.emit;
    float e = EPS * (1.0 + h.x * EPSK) * 3.0;
    vec3 q = p + ng * e;
    vec2 u = rnd2();
    float fr = m.f0 + (1.0 - m.f0) * pow(1.0 - max(0.0, dot(n, -rd)), 5.0) * (1.0 - m.rough);
    if (m.f0 <= 0.0) fr = 0.0;
#ifdef FLOOR_FR
    /* 市松の床が、遠くでも映り込みに負けずに見えるようにする */
    if (m.f0 < 0.05) fr = min(fr, FLOOR_FR);
#endif
    if (rnd() < fr){
      vec3 r = reflect(rd, n);
      float k = m.rough * m.rough;
      float c = pow(u.x, k / (1.0 + k)), s = sqrt(max(0.0, 1.0 - c*c));
      if (k > 0.0) r = basis(r, vec3(cos(2.0*PI*u.y)*s, sin(2.0*PI*u.y)*s, c));
      if (dot(r, ng) < 0.0) r = reflect(r, ng);
      if (m.f0 > 0.4) T *= m.col;
      rd = r; ro = q; spec = true;
      continue;
    }
    if (m.f0 > 0.4) break;
    /* 太陽 */
    vec2 v = rnd2();
    vec3 sd = normalize(SUN + basis(SUN, vec3(cos(2.0*PI*v.y), sin(2.0*PI*v.y), 0.0)) * sqrt(v.x) * SUNR);
    float nl = dot(n, sd);
    if (nl > 0.0 && dot(ng, sd) > 0.0){
      vec2 s = march(q, sd, SHMAX, 160);
      if (s.y < 0.0) L += T * m.col * SUNC * nl;
    }
    T *= m.col;
    float r = sqrt(u.x), a = 2.0*PI*u.y;
    rd = basis(n, vec3(r*cos(a), r*sin(a), sqrt(1.0-u.x)));
    if (dot(rd, ng) < 0.0) rd = reflect(rd, ng);
    ro = q; spec = false;
    if (b > 1){ float k = max(T.r, max(T.g, T.b)); if (rnd() > k) break; T /= k; }
  }
  return L;
}
void main(){
  S = uvec4(gl_FragCoord.xy, uint(F), 7u); pcg(); pcg();
  vec2 j = rnd2(), px = vec2(gl_FragCoord.x - 0.5, R.y - gl_FragCoord.y - 0.5) + j;
  vec3 ro, rd;
  camera((px - R * 0.5) / R.y * vec2(1, -1), ro, rd);
  vec3 c = trace(ro, rd);
  if (any(isnan(c)) || any(isinf(c))) c = vec3(0);
  o = texelFetch(prev, ivec2(gl_FragCoord.xy), 0) + vec4(min(c, vec3(12)), 1);
}`;

/**
 * 光の量から sRGB への直し方。expo は露出の倍率。knee までは光の量に比例させ、その上をなだらかに丸めて white で白にする。
 * keep は、明るい所で色あいを保つ度合い（0〜1）。0 では色が白へ寄り、1 では明るい所が濁る
 */
export interface Tone {
  expo: number;
  knee: number;
  white: number;
  keep: number;
}
export const TONE = `#version 300 es
precision highp float;
uniform sampler2D prev;
uniform vec4 T;
out vec4 o;
float f(float x){ if (x < T.y) return x; float t = (x - T.y) / (1.0 - T.y), w = (T.z - T.y) / (1.0 - T.y); return T.y + (1.0 - T.y) * min(1.0, t * (1.0 + t / (w * w)) / (1.0 + t)); }
float g(float x){ return x <= 0.0031308 ? 12.92 * x : 1.055 * pow(x, 1.0/2.4) - 0.055; }
void main(){
  vec4 s = texelFetch(prev, ivec2(gl_FragCoord.xy), 0);
  vec3 c = s.rgb / s.a * T.x;
  float m = max(max(c.r, c.g), max(c.b, 1e-6));
  c = mix(vec3(f(c.r), f(c.g), f(c.b)), c * f(m) / m, T.w);
  o = vec4(g(c.r), g(c.g), g(c.b), 1);
}`;
