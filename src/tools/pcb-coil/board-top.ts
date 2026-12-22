/** 真上から見た図: 表示窓いっぱいの緑の基板と、金めっきの配線。方眼と寸法はシルク印刷として上に重ねる */
export const TOP_GLSL = `/* 左上からの光 */
const vec2 FL=vec2(LK.x,-LK.y),SL=FL/LK.z;const vec3 UP=vec3(0,0,1);
/* 縁の丸い平らな金属の配線。ビアの丸は穴があく */
vec3 coin(vec2 p,vec2 u,vec4 f,float k,float px,float w){
  float b=max(uHw*.42,1.*k*px);vec2 g=f.x>-b*1.5?foilGrad(0,p):vec2(0);
  vec3 n=normalize(vec3(g*smoothstep(-b,0.,f.x)*1.05,1.));
  /* 圧延の筋は板の横の向きに通る */
  float gr=vnoise(vec2(u.x*.18,u.y*4.))-.5;
  vec3 m=metal(GOLD*(1.+.10*gr),vec3(n.x,-n.y,n.z),vec2(0),gr)*.94;
  m+=vec3(1.,.80,.55)*w*.28+vec3(1.,.86,.66)*max(dot(n.xy,FL),0.)*.55;
  if(f.w>.5){float d=1e3,r=1e3;for(int v=0;v<uNV;v++)if(uVia[v].z<.5)d=min(d,length(p-uVia[v].xy)/uVr);
    if(d<.5)m=mix(vec3(.07,.04,.02),m,smoothstep(.36,.46,d));}
  return m;
}
void render(vec3 ro,vec3 rd,vec2 scr,out vec4 col,out vec4 flow){
  flow=vec4(0);vec2 p=ro.xy,u=p*uSc/uRes.x*412.;float px=412./uRes.x,k=uRes.x/uSc/412.;
  /* u は図の単位。角の丸い基板と、四隅の金めっきの穴 */
  vec2 q=abs(u)-vec2(205.,125.)+7.;float bd=length(max(q,0.))+min(max(q.x,q.y),0.)-7.;
  float a=smoothstep(px*.6,-px*.6,bd);col=vec4(0);if(a<=0.)return;
  vec4 f=foil(0,p);float t=min(max(uHw*.5,1.3*k),(uP-2.*uHw)*.45);
  vec3 c=matte(MASK*1.22*(1.+.09*weave(p)+.05*(vnoise(u*.05)-.5)),UP);
  /* つや: 斜めに差す窓の光 */
  float s=(u.x*.80-u.y*.60)/200.,w=smoothstep(.34,.0,abs(s+.62))+.5*smoothstep(.10,.0,abs(s+.10));
  c+=vec3(.55,.95,.72)*w*.085;
  /* レジストの開いた縁の影と、金めっきの配線 */
  c*=mix(.42,1.,smoothstep(-t*.4,t*1.2,foil(0,p+SL*t).x));
  float e=smoothstep(.55*k*px,-.55*k*px,f.x);
  if(e>0.){vec3 m=coin(p,u,f,k,px,w);c=mix(c,m,e);}
  /* 四隅の穴 */
  float hd=length(abs(u)-vec2(184.,104.));
  if(hd<6.8){float ring=smoothstep(6.8,6.8-px,hd);c=mix(c,metal(GOLD,normalize(vec3((abs(u)-vec2(184.,104.))*sign(u)*.03,1.)),u/130.,0.),ring);}
  float hole=smoothstep(3.6,3.6-px,hd);
  c=mix(c,c*.45+vec3(.05,.16,.09),smoothstep(-px*2.6,-px*.6,bd)*.7);
  a*=1.-hole;col=vec4(c*a,a);
}`;
