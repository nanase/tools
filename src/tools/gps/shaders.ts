/** シェーダ。空と地球・街と衛星・光の線・雲を抜ける霧 */
const HEAD = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;precision highp sampler2DArray;
`;
const NOISE = `
float h1(float n){return fract(sin(n)*43758.5453);}
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n2(vec2 x){vec2 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float f2(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*n2(p);p=p*2.03+17.1;a*=.5;}return s;}
float f3(vec3 p){float a=.5,s=0.;for(int i=0;i<6;i++){s+=a*n3(p);p=p*2.02+11.3;a*=.5;}return s;}
vec3 tone(vec3 x){x*=.95;x=(x*(2.51*x+.03))/(x*(2.43*x+.59)+.14);return pow(clamp(x,0.,1.),vec3(1./2.2));}
`;
/** 日の沈んだ後の空の色。d は街の座標（上が y）、uGlow は夕焼けの向き */
const DUSK = `
uniform vec3 uGlow;
vec3 dusk(vec3 d){float e=max(d.y,0.),k=.5+.5*dot(normalize(d.xz+1e-5),uGlow.xz);
 vec3 h=mix(mix(vec3(.17,.18,.27),vec3(.95,.46,.23),pow(k,3.5)),vec3(.085,.095,.15),smoothstep(-.03,-.5,d.y)),m=mix(vec3(.1,.14,.26),vec3(.26,.25,.38),k),z=vec3(.03,.06,.15);
 return mix(mix(h,m,smoothstep(0.,.24,e)),z,smoothstep(.1,.85,e));}
