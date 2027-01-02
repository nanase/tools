/**
 * 立体の図のシェーダ。頂点の並びは shape.ts の STRIDE、置き方は scene.ts の Inst。
 * 目立たせる部品は、部品の番号の集まり（keep、128 ビット）と鍵の番号で画素ごとに決める
 */

/** 部品の番号と鍵の番号を 1 つの数にまとめるときの、鍵の番号の重み（部品は 128 種類まで） */
export const PACK = 128;
/** 影の地図の大きさ [px] */
export const SHADOW = 4096;
/** 材質の数（材質の表は scene.ts） */
export const MAT_N = 21;

/* ---------- 頂点 ---------- */
/* ip は位置と角度と z、iz は「奥へ曲がる量・鍵の番号」。鍵だけは、弦の並びに合わせて後ろの端を横へ曲げる */
const PLACE = `layout(location=0) in vec3 p;
layout(location=1) in vec3 n;
layout(location=2) in vec2 id;
layout(location=3) in vec3 ex;
layout(location=4) in vec4 ip;
layout(location=5) in vec2 iz;
uniform mat4 vp;
uniform float boom,key;
vec3 wp(){
  float c=cos(ip.z),s=sin(ip.z);
  vec3 q=vec3(ip.x+c*p.x-s*p.y,ip.y+s*p.x+c*p.y,p.z+ip.w);
  q.z+=iz.x*(key>.5?clamp((88.-p.x)/200.,0.,1.):1.);
  return q+ex*boom;
}
vec3 wn(){
  float c=cos(ip.z),s=sin(ip.z);
  return vec3(c*n.x-s*n.y,s*n.x+c*n.y,n.z);
}`;
const MAIN_V = `#version 300 es
${PLACE}
uniform mat4 lm;
out vec3 P,N,Q;
out vec4 S;
flat out vec4 I;
void main(){
  P=wp();
  N=wn();
  Q=p;
  S=lm*vec4(P+N*.25,1.);
  I=vec4(id,iz.y,ip.w+iz.x);
  gl_Position=vp*vec4(P,1.);
}`;
const GEO_V = `#version 300 es
${PLACE}
uniform mat4 vw;
out vec3 N;
out float D;
flat out float I;
void main(){
  vec3 w=wp();
  N=mat3(vw)*wn();
  D=-(vw*vec4(w,1.)).z;
  I=id.x+(iz.y+1.)*${PACK}.;
  gl_Position=vp*vec4(w,1.);
}`;
const SHADOW_V = `#version 300 es
${PLACE}
void main(){gl_Position=vp*vec4(wp(),1.);}`;
const FULL_V = `#version 300 es
layout(location=0) in vec2 p;
void main(){gl_Position=vec4(p,0.,1.);}`;

