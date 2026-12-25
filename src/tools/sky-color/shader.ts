/** 空・惑星・地形のシェーダ。式は air.ts・scatter.ts・spectrum.ts と同じ。波長 12 本を vec4 の 3 組で持つ */
import { TU, TV } from './air';
import { NANG } from './grid';
import { MU, MV } from './scatter';
import { GAMMA } from './spectrum';

const COMMON = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;precision highp sampler2DArray;
uniform float uR,uTop,uHr,uHm,uOz,uEv,uCamH,uSunR;
uniform vec3 uSun;
uniform vec4 uTr[3],uTm[3],uTx[3],uTq[3],uW[3],uTo[3],uAlb[3],uEs[3];
uniform mat4x3 uRgb[3];
uniform sampler2D tCol,tPh;uniform sampler2DArray tMs;
const float PI=3.14159265;
float vis(float r,float mu){return smoothstep(-.005,.005,mu+sqrt(max(0.,1.-uR*uR/(r*r))));}
vec3 colm(float r,float mu){
  mu=max(mu,-sqrt(max(0.,1.-uR*uR/(r*r))));
  float Rt=uR+uTop,H=sqrt(Rt*Rt-uR*uR),rho=sqrt(max(0.,r*r-uR*uR)),d=max(0.,-r*mu+sqrt(max(0.,r*r*(mu*mu-1.)+Rt*Rt))),a=Rt-r;
  vec2 u=vec2(clamp((d-a)/(rho+H-a),0.,1.),min(1.,rho/H));
  return texture(tCol,(u*vec2(${TU - 1}.,${TV - 1}.)+.5)/vec2(${TU}.,${TV}.)).rgb;}
vec2 msUv(float h,float mu){vec2 u=vec2(.5+.5*sign(mu)*sqrt(min(1.,abs(mu))),sqrt(clamp(h/uTop,0.,1.)));return (u*vec2(${MU - 1}.,${MV - 1}.)+.5)/vec2(${MU}.,${MV}.);}
vec4 multi(vec2 q,int k){vec4 t=texture(tMs,vec3(q,float(k)));return t*t;}
vec4 phM(int k,float nu){float x=sqrt(acos(clamp(nu,-1.,1.))/PI)*${NANG - 1}.;return exp(texture(tPh,vec2((x+.5)/${NANG}.,(float(k)+.5)/3.)));}
/* 半径 r の点から向き（鉛直との余弦 vz）へ d0〜d1 を n 歩で進み、届く光 L と通る割合 T を求める。pw は歩幅の偏り */
void march(float r,float vz,float sz,float nu,float d0,float d1,int n,float pw,float jit,out vec4 L[3],out vec4 T[3]){
  vec4 pm[3];float pr=3./(16.*PI)*(1.+nu*nu);
  for(int k=0;k<3;k++){L[k]=vec4(0.);T[k]=vec4(1.);pm[k]=phM(k,nu);}
  float s0=d0;
  for(int i=0;i<n;i++){
    float s1=d0+(d1-d0)*pow(float(i+1)/float(n),pw),ds=s1-s0,s=s0+ds*jit;s0=s1;
    float rr=sqrt(r*r+s*s+2.*r*vz*s),h=max(0.,rr-uR),m=(r*sz+s*nu)/rr;
    vec3 D=vec3(exp(-h/uHr)/uHr,exp(-h/uHm)/uHm,uOz*max(0.,1.-abs(h-25.)/15.)/15.),c=colm(rr,m);float v=vis(rr,m);vec2 q=msUv(h,m);
    for(int k=0;k<3;k++){
      vec4 a=uTr[k]*D.x,b=uTm[k]*uW[k]*D.y,X=a+uTx[k]*D.y+uTo[k]*D.z+1e-9,e=exp(-X*ds);
      vec4 S=(a*pr+b*pm[k])*v*exp(-(uTr[k]*c.x+uTx[k]*c.y+uTo[k]*c.z))+(a+uTq[k]*D.y)*multi(q,k);
      L[k]+=T[k]*S*(1.-e)/X;T[k]*=e;}
  }}
