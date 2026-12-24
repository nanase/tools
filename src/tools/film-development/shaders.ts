/** フィルムの写真と、粒を描くシェーダ。位置はフィルムの上の µm で、コマの中心が原点、右と下が正 */
import { SRGB_GLSL } from '@lib/gfx/glsl-color';
import { COLS, EDGE, ROWS } from './atlas';
import { CURVE_GLSL } from './curve';

/** コマの半分の大きさ [µm]（36 × 24 mm） */
export const HALF = { x: 18000, y: 12000 } as const;
/** 印画紙の、写真のまわりの白い縁 [µm] */
export const MARGIN = 620;
/** 写真の画素の値 0〜1 が表す明るさ [段]。中央値を 0 とする */
export const TONES = { low: -9, range: 12 } as const;

/** フィルムのある所を 1、送り穴と外を 0 にする。aa は縁をぼかす幅 [µm] */
const STRIP = `
float box(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
float strip(vec2 p,float aa){
 vec2 hole=vec2((fract(p.x/4750.)-.5)*4750.,abs(p.y)-14090.);
 return (1.-smoothstep(-aa,aa,abs(p.y)-17500.))*smoothstep(-aa,aa,box(hole,vec2(990.,1400.),480.));}
`;
/** 写真と粒で共通の、フィルムの状態と濃度 */
const FILM = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
${CURVE_GLSL}${STRIP}const vec2 HALF=vec2(${HALF.x}.,${HALF.y}.);
uniform sampler2D uPhoto;
uniform float uMeter;/* 写真の中央値を、測光の基準に合わせる [段] */
uniform float uLod;
uniform float uEv,uShot,uDev,uLeak,uHalide;/* process.ts の Film */
float stops(vec2 p){return textureLod(uPhoto,clamp(p/HALF*.5+.5,0.,1.),uLod).r*${TONES.range}.+${TONES.low.toFixed(1)}+uMeter;}
/* 途中で入った光の量。右から差し込む */
float leak(vec2 p){return mix(-4.2,.4,smoothstep(-6000.,15000.,p.x+3500.*sin(p.y/5200.)+1500.*sin(p.y/1700.)));}
float exposure(vec2 p){return MID+(stops(p)+uEv)*STOP;}
/* 濃度。shown はコマの中か */
float dens(vec2 p,bool shown){
 float d=density(shown&&uShot>0.?exposure(p):-9.,uDev);
 return uLeak>0.?max(d,density(leak(p),uLeak)):d;}
`;

export const FILL_VERT = `#version 300 es
layout(location=0) in vec2 a;
void main(){gl_Position=vec4(a,0.,1.);}`;

/** 写真として見る大きさのフィルムと、その上に重なる印画紙 */
export const PHOTO_FRAG = `${FILM}
${SRGB_GLSL}
uniform vec4 uAt;/* 描く場所の左下と大きさ [px] */
uniform vec3 uLook;/* 中心の x・y と 1 px の長さ [µm] */
uniform float uRound;/* 丸い窓の半径 [px]。0 なら四角 */
uniform float uFade;/* 粒の絵に替わった割合 */
uniform float uSplit;/* ここより左を印画紙にする x */
uniform float uStain;
uniform sampler2D uEdge;
out vec4 o;
uint hash(ivec2 p){uint h=uint(p.x)*374761393u+uint(p.y)*668265263u;h=(h^(h>>13))*1274126177u;return h^(h>>16);}
float rnd(ivec2 p){return float(hash(p)&65535u)/65535.;}
float bell(ivec2 p){return rnd(p)+rnd(p+917)+rnd(p+4133)-1.5;}
float grain(vec2 p,float size){
 vec2 q=p/size,f=fract(q);ivec2 i=ivec2(floor(q));f=f*f*(3.-2.*f);
 return mix(mix(bell(i),bell(i+ivec2(1,0)),f.x),mix(bell(i+ivec2(0,1)),bell(i+ivec2(1,1)),f.x),f.y)/size;}
