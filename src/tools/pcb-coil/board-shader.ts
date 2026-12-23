/** 基板の図のシェーダの共通部: うずまきまでの距離、配線・板・ビアとの交差、明るさ */
export const VERT = `#version 300 es
in vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;

export const HEAD = `#version 300 es
precision highp float;precision highp int;
layout(location=0) out vec4 oCol;layout(location=1) out vec4 oFlow;
uniform float uK,uN,uA0,uP,uHw,uLen,uVr,uTr,uHc,uB,uFilm,uBot,uSc,uMid,uDotR,uDotP;
uniform int uNL,uNV,uAA;
uniform vec4 uM[6];uniform vec2 uFl[6];uniform vec4 uLk[12];uniform float uLs[12];
uniform vec4 uVia[5];uniform vec3 uTm[2];uniform float uZ[6];uniform float uTh[6];
uniform vec4 uCam;uniform vec2 uRes;
const float PI=3.14159265;
const vec3 CU=vec3(.93,.50,.24),GOLD=vec3(1.,.74,.32),FR=vec3(.83,.82,.58),MASK=vec3(.018,.235,.115),MASKCU=vec3(.12,.53,.25);
/* 光は画面の左手前の上から当てる */
const vec3 LK=vec3(-.46,-.34,.82);
float sq(float x){return x*x;}
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}

/* うずまきの中心線までの距離と、外側の端からの道のり */
vec2 spiral(vec2 p){
  if(uK<.5){
    float r=length(p),th=mod(PI/2.-atan(p.y,p.x),2.*PI)/(2.*PI),t=clamp(floor((uA0-r)/uP-th+.5),0.,uN-1.),T=t+th;
    float d=abs(r-uA0+uP*T),s=2.*PI*(uA0*T-uP*T*T*.5);
    float e0=length(p-vec2(0,uA0)),e1=length(p-vec2(0,uA0-uP*uN));
    if(e0<d)return vec2(e0,0.);
    if(e1<d)return vec2(e1,uLen);
    return vec2(d,s);
  }
  float st=2.*PI/uK,c=cos(st),sn=sin(st),mm=floor((PI/2.-atan(p.y,p.x))/st+.5),q=2.*(1.-c)/sn;
  vec2 b=vec2(1e3,0.);
  for(int e=-1;e<=1;e++){
    float m=mod(mm+float(e),uK),g=PI/2.-m*st;
    vec2 n=vec2(cos(g),sin(g)),u=vec2(n.y,-n.x);
    float d=dot(p,n),v=dot(p,u),t=clamp(floor((uA0-d)/uP+.5),0.,uN-1.),o=uA0-t*uP;
    float o1=m>uK-1.5?o-uP:o,o0=(m<.5&&t>.5)?o+uP:o;
    float hi=(o1-o*c)/sn,lo=-(o0-o*c)/sn,x=clamp(v,lo,hi),D=length(vec2(v-x,d-o));
    if(D<b.x){
      float s=t>.5?-uP/sn+uK*q*(t*uA0-uP*t*(t-1.)*.5):0.;
      s+=m*q*o+((m>.5&&t>.5)?uP/sn:0.);
      b=vec2(D,s+x-lo);
    }
  }
  return b;
}
vec2 segm(vec2 p,vec4 s){vec2 a=p-s.xy,b=s.zw-s.xy;float l=length(b),h=clamp(dot(a,b)/max(l*l,1e-9),0.,1.);return vec2(length(a-b*h),h*l);}
/* 層 i の銅箔: 縁までの距離（中が負）・中心線までの距離・道のり・金めっきの丸か */
vec4 foil(int i,vec2 p){
  vec4 m=uM[i];vec2 r=spiral(vec2(dot(m.xy,p),dot(m.zw,p)));
  r.y=uFl[i].y+uFl[i].x*r.y;
  for(int e=0;e<2;e++){vec2 s=segm(p,uLk[2*i+e]);if(s.x<r.x)r=vec2(s.x,uLs[2*i+e]+s.y);}
  float d=r.x-uHw,pd=1e3;
  for(int v=0;v<uNV;v++)if(uVia[v].z<=float(i)&&uVia[v].w>=float(i))pd=min(pd,length(p-uVia[v].xy)-uVr);
  for(int v=0;v<2;v++)if(uTm[v].z==float(i))pd=min(pd,length(p-uTm[v].xy)-uTr);
  return vec4(min(d,pd),r.x,r.y,step(pd,0.));
}
vec2 foilGrad(int i,vec2 p){float e=max(uHw*.08,2e-4);
  vec2 g=vec2(foil(i,p+vec2(e,0)).x-foil(i,p-vec2(e,0)).x,foil(i,p+vec2(0,e)).x-foil(i,p-vec2(0,e)).x);return g/max(length(g),1e-6);}
float rbox(vec2 p,float b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}

