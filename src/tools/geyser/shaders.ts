/**
 * 立体の図のシェーダ。座標は x が南から北（左から右）、y が奥、z が上で、口が原点にある。
 * 地下は y = 0 の面で切り、縦穴の中だけを奥までたどって描く
 */
const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;
const NOISE = `
float h1(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
float h3(vec3 p){ p = fract(p*vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y)*p.z); }
float vn(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3. - 2.*f);
  return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + vec2(1, 1)), f.x), f.y);
}
float vn3(vec3 p){
  vec3 i = floor(p), f = fract(p);
  f = f*f*(3. - 2.*f);
  float a = mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y);
  float b = mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y);
  return mix(a, b, f.z);
}
float fbm(vec2 p){
  float s = 0., a = .5;
  for(int i = 0; i < 4; i++){ s += a*vn(p); p = p*2.03 + 17.1; a *= .5; }
  return s;
}
const vec3 SUN = normalize(vec3(-.62, -.5, .6));
`;

/** 空・雲・遠くの山。F は視線、R・U は画面の右と上の向き */
export const SKY_VERT = `${HEAD}
out vec2 q;
void main(){
  vec2 v = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
  q = v;
  gl_Position = vec4(v, .9999, 1);
}`;
export const SKY_FRAG = `${HEAD}${NOISE}
in vec2 q;
out vec4 o;
uniform vec3 F, R, U;
vec3 sky(float e){
  vec3 high = mix(vec3(.42, .63, .80), vec3(.13, .31, .53), smoothstep(.16, .62, e));
  return mix(vec3(.80, .86, .88), high, smoothstep(-.02, .2, e));
}
void main(){
  vec3 d = normalize(F + q.x*R + q.y*U);
  float e = d.z, az = atan(d.x, d.y);
  vec3 c = sky(e);
  float w = fbm(vec2(az*7., e*26. + az*2.)*1.2);
  c = mix(c, vec3(.95, .96, .95), smoothstep(.52, .86, w)*.5*smoothstep(.02, .16, e)*(1. - smoothstep(.3, .6, e)));
  float far = .034 + .05*fbm(vec2(az*5. + 3., 1.)) + .012*vn(vec2(az*22., 4.));
  float near = .012 + .03*fbm(vec2(az*8. + 9., 2.)) + .004*vn(vec2(az*160., 7.));
  c = mix(c, mix(vec3(.55, .66, .72), vec3(.47, .58, .64), smoothstep(0., far, e)), smoothstep(.003, -.003, e - far));
  vec3 wood = mix(vec3(.40, .50, .49), vec3(.31, .41, .40), smoothstep(0., near, e))*(.88 + .24*vn(vec2(az*420., e*150.)));
  c = mix(c, wood, smoothstep(.002, -.002, e - near));
  o = vec4(c, 1);
}`;

