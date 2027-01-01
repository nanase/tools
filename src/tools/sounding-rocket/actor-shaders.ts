/** 機体・発射台・炎・煙・パラシュートのシェーダ */
import { AIR, HEAD, NOISE, TONE } from './glsl';

/** 機体・発射台・傘など、面でできた物 */
export const VS_SOLID = `${HEAD}${AIR}
layout(location=0) in vec3 p;layout(location=1) in vec3 n;layout(location=2) in vec4 c;
uniform mat3 uM,uCam;uniform vec3 uT,uUp;uniform vec2 uAsp;uniform float uH0,uScale,uFlat;uniform vec4 uSoil;
/* 傘の動き: 時刻・開き具合の変化・縁の波・縁の布のはためき */
uniform vec4 uWave;
out vec3 vN,vC,vV,vL,vTr,vS;out float vMt,vH,vD;
void main(){
  vec3 P=p;
  if(uWave.y+uWave.w>0.){
    float t=uWave.x,a=atan(p.z,p.x),k=smoothstep(.3,1.,length(p.xz)),d=max(0.,c.w-3.);
    P.xz*=1.+uWave.y*(sin(t*2.6)+.5*sin(t*4.3+1.))+uWave.z*k*(sin(a*3.-t*2.1)+.7*sin(a*5.+t*3.3));
    P.y+=k*(uWave.y*-.8*sin(t*2.6)+uWave.z*.7*sin(a*4.+t*5.));
    P+=uWave.w*d*vec3(cos(a),.35,sin(a))*(sin(a*9.-t*17.)+.6*sin(a*23.+t*29.));
    P+=uWave.w*d*vec3(-sin(a),0.,cos(a))*.7*sin(a*13.+t*21.);
  }
  vec3 q=uM*(P*uScale)+uT;vMt=c.w;
  /* 影: 太陽の向きに沿って地面へつぶす */
  if(uFlat>0.)q-=uSun*(dot(q,uSoil.xyz)-uSoil.w-.05)/dot(uSun,uSoil.xyz);
  vD=dot(q,uSoil.xyz)-uSoil.w;
  /* つぶれた形でも法線が正しくなるよう、各軸の長さで割る */
  vN=uM*(n/vec3(dot(uM[0],uM[0]),dot(uM[1],uM[1]),dot(uM[2],uM[2])));vC=c.rgb;float d=length(q);vV=q/max(d,1e-3);
  vL=vec3(0.);vTr=vec3(1.);if(d>30.)march(uH0,uUp,vV,uH0>ATOP?0.:0.,d,6,1.4,vL,vTr);
  vec3 g=q+uUp*(RE+uH0);float r=max(RE+1.,length(g));vH=r-RE;vS=sunT(r,dot(g/r,uSun));
  vec3 e=q*uCam;gl_Position=vec4(e.x/uAsp.x,e.y/uAsp.y,(log2(1.+max(0.,e.z)*8.)*.0833-1.)*e.z,e.z);
}`;
export const FS_SOLID = `${HEAD}${TONE}
uniform vec3 uSun,uSky,uUp;uniform float uFlat,uGlow,uWet;in vec3 vN,vC,vV,vL,vTr,vS;in float vMt,vH,vD;out vec4 o;
void main(){
  if(uFlat>0.){o=vec4(0.,0.,0.,uFlat);return;}
  /* 水面より下は見えない */
  if(uWet>0.&&vD<0.)discard;
  vec3 n=normalize(vN);if(dot(n,vV)>0.)n=-n;
  float cl=vMt>1.5?1.:0.,mt=vMt>.5&&vMt<1.5?1.:0.,nl=dot(n,uSun),w=max(0.,nl);
  /* 布は、裏からの光も透ける */
  if(cl>0.)w=max(nl,0.)+.35*max(-nl,0.);
  float up=dot(n,uUp),air=exp(-vH/7000.);vec3 S=vS,gr=(S*uSun.y+uSky*air)*vec3(.36,.31,.25),sk=uSky*air;
  vec3 am=mix(gr,sk,.5+.5*up);
  vec3 R=reflect(vV,n),h=normalize(uSun-vV);float ru=dot(R,uUp),f=pow(1.-max(0.,-dot(n,vV)),5.);
  vec3 env=mix(gr/PI,sk/PI*1.2,smoothstep(-.12,.12,ru));
  float a=mt>0.?.09:.05,nh=max(0.,dot(n,h)),D=a/(PI*pow(nh*nh*(a-1.)+1.,2.));
  vec3 F0=mt>0.?vC:vec3(.04),F=F0+(1.-F0)*f*(mt>0.?.6:.5);
  vec3 c=vC*(1.-mt*.75)/PI*(S*w+am)+(cl>0.?vec3(0.):F*(env+S*min(D,14.)*.25*step(0.,nl)));
  c+=vC*uGlow;
  o=vec4(tone(c*vTr+vL),1.);
}`;
/** 煙・炎・砂ぼこりの粒 */
export const VS_PUFF = `${HEAD}${AIR}
layout(location=0) in vec4 a;layout(location=1) in vec4 b;layout(location=2) in vec4 c;
uniform mat3 uCam;uniform vec3 uUp;uniform vec2 uAsp;uniform float uH0,uPx;
out vec2 vQ;out vec3 vL,vTr,vS;out vec4 vB,vC;out float vH;flat out vec2 vRot;
void main(){
  vec2 k=vec2(gl_VertexID&1,(gl_VertexID>>1)&1)*2.-1.;vQ=k;
  vec3 q=a.xyz;float d=length(q),R=a.w;vec3 e=q*uCam;
  /* 画素より細くなったら、太さを保って薄くする */
  float m=uPx*max(.01,e.z)*.75;vB=b;vC=c;if(R<m){vB.w*=R/m;R=m;}
  vec3 v=q/max(d,1e-3);vL=vec3(0.);vTr=vec3(1.);if(d>60.)march(uH0,uUp,v,0.,d,5,1.4,vL,vTr);
  vec3 g=q+uUp*(RE+uH0);float r=max(RE+1.,length(g));vH=r-RE;vS=sunT(r,dot(g/r,uSun));
  vRot=vec2(cos(c.x*6.28),sin(c.x*6.28));
  e.xy+=k*R;float z=max(e.z-R*.4,e.z*.3);
  gl_Position=e.z<.02?vec4(2.,2.,2.,1.):vec4(e.x/uAsp.x,e.y/uAsp.y,(log2(1.+max(0.,z)*8.)*.0833-1.)*e.z,e.z);
}`;
export const FS_PUFF = `${HEAD}${NOISE}${TONE}
uniform vec3 uSun,uSky,uUp;uniform mat3 uCam;uniform sampler2D tD;in vec2 vQ;in vec3 vL,vTr,vS;in vec4 vB,vC;in float vH;flat in vec2 vRot;out vec4 o;
void main(){
  float r2=dot(vQ,vQ);if(r2>1.)discard;
  if(vC.y>.5){
    /* 炎。中心ほど白く、外へ赤くなる */
    float g=pow(1.-r2,3.);vec3 c=1.-exp(-vB.rgb*g*vB.w);o=vec4(c,min(.6,c.r*.5));return;}
  vec2 q=mat2(vRot.x,vRot.y,-vRot.y,vRot.x)*vQ;
  vec2 u=q*.13+vC.x*vec2(7.3,3.1);float n=textureLod(tD,u,3.2).z*.6+textureLod(tD,u*2.7+.2,2.6).z*.4;
  float z=sqrt(1.-r2),dn=smoothstep(.0,.9,z*(.25+1.9*n)-.2);
  float al=1.-exp(-vB.w*dn*z*2.2);if(al<.002)discard;
  float n2=textureLod(tD,u+vec2(.02,0.),3.2).z,n3=textureLod(tD,u+vec2(0.,.02),3.2).z;
  vec3 N=normalize(uCam*vec3(vQ+vec2(n-n2,n-n3)*9.,-z*.9));
  float nl=dot(N,uSun),w=clamp(nl*.55+.5,0.,1.);w=mix(w,.62,exp(-vB.w*1.5));
  float air=exp(-vH/7000.);vec3 gr=(vS*uSun.y+uSky*air)*vec3(.36,.31,.25);
  /* 太陽の側から見ると透けて明るい */
  float fw=pow(max(0.,dot(normalize(uCam*vec3(0.,0.,1.)),uSun)),4.)*.6;
  vec3 c=vB.rgb*(vS*(w*.95+fw)+mix(gr,uSky*air,.5+.5*dot(N,uUp))*.8)/PI+vB.rgb*vC.z*vec3(3.,1.5,.5);
  al*=smoothstep(1.,.45,r2);
  o=vec4(tone(c*vTr+vL)*al,al);
}`;