vec3 toRgb(vec4 L[3]){return uRgb[0]*L[0]+uRgb[1]*L[1]+uRgb[2]*L[2];}
vec3 tone(vec3 c,float dz){
  float y=max(1e-12,dot(c,vec3(.2126,.7152,.0722))),m=min(c.r,min(c.g,c.b));
  if(m<0.)c=y+(c-y)*(y/(y-m));
  c=max(c,0.)*uEv;float x=max(1e-12,max(c.r,max(c.g,c.b))),t=1.-exp(-pow(x,${GAMMA}));
  c=.15*(1.-exp(-pow(c,vec3(${GAMMA}))))+.85*mix(c/x*t,vec3(t),.55*(1.-exp(-.22*max(0.,x-1.2))));
  return mix(12.92*c,1.055*pow(max(c,1e-6),vec3(1./2.4))-.055,step(.0031308,c))+dz/255.;}
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return s;}
`;
export const VS_FULL = `#version 300 es
in vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;
/** 空（全画面）。uPano が 1 なら、向きの全体を小さな絵へ露出を掛けた線形の色で描く（水面に映す空） */
export const FS_SKY = `${COMMON}
uniform vec2 uRes;uniform mat3 uCam;uniform float uTan,uPano,uLon,uPole;uniform int uN;uniform sampler2D tLand;
out vec4 o;
void main(){
  vec2 q=gl_FragCoord.xy/uRes;vec3 v;
  if(uPano>.5){float az=q.x*2.*PI,el=q.y*q.y*PI*.5;v=vec3(cos(el)*sin(az),sin(el),cos(el)*cos(az));}
  else{vec2 s=(2.*gl_FragCoord.xy-uRes)/uRes.y*uTan;v=normalize(uCam*vec3(s,1.));}
  float r=uR+uCamH,vz=v.y,nu=dot(v,uSun),Rt=uR+uTop,b=r*vz,ds=b*b-r*r+Rt*Rt,d0=0.,d1=0.;
  if(ds>0.){d0=max(0.,-b-sqrt(ds));d1=-b+sqrt(ds);}
  float dg=b*b-r*r+uR*uR;bool g=vz<0.&&dg>=0.;
  float dgd=g?-b-sqrt(max(0.,dg)):0.;if(g)d1=dgd;
  float dz=uPano>.5?0.:hash(gl_FragCoord.xy)-.5;
  vec4 L[3],T[3];
  if(d1>d0)march(r,vz,uSun.y,nu,d0,d1,uN,r>Rt?1.:2.,.5+.22*dz,L,T);else for(int k=0;k<3;k++){L[k]=vec4(0.);T[k]=vec4(1.);}
  vec3 c=toRgb(L);
  if(g){
    vec3 P=vec3(0.,r,0.)+v*dgd,n=P/uR;float m=dot(n,uSun);vec3 cc=colm(uR,m);float vs=vis(uR,m)*max(0.,m);vec4 G[3];
    for(int k=0;k<3;k++)G[k]=T[k]*uAlb[k]*10./PI*(vs*exp(-(uTr[k]*cc.x+uTx[k]*cc.y+uTo[k]*cc.z))+PI*multi(msUv(0.,m),k));
    /* 陸・雪と氷・雲。惑星を北極の上から見るとき（uPole）は、極を中心にした向きで絵を読む */
    bool po=uPole>.5;vec2 ll=po?vec2(uLon+atan(-n.x,n.z),asin(clamp(n.y,-1.,1.))):vec2(uLon+atan(-n.z,n.y),asin(clamp(n.x,-1.,1.))),a=po?n.xz*5.5+3.:ll*5.;
    float land=smoothstep(.35,.65,textureLod(tLand,vec2(ll.x/(2.*PI)+.5,.5-ll.y/PI),0.).r),cl=smoothstep(.5,.78,fbm(a*vec2(1.2,2.4)+fbm(a*2.)*2.+11.)),lat=abs(ll.y)+.12*fbm(a*2.+5.);
    vec3 al=uOz>.5?mix(mix(mix(vec3(.004,.009,.02),mix(vec3(.05,.07,.03),vec3(.17,.13,.07),smoothstep(.45,.62,fbm(a*1.3+40.))),land),vec3(.5),smoothstep(1.27,1.36,lat+land*.13)),vec3(.55),cl*.9):mix(vec3(.1)*(.75+.5*fbm(a*2.)),vec3(.3),smoothstep(1.44,1.47,lat));
    c+=toRgb(G)*al;
    if(uOz>.5){vec3 hv=normalize(uSun-v);float nh=max(0.,dot(n,hv));c+=toRgb(T)*vs*(1.-cl)*(1.-land)*.02*pow(nh,180.)*8.;}
  }else if(nu>cos(uSunR)){float mu=sqrt(max(0.,1.-(1.-nu)/(1.-cos(uSunR))));if(r<Rt){float cy=colm(r,vz).y;for(int k=0;k<3;k++)T[k]*=exp(-(uTm[k]-uTx[k])*cy);}c+=toRgb(T)*(.4+.6*mu)/(PI*uSunR*uSunR);}
  o=uPano>.5?vec4(c*uEv,1.):vec4(tone(c,dz),1.);
}`;
/** 地形。頂点で、目との間の空気が足す光と、日なた・空の光を求める */
export const VS_LAND = `${COMMON}
layout(location=0) in vec3 pos;layout(location=1) in vec3 nor;layout(location=2) in vec2 xy;
uniform mat3 uCam;uniform float uTan,uAsp;
out vec3 vIn,vSun,vSky,vT,vN,vV;out vec2 vXY;out float vH;
void main(){
  vec3 p=vec3(pos.x,pos.y-uCamH,pos.z);float d=length(p);vec3 v=p/d;float r=uR+uCamH;
  vec4 L[3],T[3],A[3],B[3];march(r,v.y,uSun.y,dot(v,uSun),0.,d,10,1.3,.5,L,T);
  vec3 up=normalize(vec3(pos.x,pos.y+uR,pos.z));float rr=max(uR,length(vec3(pos.x,pos.y+uR,pos.z))),m=dot(up,uSun);vec3 c=colm(rr,m);float s=vis(rr,m);
  for(int k=0;k<3;k++){A[k]=T[k]*s*exp(-(uTr[k]*c.x+uTx[k]*c.y+uTo[k]*c.z));B[k]=T[k]*uEs[k];}
  vIn=toRgb(L);vSun=toRgb(A);vSky=toRgb(B);vT=toRgb(T)/max(vec3(.01),toRgb(vec4[3](vec4(1.),vec4(1.),vec4(1.))));vN=nor;vV=v;vXY=xy;vH=rr-uR;
  vec3 e=v*uCam*d;gl_Position=vec4(e.x/(uTan*uAsp),e.y/uTan,e.z*(1.-2e-5)-.02,e.z);
}`;
export const FS_LAND = `${COMMON}
uniform sampler2D tPano;
in vec3 vIn,vSun,vSky,vT,vN,vV;in vec2 vXY;in float vH;out vec4 o;
void main(){
  vec3 n=normalize(vN),v=normalize(vV);float dist=length(vXY);vec3 c;
  float det=fbm(vXY*3.),fine=fbm(vXY*26.),nl=max(0.,dot(n,uSun));
  if(uOz>.5&&vH<.0015){
    float k=1./(1.+dist*.25);vec2 w=vec2(noise(vXY*vec2(180.,60.)),noise(vXY*vec2(70.,210.)+9.))-.5;w=(w+(vec2(noise(vXY*22.),noise(vXY*24.+5.))-.5)*.7)*.075*k;
    vec3 nn=normalize(vec3(w.x,1.,w.y)),R=reflect(v,nn);R.y=abs(R.y);
    float cv=max(.02,-v.y),F=.02+.98*pow(1.-max(0.,-dot(v,nn)),5.);F=min(F,.72);
    vec3 sk=texture(tPano,vec2(atan(R.x,R.z)/(2.*PI),sqrt(asin(min(1.,R.y))/(PI*.5)))).rgb/uEv;
    vec3 h=normalize(uSun-v);float t2=max(0.,1./max(1e-4,h.y*h.y)-1.),D=exp(-t2/.022)/(PI*.022*pow(max(.05,h.y),4.));
    float sp=smoothstep(.3,.85,noise(vXY*vec2(420.,150.))*.6+noise(vXY*vec2(150.,60.)+3.)*.5)*1.7*k+(1.-k)*.7;
    c=sk*vT*F+vSky*vec3(.004,.008,.012)+vSun*(.02+.98*pow(1.-max(0.,dot(h,-v)),5.))*D/(4.*max(.05,cv))*sp;
  }else{
    vec3 al;
    if(uOz>.5){
      float st=1.-n.y,sn=smoothstep(2.25,2.75,vH+det*.7-st*.8);
      al=mix(vec3(.035,.055,.02),vec3(.075,.085,.035),smoothstep(.35,.65,det));al*=.6+.8*fine;
      al=mix(al,vec3(.15,.14,.125)*(.7+.6*fine),smoothstep(.22,.42,st+(vH-1.6)*.14));al=mix(al,vec3(.75),sn);
      al=mix(vec3(.2,.18,.13),al,smoothstep(.003,.02,vH+fine*.01));
    }else{al=vec3(.3,.135,.065)*(.62+.75*det*(.6+.8*fine));al=mix(al,vec3(.13,.07,.045),smoothstep(.62,.7,noise(vXY*9.)*.6+fine*.4)*.7);}
    c=al/PI*(vSun*nl+vSky*(.62+.38*n.y));
  }
  o=vec4(tone(c+vIn,hash(gl_FragCoord.xy)-.5),1.);
}`;