/** 地面。湯の花の丘・湯の流れた跡・草・見物の通路を塗り分け、噴いた後は濡らす */
export const GROUND_VERT = `${HEAD}
layout(location=0) in vec3 a;
layout(location=1) in vec3 n;
uniform mat4 M;
out vec3 w, N;
void main(){ w = a; N = n; gl_Position = M*vec4(a, 1); }`;
export const GROUND_FRAG = `${HEAD}${NOISE}
in vec3 w, N;
out vec4 o;
uniform vec3 eye;
uniform float wet;
void main(){
  float r = length(w.xy), an = atan(w.y, w.x), f = fbm(w.xy*.7), g = fbm(w.xy*.16 + 5.);
  vec3 c = mix(vec3(.88, .86, .81), mix(vec3(.80, .77, .71), vec3(.62, .58, .52), f), smoothstep(2., 12., r + f*5.));
  float terrace = smoothstep(.35, .5, abs(fract(w.z*4. + f*.7) - .5));
  c *= 1. - .13*terrace*smoothstep(26., 8., r);
  // 湯の流れた跡
  float ch = 0.;
  for(int i = 0; i < 4; i++){
    float a0 = float(i)*.72 + .42 + .13*sin(r*.23 + float(i)*2.);
    ch = max(ch, smoothstep(.085, .02, abs(an - a0))*smoothstep(3., 8., r)*smoothstep(31., 22., r));
  }
  c = mix(c, mix(vec3(.74, .45, .17), vec3(.45, .33, .17), smoothstep(8., 24., r + f*8.)), ch*.8);
  vec3 grass = mix(vec3(.50, .50, .27), vec3(.34, .40, .20), fbm(w.xy*.5 + 2.));
  grass = mix(grass, vec3(.55, .49, .34), smoothstep(.5, .7, g)*.6);
  c = mix(c, grass, smoothstep(25., 33., r + g*12. - 3.));
  // 見物の通路の板
  float walk = smoothstep(.12, -.12, abs(r - 36.) - 1.7), plank = an*36.*1.6;
  vec3 wood = vec3(.50, .43, .35)*(.82 + .28*h1(vec2(floor(plank), 1.)))*(1. - .4*smoothstep(.42, .5, abs(fract(plank) - .5)));
  c = mix(c, wood, walk*step(0., w.y));
  float W = max(wet*smoothstep(24., 6., r + f*8.), ch*wet);
  c *= 1. - .38*W;
  vec3 n = normalize(N + vec3(vn(w.xy*3.) - .5, vn(w.yx*3. + 9.) - .5, 0)*.3*(1. - W)), v = normalize(eye - w), H = normalize(SUN + v);
  c *= vec3(.40, .47, .56) + vec3(1.02, .92, .76)*max(0., dot(n, SUN));
  c += W*(pow(max(0., dot(n, H)), 60.)*.7 + .16*pow(1. - max(0., dot(n, v)), 3.));
  float vent = length(vec2(w.x - .01, w.y)/vec2(.36, .62));
  c = mix(vec3(.10, .075, .05), c, smoothstep(.92, 1.12, vent));
  c = mix(c*vec3(.86, .80, .72), c, smoothstep(1.1, 1.9, vent));
  c = mix(c, vec3(.66, .75, .79), smoothstep(70., 330., length(eye - w))*.65);
  o = vec4(c, 1);
}`;

