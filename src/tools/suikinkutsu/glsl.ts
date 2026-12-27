/** 庭と地下の図のシェーダ。長さは cm、x は右、y は上、z は手前。z = 0 で切った面を見せる */
import { BED, CUP, FLOW_N, SHEET } from './camera';
import { BEADS } from './drops';

/** GLSL の float の書き方にする。整数の値でも小数点を付ける */
const fl = (v: number): string => v.toFixed(3);

const COMMON = `#version 300 es
precision highp float;
uniform vec2 res;uniform vec3 eye,fw,rt,up;uniform float foc;
uniform sampler2D prof;uniform float HJ,Y0,WL;uniform vec2 pl[36];
const float TH=1.3,CEIL=-8.5;
float h1(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);}
vec2 h2(vec2 p){float n=h1(p);return vec2(n,h1(p+n*17.3+3.1));}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=0.,w=.5;for(int i=0;i<4;i++){a+=w*ns(p);p=p*2.03+7.1;w*=.5;}return a;}
float R(float y){float t=clamp(y/HJ,0.,1.)*127.;int i=int(t);return mix(texelFetch(prof,ivec2(i,0),0).r,texelFetch(prof,ivec2(min(i+1,127),0),0).r,t-float(i));}
/* かめの内側までの距離（中が負） */
float cav(float r,float y){float q=y-Y0,a=R(q-.25),b=R(q+.25),s=(b-a)/.5;return max((r-(a+b)*.5)/sqrt(1.+s*s),q-HJ);}
vec3 ray(vec2 f){vec2 p=(f-.5*res)/(.5*res.y);return normalize(fw*foc+rt*p.x+up*p.y);}
/* 柄杓。lad は合の位置と傾き。x は柄と逆の向きへ傾ける */
uniform vec4 lad;uniform int hasLad;
vec3 ladLocal(vec3 p){p-=lad.xyz;float y=-${fl(CUP.yaw)};p.xz=vec2(cos(y)*p.x+sin(y)*p.z,-sin(y)*p.x+cos(y)*p.z);float c=cos(lad.w),s=sin(lad.w);p.yz=vec2(c*p.y+s*p.z,-s*p.y+c*p.z);return p;}
vec2 ladle(vec3 q){vec2 a=vec2(clamp(q.x,3.4,40.),0.);float han=length(q-vec3(a.x,.25+(a.x-3.4)*.012,0.))-.62;
  float cup=max(length(q.xz)-${fl(CUP.outer)},abs(q.y)-${fl(CUP.half)});cup=max(cup,-max(length(q.xz)-${fl(CUP.inner)},-q.y-${fl(CUP.floor)}));return han<cup?vec2(han,6.):vec2(cup,7.);}
float bowl(vec2 q){return -5.5*(1.-smoothstep(2.6,15.5,length(q*vec2(1.,1.15))));}
`;
/** 画面全体の三角形 */
export const VS = `#version 300 es
layout(location=0) in vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;

/** 動かない部分: 庭・地面を切った面・かめの内側 */
export const STATIC = `${COMMON}
out vec4 o;
const vec3 SUN=normalize(vec3(-.55,.78,.42));
/* 3x3 の丸い石の並び: 縁までの近さ・石の番号・石の中の位置 */
vec4 stones(vec2 p){vec2 g=floor(p),f=fract(p);float a=9.,b=9.;vec2 id=vec2(0),c=vec2(0);
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 q=vec2(i,j),k=h2(g+q),r=q+.5+(k-.5)*.72-f;float d=dot(r,r);if(d<a){b=a;a=d;id=g+q;c=r;}else if(d<b)b=d;}
  return vec4(sqrt(b)-sqrt(a),h1(id+.7),c);}
