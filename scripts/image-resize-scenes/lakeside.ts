/** 湖畔の家: 夕方の低い光、板張りの壁と瓦の屋根、桟橋と小舟、遠くの山と森 */
import type { Tone } from './common';

export const T: Tone = { expo: 0.62, knee: 0.4, white: 2.8, keep: 0.5 };
export const GLSL = `
#define EPS 0.0012
#define EPSK 0.35
#define STEP 0.85
#define TMAX 160.0
#define SHMAX 60.0
#define BOUNCES 5
const vec3 SUN = normalize(vec3(-0.80, 0.42, -0.62));
const vec3 SUNC = vec3(4.5, 2.95, 1.55);
const float SUNR = 0.012;
const vec3 HP = vec3(4.6, 0.62, 3.4);
const float HA = 0.50;
/* 家の座標: x は正面の横、z は奥 */
vec3 toHouse(vec3 p){ p -= HP; p.xz = rot(HA) * p.xz; return p; }
float shore(float z){ return -1.1 + 0.9 * sin(z * 0.23 + 0.6) + 0.35 * sin(z * 0.71) - 0.045 * z * z * step(z, 0.0) * 0.6 + max(0.0, z - 7.0) * 0.9; }
float ground(vec2 p){
  float d = p.x - shore(p.y);
  float y = 0.62 * smoothstep(-0.5, 1.5, d) - 0.35 * (1.0 - smoothstep(-2.0, 0.2, d));
  return y + 0.05 * (vn(p * 0.9) - 0.5) * smoothstep(0.5, 2.5, d);
}
float pathMask(vec2 p){
  /* 戸口から手前へ曲がる小道 */
  float t = clamp((1.2 - p.y) / 12.0, 0.0, 1.0), cx = 4.75 - 1.6 * t - 0.9 * sin(t * 4.0);
  return smoothstep(0.62, 0.5, abs(p.x - cx) + 0.12 * (vn(p * 5.0) - 0.5)) * step(p.y, 1.6);
}
float conifer(vec3 p, float h, float s){
  float bd = max(length(p.xz) - h * 0.32, p.y - h);
  if (bd > 0.6) return bd * 0.9;
  float d = cylY(p - vec3(0, h*0.1, 0), h * 0.022, h * 0.12);
  float a = atan(p.z, p.x);
  for (int i = 0; i < 6; i++){
    float k = float(i) / 6.0, y = h * (0.12 + 0.76 * k), r = h * 0.27 * (1.0 - k * 0.82);
    vec3 q = p - vec3(0, y, 0);
    float w = 1.0 + 0.10 * sin(a * 9.0 + float(i) * 2.1 + s) + 0.05 * sin(a * 23.0 + s * 3.0);
    d = min(d, coneY(vec3(q.x / w, q.y + 0.10 * length(q.xz), q.z / w), r, h * 0.27) * 0.75);
  }
  return d;
}
float leaf(vec3 p, float r){
  float d = length(p) - r;
  if (d > 0.5) return d - 0.2;
  return (d + 0.20 * r * (sin(p.x*7.0/r)*sin(p.y*7.0/r)*sin(p.z*7.0/r))) * 0.6;
}
float wireY(float x, float k){ return 6.15 - k * 0.0 + 0.012 * (x - 7.2) * (x - 7.2) - 0.0 ; }
vec2 map(vec3 p){
  vec2 r = vec2(p.y, 1.0);
  float g = (p.y - ground(p.xz)) * 0.8;
  add(r, g, 2.0);
  /* 家 */
  vec3 q = toHouse(p);
  float bd = box(q - vec3(0, 2.0, 0), vec3(2.9, 2.4, 2.6));
  if (bd < 0.4){
    float wall = box(q - vec3(0, 1.25, 0), vec3(2.1, 1.25, 1.8));
    /* 切妻: 棟は x の向き */
    float gab = max(max(abs(q.x) - 2.1, (q.y - 2.5) * 0.7 + (abs(q.z) - 1.8) * 0.714), 2.4 - q.y);
    wall = min(wall, gab);
    /* 窓と戸のくぼみ。正面は z = -1.8 */
    vec2 w1 = q.xy - vec2(-1.12, 1.45), w2 = q.xy - vec2(1.28, 1.45), dr = q.xy - vec2(0.18, 1.0);
    vec2 w3 = q.zy - vec2(0.0, 1.45);
    float hole = min(min(box2(w1, vec2(0.52, 0.48)), box2(w2, vec2(0.40, 0.48))), box2(dr, vec2(0.40, 0.92)));
    wall = max(wall, -max(hole, abs(q.z + 1.8) - 0.09));
    wall = max(wall, -max(box2(w3, vec2(0.62, 0.48)), abs(q.x + 2.1) - 0.09));
    add(r, wall, 3.0);
    /* 土台 */
    add(r, box(q - vec3(0, 0.02, 0), vec3(2.17, 0.20, 1.87)), 9.0);
    /* 窓の縁と桟 */
    float fz = abs(q.z + 1.82) - 0.05, fx = abs(q.x + 2.12) - 0.05;
    float fr = max(max(box2(w1, vec2(0.62, 0.58)), -box2(w1, vec2(0.51, 0.47))), fz);
    fr = min(fr, max(max(box2(w2, vec2(0.50, 0.58)), -box2(w2, vec2(0.39, 0.47))), fz));
    fr = min(fr, max(max(box2(dr, vec2(0.50, 1.02)), -box2(dr, vec2(0.39, 0.91))), fz));
    fr = min(fr, max(max(box2(w3, vec2(0.72, 0.58)), -box2(w3, vec2(0.61, 0.47))), fx));
    float mz = abs(q.z + 1.78) - 0.02, mx = abs(q.x + 2.08) - 0.02;
    fr = min(fr, max(min(max(min(abs(w1.x), abs(w1.y)) - 0.022, box2(w1, vec2(0.52,0.48))), max(min(abs(w2.x), abs(w2.y)) - 0.022, box2(w2, vec2(0.40,0.48)))), mz));
    fr = min(fr, max(max(min(min(abs(w3.x - 0.2), abs(w3.x + 0.2)), abs(w3.y)) - 0.022, box2(w3, vec2(0.62,0.48))), mx));
    /* 窓の下の台 */
    fr = min(fr, min(box(q - vec3(-1.12, 0.84, -1.90), vec3(0.70, 0.035, 0.10)), box(q - vec3(1.28, 0.84, -1.90), vec3(0.58, 0.035, 0.10))));
    /* 角の板 */
    fr = min(fr, max(min(abs(q.x - 2.1), abs(q.x + 2.1)) - 0.05, max(min(abs(q.z - 1.8), abs(q.z + 1.8)) - 0.05, abs(q.y - 1.3) - 1.2)));
    add(r, fr, 4.0);
    /* 花の鉢 */
    add(r, box(q - vec3(-1.12, 0.76, -1.98), vec3(0.5, 0.08, 0.09)), 6.0);
    add(r, (length(vec3(mod(q.x + 1.12 + 5.0, 0.2) - 0.1, q.y - 0.90, q.z + 1.98)) - 0.075 + max(0.0, abs(q.x + 1.12) - 0.45)) * 0.8, 15.0);
    /* 戸 */
    add(r, box(q - vec3(0.18, 1.0, -1.72), vec3(0.40, 0.92, 0.03)), 6.0);
    add(r, length(q - vec3(0.46, 0.98, -1.79)) - 0.035, 7.0);
    /* 屋根: 2 枚の斜めの板 */
    vec3 s = vec3(q.x, q.y - 3.90, abs(q.z));
    vec2 sl = rot(-0.7762) * vec2(s.z, s.y);
    float row = fract(sl.x / 0.2), dy = 0.035 * (row - 0.5);
    float tl = 0.022 * abs(sin(q.x * PI / 0.22));
    float rf = box2(vec2(sl.x - 1.60, sl.y - 0.42 - dy - tl), vec2(1.62, 0.05));
    add(r, max(rf, abs(q.x) - 2.45) * 0.7, 5.0);
    add(r, max(length(vec2(s.z, s.y + 0.02 - 0.58)) - 0.12, abs(q.x) - 2.47), 5.5);
    /* 破風の板 */
    add(r, max(box2(vec2(sl.x - 1.60, sl.y - 0.33), vec2(1.62, 0.09)), abs(abs(q.x) - 2.44) - 0.03), 4.0);
    /* 煙突 */
    vec3 c = q - vec3(1.30, 4.15, -0.55);
    add(r, box(c, vec3(0.24, 0.75, 0.24)), 8.0);
    add(r, box(c - vec3(0, 0.76, 0), vec3(0.31, 0.06, 0.31)), 9.0);
    /* 踏み段と灯り */
    add(r, box(q - vec3(0.18, -0.05, -2.10), vec3(0.62, 0.12, 0.30)), 9.0);
    add(r, box(q - vec3(0.80, 1.85, -1.92), vec3(0.05, 0.09, 0.05)), 16.0);
  } else r.x = min(r.x, bd);
  /* 柵: 家の前の左右。手前の線に沿って並べる */
  {
    vec3 f = p - vec3(1.35, 0.60, -1.2); f.xz = rot(0.20) * f.xz;
    float fb = box(f - vec3(3.0, 0.4, 0), vec3(4.6, 0.6, 0.1));
    if (fb < 0.3){
      float cell = floor(f.x / 0.27), x = f.x - (cell + 0.5) * 0.27;
      float ok = max(-(f.x + 1.35), min(abs(f.x - 2.50) , 9.0) < 0.75 ? 0.75 - abs(f.x - 2.50) : f.x - 7.3);
      float pk = max(max(abs(x) - 0.065, abs(f.z) - 0.018), max(-f.y - 0.2, (f.y - 0.72) + abs(x) * 0.9)) ;
      float ra = max(max(min(abs(f.y - 0.18), abs(f.y - 0.52)) - 0.04, abs(f.z - 0.035) - 0.018), -9.0);
      add(r, max(min(pk, ra), ok) * 0.8, 4.0);
    } else r.x = min(r.x, fb);
  }
  /* 電柱と電線 */
  {
    vec3 e = p - vec3(8.6, 0.0, 1.5);
    add(r, cylY(e - vec3(0, 3.4, 0), 0.11, 3.4), 10.0);
    add(r, box(e - vec3(0, 6.3, 0), vec3(0.05, 0.06, 0.75)), 10.0);
    add(r, box(e - vec3(0, 5.8, 0), vec3(0.05, 0.05, 0.5)), 10.0);
    for (int i = 0; i < 3; i++){
      float z0 = float(i - 1) * 0.65, y = 6.45 - 0.09 * (8.6 - p.x) + 0.0034 * (8.6 - p.x) * (8.6 - p.x);
      add(r, cylY(e - vec3(0, 6.42, z0), 0.035, 0.07), 4.0);
      add(r, (length(vec2(p.y - y, e.z - z0 - (8.6 - p.x) * 0.10)) - 0.013) * 0.9, 11.0);
    }
  }
  /* 桟橋 */
  {
    vec3 k = p - vec3(-2.9, 0.42, -2.3); k.xz = rot(-0.18) * k.xz;
    float kb = box(k, vec3(2.4, 0.9, 0.8));
    if (kb < 0.3){
      float x = mod(k.x, 0.20) - 0.10;
      add(r, max(box(vec3(x, k.y, k.z), vec3(0.088, 0.03, 0.62)), abs(k.x) - 2.2), 12.0);
      vec3 l = vec3(mod(k.x + 2.1, 1.4) - 0.7 , k.y, abs(k.z) - 0.6);
      add(r, max(cylY(l - vec3(0, -0.15, 0), 0.065, 0.62), abs(k.x) - 2.2), 13.0);
      add(r, max(max(abs(k.y + 0.08) - 0.05, abs(abs(k.z) - 0.5) - 0.04), abs(k.x) - 2.2), 13.0);
    } else r.x = min(r.x, kb);
  }
  /* 小舟 */
  {
    vec3 k = p - vec3(-4.6, 0.10, 0.5); k.xz = rot(0.35) * k.xz;
    float w = 0.52 * (1.0 - pow(abs(k.x) / 1.45, 2.4)), sh = 0.10 * k.x * k.x;
    float bb = box(k, vec3(1.6, 0.7, 0.7));
    if (bb < 0.2){
      float hull = max(max(abs(k.z) - w * (0.78 + 0.45 * k.y), k.y - 0.26 - sh), -k.y - 0.2);
      float in_ = max(abs(k.z) - w * (0.78 + 0.45 * k.y) + 0.05, -k.y - 0.02);
      add(r, max(hull, -in_) * 0.6, 14.0);
      add(r, max(box(vec3(abs(k.x) - 0.5, k.y - 0.14, k.z), vec3(0.10, 0.02, 0.6)), abs(k.z) - w * 0.80), 12.0);
    } else r.x = min(r.x, bb);
  }
  /* 木 */
  add(r, conifer(p - vec3(8.3, 0.6, 9.5), 7.6, 1.0), 20.0);
  add(r, conifer(p - vec3(1.6, 0.6, 9.6), 6.2, 2.0), 20.0);
  add(r, conifer(p - vec3(10.6, 0.6, 7.0), 6.6, 3.0), 20.0);
  add(r, conifer(p - vec3(5.2, 0.6, 12.0), 8.4, 5.0), 20.0);
  {
    vec3 t = p - vec3(7.9, 0.6, -2.2);
    float tb = length(t - vec3(0, 1.0, 0)) - 1.5;
    if (tb < 0.3){
      add(r, leaf(t - vec3(0, 0.45, 0), 0.62), 21.0);
      add(r, leaf(t - vec3(-0.75, 0.28, 0.15), 0.45), 21.0);
    } else r.x = min(r.x, tb);
  }
  /* 向こう岸の森 */
  if (p.z > 28.0){
    float bank = 46.0 + 3.0 * sin(p.x * 0.07);
    add(r, max(p.y - 0.8 - 0.6 * smoothstep(0.0, 6.0, p.z - bank), bank - p.z) * 0.8, 22.0);
    for (int k = 0; k < 3; k++){
      float cw = 2.3, off = float(k) * 0.9, c = floor((p.x + off) / cw);
      vec3 t = vec3(p.x + off - (c + 0.5) * cw, p.y - 0.8, p.z - (bank + 1.8 + float(k) * 2.2));
      float h = 3.0 + 3.6 * h11(c + float(k) * 91.0) + float(k) * 0.9;
      t.x += 0.5 * (h11(c * 3.0 + 7.0) - 0.5);
      add(r, min(coneY(t, h * 0.24, h * 0.62), coneY(t - vec3(0, h*0.35, 0), h * 0.17, h * 0.65)) * 0.55, 20.0);
    }
  } else r.x = min(r.x, max(2.0, 28.5 - p.z));
  return r;
}
Mat material(float id, vec3 p, inout vec3 n, float t){
  Mat m = Mat(vec3(0.5), 0.0, 0.5, vec3(0));
  if (id < 1.5){
    vec2 w = p.xz * vec2(1.0, 2.6);
    float k = 1.0 / (1.0 + t * 0.03);
    vec2 g = vec2(vn(w * 2.2) - vn(w * 2.2 + vec2(0.35, 0)), vn(w * 2.2 + 9.0) - vn(w * 2.2 + vec2(9.0, 9.35)));
    g += 0.5 * vec2(vn(w * 6.1) - vn(w * 6.1 + vec2(0.35, 0)), vn(w * 6.1 + 5.0) - vn(w * 6.1 + vec2(5.0, 5.35)));
    n = normalize(vec3(g.x * 0.11 * k, 1.0, g.y * 0.17 * k));
    m.col = vec3(0.015, 0.075, 0.10); m.f0 = 0.05; m.rough = 0.0;
  } else if (id < 2.5){
    float d = p.x - shore(p.z), a = fbm(p.xz * 3.0), b = vn(p.xz * 26.0);
    m.col = mix(vec3(0.075, 0.155, 0.028), vec3(0.24, 0.33, 0.065), a * 0.75 + b * 0.35);
    float pm = pathMask(p.xz);
    m.col = mix(m.col, mix(vec3(0.40, 0.29, 0.17), vec3(0.62, 0.48, 0.31), vn(p.xz * 14.0)), pm);
    m.col = mix(vec3(0.33, 0.25, 0.16) * (0.6 + 0.7 * b), m.col, smoothstep(0.12, 0.42, d + 0.25 * (a - 0.5)));
    n = normalize(n + 0.45 * (1.0 - pm * 0.6) * vec3(vn(p.xz * 17.0) - 0.5, 0, vn(p.xz * 17.0 + 40.0) - 0.5));
  } else if (id < 3.5){
    vec3 q = toHouse(p);
    float v = fract(q.y / 0.15);
    m.col = vec3(0.80, 0.50, 0.16) * (0.92 + 0.12 * h21(vec2(floor(q.y / 0.15), floor(q.x / 1.7)))) * (v < 0.13 ? 0.42 : 1.0);
    n = normalize(n + vec3(0, -0.22, 0));
    /* 窓のガラス: 奥の明かりとカーテン。空も映す */
    vec2 g = q.z < -1.6 ? vec2(q.x < 0.0 ? abs(q.x + 1.12) / 0.52 : abs(q.x - 1.28) / 0.40, (q.y - 1.45) / 0.48) : vec2(abs(q.z) / 0.62, (q.y - 1.45) / 0.48);
    bool front = q.z > -1.785 && q.z < -1.65 && abs(q.x) < 1.72 && abs(q.x - 0.18) > 0.45, side = q.x > -2.085 && q.x < -1.95 && abs(q.z) < 0.64;
    if ((front || side) && g.x < 1.01 && abs(g.y) < 1.01){
      n = vec3(-0.0); vec3 o = side ? vec3(-1, 0, 0) : vec3(0, 0, -1); o.xz = rot(-HA) * o.xz; n = o;
      float cu = smoothstep(0.46, 0.50, g.x + 0.22 * g.y);
      m.col = vec3(0.02); m.f0 = 0.09; m.rough = 0.0;
      m.emit = mix(vec3(0.50, 0.27, 0.10) * (0.62 - 0.38 * g.y), vec3(0.72, 0.56, 0.38) * (0.72 + 0.28 * sin(g.x * 34.0)), cu);
    }
  } else if (id < 4.2) m.col = vec3(0.82, 0.79, 0.70);
  else if (id < 5.2){
    vec3 q = toHouse(p);
    float s = length(vec2(abs(q.z), q.y - 3.9));
    float c = h21(vec2(floor(q.x / 0.22), floor(s / 0.2) + (q.z > 0.0 ? 40.0 : 0.0)));
    m.col = mix(vec3(0.46, 0.055, 0.03), vec3(0.70, 0.13, 0.055), c);
    m.f0 = 0.03; m.rough = 0.45;
  } else if (id < 5.7) m.col = vec3(0.42, 0.06, 0.035);
  else if (id < 6.5) { vec3 q = toHouse(p); m.col = vec3(0.10, 0.22, 0.25) * (fract(q.x / 0.16) < 0.10 ? 0.5 : 1.0); }
  else if (id < 7.5) { m.col = vec3(1.0, 0.75, 0.35); m.f0 = 0.9; m.rough = 0.2; }
  else if (id < 8.5){
    vec3 q = toHouse(p); float row = floor(q.y / 0.085);
    vec2 u = vec2((abs(n.y) > 0.5 ? q.x : q.x + q.z) / 0.19 + 0.5 * mod(row, 2.0), q.y / 0.085);
    vec2 f = fract(u);
    m.col = (f.x < 0.10 || f.y < 0.16) ? vec3(0.50, 0.44, 0.38) : mix(vec3(0.36, 0.10, 0.06), vec3(0.52, 0.18, 0.10), h21(floor(u)));
  } else if (id < 9.5) m.col = vec3(0.42, 0.40, 0.38) * (0.85 + 0.3 * vn3(p * 9.0));
  else if (id < 10.5) m.col = vec3(0.16, 0.10, 0.065) * (0.8 + 0.4 * vn(vec2(p.x * 30.0, p.y * 2.0)));
  else if (id < 11.5) m.col = vec3(0.02);
  else if (id < 12.5) m.col = vec3(0.42, 0.29, 0.17) * (0.75 + 0.45 * h11(floor(p.x / 0.2))) ;
  else if (id < 13.5) m.col = vec3(0.20, 0.13, 0.08);
  else if (id < 14.5){
    vec3 k = p - vec3(-4.6, 0.10, 0.5); k.xz = rot(0.35) * k.xz;
    float w = 0.52 * (1.0 - pow(abs(k.x) / 1.45, 2.4)) * (0.78 + 0.45 * k.y);
    m.col = k.y > 0.22 + 0.10 * k.x * k.x ? vec3(0.80, 0.77, 0.68) : (abs(k.z) < w - 0.03 ? vec3(0.44, 0.29, 0.16) : vec3(0.10, 0.30, 0.42));
  }
  else if (id < 15.5) m.col = h11(floor(toHouse(p).x / 0.2)) > 0.5 ? vec3(0.80, 0.10, 0.12) : vec3(0.85, 0.62, 0.10);
  else if (id < 16.5) { m.col = vec3(0.9); m.emit = vec3(5.0, 3.2, 1.3); }
  else if (id < 20.5) {
    float f = smoothstep(15.0, 60.0, p.z);
    m.col = mix(vec3(0.035, 0.105, 0.045), vec3(0.085, 0.20, 0.07), vn3(p * 3.0)) * (1.0 - 0.1 * f);
    m.emit = f * vec3(0.045, 0.052, 0.062);
  } else if (id < 21.5) m.col = mix(vec3(0.07, 0.17, 0.03), vec3(0.19, 0.32, 0.05), vn3(p * 12.0));
  else m.col = vec3(0.12, 0.17, 0.05);
  return m;
}
/* 遠くの山: 尾根の高さを奥へ歩いて求める */
float mount(vec2 p){
  float r = 0.0, a = 1.0; vec2 q = p * 0.0052;
  for (int i = 0; i < 7; i++){ float v = 1.0 - abs(2.0 * vn(q) - 1.0); r += a * v * v; q = mat2(1.6,1.2,-1.2,1.6) * q + 3.7; a *= 0.46; }
  float env = smoothstep(130.0, 330.0, p.y) * (0.52 + 0.48 * vn(p * 0.0034 + 2.3));
  return env * r * 118.0 - 12.0;
}
vec3 air(vec3 rd){
  float y = max(rd.y, 0.0);
  vec3 c = mix(vec3(1.05, 0.72, 0.46), vec3(0.42, 0.56, 0.80), smoothstep(0.0, 0.20, y));
  c = mix(c, vec3(0.10, 0.24, 0.58), smoothstep(0.12, 0.75, y));
  float s = max(0.0, dot(normalize(vec3(rd.x, 0.0, rd.z)), normalize(vec3(-1.0, 0.0, 0.25))));
  return c * (0.85 + 0.45 * pow(s, 3.0) * exp(-y * 4.0));
}
vec3 sky(vec3 ro, vec3 rd, bool full){
  if (!full) return air(rd) * 0.95;
  if (rd.y < 0.5 && rd.z > 0.05){
    float t = 130.0;
    for (int i = 0; i < 130; i++){
      vec3 p = ro + rd * t; float h = mount(p.xz);
      if (p.y < h){
        float a = t - 7.0, b = t; for (int k = 0; k < 6; k++){ float c = 0.5*(a+b); vec3 q = ro+rd*c; if (q.y < mount(q.xz)) b = c; else a = c; }
        p = ro + rd * b;
        vec2 e = vec2(1.6, 0); vec3 n = normalize(vec3(mount(p.xz-e.xy)-mount(p.xz+e.xy), 2.0*e.x, mount(p.xz-e.yx)-mount(p.xz+e.yx)));
        float snow = smoothstep(62.0, 82.0, p.y + 16.0 * vn(p.xz * 0.09)) * smoothstep(0.35, 0.62, n.y);
        vec3 c = mix(mix(vec3(0.10,0.15,0.07), vec3(0.27,0.22,0.19), smoothstep(14.0, 52.0, p.y + 14.0*vn(p.xz*0.05))), vec3(0.88), snow);
        c *= max(0.0, dot(n, SUN)) * SUNC * 0.85 + vec3(0.20, 0.27, 0.42);
        return mix(c, vec3(0.70, 0.62, 0.66), 1.0 - exp(-(b - 60.0) * 0.0013));
      }
      t += max(1.5, (p.y - h) * 0.45);
      if (t > 900.0) break;
    }
  }
  vec3 c = air(rd);
  if (rd.y > 0.0){
    vec2 u = rd.xz / (rd.y + 0.10);
    float d = fbm(u * vec2(0.85, 1.5) + vec2(3.0, 1.2)), d2 = fbm(u * vec2(0.85, 1.5) + vec2(2.84, 1.12));
    float a = smoothstep(0.47, 0.68, d);
    vec3 k = mix(vec3(0.62, 0.52, 0.58), vec3(1.25, 1.0, 0.80), clamp(0.55 + (d - d2) * 5.0, 0.0, 1.0));
    c = mix(c, k, a * 0.92 * smoothstep(0.0, 0.10, rd.y));
  }
  return c;
}
void camera(vec2 u, out vec3 ro, out vec3 rd){
  ro = vec3(-0.6, 2.75, -12.2);
  vec3 f = normalize(vec3(1.35, 2.75, 3.0) - ro), r = normalize(cross(vec3(0,1,0), f)), v = cross(f, r);
  rd = normalize(f + (u.x * r + u.y * v) * 0.86);
}
`;
