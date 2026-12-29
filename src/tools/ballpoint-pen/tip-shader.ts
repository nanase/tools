/**
 * 先端の拡大図のシェーダ。縦に切ったチップ・ボール・インク・紙を、距離関数をたどって描く。
 * 長さの単位は mm、紙の面が y = 0、ボールの中心が (0, uR, 0)。図の座標への投影は tip-view.ts と同じにする
 */
export const TIP_VERT = `#version 300 es
in vec2 a;void main(){gl_Position=vec4(a,0,1);}`;

export const TIP_FRAG = `#version 300 es
precision highp float;out vec4 o;uniform vec2 uRes;uniform float uPx,uR,uTilt,uRoll,uBlur,uAir,uBlob,uWet;uniform vec2 uPos,uDir,uC;uniform vec3 uInk;uniform mat3 uBall;uniform sampler2D uLine;uniform float uSpan,uW;
const float PI=3.14159;
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+1.),f.x),f.y);}
float h3(vec3 p){p=fract(p*vec3(.1031,.1030,.0973)*7.);p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+1.),f.x),f.y),f.z);}
/* 金属のチップの断面の輪郭（半径、軸に沿う位置）。ボールの半径を 1 とする */
const int N=11;const vec2 M[11]=vec2[](vec2(.985,-.27),vec2(1.045,-.10),vec2(1.045,.62),vec2(.62,.98),vec2(.40,1.12),vec2(.40,2.5),vec2(1.35,3.3),vec2(1.35,9.),vec2(3.6,9.),vec2(3.6,7.2),vec2(1.075,-.27));
float metal2(vec2 p){float d=dot(p-M[0],p-M[0]),s=1.;for(int i=0,j=N-1;i<N;j=i,i++){vec2 e=M[j]-M[i],w=p-M[i],b=w-e*clamp(dot(w,e)/dot(e,e),0.,1.);d=min(d,dot(b,b));bvec3 c=bvec3(p.y>=M[i].y,p.y<M[j].y,e.x*w.y>e.y*w.x);if(all(c)||all(not(c)))s=-s;}return s*sqrt(d);}
float bore(float s){return s<-.10?mix(.985,1.045,clamp((s+.27)/.17,0.,1.)):s<.62?1.045:s<.98?mix(1.045,.62,(s-.62)/.36):s<1.12?mix(.62,.40,(s-.98)/.14):s<2.5?.40:min(1.35,mix(.40,1.35,(s-2.5)/.8));}
vec3 A,B;
vec2 mp(vec3 p){vec3 q=(p-vec3(0,uR,0))/uR;float s=dot(q,A),b=dot(q,B),r=length(vec2(b,q.z));
 float cut=q.z;
 float m=max(metal2(vec2(r,s))-.008,cut);
 float ball=length(q)-1.;
 float lvl=-.235+uAir*2.0+uAir*.12*sin(b*7.);
 float ik=max(max(r-bore(s)-.004,cut+.004),max(lvl-s,s-8.8))*.8;
 vec2 e=vec2(m,1.);if(ball<e.x)e=vec2(ball,2.);if(ik<e.x)e=vec2(ik,3.);
 if(uBlob>.01){vec3 bp=(A*-.27+B*(uDir.x>0.?1.:-1.)*1.02)+vec3(0,0,-.05);float g=length((q-bp)*vec3(1.,1.1,.8))-.17*uBlob;if(g<e.x)e=vec2(g,4.);}
 return vec2(e.x*uR,e.y);}
vec3 nrm(vec3 p){vec2 e=vec2(.0012,-.0012);return normalize(e.xyy*mp(p+e.xyy).x+e.yyx*mp(p+e.yyx).x+e.yxy*mp(p+e.yxy).x+e.xxx*mp(p+e.xxx).x);}
vec3 env(vec3 r,float k){float a=smoothstep(-k,k,.30-abs(r.x+.35))*smoothstep(-k,k,.34-abs(r.y-.62));float b=smoothstep(-k,k,.10-abs(r.x-.74))*smoothstep(-k,k,.55-abs(r.y-.35));
 vec3 c=mix(vec3(.30,.29,.27),vec3(.10,.115,.135),smoothstep(-.25,.25,r.y));c=mix(c,vec3(.26,.29,.33),smoothstep(.2,1.,r.y));return c+vec3(1.,.96,.90)*a*2.4+vec3(.72,.86,1.)*b*1.5;}
float shadow(vec3 p,vec3 l){float t=.02,s=1.;for(int i=0;i<26;i++){float d=mp(p+l*t).x;s=min(s,9.*d/t+.02);t+=clamp(d,.025,.3);if(s<.02||t>4.)break;}return clamp(s,0.,1.);}
/* 紙の繊維 */
float fib(vec2 p){float v=0.;for(int i=0;i<5;i++){float a=float(i)*1.31+.4;vec2 q=mat2(cos(a),-sin(a),sin(a),cos(a))*p+float(i)*7.3;q.y+=ns(q*vec2(.9,.5))*.9;float n=ns(vec2(q.x*1.1,q.y*15.));v+=smoothstep(.52,.95,n)*(.55+.45*ns(q*vec2(2.,4.)))*.62;}return min(v,1.35)*.8;}
float paperH(vec2 p){return fib(p)*.75+ns(p*24.)*.25;}
void main(){vec2 uv=(gl_FragCoord.xy-uC*uRes)/uPx;float cr=cos(uRoll),sr=sin(uRoll);uv=mat2(cr,-sr,sr,cr)*uv;
 A=vec3(cos(uTilt),sin(uTilt),0);B=vec3(-sin(uTilt),cos(uTilt),0);
 float pit=.40,D=11.;vec3 fw=vec3(0,-sin(pit),-cos(pit)),up=vec3(0,cos(pit),-sin(pit));vec3 ta=vec3(0,.35,0),ro=ta-fw*D,rd=normalize(fw*D+vec3(1,0,0)*uv.x+up*uv.y);
 float t=D-3.8,id=0.;vec3 p;for(int i=0;i<110;i++){p=ro+rd*t;vec2 d=mp(p);if(d.x<.0008){id=d.y;break;}t+=d.x*.92;if(t>D+6.)break;}
 float tp=-ro.y/rd.y;vec3 L=normalize(vec3(-.55,.95,.45)),col;
 vec3 bg=mix(vec3(.030,.036,.042),vec3(.085,.098,.11),smoothstep(-1.5,2.4,uv.y));
 if(tp>0.&&(id<.5||tp<t)){p=ro+rd*tp;vec2 w=p.xz+uPos;
  float h=0.,hx=0.,hy=0.;vec2 e=vec2(.008,0);
  if(uBlur<.02){h=paperH(w*2.6);hx=paperH((w+e.xy)*2.6);hy=paperH((w+e.yx)*2.6);}
  else{for(int i=0;i<7;i++){vec2 q=w+uDir*uBlur*(float(i)-3.+h1(gl_FragCoord.xy)-.5)/3.;h+=paperH(q*2.6);hx+=paperH((q+e.xy)*2.6);hy+=paperH((q+e.yx)*2.6);}h/=7.;hx/=7.;hy/=7.;}
  vec3 n=normalize(vec3(-(hx-h)*1.15,1.,-(hy-h)*1.15));
  vec4 ln=texture(uLine,p.xz/uSpan+.5);float ed=(h-.4)*.5;float ik=smoothstep(.30,.56,ln.a+ed*step(.02,ln.a));
  float sh=shadow(p+vec3(0,.004,0),L);float ao=clamp(.25+.75*smoothstep(0.,uR*1.15,length(p.xz)),0.,1.);
  float df=max(dot(n,L),0.);vec3 pc=mix(vec3(.74,.722,.675),vec3(.95,.935,.895),h);
  float wet=uWet*exp(-dot(p.xz,p.xz)*.10);
  vec3 ic=pow(ln.rgb/max(ln.a,.004),vec3(2.2))*mix(.6,1.05,h);vec3 al=mix(pc,ic,ik);
  col=al*(df*sh*vec3(1.,.95,.86)*.92+vec3(.20,.225,.25)*ao);
  vec3 r=reflect(rd,normalize(mix(n,vec3(0,1,0),.55*wet)));col+=env(r,.35)*ik*(.004+.045*wet)*mix(.4,1.,sh);
  float f=smoothstep(2.2,5.2,-p.z)+smoothstep(3.6,6.,abs(p.x))*.6;col=mix(col,bg*1.2,clamp(f,0.,1.)*.96);
 }else if(id>.5){vec3 n=nrm(p),v=-rd,q=(p-vec3(0,uR,0))/uR;float sh=shadow(p+n*.012,L);float s=dot(q,A);float ao=clamp(.42+.58*smoothstep(-.05,1.2,p.y/uR),0.,1.);
  bool face=q.z>-.02&&n.z>.9;
  vec3 r=reflect(rd,n);float nl=max(dot(n,L),0.),fr=pow(1.-max(dot(n,v),0.),5.);
  if(id<1.5){if(face){float b=dot(q,B),g=ns(vec2(b*70.,s*2.5))*.5+ns(vec2(b*3.,s*3.))*.5;vec3 c=mix(vec3(.50,.52,.53),vec3(.60,.615,.62),g);c*=mix(1.12,.82,smoothstep(-3.,3.,b));col=c*(.66+.07*uv.y)*(.85+.15*sh);}
   else{float g=ns(vec2(s*46.,2.));vec3 f0=mix(vec3(.62,.62,.60),vec3(.76,.75,.72),g);vec3 rr=normalize(r+A*(g-.5)*.16);col=f0*env(rr,.20)*(.55+.45*sh)*ao+f0*nl*sh*.16;}}
  else if(id<2.5){/* ボール。紙に触れた側はインクが薄く、出てくる側は濃い */
   vec3 roll=vec3(uDir.x,0,uDir.y);float mv=length(uDir);vec3 ax=mv>.1?cross(vec3(0,1,0),roll):vec3(0,0,1);
   float side=dot(q,ax),ph=atan(dot(q,-roll),-q.y);/* 0 = 紙に触れる所。正 = 触れた後 */
   float band=smoothstep(uW*.95,uW*.55,abs(side)*uR);
   float used=mv>.1?band*smoothstep(-.06,.06,ph)*smoothstep(2.4,1.7,ph):0.;
   vec3 bq=uBall*q;float tx;if(uBlur<.02)tx=n3(bq*7.)*.6+n3(bq*17.)*.4;else tx=.5+.16*sin(side*16.)*.6;
   float cov=clamp(.80-used*.62+(tx-.5)*.95,0.,1.);cov=smoothstep(.18,.62,cov);cov*=1.-smoothstep(.10,.8,uAir)*.93;
   vec3 mt=vec3(.70,.72,.74)*env(r,.07)*(.45+.55*sh)*ao+.04;
   vec3 ic=uInk*(.35+.9*nl*sh+.35*ao)+env(r,.05)*(.045+.5*fr)*(.5+.5*sh);
   col=mix(mt,ic,cov*.93);}
  else{vec3 c=uInk*(id>3.5?.8:1.25);col=c*(.72+.5*nl*sh);col+=env(normalize(r+vec3(0,0,.12)),.3)*(id>3.5?.10:.035);if(id<3.5)col*=mix(.72,1.12,smoothstep(1.3,-.2,abs(dot(q,B))));}
 }else col=bg;
 col=col/(1.+.18*col);o=vec4(pow(max(col,0.),vec3(.4545)),1);}`;
