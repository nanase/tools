/** 溝の図のシェーダ。単位は µm。X は右（外周の側）、Y は上、Z は手前。溝は奥から手前へ流れる */

/** 図に出す溝の本数と、1 本を分ける数 */
export const ROWS = 41,
  N = 1100;
const Q = Math.SQRT1_2;
export const GROOVE_VS = `#version 300 es
precision highp float;uniform highp sampler2D uD;uniform mat4 uVP;uniform float uZ0,uDz,uP,uDep;uniform int uRows;
out vec3 vP,vN;out float vW,vU;
vec2 at(int i,int g){return texelFetch(uD,ivec2(clamp(i,0,${N - 1}),clamp(g,0,${ROWS - 1})),0).xy;}
/* 溝の左の縁・底・右の縁 */
vec3 geo(int i,int g){vec2 d=at(i,g);float x=(d.x+d.y)*${Q},y=(d.x-d.y)*${Q};float dep=max(3.,uDep-y);return vec3(x-dep,x+dep,-dep)+vec3(uP*float(g-(uRows-1)/2)).xxx*vec3(1,1,0);}
void main(){int seg=gl_VertexID/18,v=gl_VertexID%18,f=v/6,c=v%6;int g=gl_InstanceID;
 int di=(c==1||c==2||c==4)?1:0;bool far=(c==2||c==4||c==5);
 int i=seg+di;vec3 a=geo(i,g),b=geo(max(i-1,0),g),e=geo(min(i+1,${N - 1}),g);float z=uZ0+uDz*float(i);
 float cx=(a.x+a.y)*.5,cb=(b.x+b.y)*.5,ce=(e.x+e.y)*.5;vec3 p,n;
 if(f==0){float pr=g==0?a.x-60.:geo(i,g-1).y;p=vec3(far?a.x:pr,0,z);n=vec3(0,1,0);vW=0.;}
 else if(f==1){p=far?vec3(cx,a.z,z):vec3(a.x,0,z);float s=((ce+e.z)-(cb+b.z))/(2.*uDz);n=normalize(vec3(1,1,-s));vW=1.;}
 else{p=far?vec3(a.y,0,z):vec3(cx,a.z,z);float s=((ce-e.z)-(cb-b.z))/(2.*uDz);n=normalize(vec3(-1,1,s));vW=2.;}
 vU=p.y/a.z;vP=p;vN=n;gl_Position=uVP*vec4(p,1);}`;
const LIGHT = `
/* 横に長い 2 つの面光源と、上の淡い空 */
vec3 env(vec3 r,float k){
 float a=smoothstep(-k,k,.17-abs(r.y-.72))*smoothstep(-k,k,.75-abs(r.x+.1));
 float b=smoothstep(-k,k,.30-abs(r.x-.78))*smoothstep(-k,k,.42-abs(r.y-.45));
 float c=smoothstep(-k,k,.22-abs(r.x+.86))*smoothstep(-k,k,.5-abs(r.y-.35));
 return vec3(1.,.97,.92)*a*1.35+vec3(.75,.88,1.)*b*.95+vec3(1.,.9,.8)*c*.7+mix(vec3(.012,.014,.018),vec3(.09,.105,.13),smoothstep(-.2,1.,r.y));}
vec3 tone(vec3 c){c=max(c*1.12-.006,0.);return pow(c/(c*.8+.62),vec3(.4545))*1.02;}`;
export const GROOVE_FS = `#version 300 es
precision highp float;in vec3 vP,vN;in float vW,vU;uniform vec3 uE;uniform float uFar,uSx;out vec4 o;${LIGHT}
void main(){vec3 n=normalize(vN),v=normalize(uE-vP);
 float bot=vW>0.?smoothstep(.86,1.,vU):0.;n=normalize(mix(n,vec3(0,1,0),bot*.8));
 float edge=vW>0.?smoothstep(.07,.0,vU):0.;n=normalize(mix(n,vec3(0,1,0),edge*.6));
 vec3 r=reflect(-v,n);float fr=.085+.915*pow(1.-max(dot(n,v),0.),5.);
 float ao=vW>0.?mix(1.,.34,smoothstep(.1,1.,vU)):1.;
 vec3 c=env(r,vW>0.?.16:.34)*fr*(vW>0.?1.5:.34)*ao;
 vec3 base=vec3(.007,.0075,.009);
 vec3 L=normalize(vec3(-.35,.8,.45));base*=.4+1.6*max(dot(n,L),0.);
 float mine=smoothstep(56.,44.,abs(vP.x));
 if(vW>0.){vec3 t=vW<1.5?vec3(1.,.66,.05):vec3(.05,.62,.86);float lit=.2+.95*max(dot(n,normalize(vec3(vW<1.5?.35:-.35,.85,.5))),0.);
  c+=t*mix(.02,.44,mine)*lit*ao;}
 c+=base*ao;
 /* 針の影 */
 vec2 q=(vP.xz-vec2(uSx+vP.y*-.35-6.,-10.))/vec2(26.,30.);c*=1.-.62*exp(-dot(q,q))*(vP.y>-60.?1.:0.);
 float fog=smoothstep(uFar*.22,uFar*.74,length(vP.xz*vec2(.75,1.)));c=mix(c,vec3(0),fog);
 o=vec4(tone(c),1);}`;
export const NEEDLE_VS = `#version 300 es
precision highp float;layout(location=0)in vec3 a;layout(location=1)in vec3 b;uniform mat4 uVP,uM;out vec3 vP,vN;out float vH;
void main(){vec4 p=uM*vec4(a,1);vP=p.xyz;vN=mat3(uM)*b;vH=a.y;gl_Position=uVP*p;}`;
export const NEEDLE_FS = `#version 300 es
precision highp float;in vec3 vP,vN;in float vH;uniform vec3 uE;uniform float uTop;out vec4 o;${LIGHT}
void main(){vec3 n=normalize(vN),v=normalize(uE-vP);if(dot(n,v)<0.)n=-n;
 float nv=max(dot(n,v),0.),fr=.09+.91*pow(1.-nv,3.2);vec3 r=reflect(-v,n);
 vec3 t=refract(-v,n,.62);
 vec3 c=env(r,.07)*fr*1.5+env(vec3(-t.x*1.4,abs(t.y),t.z),.2)*vec3(.62,.86,1.)*.30+vec3(.05,.12,.17)*(.4+fr);
 float a=clamp(.20+fr*.9+dot(c,vec3(.33))*.5,0.,.92)*smoothstep(uTop,uTop*.45,vH);
 o=vec4(tone(c)*a,a);}`;
