/**
 * 映像を描くシェーダ。詳細度（LOD）と異方性の分け方は GPU に任せず、動作原理と式に書いた式でここで決める。
 * どの GPU でも同じ見え方にするため。段の中の補間だけを textureLod に任せる。
 * 空と地面（画面いっぱいの 1 枚）と道ばたの物（面の並び）の 2 つのプログラムで、フィルタの部分（FILT）を共有する。
 * 地面の微分は、面の切れ目で崩れないよう式で求める
 */

const COMMON = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;
uniform vec2 res; uniform float split; uniform ivec3 fA, fB; uniform int tint, hi;
uniform float pitch, camY, th, z, curv, laneX, head;
const float NEAR=.25, FAR=2400.;
float dep(float w){ return .5+.5*(FAR+NEAR-2.*FAR*NEAR/w)/(FAR-NEAR); }`;

const FILT = `
vec3 lvc(float l){
  vec3 c[8]=vec3[8](vec3(.92,.22,.2),vec3(.96,.56,.1),vec3(.92,.86,.12),vec3(.3,.8,.3),vec3(.2,.76,.86),vec3(.27,.42,.96),vec3(.66,.36,.9),vec3(.6));
  float x=clamp(l,0.,7.); int i=int(floor(x)); int j=min(i+1,7); return mix(c[i],c[j],fract(x));
}
/* dx・dy は uv の画面の横と縦の変化。lu は使った段、li は詳細度。どちらも 256 画素の絵を 0 とする。stop は左右・上下の端で止めるか */
vec4 filt(sampler2DArray tex, float ly_, vec2 uv, vec2 gx, vec2 gy, bvec2 stop, out float lu, out float li){
  ivec3 F= gl_FragCoord.x>split? fB: fA;
  vec2 ts=vec2(textureSize(tex,0).xy), dx=gx*ts, dy=gy*ts;
  float top=log2(ts.x), off=8.-top, lx=length(dx), ly=length(dy);
  li=clamp(log2(max(max(lx,ly),1e-6)),0.,top);
  float used= F.y==0 && F.x<2? 0.: F.x==3? clamp(log2(max(max(lx,ly)/clamp(ceil(max(lx,ly)/max(min(lx,ly),1e-6)-1e-6),1.,float(F.z)),1e-6)),0.,top): li;
  vec2 h=min(vec2(.5),.5*exp2(ceil(used))/ts); uv=mix(uv,clamp(uv,h,1.-h),stop);
  vec4 col;
  if(F.x==0){
    int l= F.y==1? int(round(li)):0; ivec2 sz=textureSize(tex,l).xy;
    col=texelFetch(tex,ivec3(min(ivec2(floor(fract(uv)*vec2(sz))),sz-1),int(ly_)),l); lu=float(l);
  }
  else if(F.x==1){ float l= F.y==1? round(li):0.; col=textureLod(tex,vec3(uv,ly_),l); lu=l; }
  else if(F.x==2){ col=textureLod(tex,vec3(uv,ly_),li); lu=li; }
  else{
    float pmax=max(lx,ly), pmin=max(min(lx,ly),1e-6); vec2 ax= lx>ly? dx: dy;
    float n=clamp(ceil(pmax/pmin-1e-6),1.,float(F.z)), l=clamp(log2(pmax/n),0.,top);
    col=vec4(0.);
    for(int i=0;i<16;i++){ if(float(i)>=n) break; float k=(float(i)+.5)/n-.5; col+=textureLod(tex,vec3(uv+ax*k/ts,ly_),l); }
    col/=n; lu=l;
  }
  lu+=off; li+=off;
  return col;
}
vec3 mark(vec3 col, float lu, float li){
  if(tint==1) col=mix(col,lvc(lu),.55);
  if(hi>=0){ bool on= hi>=8? li>7.999: floor(li)==float(hi) && li<7.999; col= on? col: col*.16; }
  return col;
}
float h11(float n){ return fract(sin(n*127.1+11.7)*43758.5453); }
bool seam(){ return split>.5 && split<res.x-.5 && abs(gl_FragCoord.x-split)<1.; }`;

export const SKY_VERT = `#version 300 es
in vec2 a; out vec2 v; void main(){ v=a; gl_Position=vec4(a,0.,1.); }`;

/**
 * 地面と空。区間は前方の 4 つまでを渡す（ends は終わりまでの距離、sl・sr は左右の (層, 下がる深さ, 端の x)、road は路面の層と暗さ）。
 * look はコースごとの空と光の式で、sky(方位, 高さ)・air(方位、かすみの色)・lit(色, 位置, 種類, 方位)・bank(横, 深さ、岸の壁の色) を定める
 */
export const groundFrag = (look: string): string => `${COMMON}
in vec2 v; out vec4 o;
uniform sampler2DArray roads, fields;
uniform vec4 ends; uniform vec3 sl[4], sr[4]; uniform vec2 road[4];
uniform vec2 far;
${FILT}
${look}
void main(){
  float asp=res.x/res.y, cp=cos(pitch), sp=sin(pitch);
  vec3 f=vec3(0.,-sp,cp), u=vec3(0.,cp,sp);
  vec3 d=normalize(f+v.x*asp*th*vec3(1.,0.,0.)+v.y*th*u);
  vec2 g=d.xz/max(-d.y,1e-5), gx=dFdx(g), gy=dFdy(g);
  float A=atan(d.x,d.z)+head, w=1e9;
  vec3 col;
  if(d.y>-1.5e-3){ col=sky(A,d.y,d); if(hi>=0) col*=.16; }
  else{
    float H=camY, wz=g.y*H, x=g.x*H+laneX-.5*curv*wz*wz;
    int s= wz<ends.x? 0: wz<ends.y? 1: wz<ends.z? 2: 3;
    vec3 sd= x<0.? sl[s]: sr[s];
    float ax=abs(x), lu, li; int kind=0; float bank_=-1.;
    if(sd.y>0. && ax>sd.z){
      /* 端の先は一段低い面。向こう岸に当たれば岸の壁 */
      kind=2; H=camY+sd.y; float e= s<3? ends[s]: 1e6; vec3 nx= s<3? (x<0.? sl[s+1]: sr[s+1]): sd;
      wz=g.y*H;
      if(wz>e && nx.y<=0.){ bank_=e/g.y-camY; wz=e; H=e/g.y; kind=3; }
      x=g.x*H+laneX-.5*curv*wz*wz;
    } else if(ax>=8.) kind=1;
    vec2 jx=vec2(gx.x*H-curv*wz*gx.y*H, gx.y*H), jy=vec2(gy.x*H-curv*wz*gy.y*H, gy.y*H), p=vec2(x,wz+z);
    vec4 t;
    if(kind==0) t=filt(roads,road[s].x,p/vec2(16.,20.)+vec2(.5,0.),jx/vec2(16.,20.),jy/vec2(16.,20.),bvec2(false),lu,li);
    else if(kind==3){ t=vec4(bank(x,bank_),1.); }
    else t=filt(fields,sd.x,p/20.,jx/20.,jy/20.,bvec2(false),lu,li);
    w=H/max(-d.y,1e-5)*dot(d,f);
    col=lit(t.rgb,vec3(x,camY-H,wz),kind,A)*mix(1.,road[s].y, kind==2? 0.: 1.);
    /* 岸の壁は式で塗るので、段を持たない。段の色を見せる工程では、見本と比べられるようかすみをかけない */
    if(kind!=3) col=mark(col,lu,li); else if(hi>=0) col*=.16;
    if(hi<0 && tint==0 && road[s].y>.99) col=mix(col,air(A),(1.-exp(-wz/far.x))*far.y);
  }
  if(seam()) col=vec3(1.);
  o=vec4(col,1.); gl_FragDepth= clamp(dep(w),0.,1.);
}`;

/** 道ばたの物。zoff は並びの 1 周のずれ、far より遠い物は地面から伸びるように現れる */
export const PROP_VERT = `${COMMON}
in vec3 a; in vec2 t; in vec2 k; out vec2 uv; out vec3 q; flat out vec2 kk; uniform float zoff, reach, lap;
void main(){
  float d=a.z+zoff-z, y=a.y*(1.-smoothstep(reach-60.,reach,d))-camY, x=a.x-laneX+.5*curv*d*d;
  float w=-y*sin(pitch)+d*cos(pitch), yc=y*cos(pitch)+d*sin(pitch);
  uv=t; kk=k;
  /* 矢印: 30 m 先の道の曲率（drive.ts の curv）が左向きなら返す */
  if(fract(k.x)>.4){ float s=lap+zoff+a.z+30.; if(.0035*sin(s/260.)+.002*sin(s/97.+1.)<0.) uv.x=1.-uv.x; kk.x-=.5; } q=vec3(a.x,a.y,d);
  gl_Position=vec4(x/(th*res.x/res.y),yc/th,((FAR+NEAR)*w-2.*FAR*NEAR)/(FAR-NEAR),w);
}`;
export const propFrag = (look: string): string => `${COMMON}
in vec2 uv; in vec3 q; flat in vec2 kk; out vec4 o;
uniform sampler2DArray props; uniform vec2 far;
${FILT}
${look}
void main(){
  float lu, li; vec4 c=filt(props,floor(kk.x),uv,dFdx(uv),dFdy(uv),bvec2(fract(kk.x)>.3,fract(kk.x)>.1),lu,li);
  if(c.a<.03) discard;
  float A=head+atan(q.x-laneX+.5*curv*q.z*q.z,max(q.z,.1));
  /* 明るさが負の面は、地面に落ちる影 */
  if(kk.y<0.){ o=vec4(vec3(.06,.05,.10),hi>=0||tint==1? 0.: -kk.y*c.a); return; }
  vec3 col=lit(c.rgb*min(kk.y,1.02),q,kk.y>1.5? 5: 4,A);
  if(tint==1) col=mix(col,lvc(lu),.55);
  if(hi>=0) col*=.16;
  else if(tint==0 && kk.y>.45) col=mix(col,air(A),(1.-exp(-max(q.z,0.)/far.x))*far.y);
  if(seam()) col=vec3(1.);
  o=vec4(col,c.a);
}`;