vec3 rock(float k,vec2 p){vec3 c=mix(vec3(.33,.345,.34),vec3(.50,.475,.43),k);c=mix(c,vec3(.27,.31,.33),step(.72,fract(k*7.3))*.7);return c*(.78+.44*fbm(p*1.7));}
/* 石の並びの面。so はすき間の土の色 */
vec3 pave(vec2 p,float s,vec3 so){vec4 v=stones(p/s);float e=smoothstep(.05,.24,v.x);vec2 n=v.zw*1.25;
  vec3 N=normalize(vec3(-n.x,-n.y,.62));float l=.34+.78*max(0.,dot(N,normalize(vec3(-.5,.7,.6))));
  return mix(so*.55,rock(v.y,p)*l*1.28,e);}
/* かめの内側の線までの、面の上での距離（中が負） */
float edge(vec2 p){float d=1e9;vec2 q=vec2(abs(p.x),p.y-Y0);for(int i=0;i<35;i++){vec2 a=pl[i],b=pl[i+1]-a,c=q-a;d=min(d,length(c-b*clamp(dot(c,b)/max(dot(b,b),1e-6),0.,1.)));}
  return cav(q.x,p.y)<0.&&q.y>0.?-d:d;}
/* 切った面の色 */
vec3 cut(vec2 p){
  float g=bowl(vec2(p.x,0.)),dep=g-p.y;
  float wob=(fbm(p*.12+3.)-.5)*7.;
  vec3 dark=vec3(.085,.062,.044),mid=vec3(.185,.125,.082),low=vec3(.235,.17,.112);
  vec3 so=mix(dark,mid,smoothstep(3.,11.,dep+wob*.6));so=mix(so,low,smoothstep(20.,44.,dep+wob));
  float gr=ns(p*3.1)*.5+ns(p*7.7)*.5;so*=.72+.5*gr;so*=.86+.3*fbm(p*vec2(.05,.16)+2.);
  vec4 pb=stones(p*vec2(.34,.4)+9.);float pk=step(.74,pb.y)*(.5+.5*h1(floor(p*.08)))*smoothstep(.16,.02,length(pb.zw)-.12)*smoothstep(5.,10.,dep);
  so=mix(so,rock(pb.y,p)*(.75+.5*clamp(-dot(pb.zw,vec2(-.5,.8))*3.,-1.,1.)),pk);
  float cv=edge(p),out0=cv-TH;
  /* かめのまわりの割り石 */
  float ring=smoothstep(7.4,6.6,out0+(fbm(p*.25)-.5)*3.)*step(Y0-1.,p.y);
  vec3 c=mix(so,pave(p,4.1,vec3(.12,.09,.07)),ring);
  /* 底の下: 粘土・砂利・栗石 */
  float yb=p.y-Y0,bw=smoothstep(R(0.)+21.6,R(0.)+20.4,abs(p.x)-yb*.35+(fbm(p*.3+8.)-.5)*5.);
  if(yb<-0.&&bw>0.){vec3 k=mix(vec3(.46,.43,.38),vec3(.40,.37,.33),ns(p*2.))*(.86+.2*gr);
    if(yb<-3.4)k=pave(p+31.,1.9,vec3(.2,.17,.13));if(yb<-8.4)k=pave(p+5.,5.4,vec3(.13,.1,.075));
    c=mix(c,k,bw*smoothstep(-19.,-18.4,yb+(fbm(p*.3+2.)-.5)*4.));}
  /* 目地: かめの底の縁を受ける粘土 */
  if(yb<0.&&yb>-3.4&&abs(p.x)<R(0.)+5.)c=mix(vec3(.47,.44,.385),vec3(.40,.37,.33),ns(p*2.))*(.86+.2*gr);
  /* 穴のまわりの漆喰 */
  if(p.y>CEIL&&abs(p.x)<4.6+dep*.35&&cv>0.){c=mix(vec3(.50,.48,.44),vec3(.60,.575,.53),ns(p*1.7))*(.84+.22*gr);}
  /* かめの切り口 */
  if(cv>0.&&out0<0.&&p.y>Y0){float e=cv/TH;c=mix(vec3(.66,.36,.215),vec3(.73,.44,.28),ns(p*5.))*(.93+.15*gr);
    c=mix(c,vec3(.29,.145,.085),smoothstep(.17,.04,e)+smoothstep(.83,.96,e));}
  c*=mix(1.,.66,smoothstep(1.8,0.,out0)*step(0.,out0)*step(Y0,p.y));
  /* あふれた水を逃がす管。口の下の縁の高さが、水の深さを決める */
  {float x=-p.x-R(WL-Y0)+.15,yc=WL+.85-max(0.,x-3.)*.12,d=abs(p.y-yc);if(x>0.&&d<1.9&&(x>TH*1.1||d<1.3)){float in1=smoothstep(1.3,1.15,d);
    c=mix(vec3(.62,.37,.24)*(1.1-.25*d),vec3(.055,.05,.045),in1);
    if(p.y<yc-.8&&in1>.5)c=vec3(.10,.30,.33)+.16*smoothstep(.22,.0,yc-.8-p.y);}}
  /* 上の端の苔と影 */
  {float mo=1.5+1.1*fbm(p*.9);if(dep<mo&&abs(p.x)>14.)c=mix(vec3(.075,.125,.035),vec3(.19,.27,.075),ns(p*vec2(5.,2.)))*(.7+.5*gr);}
  if(abs(p.x)<1.25&&p.y>CEIL-.2){float k=p.x/1.25;c=vec3(.13,.095,.07)*(.35+.65*sqrt(1.-k*k))*mix(.55,1.5,smoothstep(CEIL+4.,CEIL,p.y));}
  return c;}
