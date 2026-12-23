/** 高い所から見た駅: 線路と架線、瓦屋根のホーム、窓の並ぶ電車、れんがの駅舎。平行投影 */
import type { Tone } from './common';

export const T: Tone = { expo: 0.46, knee: 0.4, white: 1.7, keep: 0.5 };
export const GLSL = `
#define EPS 0.0025
#define EPSK 0.0
#define STEP 0.88
#define TMAX 120.0
#define SHMAX 40.0
#define BOUNCES 4
const vec3 SUN = normalize(vec3(-0.62, 0.86, -0.28));
const vec3 SUNC = vec3(3.5, 3.15, 2.6);
const float SUNR = 0.036;
/* 線路は x の向き。z = 0 と 4 の 2 本、ホームは z = 7.4、駅舎は z = 13 */
float railTrack(vec3 p, float z, inout vec2 r){
  float a = abs(abs(p.z - z) - 0.55);
  add(r, max(max(a - 0.035, abs(p.y - 0.24) - 0.05), -9.0), 3.0);
  float x = mod(p.x, 0.62) - 0.31;
  add(r, box(vec3(x, p.y - 0.13, p.z - z), vec3(0.12, 0.06, 1.02)), 4.0);
  return 0.0;
}
void train(vec3 p, inout vec2 r){
  float bb = box(p - vec3(0, 2.3, 0), vec3(16.4, 2.45, 1.3));
  if (bb > 0.3){ r.x = min(r.x, bb); return; }
  float L = 7.8, c = clamp(floor(p.x / L + 0.5), -1.0, 1.0);
  vec3 q = p - vec3(c * L, 1.95, 0);
  float body = rbox(q, vec3(3.72, 1.30, 1.12), 0.16);
  /* 窓のくぼみ */
  float wx = mod(q.x + 0.42, 0.84) - 0.42;
  float win = max(box2(vec2(wx, q.y - 0.36), vec2(0.31, 0.36)), 1.02 - abs(q.z));
  float door = max(box2(vec2(abs(q.x) - 2.10, q.y + 0.10), vec2(0.46, 0.95)), 1.07 - abs(q.z));
  body = max(body, -max(win, 0.54 - abs(abs(q.x) - 2.10)));
  body = max(body, -max(door, -max(box2(vec2(abs(abs(q.x) - 2.10) - 0.21, q.y + 0.10), vec2(0.18, 0.88)), abs(q.z) - 1.10)));
  add(r, body, 5.0);
  float gl = box(q - vec3(0, 0.34, 0), vec3(3.4, 0.42, 1.035));
  add(r, gl, 6.0);
  /* 台車と連結の幌 */
  float w = abs(abs(q.x) - 2.55), wd = abs(w - 0.42);
  add(r, max(length(vec2(wd, q.y + 1.45)) - 0.30, abs(abs(q.z) - 0.55) - 0.06), 3.0);
  add(r, box(vec3(w, q.y + 1.38, abs(q.z) - 0.75), vec3(0.72, 0.10, 0.06)), 7.0);
  add(r, box(vec3(abs(p.x) - L * 0.5, q.y + 0.05, q.z), vec3(0.22, 1.05, 0.75)), 7.0);
  /* 屋根の冷房と細い溝 */
  add(r, rbox(vec3(abs(q.x) - 1.7, q.y - 1.42, q.z), vec3(0.85, 0.16, 0.62), 0.05), 8.0);
  /* パンタグラフ */
  vec3 g = p - vec3(0.0, 3.40, 0);
  float pa = min(cap(vec3(g.x, g.y, abs(g.z) - 0.35), vec3(-0.6, 0.0, 0), vec3(0.5, 0.45, -0.1), 0.03), cap(vec3(g.x, g.y, abs(g.z) - 0.35), vec3(0.5, 0.45, -0.1), vec3(-0.1, 1.02, -0.1), 0.025));
  pa = min(pa, box(g - vec3(-0.1, 1.04, 0), vec3(0.10, 0.03, 0.62)));
  add(r, pa, 3.0);
}
void person(vec3 p, float k, inout vec2 r){
  float d = max(length(p.xz) - 0.4, p.y - 1.9);
  if (d > 0.3){ r.x = min(r.x, d); return; }
  add(r, cap(p, vec3(0, 0.85, 0), vec3(0, 1.25, 0), 0.19), 30.0 + k);
  add(r, cap(vec3(abs(p.x) - 0.09, p.y, p.z), vec3(0, 0.08, 0), vec3(0, 0.75, 0), 0.085), 29.0);
  add(r, length(p - vec3(0, 1.63, 0)) - 0.15, 28.0);
  add(r, length(p - vec3(0, 1.68, 0.035)) - 0.155, 29.0);
}
float tree(vec3 p, float s){
  float bd = length(p - vec3(0, 1.7, 0) * s) - 1.6 * s;
  if (bd > 0.4) return bd;
  vec3 q = p / s;
  float d = length(q - vec3(0, 1.9, 0)) - 0.85;
  d = min(d, length(q - vec3(0.45, 1.5, 0.25)) - 0.62);
  d = min(d, length(q - vec3(-0.45, 1.55, -0.2)) - 0.60);
  d += 0.10 * sin(q.x * 8.0) * sin(q.y * 8.0) * sin(q.z * 8.0);
  return d * s * 0.7;
}
vec2 map(vec3 p){
  vec2 r = vec2(p.y, 1.0);
  /* 砕石の盛り */
  float bz = abs(p.z - 2.0) - 3.5;
  add(r, max((p.y - 0.10), bz) * 0.8 - 0.0, 2.0);
  if (p.y < 0.6){ railTrack(p, 0.0, r); railTrack(p, 4.0, r); } else r.x = min(r.x, p.y - 0.34);
  train(p - vec3(-1.6, 0.28, 4.0), r);
  /* 架線の柱と線 */
  {
    float c = clamp(floor(p.x / 9.0 + 0.5), -2.0, 2.0); vec3 q = vec3(p.x - c * 9.0 - 3.4, p.y, p.z);
    if (q.x < -4.5) q.x += 9.0;
    float d = min(box(q - vec3(0, 3.1, -1.75), vec3(0.09, 3.1, 0.09)), box(q - vec3(0, 3.1, 5.75), vec3(0.09, 3.1, 0.09)));
    float be = box(q - vec3(0, 5.95, 2.0), vec3(0.07, 0.25, 3.8));
    float zz = abs(mod(q.z, 0.8) - 0.4) - 0.2;
    be = max(be, -max(box2(vec2(q.y - 5.95, 0.0), vec2(0.17, 1.0)), 0.045 - abs(zz * 0.8 - (q.y - 5.95) * 0.5)));
    d = min(d, be * 0.8);
    add(r, d, 9.0);
    add(r, min(cylY(q - vec3(0, 5.45, 0.0), 0.05, 0.25), cylY(q - vec3(0, 5.45, 4.0), 0.05, 0.25)), 10.0);
    float sag = 5.18 - 0.32 * (1.0 - pow(abs(mod(p.x - 3.4 + 4.5, 9.0) - 4.5) / 4.5, 2.0)) ;
    float w = min(abs(p.z), abs(p.z - 4.0));
    float wi = min(length(vec2(w, p.y - 4.74)), length(vec2(w, p.y - sag - 0.02)));
    add(r, (wi - 0.024) * 0.9, 11.0);
    float hx = mod(p.x, 1.5) - 0.75;
    add(r, max(length(vec2(w, hx)) - 0.013, max(4.74 - p.y, p.y - sag)), 11.0);
  }
  /* ホーム */
  add(r, box(p - vec3(0, 0.55, 8.0), vec3(40.0, 0.55, 2.35)), 12.0);
  {
    float bb = box(p - vec3(-1.0, 2.9, 8.2), vec3(11.6, 2.2, 2.5));
    if (bb < 0.3){
      /* 屋根: 波板の切妻と、木の柱 */
      vec3 q = p - vec3(-1.0, 4.35, 8.2);
      float az = abs(q.z), sl = (q.y + az * 0.34) * 0.947;
      float ro = max(max(abs(sl - 0.03 * abs(sin(q.x * PI / 0.30))) - 0.05, az - 2.25), abs(q.x) - 11.2);
      add(r, ro * 0.8, 13.0);
      add(r, max(length(vec2(q.z, q.y - 0.05)) - 0.10, abs(q.x) - 11.25), 14.0);
      float x = mod(q.x + 1.6, 3.2) - 1.6;
      float po = max(box(vec3(x, q.y + 1.75, q.z), vec3(0.09, 1.75, 0.09)), abs(q.x) - 11.0);
      po = min(po, max(min(cap(vec3(x, q.y, az), vec3(0, -1.0, 0), vec3(0, -0.42, 0.9), 0.05), box(vec3(x, q.y + 0.52, q.z), vec3(0.06, 0.06, 1.0))), abs(q.x) - 11.0));
      add(r, po, 15.0);
      /* 長椅子と駅名板 */
      float bx = mod(q.x + 3.2 + 1.6, 6.4) - 3.2;
      vec3 b = vec3(bx, q.y + 2.85, q.z);
      float sl2 = mod(b.z + 0.05, 0.10) - 0.05;
      add(r, max(min(box(b, vec3(0.8, 0.025, 0.26)), box(b - vec3(0, 0.30, 0.26), vec3(0.8, 0.22, 0.03))), abs(q.x) - 10.0), 15.0);
      add(r, max(box(vec3(abs(b.x) - 0.65, b.y + 0.2, b.z), vec3(0.04, 0.20, 0.22)), abs(q.x) - 10.0), 9.0);
    } else r.x = min(r.x, bb);
  }
  person(p - vec3(3.6, 1.1, 6.6), 0.0, r); person(p - vec3(-3.4, 1.1, 6.7), 1.0, r); person(p - vec3(6.9, 1.1, 6.9), 2.0, r); person(p - vec3(-7.0, 1.1, 6.5), 3.0, r); person(p - vec3(12.0, 1.1, 7.3), 1.0, r);
  /* 駅舎 */
  {
    vec3 q = p - vec3(1.5, 0, 14.4);
    float bb = box(q - vec3(0, 3.6, 0), vec3(6.2, 5.4, 3.6));
    if (bb < 0.3){
      float wall = box(q - vec3(0, 2.2, 0), vec3(5.4, 2.2, 2.6));
      float gab = max(max(abs(q.x) - 5.4, (q.y - 4.4) * 0.8 + (abs(q.z) - 2.6) * 0.6), 4.3 - q.y);
      wall = min(wall, gab);
      float wx = mod(q.x + 0.75, 1.5) - 0.75;
      float hole = max(max(box2(vec2(wx, q.y - 2.65), vec2(0.38, 0.75)), abs(abs(q.z) - 2.6) - 0.10), abs(q.x) - 5.0);
      wall = max(wall, -hole);
      add(r, wall, 16.0);
      float fr = max(max(box2(vec2(wx, q.y - 2.65), vec2(0.45, 0.82)), -box2(vec2(wx, q.y - 2.65), vec2(0.37, 0.74))), abs(abs(q.z) - 2.62) - 0.05);
      fr = min(fr, max(max(min(abs(wx), abs(q.y - 2.75)) - 0.025, box2(vec2(wx, q.y - 2.65), vec2(0.38, 0.75))), abs(abs(q.z) - 2.57) - 0.02));
      add(r, max(fr, abs(q.x) - 5.0), 17.0);
      vec2 sl = rot(-0.6435) * vec2(abs(q.z), q.y - 6.40);
      float row = fract(sl.x / 0.30);
      float rf = box2(vec2(sl.x - 1.80, sl.y - 0.05 - 0.05 * (row - 0.5) - 0.03 * abs(sin(q.x * PI / 0.32))), vec2(1.95, 0.07));
      add(r, max(rf, abs(q.x) - 5.75) * 0.7, 18.0);
      add(r, max(length(vec2(q.z, q.y - 6.42)) - 0.16, abs(q.x) - 5.8), 14.0);
      /* 時計の小屋根 */
      vec3 t = q - vec3(-2.6, 6.55, 0);
      add(r, box(t, vec3(0.72, 0.85, 0.72)), 17.0);
      add(r, max(dot(vec2(max(abs(t.x), abs(t.z)), t.y - 1.75), vec2(0.72, 0.69)), 0.80 - t.y), 14.0);
      add(r, max(length(vec2(t.x, t.y - 0.1)) - 0.50, abs(t.z + 0.72) - 0.04), 19.0);
      add(r, max(length(vec2(t.z, t.y - 0.1)) - 0.50, abs(t.x + 0.72) - 0.04), 19.0);
      add(r, min(min(cap(t - vec3(0, 0.1, -0.77), vec3(0), vec3(0.0, 0.38, 0), 0.03), cap(t - vec3(0, 0.1, -0.77), vec3(0), vec3(0.24, -0.10, 0), 0.035)), min(cap(t - vec3(-0.77, 0.1, 0), vec3(0), vec3(0.0, 0.38, 0), 0.03), cap(t - vec3(-0.77, 0.1, 0), vec3(0), vec3(0, -0.10, -0.24), 0.035))), 11.0);
      add(r, box(q - vec3(3.4, 6.9, 0.9), vec3(0.32, 0.95, 0.32)), 16.0);
      add(r, box(q - vec3(3.4, 7.85, 0.9), vec3(0.40, 0.07, 0.40)), 12.5);
    } else r.x = min(r.x, bb);
  }
  /* 手前の柵 */
  {
    float x = mod(p.x, 0.36) - 0.18, zf = p.z + 2.75;
    float f = max(min(max(abs(x) - 0.07, abs(zf) - 0.03), max(abs(abs(p.y - 0.62) - 0.24) - 0.05, abs(zf - 0.05) - 0.025)), p.y - 1.12);
    add(r, f * 0.9, 20.0);
  }
  /* 道の車 */
  {
    vec3 q = p - vec3(1.4, 0.0, -8.2);
    float bb = box(q - vec3(0, 0.8, 0), vec3(1.9, 0.9, 0.9));
    if (bb < 0.3){
      float cabin = rbox(vec3(q.x + 0.15, q.y - 1.12, q.z), vec3(1.0 - 0.35 * (q.y - 0.85), 0.36, 0.66), 0.10) * 0.85;
      add(r, rbox(q - vec3(0, 0.62, 0), vec3(1.75, 0.30, 0.78), 0.12), 40.0);
      add(r, cabin, 41.0);
      add(r, max(length(vec2(abs(q.x) - 1.05, q.y - 0.32)) - 0.32, abs(abs(q.z) - 0.70) - 0.10), 7.0);
    } else r.x = min(r.x, bb);
  }
  /* 木 */
  r = r.x < 0.0 ? r : r;
  add(r, tree(p - vec3(-8.6, 0, 13.4), 1.7), 24.0); add(r, tree(p - vec3(-12.4, 0, 14.6), 1.4), 24.0); add(r, tree(p - vec3(10.6, 0, 13.6), 1.6), 24.0);
  add(r, tree(p - vec3(4.4, 0, -4.8), 1.15), 24.0); add(r, tree(p - vec3(-7.6, 0, -5.3), 1.3), 24.0); add(r, tree(p - vec3(-3.0, 0, -4.6), 0.9), 24.0); add(r, tree(p - vec3(14.0, 0, 11.6), 1.3), 24.0);
  return r;
}
Mat material(float id, vec3 p, inout vec3 n, float t){
  Mat m = Mat(vec3(0.5), 0.0, 0.5, vec3(0));
  if (id < 1.5){
    float a = fbm(p.xz * 1.3), b = vn(p.xz * 13.0);
    m.col = mix(vec3(0.10, 0.20, 0.055), vec3(0.23, 0.33, 0.10), a * 0.7 + b * 0.35);
    if (p.z > -11.6 && p.z < -7.0) {
      m.col = vec3(0.17) * (0.9 + 0.2 * b);
      if (abs(p.z + 9.3) < 0.07 && fract(p.x * 0.4) < 0.55) m.col = vec3(0.75);
      if (abs(p.z + 7.3) < 0.05 || abs(p.z + 11.3) < 0.05) m.col = vec3(0.7);
    }
    if (p.z > 10.35 && p.z < 11.9) m.col = vec3(0.50, 0.44, 0.36) * (0.9 + 0.2 * b);
  } else if (id < 2.5){
    vec2 c = p.xz * 6.0; float s = h21(c), s2 = vn(c * 1.7);
    m.col = mix(vec3(0.20, 0.18, 0.16), vec3(0.50, 0.46, 0.42), 0.5 * s + 0.5 * s2);
    n = normalize(n + 0.7 * vec3(h21(c + 9.0) - 0.5, 0, h21(c + 31.0) - 0.5));
  } else if (id < 3.5){ m.col = vec3(0.62, 0.60, 0.58); m.f0 = n.y > 0.7 ? 0.55 : 0.0; if (n.y <= 0.7) m.col = vec3(0.23, 0.14, 0.10); m.rough = 0.35; }
  else if (id < 4.5) m.col = vec3(0.24, 0.17, 0.12) * (0.75 + 0.5 * h11(floor(p.x / 0.62)));
  else if (id < 5.5){
    float y = p.y - 0.28; m.col = vec3(0.83, 0.80, 0.72);
    if (n.y > 0.8) m.col = vec3(0.46, 0.48, 0.50) * (fract(p.x / 0.21) < 0.12 ? 0.75 : 1.0);
    else if (y < 1.62 || (y > 2.82 && y < 3.05)) m.col = vec3(0.03, 0.26, 0.34);
    else if (y > 1.68 && y < 1.76) m.col = vec3(0.90, 0.45, 0.08);
    m.f0 = 0.04; m.rough = 0.3;
    /* 先頭の顔: 3 枚の窓・行き先・前灯 */
    if (n.x < -0.8 && p.x < -12.0){
      vec2 u = vec2(abs(p.z - 4.0), p.y - 2.23);
      if (u.y > 0.02 && u.y < 0.80 && u.x < 0.95 && abs(u.x - 0.34) > 0.035){ m.col = vec3(0.025, 0.035, 0.05); m.f0 = 0.12; m.rough = 0.0; m.emit = vec3(0.05, 0.06, 0.07); }
      if (abs(u.y - 0.98) < 0.10 && u.x < 0.42){ m.col = vec3(0.03); m.emit = abs(u.y - 0.98) < 0.045 && fract(u.x * 7.0) < 0.7 ? vec3(1.0, 0.55, 0.10) : vec3(0); }
      if (length(u - vec2(0.76, -0.52)) < 0.17){ m.col = vec3(0.2); if (length(u - vec2(0.76, -0.52)) < 0.12) m.emit = vec3(1.6, 1.45, 1.1); }
    }
  } else if (id < 6.5){
    float c = h11(floor((p.x + 1.6 + 0.42) / 0.84) + 11.0);
    m.col = vec3(0.03, 0.045, 0.06); m.f0 = 0.10; m.rough = 0.05; m.emit = c > 0.45 ? vec3(0.42, 0.31, 0.15) : vec3(0.06, 0.06, 0.05);
  } else if (id < 7.5) m.col = vec3(0.09, 0.09, 0.10);
  else if (id < 8.5) m.col = vec3(0.62, 0.63, 0.63) * (fract(p.x / 0.12) < 0.3 && n.y > 0.8 ? 0.6 : 1.0);
  else if (id < 9.5) m.col = vec3(0.34, 0.40, 0.42);
  else if (id < 10.5) m.col = vec3(0.75, 0.70, 0.62);
  else if (id < 11.5) m.col = vec3(0.03);
  else if (id < 12.4){
    m.col = vec3(0.58, 0.55, 0.50);
    if (n.y > 0.8){
      vec2 f = fract(p.xz / vec2(0.45)); m.col *= (f.x < 0.06 || f.y < 0.06) ? 0.72 : 0.92 + 0.12 * h21(p.xz / 0.45);
      if (p.z > 6.12 && p.z < 6.42) { vec2 d = fract((p.xz - vec2(0, 6.12)) / 0.10) - 0.5; m.col = length(d) < 0.3 ? vec3(0.92, 0.66, 0.10) : vec3(0.78, 0.52, 0.05); }
      if (p.z < 5.78) m.col = vec3(0.82);
    } else m.col *= fract(p.x / 1.2) < 0.03 ? 0.5 : 0.85;
  } else if (id < 12.8) m.col = vec3(0.55, 0.52, 0.48);
  else if (id < 13.5) m.col = vec3(0.16, 0.36, 0.33) * (0.9 + 0.2 * h11(floor(p.x / 1.8)));
  else if (id < 14.5) m.col = vec3(0.13, 0.26, 0.25);
  else if (id < 15.5) m.col = vec3(0.50, 0.31, 0.16);
  else if (id < 16.5){
    float row = floor(p.y / 0.125); vec2 u = vec2((abs(n.x) > 0.5 ? p.z : p.x) / 0.30 + 0.5 * mod(row, 2.0), p.y / 0.125), f = fract(u);
    m.col = (f.x < 0.08 || f.y < 0.15) ? vec3(0.58, 0.50, 0.42) : mix(vec3(0.40, 0.12, 0.07), vec3(0.58, 0.21, 0.12), h21(floor(u) + 50.0));
    if (p.y < 0.55) m.col = vec3(0.50, 0.48, 0.45);
  } else if (id < 17.5) m.col = vec3(0.86, 0.82, 0.73);
  else if (id < 18.5){ m.col = mix(vec3(0.15, 0.18, 0.23), vec3(0.25, 0.29, 0.36), h21(vec2(floor(p.x / 0.32), floor(length(vec2(abs(p.z - 14.4), p.y - 6.4)) / 0.30)))); m.f0 = 0.03; m.rough = 0.4; }
  else if (id < 19.5){
    /* 文字盤: 濃い輪と 12 の刻み */
    vec2 u = vec2(abs(n.z) > 0.5 ? p.x + 1.1 : p.z - 14.4, p.y - 6.65); float a = fract(atan(u.y, u.x) / PI * 6.0 + 0.5), l = length(u);
    m.col = l > 0.42 || (l > 0.32 && abs(a - 0.5) < 0.10) ? vec3(0.05, 0.12, 0.14) : vec3(0.95, 0.93, 0.86);
  }
  else if (id < 20.5) m.col = vec3(0.85, 0.83, 0.77);
  else if (id < 21.5){ m.col = vec3(0.30, 0.22, 0.16) * (0.75 + 0.5 * h11(floor(p.z / 0.3))) * (fract(p.z / 0.3) < 0.08 ? 0.5 : 1.0); }
  else if (id < 22.5) m.col = fract((p.y + (p.y > 2.2 ? p.x * 0.0 : 0.0)) / 0.52) < 0.5 ? vec3(0.92, 0.66, 0.05) : vec3(0.04);
  else if (id < 23.5) { m.col = vec3(0.5, 0.02, 0.02); m.emit = vec3(0.5, 0.02, 0.01); }
  else if (id < 24.5) m.col = mix(vec3(0.06, 0.16, 0.05), vec3(0.20, 0.33, 0.08), vn3(p * 5.0));
  else if (id < 28.5) m.col = vec3(0.75, 0.52, 0.38);
  else if (id < 29.5) m.col = vec3(0.07, 0.07, 0.10);
  else if (id > 40.5){ m.col = p.y > 1.42 ? vec3(0.62, 0.05, 0.03) : vec3(0.03, 0.045, 0.06); m.f0 = 0.08; m.rough = 0.05; }
  else if (id > 39.5){ m.col = vec3(0.62, 0.05, 0.03); m.f0 = 0.05; m.rough = 0.05; }
  else { float k = id - 30.0; m.col = k < 0.5 ? vec3(0.75, 0.12, 0.08) : k < 1.5 ? vec3(0.12, 0.28, 0.62) : k < 2.5 ? vec3(0.85, 0.78, 0.62) : vec3(0.16, 0.45, 0.25); }
  return m;
}
vec3 sky(vec3 ro, vec3 rd, bool full){ return mix(vec3(0.80, 0.80, 0.78), vec3(0.36, 0.55, 0.92), smoothstep(-0.1, 0.7, rd.y)) * 0.95; }
void camera(vec2 u, out vec3 ro, out vec3 rd){
  vec3 f = normalize(vec3(0.62, -0.60, 0.80)), r = normalize(cross(vec3(0,1,0), f)), v = cross(f, r);
  ro = vec3(1.2, 2.5, 7.0) - f * 46.0 + (u.x * r + u.y * v) * 17.4; rd = f;
}
`;
