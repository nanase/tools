/**
 * 景色のシェーダ。どの場面も、明るさ I・偏光した分 P・その向き psi を返し、偏光板の通し方は 1 か所で計算する。上は +z。
 * uLayer が 1 なら消したい光（反射・青空・画面）だけ、2 なら残る光だけ、0 なら両方。
 * uOut が 1 のときは絵の代わりに、偏光の向きと割合・明るさを書き出す（view.ts が読む）
 */
import type { SceneId } from './cases';
import { N_GLASS, N_WATER, SKY_MAX } from './optics';
import { SKY } from './scenes';
import { D2R } from './vec';

const f = (v: number): string => v.toFixed(5);

export const VIEW_V = `#version 300 es
in vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;

const HEAD = `#version 300 es
precision highp float;precision highp int;
out vec4 o;
uniform vec2 uRes,uOrg;uniform float uT,uDpr,uTan,uPhi;uniform int uAll,uOut,uLayer;
uniform mat3 uCam;uniform vec3 uPos,uLens;uniform sampler2D uA,uB,uC;
const float PI=3.14159265;
struct Light{vec3 I;vec3 P;float psi;};
float lum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
vec3 lin(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c));}
vec3 enc(vec3 c){c=max(c,0.);return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
vec3 tone(vec3 x){return mix(x,.7+.3*(1.-exp(-(x-.7)/.3)),step(.7,x));}
/* 反射率。x が面に平行な振動、y がそれと直角の振動（optics.ts の fresnel と同じ） */
vec2 fresnel(float ci,float n){float st=sqrt(1.-ci*ci)/n,ct=sqrt(max(0.,1.-st*st)),s=(ci-n*ct)/(ci+n*ct),p=(n*ci-ct)/(n*ci+ct);return vec2(s*s,p*p);}
/* 世界の向き v が、画面の横となす角 */
float ang(vec3 v){return atan(dot(v,uCam[1]),dot(v,uCam[0]));}
`;
const MAIN = `
void main(){
  vec2 fc=gl_FragCoord.xy+uOrg,q=(fc-.5*uRes)/(.5*uRes.y);
  Light L=scene(q,normalize(uCam*vec3(q*uTan,-1.)));
  if(uOut==1){float i=lum(L.I)+1e-5,k=lum(L.P)/i;o=vec4(k*cos(2.*L.psi)*.5+.5,k*sin(2.*L.psi)*.5+.5,clamp(sqrt(i)*.5,0.,1.),1.);return;}
  float in_=uAll==1?1.:smoothstep(.8*uDpr,-.8*uDpr,length(fc-uLens.xy)-uLens.z);
  /* マリュスの法則。偏光板を通すと全体が暗くなるので、見比べやすいように 1.25 倍する */
  vec3 filt=.5*(L.I+L.P*cos(2.*(uPhi-L.psi)))*vec3(.97,.98,1.)*1.25;
  vec3 c=tone(mix(L.I,filt,in_));
  o=vec4(enc(mix(c,vec3(lum(c)),.2)),1.);
}`;

const POND = `
uniform vec4 uFish[7];
vec3 env(vec3 r,float lod){float u=atan(r.x,r.y)/(2.*PI)+.8,v=1.-min(1.,asin(clamp(r.z,0.,1.))/PI*3.5+.02);vec3 c=textureLod(uA,vec2(u,clamp(v,.01,.985)),lod).rgb;return c*c*6.;}
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
/* 水面の傾き */
vec2 slope(vec2 p,float t){
  vec2 s=vec2(0.),d=vec2(1.,.3);float a=.012,k=3.1;
  for(int i=0;i<6;i++){vec2 e=normalize(d);s+=e*cos(dot(e,p)*k+t*sqrt(9.8*k)*.55+float(i)*1.7+vn(p*.7+float(i))*3.)*a;d=mat2(-.52,.85,-.85,-.52)*d;k*=1.55;a*=.92;}
  return s;
}
/* 水底に映る光の網 */
float caustic(vec2 p,float t){
  float v=0.;mat2 m=mat2(.8,.6,-.6,.8);
  for(int i=0;i<3;i++){p=m*p*1.25+vec2(t*.13,-t*.1);vec2 g=vec2(vn(p*2.2+t*.25),vn(p*2.2+7.-t*.21));v+=pow(1.-abs(2.*vn(p*2.6+g*1.4)-1.),7.);}
  return v;
}
vec4 koi(vec2 p,vec4 f,int k,float soft){
  vec2 e=vec2(cos(f.z),sin(f.z)),q=p-f.xy,u=vec2(dot(q,-e),dot(q,vec2(-e.y,e.x)))/.62;
  u.y-=sin(u.x*5.-f.w)*.05*smoothstep(-.35,.5,u.x);
  if(abs(u.x)>.5||abs(u.y)>.203)return vec4(0.);
  vec4 c=textureGrad(uC,vec2(u.x+.5,(float(k)+.5+u.y/.406)/5.),vec2(soft/512.,0.),vec2(0.,soft/1040.));
  return vec4(lin(c.rgb/max(c.a,.02)),c.a);
}
/* 睡蓮の葉。場所・大きさ・切れ込みの向き */
const vec4 PADS[7]=vec4[7](vec4(-1.32,2.62,.21,.4),vec4(-.95,2.98,.16,2.1),vec4(-1.62,3.12,.19,4.),vec4(1.42,1.52,.17,1.1),vec4(1.66,1.88,.13,3.3),vec4(1.7,3.5,.22,5.2),vec4(1.24,3.72,.17,.2));
vec4 pad(vec2 p){
  vec4 r=vec4(0.);
  for(int i=0;i<7;i++){
    vec4 c=PADS[i];vec2 q=p-c.xy;float d=length(q);if(d>c.z*1.05)continue;
    float a=mod(atan(q.y,q.x)-c.w+PI,2.*PI)-PI,R=c.z*(1.+.02*sin(a*7.)),m=smoothstep(R,R-.006,d)*smoothstep(.10,.13,abs(a));
    if(m<=r.a)continue;
    vec3 g=mix(vec3(.10,.24,.05),vec3(.19,.36,.09),smoothstep(0.,.35,abs(sin(a*9.)))*.55+.45*vn(q*22.+c.xy));
    r=vec4(mix(g,vec3(.32,.30,.11),smoothstep(R*.84,R,d)*.55)*(.85+.4*vn(p*4.)),m);
  }
  return r;
}
Light scene(vec2 q,vec3 d){
  Light L;L.psi=0.;L.P=vec3(0.);
  if(d.z>-.02){L.I=env(d,0.);return L;}
  float t=uPos.z/-d.z;vec2 p=uPos.xy+d.xy*t;
  /* 割合を読むときは、波のない水面で計算する */
  vec2 s=uOut==1?vec2(0.):slope(p,uT)*exp(-t*.10);vec3 n=normalize(vec3(-s,1.));
  vec2 R=fresnel(max(dot(-d,n),.02),${f(N_WATER)}),T=1.-R;
  vec3 r=reflect(d,n);r.z=abs(r.z);vec3 rf=refract(d,n,1./${f(N_WATER)});
  /* 水底と、その少し上を泳ぐ鯉 */
  const float D=.62;float l=D/-rf.z,fl=l*.42;vec2 b=p+rf.xy*l,fb=p+rf.xy*fl;
  vec3 tx=lin(texture(uB,b*.62).rgb),tx2=lin(texture(uB,mat2(.8,.6,-.6,.8)*b*.23+.3).rgb);
  float sh=1.;for(int i=0;i<7;i++)sh*=1.-.55*koi(b-vec2(.10,-.06),uFish[i],i%5,22.).a;
  vec3 g=tx*(.55+1.5*lum(tx2))*(.75+.55*caustic(b,uT))*sh*1.15;
  vec3 k=vec3(1.05,.34,.42),fog=vec3(.030,.082,.060);
  g=g*exp(-k*(l+D*.6))+fog*(1.-exp(-k*(l+D)));
  for(int i=0;i<7;i++){
    vec4 c=koi(fb,uFish[i],i%5,1.+t*.8);if(c.a<.01)continue;
    g=mix(g,c.rgb*vec3(1.35,1.02,.78)*(.75+.3*caustic(fb+3.,uT))*1.15*exp(-k*(fl+D*.35))+fog*(1.-exp(-k*fl)),c.a);
  }
  /* 水から空気へ出るときの透過率は、同じ道すじを逆にたどるときと同じ */
  vec3 sky=env(r,1.+t*.12)*6.5;L.psi=ang(normalize(cross(d,n)));
  vec3 re=sky*.5*(R.x+R.y),rp=sky*.5*(R.x-R.y),tr=g*.5*(T.x+T.y),tp=g*.5*(T.x-T.y);
  if(uLayer==1){L.I=re;L.P=rp;}else if(uLayer==2){L.I=tr;L.P=tp;}
  else{vec4 c=pad(p);L.I=mix(re+tr,c.rgb*1.35+sky*.004,c.a);L.P=(rp+tp)*(1.-c.a);}
  return L;
}`;

/** 描いた画像の、画面の点 q にあたる場所 */
const PIC = `vec2 pic(vec2 q){return vec2(q.x*${f(9 / 16)}*.5+.5,.5-q.y*.5);}
`;
const SHOP = `${PIC}
vec3 env(vec3 r){float u=atan(r.x,-r.y)/(2.*PI)+.13,v=acos(clamp(r.z,-1.,1.))/PI;vec3 c=textureLod(uB,vec2(fract(u+.08)/.41992,(v-.25)*2.),0.).rgb;return c*c*5.;}
Light scene(vec2 q,vec3 d){
  Light L;vec3 im=lin(texture(uA,pic(q)).rgb)*1.15,p=uPos-d*uPos.y/d.y;
  /* ガラスのある所。窓わくと中の桟を除く */
  float m=d.y>0.?smoothstep(-1.63,-1.625,p.x)*smoothstep(1.83,1.825,p.x)*smoothstep(.75,.755,p.z)*smoothstep(2.30,2.295,p.z)*(1.-smoothstep(.315,.32,p.x)*smoothstep(.385,.38,p.x)):0.;
  vec3 n=vec3(0.,-1.,0.);vec2 R=fresnel(max(dot(-d,n),.02),${f(N_GLASS)});R=2.*R/(1.+R);vec2 T=1.-R;
  vec3 re=env(reflect(d,n))*5.;L.psi=ang(normalize(cross(d,n)));
  vec3 a=re*.5*(R.x+R.y)*m,b=re*.5*(R.x-R.y)*m,e=im*mix(1.,.5*(T.x+T.y),m),g=im*.5*(T.x-T.y)*m;
  if(uLayer==1){L.I=a;L.P=b;}else if(uLayer==2){L.I=e;L.P=g;}else{L.I=a+e;L.P=b+g;}
  return L;
}`;

const [SX, SY] = [Math.sin(SKY.az * D2R), Math.cos(SKY.az * D2R)];
/** 画像の青い所だけを、太陽との角度で決まる割合だけ偏光させる */
const AIR = `
uniform vec3 uSun;
Light scene(vec2 q,vec3 d){
  Light L;vec2 c=vec2(${f(SX)},${f(SY)});
  float u=atan(d.x*c.y-d.y*c.x,dot(d.xy,c))/${f(2 * SKY.half * D2R)}+.5,v=(${f(SKY.top * D2R)}-asin(d.z))/${f((SKY.top - SKY.low) * D2R)};
  vec3 im=texture(uA,vec2(u,v)).rgb;im=im*im*5.4;
  float blue=smoothstep(.66,.36,im.r/max(im.b,1e-3))*smoothstep(.0,.02,d.z);
  float g=dot(d,uSun),dp=${f(SKY_MAX)}*(1.-g*g)/(1.+g*g);
  L.psi=ang(normalize(cross(d,uSun)));vec3 a=im*blue;
  if(uLayer==1){L.I=a;L.P=a*dp;}else if(uLayer==2){L.I=im-a;L.P=vec3(0.);}else{L.I=im;L.P=a*dp;}
  return L;
}`;

/** 画面の光だけが偏光している。向きは 45° */
const DESK = `${PIC}
Light scene(vec2 q,vec3 d){
  Light L;vec2 s=pic(q);vec3 a=lin(texture(uA,s).rgb),b=lin(texture(uB,s).rgb);
  /* 画像の中の、ノートパソコンの画面の範囲 */
  const vec4 e=vec4(.2645,.1565,.7435,.6845);
  float m=smoothstep(e.x-.001,e.x+.001,s.x-(s.y-.156)*.006)*smoothstep(e.z+.001,e.z-.001,s.x+(s.y-.156)*.003)*smoothstep(e.y-.001,e.y+.001,s.y)*smoothstep(e.w+.003,e.w+.001,s.y);
  vec3 g=b*m*1.25,r=a+b*(1.-m);L.psi=PI/4.;
  if(uLayer==1){L.I=g;L.P=g;}else if(uLayer==2){L.I=r;L.P=vec3(0.);}else{L.I=r+g;L.P=g;}
  return L;
}`;

const BODY: Readonly<Record<SceneId, string>> = { pond: POND, shop: SHOP, sky: AIR, screen: DESK };
export const viewShader = (id: SceneId): string => HEAD + BODY[id] + MAIN;