/* 画面の向きにそろえる（下から見るときは光も下に置く） */
vec3 toView(vec3 v){return vec3(v.x*uCam.x-v.y*uCam.y,v.x*uCam.y+v.y*uCam.x,v.z*(uCam.w>=0.?1.:-1.));}
/* 光の傾きを基板の座標で。板に落ちる影のずれる向き */
vec2 lean(){return vec2(uCam.x*LK.x+uCam.y*LK.y,-uCam.y*LK.x+uCam.x*LK.y)/LK.z;}
/* 正射影のまま、つやだけは近くから見たように場所で変える */
vec3 viewV(vec2 scr){return normalize(vec3(0.,-uCam.z,abs(uCam.w))*4.2-vec3(scr.x,scr.y*uCam.w,scr.y*uCam.z)*.95);}
/* 映り込む明かり: 上が明るい部屋と、斜めに並ぶ 2 本の照明 */
float lamps(vec3 r,float soft){
  float e=r.x*.86+r.y*.5-.42;
  return smoothstep(.07+soft,.07-soft*.4,abs(e+.10))+.55*smoothstep(.02+soft,.02-soft*.4,abs(e-.12));
}
vec3 metal(vec3 base,vec3 N,vec2 scr,float grain){
  vec3 n=toView(N),V=viewV(scr),r=reflect(-V,n);
  float dif=max(dot(n,LK),0.),sky=smoothstep(-.35,1.,r.z);
  float sp=pow(max(dot(r,LK),0.),18.);
  vec3 c=base*(.30+.52*dif+.44*sky*(.85+grain*.3));
  return c+mix(base,vec3(1.,.93,.82),.45)*(sp*.65+lamps(r,.12)*.42*smoothstep(.1,.7,r.z));
}
vec3 matte(vec3 base,vec3 N){vec3 n=toView(N);return base*(.42+.62*max(dot(n,LK),0.)+.10*n.z);}
float gloss(vec3 N,vec2 scr){
  vec3 n=toView(N),V=viewV(scr),r=reflect(-V,n);float f=.05+.95*pow(1.-max(dot(n,V),0.),5.);
  return (lamps(r,.05)*.9+.35*smoothstep(-.2,1.,r.z))*f*2.1+pow(max(dot(r,LK),0.),60.)*.5;
}
/* ガラス繊維の平織り。細かすぎて点になるときは消す */
float weave(vec2 p){
  float k=.052;vec2 q=p/k,i=floor(q),f=fract(q)-.5;float o=mod(i.x+i.y,2.);
  float h=o<.5?cos(f.x*PI)*(.55+.45*cos(f.y*2.*PI)):cos(f.y*PI)*(.55+.45*cos(f.x*2.*PI));
  return (h-.42)*smoothstep(3.,8.,k*uSc);
}
vec3 fr4(vec2 p){float w=weave(p);return FR*(1.+.11*w+.05*(vnoise(p*7.)-.5));}
/* 板の側面: 重なったガラス布の細い筋 */
vec3 edge(float z,float u){return FR*vec3(.93,.95,.86)*(.94+.05*sin(z*190.)*smoothstep(90.,200.,uSc)+.16*(vnoise(vec2(u*16.,z*150.))-.5)+.07*(vnoise(vec2(u*90.,z*110.))-.5));}

