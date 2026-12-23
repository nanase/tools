/** 見本画像の場面（GLSL）。COMMON に場面ごとの map・材質・カメラを差し込んで使う */

export const COMMON = `#version 300 es
precision highp float;precision highp int;
uniform uint seed;uniform sampler2D tx;out vec4 o;
#define PI 3.14159265
/* ---------- 乱数と雑音 ---------- */
uint st;
float rnd(){st=st*747796405u+2891336453u;uint w=((st>>((st>>28u)+4u))^st)*277803737u;return float((w>>22u)^w)/4294967296.;}
float h2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return ns(p)*.5+ns(p*2.03+7.)*.25+ns(p*4.1+3.)*.125+ns(p*8.2+1.)*.0625;}
/* ---------- 形 ---------- */
float box(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
float cyl(vec3 p,float r,float h,float e){vec2 d=abs(vec2(length(p.xz),p.y))-vec2(r,h)+e;return min(max(d.x,d.y),0.)+length(max(d,0.))-e;}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
struct M{vec3 a;float f0;float r;float metal;float glass;};
M mt(vec3 a,float f0,float r){return M(a,f0,r,0.,0.);}
/* 近いほうを残す */
#define U(d_,i_) {float q_=(d_);if(q_<h.x)h=vec2(q_,i_);}
/*SCENE*/
/* ---------- 光の経路 ---------- */
vec3 nrm(vec3 p){vec2 e=vec2(.0006,-.0006);
  return normalize(e.xyy*map(p+e.xyy).x+e.yyx*map(p+e.yyx).x+e.yxy*map(p+e.yxy).x+e.xxx*map(p+e.xxx).x);}
vec2 march(vec3 ro,vec3 rd,float mx,float sg){float t=0.;
  for(int i=0;i<220;i++){vec2 h=map(ro+rd*t);h.x*=sg;if(h.x<.0004*(1.+t*.3))return vec2(t,h.y);t+=h.x*STEP;if(t>mx)break;}
  return vec2(-1,-1);}
float shadow(vec3 ro,vec3 rd,float mx){float t=.004;
  for(int i=0;i<120;i++){vec2 h=map(ro+rd*t);if(h.x<.0005)return h.y==GLASS?.75:0.;t+=max(h.x*STEP,.001);if(t>mx)break;}return 1.;}
void basis(vec3 n,out vec3 a,out vec3 b){a=normalize(abs(n.y)<.9?cross(n,vec3(0,1,0)):cross(n,vec3(1,0,0)));b=cross(n,a);}
vec3 cosd(vec3 n){float u=rnd()*2.*PI,v=rnd(),s=sqrt(v);vec3 a,b;basis(n,a,b);return normalize(a*cos(u)*s+b*sin(u)*s+n*sqrt(1.-v));}
/* 面光源に当たるか */
float hitL(vec3 ro,vec3 rd){float d=dot(rd,LN);if(d>=0.)return -1.;float t=dot(LC-ro,LN)/d;if(t<0.)return -1.;
  vec3 q=ro+rd*t-LC;return abs(dot(q,LU))<LS.x&&abs(dot(q,LV))<LS.y?t:-1.;}
vec3 trace(vec3 ro,vec3 rd){
  vec3 c=vec3(0),k=vec3(1);bool sp=true,df=false;
  for(int b=0;b<7;b++){
    vec2 h=march(ro,rd,60.,1.);float tl=hitL(ro,rd);
    if(tl>0.&&(h.x<0.||tl<h.x)){if(sp&&!df)c+=k*LE;break;}
    if(h.x<0.){c+=k*env(rd);break;}
    vec3 p=ro+rd*h.x,n=nrm(p);if(dot(n,rd)>0.)n=-n;
    M m=mat(h.y,p,n);
    float cs=clamp(-dot(n,rd),0.,1.),F=m.f0+(1.-m.f0)*pow(1.-cs,5.);
    if(m.glass>.5){
      if(rnd()<F){rd=reflect(rd,n);ro=p+n*.002;}
      else{vec3 d=refract(rd,n,1./1.5);vec3 q=p-n*.004;vec2 g=march(q,d,4.,-1.);vec3 e=q+d*max(g.x,0.),en=-nrm(e);
        k*=exp(-(1.-m.a)*max(g.x,0.)*1.6);vec3 d2=refract(d,en,1.5);
        if(dot(d2,d2)<.1){d2=reflect(d,en);}rd=normalize(d2);ro=e-en*.004;}
      sp=true;continue;}
    if(m.metal>.5||rnd()<F){
      if(m.metal>.5)k*=m.a+(1.-m.a)*pow(1.-cs,5.);
      vec3 d=reflect(rd,n);d=normalize(d+cosd(d)*m.r);if(dot(d,n)<=0.)d=reflect(rd,n);
      rd=d;ro=p+n*.002;sp=true;continue;}
    k*=m.a;
    vec3 q=LC+LU*LS.x*(2.*rnd()-1.)+LV*LS.y*(2.*rnd()-1.),l=q-p;float d2=dot(l,l),d=sqrt(d2);l/=d;
    float g=max(dot(n,l),0.)*max(-dot(l,LN),0.);
    if(g>0.)c+=k*LE*g/(PI*d2)*4.*LS.x*LS.y*shadow(p+n*.003,l,d-.01);
    rd=cosd(n);ro=p+n*.002;sp=false;df=true;
    if(b>2){float s=max(k.x,max(k.y,k.z));if(rnd()>s)break;k/=s;}
  }
  return c;}
void main(){
  st=uint(gl_FragCoord.x)*1973u+uint(gl_FragCoord.y)*9277u+seed*26699u;rnd();rnd();
  vec2 f=gl_FragCoord.xy+(vec2(rnd(),rnd())-.5);
  vec3 ro,rd;camera(f,ro,rd);
  o=vec4(min(trace(ro,rd),vec3(12)),1);
}`;

