/** 立体の図のシェーダ */

/** 影の絵の 1 辺の画素の数 */
export const SHADOW = 2048;

const ROOM = `
vec3 enc(vec3 c){c=max(c,0.);c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
/* 撮影スタジオの明かり。上の大きな面光源と、横の細長い 2 つの面光源 */
float area(vec3 d,vec3 n,vec3 u,vec2 s,float e){
  float k=dot(d,n);if(k<=0.)return 0.;
  vec3 p=d/k,w=cross(n,u);vec2 q=abs(vec2(dot(p,w),dot(p,u)))-s;
  return smoothstep(e,-e,max(q.x,q.y));
}
/* 向き d に見える明かり。r は面の粗さ */
vec3 env(vec3 d,float r){
  float e=.06+r*.9,k=1.+r*2.;
  vec3 c=mix(vec3(.012,.014,.018),vec3(.05,.058,.07),d.y*.5+.5);
  c+=vec3(1.,.97,.92)*2.4*area(d,normalize(vec3(.1,1.,.25)),vec3(1,0,0),vec2(.35,.9),e)/k;
  c+=vec3(.75,.88,1.)*1.7*area(d,normalize(vec3(-.35,.25,1.)),vec3(0,1,0),vec2(.16,.8),e)/k;
  c+=vec3(.7,.85,1.)*.9*area(d,normalize(vec3(1.,.35,-.3)),vec3(0,1,0),vec2(.12,.7),e)/k;
  return c;
}`;

/* ---------- 不透明な物 ---------- */
export const SOLID_V = `#version 300 es
layout(location=0)in vec3 p;layout(location=1)in vec3 n;layout(location=2)in vec3 c;layout(location=3)in vec2 m;
uniform mat4 vp,sm,mm;out vec3 P,N,C;out vec2 M;out vec4 S;
void main(){vec4 q=mm*vec4(p,1.);P=q.xyz;N=mat3(mm)*n;C=c;M=m;S=sm*q;gl_Position=vp*q;}`;
export const SOLID_F = `#version 300 es
precision highp float;precision highp sampler2DShadow;
in vec3 P,N,C;in vec2 M;in vec4 S;out vec4 o;
uniform vec3 eye,sun;uniform vec4 lamp;uniform sampler2DShadow sh;${ROOM}
void main(){
  vec3 n=normalize(N),v=normalize(eye-P);if(dot(n,v)<0.)n=-n;
  if(M.y>1.5&&M.y<2.5){o=vec4(enc(C),1.);return;}
  vec3 c=C;float me=M.x,r=M.y;bool table=M.y>2.5;
  if(table){
    /* ねじ穴の並んだ台 */
    me=.35;r=.42;vec2 q=(fract(P.xz/.5)-.5)*.5;float d=length(q),w=fwidth(P.x)+fwidth(P.z)+.001,far=smoothstep(.12,.03,w);
    float h=smoothstep(.062+w,.062-w,d)*far;c=mix(c,vec3(.002),h)+smoothstep(.02+w,0.,abs(d-.072))*far*.02;me*=1.-h;
  }
  vec3 s=S.xyz/S.w*.5+.5;float k=0.;
  for(int i=0;i<9;i++)k+=texture(sh,vec3(s.xy+(vec2(i%3,i/3)-1.)*1.6/${SHADOW}.,s.z-.0012));
  k/=9.;if(any(greaterThan(abs(s.xy-.5),vec2(.5))))k=1.;
  float nl=max(dot(n,sun),0.),f=pow(1.-max(dot(n,v),0.),5.);
  vec3 f0=mix(vec3(.04),c,me),F=f0+(max(vec3(1.-r),f0)-f0)*f,H=normalize(sun+v);
  float a=r*r+.002,nh=max(dot(n,H),0.),dd=nh*nh*(a*a-1.)+1.,sp=a*a/(3.14*dd*dd)*.25;
  vec3 amb=mix(vec3(.14,.155,.18),vec3(.46,.48,.53),n.y*.5+.5);
  vec3 L=lamp.xyz-P;vec3 near=vec3(1.,.93,.78)*lamp.w*max(dot(n,normalize(L)),0.)/(dot(L,L)+.4)*.8;
  vec3 col=c*(1.-me)*(amb+nl*k*1.35+near)+F*(env(reflect(-v,n),r)*mix(.45,1.,k)+sp*nl*k*2.);
  if(table)col=mix(col,vec3(.010,.013,.017),smoothstep(7.,15.,length(P.xz)));
  o=vec4(enc(col),1.);
}`;
export const DEPTH_V = `#version 300 es
layout(location=0)in vec3 p;uniform mat4 sm;void main(){gl_Position=sm*vec4(p,1.);}`;
export const DEPTH_F = `#version 300 es
precision mediump float;out vec4 o;void main(){o=vec4(1.);}`;