/* 地上の物 */
const int NS=11;
float gid;
float map(vec3 p){
  float w=ns(p.xz*.42+p.y*.31)*.9+ns(p.xy*.95+p.z*.7)*.45-.65;
  float d=(p.y-bowl(p.xz)-(fbm(p.xz*.09)-.5)*3.2*smoothstep(14.,30.,length(p.xz)))*.75;gid=1.;
  for(int i=0;i<NS;i++){
    vec3 c,r;
    if(i==0){c=vec3(-41.,1.,-19.);r=vec3(17.,3.6,12.);}else if(i==1){c=vec3(-19.,.6,-37.);r=vec3(10.5,5.,8.);}
    else if(i==2){c=vec3(66.,1.,-36.);r=vec3(13.,8.,11.);}else if(i==3){c=vec3(-74.,0.,-44.);r=vec3(15.,3.,12.);}
    else if(i==4){c=vec3(5.,-1.2,-20.);r=vec3(6.6,3.6,4.4);}else if(i==5){c=vec3(-11.5,-1.,-15.5);r=vec3(5.2,3.2,4.);}
    else if(i==6){c=vec3(-17.4,-.6,-6.4);r=vec3(4.2,3.,4.6);}else if(i==7){c=vec3(18.2,-.8,-7.);r=vec3(4.,2.7,4.8);}
    else if(i==8){c=vec3(-2.9,-4.1,-4.6);r=vec3(3.,2.,2.5);}else if(i==9){c=vec3(2.6,-4.2,-5.);r=vec3(2.6,1.8,2.3);}
    else{c=vec3(0.,-1.8,-6.);r=vec3(2.6,1.7,2.2);}
    vec3 q=p-c;float k0=length(q/r),k1=length(q/(r*r)),e=k0*(k0-1.)/k1+w*min(1.,r.x*.09);
    if(e<d){d=e;gid=2.+float(i)*.01;}
  }
  /* 手水鉢 */
  vec3 q=p-vec3(35.,0.,-30.);float rr=length(q.xz*vec2(.96,1.05)),bod=length(vec2(max(rr-9.6-1.6*sin(clamp(q.y,0.,18.)*.17),0.),max(abs(q.y-8.4)-6.6,0.)))-3.4+w*.55;
  float hol=length(vec2(rr,(q.y-20.)*.9))-9.4;bod=max(bod,-hol);if(bod<d){d=bod;gid=3.;}
  float wat=max(rr-10.,abs(q.y-15.4)-.1);if(wat<d){d=wat;gid=4.;}
  /* 筧と柄杓 */
  vec3 a=vec3(66.,28.,-41.),b=vec3(41.,25.,-32.),pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);
  float L=length(ba)*h,nd=.32*smoothstep(.7,0.,abs(mod(L,13.)-6.));float bam=max(length(pa-ba*h)-1.9-nd,-(length(pa-ba*h)-1.35)*step(.9,h));{float po=max(length(p.xz-vec2(64.,-40.4))-2.7-.35*smoothstep(.6,0.,abs(mod(p.y,12.)-7.)),abs(p.y-15.)-16.);bam=min(bam,po);}if(bam<d){d=bam;gid=5.;}
  {float st=max(length(p.xz-vec2(40.3-(25.-p.y)*.06,-31.8))-.38,abs(p.y-20.)-4.6);if(st<d){d=st;gid=8.;}}
  if(hasLad==1){vec2 l=ladle(ladLocal(p));if(l.x<d){d=l.x;gid=l.y;}}
  return d;}
