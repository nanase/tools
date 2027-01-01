/** 地面と空のシェーダ */
import { AIR, COVER, HEAD, NOISE, TONE } from './glsl';

/** 地面。目のまわりの放射状の網を、標高の絵の高さへ持ち上げる */
export const VS_LAND = `${HEAD}${AIR}
layout(location=0) in vec2 a;
uniform float uH0,uSpan;uniform vec3 uUp,uE1,uE2;uniform vec2 uG,uRing,uAz,uAsp;uniform mat3 uCam;
uniform sampler2DArray tHt;uniform vec4 uLv[7];uniform float uEnter;uniform vec2 uSeaO;
centroid out vec3 vIn,vT,vS;centroid out highp vec2 vP,vW;centroid out vec3 vV;out float vD;
float heightAt(vec2 p,float cell){float w=1.,h=0.;
  for(int l=0;l<7&&w>.01;l++){vec4 b=uLv[l];if(b.z<=0.)continue;vec2 q=(p-b.xy)/b.z;float m=l==6?1.:1.-smoothstep(.82,.98,max(abs(q.x),abs(q.y)));if(m<=0.)continue;
    h+=w*m*textureLod(tHt,vec3(q*.5+.5,b.w),max(0.,log2(cell*256./b.z))).r;w*=1.-m;}
  return h;}
void main(){
  float s=uRing.x*(exp(uRing.y*a.x)-1.),ph=uAz.x+(a.y-.5)*uAz.y,th=s/RE,cs=cos(ph),sn=sin(ph);
  vec3 dir=uE1*cs+uE2*sn;float hz=RE*sin(th),vt=-2.*RE*pow(sin(th*.5),2.);
  vec3 g=dir*hz+uUp*vt;vec2 p=uG+g.xz;float cell=max(s*uRing.y,s*uAz.y*uSpan);
  float h=heightAt(p,cell);vec3 n=uUp*cos(th)+dir*sin(th);
  vec3 q=g-uUp*uH0+n*h;float d=length(q);vec3 v=q/max(d,1e-3);
  march(uH0,uUp,v,min(uEnter*step(.5,uEnter),d),d,9,1.6,vIn,vT);
  float mu=dot(n,uSun);vS=sunT(RE+h,mu);
  vP=p;vW=uSeaO+g.xz;vV=v;vD=d;
  vec3 e=q*uCam;gl_Position=vec4(e.x/uAsp.x,e.y/uAsp.y,e.z*.5,e.z);
}`;
export const FS_LAND = `${HEAD}${NOISE}${TONE}${COVER}
uniform vec3 uSun,uSky;uniform sampler2DArray tC,tN;uniform sampler2D tD;uniform vec4 uLv[7];
/* centroid: 三角形の端の画素で、値が三角形の外へ延びて色が狂うのを防ぐ */
uniform vec3 uUp;uniform float uWt;
centroid in vec3 vIn,vT,vS;centroid in highp vec2 vP,vW;centroid in vec3 vV;in float vD;out vec4 o;
/* 海の波。画素より細かい波は消す */
vec2 waves(vec2 p,float fp){vec2 s=vec2(0.);float L=19.;p+=vec2(noise(p*.05),noise(p*.05+40.))*9.;
  for(int i=0;i<7;i++){float n=float(i),a=.7+sin(n*2.4+1.)*1.15,k=6.2832/L;vec2 d=vec2(cos(a),sin(a));
    s+=d*cos(dot(d,p)*k-sqrt(9.8*k)*uWt+n*1.9)*(.012+.075*noise(p/L*.45+n*7.+uWt*.05))*(1.-smoothstep(.1,.35,fp/L));L*=.68;}
  vec2 q=p*.9+uWt*.35,r=p*2.7-uWt*.5;
  s+=(vec2(noise(q),noise(q+37.))-.5)*.22*(1.-smoothstep(.1,.4,fp))+(vec2(noise(r),noise(r+19.))-.5)*.2*(1.-smoothstep(.03,.14,fp));
  return s;}
void main(){
  vec2 dx=dFdx(vP),dy=dFdy(vP);float w=1.,fp=max(length(dx),length(dy)),fq=min(length(dx),length(dy));vec4 C=vec4(0.),N=vec4(0.);
  for(int l=0;l<7&&w>.01;l++){vec4 b=uLv[l];if(b.z<=0.)continue;vec2 q=(vP-b.xy)/b.z;float m=l==6?1.:1.-smoothstep(.84,.98,max(abs(q.x),abs(q.y)));if(m<=0.)continue;
    /* 画素より細かい絵は読まない。地面を浅い角度で見るときに外れの色を拾わないよう、画素の短い方の幅で決める */
    if(l<6&&fq>b.z*.012)continue;
    vec2 k=vec2(.5/b.z);vec3 u=vec3(q*.5+.5,b.w);C+=w*m*textureGrad(tC,u,dx*k,dy*k);N+=w*m*textureGrad(tN,u,dx*k,dy*k);w*=1.-m;}
  /* いちばん広い範囲の外でも 0 で割らない（割ると地平線に黒い線が出る） */
  C/=max(1e-3,1.-w);N/=max(1e-3,1.-w);
  vec3 al=C.rgb*C.rgb;vec2 nn=(N.xy*2.-1.);
  float near=1.-smoothstep(.02,.5,fp),mid=1.-smoothstep(.3,3.,fp),far=1.-smoothstep(4.,40.,fp);
  vec3 d1=textureGrad(tD,vP/2.6,dx/2.6,dy/2.6).rgb,d2=textureGrad(tD,vP.yx/17.3+.3,dx.yx/17.3,dy.yx/17.3).rgb,d3=textureGrad(tD,vP/231.,dx/231.,dy/231.).rgb;
  /* 海は、標高が 0 で青い所 */
  float sea=N.z*smoothstep(.02,.08,C.b-C.r);
  float rough=(1.-.6*N.w)*(1.-sea);
  al*=1.+((d1.z-.36)*1.1*near+(d2.z-.36)*1.*mid+(d3.z-.36)*.8*far)*rough;
  nn+=((d1.xy-.5)*.9*near+(d2.yx-.5)*.8*mid+(d3.xy-.5)*.5*far)*rough;
  vec3 n=normalize(vec3(nn.x,sqrt(max(.05,1.-dot(nn,nn))),nn.y));
  if(sea>0.){vec2 q=waves(vW,fp);n=normalize(mix(n,normalize(uUp-vec3(q.x,0.,q.y)),sea));}
  float nl=max(0.,dot(n,uSun));
  /* 乾いた地面は太陽を背にすると明るい（影が隠れるため） */
  float ba=max(0.,dot(-vV,uSun));al*=1.+.28*pow(ba,6.);
  /* 雲の影 */
  float sh=uCld.w>0.?smoothstep(.02,.34,cover(vP+uSun.xz/uSun.y*uCld.z,max(0.,log2(fp/80.)))):0.;
  vec3 c=al/PI*(vS*nl*(1.-.72*sh)+uSky*(.55+.45*n.y)*C.a);
  /* 近くの海は、空と太陽を映す */
  if(sea>0.){float k=sea*(1.-smoothstep(3.,90.,fp)),fr=.02+.42*pow(1.-max(.1,dot(n,-vV)),5.);vec3 R=reflect(vV,n);
    c=mix(c,c*(1.-fr)+uSky*vec3(.8,.98,1.12)/PI*fr+vS*(1.-.72*sh)*pow(max(0.,dot(R,uSun)),420.)*2.2,k);}
  o=vec4(tone(c*vT+vIn)+(hash(gl_FragCoord.xy)-.5)/255.,1.);
}`;
/** 空の色の表。横は太陽からの方位、縦は高さの角度 */
export const FS_LUT = `${HEAD}${AIR}
uniform float uH0,uDip;uniform vec2 uRes;out vec4 o;
void main(){vec2 q=(gl_FragCoord.xy-.5)/(uRes-1.);float az=q.x*PI,el=-uDip+(PI*.5+uDip)*q.y*q.y;
  vec3 up=vec3(0.,1.,0.);float sz=uSun.y,ss=sqrt(1.-sz*sz);vec3 v=vec3(cos(el)*cos(az),sin(el),cos(el)*sin(az));
  float r=RE+uH0,b=r*v.y,D=b*b-r*r+RT*RT,d0=0.,d1=0.;if(D>0.){d0=max(0.,-b-sqrt(D));d1=-b+sqrt(D);}
  vec3 L=vec3(0.),T=vec3(1.);if(d1>d0)march(uH0,up,v,d0,d1,30,d0>0.?1.:2.,L,T);
  o=vec4(L,T.g);}`;