struct Hit{float t;vec3 n;int kind;vec4 f;int id;};
/* 厚みのある配線（z0 の上に hc だけ立つ）。面の外は距離ぶんずつ進める */
void hitFoil(int i,float z0,vec3 ro,vec3 rd,inout Hit h){
  if(abs(rd.z)<1e-4)return;
  float ta=(z0+uHc-ro.z)/rd.z,tb=(z0-ro.z)/rd.z,t0=min(ta,tb),t1=max(ta,tb),lx=max(length(rd.xy),1e-4);
  if(t0>h.t)return;
  /* 板の上を通る間だけに絞る。真横に近い向きでも、少ない歩数で配線に届く */
  vec2 v=1./mix(vec2(1e-6),rd.xy,step(vec2(1e-6),abs(rd.xy))),qa=(-uB-ro.xy)*v,qb=(uB-ro.xy)*v,qn=min(qa,qb),qf=max(qa,qb);
  t0=max(t0,max(qn.x,qn.y));t1=min(t1,min(qf.x,qf.y));
  if(t0>t1||t0>h.t)return;
  vec2 p=ro.xy+rd.xy*t0;
  vec4 f=foil(i,p);
  if(f.x<0.){
    float b=min(uHc*.45,uHw*.4),e=smoothstep(b,0.,-f.x);
    vec2 g=e>.001?foilGrad(i,p):vec2(0);
    h=Hit(t0,normalize(vec3(g*e*.95,rd.z<0.?1.:-1.)),1,f,i);return;
  }
  float t=t0;
  for(int s=0;s<24;s++){
    t+=max(f.x*.95/lx,uHc*.03);
    if(t>t1||t>h.t)return;
    f=foil(i,ro.xy+rd.xy*t);
    if(f.x<6e-4){h=Hit(t,vec3(foilGrad(i,ro.xy+rd.xy*t),0.),2,f,i);return;}
  }
}
/* 角の丸い板（z1 が上の面） */
void hitSlab(float z0,float z1,float b,int id,vec3 ro,vec3 rd,inout Hit h){
  if(abs(rd.z)<1e-4)return;
  float ta=(z1-ro.z)/rd.z,tb=(z0-ro.z)/rd.z,t0=min(ta,tb),t1=max(ta,tb),lx=max(length(rd.xy),1e-4);
  if(t0>h.t)return;
  float t=t0,d=rbox(ro.xy+rd.xy*t,b,.05);
  if(d<0.){h=Hit(t,vec3(0,0,rd.z<0.?1.:-1.),3,vec4(0),id);return;}
  for(int s=0;s<28;s++){
    t+=max(d/lx,2e-4);
    if(t>t1||t>h.t)return;
    vec2 p=ro.xy+rd.xy*t;d=rbox(p,b,.05);
    if(d<4e-4){vec2 e=vec2(1e-3,0);h=Hit(t,vec3(normalize(vec2(rbox(p+e.xy,b,.05)-rbox(p-e.xy,b,.05),rbox(p+e.yx,b,.05)-rbox(p-e.yx,b,.05))),0.),4,vec4(0),id);return;}
  }
}
/* 縦の円柱 */
void hitRod(vec2 c,float r,float z0,float z1,int id,vec3 ro,vec3 rd,inout Hit h){
  vec2 o=ro.xy-c;float a=dot(rd.xy,rd.xy),b=dot(o,rd.xy),q=b*b-a*(dot(o,o)-r*r);
  if(a<1e-8||q<0.)return;
  float t=(-b-sqrt(q))/a,z=ro.z+rd.z*t;
  if(z>=z0&&z<=z1&&t<h.t)h=Hit(t,vec3((o+rd.xy*t)/r,0.),5,vec4(0),id);
}
vec4 flowOf(vec4 f){return vec4(fract(f.z/uDotP),clamp(f.y/(uDotR*2.),0.,1.),f.y<uDotR*2.?1.:0.,1.);}
/* 重ねる（どちらも色に濃さを掛けた値） */
vec4 over(vec4 a,vec4 b){return a+b*(1.-a.a);}
`;

export const TAIL = `
void main(){
  vec4 sum=vec4(0),fl=vec4(0);
  for(int s=0;s<uAA;s++){
    vec2 o=uAA==1?vec2(0):(vec2(s==0||s==3?-.125:.125,0)+vec2(s==0?0.:s==1?.25:s==2?0.:-.25,s==0?-.375:s==1?-.125:s==2?.375:.125));
    vec2 scr=(gl_FragCoord.xy+o-uRes*.5)/uSc;
    vec3 r=vec3(scr.x,scr.y*uCam.w,scr.y*uCam.z)-vec3(0.,uCam.z,-uCam.w)*8.;
    vec3 d=vec3(0.,uCam.z,-uCam.w);
    vec3 ro=vec3(r.x*uCam.x+r.y*uCam.y,-r.x*uCam.y+r.y*uCam.x,r.z+uMid),rd=vec3(d.y*uCam.y,d.y*uCam.x,d.z);
    vec4 c,f;render(ro,rd,scr,c,f);sum+=vec4(clamp(c.rgb,0.,1.),c.a);if(s==0)fl=f;
  }
  oCol=sum/float(uAA);oFlow=fl;
}`;

/** 電流の粒を重ねる仕上げ。粒は前の絵に残した道のりから置く */
export const FINISH = `#version 300 es
precision highp float;uniform sampler2D uCol,uFlow;uniform float uT,uDotP,uDotR,uPx,uCur;out vec4 o;
void main(){ivec2 q=ivec2(gl_FragCoord.xy);vec4 c=texelFetch(uCol,q,0),f=texelFetch(uFlow,q,0);
  if(uCur>.5&&f.z>.1){
    float h=fract(f.x-uT),d=length(vec2(min(h,1.-h)*uDotP,f.y*uDotR*2.)),r=uDotR;
    float a=smoothstep(r+uPx,r-uPx,d),g=smoothstep(r*2.1,r*.8,d)*.55;
    vec3 y=mix(vec3(1.,.86,.16),vec3(1.,.98,.76),smoothstep(r*.8,r*.1,d));
    c.rgb=mix(c.rgb,vec3(.30,.13,.02)*c.a,g*(1.-a)*f.z);c.rgb=mix(c.rgb,y*c.a,a*f.z);
  }
  o=c;}`;