/** 静物。1 単位は 10 cm。箱の正面は z = 0 で、そこでは 80 画素が 1 単位 */
export const STILL = `
#define STEP .92
#define GLASS 20.
const vec3 LC=vec3(-6.2,7.4,5.4),LN=normalize(vec3(6.2,-6.6,-5.6)),LE=vec3(21,19.6,17.6);
const vec3 LU=normalize(cross(LN,vec3(0,1,0))),LV=cross(LU,LN);const vec2 LS=vec2(2.1,2.1);
vec3 env(vec3 d){return mix(vec3(.30,.28,.26),vec3(.62,.72,.86),smoothstep(-.3,.9,d.y))*.62;}
void camera(vec2 f,out vec3 ro,out vec3 rd){
  ro=vec3(.25,3.35,9.4);vec2 q=(f-vec2(256,192))/80.;vec3 t=vec3(q.x-.1,q.y+1.42,0);
  vec3 d=normalize(t-ro);
  /* 前後を少しだけぼかす */
  float a=rnd()*2.*PI,r=sqrt(rnd())*.035;vec3 l=ro+vec3(cos(a)*r,sin(a)*r,0);ro=l;rd=normalize(t-l);}
/* 色鉛筆: 筒の中に差した 8 本 */
const vec3 PC[8]=vec3[8](vec3(.80,.012,.02),vec3(.90,.22,.01),vec3(.92,.66,.01),vec3(.03,.42,.06),vec3(.01,.42,.62),vec3(.02,.06,.52),vec3(.26,.03,.42),vec3(.80,.06,.30));
const vec3 CUP=vec3(1.52,0,-1.15);
void pencil(int i,vec3 p,out float t,out float r,out float R){
  float a=float(i)*.785+.2;vec3 b=CUP+vec3(cos(a)*.1,.14,sin(a)*.1),d=normalize(vec3(cos(a)*.205,1.,sin(a)*.17));
  vec3 q=p-b;t=dot(q,d);vec3 s=q-d*t;vec3 u=normalize(cross(d,vec3(0,0,1))),v=cross(d,u);vec2 w=abs(vec2(dot(s,u),dot(s,v)));
  r=max(w.x*.866+w.y*.5,w.y);R=length(s);}
float plen(int i){return 2.72+.3*fract(float(i)*.618);}
float cloth(vec3 p){vec2 q=rot(-.16)*(p.xz-vec2(1.3,.35));
  float w=.012*sin(q.x*3.1+q.y*1.3)+.01*sin(q.y*4.2-q.x);
  return box(vec3(q.x,p.y-.035-w,q.y),vec3(1.62,.022,1.12),.02);}
vec2 map(vec3 p){
  vec2 h=vec2(p.y,1);
  U(p.z+3.2,2.);
  U(cloth(p)*.9,3.);
  U(box(p-vec3(-1.05,1.2,-.42),vec3(1.08,1.2,.42),.012),4.);
  /* 本 */
  U(box(p-vec3(-2.62,1.32,-.62),vec3(.19,1.32,.8),.03),5.);
  U(box(p-vec3(-2.98,1.16,-.62),vec3(.155,1.16,.8),.03),6.);
  /* 筒と色鉛筆 */
  {vec3 q=p-CUP;float b=length(q-vec3(0,1.6,0))-1.95;
   if(b<.4){float c=max(cyl(q-vec3(0,.72,0),.56,.72,.05),-cyl(q-vec3(0,.86,0),.48,.76,.03));U(c,7.);
     for(int i=0;i<8;i++){float t,r,R;pencil(i,p,t,r,R);float L=plen(i),a=min(max(r-.082,-(t)),1.),e=(R-.088*clamp((L-t)/.3,0.,1.))*.94;
       float d=max(max(r-.082,e),max(-t,t-L));U(d*.92,30.+float(i));}}
   else U(b,7.);}
  /* 目標板。机に立てた札 */
  U(box(p-vec3(2.42,.72,-.03),vec3(.45,.69,.03),.006),8.);
  U(box(p-vec3(2.42,.05,-.03),vec3(.5,.05,.14),.02),9.);
  /* みかん・ライム・鋼球・ガラス玉 */
  {vec3 q=p-vec3(.86,.6,.5);q.y*=1.07;float d=length(q)-.55;d+=.05*exp(-dot(q.xz,q.xz)*16.)*step(0.,q.y);U(d*.9,10.);
   vec3 s=q-vec3(.01,.5,0);U(cyl(s,.055,.03,.02),11.);}
  {vec3 q=p-vec3(1.72,.43,.62);q.xz=rot(.5)*q.xz;q.xy=rot(.1)*q.xy;float d=length(q/vec3(1.16,1.,1.))-.38;
   d=smin(d,length(q-vec3(.47,0,0))-.05,.12);U(d*.86,12.);}
  U(length(p-vec3(-2.3,.36,1.02))-.36,13.);
  U(length(p-vec3(-1.45,.24,1.3))-.24,GLASS);
  /* 物差し */
  {vec3 q=p-vec3(.32,.014,1.74);U(box(q,vec3(1.28,.014,.16),.004),14.);}
  return h;}
vec3 wood(vec2 p){float b=floor(p.y/1.05),s=h2(vec2(b,3.));vec2 q=vec2(p.x+s*17.,p.y);
  float w=fbm(vec2(q.x*.35,q.y*5.+s*9.)),g=fbm(vec2(q.x*1.6,q.y*46.));
  float r=.5+.5*sin((q.y*7.+w*7.5+s*5.)*3.);
  vec3 c=mix(vec3(.40,.20,.085),vec3(.60,.35,.165),r*.55+w*.5);c*=.74+.42*g;c*=.9+.2*s;
  float e=abs(fract(p.y/1.05)-.5);return c*mix(.32,1.,1.-smoothstep(.487,.497,e));}
M mat(float id,vec3 p,inout vec3 n){
  if(id==1.){return mt(wood(p.xz),.035,.16);}
  if(id==2.){return mt(vec3(.30,.47,.62)*(.985+.03*fbm(p.xy*3.)),.0,1.);}
  if(id==3.){vec2 q=rot(-.16)*(p.xz-vec2(1.3,.35));float s=step(.5,fract(q.x/.105));
    float w=.93+.07*sin(q.y*260.);vec3 c=mix(vec3(.86,.85,.82),vec3(.022,.024,.035),s);
    return mt(c*w,.0,1.);}
  if(id==4.){if(n.z>.7){vec2 u=vec2((p.x+2.13)/2.16*720.,(2.4-p.y)/2.4*800.)/1024.;return mt(texture(tx,u).rgb*.93,.02,.25);}
    return mt(vec3(.78,.76,.70),.02,.25);}
  if(id==5.){if(n.z>.6){vec2 u=vec2((2.64-p.y)/2.64*500.,960.+(-2.43-p.x)/.38*64.)/1024.;return mt(texture(tx,vec2(u.x,clamp(u.y,.9385,.999))).rgb,.04,.12);}return mt(vec3(.45,.014,.022),.04,.12);}
  if(id==6.){if(n.z>.6){vec2 u=vec2(508.+(2.32-p.y)/2.32*516.,960.+(-2.825-p.x)/.31*64.)/1024.;return mt(texture(tx,vec2(u.x,clamp(u.y,.9385,.999))).rgb,.04,.12);}return mt(vec3(.80,.45,.012),.04,.12);}
  if(id==7.){return mt(vec3(.84,.83,.80),.05,.02);}
  if(id==8.){if(n.z>.7){vec2 u=vec2(724.+(p.x-1.97)/.9*300.,(1.41-p.y)/1.38*460.)/1024.;return mt(texture(tx,u).rgb*.93,.02,.3);}return mt(vec3(.8),.02,.3);}
  if(id==9.){return mt(vec3(.03),.05,.1);}
  if(id==10.){vec3 q=(p-vec3(.86,.6,.5))*30.;vec3 g=vec3(ns(q.xy+q.z),ns(q.yz+q.x),ns(q.zx+q.y))-.5;n=normalize(n+g*.09);return mt(vec3(.90,.27,.012),.04,.14);}
  if(id==11.){return mt(vec3(.12,.20,.04),.03,.4);}
  if(id==12.){vec3 q=(p-vec3(1.72,.43,.62))*26.;vec3 g=vec3(ns(q.xy+q.z),ns(q.yz+q.x),ns(q.zx+q.y))-.5;n=normalize(n+g*.05);return mt(vec3(.30,.52,.03),.04,.1);}
  if(id==13.){M m=mt(vec3(.88,.89,.91),1.,.004);m.metal=1.;return m;}
  if(id==GLASS){M m=mt(vec3(.45,.86,.92),.04,0.);m.glass=1.;return m;}
  if(id==14.){if(n.y>.7){vec2 u=vec2(12.+(p.x+.96)/2.56*1000.,840.+(p.z-1.58)/.32*110.)/1024.;vec3 c=texture(tx,u).rgb;return mt(c*.92,.12,.12);}
    return mt(vec3(.55),.12,.12);}
  if(id>=30.){int i=int(id)-30;float t,r,R;pencil(i,p,t,r,R);float L=plen(i);
    if(t>L-.085)return mt(PC[i],.03,.4);
    if(r<.0805&&t>L-.33)return mt(vec3(.72,.47,.25),.0,1.);
    return mt(PC[i],.05,.05);}
  return mt(vec3(.5),0.,1.);}
`;