/** 地面の切り口。shp は縦穴の形、prf は深さごとの水温（0〜1）と泡の割合 */
export const CUT_VERT = `${HEAD}
layout(location=0) in vec3 a;
uniform mat4 M;
out vec3 w;
void main(){ w = a; gl_Position = M*vec4(a, 1); }`;
export const CUT_FRAG = `${HEAD}${NOISE}
in vec3 w;
out vec4 o;
uniform vec3 eye;
uniform float tm, lev, lift, er, heat, side, neck, px;
uniform sampler2D shp, prf;
vec3 slice(float d){
  float x = clamp(d/22., 0., 1.)*255.;
  int i = int(x);
  return mix(texelFetch(shp, ivec2(i, 0), 0).rgb, texelFetch(shp, ivec2(min(i + 1, 255), 0), 0).rgb, fract(x));
}
vec2 profile(float d){
  float x = clamp(d/22., 0., .9999)*127.;
  int i = int(x);
  return mix(texelFetch(prf, ivec2(i, 0), 0).rg, texelFetch(prf, ivec2(min(i + 1, 127), 0), 0).rg, fract(x));
}
float capsule(vec3 p, vec3 a, vec3 b, float r){
  vec3 q = p - a, s = b - a;
  return length(q - s*clamp(dot(q, s)/dot(s, s), 0., 1.)) - r;
}
// 縦穴の壁までの距離。負なら縦穴の中
float wall(vec3 p){
  float d = -p.z;
  vec3 s = slice(d);
  float cx = (s.x + s.y)*.5, hx = (s.y - s.x)*.5, hy = s.z*.5;
  if(neck > .5) hx = mix(hx, max(hx, .45), smoothstep(1.4, 0., abs(d - 6.95)));
  float nz = (vn3(p*2.6) - .5)*.16 + (vn3(p*7.) - .5)*.05;
  float r = max((length(vec2((p.x - cx)/hx, p.y/hy)) - 1.)*min(hx, hy), d - 22.);
  r += nz*min(1., hx*2.2);
  if(side > .5){
    vec3 q = (p - vec3(-3.7, .3, -15.05))/vec3(2.15, 1.7, 1.42);
    q.z *= q.z > 0. ? 1.18 : 1.;
    float e = (length(q) - 1.)*1.42 + nz*1.3;
    r = min(r, min(e, capsule(p, vec3(-2.2, .2, -15.75), vec3(.0, 0., -15.95), .34) + nz*.7));
  }
  return r;
}
vec3 warmth(float k){
  return k < .5 ? mix(vec3(.10, .38, .62), vec3(.30, .62, .66), k*2.)
    : k < .82 ? mix(vec3(.30, .62, .66), vec3(.96, .70, .26), (k - .5)/.32)
    : mix(vec3(.96, .70, .26), vec3(.98, .36, .16), (k - .82)/.18);
}
// 岩の切り口。上から湯の花・小石まじりの砂・溶岩
vec3 rock(vec3 p, float s){
  float x = p.x, d = -p.z;
  float b1 = 2.6 + 2.79*(1. - exp(-x*x/170.)) + .5*fbm(vec2(x*.22, 1.));
  float b2 = 9.2 + 1.1*sin(x*.13) + fbm(vec2(x*.2, 7.));
  vec3 sinter = mix(vec3(.80, .76, .68), vec3(.66, .61, .53), fbm(vec2(x*.4, d*7. + sin(x*.3))));
  float best = 9., id = 0.;
  for(int L = 0; L < 2; L++){
    float sc = L == 0 ? 1.25 : 3.1;
    vec2 u = vec2(x + .35*vn(vec2(d, x)*1.7), d*1.25)*sc + float(L)*31., iu = floor(u);
    for(int i = -1; i < 2; i++) for(int j = -1; j < 2; j++){
      vec2 k = iu + vec2(i, j);
      float hh = h1(k + 3.);
      if(hh < .42) continue;
      vec2 q = k + .5 + .8*vec2(h1(k) - .5, h1(k + 7.) - .5) - u;
      float an = h1(k + 5.)*3.1;
      q = mat2(cos(an), -sin(an), sin(an), cos(an))*q;
      float dd = (length(q*vec2(1., 1.2 + .7*h1(k + 9.))) + .12*(vn(u*4.) - .5) - (.12 + .34*(hh - .42)))/sc*1.4;
      if(dd < best){ best = dd; id = h1(k + 11.); }
    }
  }
  vec3 gravel = mix(vec3(.47, .39, .30), vec3(.38, .31, .24), fbm(vec2(x, d)*1.3));
  vec3 pebble = mix(vec3(.52, .455, .375), vec3(.35, .30, .265), id);
  gravel = mix(gravel, pebble*(1. + .35*smoothstep(0., -.2, best)), smoothstep(.015, -.02, best)*.8);
  gravel *= 1. - .16*smoothstep(.05, 0., abs(best));
  float j1 = abs(fract(x*.21 + .055*d + .5*vn(vec2(x*.16, d*.22))) - .5);
  float j2 = abs(fract(d*.19 - .03*x + .6*vn(vec2(x*.12 + 4., d*.2))) - .5);
  float m1 = smoothstep(.38, .6, vn(vec2(x*.25, d*.3) + 8.)), m2 = smoothstep(.4, .62, vn(vec2(x*.2, d*.35) + 21.));
  vec3 lava = mix(vec3(.375, .325, .31), vec3(.285, .25, .25), fbm(vec2(x*.35 + d*.1, d*2.2 + sin(x*.35)*.8)));
  vec2 rq = mat2(.80, .60, -.60, .80)*vec2(x, d);
  lava *= 1. + .34*(fbm(rq*7.) - .47) + .12*(vn(vec2(x*2., d*2.)) - .5) + .10*(vn(rq*61.) - .5);
  lava *= 1. - .34*smoothstep(.016, .003, j1)*m1 - .28*smoothstep(.014, .003, j2)*m2;
  lava += .05*(smoothstep(.03, .016, j1)*m1);
  vec3 c = mix(mix(sinter, gravel, smoothstep(-.2, .2, d - b1)), lava, smoothstep(-.35, .35, d - b2));
  // 縦穴の壁に付いた湯の花
  float rim = smoothstep(.55, .1, s + .18*fbm(p.xz*3.));
  c = mix(c, vec3(.83, .77, .67)*(.9 + .2*vn(p.xz*vec2(14., 4.))), rim*.86);
  c *= 1. - .45*smoothstep(.06, 0., s);
  float glow = heat*smoothstep(15.5, 24.5, d)*exp(-pow((x - .2)/(3.8 + .5*sin(tm*.3)), 2.));
  glow *= .75 + .5*fbm(vec2(x*.8 + tm*.05, d*.8 - tm*.22));
  c = mix(c, vec3(1., .34, .09), clamp(glow, 0., 1.)*.85);
  return c*(.74 + .34*smoothstep(24., -2., d))*mix(1., .55, smoothstep(20., 60., abs(x)));
}
// 縦穴の中。視線に沿って奥の壁までたどり、通った水の量と温度から色を決める
vec3 hollow(vec3 p, float s){
  vec3 rd = normalize(p - eye), q = p;
  float t = 0., wl = 0., kk = 0., kw = 0., g = s, L = lev - .03*sin(p.x*9. + tm*4.)*(.4 + 2.*lift);
  for(int i = 0; i < 44; i++){
    q = p + rd*t;
    g = wall(q);
    if(g > 0.) break;
    float st = max(-g*.75, .035);
    if(-q.z > L){ vec2 k = profile(-q.z); wl += st; kk += k.x*st; kw += k.y*st; }
    t += st;
    if(t > 7.) break;
  }
  float e = .03;
  vec3 n = normalize(vec3(wall(q + vec3(e, 0, 0)) - g, wall(q + vec3(0, e, 0)) - g, wall(q + vec3(0, 0, e)) - g));
  float light = .34 + .75*max(0., dot(-n, normalize(vec3(-.35, -.85, .5))));
  vec3 back = mix(vec3(.70, .62, .51), vec3(.50, .42, .34), fbm(q.xz*2. + q.y))*light*(1. - .12*q.y), c = back;
  if(wl > 0.){
    float k = kk/wl, v = kw/wl, d = -p.z;
    vec3 col = warmth(k);
    float fl = fbm(vec2(p.x*3.2 + sin(tm*.4 + d)*.4, d*1.5 + tm*(1.2 + er*9.)));
    float froth = smoothstep(.62 - .55*v, .95 - .5*v, fl + .28*vn(vec2(p.x*13., d*7. + tm*(3. + er*16.))));
    col = mix(col*(.80 + .34*fl), vec3(1., .96, .90), froth*clamp(v*1.5, 0., .86));
    c = mix(back*mix(vec3(.75, .9, 1.), col*1.4, .6), col, 1. - exp(-wl*1.25 - .5));
  }
  c = mix(c, vec3(.93, .98, 1.), smoothstep(.055 + px, .0, abs(-p.z - L))*.85*(1. - er));
  float edge = smoothstep(-.10 - px, -.0, s);
  return c*(1. - .35*edge) + .10*smoothstep(-.22, -.08, s)*(1. - edge);
}
void main(){
  vec3 p = vec3(w.x, 0., w.z);
  float s = wall(p);
  o = vec4(s > 0. ? rock(p, s) : hollow(p, s), 1);
}`;