vec3 fence(vec3 ro,vec3 rd){float t=(-108.-ro.z)/rd.z;vec3 p=ro+rd*t;float x=p.x/5.6,i=floor(x),f=fract(x)-.5;
  float k=sqrt(max(0.,1.-f*f*4.));vec3 c=mix(vec3(.34,.33,.18),vec3(.44,.38,.22),h1(vec2(i,3.)))*(.35+.6*k+.15*f);
  c*=.86+.14*step(.35,abs(fract(p.y/22.+h1(vec2(i,1.)))-.02)*9.);
  for(int j=0;j<2;j++){float y=p.y-14.-float(j)*30.;if(abs(y)<2.1)c=vec3(.40,.33,.19)*(.45+.6*sqrt(max(0.,1.-y*y/4.41)));if(abs(y)<2.4&&abs(f)<.09)c=vec3(.09,.075,.06);}
  float top=56.+2.*h1(vec2(i,9.));if(p.y>top){float l=fbm(p.xy*.09),m=fbm(p.xy*.33+4.);c=mix(vec3(.045,.085,.045),vec3(.20,.32,.13),l*m*1.7);}
  float dap=smoothstep(.42,.7,fbm(p.xy*.035+2.));return c*mix(vec3(.16,.19,.17),vec3(.52,.50,.38),dap)*smoothstep(-8.,30.,p.y);}
