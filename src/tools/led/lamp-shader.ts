/**
 * 立体の LED と回路のシェーダ。形は距離の関数で持ち、画素ごとに視線を進めて描く。
 * 長さの単位は平面の絵（lamp-art.ts）の 100 目盛り。LED の軸が y 軸で、つばの上の面が y = 0
 */
import { FIELD } from './lamp-field';

/** 机と導線の高さ・導線の輪の中心と幅の半分・電池と抵抗器の位置 */
export const ROOM = {
  floor: -1.55,
  wire: -1.5,
  cx: -0.1,
  half: 1.42,
  batteryZ: 1.75,
  corner: 0.3,
  resistorZ: 0.86,
  radius: 0.3,
};

/** 負の数は括弧に入れる（前が引き算でも `--` にならないように） */
const num = (v: number): string => (v < 0 ? `(${v.toFixed(3)})` : v.toFixed(3));
const at = ([x, y]: readonly [number, number]): string =>
  `vec2(${((x - 210) / 100).toFixed(3)},${((300 - y) / 100).toFixed(3)})`;
/** 平面の絵の折れ線を、多角形の距離の関数にする */
function polygon(name: string, ps: readonly (readonly [number, number])[]): string {
  const edges = ps.map(
    (
      p,
      i,
    ) => `  e=${at(ps[(i + ps.length - 1) % ps.length])}-${at(p)};w=p-${at(p)};b=w-e*clamp(dot(w,e)/dot(e,e),0.,1.);d=min(d,dot(b,b));
  {bvec3 c=bvec3(w.y>=0.,w.y<e.y,e.x*w.y>e.y*w.x);if(all(c)||all(not(c)))s=-s;}`,
  );
  return `float ${name}(vec2 p){
  float d=1e9,s=1.;vec2 e,w,b;
${edges.join('\n')}
  return s*sqrt(d);
}`;
}
/** チップから足へ渡る金の線。3 次のベジエ曲線を線分に分ける */
const GOLD: readonly (readonly [number, number])[] = [
  [0, 1.14],
  [-0.04, 1.42],
  [-0.32, 1.38],
  [-0.4, 0.92],
];
function gold(t: number): string {
  const u = 1 - t,
    w = [u ** 3, 3 * u * u * t, 3 * u * t * t, t ** 3],
    sum = (axis: 0 | 1): string => GOLD.reduce((s, p, i) => s + p[axis] * w[i], 0).toFixed(3);
  return `vec3(${sum(0)},${sum(1)},0.)`;
}
const GOLD_PARTS = 7;

export const VERT = `#version 300 es
in vec2 p;
void main(){gl_Position=vec4(p,0.,1.);}`;