/** 空。表を引いて、太陽とレンズのにじみを足す */
export const FS_SKY = `${HEAD}${NOISE}${TONE}
uniform mat3 uCam;uniform vec2 uAsp,uRes,uLut;uniform vec3 uUp,uSun,uS0;uniform float uDip;uniform sampler2D tL;out vec4 o;
void main(){
  vec2 s=(gl_FragCoord.xy/uRes*2.-1.)*uAsp;vec3 v=normalize(uCam*vec3(s,1.));
  float sv=clamp(dot(v,uUp),-1.,1.),el=asin(sv),y=sqrt(clamp((el+uDip)/(PI*.5+uDip),0.,1.));
  vec3 sh=normalize(uSun-uUp*dot(uSun,uUp)),vh=normalize(v-uUp*sv+1e-6);float az=acos(clamp(dot(sh,vh),-1.,1.))/PI;
  vec4 L=textureLod(tL,(vec2(az,y)*(uLut-1.)+.5)/uLut,0.);vec3 c=L.rgb;
  float nu=dot(v,uSun),a=acos(clamp(nu,-1.,1.));
  /* 太陽とレンズのにじみ */
  if(el>-uDip)c+=L.a*uS0*(smoothstep(.0052,.0044,a)*400.+.010/(a*a*90.+.012)*exp(-a*3.)+.018*exp(-a*8.));
  o=vec4(tone(c)+(hash(gl_FragCoord.xy)-.5)/255.,1.);}`;
