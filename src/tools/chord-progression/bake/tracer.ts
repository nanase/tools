/**
 * バンドの絵の下絵を描く光線計算（GLSL）。距離関数の立体を平行投影のカメラで斜め上から見て、
 * 大きな照明 1 つと空の明るさで照らす。楽器のない所は透明にする。
 * 立体の形は models.ts、描いて書き出すのは bake.ts
 */
export const VERT = `#version 300 es
in vec2 a;void main(){gl_Position=vec4(a,0,1);}`;

export const COMMON = `#version 300 es
precision highp float;precision highp int;
uniform vec2 uRes;uniform vec2 uC;uniform float uS;uniform int uN;uniform sampler2D uPrev;
out vec4 O;
#define PI 3.14159265
vec3 LP;/* 当たった立体の中の座標（木目や鍵盤の塗り分けに使う） */
vec2 R;
mat2 rt(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float smax(float a,float b,float k){return -smin(-a,-b,k);}
float box(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
float box2(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
float cap(vec3 p,vec3 a,vec3 b,float r){vec3 q=p-a,d=b-a;return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.))-r;}
/* 太さの変わる丸い棒 */
float rcap(vec3 p,vec3 a,vec3 b,float r1,float r2){vec3 q=p-a,d=b-a;float h=clamp(dot(q,d)/dot(d,d),0.,1.);return (length(q-d*h)-mix(r1,r2,h))*.9;}
/* 円柱（軸は x・y・z） */
float cz(vec3 p,float r,float h,float e){vec2 d=vec2(length(p.xy)-r,abs(p.z)-h)+e;return min(max(d.x,d.y),0.)+length(max(d,0.))-e;}
float cy(vec3 p,float r,float h,float e){return cz(p.xzy,r,h,e);}
float cx(vec3 p,float r,float h,float e){return cz(p.zyx,r,h,e);}
float torz(vec3 p,float R0,float r){return length(vec2(length(p.xy)-R0,p.z))-r;}
float tory(vec3 p,float R0,float r){return torz(p.xzy,R0,r);}
float ell(vec3 p,vec3 r){float k0=length(p/r),k1=length(p/(r*r));return k0*(k0-1.)/k1;}
/* 平面の形 d を厚み h だけ押し出す */
float ext(float d,float z,float h,float e){vec2 w=vec2(d,abs(z)-h)+e;return min(max(w.x,w.y),0.)+length(max(w,0.))-e;}
void u(float d,float id,vec3 lp){if(d<R.x){R=vec2(d,id);LP=lp;}}
`;

export const trace = (pitch: number): string => `
float map(vec3 p){R=vec2(1e3,0.);scene(p);return R.x;}
vec3 nrm(vec3 p){vec2 e=vec2(1,-1)*.0004;return normalize(e.xyy*map(p+e.xyy)+e.yyx*map(p+e.yyx)+e.yxy*map(p+e.yxy)+e.xxx*map(p+e.xxx));}
uint sd;float rnd(){sd=sd*747796405u+2891336453u;uint w=((sd>>((sd>>28u)+4u))^sd)*277803737u;return float((w>>22u)^w)/4294967295.;}
float march(vec3 o,vec3 d,float tm){float t=.0;for(int i=0;i<150;i++){float h=map(o+d*t);if(h<.0005)return t;t+=h*.92;if(t>tm)break;}return -1.;}
/* 照明: 左上の手前の大きな灯と、上ほど明るい空。金属に映る細長い灯を 2 つ置く */
const vec3 KEY=vec3(-.34,.86,.48);
vec3 sky(vec3 d){float h=d.y*.5+.5;vec3 c=mix(vec3(.13,.11,.10),vec3(.54,.58,.66),smoothstep(.2,1.,h));
 c+=vec3(1.7,1.55,1.3)*smoothstep(.90,.96,dot(d,normalize(vec3(-.6,.55,.6))));
 c+=vec3(.7,.8,1.)*smoothstep(.93,.97,dot(d,normalize(vec3(.85,.35,.35))));return c;}
vec3 cosd(vec3 n){float a=rnd()*2.*PI,z=rnd()*2.-1.;vec3 v=vec3(sqrt(1.-z*z)*vec2(cos(a),sin(a)),z);return normalize(n+v*.999);}
float lit(vec3 p,vec3 n,out vec3 l){l=normalize(KEY+.13*(vec3(rnd(),rnd(),rnd())*2.-1.));float k=dot(n,l);if(k<=0.)return 0.;return march(p+n*.002,l,3.5)<0.?k:0.;}
void main(){
 ivec2 ip=ivec2(gl_FragCoord.xy);sd=uint(ip.x)*1973u+uint(ip.y)*9277u+uint(uN)*26699u+1u;rnd();rnd();
 vec4 acc=vec4(0);
 float P=${((pitch * Math.PI) / 180).toFixed(6)};
 vec3 F=vec3(0,-sin(P),-cos(P)),U=vec3(0,cos(P),-sin(P));
 for(int s=0;s<4;s++){
  vec2 q=(gl_FragCoord.xy+vec2(rnd(),rnd())-.5*uRes)/uS+uC;
  vec3 o=vec3(q.x,0,0)+U*q.y-F*4.,d=F,c=vec3(0),th=vec3(1);float A=1.;
  for(int b=0;b<4;b++){
   float t=march(o,d,9.);
   if(b==0&&t<0.){A=0.;th=vec3(0);break;}/* 楽器のない所は透明 */
   if(t<0.){c+=th*sky(d);break;}
   vec3 p=o+d*t,n=nrm(p);map(p);float id=R.y;vec3 lp=LP,alb=vec3(.5);float ro=.6,me=0.;
   mat(id,lp,p,n,alb,ro,me);
   if(dot(n,d)>0.)n=normalize(n-d*dot(n,d)*1.01);
   vec3 l;float k=lit(p,n,l);
   float f0=mix(.04,1.,me),fr=f0+(1.-f0)*pow(1.-max(dot(n,-d),0.),5.)*(1.-ro);
   c+=th*alb*(1.-me)*k*vec3(1.32,1.24,1.12);
   {vec3 h=normalize(l-d);float a=max(ro*ro,.02),nh=max(dot(n,h),0.),D=a*a/pow(nh*nh*(a*a-1.)+1.,2.);c+=th*mix(vec3(1),alb,me)*min(k*D*fr*.12,1.6);}
   vec3 r=reflect(d,n);
   if(rnd()<mix(fr,1.,me)){d=normalize(mix(r,cosd(n),ro*ro));if(dot(d,n)<=0.)d=r;th*=mix(vec3(1),alb,me);}
   else{d=cosd(n);th*=alb;}
   o=p+n*.002;
  }
  acc+=vec4(min(c,vec3(3))*A,A);
 }
 O=acc/4.+(uN>0?texelFetch(uPrev,ip,0):vec4(0));
}`;
/** 足し込んだ明るさを画像にする。明るい所は抑えて白く飛ばさない */
export const SHOW = `#version 300 es
precision highp float;uniform sampler2D uPrev;uniform float uK;out vec4 O;
void main(){vec4 v=texelFetch(uPrev,ivec2(gl_FragCoord.xy),0)*uK;vec3 c=v.a>0.?v.rgb/v.a:vec3(0);
c*=.88;c=c*(1.+c*.05)/(1.+c*.42);c=mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));O=vec4(clamp(c,0.,1.),v.a);}`;