`;
export const FULL_V = `${HEAD}layout(location=0) in vec2 aP;out vec2 vT;void main(){vT=aP;gl_Position=vec4(aP,1.,1.);}`;

/** 雲の地図を 1 度だけ作る（正距円筒） */
export const CLOUD_F = `${HEAD}${NOISE}in vec2 vT;out vec4 o;
void main(){float lo=vT.x*3.14159265,la=vT.y*1.5707963;vec3 p=vec3(cos(la)*cos(lo),cos(la)*sin(lo),sin(la));
 vec3 q=p*2.6;vec3 w=vec3(f3(q+3.1),f3(q+7.7),f3(q+12.9))-.5;vec3 r=p*4.2+w*2.4;vec3 w2=vec3(f3(r*1.7),f3(r*1.7+5.),f3(r*1.7+9.))-.5;
 float n=f3(r+w2*1.1),d=f3(p*22.+w*6.);
 float a=abs(la)*57.2958;float band=.05*exp(-pow(a/9.,2.))-.075*exp(-pow((a-24.)/9.,2.))+.06*exp(-pow((a-52.)/14.,2.));
 float c=smoothstep(.5,.72,n+band+(d-.5)*.2);o=vec4(c*(.72+.4*d),0.,0.,1.);}`;

/** 空と地球。宇宙の長さは 1000 km、地球の中心が原点 */
export const SKY_F = `${HEAD}${NOISE}${DUSK}in vec2 vT;out vec4 o;
uniform vec3 uEye,uX,uY,uZ,uSun,uE,uN,uU;uniform float uPix,uLow,uDrift;uniform sampler2D uDay,uNight,uCloud;
uniform vec3 uC[4],uCol[4];uniform vec2 uRad[4];
const float R=6.378137,PI=3.14159265;
vec2 ll(vec3 n){return vec2(atan(n.y,n.x)/(2.*PI)+.5,.5-asin(clamp(n.z,-1.,1.))/PI);}
vec3 stars(vec3 d){vec3 c=vec3(0.);for(int k=0;k<2;k++){float s=k==0?70.:150.;vec3 q=d*s,i=floor(q);float h=h3(i+float(k)*31.);if(h>(k==0?.982:.975)){vec3 f=vec3(h3(i+1.7),h3(i+5.1),h3(i+9.3))*.6+.2;float r=length(q-i-f)/s/uPix;float b=pow(h3(i+3.3),4.)*1.3+.12;c+=b*exp(-r*r*.9)*mix(vec3(1.,.86,.7),vec3(.75,.86,1.),h3(i+6.6));}}return c;}
void main(){vec3 d=normalize(uZ+uX*vT.x+uY*vT.y);vec3 c=vec3(0.);
 if(uLow<.999){
 float b=dot(uEye,d),cc=dot(uEye,uEye)-R*R,q=b*b-cc;vec3 st=stars(d);
 if(q>0.&&b<0.){
  float t=-b-sqrt(q);vec3 P=uEye+d*t,N=P/R;vec2 uv=ll(N);float nv=max(-dot(N,d),0.);
  float px=t*uPix/max(sqrt(nv),.3),lod=log2(px/(2.*PI*R/4096.))-.45;
  vec3 a=pow(textureLod(uDay,uv,lod).rgb,vec3(2.2));
  float sea=smoothstep(.0,.035,a.b-a.r*1.25);
  a=mix(a*1.25+.004,a*1.05+vec3(.004,.012,.024),sea);
  a=mix(vec3(dot(a,vec3(.3,.59,.11))),a,.74);
  float cl=textureLod(uCloud,uv+vec2(uDrift,0.),max(lod-1.,0.)).r;
  float sh=textureLod(uCloud,uv+vec2(uDrift,0.)+vec2(dot(uSun,normalize(vec3(-N.y,N.x,1e-4))),0.)*.0016,max(lod-1.,0.)).r;
  float nl=dot(N,uSun),day=smoothstep(-.14,.55,nl);
  vec3 hz=vec3(.22,.38,.7);
  vec3 col=a*(day*2.1*(1.-.5*sh)+.09);
  vec3 H=normalize(uSun-d);col+=sea*day*vec3(1.,.85,.65)*(pow(max(dot(N,H),0.),260.)*.32+pow(max(dot(N,H),0.),24.)*.035)*(1.-cl);
  col+=pow(textureLod(uNight,uv,max(lod-1.,0.)).r,1.8)*vec3(1.,.66,.32)*1.1*(1.-smoothstep(-.1,.25,nl))*(1.-cl*.7);
  col=mix(col,vec3(.95,.97,1.)*(day*1.05+.05),cl*.8);
  float f=pow(1.-nv,2.6);col=mix(col,hz*(day*1.25+.04),clamp(f*.92+.07,0.,1.));
  col+=vec3(.9,.42,.2)*.045*exp(-pow((nl-.02)/.1,2.));
  c=col;
  /* 擬似距離の球が地面と交わる線 */
  for(int k=0;k<4;k++){if(uRad[k].y<=0.)continue;vec3 v=P-uC[k];float l=length(v);vec3 n=v/l;float g=length(n-dot(n,N)*N),e=abs(l-uRad[k].x)/max(g,.05)/px;
   float line=exp(-e*e/3.2),soft=exp(-e/9.)*.32;c=mix(c,c*.35,exp(-e*e/30.)*.55*uRad[k].y);c+=uCol[k]*(line*1.3+soft)*uRad[k].y;}
 }else{
  float m=b<0.?length(uEye-d*b):1e3,h=m-R;float g=exp(-max(h,0.)/.085);
  vec3 n=normalize(uEye-d*b);float day=smoothstep(-.2,.5,dot(n,uSun));
  c=st*(1.-g)+vec3(.2,.42,1.)*g*(day*.95+.03);
 }}
 if(uLow>.001){vec3 l=vec3(dot(d,uE),dot(d,uU),dot(d,uN));vec3 s=dusk(l);
  float e=max(l.y,.0);vec2 q=l.xz/(e+.22);float cl=smoothstep(.5,.85,f2(q*vec2(1.1,2.3)+vec2(2.,uDrift*60.)))*smoothstep(.02,.2,l.y);
  float k=.5+.5*dot(normalize(l.xz+1e-5),uGlow.xz);s=mix(s,mix(vec3(.12,.14,.24),vec3(.85,.42,.34),pow(k,2.)*(1.-e)),cl*.5);
  c=mix(c,s,uLow);}
 c=tone(c);c+=(h2(gl_FragCoord.xy)-.5)/255.;o=vec4(c,1.);}`;

/** 街・人・衛星 */
export const BODY_V = `${HEAD}layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;layout(location=2) in vec2 aT;layout(location=3) in vec3 aC;layout(location=4) in float aM;layout(location=5) in vec4 aI;
uniform mat4 uVP,uM;uniform bool uInst;out vec3 vP;out vec3 vQ;out vec3 vN;out vec2 vT;out vec3 vC;flat out int vM;
void main(){vec3 p=aP,n=aN;vQ=aP;if(uInst){float c=cos(aI.w),s=sin(aI.w),k=.86+.28*fract(aI.w*7.3);p=vec3(p.x*c-p.z*s,p.y,p.x*s+p.z*c)*k+aI.xyz;n=vec3(n.x*c-n.z*s,n.y,n.x*s+n.z*c);}
 vec4 w=uM*vec4(p,1.);vP=w.xyz;vN=mat3(uM)*n;vT=aT;vC=aC;vM=int(aM+.5);gl_Position=uVP*w;}`;
export const BODY_F = `${HEAD}${NOISE}${DUSK}in vec3 vP;in vec3 vQ;in vec3 vN;in vec2 vT;in vec3 vC;flat in int vM;out vec4 o;
uniform vec3 uEye,uSunL;uniform sampler2DArray uTex;uniform float uFade,uTall;uniform bool uSpace;uniform vec3 uTint;
const vec3 LAMP=vec3(1.,.74,.45);
vec3 lamps(vec3 P,vec3 N){vec3 s=vec3(0.);if(abs(P.x)>60.||P.z<-262.||P.z>62.)return s;float k=floor((P.z)/24.+.5);
 for(int i=-1;i<=1;i++)for(int e=-1;e<=1;e+=2){vec3 v=vec3(float(e)*6.5,7.9,clamp((k+float(i))*24.,-240.,48.))-P;float r=dot(v,v);v/=sqrt(r);s+=LAMP*(max(dot(N,v),0.)*.85+.12)*max(v.y+.15,0.)*27./(r+22.);}return s;}
