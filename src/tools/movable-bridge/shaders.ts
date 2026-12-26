/** 立体の図のシェーダ。光・空・霧・影の計算（COMMON）を、物・空・水が共通に使う */

const COMMON = `
uniform vec3 sunDir, sunC, amb, gnd, zen, hor, eye, waterC;
uniform float fogA, fogB, time, clearW, W, paper;
uniform highp sampler2DShadow shadowT;
uniform mat4 lightM;
float hash(vec2 p){
  p = fract(p*vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x*p.y);
}
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f*f*(3. - 2.*f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
// 空の色。太陽のまわりを明るくし、流れる雲を重ねる
vec3 skyAt(vec3 d){
  vec3 c = mix(hor, zen, 1. - exp(-max(d.z, 0.)*3.2));
  float s = max(dot(d, sunDir), 0.);
  c += sunC*(pow(s, 900.)*4. + pow(s, 24.)*.10 + pow(s, 5.)*.05);
  if(d.z > .015){
    vec2 q = d.xy/(d.z + .12)*1.15 + vec2(time*.004, 0.);
    float n = vnoise(q)*.55 + vnoise(q*2.1 + 7.)*.28 + vnoise(q*4.3 + 3.)*.17;
    float k = smoothstep(.52, .80, n)*smoothstep(.015, .22, d.z);
    c = mix(c, mix(hor, vec3(1.), .72)*(.86 + .2*n), k*.72);
  }
  return c;
}
vec3 fog(vec3 c, vec3 p){
  float f = smoothstep(fogA, fogB, length(p - eye));
  vec3 far = skyAt(normalize(vec3((p - eye).xy, abs(p.z - eye.z)*.2 + 1.)));
  return mix(c, mix(hor, far, .15), f);
}
vec3 tone(vec3 c){
  c *= .60;
  c = (c*(2.51*c + .03))/(c*(2.43*c + .59) + .14);
  return pow(clamp(c, 0., 1.), vec3(1./2.2));
}
// 「しくみ」の白い景色
vec3 whiteSky(float z){ return vec3(.955, .96, .965)*paper*mix(1., .93, clamp(z*1.6, 0., 1.)); }
// 日の当たり具合。影の地図のまわりの 9 点をならす
float lit(vec3 p, vec3 n){
  vec4 q = lightM*vec4(p + n*.12*shadowScale, 1.);
  vec3 s = q.xyz*.5 + .5;
  if(any(lessThan(s, vec3(0.))) || any(greaterThan(s, vec3(1.)))) return 1.;
  float a = 0., t = 1./2048.;
  for(int i = -1; i <= 1; i++) for(int j = -1; j <= 1; j++) a += texture(shadowT, vec3(s.xy + vec2(i, j)*t*1.1, s.z - .0009));
  return a/9.;
}`;

/** 物と水面の頂点 */
export const VS = `#version 300 es
layout(location=0) in vec3 p;
layout(location=1) in vec3 n;
layout(location=2) in vec4 c;
uniform mat4 vp, m;
out vec3 P, N;
out vec4 C;
invariant gl_Position;
void main(){
  vec4 w = m*vec4(p, 1.);
  P = w.xyz;
  N = mat3(m)*n;
  C = c;
  gl_Position = vp*w;
}`;

