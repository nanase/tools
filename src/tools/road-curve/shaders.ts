/** 立体図のシェーダ（WebGL2）。つや M は 0〜1 が車と白線、10 が舗装（色と水たまりをここで作る）、−1 が光を当てない空 */
export const VERT = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec3 c; layout(location=3) in float g;
uniform mat4 vp, m, sh; out vec3 P,N,C,S; out float M;
void main(){ vec4 w=m*vec4(p,1.); P=w.xyz; N=mat3(m)*n; C=c; M=g; vec4 s=sh*w; S=s.xyz*.5+.5; gl_Position=vp*w; }`;
export const FRAG = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 P,N,C,S; in float M; out vec4 o;
uniform vec3 eye,sky,up,down,sun,dir,tint,focus; uniform vec2 fog; uniform float glow,alpha,road,dark; uniform sampler2DShadow shadow;
float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ return .5*vn(p)+.25*vn(p*2.1+7.)+.125*vn(p*4.3+3.)+.0625*vn(p*8.7); }
vec3 env(vec3 r){ float t=r.z*.5+.5; vec3 c=mix(down*.8,up*1.15,smoothstep(.35,.62,t)); return c+sun*.5*smoothstep(.86,.98,dot(r,dir)); }
void main(){
  if(M<-.5){ o=vec4(C*tint,1.); return; }
  vec3 n=normalize(N), v=normalize(eye-P); if(dot(n,v)<0.)n=-n; float g=M; vec3 c=C*tint; float spec=0.,refl=0.;
  float far=length(P.xy-focus.xy);
  if(M>9.5){
    vec2 q=P.xy; g=.05; float fine=1.-smoothstep(14.,60.,far), mid=1.-smoothstep(90.,260.,far);
    float n1=fbm(q*.13), n2=fbm(q*5.), n3=vn(q*vec2(.021,.027)+4.);
    c=dark>.5?vec3(.20,.215,.235):vec3(.53,.545,.56);
    c*=.88+.12*n1+.12*n3+fine*(.13*(vn(q*34.)-.5)+.09*(n2-.5));
    // 舗装の継ぎ目。20 m おき
    vec2 fw=fwidth(q)+1e-4, a=abs(fract(q/20.+.5)-.5)*20.; vec2 ln=(1.-smoothstep(vec2(.05),vec2(.05)+fw*1.2,a))*clamp(.1/fw,0.,1.);
    c*=1.-.32*max(ln.x,ln.y)*mid;
    if(road>.5){ float pud=smoothstep(.36,.62,fbm(q*vec2(.09,.13)+9.)); c*=mix(.74,.58,pud); refl=.12+.4*pud; g=.12; n=normalize(n+vec3(vn(q*7.)-.5,vn(q*7.+4.)-.5,0.)*.05*(1.-pud*.7)*fine); }
  }
  float nl=max(0.,dot(n,dir)), sh=1.;
  if(all(greaterThan(S,vec3(0.)))&&all(lessThan(S,vec3(1.)))){ sh=0.; vec2 px=1./vec2(textureSize(shadow,0)); for(int y=-1;y<2;y++)for(int x=-1;x<2;x++) sh+=texture(shadow,vec3(S.xy+vec2(x,y)*px*1.2,S.z-.0003-.0012*(1.-nl))); sh/=9.; }
  vec3 h=normalize(v+dir); float fr=pow(1.-max(0.,dot(n,v)),5.);
  vec3 amb=mix(down,up,n.z*.5+.5); vec3 col=c*(amb+sun*nl*sh);
  spec=pow(max(0.,dot(n,h)),mix(12.,110.,min(1.,g)))*min(1.,g)*1.1*sh;
  float rf=clamp(refl+ (M<9.5? g*g*.55:0.),0.,1.); rf=mix(rf,1.,fr*min(1.,g*1.1+refl));
  vec3 er=env(reflect(-v,n)); col=mix(col,er*(M<9.5?mix(vec3(1.),c*1.25,.75):vec3(1.)),rf*(M<9.5?1.:.8)); col+=sun*spec;
  col=mix(col,C*tint,glow);
  float f=smoothstep(fog.x,fog.y,far); o=vec4(mix(col,sky,f),alpha*(1.-f*step(alpha,.999)));
}`;
/** 太陽から見た奥行きだけを描く */
export const SHADOW_VERT = `#version 300 es
layout(location=0) in vec3 p; uniform mat4 sh,m; void main(){ gl_Position=sh*m*vec4(p,1.); }`;
export const SHADOW_FRAG = `#version 300 es
precision mediump float; void main(){}`;