/* ---------- 透明な板 ---------- */
export const PLATE_V = `#version 300 es
layout(location=0)in vec2 q;uniform mat4 vp;uniform vec3 o0,ex,ey;out vec2 Q;out vec3 P;
void main(){Q=q;P=o0+ex*q.x+ey*q.y;gl_Position=vp*vec4(P,1.);}`;
/** uK は gl.ts の KIND */
export const PLATE_F = `#version 300 es
precision highp float;precision highp int;
in vec2 Q;in vec3 P;out vec4 o;
uniform vec3 eye,ex,ey,tint,uI;uniform int uK;uniform float uA,uR;uniform vec2 uS;${ROOM}
void main(){
  vec3 n=normalize(cross(ex,ey)),v=normalize(eye-P);if(dot(n,v)<0.)n=-n;
  float r=length(Q),w=fwidth(r)+1e-4,inside=uR>.5?smoothstep(1.,1.-w,r):1.;if(inside<=0.)discard;
  float f=.04+.96*pow(1.-max(dot(n,v),0.),5.);vec3 rf=env(reflect(-v,n),.05)*f;
  if(uK==0){
    /* 透過軸の向きの細い線を引いた偏光板 */
    float g=(-Q.x*sin(uA)+Q.y*cos(uA))*26.,fw=fwidth(g);
    float ln=smoothstep(.5+fw,.5-fw,abs(fract(g)-.5)*2.+.42)*smoothstep(.9,.3,fw);
    vec3 col=tint*.10+vec3(.10,.30,.36)*ln*.5+rf;o=vec4(enc(col)*inside,(.50+.16*ln)*inside);return;
  }
  if(uK==2){
    float d=length(Q*uS),g=exp(-d*d*2.6)+.18*exp(-d*.9);
    o=vec4(enc(vec3(.13,.14,.15)+uI*g*1.5+rf*.5),.97);return;
  }
  bool water=uK==4;float a=water?.42:.13;vec3 col=tint*(water?.35:.5)+rf*1.3;
  float e=uR>.5?smoothstep(.9,1.,r):smoothstep(.97,1.,max(abs(Q.x),abs(Q.y)));
  col+=e*.25*(water?.3:1.);a+=e*.3;
  o=vec4(enc(col)*a,a);o.rgb+=enc(rf)*.35;
}`;

/* ---------- 波の線と面 ---------- */
/** 横の向き s が 0 の頂点は面で、太さを付けない */
export const LINE_V = `#version 300 es
layout(location=0)in vec3 p;layout(location=1)in vec3 q;layout(location=2)in float s;layout(location=3)in vec4 c;
uniform mat4 vp;uniform vec2 res;uniform float w;out vec4 C;out float X;
void main(){
  vec4 a=vp*vec4(p,1.);C=c;X=s;gl_Position=a;if(s==0.)return;
  vec4 b=vp*vec4(q,1.);vec2 d=b.xy/b.w*res-a.xy/a.w*res;float l=length(d);d=l<1e-3?vec2(1,0):d/l;
  gl_Position.xy+=vec2(-d.y,d.x)*s*(w*(.55+4.5/a.w))/res*a.w;
}`;
export const LINE_F = `#version 300 es
precision highp float;in vec4 C;in float X;out vec4 o;
void main(){float a=C.a*(X==0.?1.:smoothstep(1.,.55,abs(X)));o=vec4(C.rgb*a,a);}`;
