/** 3D モデルを描くシェーダ。光り方の番号（g）は shape.ts の Glow */

/** 影の絵の一辺 [px] */
export const SHADOW = 2048;

export const BODY_VERT = `#version 300 es
layout(location=0) in vec3 p;layout(location=1) in vec3 n;layout(location=2) in vec3 c;layout(location=3) in float g;
uniform mat4 vp,md,sm;
out vec3 P,N,C;out vec4 S;flat out int G;
void main(){
  vec4 w=md*vec4(p,1.);
  P=w.xyz;N=mat3(md)*n;C=c;S=sm*w;G=int(g+.5);
  gl_Position=vp*w;
}`;

/* glow: x は家の灯りの明るさ、y は電線の熱さ。hot は熱い電線の色。lamp は灯りの位置と強さ */
export const BODY_FRAG = `#version 300 es
precision highp float;precision highp sampler2DShadow;
in vec3 P,N,C;in vec4 S;flat in int G;
uniform vec3 eye,sun,hot;uniform vec2 glow;
uniform vec4 lamp[3];uniform vec3 lampC[3];
uniform sampler2DShadow sh;
out vec4 o;
void main(){
  vec3 n=normalize(N),v=normalize(eye-P),q=S.xyz/S.w*.5+.5;
  float s=0.;
  for(int i=0;i<4;i++){vec2 d=vec2(i&1,i>>1)*1.4-.7;s+=texture(sh,vec3(q.xy+d/${SHADOW}.,q.z-.0016));}
  s*=.25;
  vec3 e=C*(mix(vec3(.085,.10,.15),vec3(.17,.22,.37),n.y*.5+.5)+vec3(.86,.62,.46)*max(0.,dot(n,sun))*s);
  e+=pow(max(0.,dot(n,normalize(sun+v))),40.)*s*.14;
  for(int i=0;i<3;i++){
    vec3 d=lamp[i].xyz-P;
    float r=dot(d,d);
    e+=C*lampC[i]*lamp[i].w*(.25+max(0.,dot(n,normalize(d))))/(1.+r*.32);
  }
  if(G==1)e=C*(.10+1.75*glow.x);
  if(G==2)e=mix(e,hot*(.75+.75*glow.y),smoothstep(0.,.28,glow.y));
  if(G==3)e=C*1.5;
  e=e/(1.+max(0.,max(e.r,max(e.g,e.b))-.75)*.55);
  o=vec4(pow(e,vec3(1./2.2)),1.);
}`;

export const SHADOW_VERT = `#version 300 es
layout(location=0) in vec3 p;
uniform mat4 vp,md;
void main(){gl_Position=vp*md*vec4(p,1.);}`;
export const SHADOW_FRAG = `#version 300 es
precision mediump float;
void main(){}`;

/* 光る点。a は位置と大きさ、c は色と濃さ。画面へ向けた四角に広げる。濃さが負なら、縁のはっきりした点にする */
export const DOT_VERT = `#version 300 es
layout(location=0) in vec2 q;layout(location=1) in vec4 a;layout(location=2) in vec4 c;
uniform mat4 vp;uniform vec3 rx,uy;
out vec2 Q;out vec4 K;
void main(){Q=q;K=c;gl_Position=vp*vec4(a.xyz+(rx*q.x+uy*q.y)*a.w,1.);}`;
export const DOT_FRAG = `#version 300 es
precision highp float;
in vec2 Q;in vec4 K;
out vec4 o;
void main(){
  float r=dot(Q,Q);
  if(r>1.)discard;
  float a=K.a<0.?smoothstep(1.,.72,r):(1.-r)*(1.-r);
  o=vec4(K.rgb*a*abs(K.a),0.);
}`;