export const FRAG = `#version 300 es
precision highp float;precision highp sampler2D;
out vec4 o;
uniform vec2 res,jit;
uniform vec3 eye,R,T,F,lc,tint,band[4];
uniform float foc,lit,fwd,rs,dead,clr,core,fr;
uniform sampler2D fld;
const float FL=${num(ROOM.floor)};
const float CX=${num(ROOM.cx)};
const float BY=${num(ROOM.floor + ROOM.radius)};
const float BZ=${num(ROOM.batteryZ)};
const vec3 DARK=vec3(.0021,.003,.0047);

/* ---------- 形 ---------- */
${polygon('post', [
  [168, 456],
  [168, 262],
  [160, 240],
  [152, 226],
  [152, 206],
  [186, 206],
  [186, 232],
  [184, 250],
  [184, 456],
])}
${polygon('anvil', [
  [236, 456],
  [236, 270],
  [200, 236],
  [191, 202],
  [229, 202],
  [252, 240],
  [252, 456],
])}
float seg(vec3 p,vec3 a,vec3 b,float r){vec3 q=p-a,e=b-a;return length(q-e*clamp(dot(q,e)/dot(e,e),0.,1.))-r;}
float ext(float d,float z,float h){vec2 w=vec2(d,abs(z)-h);return min(max(w.x,w.y),0.)+length(max(w,0.));}
float bx(vec3 p,vec3 b){vec3 q=abs(p)-b;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.);}
float resin(vec3 p){
  float r=length(p.xz),y=p.y;
  float d=y>1.72?length(vec2(r,y-1.72))-.88:r-.88;
  vec2 w=vec2(d,-.2-y);
  d=min(max(w.x,w.y),0.)+length(max(w,0.));
  /* つば。陰極の側だけ平らに切る */
  float c=max(r-1.02,p.x-.90);
  vec2 k=vec2(c,abs(y+.11)-.09)+.02;
  float g=min(max(k.x,k.y),0.)+length(max(k,0.))-.03;
  return min(d,g);
}
float cup(vec3 p){
  float r=length(p.xz),y=p.y;
  float a=max(max((r-.235-(y-.96)*.32)*.95,y-1.22),.95-y);
  float b=max((r-.185-(y-1.03)*.42)*.92,1.03-y);
  return max(a,-b);
}
/* 樹脂の中: 1 金属・2 チップ・3 金の線 */
vec2 inner(vec3 p){
  /* 部品のない外側では、部品を包む円柱までの距離で済ませる */
  float far=max(length(p.xz)-.62,p.y-1.5);
  if(far>.05)return vec2(far,0.);
  float m=min(ext(post(p.xy),p.z,.075),ext(anvil(p.xy),p.z,.075))-.006;
  m=min(m,cup(p));
  vec2 h=vec2(m,1.);
  float c=bx(p-vec3(0.,1.085,0.),vec3(.1,.055,.1));
  if(c<h.x)h=vec2(c,2.);
  float g=1e9;
  if(p.y>.8&&p.x<.1&&abs(p.z)<max(m,.05)){
${Array.from({ length: GOLD_PARTS }, (_, i) => `    g=min(g,seg(p,${gold(i / GOLD_PARTS)},${gold((i + 1) / GOLD_PARTS)},.013));`).join('\n')}
  }
  if(g<h.x)h=vec2(g,3.);
  return h;
}
/* 机の上の角の丸い輪。電池の前だけ、端子の高さまで上がる */
float ring(vec3 p){
  vec2 q=abs(p.xz-vec2(CX,${num(ROOM.batteryZ / 2)}))-vec2(${num(ROOM.half)},${num(ROOM.batteryZ / 2)})+${num(ROOM.corner)};
  float d=length(max(q,0.))+min(max(q.x,q.y),0.)-${num(ROOM.corner)};
  float up=p.z>BZ-.5?(1.-smoothstep(.90,1.32,abs(p.x-CX)))*${num(ROOM.floor + ROOM.radius - ROOM.wire)}:0.;
  return length(vec2(d,p.y-${num(ROOM.wire)}-up))*.88;
}
/* 樹脂の外: 1 足・4 導線・5 電池・6 抵抗器・7 抵抗器の足・8 机 */
vec2 outer(vec3 p){
  vec2 h=vec2(p.y-FL,8.);
  float l=ext(max(abs(abs(p.x)-.34)-.078,max(p.y+.1,-1.53-p.y)),p.z,.075)-.004;
  if(l<h.x)h=vec2(l,1.);
  float w=ring(p);
  vec3 q=(p-vec3(${num(ROOM.cx - ROOM.half)},${num(ROOM.wire + 0.09)},${num(ROOM.resistorZ)}))/1.2;
  float gap=p.z<.4?.36-abs(p.x):-1.,cw=max(w-.05,gap);
  if(rs>.5&&p.x<-1.)cw=max(cw,.52-abs(q.z));
  if(cw<h.x)h=vec2(cw,4.);
  if(rs>.5){
    float a=abs(q.z),t=length(vec2(q.x,q.y+.09*smoothstep(.34,.5,a)))-.022;
    t=max(t,a-.55);
    if(t*1.2<h.x)h=vec2(t*1.2,7.);
    float rr=.108+.034*smoothstep(.15,.2,a)*(1.-smoothstep(.29,.36,a)*.45);
    float c=max(length(q.xy)-rr,a-.33)-.012;
    if(c*1.08<h.x)h=vec2(c*1.08,6.);
  }
  vec3 b=p-vec3(CX,BY,BZ);
  b.x*=fwd;
  float br=length(b.yz);
  vec2 k=vec2(br-${num(ROOM.radius)},abs(b.x)-.78)+.035;
  float c=min(max(k.x,k.y),0.)+length(max(k,0.))-.035;
  c=min(c,max(br-.1,abs(b.x+.82)-.06));
  c=min(c,max(br-.17,abs(b.x-.79)-.012));
  if(c<h.x)h=vec2(c,5.);
  return h;
}
/* 形の計算を何か所にも書くと、ドライバが展開して変換に何十秒もかかる。向きは繰り返しで求め、呼ぶ所も 1 つずつにする。
   ZERO はいつも 0 で、繰り返しを展開させないために使う */
#define ZERO min(int(fr),0)
#define NORMAL(f) vec3 n=vec3(0.);for(int i=ZERO;i<4;i++){vec3 e=vec3(((i+3)>>1)&1,(i>>1)&1,i&1)*2.-1.;n+=e*f(p+e*.0012);}return normalize(n)
float outerD(vec3 p){return outer(p).x;}
float innerD(vec3 p){return inner(p).x;}
vec3 nO(vec3 p){NORMAL(outerD);}
vec3 nI(vec3 p){NORMAL(innerD);}
vec3 nR(vec3 p){NORMAL(resin);}

/* ---------- 明かり ---------- */
/* まわりの景色: 暗い部屋と、左上の大きな照明・右奥の細い照明 */
float soft(vec3 d,vec3 c,vec3 u,vec3 v,vec2 s){
  float k=dot(d,c);
  if(k<=0.)return 0.;
  vec2 q=abs(vec2(dot(d,u),dot(d,v))/k)-s;
  return (1.-smoothstep(-.06,.05,q.x))*(1.-smoothstep(-.06,.05,q.y));
}
vec3 env(vec3 d){
  vec3 c=mix(vec3(.004,.006,.009),vec3(.03,.04,.052),smoothstep(-.2,1.,d.y));
  c+=vec3(.95,1.,1.05)*1.5*soft(d,normalize(vec3(-.75,.62,.5)),normalize(vec3(.55,0.,.83)),normalize(vec3(.4,.78,-.3)),vec2(.2,.55));
  c+=vec3(.6,.75,.95)*.8*soft(d,normalize(vec3(.92,.25,-.35)),normalize(vec3(.36,0.,.93)),vec3(0.,1.,0.),vec2(.07,.8));
  return c;
}
const vec3 KEY=vec3(-.52,.74,.43);
float shade(vec3 p){
  float t=.03,s=1.;
  for(int i=0;i<22;i++){
    float d=min(outer(p+KEY*t).x,max(resin(p+KEY*t),.02)+.03);
    s=min(s,9.*d/t);t+=clamp(d,.03,.25);
    if(t>3.6||s<.02)break;
  }
  return clamp(s,0.,1.);
}
/* チップの光が面に当たる明るさ */
vec3 lamp(vec3 p,vec3 n,float wrap){
  vec3 l=vec3(0.,1.15,0.)-p;
  float r2=dot(l,l);
  l/=sqrt(r2);
  return lc*lit*max((dot(n,l)+wrap)/(1.+wrap),0.)*1.5/(.6+r2);
}
vec3 metal(vec3 p,vec3 n,vec3 v,vec3 b){
  float k=max(dot(n,KEY),0.);
  return b*(env(reflect(-v,n))*.8+.05+.22*k+vec3(.10)*max(n.y,0.));
}
/* sh は照明の届く割合 */
vec3 desk(vec3 p,vec3 v,float sh){
  float r=length(p.xz-vec2(0.,.7));
  vec2 g=abs(fract(p.xz*2.+.5)-.5)/2.;
  float w=.004+.0022*length(eye-p)*.4,ln=max(1.-smoothstep(0.,w,g.x),1.-smoothstep(0.,w,g.y));
  vec3 b=vec3(.020,.027,.035)*(1.+.9*ln),n=vec3(0.,1.,0.),c=b*(.22+KEY.y*sh);
  float a=clamp(outer(p+vec3(0.,.12,0.)).x/.12,0.,1.),fres=pow(1.-max(v.y,0.),4.);
  vec3 l=lamp(p,n,0.)*(.5+.5*a);
  c=c*(.55+.45*a)+l*(.075+.05*ln)+env(reflect(-v,n))*fres*.12;
  return mix(c,DARK,smoothstep(1.5,4.6,r));
}
vec3 lookO(vec3 p,vec3 v,float id){
  vec3 n=id>7.5?vec3(0.,1.,0.):nO(p);
  float sh=id>1.5&&id<6.5||id>7.5?shade(p+n*.01):1.;
  if(id>7.5)return desk(p,v,sh);
  if(id<1.5||id>6.5)return metal(p,n,v,vec3(.72,.76,.79))*(.35+.65*smoothstep(-1.6,-.6,p.y)+.2)+lamp(p,n,.2)*.6;
  vec3 b;
  float gl=.3,k=max(dot(n,KEY),0.)*sh;
  if(id<4.5)b=(p.x<CX)==(fwd>0.)?vec3(.52,.055,.035):vec3(.030,.034,.040);
  else if(id<5.5){
    float x=(p.x-CX)*fwd;
    if(abs(x)>.775)return metal(p,n,v,vec3(.7,.73,.76))+lamp(p,n,.2)*.4;
    b=x<-.3?vec3(.62,.24,.055):vec3(.028,.032,.038);
    if(abs(x+.3)<.018)b=vec3(.75,.7,.6);
    gl=.55;
  }else{
    float z=(p.z-${num(ROOM.resistorZ)})/1.2;
    vec4 q=abs(vec4(z)-vec4(-.225,-.09,.03,.225)),w=vec4(.036,.03,.03,.036);
    b=vec3(.62,.44,.24);
    if(q.x<w.x)b=band[0];
    if(q.y<w.y)b=band[1];
    if(q.z<w.z)b=band[2];
    if(q.w<w.w)b=band[3];
  }
  float fz=.04+.96*pow(1.-max(dot(n,v),0.),5.);
  return b*(.16+.16*n.y+1.15*k)+env(reflect(-v,n))*(fz*gl*1.6+.03*gl)+lamp(p,n,.15)*(b*.9+.03);
}
vec3 lookI(vec3 p,vec3 v,float id){
  vec3 n=nI(p),l=vec3(0.,1.16,0.)-p;
  float r2=dot(l,l);
  if(id>2.5)return metal(p,n,v,vec3(1.,.72,.24))*1.6+lc*lit*.6/(.3+r2*6.);
  if(id>1.5){
    vec3 b=dead>.5?vec3(.02,.012,.008):vec3(.26,.28,.3);
    return b*(.35+.6*max(dot(n,KEY),0.))+(lc*2.6+vec3(1.4)*core)*lit*(n.y>.5?1.:.55);
  }
  float inC=smoothstep(.3,.2,length(p.xz))*step(1.,p.y),face=max(dot(n,normalize(l)),0.);
  vec3 c=metal(p,n,v,vec3(.72,.76,.79))*(1.-.35*inC);
  return c+lc*lit*(inC*1.5*(.3+.7*face)+.10/(.12+r2)*(.35+.65*face));
}
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
/* 光の表（軸からの距離と高さ）を、視線に沿って足す */
float beam(vec3 a,vec3 d,float t1,float j){
  float A=dot(d.xz,d.xz),B=dot(a.xz,d.xz),C=dot(a.xz,a.xz)-10.,D=B*B-A*C;
  if(D<0.)return 0.;
  D=sqrt(D);
  float s0=max((-B-D)/A,0.),s1=min((-B+D)/A,t1);
  if(s1<=s0)return 0.;
  float h=(s1-s0)/26.,s=0.;
  for(int i=0;i<26;i++){
    vec3 q=a+d*(s0+h*(float(i)+j));
    s+=texture(fld,vec2(length(q.xz)/${num(FIELD.radius)},(q.y+${num(FIELD.base)})/${num(FIELD.height)})).r*step(-${num(FIELD.base)},q.y);
  }
  return s*h;
}
/* 樹脂の表面から中へ入った視線の色。裏の面で 1 回まで跳ね返る。
   後ろへ抜けたら、抜けた所と向きを p・d に、後ろの景色に掛ける割合を w に入れる（抜けなければ w は 0） */
vec3 through(inout vec3 p,inout vec3 d,out vec3 w){
  vec3 n=nR(p);
  float c0=max(dot(n,-d),0.),fz=.04+.96*pow(1.-c0,5.),len=0.,s=.01;
  vec3 refl=env(reflect(d,n))*fz*1.5+vec3(.5,.56,.62)*pow(1.-c0,3.)*.10;
  vec3 a=refract(d,n,1./1.33),q=p+a*.01,deep=vec3(0.);
  float up=smoothstep(-.3,1.3,p.y);
  bool hit=false,gone=false;
  for(int k=0;k<2&&!hit;k++){
    for(int i=0;i<60;i++){
      vec2 g=inner(q);
      float e=-resin(q);
      if(g.x<.0012){deep=lookI(q,-a,g.y);hit=true;break;}
      if(e<.0015&&s>.03)break;
      float m=max(min(g.x,e)*.95,.0012);
      q+=a*m;s+=m;
    }
    len+=s;
    if(hit)break;
    vec3 m=-nR(q),b=refract(a,m,1.33);
    if(dot(b,b)>.5){p=q-m*.01;d=b;hit=gone=true;}
    else{a=reflect(a,m);q+=a*.012;s=.01;}
  }
  if(!hit)deep=env(a)*.5;
  vec3 tr=mix(vec3(1.),tint,(1.-clr)*.42*clamp(len*.8,0.,1.));
  w=gone?tr*(1.-fz)*.85:vec3(0.);
  return deep*tr*(1.-fz)+refl+tint*(1.-clr)*.012*len
    +lc*lit*(.05+.16*up)*(.35+.65*len*.6)+lc*lit*pow(1.-c0,2.5)*.28*up;
}
void main(){
  vec2 u=(gl_FragCoord.xy+jit-.5*res)/res.y*2.;
  vec3 d=normalize(R*u.x+T*u.y-F*foc),col=vec3(0.),p=eye,v=d,w=vec3(1.);
  float j=hash(gl_FragCoord.xy+fr*17.3),end=60.;
  /* 0 回目は目からの視線、1 回目は樹脂の後ろへ抜けた視線 */
  for(int k=ZERO;k<2;k++){
    /* 物はすべて箱の中にある。箱に当たらない視線と、通り抜けた視線は、机との交点だけを調べる */
    vec3 a=(vec3(-1.72,FL,-1.12)-p)/v,b=(vec3(1.52,2.68,2.14)-p)/v,lo=min(a,b),hi=max(a,b);
    float t=max(max(lo.x,lo.y),max(lo.z,0.)),far=min(hi.x,min(hi.y,hi.z)),ground=v.y<0.?(FL-p.y)/v.y:1e9,id=0.;
    for(int i=0;i<110&&t<far;i++){
      vec3 q=p+v*t;
      vec2 h=outer(q);
      float r=k==0?resin(q):1e9;
      if(r<.0015){id=9.;break;}
      if(h.x<.0012*(1.+t*.1)){id=h.y;break;}
      t+=min(h.x,r)*.96;
    }
    if(id<.5&&ground<40.){id=8.;t=ground;}
    if(k==0&&id>.5)end=id>8.5?t+2.:t;
    p+=v*t;
    if(id>8.5){
      col=through(p,v,w);
      if(w.x+w.y+w.z<=0.)break;
    }else{
      col+=w*(id<.5?DARK+(k==0?vec3(0.):env(v)*.25):lookO(p,-v,id));
      break;
    }
  }
  col+=lc*lit*1.45*beam(eye,d,end,j);
  /* チップのまわりのにじみ */
  vec3 e=vec3(0.,1.13,0.)-eye;
  float z=-dot(e,F),q=length(u-vec2(dot(e,R),dot(e,T))/z*foc)*z/foc;
  col+=lc*lit*(.5*exp(-q*q/.03)+.16*exp(-q*1.9))+vec3(1.)*core*lit*(1.1*exp(-q*q/.010)+.16*exp(-q*q/.05));
  col=col/(1.+.35*col);
  col=pow(max(col,0.),vec3(.4545));
  o=vec4(col+(j-.5)/255.,1.);
}`;