/** 粒。e.x は種類（0 しずく・1 湯気・2 泡・3 泡立つ水）、e.y は模様の流れる速さ */
export const SPRITE_VERT = `${HEAD}
layout(location=0) in vec2 q;
layout(location=1) in vec4 a;
layout(location=2) in vec4 b;
layout(location=3) in vec2 e;
uniform mat4 M;
uniform vec3 R, U;
uniform vec2 vp;
out vec2 uv;
out vec4 I;
out float kd, ws;
void main(){
  uv = q; kd = e.x; ws = e.y; I = vec4(b.xyz, a.w);
  vec3 w = a.xyz;
  if(e.x < .5){
    // しずくは、動く向きへ伸ばす
    vec4 c = M*vec4(w, 1), d = M*vec4(w - b.xyz*.045, 1);
    vec2 s = (c.xy/c.w - d.xy/d.w)*vp;
    float l = length(s), r = max(b.w*vp.y*1.9/c.w, .55);
    s = l > .001 ? s/l : vec2(0, 1);
    c.xy += (vec2(-s.y, s.x)*q.x*r + s*q.y*(r + l*.5))/vp*c.w;
    gl_Position = c;
    I.xyz = vec3(e.y);
  } else gl_Position = M*vec4(w + (R*q.x + U*q.y)*b.w, 1);
}`;
export const SPRITE_FRAG = `${HEAD}${NOISE}
in vec2 uv;
in vec4 I;
in float kd, ws;
out vec4 o;
uniform float tm;
void main(){
  float r = length(uv);
  if(r > 1.) discard;
  if(kd < .5){ float a = I.w*(1. - smoothstep(.35, 1., r)); o = vec4(vec3(.93, .97, 1.)*a, a); return; }
  if(kd > 1.5 && kd < 2.5){
    float ring = smoothstep(.45, .95, r), hl = smoothstep(.36, .1, length(uv - vec2(-.36, .4)));
    float a = I.w*smoothstep(1., .86, r)*(.24 + .62*ring + hl*.7);
    o = vec4(mix(vec3(1., .98, .94), vec3(1.), ring)*a, a);
    return;
  }
  vec2 s = uv*1.55 + I.xy*vec2(13.7, 9.1) + vec2(0, -tm*.12*ws);
  float n = fbm(s + vec2(I.z*31., 0)), a = smoothstep(1., .12, r + (n - .45)*.95)*I.w;
  vec3 N = normalize(vec3(uv.x, -sqrt(max(0., 1. - r*r)), uv.y) + vec3(n - .5, 0, fbm(s + 7.) - .5)*1.5);
  float df = smoothstep(-.6, .95, dot(N, SUN));
  vec3 c = kd > 2.5 ? mix(vec3(.72, .81, .88), vec3(1.), df) : mix(vec3(.60, .68, .76), vec3(1., .985, .95), df);
  o = vec4(c*a, a);
}`;

