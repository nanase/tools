const HEAD = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;precision highp sampler2DArray;
`;
export const DEPTH_V = `${HEAD}layout(location=0) in vec3 aP;uniform mat4 uM;void main(){gl_Position=uM*vec4(aP,1.);}`;
export const DEPTH_F = `${HEAD}void main(){}`;

export const FULL_V = `${HEAD}layout(location=0) in vec2 aP;out vec2 vT;void main(){vT=aP*.5+.5;gl_Position=vec4(aP,0.,1.);}`;

/* 頂点ごとに、いま見ている向きの空が見えるかを足していく */
export const AO_V = `${HEAD}layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;uniform mat4 uM;uniform vec3 uD;uniform vec2 uS;uniform float uOff;uniform sampler2D uMap;out vec2 vV;
void main(){int w=int(uS.x);vec2 t=(vec2(gl_VertexID%w,gl_VertexID/w)+.5)/uS;gl_Position=vec4(t*2.-1.,0.,1.);gl_PointSize=1.;
vec3 q=(uM*vec4(aP+aN*uOff,1.)).xyz*.5+.5;float c=max(dot(aN,uD),0.);float z=texture(uMap,q.xy).r;vV=vec2(c*(q.z-.0004<=z?1.:0.),c);}`;
export const AO_F = `${HEAD}in vec2 vV;out vec4 o;void main(){o=vec4(vV,0.,1.);}`;

export const SCENE_V = `${HEAD}layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;layout(location=2) in vec2 aT;layout(location=3) in vec3 aC;layout(location=4) in float aM;
uniform mat4 uV;uniform sampler2D uAO;out vec3 vP;out vec3 vN;out vec2 vT;out vec3 vC;out float vA;flat out int vM;
void main(){vP=aP;vN=aN;vT=aT;vC=aC;vM=int(aM+.5);int w=textureSize(uAO,0).x;vec2 a=texelFetch(uAO,ivec2(gl_VertexID%w,gl_VertexID/w),0).rg;vA=a.y>0.?a.x/a.y:1.;gl_Position=uV*vec4(aP,1.);}`;

/** 影の判定。シャドウマップの画素を 1 つずつ読み、比べる */
const SHADOW = `
uniform sampler2D uMap;uniform mat4 uL;uniform float uN,uNear,uFar,uSpan,uSize,uBias,uSlope,uKern;uniform bool uPersp;uniform int uFilt;uniform vec3 uDir,uPos;uniform float uTurn;
float lin(float z){return uPersp?uNear*uFar/(uFar-z*(uFar-uNear)):uNear+z*(uFar-uNear);}
float at(ivec2 t){int n=int(uN);if(t.x<0||t.y<0||t.x>=n||t.y>=n)return 1e6;float z=texelFetch(uMap,t,0).r;return z>=1.?1e6:lin(z);}
vec2 vogel(int i,int n,float a){float r=sqrt((float(i)+.5)/float(n)),t=float(i)*2.3999632+a;return r*vec2(cos(t),sin(t));}
float shadow(vec3 P,vec3 N,out vec2 cell){
 vec4 c=uL*vec4(P,1.);vec3 q=c.xyz/c.w*.5+.5;cell=q.xy*uN;
 if(c.w<=0.||q.z>1.||any(lessThan(q.xy,vec2(0.)))||any(greaterThan(q.xy,vec2(1.))))return uPersp?0.:1.;
 float d=lin(q.z),px=uSpan*(uPersp?d:1.)/uN;
 vec3 l=uPersp?normalize(uPos-P):uDir;float cs=clamp(dot(N,l),.05,1.),tn=min(sqrt(1.-cs*cs)/cs,8.);
 float b=uBias+uSlope*px*tn*.75;
 if(uFilt==0)return d-b<=at(ivec2(floor(cell)))?1.:0.;
 if(uFilt==1){
  /* PCF: 比べた結果を、一辺 uKern 画素の四角の中で面積の重みを付けて平均する */
  b+=uSlope*px*tn*uKern*.5;
  vec2 lo=cell-uKern*.5,hi=cell+uKern*.5;float s=0.,w=0.;int k=int(uKern)+1;ivec2 o=ivec2(floor(lo));
  for(int y=0;y<8;y++){if(y>=k)break;for(int x=0;x<8;x++){if(x>=k)break;ivec2 t=o+ivec2(x,y);vec2 f=max(min(hi,vec2(t)+1.)-max(lo,vec2(t)),0.);float g=f.x*f.y;s+=g*(d-b<=at(t)?1.:0.);w+=g;}}
  return s/w;}
 /* PCSS: 遮る物を探す → 半影の幅を見積もる → その幅で PCF をかける */
 float rs=uPersp?uSize*(d-uNear)/d:uSize*min(d-uNear,(uFar-uNear)*.5),sr=max(rs*.5/px,1.),bs=0.,bn=0.;
 float bb=b+uSlope*px*tn*sr;
 for(int i=0;i<36;i++){float z=at(ivec2(floor(cell+vogel(i,36,uTurn)*sr)));if(z<d-bb){bs+=z;bn+=1.;}}
 if(bn<.5)return 1.;
 float m=bs/bn,pw=uPersp?(d-m)*uSize/m:(d-m)*uSize,pr=max(pw*.5/px,.5),s=0.;
 b+=uSlope*px*tn*pr;
 for(int i=0;i<64;i++)s+=d-b<=at(ivec2(floor(cell+vogel(i,64,uTurn+1.7)*pr)))?1.:0.;
 return s/64.;}