void main(){
 vec2 px=gl_FragCoord.xy-uAt.xy-.5*uAt.zw;px.y=-px.y;
 if(uRound>0.&&length(px)>uRound)discard;
 float s=uLook.z,aa=max(s,1.);
 vec2 p=uLook.xy+px*s;
 float shown=1.-smoothstep(-aa,aa,box(p,HALF,260.));
 float D=mix(dens(p,false),dens(p,true),shown);
 /* 縁の文字は、工場で光を当ててあり、写真と一緒に現像される */
 float rim=abs(p.y)-12100.;
 if(rim>0.&&rim<${EDGE.high}.){
  float v=p.y<0.?${EDGE.high}.-rim:rim+${EDGE.high}.;
  float ink=texture(uEdge,vec2(fract(p.x/${EDGE.wide}.+.5),v/${2 * EDGE.high}.)).r;
  D=max(D,mix(BASE,density(-1.,uDev),ink));}
 /* 粒の荒さ。見ている細かさに近い 2 つの目の大きさをつなぐ */
 float lv=log2(max(s*1.1,2.)),g0=exp2(floor(lv)),above=max(D-BASE,0.);
 float n=mix(grain(p,g0),grain(p,g0*2.),fract(lv))*(1.-uFade);
 D+=n*1.25*sqrt(above/(above+1.))*sqrt(above+.02)*min(1.,.72+s*.01);
 float T=pow(10.,BASE-D);
 /* 残った結晶は光を散らして白く濁り、光に当たると黒ずむ */
 vec3 milk=mix(vec3(.62,.585,.50),vec3(.20,.13,.12),uStain*.75);
 vec3 c=mix(vec3(.90,.905,.90)*T,milk*pow(T,.8-.35*uStain),uHalide*.93);
 float cover=strip(p,aa);
 if(p.x<uSplit){
  /* フィルムの上に、白い縁の付いた印画紙を重ねる */
  float sheet=box(p,HALF+${MARGIN}.,60.),on=1.-smoothstep(-aa,aa,sheet);
  vec3 tone=pow(10.,-paper(D+uHalide*(.5+uStain)))*vec3(1.1,1.095,1.075);
  c*=1.-.6*(1.-smoothstep(0.,420.,sheet));
  c=mix(c,mix(vec3(.80,.795,.775),tone,shown),on);
  cover=max(cover,on);}
 float a=cover*(1.-uFade);
 o=vec4(srgb(c)*a,a);}`;

/** 粒の後ろのゼラチン */
export const GEL_FRAG = `#version 300 es
precision highp float;
${STRIP}
uniform vec4 uAt;uniform vec3 uLook;uniform float uRound;out vec4 o;
void main(){
 vec2 px=gl_FragCoord.xy-uAt.xy-.5*uAt.zw;
 if(uRound>0.&&length(px)>uRound)discard;
 o=vec4(.9,.9,.887,1.)*strip(uLook.xy+vec2(px.x,-px.y)*uLook.z,uLook.z);}`;

/** 粒を並べる目の大きさ [µm] と、重ねる層の数 */
export const GRID = 1.45,
  LAYERS = 3;
/** 粒。1 つの目に 1 つずつ置き、番号から決まる乱数で位置・大きさ・感度を決める */
export const GRAIN_VERT = `${FILM}
uniform vec4 uAt;uniform vec3 uLook;
uniform ivec4 uCells;/* 先頭の目と、横と縦の目の数 */
out vec2 vUv,vPx;flat out vec4 vState;flat out ivec2 vKind;
uint seed;
uint pcg(uint v){uint s=v*747796405u+2891336453u;uint w=((s>>((s>>28u)+4u))^s)*277803737u;return (w>>22u)^w;}
float rnd(){seed=pcg(seed);return float(seed&16777215u)/16777216.;}
void main(){
 int n=uCells.z*uCells.w,layer=gl_InstanceID/n,r=gl_InstanceID-layer*n;
 ivec2 c=uCells.xy+ivec2(r%uCells.z,r/uCells.z);
 seed=pcg(uint(c.x+65536)+pcg(uint(c.y+65536)+pcg(uint(layer+7))));
 vec2 p=(vec2(c)+vec2(rnd(),rnd()))*${GRID};
 float bell=(rnd()+rnd()+rnd()-1.5)*1.15,size=clamp(exp(-.22+.42*bell),.36,1.75);
 /* 感度の順位。0 に近いほど弱い光でも銀になる。大きい粒ほど感度が高い */
 float rank=clamp(rnd()*.94+.03-(size-.8)*.10,.004,.999),turn=rnd()*6.2832;
 vKind=ivec2(int(rnd()*16.),int(rnd()*16.));
 bool shown=abs(p.x)<HALF.x&&abs(p.y)<HALF.y;
 float dark=(dens(p,shown)-BASE)/FULL;
 float x=shown&&uShot>0.?exposure(p):-9.;if(uLeak>0.)x=max(x,leak(p));
 /* 銀に変わった割合。濃度から決めた数の粒だけが変わる */
 float silver=clamp((dark-rank)/(.045+.10*dark),0.,1.);if(dark>rank)silver=max(silver,.12);
 /* 潜像のできた粒。6.5 分の現像で銀になるもの */
 float latent=(density(x,6.5)-density(-9.,6.5))/FULL>rank&&uHalide>.02?1.:0.;
 vState=vec4(silver,latent,uHalide,size);
 vec2 k=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vUv=k*1.28;
 vec2 at=p+mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*(k*.64*size)-uLook.xy;
 vPx=at/uLook.z;
 bool gone=silver<=0.&&uHalide<=.01||strip(p,1.)<.5;
 gl_Position=gone?vec4(2.,2.,0.,1.):vec4(vPx*vec2(2.,-2.)/uAt.zw,0.,1.);}`;

export const GRAIN_FRAG = `#version 300 es
precision highp float;precision highp int;
uniform sampler2D uAtlas;uniform vec3 uLook;uniform float uRound;
in vec2 vUv,vPx;flat in vec4 vState;flat in ivec2 vKind;out vec4 o;
vec4 pic(int kind,int row,vec2 p){
 vec2 q=clamp(p*.40+.5,.01,.99);
 return texture(uAtlas,(vec2(kind%${COLS},row+kind/${COLS})+q)/vec2(${COLS}.,${ROWS}.));}