/** 林の木（b.x = 0）と見物の人（b.x = 1）の板。いつもこちらを向く */
export const BOARD_VERT = `${HEAD}
layout(location=0) in vec2 q;
layout(location=1) in vec4 a;
layout(location=2) in vec3 b;
uniform mat4 M;
uniform vec3 R;
out vec2 uv;
out vec3 I, w;
void main(){
  uv = q; I = b;
  w = a.xyz + normalize(vec3(R.xy, 0))*q.x*a.w*b.y + vec3(0, 0, (q.y*.5 + .5)*a.w);
  gl_Position = M*vec4(w, 1);
}`;
export const BOARD_FRAG = `${HEAD}${NOISE}
in vec2 uv;
in vec3 I, w;
out vec4 o;
uniform vec3 eye;
vec3 tree(float y){
  float t = max(0., 1. - y);
  float wd = pow(t, .82)*(.72 + .28*sin(y*(38. + 9.*I.z) + I.z*20.) + .22*(vn(vec2(uv.x*9. + I.z*40., y*42.)) - .5))*.98;
  if(y < .06) wd = .07;
  if(abs(uv.x) > wd) discard;
  float n = vn(vec2(uv.x*14. + I.z*9., y*46.)), l = .5 - .5*uv.x/max(wd, .05);
  vec3 c = mix(vec3(.10, .17, .12), vec3(.27, .36, .19), clamp(l*.85 + n*.5 - .3, 0., 1.))*(.68 + .5*y);
  if(I.z > .86) c = mix(c, vec3(.42, .36, .29), .55);
  return y < .06 ? vec3(.24, .19, .15) : c;
}
vec3 person(float y){
  float hd = length(vec2(uv.x*.42, y) - vec2(0, .91)) - .085;
  float bd = max(abs(uv.x) - mix(.36, .52, smoothstep(.3, .75, y)) + smoothstep(.76, .84, y)*.4, y - .83);
  bool leg = y < .46;
  if(leg) bd = max(bd, .07 - abs(uv.x));
  if(min(hd, bd) > 0.) discard;
  float k = I.z;
  vec3 wear = k < .2 ? vec3(.72, .22, .17) : k < .4 ? vec3(.17, .33, .55) : k < .6 ? vec3(.83, .67, .25)
    : k < .8 ? vec3(.85, .85, .82) : vec3(.22, .45, .36);
  return (hd < 0. ? vec3(.55, .39, .29) : leg ? vec3(.20, .22, .29) : wear)*(.72 + .4*(.5 - .5*uv.x));
}
void main(){
  float y = uv.y*.5 + .5;
  vec3 c = I.x < .5 ? tree(y) : person(y);
  o = vec4(mix(c, vec3(.62, .72, .77), smoothstep(60., 330., length(eye - w))*.62), 1);
}`;
