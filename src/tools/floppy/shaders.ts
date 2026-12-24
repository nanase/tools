/** 立体の図のシェーダ。磁気ディスクの面には、記録の色・セクタの境目・ヘッドのあるトラックを描く */
export const VERT = `#version 300 es
layout(location=0) in vec3 p;layout(location=1) in vec3 n;
uniform mat4 M,V,L;
out vec3 at,nrm,own;out vec4 lit;
void main(){vec4 q=M*vec4(p,1.);at=q.xyz;nrm=mat3(M)*n;own=p;lit=L*q;gl_Position=V*q;}`;

export const FRAG = `#version 300 es
precision highp float;precision highp sampler2DShadow;
in vec3 at,nrm,own;in vec4 lit;out vec4 o;
uniform vec3 eye,sun,col,low,high,ring;
/* 材質: 金属らしさ・粗さ・不透明度・磁気ディスクなら 1 */
uniform vec4 mat;
/* 円板: ヘッドのトラック・トラック 0 の半径・ぶれの幅（周）・トラックの光の強さ */
uniform vec4 disk;
uniform float size;uniform sampler2DShadow depth;uniform sampler2D record;
float shade(){
 vec3 c=lit.xyz*.5+.5;
 if(c.x<0.||c.x>1.||c.y<0.||c.y>1.)return 1.;
 float s=0.;
 for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)s+=texture(depth,vec3(c.xy+vec2(i,j)*1.4/size,c.z-.0012));
 return s/9.;
}
/* 映り込む部屋の明かり */
vec3 room(vec3 r,float ro){
 vec3 c=mix(low*.42,high,smoothstep(-.25-ro,.9,r.z));
 float a=smoothstep(.55-ro*.4,.75+ro*.3,dot(r,normalize(vec3(-.55,.35,.75)))),b=smoothstep(.8-ro*.4,.95,dot(r,normalize(vec3(.8,-.45,.4))));
 return c+a*.75*(1.-ro*.5)+b*.4*(1.-ro*.6);
}
void main(){
 vec3 N=normalize(nrm),V=normalize(eye-at);
 if(dot(N,V)<0.)N=-N;
 vec3 base=col;float metal=mat.x,ro=mat.y,al=mat.z,glow=0.;
 if(mat.w>.5){
  ro=.22;metal=.25;
  float r=length(own.xy),an=fract(atan(-own.x,own.y)/6.2831853),c=(disk.y-r)/.1875;
  if(r>12.4&&abs(N.z)>.5){
   /* 円の向きに細い筋があるので、照りが中心から外へ伸びる */
   float th=dot(normalize(sun+V),normalize(vec3(-at.y,at.x,0.)));
   base+=vec3(.16,.13,.11)*pow(max(0.,1.-th*th),40.);
   if(c>-.5&&c<79.5){
    base*=.93+.07*step(.5,fract(c*.125));
    vec4 t=vec4(0.);
    for(int i=0;i<8;i++)t+=texture(record,vec2(fract(an+disk.z*(float(i)-3.5)/8.),(c+.5)/80.))/8.;
    base=mix(base,t.rgb*.85,t.a*.8);glow+=t.a*.35;
    float s=fract((an*12500.-146.)/682.);
    base+=.1*(1.-smoothstep(0.,fwidth(an*18.33)*1.3,min(s,1.-s)))*step(an,.9938)*(1.-clamp(disk.z*30.,0.,1.));
   }
   float w=1.-smoothstep(1.2,1.2+fwidth(c)*1.2,abs(c-disk.x));
   base=mix(base,ring,w*.55*disk.w);glow+=w*.45*disk.w;
  }
 }
 float s=shade(),e=mix(90.,9.,ro);
 vec3 dif=base*(mix(low,high,N.z*.5+.5)*.42+vec3(1.,.97,.91)*max(0.,dot(N,sun))*s)*(1.-metal*.85);
 vec3 F=mix(vec3(.04),base,metal);
 F+=(1.-F)*pow(1.-max(0.,dot(N,V)),5.)*(1.-ro)*.45;
 float spec=pow(max(0.,dot(N,normalize(sun+V))),e)*(e+8.)/60.*s;
 vec3 c=dif+F*(room(reflect(-V,N),ro)*(.35+.4*s)+spec)+base*glow;
 c/=1.+max(0.,max(c.r,max(c.g,c.b))-.82);
 o=vec4(pow(clamp(c,0.,1.),vec3(1./2.2))*al,al);
}`;

/** 影の元になる深さだけを描く */
export const DEPTH_VERT = `#version 300 es
layout(location=0) in vec3 p;uniform mat4 M,L;void main(){gl_Position=L*M*vec4(p,1.);}`;
export const DEPTH_FRAG = `#version 300 es
precision mediump float;void main(){}`;
