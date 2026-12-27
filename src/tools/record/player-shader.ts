/** プレーヤーの図のシェーダ。単位は cm */
import { C } from './arm';

export const PLAYER_VS = `#version 300 es
precision highp float;layout(location=0)in vec3 a;layout(location=1)in vec3 b;uniform mat4 uVP,uM,uL;out vec3 vP,vN,vO,vNo;out vec4 vS;
void main(){vec4 p=uM*vec4(a,1);vP=p.xyz;vN=mat3(uM)*b;vO=a;vNo=b;vS=uL*p;gl_Position=uVP*p;}`;
export const PLAYER_FS = `#version 300 es
precision highp float;precision highp sampler2DShadow;in vec3 vP,vN,vO,vNo;in vec4 vS;
uniform vec3 uE,uC;uniform float uRough,uMet,uDust,uBias,uRt,uHue,uGap;uniform vec2 uScr;uniform int uK;uniform sampler2DShadow uSh;uniform sampler2D uLab,uLoud;out vec4 o;
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
vec3 env(vec3 r,float k){
 float a=smoothstep(-k,k,.34-abs(r.x+.25))*smoothstep(-k,k,.22-abs(r.z+.55))*step(0.,r.y);
 float b=smoothstep(-k,k,.12-abs(r.x-.72))*smoothstep(-k,k,.5-abs(r.z-.1))*step(0.,r.y);
 return vec3(1.,.93,.82)*a*3.2+vec3(.7,.85,1.)*b*1.7+mix(vec3(.05,.035,.026),vec3(.20,.21,.24),smoothstep(-.3,.9,r.y));}
float shade(){vec3 q=vS.xyz/vS.w*.5+.5;float s=0.;for(int i=0;i<16;i++){float a=float(i)*2.4+h1(gl_FragCoord.xy)*6.28,r=sqrt((float(i)+.5)/16.)*.0042;s+=texture(uSh,vec3(q.xy+vec2(cos(a),sin(a))*r,q.z-.0016*uBias));}return s/16.;}
/* 寄ったときの盤面。溝の図（groove-gl.ts）と同じ光で、1 本ずつの V 字の溝を描く */
vec3 envG(vec3 r,float k){
 float a=smoothstep(-k,k,.17-abs(r.y-.72))*smoothstep(-k,k,.75-abs(r.x+.1));
 float b=smoothstep(-k,k,.30-abs(r.x-.78))*smoothstep(-k,k,.42-abs(r.y-.45));
 float c=smoothstep(-k,k,.22-abs(r.x+.86))*smoothstep(-k,k,.5-abs(r.y-.35));
 return vec3(1.,.97,.92)*a*1.35+vec3(.75,.88,1.)*b*.95+vec3(1.,.9,.8)*c*.7+mix(vec3(.012,.014,.018),vec3(.09,.105,.13),smoothstep(-.2,1.,r.y));}
vec3 toneG(vec3 c){c=max(c*1.12-.006,0.);return pow(c/(c*.8+.62),vec3(.4545))*1.02;}
vec4 ringG(vec3 v,float sh){vec3 q=vP-vec3(${C[0].toFixed(2)},0,${C[2].toFixed(2)});float ro=length(q.xz);vec3 er=vec3(q.x,0,q.z)/ro,ba=vec3(-er.z,0,er.x);
 float ph=(ro-uRt)/.0136,fw=fwidth(ph),x=fract(ph+.5)-.5,id=ph-x,e=max(fw,.012);
 vec3 lv=vec3(dot(v,er),v.y,dot(v,ba));
 float in1=smoothstep(.22+e*.5,.22-e*.5,abs(x)),rt=smoothstep(-e*.5,e*.5,x);
 vec3 land=envG(reflect(-lv,vec3(0,1,0)),.34)*(.085+.915*pow(1.-max(lv.y,0.),5.))*.34+vec3(.007,.0075,.009)*1.6;
 vec3 w=vec3(0);for(int i=0;i<2;i++){float s=i==0?1.:-1.;vec3 n=vec3(s*.7071,.7071,0);float ao=mix(1.,.34,smoothstep(.1,1.,1.-abs(x)/.22));
  vec3 k=envG(reflect(-lv,n),.16)*(.085+.915*pow(1.-max(dot(n,lv),0.),5.))*1.5*ao+vec3(.007,.0075,.009)*ao;
  k+=(i==0?vec3(1.,.66,.05):vec3(.05,.62,.86))*mix(.02,.44,step(abs(id),.5)*uHue)*.8*ao*uHue;w+=k*(i==0?1.-rt:rt);}
 return vec4(toneG(mix(land,w,in1)*mix(.55,1.,sh)),smoothstep(.36,.15,fw));}
void main(){vec3 n=normalize(vN),v=normalize(uE-vP),L=normalize(vec3(-.42,.82,-.30)),H=normalize(L+v);
 float sh=shade(),nl=max(dot(n,L),0.);vec3 c=uC;float ro=uRough,met=uMet;vec3 ex=vec3(0);float vin=0.;
 if(uK==1){/* 木 */
  vec2 q=vO.y>5.&&vNo.y>.5?vO.xz:vec2(vO.x+vO.z*.5,vO.y*1.3+vO.z*.2);float w=ns(q*vec2(.10,1.1)+3.)*5.+ns(q*vec2(.35,5.))*.9;float g=.5+.5*sin(w*6.+q.y*1.3);
  c=mix(vec3(.085,.036,.018),vec3(.215,.10,.048),g*.65+.35*ns(q*vec2(.6,16.)));ro=.42;}
 if(uK==2){/* 盤面 */
  vec2 d=vO.xz;float r=length(d);
  if(r<5.05){vec2 uv=d/10.1+.5;c=texture(uLab,uv).rgb*.62;ro=.8;if(r>4.98)c*=.6;}
  else{vec3 t=normalize(vec3(-(vP.z-${C[2].toFixed(2)}),0,vP.x-(${C[0].toFixed(2)})));
   float u=(14.6-r)/8.6;float l=u>0.&&u<1.?texture(uLoud,vec2(u,.5)).r:0.;
   float gap=(u<=0.||u>=1.)?1.:uGap>0.?smoothstep(.0035,.0015,abs(fract(u*uGap+.5)-.5)/uGap):0.;
   float fine=.75+.5*h1(vec2(floor(r*210.),3.));
   float th=dot(t,H),sp=pow(max(1.-th*th,0.),mix(230.,700.,gap));
   vec3 H2=normalize(normalize(vec3(.75,.5,.25))+v);float t2=dot(t,H2),s2=pow(max(1.-t2*t2,0.),180.);
   float lit=mix(.55+.9*l*fine,.10,gap);
   sp=sp*.8+pow(max(1.-th*th,0.),26.)*.022;ex=(vec3(1.,.95,.86)*sp*.62*mix(.35,1.,sh)+vec3(.62,.8,1.)*s2*.20)*lit;
   ex+=env(reflect(-v,n),.12)*mix(.005,.014,gap);
   c=vec3(.004)+vec3(.006)*l*fine;ro=1.;vin=1.;
   float an=atan(d.y,d.x)/6.28318;
   if(uScr.x<9.&&u>0.&&u<1.){float q=fract(an-mix(uScr.x,uScr.y,u)+.5)-.5;q*=r*6.28;float z=smoothstep(.055,.015,abs(q));ex+=vec3(.75,.74,.70)*z*(.35+.65*sh);}
   if(uDust>.5){vec2 g=floor(d*5.5),f=fract(d*5.5)-.5;float k=h1(g+7.);if(k>.72){vec2 e=(vec2(h1(g+1.),h1(g+2.))-.5)*.7;float z=smoothstep(.10*k,.03,length((f-e)*vec2(1.,1.+2.*h1(g+5.))));ex+=vec3(.62,.60,.56)*z*(.3+.7*sh);}}
  }}
 if(uK==3){/* 回転の目印（ふちの点） */
  float a=atan(vO.z,vO.x)/6.28318*120.;vec2 q=vec2(fract(a)-.5,(vO.y-.95)/.62);float z=smoothstep(.34,.26,length(q*vec2(1.,.9)));c=mix(c,vec3(.92),z);met=mix(met,.2,z);}
 if(uK==4){/* 机 */
  float w=ns(vP.xz*vec2(.05,.5))*6.+ns(vP.xz*vec2(.2,3.));float g=.5+.5*sin(w*5.);c=mix(vec3(.075,.060,.052),vec3(.115,.093,.080),g);ro=.6;}
 vec3 f0=mix(vec3(.04),c,met)*(1.-vin),r=reflect(-v,n);float fr=pow(1.-max(dot(n,v),0.),5.);
 float a2=ro*ro*ro*ro+.0004,nh=max(dot(n,H),0.),dd=nh*nh*(a2-1.)+1.;float sp=min(a2/(3.14*dd*dd),24.)*.25;
 vec3 col=c*(1.-met)*(nl*sh*vec3(1.,.93,.82)*1.9+mix(vec3(.10,.085,.075),vec3(.30,.33,.38),n.y*.5+.5)*.72)
  +f0*sp*nl*sh*2.4+env(r,mix(.05,.9,ro))*(f0+(1.-f0)*fr*(1.-ro)*(1.-vin))*mix(1.,.45,ro)*mix(.55,1.,sh)+ex;
 if(uK==4){float d=length((vP.xz-vec2(0.,2.))/vec2(46.,34.));col*=mix(.16,1.,smoothstep(1.75,.25,d));}
 col=col/(col*.62+.52);o=vec4(pow(col,vec3(.4545)),1);
 if(uK==2){float r=length(vO.xz);if(r>6.&&r<14.76){vec4 g=ringG(v,sh);o.rgb=mix(o.rgb,g.rgb+ex*.12,g.a);}}}`;
export const SHADOW_VS = `#version 300 es
layout(location=0)in vec3 a;uniform mat4 uL,uM;void main(){gl_Position=uL*uM*vec4(a,1);}`;
export const SHADOW_FS = `#version 300 es
precision mediump float;void main(){}`;