/** 物。C.a は質感で、0 ふつう・1 塗った鉄・2 窓・3 光る物 */
export const FS = `#version 300 es
precision highp float;
in vec3 P, N;
in vec4 C;
out vec4 o;
uniform float clip, glow, shadowScale, A;
${COMMON}
void main(){
  if(clip > .5 && P.z < -.02) discard;
  vec3 n = normalize(N), v = normalize(eye - P);
  if(!gl_FrontFacing) n = -n;
  float s = lit(P, n), d = max(dot(n, sunDir), 0.), fr = pow(1. - max(dot(n, v), 0.), 5.);
  vec3 b = C.rgb*(.86 + .16*vnoise(P.xy*1.7 + P.z*2.3) + .14*vnoise(P.xy*.13 + P.z*.2));
  vec3 a = mix(gnd, amb, n.z*.5 + .5);
  float nh = max(dot(n, normalize(sunDir + v)), 0.);
  vec3 r = reflect(-v, n);
  r.z = abs(r.z);
  vec3 c = b*(a + sunC*d*s);
  if(C.a > 2.5) c = b*(1. + glow*3.);
  else if(C.a > 1.5) c = b*(a*.5 + sunC*d*s*.3) + skyAt(r)*(.22 + .6*fr) + sunC*pow(nh, 180.)*s*2.;
  else if(C.a > .5) c += sunC*s*pow(nh, 46.)*.42 + skyAt(r)*fr*.22;
  // 水に沈んだ所は、深いほど水の色に近づける
  if(P.z < 0.) c = mix(c*mix(vec3(1.), waterC*2.2, .55), waterC*(amb + sunC*.35), 1. - exp(P.z*clearW));
  vec3 q = tone(fog(c, P));
  if(W > 0.){
    float k = .79 + .06*n.z + .17*d*mix(1., s, .72);
    vec3 w = mix(vec3(.965, .97, .975)*k, vec3(.50, .585, .665)*(k + .1), clamp((1. - A)*1.4, 0., 1.))*paper;
    w = mix(w, whiteSky(0.), smoothstep(fogA*.55, fogB*.7, length(P - eye)));
    q = mix(q, w, W);
  }
  o = vec4(q, A);
}`;

/** 奥行きだけ */
export const DVS = `#version 300 es
layout(location=0) in vec3 p;
uniform mat4 vp, m;
invariant gl_Position;
void main(){
  vec4 w = m*vec4(p, 1.);
  gl_Position = vp*w;
}`;
export const DFS = `#version 300 es
precision mediump float;
void main(){}`;

/** 空 */
export const SVS = `#version 300 es
layout(location=0) in vec2 p;
out vec2 q;
void main(){ q = p; gl_Position = vec4(p, .99999, 1.); }`;
export const SFS = `#version 300 es
precision highp float;
in vec2 q;
out vec4 o;
uniform vec3 rx, ry, rz;
uniform float shadowScale;
${COMMON}
void main(){
  vec3 d = normalize(rx*q.x + ry*q.y + rz);
  o = vec4(mix(tone(skyAt(vec3(d.xy, abs(d.z)))), whiteSky(d.z), W), 1.);
}`;

