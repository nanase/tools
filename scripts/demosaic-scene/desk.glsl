/* 机の上の静物: 本・レコード・織物・色鉛筆・ものさし。1 単位 = 64 画素ほど */
const vec3 SUN = vec3(-.62, .95, -.42);
const vec3 SUNC = vec3(3.0, 2.75, 2.35);
const float SUNR = .07, TMAX = 30., STEP = .9, EXPO = .54;
vec3 sky(vec3 d, bool first) { return mix(vec3(.75, .72, .68), vec3(.62, .78, 1.05), clamp(d.y, 0., 1.)) * (1. + 1.4 * smoothstep(.55, .95, dot(d, normalize(vec3(-.7, .6, -.5))))); }
void camera(vec2 px, out vec3 ro, out vec3 rd) {
  vec2 u = (px - uRes * .5) / uRes.x;
  vec3 ta = vec3(0, 0, .06);
  ro = vec3(0, 9.6, 6.6);
  vec3 f = normalize(ta - ro), r = normalize(cross(f, vec3(0, 1, 0))), up = cross(r, f);
  rd = normalize(f + r * u.x * .5 - up * u.y * .5);
}
const vec3 REC = vec3(1.52, .05, -.78);
const float RR = 1.36;
/* 織物の局所座標 */
vec2 clothUv(vec2 p) { return rot(.07) * (p - vec2(-1.55, 1.18)); }
float bump(float x) { return exp(-x * x); }
float fold(vec2 q) {
  float s = q.x * .8 + q.y * .35;
  return .15 * bump((s + .55) / .17) + .14 * bump((s - .62 + .12 * sin(q.y * 2.)) / .14) + .08 * bump((q.y * .9 - q.x * .25 - .35) / .13);
}
/* 色鉛筆の扇。要は画面の右下の外 */
const vec2 FAN = vec2(1.35, 4.1);
const int NP = 9;
float pencil(vec3 q, out float along) {
  /* q.z に沿う六角の軸。先は -z */
  along = -q.z;
  vec2 h = abs(q.xy);
  float hex = max(h.x * .866 + h.y * .5, h.y) - .105;
  float cone = (length(q.xy) - (3.62 - along) * .2) * .98;
  return max(max(hex, cone), along - 3.62);
}
vec3 ruler(vec3 p) { vec3 q = p - vec3(-.13, .02, -1.32); q.xz = rot(.09) * q.xz; return q; }
void map(vec3 p) {
  add(p.y, 1);
  /* 本 */
  vec3 q = p - vec3(-1.72, 0, -1.05);
  q.xz = rot(-.1) * q.xz;
  float bb = sdBox(q - vec3(0, .16, 0), vec3(1.22, .17, .87));
  if (bb < .2) {
    add(sdBoxR(q - vec3(0, .31, 0), vec3(1.2, .022, .85), .015), 2);
    add(sdBoxR(q - vec3(0, .022, 0), vec3(1.2, .022, .85), .015), 2);
    add(sdBoxR(q - vec3(-1.18, .165, 0), vec3(.03, .16, .85), .02), 2);
    add(sdBox(q - vec3(-.02, .165, 0), vec3(1.16, .13, .81)), 3);
  } else add(bb, 2);
  /* レコード */
  q = p - REC;
  float dr = sdCyl(q, RR, .022);
  dr = max(dr, -(length(q.xz) - .035));
  add(dr - .004, 4);
  /* 織物 */
  vec2 c = clothUv(p.xz);
  float e = sdBox2(c, vec2(1.42, .98));
  float th = .05 + fold(c);
  add(max(p.y - th, e) * .7, 5);
  /* 色鉛筆 */
  vec2 v = p.xz - FAN;
  float r = length(v), a = atan(v.x, -v.y);
  if (r < 4.2 && p.y < .6) {
    float st = .098, k = clamp(floor(a / st + .5), -4., 4.);
    for (float j = -1.; j <= 1.; j++) {
      float kk = clamp(k + j, -4., 4.), ang = kk * st;
      vec2 w = rot(-ang) * v;
      float al, off = .14 * sin(kk * 2.3);
      vec3 z = vec3(w.x, p.y - .095, w.y + off);
      float d = pencil(z, al);
      if (d < D) { D = d; M = 20 + int(kk) + 4; }
    }
  } else add(p.y < .6 ? max(r - 4.1, .1) : p.y - .5, 6);
  /* ものさし */
  add(sdBoxR(ruler(p), vec3(.17, .018, 1.75), .012), 7);
}
vec3 PC(int i) {
  if (i == 0) return lin(.86, .06, .05);
  if (i == 1) return lin(.98, .45, .03);
  if (i == 2) return lin(.98, .86, .06);
  if (i == 3) return lin(.35, .75, .1);
  if (i == 4) return lin(.03, .52, .2);
  if (i == 5) return lin(.04, .68, .82);
  if (i == 6) return lin(.05, .14, .82);
  if (i == 7) return lin(.45, .1, .66);
  return lin(.93, .12, .5);
}
Mat material(vec3 p, vec3 n, vec3 rd, int m) {
  Mat s = Mat(vec3(.5), 0., .5, vec3(0), n);
  if (m == 1) {
    /* 木の机 */
    float pl = floor(p.z / .95 + .3), x = p.x + h11(pl) * 9.;
    float g = fbm(vec2(x * .8, p.z * 9. + 3. * fbm(vec2(x * .5, p.z * 1.5 + pl * 5.))));
    float gap = smoothstep(.012, .0, abs(fract(p.z / .95 + .3) - .0)) ;
    s.al = mix(lin(.62, .42, .25), lin(.8, .6, .4), g * 1.5 - .2) * (.92 + .16 * h11(pl + 3.)) * (1. - .7 * gap);
    s.gl = .6; s.ro = .55;
  } else if (m == 2) {
    vec3 q = p - vec3(-1.72, 0, -1.05);
    q.xz = rot(-.1) * q.xz;
    s.al = lin(.07, .22, .72);
    if (n.y > .7 && q.y > .3) {
      vec2 u = (q.xz / vec2(1.2, .85) * .5 + .5) * vec2(1024, 720) / 2048.;
      s.al = lin(texture(uTex, u).rgb);
    }
    s.gl = .8; s.ro = .5;
  } else if (m == 3) {
    s.al = vec3(.8, .77, .68) * (.75 + .25 * step(.4, fract(p.y / .028)));
  } else if (m == 4) {
    vec3 q = p - REC;
    float r = length(q.xz), a = atan(q.z, q.x);
    s.gl = 1.; s.ro = .28;
    if (r < .46) { s.al = lin(texture(uTex, vec2(512, 1400) / 2048. + q.xz / .46 * 505. / 2048.).rgb); s.ro = .5; s.gl = .5; }
    else {
      /* 溝。外へ行くほど細かく、縁でナイキスト周波数になる。光る向きだけ溝が明るい */
      float g = .5 + .5 * cos(2. * PI * 11.6 * r * r);
      float sh = pow(abs(cos(a - .72)), 5.) + .7 * pow(abs(cos(a + .62)), 9.);
      if (r > RR - .03) g = .0;
      s.al = vec3(.012) + g * (.05 + .75 * sh) * vec3(.95, .97, 1.);
      s.gl = .35;
    }
  } else if (m == 5) {
    vec2 c = clothUv(p.xz) / .0405;
    vec2 i = floor(c), f = fract(c);
    bool warp = mod(i.x + i.y, 2.) < .5;
    vec3 wc = mod(floor(i.x / 4.), 2.) > .5 ? (mod(floor(i.x / 4.), 6.) > 4.5 ? lin(.8, .08, .08) : lin(.07, .11, .42)) : lin(.93, .92, .87);
    vec3 fc = mod(floor(i.y / 4.), 2.) > .5 ? (mod(floor(i.y / 4.), 6.) > 4.5 ? lin(.8, .08, .08) : lin(.07, .11, .42)) : lin(.93, .92, .87);
    float e = warp ? sin(PI * f.x) : sin(PI * f.y);
    s.al = (warp ? wc : fc) * (.45 + .55 * e);
    /* 縁は白い糸でかがる */
    if (sdBox2(clothUv(p.xz), vec2(1.42, .98)) > -.03) s.al = lin(.93, .92, .87) * (.7 + .3 * abs(sin(c.x * 1.5 + c.y * 1.5)));
  } else if (m == 7) {
    /* 鋼のものさし。目盛りは 2.6 画素おき、5・10 本ごとに長い */
    vec3 q = ruler(p);
    float u = q.z / .0405, i = floor(u), l = mod(i, 10.) < .5 ? .15 : mod(i, 5.) < .5 ? .11 : .075;
    s.al = vec3(.4, .42, .45) * (.9 + .2 * noise(vec2(q.x * 260., q.z * 3.)));
    s.gl = 3.; s.ro = .5;
    if (n.y > .7 && fract(u) < .45 && q.x > .165 - l * 1.4) s.al = vec3(.02);
  } else if (m >= 20) {
    int k = m - 20;
    vec2 v = p.xz - FAN;
    float kk = float(k - 4);
    vec2 w = rot(-kk * .098) * v;
    float al = -(w.y + .14 * sin(kk * 2.3)), rr = length(vec2(w.x, p.y - .095));
    vec3 c = PC(k);
    s.al = c; s.gl = 1.; s.ro = .3;
    float edge = 3.62 - .105 / .2 + .02 * sin(atan(p.y - .095, w.x) * 6.);
    if (al > edge) { s.al = al > 3.36 ? c * .9 : lin(.9, .72, .5); s.gl = .2; s.ro = .7; }
    else if (al > 2.0 && al < 2.04) s.al = lin(.95, .85, .5);
  }
  return s;
}
