/** 夜の道の立体図のシェーダ（GLSL ES 3.00） */

const HEAD = `#version 300 es
precision highp float;
`;
/** 視点。E は位置、R・U・F は右・上・前の向き、pj は横と縦の倍率 */
const CAM = `uniform vec3 E, R, U, F;
uniform vec2 pj;
vec4 cam(vec3 p){
  vec3 d = p - E;
  float w = dot(d, F);
  return vec4(dot(d, R)*pj.x, dot(d, U)*pj.y, w*1.000333 - 1.0002, w);
}
`;

/** 空・遠くの街・地面を、画素ごとに視線の向きから塗る */
const SKY_V = `${HEAD}out vec2 v;
void main(){
  v = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
  gl_Position = vec4(v, 0., 1.);
}`;
const SKY_F = `${HEAD}uniform vec3 E, R, U, F;
uniform vec2 span;        // 画面の端までの視線の傾き
uniform bool rail;
uniform float half_, shift, lamps;  // 道幅の半分・道の中央のずれ・街灯の間隔
uniform vec3 car, man;    // man.z は人の拡大率
uniform float carK, red, beam;
in vec2 v;
out vec4 o;

float rnd1(float n){ return fract(sin(n*127.1 + 11.7)*43758.5453); }
float rnd(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)))*43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3. - 2.*f);
  return mix(mix(rnd(i), rnd(i + vec2(1, 0)), f.x), mix(rnd(i + vec2(0, 1)), rnd(i + 1.), f.x), f.y);
}
// 幅 w の線。f は 1 画素の長さで、細かすぎる模様のちらつきを抑える
float stripe(float d, float w, float f){ return 1. - smoothstep(w - f*.7, w + f*.7, abs(d)); }

vec3 night(float az, float el){
  vec3 s = mix(vec3(.30, .275, .41), vec3(.105, .15, .29), smoothstep(0., .22, el));
  s = mix(s, vec3(.035, .055, .13), smoothstep(.15, .75, el));
  // 星
  vec2 g = vec2(az, el)*120., c = floor(g);
  float r = rnd(c);
  if(r > .965 && el > .05){
    vec2 b = c + vec2(rnd(c + 3.), rnd(c + 9.))*.6 + .2;
    float w = length((g - b)*vec2(cos(el), 1.)), z = max(.05, length(fwidth(g))*.55);
    s += vec3(.85, .9, 1.)*(.25 + .75*rnd(c + 5.))*(1. - smoothstep(z*.4, z*1.3, w));
  }
  // 遠くの丘と街の明かり
  float fe = fwidth(el), hill = .03 + .014*sin(az*5. + 1.) + .008*sin(az*13.);
  s = mix(s, vec3(.10, .128, .225), 1. - smoothstep(hill - fe, hill + fe, el));
  const float BW = .042;
  float bi = floor(az/BW), bf = fract(az/BW)*BW, bh = .012 + .05*pow(rnd1(bi + 70.), 2.);
  if(rnd1(bi + 7.) > .2){
    s = mix(s, vec3(.062, .088, .16), 1. - smoothstep(bh - fe, bh + fe, el));
    vec2 wc = vec2(bf/.007, el/.0085), wi = floor(wc), wf = fract(wc);
    float on = step(.62, rnd(wi + bi*17.))*step(.25, wf.x)*step(wf.x, .7)*step(.3, wf.y)*step(wf.y, .75)
      *step(el, bh - .005)*step(.001, el);
    s = mix(s, mix(vec3(.91, .76, .48), vec3(.66, .77, .9), step(.75, rnd(wi + 3.))), on*.75);
  }
  return s;
}

vec3 ground(vec2 p){
  vec2 f = min(fwidth(p), vec2(40.));
  float ff = max(f.x, f.y);
  vec3 a = vec3(.075, .112, .15)*(.86 + .28*mix(noise(p*.09), .5, smoothstep(4., 14., ff)))
    *(.95 + .1*mix(noise(p*1.1), .5, smoothstep(.4, 1.4, ff)));
  float ry = p.y - shift, ay = abs(ry), on = 1. - smoothstep(half_ - f.y*.7, half_ + f.y*.7, ay);
  if(rail){
    // 砂利・枕木・レール
    a = mix(a, vec3(.165, .17, .19)*(.8 + .4*mix(noise(p*3.), .5, smoothstep(.2, .7, ff))), on);
    float tie = (1. - smoothstep(half_*.62 - f.y, half_*.62 + f.y, ay))
      *mix(stripe(fract(p.x/1.5)*1.5 - .75, .32, f.x), .42, smoothstep(.5, 1.5, f.x));
    a = mix(a, vec3(.30, .26, .22), tie*.9);
    a = mix(a, vec3(.62, .68, .72), stripe(ay - half_*.42, max(.13, f.y*.5), f.y));
  } else {
    // 舗装・路側の線・中央線・縁石・街灯の明かり
    a = mix(a, vec3(.145, .172, .215)*(.93 + .14*mix(noise(p*2.), .5, smoothstep(.3, 1., ff))), on);
    a = mix(a, vec3(.52, .57, .61), stripe(ay - (half_ - .55), max(.10, f.y*.4), f.y)*.9);
    a = mix(a, vec3(.80, .83, .85), stripe(ry, max(.10, f.y*.4), f.y)
      *mix(step(fract(p.x/7.), .55), .55, smoothstep(1.5, 5., f.x)));
    a = mix(a, vec3(.20, .225, .26), stripe(ay - (half_ + .45), .42, f.y)*.8);
    float lx = (fract(p.x/lamps + .5) - .5)*lamps, d = lx*lx + pow(ry + half_ - 1.6, 2.)*1.5;
    a += a*vec3(3.6, 2.7, 1.5)*exp(-d/34.) + vec3(.05, .035, .015)*exp(-d/60.);
  }
  // 乗り物の影・赤色灯の照り返し・前照灯
  vec2 u = (p - car.xy)/carK;
  a *= 1. - .65*exp(-pow(abs(u.x)/3.2, 6.) - pow(abs(u.y)/1.35, 4.));
  a += (a*3. + .035)*vec3(1., .14, .10)*red*exp(-dot(u, u)/34.);
  if(beam > 0. && u.x > 2.){
    float w = .7 + (u.x - 2.)*.22;
    a += (a*3.2 + .02)*vec3(1., .9, .68)*beam*exp(-pow(u.y/w, 2.))*exp(-(u.x - 2.)/9.)*smoothstep(2.2, 4., u.x);
  }
  // 人の影
  vec2 m = (p - man.xy)/man.z;
  a *= 1. - .6*exp(-dot(m, m)*1.6);
  float fog = smoothstep(110., 420., length(p - E.xy) - E.z*1.4);
  return mix(a, vec3(.078, .104, .18), fog);
}

void main(){
  vec3 d = normalize(F + R*v.x*span.x + U*v.y*span.y);
  vec3 s = night(atan(d.x, -d.y), asin(clamp(d.z, -1., 1.)));
  if(d.z < 0.) s = ground(E.xy - d.xy*E.z/d.z);
  o = vec4(s, 1.);
}`;