/** くだもの市。箱に盛った果物と、後ろの案内板。1 単位は 10 cm */
export const MARKET = `
#define STEP .9
#define GLASS 90.
const vec3 LC=vec3(-6.4,8.2,5.6),LN=normalize(vec3(6.4,-7.2,-5.8)),LE=vec3(23,21,18.4);
const vec3 LU=normalize(cross(LN,vec3(0,1,0))),LV=cross(LU,LN);const vec2 LS=vec2(2.2,2.2);
vec3 env(vec3 d){return mix(vec3(.34,.30,.25),vec3(.66,.74,.84),smoothstep(-.3,.9,d.y))*.66;}
void camera(vec2 f,out vec3 ro,out vec3 rd){
  ro=vec3(0.,3.9,9.6);vec2 q=(f-vec2(256,192))/80.;vec3 t=vec3(q.x,q.y+1.86,0);
  float a=rnd()*2.*PI,r=sqrt(rnd())*.04;ro+=vec3(cos(a)*r,sin(a)*r,0);rd=normalize(t-ro);}
/* 果物: 中心と、種類（0 みかん、1 赤いりんご、2 青いりんご、3 レモン）と、向き */
const int NF=21;
const vec4 FR[NF]=vec4[NF](
  vec4(-2.12,1.42,-.95,1.1),vec4(-1.22,1.46,-1.0,1.5),vec4(-.34,1.44,-.95,0.2),vec4(.52,1.47,-1.0,0.6),vec4(1.36,1.43,-.95,2.3),vec4(2.16,1.42,-1.0,2.7),
  vec4(-2.14,1.24,-.1,1.7),vec4(-1.28,1.30,-.16,1.2),vec4(-.44,1.27,-.1,0.4),vec4(.42,1.30,-.14,0.1),vec4(1.28,1.26,-.1,2.1),vec4(2.12,1.24,-.12,2.5),
  vec4(-2.18,1.02,.66,1.4),vec4(-1.34,1.04,.64,1.8),vec4(-.5,1.05,.66,0.7),vec4(.33,1.04,.64,0.3),
  vec4(1.16,1.0,.72,3.17),vec4(2.06,1.0,.70,3.51),vec4(1.63,1.47,.56,3.34),vec4(-.86,1.95,-.52,1.3),vec4(.02,1.96,-.54,0.5));
mat3 turn(float s){float a=(s-.5)*.9,b=s*37.;mat3 r=mat3(1);r[0]=vec3(cos(a),sin(a),0);r[1]=vec3(-sin(a),cos(a),0);
  float c=cos(b),d=sin(b);return r*mat3(c,0,-d,0,1,0,d,0,c);}
vec3 loc(int i,vec3 p){return turn(fract(FR[i].w))*(p-FR[i].xyz);}
float apple(vec3 q){float l=length(q.xz),y=q.y*.98+.05*l*l;l*=1.-.16*clamp(-y,0.,.4);return length(vec2(l-.135,y))-.262;}
float fruit(int i,vec3 p,out float part){part=0.;vec3 q=loc(i,p);float k=floor(FR[i].w);
  if(k==0.){float d=length(q*vec3(1,1.06,1))-.395;return (d+.03*exp(-dot(q.xz,q.xz)*26.)*step(0.,q.y))*.92;}
  if(k==3.){q=q.yxz;float d=length(q*vec3(1,.80,1))-.3;return smin(min(d,1.),min(length(q-vec3(0,.375,0)),length(q+vec3(0,.375,0)))-.045,.12)*.84;}
  float d=apple(q),s=max(length(q.xz-vec2(q.y-.2,0)*.18)-.022,abs(q.y-.29)-.14);if(s<d){part=1.;return s;}return d*.86;}
vec2 map(vec3 p){
  vec2 h=vec2(p.y,1);U(p.z+3.6,2.);
  /* 木箱 */
  {vec3 q=p-vec3(0,.52,-.1);float b=box(q,vec3(2.74,.56,1.34),0.);
   if(b>.3){U(b,3.);}else{
     for(int i=0;i<2;i++){float y=float(i)*.54-.26;
       U(box(q-vec3(0,y,1.27),vec3(2.72,.225,.05),.014),3.+float(i));
       U(box(q-vec3(0,y,-1.27),vec3(2.72,.225,.05),.014),3.);
       U(box(vec3(abs(q.x)-2.67,q.y-y,q.z),vec3(.05,.225,1.22),.014),4.);}
     U(box(vec3(abs(q.x)-2.5,q.y,q.z-1.17),vec3(.12,.55,.08),.01),5.);
     U(box(q-vec3(0,-.02,0),vec3(2.6,.2,1.2),.05),6.);}}
  /* 果物 */
  {float b=box(p-vec3(0,1.35,-.15),vec3(2.7,.95,1.35),0.);if(b>.25){U(b,10.);}else for(int i=0;i<NF;i++){
    if(length(p-FR[i].xyz)>.62+h.x)continue;float t;float d=fruit(i,p,t);U(d,t>.5?9.:20.+float(i));}}
  /* 値札 */
  U(box(p-vec3(.02,.80,1.245),vec3(.92,.30,.02),.012),10.);
  /* 案内板 */
  U(box(p-vec3(-.92,3.13,-1.9),vec3(2.36,1.06,.05),.02),7.);
  U(max(box(p-vec3(-.92,3.13,-1.88),vec3(2.46,1.16,.09),.03),-box(p-vec3(-.92,3.13,-1.7),vec3(2.34,1.04,.3),0.)),8.);
  U(box(vec3(abs(p.x+.92)-1.9,p.y-1.0,p.z+2.02),vec3(.09,1.1,.07),.01),8.);
  /* 果汁のびん */
  for(int i=0;i<2;i++){vec3 q=p-vec3(2.0+float(i)*.84,0,-1.8+float(i)*.35);float r=.36*(1.-smoothstep(1.95,2.6,q.y)*.58);
    U(max(length(q.xz)-r,abs(q.y-1.5)-1.5)*.8,11.+float(i));U(cyl(q-vec3(0,3.02,0),.175,.12,.03),13.);}
  return h;}
vec3 plank(vec2 p,vec3 a,vec3 b){float w=fbm(vec2(p.x*.5,p.y*6.)),g=fbm(vec2(p.x*2.,p.y*50.));return mix(a,b,.5+.5*sin(p.y*22.+w*16.))*(.76+.42*g);}
void bump(inout vec3 n,vec3 q,float k){n=normalize(n+(vec3(ns(q.xy+q.z),ns(q.yz+q.x),ns(q.zx+q.y))-.5)*k);}
M mat(float id,vec3 p,inout vec3 n){
  if(id==1.){return mt(plank(vec2(p.x,p.z)*.6,vec3(.30,.17,.09),vec3(.43,.27,.15)),.03,.25);}
  if(id==2.){return mt(vec3(.60,.68,.56),0.,1.);}
  if(id==3.||id==4.||id==5.){vec2 q=id==5.?p.yx:abs(n.x)>.7?p.zy:p.xy;return mt(plank(q+id*3.1,vec3(.56,.37,.19),vec3(.76,.56,.33)),.02,.4);}
  if(id==6.){return mt(vec3(.16,.13,.05)*(.6+.8*ns(p.xz*vec2(14.,40.))),0.,1.);}
  if(id==7.){vec2 u=vec2((p.x+3.26)/4.68*1024.,(4.17-p.y)/2.08*456.)/1024.;return mt(texture(tx,u).rgb*.95,.02,.3);}
  if(id==8.){return mt(plank(p.xy*.7+3.,vec3(.24,.13,.065),vec3(.36,.21,.11)),.03,.2);}
  if(id==9.){return mt(vec3(.10,.055,.02),0.,1.);}
  if(id==10.){vec2 u=vec2((p.x+.9)/1.84*600.,470.+(1.1-p.y)/.6*196.)/1024.;return mt(texture(tx,u).rgb*.94,.02,.3);}
  if(id==11.||id==12.){float i=id-11.;vec3 q=p-vec3(2.0+i*.84,0,-1.8+i*.35);
    if(q.y>.75&&q.y<1.65){float e=min(q.y-.75,1.65-q.y);return mt(e<.07?vec3(.03,.27,.12):vec3(.86,.84,.76),.02,.3);}
    return mt(i<.5?vec3(.88,.30,.012):vec3(.50,.02,.05),.06,.05);}
  if(id==13.){return mt(vec3(.80,.60,.16),.3,.1);}
  if(id>=20.){int i=int(id)-20;vec3 q=loc(i,p);float k=floor(FR[i].w),s=fract(FR[i].w);
    if(k==0.){bump(n,q*36.,.08);return mt(vec3(.90,.27+.04*s,.012),.04,.13);}
    if(k==3.){bump(n,q*34.,.06);return mt(vec3(.88,.66,.03),.04,.1);}
    float a=atan(q.z,q.x),v=.5+.35*(ns(vec2(a*15.,q.y*1.2+s*9.))-.5)+.5*(ns(vec2(a*2.+s*7.,q.y*3.))-.5),t=smoothstep(.1,.34,q.y)*smoothstep(.30,.08,length(q.xz));
    if(k==1.){vec3 c=mix(vec3(.52,.012,.018),vec3(.74,.10,.03),v*v);return mt(mix(c,vec3(.55,.42,.08),t*.8),.05,.04);}
    return mt(mix(vec3(.33,.53,.05),vec3(.50,.64,.12),v),.05,.05);}
  return mt(vec3(.5),0.,1.);}
`;
