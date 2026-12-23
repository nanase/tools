/** 立体の図: 銅箔と誘電体を 1 枚ずつ持ち上げ、ビアを銅の柱で見せる。上はレジストの膜 */
export const LIFT_GLSL = `
float drop(vec2 p,float g){return smoothstep(-g*.55,g*.55,rbox(p+lean()*g,uB,.05));}
void render(vec3 ro,vec3 rd,vec2 scr,out vec4 col,out vec4 flow){
  Hit h=Hit(1e4,vec3(0),0,vec4(0),0);flow=vec4(0);
  float ft=.012,air=uNL>1?uZ[0]-uTh[0]-uZ[1]:.42;
  for(int k=0;k<uNL;k++){
    int i=rd.z<0.?k:uNL-1-k;
    hitFoil(i,uZ[i],ro,rd,h);
    if(uTh[i]>0.)hitSlab(uZ[i]-uTh[i],uZ[i],uB,i,ro,rd,h);
    else hitSlab(uZ[i]-ft,uZ[i],uB,9,ro,rd,h);
  }
  for(int v=0;v<uNV;v++)hitRod(uVia[v].xy,uVr*.62,uZ[int(uVia[v].w)],uZ[int(uVia[v].z)],v,ro,rd,h);
  col=vec4(0);
  vec3 p=ro+rd*h.t;
  if(h.kind>0){
    vec3 c;float up=h.id<9?float(h.id):float(uNL-1);
    float sh=(up>.5||uNL==1)&&rd.z<0.&&h.kind!=5?mix(uNL==1?.86:.70,1.,drop(p.xy,air+.02)):1.;
    if(h.kind<=2){
      c=metal(h.f.w>.5?GOLD:CU,h.n,scr,(vnoise(p.xy*vec2(40.,40.))-.5));
      if(h.kind==2)c*=.72;
      flow=flowOf(h.f);if(h.kind==2)flow.z=0.;
      c*=mix(1.,sh,.7);
    }else if(h.kind==3){
      if(h.id==9)c=matte(rd.z>0.?mix(MASK*1.2,MASKCU,smoothstep(uHw*.3,-uHw*.3,foil(uNL-1,p.xy).x)):MASK*2.,h.n)+gloss(h.n,scr)*.35;
      else c=matte(fr4(p.xy),h.n)+gloss(h.n,scr)*.16;
      int L=h.id==9?uNL-1:h.id;
      if(rd.z<0.){
        float d=foil(L,p.xy+lean()*uHc*.9).x;c*=mix(.62,1.,smoothstep(-uHc*.3,uHc*.9,d));
      }
      c*=sh;
    }else if(h.kind==4){c=h.id==9?matte(MASK*1.8,h.n):matte(edge(p.z,p.x+p.y),h.n);c*=mix(1.,sh,.4);}
    else{c=metal(CU*1.02,h.n,scr,0.);}
    col=vec4(c,1.);
  }
  /* 上のレジストの膜（端子の所だけ丸く開く） */
  float t=(uFilm-ro.z)/rd.z;
  if(t<h.t&&abs(rd.z)>.01){
    vec2 q=ro.xy+rd.xy*t;float d=rbox(q,uB,.05),px=1./uSc;
    for(int v=0;v<2;v++)if(uTm[v].z<.5)d=max(d,uTr*1.5-length(q-uTm[v].xy));
    float a=smoothstep(px*.5,-px*.5,d);
    if(a>0.){
      vec3 n=vec3(0,0,rd.z<0.?1.:-1.);float rim=smoothstep(px*2.4,px*.6,-d);
      float body=.20+rim*.45,g=gloss(n,scr)*.55;
      vec3 c=MASK*2.6+rim*vec3(.05,.22,.11);
      col=over(vec4(c*body+g,min(1.,body+g*.6))*a,col);flow.z*=1.-a*.15;
    }
  }
  /* 床の影 */
  if(rd.z<0.&&col.a<1.){vec3 g=ro+rd*((uBot-.10-ro.z)/rd.z);col=over(col,vec4(0,0,0,.29*smoothstep(.16,-.22,rbox(g.xy+lean()*.10,uB,.1))));}
}`;