vec3 lit(float h){return h<.62?vec3(1.,.72,.42):h<.86?vec3(1.,.87,.68):vec3(.78,.9,1.);}
vec3 room(vec2 p,vec2 sz,float dep,vec3 v,float h){vec3 d=vec3(v.x,v.y,max(v.z,.02));
 float tx=((d.x>0.?sz.x:0.)-p.x)/(abs(d.x)<1e-4?1e-4:d.x),ty=((d.y>0.?sz.y:0.)-p.y)/(abs(d.y)<1e-4?1e-4:d.y),tz=dep/d.z;float t=min(tx,min(ty,tz));vec3 q=vec3(p,0.)+d*t;
 float g=1.-.35*q.z/dep;
 if(t==ty)return d.y>0.?vec3(.95)*(.75+1.6*step(.35,fract(q.z*.5))*step(abs(q.x/sz.x-.5),.32)):vec3(.24,.2,.17)*g;
 if(t==tx)return vec3(.72,.69,.64)*g;
 float f=step(q.y/sz.y,.38+.3*h1(floor(q.x*1.3)+h*77.));return mix(vec3(.66,.63,.58),vec3(.22,.2,.19),f)*g;}
vec3 facade(int st,vec3 N,vec3 V){vec2 uv=vT;vec3 T=normalize(cross(vec3(0,1,0),N));
 vec2 cell=st==20?vec2(1.5,3.9):st==21?vec2(3.1,3.45):st==22?vec2(3.7,3.):vec2(4.4,4.6);
 vec2 lo=st==20?vec2(.05,.95):st==21?vec2(.62,.95):st==22?vec2(.5,.25):vec2(.16,.42),hi=st==20?vec2(1.45,3.72):st==21?vec2(2.48,2.95):st==22?vec2(3.2,2.4):vec2(4.24,3.55);
 vec2 id=floor(uv/cell),f=uv-id*cell,w=fwidth(uv)+1e-4;
 vec2 a=smoothstep(lo-w,lo+w,f)*(1.-smoothstep(hi-w,hi+w,f));float win=a.x*a.y;
 float grp=st==20?3.:1.;vec2 rid=vec2(floor(id.x/grp),id.y);float h=h2(rid+.37),hh=h2(rid*1.7+9.1);
 float on=st==23?step(h,.82):st==20?step(h2(vec2(rid.y,floor(rid.x/4.))+3.),.42)*step(h,.8):st==21?step(h,.44):step(h,.5);
 vec3 v=vec3(dot(V,T),V.y,-dot(V,N));vec2 rp=vec2(uv.x-rid.x*grp*cell.x,f.y);
 vec3 in3=room(rp,vec2(cell.x*grp,cell.y),st==23?6.:4.5,v,h);
 float far=smoothstep(.3,.8,max(w.x/cell.x,w.y/cell.y));in3=mix(in3,vec3(.55),far);
 if(st==22||st==21){float cu=step(.45,hh);vec3 cs=vec3(.62,.58,.5)*(.85+.15*sin(uv.x*38.));in3=mix(in3,cs,cu*step(fract(hh*9.),.7));}
 vec3 lc=lit(hh)*(st==23?1.5:.5+.6*fract(hh*13.));
 vec3 gl=in3*lc*on+vec3(.012,.016,.024)*(1.-on);
 vec3 Nn=normalize(N+(vec3(h2(id+.1),h2(id+.7),h2(id+1.3))-.5)*.022);vec3 r=reflect(V,Nn);r.y=abs(r.y);
 float fr=(st==20?.2:.05)+.8*pow(1.-max(-dot(V,Nn),0.),4.);
 gl=mix(gl,dusk(r)*.95,clamp(fr,0.,1.)*(uTall));
 /* 窓の上の縁の影と、階の境 */
 gl*=1.-.45*smoothstep(hi.y-.42,hi.y,f.y)*(st==20?.4:1.);
 vec3 am=mix(vec3(.1,.1,.12),dusk(normalize(vec3(N.x,.55,N.z)))*1.15,.8),L=am+lamps(vP,N)+max(dot(N,uGlow),0.)*vec3(.4,.2,.12);
 float gr=.9+.2*f2(uv*.7);vec3 wc=vC*gr;
 if(st==20){wc=mix(vC*.5,vC*.32,step(f.y,.9));}
 if(st==21){wc*=1.-.18*smoothstep(.1,0.,abs(f.y-3.4))-.2*(smoothstep(lo.x-.14,lo.x-.1,f.x)*(1.-smoothstep(hi.x+.1,hi.x+.14,f.x))*smoothstep(lo.y-.14,lo.y-.1,f.y)*(1.-smoothstep(lo.y,lo.y+.02,f.y)));}
 if(st==22){float rail=smoothstep(.02,.04,f.y)*(1.-smoothstep(1.05,1.08,f.y));float sl=smoothstep(2.72,2.75,f.y);vec3 deep=wc*.45;wc=mix(deep,wc*1.1,max(rail,sl));win*=1.-rail;}
 if(st==23){float sg=smoothstep(3.72,3.76,f.y)*(1.-smoothstep(4.36,4.4,f.y));float s=h2(vec2(id.x,3.));vec3 sc=.35+.3*cos(6.28*(s+vec3(0.,.33,.67)));wc=mix(wc*.55,sc*.5,sg);L+=sg*step(.3,s)*1.1;}
 return mix(wc*L,gl,win);}