/** 標高の画像を高さ [m] に直す */
export const FS_UNPACK = `${HEAD}uniform sampler2D tI;out vec4 o;void main(){vec4 t=texelFetch(tI,ivec2(gl_FragCoord.xy),0);o=vec4((t.r*65280.+t.g*255.)/8.-1400.,0.,0.,1.);}`;
/* 斜面の向きと、海の印（高さを入れる絵の刻みが 1 m なので、余裕を取る）。画像にも陰が写っているので、斜面は弱めに付ける */
export const FS_NRM = `${HEAD}uniform sampler2DArray tA;uniform float uL,uE,uN;out vec4 o;
float H(vec2 u){return textureLod(tA,vec3(u,uL),0.).r;}
void main(){vec2 u=gl_FragCoord.xy/uN;float e=1./512.,m=4.*uE*e;vec2 g=vec2(H(u-vec2(e,0.))-H(u+vec2(e,0.)),H(u-vec2(0.,e))-H(u+vec2(0.,e)))/m;
  float h=H(u);o=vec4(normalize(vec3(g.x,1.,g.y)).xz*.5+.5,1.-smoothstep(-1189.5,-1187.,h),smoothstep(9.,2.,abs(h)));}`;
/** 近くで見たときの細かい模様。つなぎ目のない絵 */
export const FS_DET = `${HEAD}${NOISE}
uniform float uN;out vec4 o;
float tn(vec2 p,float P){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  #define H(a) hash(mod(i+a,P)+P)
  return mix(mix(H(vec2(0,0)),H(vec2(1,0)),f.x),mix(H(vec2(0,1)),H(vec2(1,1)),f.x),f.y);}
/* 乾いてひび割れた泥。多角形の境までの距離から溝を作る */
float crack(vec2 u,float P){vec2 q=u*P,i=floor(q),f=fract(q),mr=vec2(0.);float md=9.;
  for(int a=-1;a<=1;a++)for(int b=-1;b<=1;b++){vec2 g=vec2(a,b),r=g+.12+.76*hash2(mod(i+g,P)+3.)-f;float d=dot(r,r);if(d<md){md=d;mr=r;}}
  float e=9.;for(int a=-2;a<=2;a++)for(int b=-2;b<=2;b++){vec2 g=vec2(a,b),r=g+.12+.76*hash2(mod(i+g,P)+3.)-f,d=r-mr;if(dot(d,d)>1e-4)e=min(e,dot(.5*(mr+r),normalize(d)));}
  return e;}
float hgt(vec2 u){float s=0.,a=.5,f=8.;for(int i=0;i<6;i++){s+=a*tn(u*f,f);f*=2.;a*=.55;}
  float w=(tn(u*24.,24.)-.5)*.006;float c=smoothstep(.0,.075,crack(fract(u+w),16.)),c2=smoothstep(0.,.05,crack(fract(u+w*2.),44.));
  return s*.62+.16*c+.05*c2+.02;}
void main(){vec2 u=gl_FragCoord.xy/uN;float e=1./uN,h=hgt(u);o=vec4(clamp(vec2(h-hgt(fract(u+vec2(e,0.))),h-hgt(fract(u+vec2(0.,e))))*3.+.5,0.,1.),h*.7,1.);}`;
