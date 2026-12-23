/* 街角: 奥へ続く柵・瓦屋根の家・自転車・洗濯物・日よけ・レコードの看板・立て看板。1 単位 = 1 m */
const vec3 SUN = vec3(-.55, .8, -.62);
const vec3 SUNC = vec3(3.5, 3.15, 2.6);
const float SUNR = .02, TMAX = 90., STEP = .85, EXPO = .54;
float bump(float x) { return exp(-x * x); }
vec3 sky(vec3 d, bool first) {
  vec3 c = mix(vec3(.72, .87, 1.06), vec3(.16, .42, .95), pow(clamp(d.y * 1.7, 0., 1.), .7));
  if (first && d.y > 0.) {
    vec2 q = d.xz / (d.y + .16) * .9;
    float f = fbm(q * 1.1 + vec2(3.4, .6)), k = smoothstep(.47, .66, f);
    c = mix(c, mix(vec3(1.25), vec3(.82, .88, .98), smoothstep(.55, .85, f)), k * .9);
  }
  return c;
}
void camera(vec2 px, out vec3 ro, out vec3 rd) {
  vec2 u = (px - uRes * .5) / uRes.x;
  ro = vec3(0, 1.9, 0);
  vec3 f = normalize(vec3(-.04, -.06, 1)), r = normalize(cross(vec3(0, 1, 0), f)), up = cross(f, r);
  rd = normalize(f + r * u.x * .96 - up * u.y * .96);
}
/* 柵の座標。x は柵に沿う向き、z は手前が正 */
vec3 fenceP(vec3 p) { vec3 q = p - vec3(-2.9, 0, 4.); q.xz = rot(-1.40) * q.xz; return q; }
/* 窓の横の位置。街角の場面では、洗濯物に隠れない所に 1 つだけ置く */
float winx(float x) { return x - 2.2; }
const vec3 HOUSE = vec3(-5.6, 0, 13.5);
float gable(vec3 q, vec2 b, float h) { /* 棟は x の向き。b は x と z の半分、h は高さ */
  float k = h / b.y, d = (q.y + abs(q.z) * k - h) / sqrt(1. + k * k);
  return max(max(d, -q.y), abs(q.x) - b.x);
}
void bike(vec3 q, int m) {
  float bb = sdBox(q - vec3(0, .55, 0), vec3(.95, .6, .3));
  if (bb > .25) { add(bb, m); return; }
  for (float s = -1.; s <= 1.; s += 2.) {
    vec3 w = q - vec3(.54 * s, .36, 0);
    add(sdTorus(w, .335, .022), m + 1);
    add(sdTorus(w, .305, .011), m + 2);
    float a = atan(w.y, w.x), st = 2. * PI / 24.;
    a = mod(a + st * .5, st) - st * .5;
    float r = length(w.xy);
    vec3 z = vec3(r * cos(a), r * sin(a), w.z);
    add(sdSeg(z, vec3(.02, 0, 0), vec3(.3, 0, 0), .0042), m + 2);
    add(sdCyl(w.xzy, .03, .04), m + 2);
  }
  vec3 A = vec3(-.54, .36, 0), B = vec3(-.1, .33, 0), C = vec3(-.24, .82, 0), E = vec3(.36, .84, 0), G = vec3(.54, .36, 0);
  add(sdSeg(q, A, B, .015), m); add(sdSeg(q, A, C, .013), m); add(sdSeg(q, B, C, .019), m);
  add(sdSeg(q, B, E, .021), m); add(sdSeg(q, C, E, .019), m); add(sdSeg(q, E + vec3(-.02, .12, 0), G, .018), m);
  add(sdSeg(q, C, C + vec3(-.045, .13, 0), .018), m);
  /* 立てる脚 */
  add(sdSeg(q, B + vec3(-.06, 0, .03), vec3(-.3, .0, .2), .014), m + 1);
  vec3 s = q - vec3(-.29, .96, 0);
  add(sdBoxR(s, vec3(.13, .03, .06), .028), m + 1);
  add(sdSeg(q, E + vec3(-.02, .12, 0), E + vec3(-.05, .2, 0), .014), m + 2);
  /* 手前へ曲がるハンドル */
  for (float z = -1.; z <= 1.; z += 2.) {
    add(sdSeg(q, E + vec3(-.05, .2, 0), E + vec3(.0, .23, .22 * z), .015), m + 2);
    add(sdSeg(q, E + vec3(.0, .23, .22 * z), E + vec3(-.2, .2, .25 * z), .019), m + 1);
  }
  add(sdCyl((q - B).xzy, .085, .008), m + 2);
  add(sdSeg(q, B, B + vec3(.1, -.13, -.06), .011), m + 1);
}
float tree(vec3 p, float s) {
  p /= s;
  float d = length(p - vec3(0, 2.2, 0)) - .95;
  d = smin(d, length(p - vec3(.65, 1.8, -.2)) - .65, .25);
  d = smin(d, length(p - vec3(-.7, 1.9, -.1)) - .7, .25);
  d = smin(d, length(p - vec3(.1, 2.9, 0)) - .65, .25);
  if (d < .3) d += .07 * sin(p.x * 9.) * sin(p.y * 8. + 1.) * sin(p.z * 9.) + .03 * sin(p.x * 23.) * sin(p.y * 21.) * sin(p.z * 22.);
  return d * s * .8;
}
vec3 boardP(vec3 p) { vec3 q = p - vec3(1.6, .66, 4.95); q.xz = rot(-.18) * q.xz; q.yz = rot(-.14) * q.yz; return q; }
const vec3 SIGN = vec3(1.62, 2.6, 6.2);
const float LX = -3.05;
void map(vec3 p) {
  add(p.y, 1);
  /* 柵 */
  vec3 q = fenceP(p);
  float fb = sdBox(q - vec3(30, .5, 0), vec3(33.5, .56, .08));
  if (fb < .15) {
    float P = .165, i = clamp(floor(q.x / P + .5), -20., 380.);
    vec3 z = vec3(q.x - i * P, q.y, q.z + .03);
    float pk = max(sdBox(z - vec3(0, .5, 0), vec3(.043, .5, .012)), (z.y + abs(z.x) * 1.1 - 1.) * .67);
    add(pk, 2);
    add(sdBox(q - vec3(30, .78, .01), vec3(33.4, .035, .02)), 2);
    add(sdBox(q - vec3(30, .27, .01), vec3(33.4, .035, .02)), 2);
  } else add(fb, 2);
  /* 瓦屋根の家 */
  q = p - HOUSE;
  float hb = sdBox(q - vec3(0, 2.6, 0), vec3(3.4, 2.7, 2.6));
  if (hb < .5) {
    add(sdBox(q - vec3(0, 1.4, 0), vec3(2.9, 1.4, 2.)), 3);
    float rf = gable(q - vec3(0, 2.7, 0), vec2(3.25, 2.5), 1.85);
    rf = max(rf, -gable(q - vec3(0, 2.52, 0), vec2(3.5, 2.5), 1.85));
    /* 瓦の列のふくらみ */
    add((rf - .035 * abs(sin(PI * q.x / .13))) * .7, 4);
    add(max(gable(q - vec3(0, 2.6, 0), vec2(2.9, 2.35), 1.75), abs(q.x) - 2.9), 3);
    add(sdBox(q - vec3(0, 4.6, 0), vec3(3.3, .09, .12)), 4);
    add(sdBox(q - vec3(1.35, 4.5, .8), vec3(.28, .7, .28)), 11);
    vec3 w = q - vec3(0, 1.45, -2.02);
    w.x = winx(w.x);
    add(sdBox(w, vec3(.56, .56, .05)), 5);
    add(sdBox(q - vec3(.1, 1., -2.02), vec3(.42, 1., .05)), 6);
  } else add(hb, 3);
  /* 奥の色の家並み */
  q = p - vec3(-1.6, 0, 33.);
  float rb = sdBox(q - vec3(1.5, 3.5, 0), vec3(9., 3.6, 3.1));
  if (rb < .8) {
    float i = clamp(floor(q.x / 3. + .5), -2., 3.);
    for (float j = -1.; j <= 1.; j++) {
      float k = clamp(i + j, -2., 3.), h = 4. + 1. * h11(k + 5.);
      vec3 z = q - vec3(k * 3., 0, 0);
      add(sdBox(z - vec3(0, h * .5, 0), vec3(1.5, h * .5, 2.5)), 30 + int(k) + 2);
      add(gable((z - vec3(0, h, 0)).zyx, vec2(2.6, 1.55), 1.3), 40);
    }
  } else add(rb, 30);
  /* 店 */
  q = p - vec3(4.6, 0, 11.);
  float sb = sdBox(q - vec3(-.6, 3., 0), vec3(2.8, 3.2, 4.4));
  if (sb < .4) {
    add(sdBox(q - vec3(0, 2.8, 0), vec3(2., 2.8, 4.)), 11);
    add(sdBox(q - vec3(0, 5.65, 0), vec3(2.12, .1, 4.12)), 12);
    /* 日よけ */
    vec3 a = q - vec3(-2.6, 2.75, 0);
    a.xy = rot(-.5) * a.xy;
    float sc = .08 * abs(sin(PI * q.z / .5));
    add(sdBox(a, vec3(.75, .025, 3.7)), 13);
    add(sdBox(q - vec3(-3.24, 2.29 + sc * .5, 0), vec3(.015, .15 - sc * .5, 3.7)) * .8, 13);
    add(sdBox(q - vec3(-2.02, 1.15, 0), vec3(.05, 1.15, 3.5)), 14);
    add(max(sdBox(q - vec3(-2.03, 1.2, 0), vec3(.07, 1.24, 3.64)), -sdBox(q - vec3(-2.03, 1.1, 0), vec3(.2, 1.2, 3.5))), 12);
    add(sdBox(q - vec3(-2.02, 4.1, -2.), vec3(.05, .7, .5)), 5);
    add(sdBox(q - vec3(-2.02, 4.1, 1.), vec3(.05, .7, .5)), 5);
    add(sdBox(q - vec3(-1., 4.1, -4.02), vec3(.55, .7, .05)), 5);
  } else add(sb, 11);
  /* レコードの看板 */
  q = p - SIGN;
  add(sdCyl(q.xzy, .7, .035) - .01, 15);
  add(sdSeg(q, vec3(-.3, .62, 0), vec3(-.3, .86, 0), .016), 16);
  add(sdSeg(q, vec3(.3, .62, 0), vec3(.3, .86, 0), .016), 16);
  add(sdSeg(q, vec3(-.5, .86, 0), vec3(1.6, .86, 0), .028), 16);
  /* 立て看板 */
  q = boardP(p);
  add(sdBoxR(q, vec3(.43, .58, .02), .01), 17);
  add(sdBoxR(q - vec3(0, 0, .03), vec3(.47, .62, .02), .01), 18);
  add(sdSeg(q, vec3(-.4, -.68, .03), vec3(-.4, .5, .03), .025), 18);
  add(sdSeg(q, vec3(.4, -.68, .03), vec3(.4, .5, .03), .025), 18);
  /* 自転車 */
  q = p - vec3(-.95, 0, 5.3);
  q.xz = rot(.12) * q.xz;
  q.yz = rot(.07) * q.yz;
  bike(q, 20);
  /* 洗濯物 */
  q = p - vec3(LX, 1.75, 8.6);
  add(max(abs(q.z + (.07 * sin(q.x * 7. + 1.) + .03 * sin(q.x * 15.)) * (.35 + .65 * smoothstep(.7, -.7, q.y))) - .012, sdBox2(q.xy - vec2(0, .03 * q.x * q.x), vec2(.72, .62))) * .7, 19);
  add(sdSeg(q, vec3(-2.6, .72, 0), vec3(-.7, .64, 0), .014), 18);
  add(sdSeg(q, vec3(-.7, .64, 0), vec3(.95, .7, 0), .014), 18);
  for (float k = -1.; k <= 1.; k++) add(sdBox(q - vec3(.6 * k, .66, 0), vec3(.022, .07, .03)), 12);
  add(sdSeg(q, vec3(.95, -1.8, 0), vec3(.95, .8, 0), .035), 18);
  /* 木 */
  add(tree(p - vec3(-10.2, 0, 17.), 1.7), 7);
  add(tree(p - vec3(.9, 0, 27.), 1.35), 7);
  add(tree(p - vec3(-9.4, 0, 27.), 2.2), 7);
  add(sdSeg(p, vec3(.9, 0, 27.), vec3(.9, 3., 27.), .16), 18);
}
Mat material(vec3 p, vec3 n, vec3 rd, int m) {
  Mat s = Mat(vec3(.5), 0., .5, vec3(0), n);
  if (m == 1) {
    vec3 f = fenceP(p);
    if (f.z > .0) { /* 芝 */
      float g = fbm(p.xz * 3.) + .5 * noise(p.xz * 22.);
      s.al = mix(lin(.2, .42, .12), lin(.44, .64, .2), g * .8);
    } else { /* れんがの道 */
      vec2 q = rot(.17) * p.xz / vec2(.24, .12);
      q.x += .5 * mod(floor(q.y), 2.);
      vec2 i = floor(q), e = abs(fract(q) - .5);
      float j = step(.45, e.x) + step(.41, e.y);
      s.al = j > .5 ? lin(.6, .57, .52) : mix(lin(.7, .48, .38), lin(.86, .7, .56), h21(i));
    }
  } else if (m == 2) { s.al = vec3(.86, .86, .82); s.gl = .3; }
  else if (m == 3) s.al = lin(.98, .82, .42) * (.94 + .1 * fbm(p.xy * 6.));
  else if (m == 4) {
    vec3 q = p - HOUSE;
    float r = fract(q.y / .15), c = floor(q.x / .13), k = h21(vec2(c, floor(q.y / .15)));
    s.al = mix(lin(.72, .16, .08), lin(.9, .32, .14), k) * (.5 + .5 * smoothstep(.0, .35, r)) * (.6 + .4 * abs(sin(PI * q.x / .13)));
    s.gl = .5;
  } else if (m == 5) {
    s.al = vec3(.85);
    vec3 q = p.x < 0. ? vec3(winx(p.x - HOUSE.x), p.y - 1.45, 0) : vec3(p.x > 2.63 && abs(n.z) > .5 ? p.x - 3.6 : mod(p.z - 7.5, 3.) - 1.5, p.y - 4.1, 0);
    vec2 h = p.x < 0. ? vec2(.5, .5) : vec2(.44, .63);
    if (sdBox2(q.xy, h) < 0. && min(abs(q.x), abs(q.y)) > .025) { s.al = lin(.12, .22, .34); s.gl = 3.; s.ro = .1; }
  } else if (m == 6) s.al = lin(.12, .38, .5);
  else if (m == 7) { s.al = mix(lin(.16, .36, .1), lin(.42, .62, .18), noise(p.xy * 7. + p.z * 5.)); }
  else if (m == 11) {
    vec2 q = vec2(abs(n.x) > .5 ? p.z : p.x, p.y) / vec2(.26, .085);
    q.x += .5 * mod(floor(q.y), 2.);
    vec2 e = abs(fract(q) - .5);
    s.al = e.x > .45 || e.y > .38 ? lin(.8, .74, .66) : mix(lin(.52, .2, .14), lin(.72, .34, .22), h21(floor(q)));
  } else if (m == 12) s.al = lin(.92, .88, .78);
  else if (m == 13) {
    int k = int(mod(floor((p.z) / .5), 4.));
    s.al = k == 0 ? lin(.9, .08, .06) : k == 2 ? lin(.06, .2, .85) : vec3(.88);
  } else if (m == 14) { /* よろい戸 */
    float f = fract(p.y / .085);
    s.al = lin(.1, .5, .36) * (.25 + .75 * f);
  } else if (m == 15) {
    vec2 q = (p - SIGN).xy;
    float r = length(q), a = atan(q.y, q.x);
    s.gl = .6; s.ro = .35;
    if (r < .25) s.al = r < .03 ? vec3(.02) : q.y > .02 ? lin(.93, .16, .08) : lin(.98, .8, .08);
    else { float sh = pow(abs(cos(a - 2.3)), 4.) + .6 * pow(abs(cos(a - .9)), 8.);
      s.al = vec3(.015) + (.5 + .5 * cos(2. * PI * 26. * r * r)) * (.06 + .74 * min(sh, 1.)) * vec3(1); }
  } else if (m == 16) s.al = vec3(.05);
  else if (m == 17) { vec3 q = boardP(p); s.al = lin(texture(uTex, (vec2(q.x, -q.y) / vec2(.43, .58) * .5 + .5) * vec2(800, 1100) / 2048.).rgb); if (n.z > -.5) s.al = vec3(.2); }
  else if (m == 18) s.al = lin(.5, .33, .2) * (.8 + .4 * fbm(p.xy * vec2(30, 5)));
  else if (m == 19) {
    vec2 c = (p.xy - vec2(LX, 1.75)) / .042, i = floor(c), f = fract(c);
    bool warp = mod(i.x + i.y, 2.) < .5;
    vec3 wc = mod(floor(i.x / 4.), 2.) > .5 ? lin(.07, .11, .45) : vec3(.88);
    vec3 fc = mod(floor(i.y / 4.), 2.) > .5 ? lin(.8, .08, .08) : vec3(.88);
    s.al = (warp ? wc : fc) * (.5 + .5 * (warp ? sin(PI * f.x) : sin(PI * f.y)));
  } else if (m == 20) { s.al = lin(.02, .55, .62); s.gl = 1.; s.ro = .2; }
  else if (m == 21) { s.al = vec3(.03); s.gl = .5; }
  else if (m == 22) { s.al = vec3(.72); s.gl = 2.; s.ro = .3; }
  else if (m == 40) s.al = lin(.36, .3, .32) * (.7 + .3 * step(.4, fract(p.y / .3)));
  else if (m >= 30) {
    int k = m - 30;
    s.al = k == 0 ? lin(.95, .75, .12) : k == 1 ? lin(.1, .5, .75) : k == 2 ? lin(.9, .2, .12) : k == 3 ? lin(.95, .9, .8) : k == 4 ? lin(.15, .6, .35) : lin(.95, .5, .5);
    vec2 q = vec2(mod(p.x + 1.6 + 1.5, 3.) - 1.5, p.y);
    q.x = abs(q.x) - .65; q.y = mod(q.y, 1.7) - 1.05;
    if (abs(q.x) < .3 && abs(q.y) < .42 && n.z < -.5) s.al = abs(q.x) < .24 && abs(q.y) < .36 ? lin(.15, .22, .3) : vec3(.88);
  }
  return s;
}
