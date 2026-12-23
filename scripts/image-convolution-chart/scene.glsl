/* 64 × 64 の区画 12 個。1 単位 = 10 画素、x は右、y は上、z は奥。区画の中心が原点 */
#define EPS .004
#define STEP .7
#define TMAX 60.
#define AOMAX 3.
#define SUN sunDir()
#define SUNI (uTile == 0 ? .25 : uTile == 9 ? .55 : .95)
#define AMB (uTile == 0 ? .3 : .55)
const float SOFT = .12;
vec3 sunDir() { return uTile == 6 ? vec3(-.6, .5, -.35) : uTile == 1 ? vec3(-.75, .35, -.45) : uTile == 5 ? vec3(-.7, .75, -.3) : vec3(-.6, .6, -.6); }
/** 遠近のある区画か */
bool persp() { return uTile == 1 || uTile == 5; }
void camera(vec2 px, out vec3 ro, out vec3 rd) {
  vec2 s = vec2(px.x - 32., 32. - px.y) / 10.;
  if (uTile == 1) { ro = vec3(0, 1.2, -9); rd = normalize(vec3(s.x, s.y + 1.5, 9.)); return; }
  if (uTile == 5) { ro = vec3(0, 3.6, -9); rd = normalize(vec3(s.x, s.y - 2.1, 8.)); return; }
  ro = vec3(s, -12); rd = vec3(0, 0, 1);
}
float sky(vec3 d) {
  if (uTile == 0) return d.z > .99 ? .05 : .4;
  if (uTile == 1) return mix(.62, .4, smoothstep(0., .6, d.y));
  if (uTile == 5) return .42;
  return .7 + .4 * smoothstep(-.3, .8, dot(d, normalize(vec3(-.6, .6, -.6))));
}
float ell(vec3 p, vec3 r) { float k = length(p / r); return k * (k - 1.) / max(length(p / (r * r)), 1e-3); }
vec2 lq(vec2 p) { return rot(-.75) * (p - vec2(.15, -.1)); }
float lw(float x) { float t = clamp((x + 3.) / 6.3, 0., 1.); return 1.95 * pow(max(0., sin(PI * pow(t, .8))), .8); }
float lv(vec2 q) { float s = abs(q.y), k = (q.x + 3. - s * .9) / .8; return q.x > 2.3 ? s - .05 : min(s - .05, abs(fract(k) - .5) * .8 * .74 - .025); }
float wire(vec3 p, float y0, float s) { float x = p.x - 1.; return length(vec2((p.y - y0 - s * x - .035 * x * x), p.z)) * .85 - .035; }
vec2 book(vec3 p, bool lie) {
  /* 幅の違う本を並べる。背表紙の番号を id に入れる */
  float x = lie ? p.y : p.x, d = 9., m = 0., a = -3.6;
  for (int i = 0; i < 18; i++) {
    float w = lie ? .2 + .3 * h11(float(i) * 3.1 + 40.) : .22 + .5 * h11(float(i) * 3.1 + 3.), h = lie ? 1.9 + .8 * h11(float(i) + 9.) : 2.1 + .6 * h11(float(i) + 5.);
    if (lie && a + w > -.55) break;
    vec3 c = lie ? vec3(-.3 + .5 * h11(float(i)), a + w * .5, .4) : vec3(a + w * .5, .1 + h * .5, .4);
    float e = box(p - c, (lie ? vec3(h, w * .5, .8) : vec3(w * .5, h * .5, .8)) - vec3(.05)) - .03;
    if (e < d) { d = e; m = float(i) / 20.; }
    a += w;
    if (a > 3.4) break;
  }
  return vec2(d, 20. + m);
}
vec2 map(vec3 p) {
  vec2 d = vec2(1e3, 0.);
  if (uTile == 0) {
    d = vec2(cap(p, vec3(1., -4, 0), vec3(1., 2.55, 0), .13), 1.);
    d = U(d, vec2(box(p - vec3(1., 2., -.1), vec3(1.15, .07, .07)), 1.));
    d = U(d, vec2(box(p - vec3(1., 1.3, -.1), vec3(.8, .06, .07)), 1.));
    vec3 q = p; q.z += .2;
    d = U(d, vec2(min(wire(q, 2.12, .12), min(wire(q, 1.95, .27), wire(q, 1.4, .02))), 2.));
    d = U(d, vec2(cap(p, vec3(1., .2, 0), vec3(-.5, .55, 0), .06), 1.));
    d = U(d, vec2(length((p - vec3(-.75, .45, 0)) * vec3(.7, 1., 1.)) - .24, 3.));
    d = U(d, vec2(max(p.y + 2.5 - .5 * vn(vec2(p.x * 1.6, 3.)) - .25 * vn(vec2(p.x * 5., 1.)), -p.z + 1.), 1.));
  } else if (uTile == 1) {
    vec3 q = p - vec3(-.6, 0, 2.); q.xz = rot(.62) * q.xz;
    d = vec2(box(q - vec3(0, 2.1, 0), vec3(1.35, 3.1, 1.35)), 4.);
    q = p - vec3(3.2, 0, 5.5); q.xz = rot(.62) * q.xz;
    d = U(d, vec2(box(q - vec3(0, 1.2, 0), vec3(1.6, 3.6, 1.6)), 5.));
    q = p - vec3(-4.6, 0, 7.); q.xz = rot(.62) * q.xz;
    d = U(d, vec2(box(q - vec3(0, 1., 0), vec3(1.6, 2.4, 1.6)), 5.));
    d = U(d, vec2(cap(p, vec3(-.6, 5., 2.), vec3(-.6, 6.2, 2.), .05), 1.));
    d = U(d, vec2(p.y + .2, 6.));
  } else if (uTile == 2) {
    d = vec2(1.4 - p.z, 1.);
    d = U(d, vec2(box(p - vec3(0, -.12, .6), vec3(4., .16, 1.)), 7.));
    d = U(d, p.y > -.1 ? book(p, false) : book(p, true));
  } else if (uTile == 3) {
    d = vec2(.9 - p.z, 8.);
    float k = 2. * PI / 24., a = atan(p.y, p.x), b = mod(a + k * .5, k) - k * .5, r = length(p.xy);
    d = U(d, vec2(torus(p, 2.82, .17), 1.));
    d = U(d, vec2(torus(p, 2.55, .09), 9.));
    d = U(d, vec2(cap(vec3(r * cos(b), r * sin(b), p.z), vec3(.3, 0, -.15), vec3(2.55, 0, 0), .035), 9.));
    d = U(d, vec2(cyl(p.xzy, .36, .3) - .03, 9.));
  } else if (uTile == 4) {
    vec3 q = p; q.yz = rot(-.5) * q.yz;
    d = vec2(q.y + 1.75, 10.);
    d = U(d, vec2(length(q - vec3(-.65, .0, 0)) - 1.75, 11.));
    d = U(d, vec2(max((length(q.xz - vec2(1.85, -1.3)) - .95 * (1. - (q.y + 1.75) / 2.9)) * .9, -q.y - 1.75), 33.));
  } else if (uTile == 5) {
    d = vec2(p.y, 12.);
    vec3 q = p - vec3(.2, 0, -.6); float r = length(q.xz);
    float w = q.y < .35 ? .95 - .2 * smoothstep(.2, .35, q.y) : q.y < 1.9 ? mix(.62, .3, smoothstep(.35, 1.5, q.y)) + .3 * smoothstep(1.72, 1.8, q.y) : .1;
    d = U(d, vec2(max(max(r - w, q.y - 1.95), -q.y) * .5, 13.));
    d = U(d, vec2(length(q - vec3(0, 2.4, 0)) - .68, 13.));
  } else if (uTile == 6) {
    d = vec2(-p.z, 14.);
  } else if (uTile == 7) {
    d = vec2(1.6 - p.z, 16.);
    d = U(d, vec2(ell(p - vec3(0, -1.6, 0), vec3(1.25, 1.65, 1.)), 17.));
    d = U(d, vec2(ell(p - vec3(0, .75, -.35), vec3(1.28, 1.05, .95)), 17.));
    d = U(d, vec2(ext(tri2(vec2(abs(p.x), p.y), vec2(.3, 1.45), vec2(1.2, 1.1), vec2(1.12, 2.5)), p.z + .35, .16) - .06, 18.));
    d = U(d, vec2(cap(vec3(abs(p.x), p.yz), vec3(.5, -2., -.85), vec3(.5, -2.65, -1.), .27), 17.));
    { vec2 t = p.xy - vec2(1.35, -1.55); float a = clamp(atan(t.y, t.x), -1.6, .9); d = U(d, vec2(length(vec3(t - vec2(cos(a), sin(a)) * .95, p.z)) - .2, 18.)); }
    d = U(d, vec2(length((vec3(abs(p.x), p.yz) - vec3(.52, .85, -1.12)) * vec3(1., 1., 1.)) - .25, 19.));
    d = U(d, vec2(length((p - vec3(0, .42, -1.3)) * vec3(.8, 1.2, 1.)) - .1, 1.));
  } else if (uTile == 8) {
    d = vec2(.6 - p.z, 21.);
    d = U(d, vec2(box(p, vec3(2.75, 2.6, .12)) - .05, 22.));
    d = U(d, vec2(max(box(p + vec3(0, 0, .12), vec3(2.8, 2.65, .14)), -box2(p.xy, vec2(2.55, 2.4))) - .05, 23.));
  } else if (uTile == 9) {
    d = vec2(3. - p.z, 24.);
    vec3 m = vec3(abs(p.x), p.yz);
    d = U(d, vec2(ell(p - vec3(0, -.35, 0), vec3(1.42, 1.95, 1.)), 25.));
    d = U(d, vec2(ell(p - vec3(0, 1.1, -.1), vec3(1.3, 1.05, .95)), 26.));
    d = U(d, vec2(cap(m, vec3(.8, 1.7, -.2), vec3(1.15, 2.25, -.2), .16), 26.));
    d = U(d, vec2(cyl((m - vec3(.56, 1.15, -.98)).xzy, .5, .1), 27.));
    d = U(d, vec2(ell(m - vec3(1.35, -.5, -.1), vec3(.4, 1.45, .8)), 26.));
    d = U(d, vec2(cap(p, vec3(0, .85, -1.05), vec3(0, .55, -1.15), .12), 1.));
    vec3 q = p - vec3(0, -2.45, 0); q.xy = rot(.09) * q.xy;
    d = U(d, vec2(cap(q, vec3(-5, 0, 0), vec3(5, 0, 0), .26), 1.));
    d = U(d, vec2(cap(m, vec3(.45, -2.05, -.3), vec3(.5, -2.4, -.35), .16), 28.));
  } else if (uTile == 10) {
    float r = length(p.xy), a = atan(p.y, p.x), R = 2.85 + .07 * sin(a * 5.) + .06 * sin(a * 11. + 1.);
    d = vec2(.35 - p.z, 29.);
    d = U(d, vec2(ext(r - R, p.z - .05, .3) - .05, 30.));
  } else {
    d = vec2(.25 - p.z, 31.);
    vec2 q = lq(p.xy); float ed = max(abs(q.y) - lw(q.x) + .1 * abs(fract(q.x * 1.8) - .5), abs(q.x) - 3.2);
    float h = .14 * abs(q.y) + .1 * smoothstep(.12, -.02, lv(q)) - .05 * q.y * q.y;
    d = U(d, vec2(max(abs(-p.z - h) - .035, ed) * .6, 32.));
    d = U(d, vec2(cap(vec3(q, p.z), vec3(-4., .05, 0), vec3(-2.8, 0, -.05), .08), 32.));
  }
  return d;
}
S surf(float id, vec3 p, inout vec3 n) {
  if (id < 1.5) return S(uTile == 0 && p.y > -2.2 ? .55 : .06, 0., 0., 0.);
  if (id < 2.5) return S(.3, 0., uTile == 0 ? .75 : 0., 0.);
  if (id < 3.5) return S(.9, 0., 1.2, 0.);
  if (id < 5.5) {
    vec3 c = id < 4.5 ? vec3(-.6, 0, 2.) : p.x > 0. ? vec3(3.2, 0, 5.5) : vec3(-4.6, 0, 7.), q = p - c, m = n;
    q.xz = rot(.62) * q.xz; m.xz = rot(.62) * m.xz;
    float u = abs(m.x) > .5 ? q.z : q.x;
    if (abs(m.y) > .5) return S(.5, 0., 0., 0.);
    vec2 g = vec2(u / .54 + .5, q.y / .62), f = fract(g);
    bool w = f.x > .24 && f.x < .8 && f.y > .28 && f.y < .8;
    float lit = step(.78, h21(floor(g) + 7. * floor(id)));
    return S(w ? .05 : .88, 0., w ? lit * .7 : 0., 0.);
  }
  if (id < 6.5) return S(.2, 0., 0., 0.);
  if (id < 7.5) return S(.42 + .12 * vn(vec2(p.x * .8, p.y * 30.)), 0., 0., 0.);
  if (id < 8.5) return S(.72, 0., 0., 0.);
  if (id < 9.5) return S(uTile == 3 ? .1 : .7, 0., 0., .5);
  if (id < 10.5) return S(.5, 0., 0., 0.);
  if (id < 11.5) return S(.86, 0., 0., .25);
  if (id < 12.5) { vec2 q = floor(p.xz * .95 + .3); return S(mod(q.x + q.y, 2.) < .5 ? .9 : .06, 0., 0., 0.); }
  if (id < 13.5) return S(.3, .12, 0., .7);
  if (id < 14.5) {
    /* 波の輪: 中心から外へ細かくなる */
    float r = length(p.xy), s = sin(PI * r * r / .92);
    n = normalize(vec3(-p.xy / max(r, .01) * s * .95 * smoothstep(3.7, 3., r), -1));
    return S(.72 * (.5 + .5 * dot(n, normalize(vec3(-.6, .6, -.5)))), 0., 0., .15);
  }
  if (id < 16.5) return S(.24, 0., 0., 0.);
  if (id < 18.5) { float s = smoothstep(.1, .35, sin(p.y * 7. + 1.4 * cos(p.x * 2.2)) * .5 + .2); return S(id > 17.5 ? .55 : mix(.6, .8, s), 0., 0., 0.); }
  if (id < 19.5) return S(length(vec2((abs(p.x) - .52) * 2.2, p.y - .85)) < .19 ? .02 : .95, 0., 0., .5);
  if (id < 21.) {
    float i = floor((id - 20.) * 20. + .5); bool lie = p.y < -.1;
    float a = h11(i * 7.7 + (lie ? 3. : 0.)), t = lie ? p.x : p.y;
    float b = a > .5 ? .05 + .25 * (a - .5) : .6 + .6 * a;
    if (lie ? abs(t + .3 - 1.6 * (h11(i + 31.) - .5)) < .3 : (abs(t - .55) < .1 || abs(t - 1.75) < .1)) b = a > .5 ? .85 : .12;
    return S(b, 0., 0., .1);
  }
  if (id < 21.5) return S(.3, 0., 0., 0.);
  if (id < 22.5) {
    vec2 t = vec2((p.x + 2.4) / 4.8 * .5, (2.3 - p.y) / 4.6);
    return S(mix(.92, .03, glyph(t)), 0., 0., 0.);
  }
  if (id < 23.5) return S(.16, 0., 0., 0.);
  if (id < 24.5) return S(.0, 0., length(p.xy - vec2(.35, .55)) < 2.55 ? .72 : .24, 0.);
  if (id < 25.5) { float s = sin(p.x * 9. + PI * step(.5, fract(p.y * 1.3))) * .5 + .5; return S(mix(.75, .25, s * step(p.y, .3)), 0., 0., 0.); }
  if (id < 26.5) return S(.24, 0., 0., 0.);
  if (id < 27.5) return S(length(vec2(abs(p.x) - .56, p.y - 1.15)) < .24 ? .01 : .95, 0., .1, 0.);
  if (id < 28.5) return S(.7, 0., 0., 0.);
  if (id < 29.5) return S(.2 + .25 * fbm(p.xy * 3.), 0., 0., 0.);
  if (id < 30.5) {
    float a = atan(p.y, p.x), r = length(p.xy - .15) * (1. + .03 * sin(a * 3. + 1.) + .015 * sin(a * 7.));
    if (length(p.xy) > 2.68) return S(.09 + .12 * vn(vec2(a * 14., r * 5.)), 0., 0., 0.);
    float g = pow(.5 + .5 * cos(r * 2. * PI / .42), 3.), c = smoothstep(.05, .02, abs(a - .5) * r) * step(1., r);
    return S(mix(mix(.88, .25, g), .1, c), 0., 0., 0.);
  }
  if (id < 31.5) return S(.72, 0., 0., 0.);
  if (id > 32.5) return S(.2, 0., 0., .15);
  vec2 q = lq(p.xy);
  return S(mix(.8, .26 + .1 * vn(q * 5.) + .05 * sign(q.y), smoothstep(-.02, .05, lv(q))), 0., 0., .1);
}