/* ---------- 画素 ---------- */
const SHADOW_F = `#version 300 es
precision mediump float;
void main(){}`;
/** 法線の x と y・奥行き・番号 */
const GEO_F = `#version 300 es
precision highp float;
in vec3 N;
in float D;
flat in float I;
layout(location=0) out vec4 o;
void main(){
  vec3 n=normalize(N);
  if(!gl_FrontFacing)n=-n;
  o=vec4(n.xy,D,I);
}`;
/** 選んだ部品だけを塗る（縁取りの元） */
const PICK_F = `#version 300 es
precision highp float;
in vec3 N;
in float D;
flat in float I;
uniform vec2 sel;
layout(location=0) out vec4 o;
void main(){
  float p=mod(I+.5,${PACK}.)-.5,n=floor((I+.5)/${PACK}.)-1.;
  if(abs(p-sel.x)>.4||(n>=0.&&abs(n-sel.y)>.4))discard;
  o=vec4(1);
}`;
/** 選んだ部品の縁取り。ほかの部品に隠れた所は斜線で塗る */
const EDGE_F = `#version 300 es
precision highp float;
uniform sampler2D s,g;
uniform vec3 ink;
uniform float w,a;
uniform vec2 sel;
out vec4 o;
void main(){
  ivec2 i=ivec2(gl_FragCoord.xy),z=textureSize(s,0)-1;
  float m=texelFetch(s,i,0).r,e=0.;
  for(int k=0;k<16;k++){
    float t=float(k)*.3927;
    for(int q=1;q<=2;q++){
      ivec2 j=clamp(i+ivec2(round(vec2(cos(t),sin(t))*w*float(q)*.5)),ivec2(0),z);
      e=max(e,texelFetch(s,j,0).r);
    }
  }
  float I=texelFetch(g,i,0).w;
  bool hid=abs(mod(I+.5,${PACK}.)-.5-sel.x)>.4;
  float hat=step(.5,fract((gl_FragCoord.x+gl_FragCoord.y)/(w*3.6)));
  float v=m>.5?(hid?.2+.3*hat:.10):e;
  o=vec4(ink,v*a);
}`;
/** すき間の暗さ */
const AO_F = `#version 300 es
precision highp float;
uniform sampler2D g;
uniform vec2 res,pr,sh;
uniform float rad;
out vec4 o;
float h(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
vec3 pos(vec2 uv,float d){return vec3((uv*2.-1.-sh)*pr*d,-d);}
void main(){
  vec2 uv=gl_FragCoord.xy/res;
  vec4 c=texture(g,uv);
  if(c.z<=0.){o=vec4(1.);return;}
  vec3 n=vec3(c.xy,sqrt(max(0.,1.-dot(c.xy,c.xy)))),P=pos(uv,c.z);
  float a0=h(gl_FragCoord.xy)*6.2832,occ=0.;
  for(int i=0;i<20;i++){
    float k=(float(i)+.5)/20.,a=a0+float(i)*2.39996;
    vec2 q=uv+vec2(cos(a),sin(a))*sqrt(k)*rad/c.z/pr*.5;
    float d=texture(g,q).z;
    if(d<=0.)continue;
    vec3 v=pos(q,d)-P;
    float l=length(v);
    occ+=max(0.,dot(n,v/max(l,1e-3))-.06)*smoothstep(rad*1.6,rad*.2,l);
  }
  o=vec4(vec3(pow(clamp(1.-occ/20.*2.3,0.,1.),1.15)),1.);
}`;
/** すき間の暗さを、奥行きの近い画素だけでならす */
const BLUR_F = `#version 300 es
precision highp float;
uniform sampler2D a,g;
out vec4 o;
void main(){
  ivec2 i=ivec2(gl_FragCoord.xy);
  float d=texelFetch(g,i,0).z,s=0.,w=0.;
  for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){
    ivec2 j=i+ivec2(x,y);
    float e=texelFetch(g,j,0).z,k=exp(-abs(e-d)*.6);
    s+=texelFetch(a,j,0).r*k;
    w+=k;
  }
  o=vec4(vec3(s/max(w,1e-3)),1.);
}`;
const BACK_F = `#version 300 es
precision highp float;
uniform vec3 c;
uniform vec2 res;
out vec4 o;
void main(){
  vec2 q=gl_FragCoord.xy/res-vec2(.5,.52);
  float d=length(q*vec2(1.1,1.25));
  float n=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))/255.;
  o=vec4(c*mix(1.62,.75,smoothstep(0.,.75,d))+n,1.);
}`;
/* 材質の番号は build.ts の M */
const MAIN_F = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 P,N,Q;
in vec4 S;
/* 部品の番号・材質の番号・鍵の番号（全体に通る部品は -1）・置いた z */
flat in vec4 I;
out vec4 o;
uniform vec3 eye,light;
uniform sampler2DShadow sm;
uniform sampler2D ao;
/* 材質の色と、金属・粗さ */
uniform vec3 mc[${MAT_N}];
uniform vec2 mp[${MAT_N}];
/* 色分け: する（1）・色・種類 */
uniform float tint,grp;
uniform vec3 gc,bg;
/* 目立たせる部品の集まりと鍵、ほかの部品を薄くする濃さ */
uniform uvec4 keep;
uniform float kn,fade;
float h1(vec3 p){
  p=fract(p*.3183099+.1);
  p*=17.;
  return fract(p.x*p.y*p.z*(p.x+p.y+p.z));
}
float ns(vec3 x){
  vec3 i=floor(x),f=fract(x);
  f=f*f*(3.-2.*f);
  return mix(
    mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),
    mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float box(vec2 q,vec2 c,vec2 s,float w){
  vec2 d=abs(q-c)-s;
  return smoothstep(w,-w,max(d.x,d.y));
}
/* 映り込む部屋。窓 2 つと、手前の明るい線 */
vec3 env(vec3 r,float a){
  float w=.06+a*.9;
  vec3 e=mix(vec3(.10,.09,.085),vec3(.62,.64,.69),smoothstep(-.6-a,.8+a,r.y));
  vec2 q=r.xz/max(.15,r.y+.4);
  float up=smoothstep(-.15-a*.5,.3+a*.3,r.y);
  e+=vec3(2.1,1.95,1.75)*box(q,vec2(.3,.5),vec2(.7,.5),w)*up;
  e+=vec3(.7,.85,1.1)*box(q,vec2(-1.3,-.2),vec2(.3,1.1),w)*up;
  e+=vec3(.5,.42,.34)*box(vec2(r.x,r.y),vec2(.1,.05),vec2(.9,.06),.05+a*.5)*smoothstep(0.,.6,r.z);
  return e;
}
float shadow(vec3 n){
  vec3 s=S.xyz*.5+.5;
  if(any(lessThan(s,vec3(0)))||any(greaterThan(s,vec3(1))))return 1.;
  float b=.00045+.0012*(1.-max(dot(n,light),0.)),v=0.;
  float a=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))*6.28;
  mat2 R=mat2(cos(a),sin(a),-sin(a),cos(a));
  for(int i=0;i<12;i++){
    float k=sqrt((float(i)+.5)/12.),t=float(i)*2.4;
    v+=texture(sm,vec3(s.xy+R*vec2(cos(t),sin(t))*k*2.6/${SHADOW}.,s.z-b));
  }
  return v/12.;
}
/* 薄くする濃さ。0 なら元のまま */
float faded(){
  if(fade<=0.)return 0.;
  int p=int(I.x+.5);
  bool on=((keep[p>>5]>>uint(p&31))&1u)==1u&&(I.z<-.5||abs(I.z-kn)<.4);
  return on?0.:fade;
}
void main(){
  int m=int(I.y+.5);
  vec3 n=normalize(N),v=normalize(eye-P);
  if(!gl_FrontFacing)n=-n;
  vec3 c=mc[m];
  float metal=mp[m].x,r=mp[m].y,fuzz=0.;
  float A=texelFetch(ao,ivec2(gl_FragCoord.xy),0).r,sh=shadow(n),nl=max(dot(n,light),0.),nv=max(dot(n,v),0.);
  bool wood=m==0||m==1||m==2||m==17,felt=m==5||m==6||m==7||m==8||m==14||m==19;
  if(wood){
    /* 木目。鍵と部品ごとに、模様と明るさをずらす */
    vec3 q=m==2?Q.yxz:Q;
    q.z+=I.x*3.7+I.w*1.9;
    q.y+=I.x*9.1+I.w*.83;
    c*=.93+.14*fract(sin(I.w*12.9+I.x*4.1)*437.5);
    float d=length(q.yz*vec2(1.,.8)+vec2(ns(vec3(q.x*.012,q.yz*.12))*5.,0.));
    float ring=.5+.5*sin(d*(m==0?2.6:1.35)+ns(vec3(q.x*.02,q.yz*.3))*4.);
    float f=ns(vec3(q.x*.16,q.yz*5.));
    c*=mix(1.,mix(.80,1.09,ring),m==0?.8:.55);
    c*=.86+.22*f;
    r+=.1*f;
  }
  if(felt){
    float f=ns(Q*3.1)*.5+ns(Q*7.3)*.5;
    c*=.83+.3*f;
    n=normalize(n+(vec3(ns(Q*4.),ns(Q*4.+9.),ns(Q*4.+19.))-.5)*.34);
    fuzz=pow(1.-nv,2.5)*.5;
  }
  if(m==9)c*=.86+.24*ns(Q*5.);
  if(m==16){
    /* 巻線 */
    float t=fract(Q.x*.9+atan(N.y,N.z)/6.2832);
    n=normalize(n+vec3((t-.5)*.9,0,0));
    c*=.7+.5*smoothstep(0.,.3,t)*smoothstep(1.,.7,t);
  }
  if(tint>.5){
    float lum=m==4||m==15?.16:m==3||m==5||m==14||m==19?1.25:metal>.5?.9:1.;
    c=grp<.5||grp>6.5?gc*.62:mix(gc,gc*lum,.75);
    if(grp>.5&&grp<6.5&&(m==5||m==14||m==3))c=mix(c,vec3(.85),.62);
    if(grp>.5&&(m==7||m==8||m==9||m==6))c=gc*.5;
    if(metal>.5)c=mix(gc,vec3(.62),.55);
    metal*=.35;
    r=max(r,.5);
    if(m==4)c=vec3(.03,.027,.025);
  }
  vec3 h=normalize(light+v);
  float a=r*r+.003,d=max(dot(n,h),0.),D=a*a/(3.1416*pow(d*d*(a*a-1.)+1.,2.));
  vec3 f0=mix(vec3(.04),c,metal),fr=f0+(1.-f0)*pow(1.-nv,5.)*(1.-r*.85);
  if(metal>.5)c=mix(c,c*1.12+.02,.5);
  vec3 amb=mix(vec3(.26,.23,.205),vec3(.62,.64,.69),.5+.5*n.y)*A*A;
  sh*=mix(.45,1.,smoothstep(.15,.75,A));
  vec3 side=.34*vec3(.55,.68,1.)*max(dot(n,normalize(vec3(-.7,.25,.6))),0.)*A;
  vec3 x=c*(1.-metal)*(vec3(1.,.95,.87)*nl*sh*1.55+amb+side)+c*fuzz*A*(.35+.5*sh);
  x+=fr*(env(reflect(-v,n),r)*mix(.25,1.,A)*mix(.6,1.,sh)*(metal>.5?1.5:1.-r*.55)+min(D,12.)*nl*sh*.5);
  if(metal>.5)x+=c*(amb*.42+vec3(.35)*nl*sh);
  x=mix(x,bg*1.15,faded()*.78);
  x=x*(1.+x*.03)/(1.+.34*x);
  o=vec4(pow(x,vec3(1./2.2)),1.);
}`;

/** プログラムごとの頂点と画素のシェーダ */
export const SHADERS = {
  main: [MAIN_V, MAIN_F],
  geo: [GEO_V, GEO_F],
  shadow: [SHADOW_V, SHADOW_F],
  ao: [FULL_V, AO_F],
  blur: [FULL_V, BLUR_F],
  back: [FULL_V, BACK_F],
  pick: [GEO_V, PICK_F],
  edge: [FULL_V, EDGE_F],
} as const;