/** 乗り物・人・街。alpha が 1 より小さいときは、白っぽい半透明の影にする */
const MESH_V = `${HEAD}${CAM}layout(location=0) in vec3 p;
layout(location=1) in vec3 n;
layout(location=2) in vec3 c;
uniform vec4 at;      // 置く位置と拡大率
uniform float alpha, red;
uniform vec3 lamp;    // 赤色灯の位置
out vec4 vc;
void main(){
  vec3 w = p*at.w + at.xyz, l = vec3(1.);
  if(dot(n, n) > .1){
    vec3 q = lamp - w;
    l = vec3(.40, .44, .56)
      + .42*vec3(.8, .86, 1.)*max(0., dot(n, normalize(vec3(-.25, .6, .75))))
      + .22*vec3(1., .8, .5)*max(0., dot(n, normalize(vec3(.3, -.7, .8))))
      + vec3(1.4, .2, .15)*max(0., dot(n, normalize(q)))*red/(1. + dot(q, q)*.012);
  }
  vc = vec4(mix(c*l, vec3(.8, .86, .92), alpha < .99 ? .75 : 0.), alpha);
  gl_Position = cam(w);
}`;
const MESH_F = `${HEAD}in vec4 vc;
out vec4 o;
void main(){ o = vc; }`;