void main(){vec3 N=normalize(vN);vec3 E=vP-uEye;float dist=length(E);vec3 V=E/dist;if(!uSpace&&(vM==9||vM==3)&&dist<7.&&h2(gl_FragCoord.xy)>smoothstep(3.6,6.6,dist))discard;if(vM!=9&&dot(N,V)>0.)N=-N;vec3 a=vC,c;
 if(vM<8)a*=texture(uTex,vec3(vT,float(vM))).rgb;
 if(uSpace){
  float nl=max(dot(N,uSunL),0.);vec3 r=reflect(V,N);float sp=pow(max(dot(r,uSunL),0.),vM==12?14.:40.);
  if(vM==12){vec3 q=vQ*3.1;N=normalize(N+(vec3(n3(q*2.3),n3(q*2.3+4.),n3(q*2.3+8.))-.5)*1.1);r=reflect(V,N);nl=max(dot(N,uSunL),0.);sp=pow(max(dot(r,uSunL),0.),10.);c=a*(nl*1.15+.2)+vec3(1.,.8,.45)*sp*1.3;}
  else if(vM==13){vec2 g=abs(fract(vT*vec2(3.,3.)*.72)-.5);float ln=smoothstep(.46,.49,max(g.x,g.y));c=mix(a,vec3(.35,.38,.45),ln*.5)*(nl*1.3+.22)+vec3(.55,.7,1.)*sp*.5+vec3(.03,.06,.15)*pow(1.-abs(dot(N,V)),2.);}
  else c=a*(nl*1.25+.2)+sp*.12;
  o=vec4(tone(c*uTint),uFade);return;}
 if(vM==10){c=a;}
 else if(vM>=20)c=facade(vM,N,V);
 else{
  vec3 am=mix(vec3(.075,.08,.1),dusk(normalize(vec3(N.x*.8,max(N.y,.0)+.42,N.z*.8)))*1.25,N.y*.4+.6);
  vec3 L=am+lamps(vP,vM==9?normalize(N+vec3(0.,.6,0.)):N)+max(dot(N,uGlow),0.)*vec3(.5,.26,.14);
  c=a*L;
  if(vM==11||vM==14){vec3 r=reflect(V,N);r.y=abs(r.y);float fr=.05+.6*pow(1.-max(-dot(V,N),0.),4.);c+=dusk(r)*fr*(vM==11?1.6:1.);vec3 h=lamps(vP+r*3.,N);c+=h*.05;}
  if(vM==0){vec3 r=reflect(V,normalize(N+vec3((f2(vP.xz*vec2(3.,.8))-.5)*.035,0.,(f2(vP.xz*vec2(3.,.8)+9.)-.5)*.05)));r.y=abs(r.y);c+=dusk(r)*.2*pow(1.-max(-dot(V,N),0.),4.);}
 }
 vec3 f=dusk(normalize(vec3(V.x,V.y>0.?V.y*.5+.03:V.y+.03,V.z)));c=mix(c,f,1.-exp(-pow(dist/430.,1.6)));
 o=vec4(tone(c),uFade);}`;

/** 光の線・粒・輪。位置は画面の座標で受け取る */
export const INK_V = `${HEAD}layout(location=0) in vec3 aP;layout(location=1) in vec2 aT;layout(location=2) in vec4 aC;layout(location=3) in float aK;out vec2 vT;out vec4 vC;flat out int vK;void main(){vT=aT;vC=aC;vK=int(aK+.5);gl_Position=vec4(aP,1.);}`;
/** 0: 線（幅の向きに柔らかく消える）、1: 光の点、2: 輪、3: 塗った丸 */
export const INK_F = `${HEAD}in vec2 vT;in vec4 vC;flat in int vK;out vec4 o;
void main(){float a;if(vK==0){float x=abs(vT.x);a=exp(-x*x*7.)*.75+exp(-x*x*45.);a*=1.-smoothstep(.85,1.,x);}
 else{float r=length(vT);if(r>1.)discard;if(vK==1)a=exp(-r*r*18.)*1.1+exp(-r*r*3.6)*.32*(1.-r);else if(vK==2){float w=fwidth(r)*1.3+.012;a=1.-smoothstep(0.,w*1.6,abs(r-.9));a+=.12*smoothstep(.3,.9,r)*step(r,.9);}else{float w=fwidth(r);a=1.-smoothstep(1.-w*1.5,1.,r);}}
 a=min(a,1.);if(vK==3)o=vec4(vC.rgb*a*vC.a,a*vC.a);else o=vec4(vC.rgb*a*vC.a,a*vC.a*.35);}`;

/** 雲を抜ける間の霧 */
export const HAZE_F = `${HEAD}${NOISE}in vec2 vT;out vec4 o;uniform float uA,uZoom,uAsp,uHi;
void main(){vec2 p=vT*vec2(uAsp,1.);float s=0.,w=0.;for(int k=0;k<3;k++){float z=fract(uZoom+float(k)/3.),g=sin(z*3.14159);s+=g*f2(p*exp2(mix(-.6,2.6,z))+float(k)*31.7);w+=g;}
 s/=w;float d=smoothstep(.28,.62,s+(uA-.5)*1.3);vec3 c=mix(mix(vec3(.2,.21,.3),vec3(.42,.38,.46),s),mix(vec3(.55,.62,.74),vec3(.9,.93,.97),s),uHi);float a=clamp(uA*uA*.9+d*uA,0.,1.);o=vec4(c*a,a);}`;