void main(){
  vec3 ro=eye,rd=ray(gl_FragCoord.xy);float t0=-ro.z/rd.z;vec3 F=ro+rd*t0,col;
  float cv=cav(length(F.xz),F.y);bool hole=abs(F.x)<1.25&&F.y>CEIL-.6&&F.y<bowl(F.xz);
  if(cv<0.&&F.y>Y0){
    /* かめの中 */
    float t=t0,d;vec3 p=F;bool fl=false;
    for(int i=0;i<56;i++){p=ro+rd*t;float a=-cav(length(p.xz),p.y),b=p.y-Y0;d=min(a,b);fl=b<a;if(d<.03)break;t+=max(d*.8,.03);}
    float r=length(p.xz),e=.12;
    vec2 g=normalize(vec2(cav(r+e,p.y)-cav(r-e,p.y),cav(r,p.y+e)-cav(r,p.y-e))+1e-5);
    vec3 n=fl?vec3(0,1,0):-vec3(p.x/max(r,.01)*g.x,g.y,p.z/max(r,.01)*g.x);
    float ang=atan(p.x,-p.z);
    if(!fl){n=normalize(n+vec3(0,(ns(vec2(p.y*1.5+.6*sin(ang*1.3),2.))-.5)*.13,0));
      vec2 cu=vec2(ang*R(p.y-Y0),p.y);float v=fbm(cu*.16);col=mix(vec3(.42,.235,.155),vec3(.60,.375,.25),v);
      col=mix(col,vec3(.36,.19,.125),smoothstep(.60,.76,fbm(cu*.11+6.))*.55);
      col*=.88+.24*ns(cu*3.3);}
    else col=mix(vec3(.46,.43,.38),vec3(.40,.37,.33),ns(p.xz*2.))*(.8+.3*fbm(p.xz*.3));
    float fr=max(0.,dot(n,normalize(vec3(-.35,.35,.95)))),top=max(0.,dot(n,normalize(vec3(0.,CEIL,0.)-p)));
    float dp=length(vec3(0.,CEIL,0.)-p);
    col*=.62*(.16+.80*fr*mix(.42,1.,smoothstep(-R(0.)*1.05,0.,p.z)))+vec3(.75,.85,.9)*top*150./(60.+dp*dp);
    /* 天井の穴 */
    if(length(p.xz)<1.25&&p.y>CEIL-1.)col=vec3(.62,.70,.72);
    if(r>.0&&p.y>CEIL-1.2&&length(p.xz)<1.9)col*=.6;
  }else if(F.y<bowl(F.xz)||hole){
    col=cut(F.xy);
    vec2 e=vec2(.22,0);
    col*=1.02-.2*smoothstep(0.,60.,-F.y);
  }else{
    float t=t0,d=0.;vec3 p=F;bool hit=false;
    for(int i=0;i<150;i++){p=ro+rd*t;d=map(p);if(d<.035){hit=true;break;}t+=d*.82;if(p.z<-108.)break;}
    if(!hit)col=fence(ro,rd);
    else{
      float id=gid,ao=0.,sh=1.,m0=map(p);vec3 n=vec3(0);
      for(int i=0;i<4;i++){vec3 e=.5773*(2.*vec3((((i+3)>>1)&1),((i>>1)&1),(i&1))-1.);n+=e*map(p+e*.09);}n=normalize(n);
      for(int i=1;i<5;i++){float h=.7*float(i);ao+=(h-map(p+n*h))/pow(1.6,float(i));}ao=clamp(1.-ao*.42,0.,1.);
      float s=.6;for(int i=0;i<26;i++){float h=map(p+n*.1+SUN*s);sh=min(sh,9.*h/s);s+=clamp(h,.4,5.);if(h<.01||s>70.)break;}sh=clamp(sh,0.,1.);
      float gl=0.;vec3 v=-rd;
      if(id<1.5){float rh=length(p.xz*vec2(1.,1.15));float mo=smoothstep(14.,18.,rh+4.*(ns(p.xz*.5)-.5));
        vec4 g=stones(p.xz/2.1);vec3 gc=rock(g.y,p.xz)*.62;gc=mix(vec3(.10,.09,.08),gc,smoothstep(.03,.2,g.x));vec3 gn=normalize(vec3(-g.z*1.3,.75,-g.w*1.3));
        float m1=ns(p.xz*2.7),m2=fbm(p.xz*.13);vec3 mc=mix(vec3(.055,.095,.025),vec3(.20,.275,.07),m1*.55+m2*.55);mc*=.7+.5*ns(p.xz*8.);
        col=mix(gc,mc,mo);n=normalize(n+gn*(1.-mo)*1.4+vec3(ns(p.xz*4.)-.5,0.,ns(p.zx*4.)-.5)*.9*mo);gl=(1.-mo)*.35;}
      else if(id<2.9){vec2 u=p.xz+p.y*.7;col=mix(vec3(.20,.21,.205),vec3(.36,.345,.31),fbm(u*.22+id*90.))*(.68+.6*fbm(u*1.3));
        float ms=smoothstep(.5,.72,fbm(p.xz*.2+id*50.))*smoothstep(.25,.8,n.y);col=mix(col,vec3(.12,.18,.05)*(.7+.6*ns(p.xz*6.)),ms*.8);if(id>2.075){col*=.72;gl=.5;}}
      else if(id<3.5){vec2 u=p.xz+p.yx*.6;col=mix(vec3(.23,.235,.225),vec3(.40,.385,.35),fbm(u*.3))*(.66+.64*fbm(u*1.6));
        float ms=smoothstep(9.,1.,p.y+6.*fbm(p.xz*.4));col=mix(col,vec3(.11,.17,.045)*(.6+.7*ns(u*5.)),ms*.75);if(p.y>12.&&length(p.xz-vec2(35.,-30.))<9.4){col*=.55;gl=.4;}}
      else if(id<4.5){vec2 q=p.xz-vec2(39.,-31.8);float d2=length(q);n=normalize(vec3(sin(d2*2.2)*q.x/d2*.10,1.,sin(d2*2.2)*q.y/d2*.10));
        vec3 r=reflect(rd,n);col=mix(vec3(.05,.085,.075),vec3(.42,.52,.50),pow(1.-max(0.,dot(n,v)),2.)*1.3+.12*ns(p.xz*.4));gl=1.;}
      else if(id<5.5){col=mix(vec3(.23,.235,.085),vec3(.34,.27,.12),ns(vec2(p.x*.12,p.y*2.+p.z)));gl=.35;}
      else if(id>7.5){col=vec3(.55,.68,.70);gl=1.;}
      else{col=mix(vec3(.37,.22,.105),vec3(.46,.30,.155),ns(vec2(p.x*.4,p.y*5.)));gl=.1;}
      float dap=mix(.42,1.,smoothstep(.36,.56,fbm(p.xz*.045+11.)));float nl=dap*max(0.,dot(n,SUN)),sp=pow(max(0.,dot(n,normalize(SUN+v))),40.)*gl;
      col*=nl*sh*vec3(2.5,2.2,1.65)+ao*mix(vec3(.14,.15,.11),vec3(.50,.62,.66),.5+.5*n.y);
      col+=sp*sh*.6;
      col=mix(col,vec3(.05,.07,.045),smoothstep(-55.,-112.,p.z)*.6);
      /* 切り口に近い所を明るくして、面の境を見せる */
      col*=1.+.16*smoothstep(1.2,0.,-p.z);
    }
  }
  {vec2 v=gl_FragCoord.xy/res-.5;col*=1.-.55*dot(v,v);}col=col/(1.+.16*col);o=vec4(pow(col,vec3(.4545)),1.);
}`;

/** 動く部分: 水・しずく・注ぐ柄杓・地上へ出る音。base に動かない部分の絵を渡す */
export const WATER = `${COMMON}
uniform sampler2D base;uniform float time;uniform float sig[64];uniform float sigK;uniform int pour;uniform vec3 stream;uniform float flow[${FLOW_N}];uniform vec4 hits[4];uniform vec4 drops[${BEADS}];
out vec4 o;
/* 波の高さと傾き */
vec2 wave(float r){vec2 a=vec2(0);for(int i=0;i<4;i++){float t=hits[i].x;if(t<0.||t>5.)continue;float c=19.,x=r-c*t,k=1.55;
   float w=exp(-t*1.5)*exp(-x*x/(18.+t*50.))*hits[i].y/(1.+r*.06),s=k*x;a+=w*vec2(cos(s),-k*sin(s));}return a;}
