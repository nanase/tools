/**
 * 電球を描くシェーダ。光るフィラメントは明るさをそのまま持つ画像（RGBA16F）に描き、にじみを足してから画面の色にする。
 * 長さは全長 S で割って使うので、2 つの電球で同じ係数が使える
 */

/** 部品の頂点。w = 位置、N = 法線、E = 線に沿った位置と、コイルの内側を向く度合い */
export const PART = `#version 300 es
layout(location=0) in vec3 p;layout(location=1) in vec3 n;layout(location=2) in vec2 e;
uniform mat4 M;out vec3 w;out vec3 N;out vec2 E;
void main(){w=p;N=n;E=e;gl_Position=M*vec4(p,1.);}`;
/** 図全体の三角形 */
export const FULL = `#version 300 es
layout(location=0) in vec2 p;out vec2 u;
void main(){u=p*.5+.5;gl_Position=vec4(p,0.,1.);}`;

/** 部品に共通の部分。Lp と Lc はフィラメントの 3 点の位置と光の色、env は部屋の明かりの映り込み */
const HEAD = `#version 300 es
precision highp float;out vec4 o;in vec3 w;in vec3 N;in vec2 E;
uniform vec3 eye;uniform vec3 Lp[3];uniform vec3 Lc;uniform float amb;uniform float S;
const vec3 KEY=normalize(vec3(-.5,.7,.6));
vec3 env(vec3 r){
  float a=smoothstep(.2,.95,r.y);
  float b=smoothstep(.93,.985,dot(r,normalize(vec3(-.75,.42,.62))))*1.6+smoothstep(.955,.99,dot(r,normalize(vec3(.92,.2,.3))))*.8;
  return (vec3(.05,.06,.075)+a*vec3(.1,.12,.15)+b*vec3(.8,.9,1.))*amb;
}`;
export const SOLID = `${HEAD}
uniform vec3 base;uniform float metal;uniform float rough;
void main(){
  vec3 v=normalize(eye-w),n=normalize(N);if(dot(n,v)<0.)n=-n;
  vec3 c=base*(max(dot(n,KEY),0.)*.55+.16)*amb*(1.-metal*.6);
  for(int i=0;i<3;i++){
    vec3 l=(Lp[i]-w)/S;float d2=dot(l,l)+.03;l=normalize(l);
    float q=max(dot(n,l),0.);vec3 h=normalize(l+v);float s=pow(max(dot(n,h),0.),mix(120.,14.,rough));
    c+=Lc*(base*q*(1.-metal*.5)+base*s*metal*2.5+vec3(s*.12*(1.-metal)))/d2;
  }
  float f=pow(1.-max(dot(n,v),0.),4.);
  c+=env(reflect(-v,n))*mix(vec3(.05+f*.5),base*(1.+f),metal)*1.5;
  o=vec4(c,1.);
}`;
/** ガラス。back は奥の面か、gv は濃さ */
export const GLASS = `${HEAD}
uniform float back,gv;
void main(){
  vec3 v=normalize(eye-w),n=normalize(N);if(dot(n,v)<0.)n=-n;
  float c=max(dot(n,v),0.),f=.04+.96*pow(1.-c,5.),rim=pow(1.-c,3.);
  vec3 r=env(reflect(-v,n))*f*(back>.5?.8:2.3),g=vec3(0.);
  for(int i=0;i<3;i++){vec3 l=(Lp[i]-w)/S;g+=Lc*(rim*.05)/(dot(l,l)+.01);}
  o=vec4(r+rim*vec3(.10,.125,.14)*amb*.55+g,.03+rim*.26)*gv;
}`;
/** 線。T は線に沿った光の色、cav はコイルの内側を明るくする強さ */
export const WIRE = `${HEAD}
uniform sampler2D T;uniform float cav;
const vec3 COLD=vec3(.34,.35,.37);
void main(){
  vec4 t=texture(T,vec2(E.x,.5));
  vec3 v=normalize(eye-w),n=normalize(N);if(dot(n,v)<0.)n=-n;
  float c=max(dot(n,v),0.),inside=smoothstep(-.4,1.,E.y);
  vec3 g=t.rgb*mix(1.,1.7,inside*cav)*mix(1.,.55+.45*c,cav);
  vec3 b=COLD*((max(dot(n,KEY),0.)*.8+.12)*amb+pow(max(dot(n,normalize(KEY+v)),0.),24.)*amb*1.3)+env(reflect(-v,n))*.5*COLD;
  b/=1.+12.*max(g.r,0.);
  o=vec4(g+b,1.);
}`;
/** 奥の壁 */
export const WALL = `#version 300 es
precision highp float;in vec2 u;out vec4 o;
uniform vec3 eye;uniform mat3 R;uniform vec2 fov;uniform vec3 Lp[3];uniform vec3 Lc;uniform float amb;uniform float S;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float ns(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);
}
void main(){
  vec3 d=R*vec3((u*2.-1.)*fov,-1.);float t=(-1.15*S-eye.z)/min(d.z,-.05);
  vec3 q=eye+d*t;vec2 m=q.xy/S;
  float n=ns(m*7.)*.5+ns(m*19.)*.3+ns(m*61.)*.2;
  vec3 a=mix(vec3(.20,.21,.225),vec3(.27,.275,.285),n);
  vec3 c=a*amb*(.085+.085*smoothstep(1.6,-.4,length(m-vec2(0.,.55))));
  for(int i=0;i<3;i++){vec3 l=(Lp[i]-q)/S;c+=Lc*a*max(l.z,0.)/pow(dot(l,l),1.5)*.75;}
  o=vec4(c,1.);
}`;
/** にじみ。半分の大きさへ縮めるときは 4 点、広げて戻すとき（up）は 9 点の平均 */
export const BLUR = `#version 300 es
precision highp float;in vec2 u;out vec4 o;uniform sampler2D t;uniform vec2 px;uniform float up;
void main(){
  vec3 c=vec3(0.);
  if(up>.5){for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)c+=texture(t,u+vec2(i,j)*px).rgb*float((2-abs(i))*(2-abs(j)))/16.;}
  else{for(int i=0;i<4;i++)c+=min(texture(t,u+(vec2(i&1,i>>1)*2.-1.)*px).rgb,vec3(400.))*.25;}
  o=vec4(c,1.);
}`;
/** 仕上げ。にじみを足し、明るい部分を白に近づけて sRGB にする。終わりの乱数は、暗い部分の縞を防ぐ */
export const POST = `#version 300 es
precision highp float;in vec2 u;out vec4 o;uniform sampler2D t;uniform sampler2D b;uniform float bl;uniform vec2 sz;
vec3 tone(vec3 x){
  x*=.9;float m=max(x.r,max(x.g,x.b));x=mix(x,vec3(m),smoothstep(1.2,14.,m)*.6);
  return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);
}
void main(){
  vec3 c=texture(t,u).rgb+texture(b,u).rgb*bl;
  vec2 q=(u-.5)*vec2(1.,.9);c*=1.-dot(q,q)*.55;
  c=tone(c);c=mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));
  float n=fract(sin(dot(u*sz,vec2(12.9898,78.233)))*43758.5453);
  o=vec4(c+(n-.5)/255.,1.);
}`;
