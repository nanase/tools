/** カメラの立体の図のシェーダ */
export const VERT = `#version 300 es
layout(location=0) in vec3 p;layout(location=1) in vec3 n;
uniform mat4 M,V,L;
out vec3 at,nrm;out vec4 lit;
void main(){vec4 q=M*vec4(p,1.);at=q.xyz;nrm=mat3(M)*n;lit=L*q;gl_Position=V*q;}`;

export const FRAG = `#version 300 es
precision highp float;precision highp sampler2DShadow;
in vec3 at,nrm;in vec4 lit;out vec4 o;
uniform vec3 eye,sun,col,low,high;
/* 材質: 金属らしさ・粗さ・不透明度 */
uniform vec3 mat;
uniform float size;uniform sampler2DShadow depth;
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
 float metal=mat.x,ro=mat.y,al=mat.z;
 float s=shade(),e=mix(90.,9.,ro);
 vec3 dif=col*(mix(low,high,N.z*.5+.5)*.42+vec3(1.,.97,.91)*max(0.,dot(N,sun))*s)*(1.-metal*.85);
 vec3 F=mix(vec3(.04),col,metal);
 F+=(1.-F)*pow(1.-max(0.,dot(N,V)),5.)*(1.-ro)*.45;
 float spec=pow(max(0.,dot(N,normalize(sun+V))),e)*(e+8.)/60.*s;
 vec3 c=dif+F*(room(reflect(-V,N),ro)*(.35+.4*s)+spec);
 c/=1.+max(0.,max(c.r,max(c.g,c.b))-.82);
 o=vec4(pow(clamp(c,0.,1.),vec3(1./2.2))*al,al);
}`;

/** 影の元になる深さだけを描く */
export const DEPTH_VERT = `#version 300 es
layout(location=0) in vec3 p;uniform mat4 M,L;void main(){gl_Position=L*M*vec4(p,1.);}`;
export const DEPTH_FRAG = `#version 300 es
precision mediump float;void main(){}`;