void main(){
  vec2 uv=gl_FragCoord.xy/res;vec3 ro=eye,rd=ray(gl_FragCoord.xy);float t0=-ro.z/rd.z;vec3 F=ro+rd*t0;vec3 c=texture(base,uv).rgb;
  float cv=cav(abs(F.x),F.y);
  if(cv<0.&&F.y>Y0){
    vec2 wf=wave(abs(F.x));float yl=WL+wf.x*.42;
    if(F.y<yl){
      vec2 q=uv+vec2(wf.y*.004*sign(F.x),.012*(yl-F.y)/max(1.,WL-Y0));vec3 b=texture(base,q).rgb;float dep=(yl-F.y);
      c=mix(b*vec3(.55,.86,.90),vec3(.10,.36,.42),.42+.02*dep);c+=vec3(.16,.26,.27)*exp(-dep*1.1);
    }else{
      float t=(WL-ro.y)/rd.y;vec3 W=ro+rd*t;float r=length(W.xz);
      if(rd.y<0.&&t>t0&&cav(r,WL)<0.){
        vec2 w=wave(r);vec3 n=normalize(vec3(-w.y*W.x/max(r,.1),2.6,-w.y*W.z/max(r,.1)));
        vec3 b=texture(base,uv+n.xz*.025).rgb;float f=pow(1.-max(0.,dot(n,-rd)),3.);vec3 rr=reflect(rd,n);
        vec3 en=mix(vec3(.30,.17,.11),vec3(.60,.66,.66),smoothstep(.80,.99,dot(rr,normalize(vec3(0.,CEIL,0.)-W))));
        c=mix(b*vec3(.55,.86,.90),vec3(.12,.40,.46),.42);c=mix(c,en,clamp(.10+f*.85,0.,.8));
        c+=vec3(.8,.95,1.)*pow(max(0.,dot(rr,normalize(vec3(-.3,.75,.35)))),50.)*.5+vec3(.35,.45,.45)*clamp(w.y*W.x/max(r,.1)*.35,0.,1.);
      }
    }
    float px=t0/(foc*res.y*.5);c=mix(c,vec3(.80,.95,.96),smoothstep(px*2.4,px*.8,abs(F.y-yl))*.8);
  }
  /* 穴に下がるしずくと、落ちていくしずく */
  for(int i=0;i<${BEADS};i++){vec4 d=drops[i];if(d.w<=0.)continue;vec3 C=d.xyz,oc=(ro-C)/vec3(1.,1.+d.w*0.+.25*step(.5,float(i==2)),1.),dd=rd/vec3(1.,1.+.25*step(.5,float(i==2)),1.);
    float A=dot(dd,dd),B=dot(oc,dd),q=B*B-A*(dot(oc,oc)-d.w*d.w);if(q<0.)continue;vec3 P=oc+dd*(-B-sqrt(q))/A,n=normalize(P);
    float f=1.-max(0.,dot(n,-rd));vec3 k=mix(vec3(.30,.55,.60),vec3(.80,.94,.95),smoothstep(.35,-.7,n.y));k=mix(k,vec3(.08,.20,.23),smoothstep(.55,1.,f)*.75);
    k+=smoothstep(.90,.97,dot(n,normalize(vec3(-.4,.62,.65))));c=k;}
  /* 注ぐ柄杓と、流れ落ちる水 */
  if(pour==1){
    float t=(eye.z-lad.z-44.)/max(.2,-rd.z)*0.+length(eye-lad.xyz)-46.,d=9.;vec3 p;vec2 l;bool hit=false;
    for(int i=0;i<60;i++){p=ro+rd*t;l=ladle(ladLocal(p));if(l.x<.03){hit=true;break;}t+=l.x*.9;if(t>length(eye-lad.xyz)+46.)break;}
    if(hit){vec3 q=ladLocal(p),n;vec2 e=vec2(.05,0);n=normalize(vec3(ladle(q+e.xyy).x,ladle(q+e.yxy).x,ladle(q+e.yyx).x)-l.x);
      float cc=cos(lad.w),s=sin(lad.w);n.yz=vec2(cc*n.y-s*n.z,s*n.y+cc*n.z);
      vec3 k=mix(vec3(.37,.22,.105),vec3(.46,.30,.155),ns(l.y>6.5?vec2(atan(q.x,q.z)*9.,q.y*.5):vec2(q.x*.4,q.y*5.)));
      k*=max(0.,dot(n,normalize(vec3(-.55,.78,.42))))*vec3(2.3,2.05,1.6)+mix(vec3(.14,.15,.11),vec3(.50,.62,.66),.5+.5*n.y);
      c=pow(k/(1.+.16*k),vec3(.4545));}
    /* 縁を越えた水は柄杓より手前を落ちるので、柄杓の上に重ねる */
    {float tz=(stream.z-ro.z)/rd.z;vec3 q=ro+rd*tz;float y=q.y,top=stream.y,bot=${fl(BED)},f=clamp((top-y)/(top-bot),0.,1.);
      /* k は、この高さの水が縁を離れてからの時間の割合。w は離れたときの太さ */
      float k=sqrt(f),i=k*${fl(FLOW_N - 1)},w=mix(flow[int(i)],flow[min(int(i)+1,${FLOW_N - 1})],fract(i)),end=flow[${FLOW_N - 1}];
      float x0=stream.x*(1.-k),wd=w*mix(${fl(SHEET)},.7,pow(f,.35))*(1.+(.16*sin(y*1.7+time*26.)+.12*sin(y*3.1+time*41.))*smoothstep(.6,4.,top-y)*(2.4-1.4*smoothstep(.55,.95,w)));
      float hd=smoothstep(top+.1,top-.6,y)*smoothstep(bot-1.,bot+.4,y),s=(q.x-x0)/max(wd,.001);
      if(wd>.05&&abs(s)<1.){float z=sqrt(1.-s*s);vec3 g=mix(vec3(.45,.62,.64),vec3(.86,.95,.95),smoothstep(.2,.9,z))+.35*smoothstep(.12,.0,abs(s+.35));c=mix(c,g,hd*(mix(.62,.42,smoothstep(0.,2.2,top-y))+.3*(1.-z)));}
      float dr=length((q.xy-vec2(x0,-3.4))*vec2(1.,2.2));if(f>=.9)c=mix(c,vec3(.88,.95,.95),smoothstep(4.2,.6,dr+1.6*ns(vec2(q.x*2.,time*22.)))*.6*min(end,1.));}
  }
  /* 穴から地上へ出る音 */
  if(sigK>0.&&F.y>bowl(vec2(F.x,0.))){float d=length(vec2(F.x,F.y+4.));float x=clamp(d/100.,0.,.999)*63.;int i=int(x);float s=mix(sig[i],sig[min(i+1,63)],x-float(i))*sigK/(1.+d*.022);
    float m=1.-exp(-abs(s));c=mix(c,s>0.?vec3(1.,.66,.26):vec3(.30,.66,1.),m*.34*smoothstep(1.,6.,d)*smoothstep(100.,60.,d));}
  o=vec4(c,1.);
}`;

/** かめの中の空気の圧力。三角形の点ごとの値 a を色にする */
export const FIELD_VS = `#version 300 es
layout(location=0) in vec2 q;layout(location=1) in float a;uniform vec3 eye,fw,rt,up;uniform float foc;uniform vec2 res;uniform float side,wl;out float v;
void main(){vec3 d=vec3(q.x*side,wl+q.y,0.)-eye;float z=dot(d,fw);gl_Position=vec4(dot(d,rt)*foc*res.y/res.x,dot(d,up)*foc,0.,z);v=a;}`;
export const FIELD_FS = `#version 300 es
precision highp float;in float v;uniform float amp;out vec4 o;
void main(){float x=v*amp,m=1.-exp(-abs(x)*1.25);vec3 c=x>0.?mix(vec3(.98,.55,.16),vec3(1.,.86,.50),m*m):mix(vec3(.12,.47,.86),vec3(.52,.86,1.),m*m);
  o=vec4(c,1.)*m*.74;}`;
