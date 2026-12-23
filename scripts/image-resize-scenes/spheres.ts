/** 日の暮れた広場: 地平線まで続く市松の床、鏡と金と赤い玉、窓の灯る街 */
import type { Tone } from './common';

export const T: Tone = { expo: 1, knee: 0.65, white: 4, keep: 0 };
export const GLSL = `
#define EPS 0.0010
#define EPSK 0.3
#define STEP 1.0
#define TMAX 260.0
#define SHMAX 40.0
#define BOUNCES 6
#define FLOOR_FR 0.16
const vec3 SUN = normalize(vec3(-0.80, 0.36, -0.34));
const vec3 SUNC = vec3(3.3, 2.05, 1.15);
const float SUNR = 0.03;
vec2 map(vec3 p){
  vec2 r = vec2(p.z < 60.0 ? p.y : 1e3, 1.0);
  if (p.z >= 60.0) r.x = max(p.y + 3.0, 0.5);
  add(r, length(p - vec3(1.55, 1.35, 5.4)) - 1.35, 2.0);
  add(r, length(p - vec3(-1.55, 0.72, 4.3)) - 0.72, 3.0);
  add(r, length(p - vec3(-0.15, 0.38, 3.25)) - 0.38, 4.0);
  add(r, length(p - vec3(-4.3, 1.1, 8.6)) - 1.1, 5.0);
  add(r, length(p - vec3(3.35, 0.45, 3.7)) - 0.45, 6.0);
  add(r, length(p - vec3(5.9, 0.8, 9.6)) - 0.8, 3.0);
  /* 広場の縁の低い壁と街灯 */
  add(r, box(p - vec3(0, 0.25, 58.0), vec3(160.0, 0.30, 0.5)), 7.0);
  return r;
}
Mat material(float id, vec3 p, inout vec3 n, float t){
  Mat m = Mat(vec3(0.5), 0.0, 0.5, vec3(0));
  if (id < 1.5){ vec2 c = floor(p.xz * 2.0 + vec2(0.0, 0.35)); m.col = mod(c.x + c.y, 2.0) > 0.5 ? vec3(0.86, 0.83, 0.78) : vec3(0.020, 0.022, 0.032); m.f0 = 0.04; m.rough = 0.12; }
  else if (id < 2.5){ m.col = vec3(0.96, 0.97, 0.98); m.f0 = 0.95; m.rough = 0.0; }
  else if (id < 3.5){ m.col = vec3(0.72, 0.045, 0.03); m.f0 = 0.06; m.rough = 0.0; }
  else if (id < 4.5){ m.col = vec3(1.0, 0.72, 0.30); m.f0 = 0.92; m.rough = 0.16; }
  else if (id < 5.5){ float s = fract(p.y * 3.2 + 0.1); m.col = s < 0.5 ? vec3(0.88, 0.86, 0.80) : vec3(0.05, 0.22, 0.46); m.f0 = 0.05; m.rough = 0.05; }
  else if (id < 6.5){ m.col = vec3(0.03, 0.36, 0.30); m.f0 = 0.06; m.rough = 0.0; }
  else m.col = vec3(0.30, 0.28, 0.32);
  return m;
}
vec3 air(vec3 rd){
  float y = max(rd.y, 0.0), s = max(0.0, dot(normalize(rd.xz), normalize(vec2(0.25, 1.0))));
  vec3 h = mix(vec3(0.62, 0.42, 0.50), vec3(1.55, 0.62, 0.24), s * s);
  vec3 c = mix(h, vec3(0.42, 0.33, 0.55), smoothstep(0.0, 0.26, y));
  return mix(c, vec3(0.055, 0.10, 0.30), smoothstep(0.12, 0.75, y));
}
vec3 sky(vec3 ro, vec3 rd, bool full){
  if (!full) return air(rd) * 1.1;
  vec3 c = air(rd);
  if (rd.y > 0.0){
    vec2 u = rd.xz / (rd.y + 0.09); float d = fbm(u * vec2(0.55, 1.5) + 7.0);
    c = mix(c, mix(vec3(0.42, 0.24, 0.38), vec3(1.6, 0.72, 0.38), smoothstep(0.75, 0.50, d)), 0.85 * smoothstep(0.50, 0.66, d) * smoothstep(0.0, 0.08, rd.y));
  }
  /* 街: 3 列の箱。手前の列ほど低い */
  float best = 1e9;
  for (int k = 0; k < 3; k++){
    float z0 = 66.0 + float(k) * 26.0, cw = 9.5 + float(k) * 2.5;
    /* 手前か奥かは視線の z の向きで決める */
    for (int sg = -1; sg <= 1; sg += 2){
      float zf = float(sg) * z0; if (rd.z * float(sg) <= 0.02) continue;
      float x = ro.x + rd.x * (zf - ro.z) / rd.z, c0 = floor(x / cw);
      for (int j = -1; j <= 1; j++){
        float c1 = c0 + float(j), h = h11(c1 * 1.7 + float(k) * 50.0 + float(sg) * 300.0 + 13.0);
        float hw = cw * (0.32 + 0.14 * h11(c1 + 77.0 + float(k) * 9.0)), H = 5.0 + float(k) * 7.0 + (9.0 + float(k) * 6.0) * h * h;
        vec3 bc = vec3((c1 + 0.5) * cw, H * 0.5, zf + float(sg) * hw), bs = vec3(hw, H * 0.5, hw);
        vec3 iv = 1.0 / rd, a = (bc - bs - ro) * iv, b = (bc + bs - ro) * iv, mn = min(a, b), mx = max(a, b);
        float t0 = max(mn.x, max(mn.y, mn.z)), t1 = min(mx.x, min(mx.y, mx.z));
        if (t0 < t1 && t0 > 0.0 && t0 < best){
          best = t0; vec3 p = ro + rd * t0;
          bool side = mn.x > mn.z && mn.x > mn.y;
          bool lit = side && rd.x > 0.0;
          vec3 wall = mix(vec3(0.20, 0.17, 0.25), vec3(0.30, 0.24, 0.30), h) * (lit ? vec3(2.1, 1.35, 0.95) : vec3(1.0));
          float ww = 1.05, wh = 1.45; vec2 g = vec2((side ? p.z : p.x - bc.x + hw) / ww, p.y / wh), f = fract(g), id = floor(g);
          float on = h21(id + vec2(c1 * 13.0 + float(k) * 31.0, side ? 17.0 : 0.0));
          c = wall;
          if (f.x > 0.24 && f.x < 0.80 && f.y > 0.25 && f.y < 0.78 && p.y < H - 1.2) c = on > 0.52 ? mix(vec3(1.35, 0.85, 0.36), vec3(1.5, 1.15, 0.70), h21(id + 5.0)) : vec3(0.09, 0.11, 0.20);
          c = mix(c, vec3(0.75, 0.42, 0.40), float(k) * 0.20);
        }
      }
    }
  }
  return c;
}
void camera(vec2 u, out vec3 ro, out vec3 rd){
  ro = vec3(0.1, 2.0, -1.3);
  vec3 f = normalize(vec3(0.03, -0.10, 1.0)), r = normalize(cross(vec3(0,1,0), f)), v = cross(f, r);
  rd = normalize(f + (u.x * r + u.y * v) * 0.98);
}
`;
