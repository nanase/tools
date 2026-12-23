/* 場面ごとの GLSL が先に決めるもの: map・material・sky・camera・SUN・SUNC・SUNR・TMAX・EXPO */
float dist(vec3 p) { D = 1e9; M = 0; map(p); return D; }
vec3 normal(vec3 p, float e) {
  vec2 k = vec2(1, -1);
  return normalize(k.xyy * dist(p + k.xyy * e) + k.yyx * dist(p + k.yyx * e) + k.yxy * dist(p + k.yxy * e) + k.xxx * dist(p + k.xxx * e));
}
float march(vec3 ro, vec3 rd, float tmax, out int m) {
  float t = 0.;
  for (int i = 0; i < 220; i++) {
    float d = dist(ro + rd * t);
    if (d < .00025 + .00012 * t) { m = M; return t; }
    t += d * STEP;
    if (t > tmax) break;
  }
  m = 0;
  return -1.;
}
void basis(vec3 n, out vec3 u, out vec3 v) {
  float s = n.z >= 0. ? 1. : -1., a = -1. / (s + n.z), b = n.x * n.y * a;
  u = vec3(1. + s * n.x * n.x * a, s * b, -s * n.x);
  v = vec3(b, s + n.y * n.y * a, -n.y);
}
vec3 cosDir(vec3 n) {
  vec3 u, v;
  basis(n, u, v);
  vec2 r = rnd2();
  float a = 2. * PI * r.x, q = sqrt(r.y);
  return normalize(u * cos(a) * q + v * sin(a) * q + n * sqrt(1. - r.y));
}
vec3 sunDir() {
  vec3 n = normalize(SUN), u, v;
  basis(n, u, v);
  vec2 r = rnd2();
  float a = 2. * PI * r.x, q = sqrt(r.y) * SUNR;
  return normalize(n + (u * cos(a) + v * sin(a)) * q);
}
vec3 trace(vec3 ro, vec3 rd) {
  vec3 col = vec3(0), th = vec3(1);
  bool spec = true;
  for (int b = 0; b < 4; b++) {
    int m;
    float t = march(ro, rd, TMAX, m);
    if (t < 0.) { col += th * min(sky(rd, b == 0), vec3(b == 0 ? 10. : 4.)); break; }
    vec3 p = ro + rd * t, gn = normal(p, .0004 + .0002 * t);
    Mat s = material(p, gn, rd, m);
    col += th * s.em;
    vec3 n = s.n;
    if (dot(n, rd) > 0.) n = gn;
    ro = p + gn * (.002 + .0004 * t);
    /* 艶のある膜の反射 */
    float f = s.gl * (.04 + .96 * pow(1. - max(dot(n, -rd), 0.), 5.));
    vec3 l = sunDir();
    float nl = dot(n, l);
    if (nl > 0. && dot(gn, l) > 0.) {
      int mm;
      if (march(ro, l, TMAX, mm) < 0.) {
        vec3 h = normalize(l - rd);
        float a = max(s.ro * s.ro, .004), nh = max(dot(n, h), 0.), q = nh * nh * (a * a - 1.) + 1.;
        float dg = a * a / (PI * q * q);
        col += th * SUNC * nl * (s.al * (1. - f) + s.gl * .04 * min(dg, 60.) * .25 * PI);
      }
    }
    if (rnd() < f) {
      vec3 r = reflect(rd, n);
      rd = normalize(r + s.ro * s.ro * (cosDir(r) - r * .2));
      if (dot(rd, gn) <= 0.) break;
    } else {
      th *= s.al;
      rd = cosDir(n);
      if (dot(rd, gn) <= 0.) break;
    }
  }
  return col;
}
void main() {
  ivec2 ip = ivec2(gl_FragCoord.xy);
  seed = uint(ip.x) * 1973u + uint(ip.y) * 9277u + uint(uFrame) * 26699u + 1u;
  pcg(); seed ^= uint(uFrame) * 3266489917u; pcg();
  /* 画素の開口で平均する */
  vec2 px = vec2(ip) + rnd2();
  px.y = uRes.y - px.y;
  vec3 ro, rd;
  camera(px, ro, rd);
  vec3 c = trace(ro, rd);
  if (any(isnan(c)) || any(isinf(c))) c = vec3(0);
  outC = texelFetch(uPrev, ip, 0) + vec4(min(c, vec3(12)), 1);
}
