/** 立体の映像のシェーダ */
const COMMON = `
uniform vec3 sunDir, sunC, amb, gnd, zen, hor, eye;
uniform float fogA, fogB, time, W, paper, shadowScale;
uniform highp sampler2DShadow shadowT;
uniform mat4 lightM;
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3. - 2.*f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
vec3 skyAt(vec3 d){
  vec3 c = mix(hor, zen, 1. - exp(-max(d.z, 0.)*3.2));
  float s = max(dot(d, sunDir), 0.);
  c += sunC*(pow(s, 900.)*4. + pow(s, 24.)*.10 + pow(s, 5.)*.05);
  if(d.z > .015){
    vec2 q = d.xy/(d.z + .12)*1.15 + vec2(time*.004, 0.);
    float n = vnoise(q)*.55 + vnoise(q*2.1 + 7.)*.28 + vnoise(q*4.3 + 3.)*.17;
    c = mix(c, mix(hor, vec3(1.), .72)*(.86 + .2*n), smoothstep(.52, .80, n)*smoothstep(.015, .22, d.z)*.72);
  }
  return c;
}
vec3 fog(vec3 c, vec3 p){
  float f = smoothstep(fogA, fogB, length(p - eye));
  vec3 far = skyAt(normalize(vec3((p - eye).xy, abs(p.z - eye.z)*.2 + 1.)));
  return mix(c, mix(hor, far, .15), f);
}
vec3 tone(vec3 c){ c *= .60; c = (c*(2.51*c + .03))/(c*(2.43*c + .59) + .14); return pow(clamp(c, 0., 1.), vec3(1./2.2)); }
vec3 whiteSky(float z){ return vec3(.955, .96, .965)*paper*mix(1., .93, clamp(z*1.6, 0., 1.)); }
float lit(vec3 p, vec3 n){
  vec4 q = lightM*vec4(p + n*.05*shadowScale, 1.);
  vec3 s = q.xyz*.5 + .5;
  if(any(lessThan(s, vec3(0.))) || any(greaterThan(s, vec3(1.)))) return 1.;
  float a = 0., t = 1./2048.;
  for(int i = -1; i <= 1; i++) for(int j = -1; j <= 1; j++) a += texture(shadowT, vec3(s.xy + vec2(i, j)*t*1.1, s.z - .0007));
  vec2 e = min(s.xy, 1. - s.xy);
  return mix(1., a/9., smoothstep(0., .06, min(e.x, e.y)));
}`;
export const VS = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec4 c;
uniform mat4 vp, m;
out vec3 P, N, L; out vec4 C;
invariant gl_Position;
void main(){ vec4 w = m*vec4(p, 1.); P = w.xyz; L = p; N = mat3(m)*n; C = c; gl_Position = vp*w; }`;
/** C.a は質感。0 ふつう・1 塗った鉄・2 窓・3 光る物・4 砂利 */
export const FS = `#version 300 es
precision highp float;
in vec3 P, N, L; in vec4 C;
out vec4 o;
uniform float glow, A;
${COMMON}
void main(){
  vec3 n = normalize(N), v = normalize(eye - P);
  if(!gl_FrontFacing) n = -n;
  float far = length(P - eye), s = lit(P, n), d = max(dot(n, sunDir), 0.), fr = pow(1. - max(dot(n, v), 0.), 5.);
  vec3 b = C.rgb*(.88 + .13*vnoise(L.xy*1.7 + L.z*2.3) + .12*vnoise(L.xy*.13 + L.z*.2));
  if(C.a > 3.5){
    float k = 1./(1. + far*.03);
    b = C.rgb*(1. + (hash(floor(P.xy*17.))*.75 + vnoise(P.xy*9.)*.6 - .68)*k);
  }
  vec3 a = mix(gnd, amb, n.z*.5 + .5);
  float nh = max(dot(n, normalize(sunDir + v)), 0.);
  vec3 r = reflect(-v, n); r.z = abs(r.z);
  vec3 c = b*(a + sunC*d*s);
  if(C.a > 3.5) ;
  else if(C.a > 2.5) c = C.rgb*(1. + glow*3.);
  else if(C.a > 1.5) c = b*(a*.5 + sunC*d*s*.3) + skyAt(r)*(.22 + .6*fr) + sunC*pow(nh, 180.)*s*2.;
  else if(C.a > .5) c += sunC*s*pow(nh, 46.)*.42 + skyAt(r)*fr*.22;
  vec3 q = tone(fog(c, P));
  if(W > 0.){
    float k = .79 + .06*n.z + .17*d*mix(1., s, .72);
    vec3 w = mix(vec3(.965, .97, .975)*k, vec3(.50, .585, .665)*(k + .1), clamp((1. - A)*1.4, 0., 1.))*paper;
    if(C.a > 2.5 && C.a < 3.5 && glow > .2) w = mix(w, tone(C.rgb*3.), .9);
    w = mix(w, whiteSky(0.), smoothstep(fogA*.55, fogB*.7, far));
    q = mix(q, w, W);
  }
  o = vec4(q, A);
}`;
export const DVS = `#version 300 es
layout(location=0) in vec3 p;
uniform mat4 vp, m;
invariant gl_Position;
void main(){ vec4 w = m*vec4(p, 1.); gl_Position = vp*w; }`;
export const DFS = `#version 300 es
precision mediump float;
void main(){}`;
export const SVS = `#version 300 es
layout(location=0) in vec2 p;
out vec2 q;
void main(){ q = p; gl_Position = vec4(p, .99999, 1.); }`;
export const SFS = `#version 300 es
precision highp float;
in vec2 q; out vec4 o;
uniform vec3 rx, ry, rz;
${COMMON}
void main(){
  vec3 d = normalize(rx*q.x + ry*q.y + rz);
  o = vec4(mix(tone(skyAt(vec3(d.xy, abs(d.z)))), whiteSky(d.z), W), 1.);
}`;
export const LVS = `#version 300 es
layout(location=0) in vec3 a; layout(location=1) in vec3 b; layout(location=2) in float u0;
uniform mat4 vp, m; uniform vec2 res; uniform float wid;
out float u;
void main(){
  vec4 A = vp*(m*vec4(a, 1.)), B = vp*(m*vec4(b, 1.));
  float e = .05, t0 = 0., t1 = 1.;
  if(A.w < e && B.w < e){ gl_Position = vec4(2., 2., 2., 1.); return; }
  if(A.w < e) t0 = (e - A.w)/(B.w - A.w);
  if(B.w < e) t1 = (e - A.w)/(B.w - A.w);
  vec4 p = mix(A, B, t0), q = mix(A, B, t1);
  vec2 d = (q.xy/q.w - p.xy/p.w)*res;
  float l = length(d);
  d = l > 1e-4 ? d/l : vec2(1., 0.);
  float t = float(gl_VertexID >> 1), s = float(gl_VertexID & 1)*2. - 1.;
  vec4 r = mix(p, q, t);
  r.xy += (vec2(-d.y, d.x)*s + d*(t*2. - 1.)*.5)*wid/res*r.w;
  r.z -= .0006*r.w;
  gl_Position = r;
  u = u0 + mix(t0, t1, t)*length(b - a);
}`;
export const LFS = `#version 300 es
precision highp float;
in float u; out vec4 o;
uniform vec3 col, dash; uniform float al;
void main(){
  float k = 1.;
  if(dash.x > 0.) k = fract((u - dash.z)/dash.x) < dash.y ? 1. : .22;
  o = vec4(col, al*k);
}`;
export const TFS = `#version 300 es
precision highp float;
in vec3 P, N, L; in vec4 C; out vec4 o;
uniform vec3 col; uniform float al;
void main(){ vec3 n = normalize(N); o = vec4(col*(.72 + .28*abs(n.z*.6 + n.y*.45 + n.x*.3)), al); }`;
/** ランプの光のにじみ。1 つを 4 頂点の四角で描く */
export const HVS = `#version 300 es
uniform mat4 vp; uniform vec3 at; uniform vec2 res; uniform float rad, least;
out vec2 q;
void main(){
  vec4 p = vp*vec4(at, 1.);
  q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1))*2. - 1.;
  if(p.w < .1){ gl_Position = vec4(2., 2., 2., 1.); return; }
  float px = max(rad*res.y*.5*length(vec3(vp[0][1], vp[1][1], vp[2][1]))/p.w, least);
  p.xy += q*px*2./res*p.w;
  p.z -= .002*p.w;
  gl_Position = p;
}`;
export const HFS = `#version 300 es
precision highp float;
in vec2 q; out vec4 o;
uniform vec3 col; uniform float al;
void main(){
  float r = length(q);
  if(r > 1.) discard;
  float k = pow(1. - r, 2.6) + smoothstep(.22, .10, r)*.9;
  o = vec4(mix(col, vec3(1., .93, .88), smoothstep(.2, .05, r)*.75), al*min(k, 1.));
}`;