/** 水面。wk は船の位置・向き・長さ、wk2 は幅と速さ。船の後ろに波と泡を足す */
export const WFS = `#version 300 es
precision highp float;
in vec3 P, N;
in vec4 C;
out vec4 o;
uniform float ripple, shadowScale;
uniform sampler2D mir;
uniform vec2 res;
uniform vec4 wk[2], wk2[2];
${COMMON}
float wave(vec2 p){
  return vnoise(p + time*vec2(.55, .35))*.5 + vnoise(p*2.3 - time*vec2(.5, .75))*.3 + vnoise(p*5.1 + time*vec2(.9, -.6))*.2;
}
void main(){
  float dist = length(P - eye), e = .35, foam = 0.;
  vec2 g = P.xy*.62;
  float w0 = wave(g);
  vec2 gr = vec2(wave(g + vec2(e, 0.)) - w0, wave(g + vec2(0., e)) - w0)/e;
  for(int i = 0; i < 2; i++){
    if(wk2[i].y < .05) continue;
    vec2 r = P.xy - wk[i].xy;
    float l = r.x, L = wk[i].w, wid = wk2[i].x, V = wk2[i].y, b = -r.y*wk[i].z + L*.5;
    if(b > 0.){
      // 斜めに広がる波
      float a = abs(abs(l) - wid*.45 - b*.30);
      float cr = exp(-a*a/(1.2 + b*.05))*exp(-b/(L*1.4 + 30.))*smoothstep(0., 6., b);
      gr += vec2(sign(l), wk[i].z)*cr*sin(b*.9 - time*3.)*1.1*V*.2;
      foam += cr*.55*smoothstep(.35, .9, .5*vnoise(P.xy*2.3 + time*.7) + .5*vnoise(P.xy*5.7 - time*.9));
      // 船尾の泡
      if(b > L*.96){
        float t = exp(-l*l/(wid*wid*.20 + (b - L)*.10))*exp(-max(b - L, 0.)/(26. + V*9.));
        foam += t*.8*smoothstep(.28, .85, .45*vnoise(P.xy*vec2(2.6, 1.3) + vec2(0., time*1.4*wk[i].z)) + .55*vnoise(P.xy*vec2(6.1, 3.7) - vec2(time*.5, 0.)));
      }
      foam += exp(-pow((abs(l) - wid*.5)/.5, 2.))*step(b, L)*.35*vnoise(P.xy*3. + time);
    }
  }
  float far = 1./(1. + dist*.012), s = lit(P, vec3(0., 0., 1.));
  vec3 n = normalize(vec3(-gr*ripple*(.35 + .65*far), 1.)), v = normalize(eye - P);
  float fr = min(.03 + .97*pow(1. - max(dot(n, v), 0.), 5.), .92);
  vec2 uv = gl_FragCoord.xy/res + n.xy*vec2(.07, .11)*(.25 + far);
  vec3 rf = pow(texture(mir, clamp(uv, .002, .998)).rgb, vec3(2.2))*.95;
  vec3 body = waterC*(amb + sunC*(.25 + .30*s))*(.85 + .35*w0);
  float sp = pow(max(dot(n, normalize(sunDir + v)), 0.), 260.)*s;
  float a = mix(.62, .97, 1. - exp(-dist*.012));
  a = mix(a*clamp(.45 + clearW*1.6, 0., 1.), 1., fr);
  foam = clamp(foam, 0., .9);
  vec3 c = mix(mix(body, rf, fr) + sunC*sp*1.6, (amb + sunC*(.3 + .6*s))*.8, foam);
  a = max(a, foam);
  vec3 q = tone(fog(c, P));
  if(W > 0.){
    vec3 w = vec3(.80, .855, .895)*paper*(.93 + .07*s) + (w0 - .5)*.022 + foam*.10;
    w = mix(w, whiteSky(0.), smoothstep(fogA*.55, fogB*.7, dist));
    q = mix(q, w, W);
    a = mix(a, 1., W);
  }
  o = vec4(q, a);
}`;

/** 太さのある線。1 本を 4 つの頂点で描き、両端を太さの半分だけ延ばす */
export const LVS = `#version 300 es
layout(location=0) in vec3 a;
layout(location=1) in vec3 b;
layout(location=2) in float u0;
uniform mat4 vp, m;
uniform vec2 res;
uniform float wid;
out float u, z;
void main(){
  vec4 A = vp*(m*vec4(a, 1.)), B = vp*(m*vec4(b, 1.));
  float e = .3, t0 = 0., t1 = 1.;
  if(A.w < e && B.w < e){ gl_Position = vec4(2., 2., 2., 1.); return; }
  // カメラの後ろへ抜ける所を切る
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
  z = mix((m*vec4(a, 1.)).z, (m*vec4(b, 1.)).z, mix(t0, t1, t));
}`;
export const LFS = `#version 300 es
precision highp float;
in float u, z;
out vec4 o;
uniform vec3 col, dash;
uniform float al, sea;
void main(){
  float k = 1.;
  if(dash.x > 0.) k = fract((u - dash.z)/dash.x) < dash.y ? 1. : .30;
  if(z < 0.) k *= 1. - sea;
  o = vec4(col, al*k);
}`;

/** 「しくみ」の駆動部の面 */
export const TFS = `#version 300 es
precision highp float;
in vec3 P, N;
in vec4 C;
out vec4 o;
uniform vec3 col;
uniform float al;
void main(){
  vec3 n = normalize(N);
  o = vec4(col*(.78 + .22*abs(n.z*.7 + n.x*.5)), al);
}`;
