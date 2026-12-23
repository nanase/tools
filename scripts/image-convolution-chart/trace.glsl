vec3 nor(vec3 p) {
  vec2 e = vec2(EPS, 0);
  return normalize(vec3(map(p + e.xyy).x - map(p - e.xyy).x, map(p + e.yxy).x - map(p - e.yxy).x, map(p + e.yyx).x - map(p - e.yyx).x));
}
vec2 march(vec3 ro, vec3 rd, float tmax, int n) {
  float t = EPS * 4.;
  for (int i = 0; i < n; i++) {
    vec2 h = map(ro + rd * t);
    if (h.x < EPS * .5 + t * 1e-5) return vec2(t, h.y);
    t += h.x * STEP;
    if (t > tmax) break;
  }
  return vec2(-1);
}
vec3 hemi(vec3 n) {
  float u = rnd(), v = rnd() * 2. * PI, r = sqrt(1. - (2. * u - 1.) * (2. * u - 1.));
  return normalize(n + vec3(r * cos(v), 2. * u - 1., r * sin(v)) * .999);
}
float trace(vec3 ro, vec3 rd) {
  float L = 0., T = 1.;
  for (int k = 0; k < 3; k++) {
    vec2 h = march(ro, rd, TMAX, 420);
    if (h.x < 0.) return L + T * sky(rd);
    vec3 p = ro + rd * h.x, n = nor(p);
    S s = surf(h.y, p, n);
    L += T * s.e;
    vec3 q = p + n * EPS * 6., l = normalize(SUN + SOFT * (vec3(rnd(), rnd(), rnd()) - .5));
    float nl = max(0., dot(n, l)), d = 0.;
    if (nl > 0. && march(q, l, TMAX, 160).x < 0.) d = nl * SUNI + s.g * pow(max(0., dot(n, normalize(l - rd))), 60.) * SUNI * 2.;
    vec3 a = hemi(n);
    vec2 g = march(q, a, AOMAX, 90);
    d += g.x < 0. ? AMB * sky(vec3(a.x, abs(a.y), a.z)) : AMB * .16 * smoothstep(0., AOMAX, g.x);
    L += T * (1. - s.m) * (s.a * d);
    if (s.m <= 0.) return L;
    T *= s.m;
    rd = reflect(rd, n);
    ro = q;
  }
  return L;
}
void main() {
  vec2 px = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  seed = uint(gl_FragCoord.x) * 1973u + uint(gl_FragCoord.y) * 9277u + uint(uSample) * 26699u + 7u;
  rnd(); rnd();
  px += vec2(rnd(), rnd()) - .5;
  vec3 ro, rd;
  camera(px, ro, rd);
  fragColor = vec4(trace(ro, rd), 0, 0, 1);
}
