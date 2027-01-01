import { BMS, BMX, BO, BR, HM, HR, MH, MW, PHASE_G, RE, TH, TOP, TW } from './air';

/** 映像のシェーダに共通の部分: 乱数・大気・明るさの圧縮・雲の量 */
const v3 = (a: readonly number[]) => `vec3(${a.map((x) => x.toExponential(6)).join()})`;
export const HEAD = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;precision highp sampler2DArray;
const float PI=3.14159265;
`;
/** 全画面の三角形 */
export const VS_QUAD = `${HEAD}
layout(location=0) in vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;
export const NOISE = `
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 hash2(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p,int n){float s=0.,a=.5;for(int i=0;i<n;i++){s+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return s;}
`;
/** 大気。長さは m */
export const AIR = `
const float RE=${RE.toFixed(1)},RT=${(RE + TOP).toFixed(1)},ATOP=${TOP.toFixed(1)};
const vec3 BR=${v3(BR)},BO=${v3(BO)};const float BMS=${BMS.toExponential(4)},BMX=${BMX.toExponential(4)};
uniform sampler2D tTr,tMs;uniform vec3 uSun;
vec3 sunT(float r,float mu){
  float H=sqrt(RT*RT-RE*RE),rho=sqrt(max(0.,(r-RE)*(r+RE))),lim=-rho/r;
  float d=max(0.,-r*mu+sqrt(max(0.,r*r*(mu*mu-1.)+RT*RT))),a=RT-r;
  vec2 u=vec2(clamp((d-a)/(rho+H-a),0.,1.),min(1.,rho/H));
  return textureLod(tTr,(u*vec2(${TW - 1}.,${TH - 1}.)+.5)/vec2(${TW}.,${TH}.),0.).rgb*smoothstep(-.005,.005,mu-lim);}
vec3 multi(float h,float mu){vec2 u=vec2(mu*.5+.5,sqrt(clamp(h/ATOP,0.,1.)));return textureLod(tMs,(u*vec2(${MW - 1}.,${MH - 1}.)+.5)/vec2(${MW}.,${MH}.),0.).rgb;}
/* 高さ h（m）の目から向き v へ、d0〜d1 を n 歩。up は目の真上の向き */
void march(float h0,vec3 up,vec3 v,float d0,float d1,int n,float pw,out vec3 L,out vec3 T){
  float vz=dot(v,up),sz=dot(uSun,up),nu=dot(v,uSun),r=RE+h0;
  float pr=3./(16.*PI)*(1.+nu*nu),g=${PHASE_G},pm=(1.-g*g)/(4.*PI*pow(1.+g*g-2.*g*nu,1.5));
  L=vec3(0.);T=vec3(1.);float s0=d0;
  for(int i=0;i<n;i++){
    float s1=d0+(d1-d0)*pow(float(i+1)/float(n),pw),ds=s1-s0,s=(s0+s1)*.5;s0=s1;
    /* 高さは桁落ちしない形で求める */
    float q=h0*(2.*RE+h0)+s*(s+2.*r*vz),h=max(0.,q/(RE+sqrt(max(0.,RE*RE+q)))),rr=RE+h,mu=(r*sz+s*nu)/rr;
    float dr=exp(-h/${HR}.),dm=exp(-h/${HM}.),oz=max(0.,1.-abs(h-25000.)/15000.);
    vec3 sr=BR*dr;float sm=BMS*dm;vec3 X=sr+BMX*dm+BO*oz+1e-12,e=exp(-X*ds);
    vec3 S=(sr*pr+sm*pm)*sunT(rr,mu)+(sr+sm)*multi(h,mu);
    L+=T*S*(1.-e)/X;T*=e;
  }
  /* 3 つの波長だけで計算すると緑が少し足りず、かすんだ地面が赤紫に寄る。空気の光の側で補う */
  L*=vec3(.99,1.05,.98);}
`;
export const TONE = `
uniform float uEv;
float curve(float x){float a=x*(x*.24+.028)+.0012,b=x*(x*.24+.29)+.05;return clamp((a/b-.024)*1.17,0.,1.);}
/* 色ごとに抑えると青だけが先に飽和して紫に寄る。いちばん明るい色で抑え、色の比を残す。まぶしい所は白へ寄せる */
vec3 tone(vec3 c){c=max(c*uEv,0.);float m=max(1e-6,max(c.r,max(c.g,c.b))),t=curve(m);
  vec3 a=c/m*t,b=vec3(curve(c.r),curve(c.g),curve(c.b));c=mix(a,b,.3);c=mix(c,vec3(t),.8*smoothstep(1.2,9.,m));
  float y=dot(c,vec3(.2126,.7152,.0722));c=max(vec3(0.),mix(vec3(y),c,1.08));
  return mix(12.92*c,1.055*pow(max(c,1e-6),vec3(1./2.4))-.055,step(.0031308,c));}
`;
/** 雲の量（0〜1）。地面の影にも同じものを使う。lod は縮めた絵の段 */
export const COVER = `
uniform sampler2D tCov;uniform vec4 uCld;
float cover(vec2 p,float lod){vec2 q=p-uCld.xy;float c=textureLod(tCov,q/41000.,lod).r;
  /* 広い範囲では、雲の多い所と少ない所がある。発射台のまわりは少なくする */
  float g=textureLod(tCov,q.yx/293000.+.37,max(0.,lod-2.8)).g;
  return c*mix(.0,1.3,smoothstep(.40,.60,g))*(1.-.62*exp(-dot(p,p)/5e6))*uCld.w;}
`;