`;
export const SCENE_F = `${HEAD}in vec3 vP;in vec3 vN;in vec2 vT;in vec3 vC;in float vA;flat in int vM;
layout(location=0) out vec4 o;
uniform sampler2DArray uTex;uniform vec3 uEye,uSun,uSky,uGnd,uFog;uniform float uFogD,uAmb,uSat,uGrid;uniform vec2 uShow;uniform vec2 uCut,uRange;uniform float uHatch;uniform vec3 uInk;
${SHADOW}
void main(){
 vec3 N=normalize(vN);if(!gl_FrontFacing)N=-N;
 vec3 a=vC;if(vM<8)a*=texture(uTex,vec3(vT,float(vM))).rgb;
 /* 黄緑を落ち着いた緑へ寄せ、強い赤は暗くする */
 {float y=max(min(a.r,a.g)-a.b,0.),w=smoothstep(.8,1.,a.g/max(a.r,1e-3));a.r-=y*.2*w;a.g-=y*.06*w;a*=1.-.22*smoothstep(.6,.85,(a.r-a.g)/max(a.r,1e-3));}
 vec3 v=uEye-vP;float dist=length(v);
 vec3 l=uPersp?normalize(uPos-vP):uDir;
 vec2 cell;float s=shadow(vP,N,cell);
 float nl=dot(N,l),dif=max(nl,0.);
 float fall=1.;
 if(uPersp){float r=length(uPos-vP);fall=6./(r*r+.15)*smoothstep(uCut.x,uCut.y,l.y);}
 vec3 c;
 if(vM==10)c=a*3.;
 else{
  float ao=vA;vec3 amb=mix(uGnd,uSky,N.y*.5+.5)*(ao*.88+.12)*uAmb;
  vec3 dir=uSun*fall*dif*s;
  if(vM==9)dir=uSun*fall*(dif*.8+max(-nl,0.)*.45+.08)*s;
  c=a*(amb+dir);
 }
 /* 普段の絵は霧をかけてから、面の表示（光が届く面・深度）へ溶かす */
 c=mix(c,uFog,1.-exp(-pow(dist/uFogD,2.)));
 if(uShow.x>0.&&vM!=10){
  /* 光が届く所だけを塗る */
  float g=dot(a,vec3(.3,.6,.1)),on=dif>0.||vM==9?s:0.;
  c=mix(c,mix(vec3(g)*.16*(vA*.6+.4),mix(a,vec3(1.,.72,.25),.45)*(.35+.9*dif)*1.15,on),uShow.x);
 }
 if(uShow.y>0.&&vM!=10){
  /* シャドウマップの画素に記録した深度を、場面の面へ写す。記録より奥の面（影）には斜めの線を引く */
  float z=at(ivec2(floor(cell)));vec3 w=vec3(.02);
  if(z<1e5){float k=clamp((z-uRange.x)/(uRange.y-uRange.x),0.,1.);w=mix(vec3(1.,.86,.6),mix(vec3(.1,.27,.38),vec3(.008,.02,.06),clamp(k*2.-1.,0.,1.)),clamp(k*2.,0.,1.));}
  w*=(.72+.28*dif)*1.25;
  if(vM!=9){float h=abs(fract((gl_FragCoord.x+gl_FragCoord.y)/uHatch)-.5)*uHatch;w=mix(w,uInk,(1.-smoothstep(uHatch*.09,uHatch*.09+1.,h))*(1.-(nl>0.?s:0.))*.75);}
  c=mix(c,w,uShow.y);
 }
 if(uGrid>0.){vec2 f=abs(fract(cell-.5)-.5)/max(fwidth(cell),vec2(1e-5));float e=1.-clamp(min(f.x,f.y)-.2,0.,1.);float fade=1.-smoothstep(.22,.36,max(fwidth(cell).x,fwidth(cell).y));if(nl>0.)c=mix(c,mix(vec3(.25,.42,.55),vec3(.02,.12,.28),max(s,uShow.y)),e*fade*uGrid*.75);}
 c=max(mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,uSat),vec3(0.));
 o=vec4(min(c,vec3(8.)),1.);
}`;

/** 足し合わせた絵 A に、いま描いた絵 B を uK の重みで混ぜる */
export const MIX_F = `${HEAD}in vec2 vT;out vec4 o;uniform sampler2D uA,uB;uniform float uK;void main(){o=mix(texture(uA,vT),texture(uB,vT),uK);}`;

export const OUT_F = `${HEAD}in vec2 vT;out vec4 o;uniform sampler2D uA,uB;uniform float uSplit,uExp;
vec3 tone(vec3 x){x*=uExp;x=(x*(2.51*x+.03))/(x*(2.43*x+.59)+.14);return pow(clamp(x,0.,1.),vec3(1./2.2));}
void main(){vec3 a=tone(texture(uA,vT).rgb);if(uSplit<1.){vec3 b=tone(texture(uB,vT).rgb);if(vT.x>uSplit)a=b;}o=vec4(a,1.);}`;

/** 深度をそのまま読む */
export const READ_F = `${HEAD}out vec4 o;uniform sampler2D uMap;uniform ivec2 uAt;void main(){ivec2 t=uAt+ivec2(gl_FragCoord.xy);ivec2 n=textureSize(uMap,0);o=vec4(any(lessThan(t,ivec2(0)))||any(greaterThanEqual(t,n))?1.:texelFetch(uMap,t,0).r,0.,0.,1.);}`;