void main(){
 if(uRound>0.&&length(vPx)>uRound)discard;
 vec2 p=vUv;float silver=vState.x,a=float(vKind.x)*2.4;
 /* 銀は、潜像の点から広がる。残った結晶は小さくなって溶ける */
 vec2 spot=vec2(cos(a),sin(a))*.55;
 float rough=.14*sin(p.x*9.+float(vKind.y))*sin(p.y*11.+float(vKind.x));
 float grown=silver>0.?smoothstep(.0,.3,silver*2.1-length(p-spot)+rough):0.;
 float left=vState.z>=1.?1.:clamp(vState.z*1.6-float(vKind.y)*.04,0.,1.);
 vec4 c=pic(vKind.x,0,p/(max(.04,sqrt(left))*(1.+rough*(1.-left))));
 c*=(1.-grown)*smoothstep(0.,.12,left)*(.6+.4*left)*.95;
 vec4 s=pic(vKind.y,2,p*.92)*grown;
 vec4 m=s+c*(1.-s.a);
 if(vState.y>.5&&silver<.999){
  float r=max(.13,1.6*uLook.z/(vState.w*.5));
  m=mix(m,vec4(.93,.42,.05,1.),(1.-smoothstep(r*.7,r,length(p-spot)))*(1.-silver));}
 o=m;}`;