/** 波の半球。縁ほど明るい泡のように描き、進む向きの高さで色を付ける */
const SHELL_V = `${HEAD}${CAM}layout(location=0) in vec3 p;
uniform vec4 at;
out vec3 w, n;
void main(){ n = p; w = p*at.w + at.xyz; gl_Position = cam(w); }`;
const SHELL_F = `${HEAD}in vec3 w, n;
uniform vec3 E, high, low, same;
uniform float a, tinted;
out vec4 o;
void main(){
  vec3 k = normalize(n);
  float edge = pow(1. - abs(dot(k, normalize(E - w))), 3.2), s = k.x*tinted;
  vec3 t = mix(same, s > 0. ? high : low, pow(min(1., abs(s)), .7));
  o = vec4(t*(edge*.42 + .028)*a*smoothstep(-.01, .03, k.z), 1.);
}`;

/** マッハコーン。p.x は頂点からの割合、p.yz は軸のまわりの向き */
const CONE_V = `${HEAD}${CAM}layout(location=0) in vec3 p;
uniform vec3 tip;
uniform float len, slope;
out vec3 w, n;
out float u;
void main(){
  u = p.x;
  w = tip + vec3(-p.x*len, p.yz*p.x*len*slope);
  n = normalize(vec3(slope, p.yz));
  gl_Position = cam(w);
}`;
const CONE_F = `${HEAD}in vec3 w, n;
in float u;
uniform vec3 E;
out vec4 o;
void main(){
  float edge = pow(1. - abs(dot(normalize(n), normalize(E - w))), 2.6);
  o = vec4(vec3(.95, .76, .19)*(edge*.34 + .06)*(1. - smoothstep(.35, 1., u)), 1.);
}`;

/** 太さを px で決める線。両端に色と濃さを持ち、まわりをうすく光らせる */
const LINE_V = `${HEAD}${CAM}layout(location=0) in vec3 a;
layout(location=1) in vec3 b;
layout(location=2) in vec4 ca;
layout(location=3) in vec4 cb;
layout(location=4) in float width;
uniform vec2 view;
out vec4 vc;
out float s, hw;
void main(){
  const float NEAR = .6;
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)*2. - 1.);
  vec4 A = cam(a), B = cam(b);
  if(A.w < NEAR && B.w < NEAR){ gl_Position = vec4(2., 2., 2., 1.); return; }
  if(A.w < NEAR) A = mix(A, B, (NEAR - A.w)/(B.w - A.w));
  if(B.w < NEAR) B = mix(B, A, (NEAR - B.w)/(A.w - B.w));
  vec2 d = (B.xy/B.w - A.xy/A.w)*view;
  d = length(d) < 1e-5 ? vec2(1., 0.) : normalize(d);
  hw = width*.5;
  float wide = hw + 5.;
  s = q.y*wide;
  vec4 P = mix(A, B, q.x);
  P.xy += vec2(-d.y, d.x)*s/view*2.*P.w;
  P.z -= .002*P.w;
  gl_Position = P;
  vc = mix(ca, cb, q.x);
}`;
const LINE_F = `${HEAD}in vec4 vc;
in float s, hw;
out vec4 o;
void main(){
  float d = abs(s);
  o = vec4(vc.rgb*vc.a*min(1., 1. - smoothstep(hw - .6, hw + .6, d) + exp(-d*d/14.)*.22), 1.);
}`;

/** 街灯と赤色灯のにじみ */
const GLOW_V = `${HEAD}${CAM}uniform vec4 at;
out vec2 q;
void main(){
  q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1))*2. - 1.;
  gl_Position = cam(at.xyz + (R*q.x + U*q.y)*at.w);
}`;
const GLOW_F = `${HEAD}in vec2 q;
uniform vec3 col;
out vec4 o;
void main(){ o = vec4(col*pow(max(0., 1. - length(q)), 2.4), 1.); }`;

export const SHADERS = {
  sky: [SKY_V, SKY_F],
  mesh: [MESH_V, MESH_F],
  shell: [SHELL_V, SHELL_F],
  cone: [CONE_V, CONE_F],
  line: [LINE_V, LINE_F],
  glow: [GLOW_V, GLOW_F],
} as const;
export type ShaderName = keyof typeof SHADERS;
