/** 積雲。発射台の 2.5 km 上から 1.1 km の厚さの層を、縮めた画面で奥行き方向に刻んで描き、引き伸ばして重ねる */
import { windAt } from './atmosphere';
import { DOWN } from './flight';
import { AIR, COVER, HEAD, NOISE, TONE, VS_QUAD } from './glsl';
import type { Prog } from './prog';
import { CLOUD } from './track';
import type { Frame, View, World } from './world';

export const THICK = 1100;
const CN = 512,
  VN = 64;
/* 端がつながる模様 */
const FS_COV = `${HEAD}${NOISE}uniform float uN;out vec4 o;
float tn(vec2 p,float w){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec2 a=mod(i,w),b=mod(i+1.,w);return mix(mix(hash(a+w),hash(vec2(b.x,a.y)+w),f.x),mix(hash(vec2(a.x,b.y)+w),hash(b+w),f.x),f.y);}
void main(){vec2 u=gl_FragCoord.xy/uN;float s=0.,a=.5,w=11.,m=0.;for(int i=0;i<5;i++){s+=a*tn(u*w,w);m+=a;a*=.52;w*=2.;}s/=m;
  float g=0.;a=.5;w=5.;m=0.;for(int i=0;i<4;i++){g+=a*tn(u*w,w);m+=a;a*=.5;w*=2.;}
  o=vec4(smoothstep(.57,.80,s),g/m,0.,1.);}`;
const FS_VOL = `${HEAD}${NOISE}uniform float uN,uZ;out vec4 o;
float h3(vec3 p){vec3 q=fract(p*.1031);q+=dot(q,q.zyx+31.32);return fract((q.x+q.y)*q.z);}
float tn(vec3 p,float w){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec3 a=mod(i,w)+w,b=mod(i+1.,w)+w;
  return mix(mix(mix(h3(a),h3(vec3(b.x,a.yz)),f.x),mix(h3(vec3(a.x,b.y,a.z)),h3(vec3(b.xy,a.z)),f.x),f.y),mix(mix(h3(vec3(a.xy,b.z)),h3(vec3(b.x,a.y,b.z)),f.x),mix(h3(vec3(a.x,b.yz)),h3(b),f.x),f.y),f.z);}
/* 丸い粒の集まり。もくもくした輪郭になる */
float wo(vec3 p,float w){vec3 i=floor(p);float d=1.;for(int x=-1;x<2;x++)for(int y=-1;y<2;y++)for(int z=-1;z<2;z++){vec3 c=i+vec3(x,y,z),k=mod(c,w)+w;vec3 q=c+vec3(h3(k),h3(k+17.3),h3(k+41.7))-p;d=min(d,dot(q,q));}return 1.-min(1.,sqrt(d));}
void main(){vec3 u=vec3(gl_FragCoord.xy/uN,uZ);float a=wo(u*5.,5.)*.55+wo(u*10.,10.)*.3+wo(u*20.,20.)*.15;o=vec4(a*.72+.28*tn(u*8.,8.),0.,0.,1.);}`;
const FS = `${HEAD}${AIR}${NOISE}${TONE}${COVER}
uniform mat3 uCam;uniform vec2 uAsp,uRes,uG;uniform vec3 uUp,uSky;uniform float uH0,uPix;uniform highp sampler3D tVol;out vec4 o;
const float B=${CLOUD.toFixed(1)},D=${THICK.toFixed(1)};
float dens(vec3 q,float h,float lod,float l3){
  float y=(h-B)/D;if(y<0.||y>1.)return 0.;vec2 p=uG+q.xz;
  float c=cover(p,lod);if(c<.004)return 0.;
  float d=min(1.,(c-y*.86)*2.4)*smoothstep(0.,.07,y);if(d<=0.)return 0.;
  float n=textureLod(tVol,vec3(p-uCld.xy,h).xzy/1150.,l3).r*.68+textureLod(tVol,vec3(p-uCld.xy,h).xzy/330.,l3+1.8).r*.32;
  return clamp(d-(.74-n)*1.25*(1.-d*.45),0.,1.);}
void main(){
  vec2 s=(gl_FragCoord.xy/uRes*2.-1.)*uAsp;vec3 v=normalize(uCam*vec3(s,1.));
  float r=RE+uH0,b=r*dot(v,uUp),c0=(uH0-B)*(2.*RE+uH0+B),c1=(uH0-B-D)*(2.*RE+uH0+B+D),d0=b*b-c0,d1=b*b-c1,t0=0.,t1=0.;
  o=vec4(0.);
  if(uH0<B){if(b<0.&&b*b-uH0*(2.*RE+uH0)>0.)return;t0=-b+sqrt(d0);t1=-b+sqrt(d1);}
  else if(uH0<B+D){t1=-b+sqrt(d1);if(b<0.&&d0>0.)t1=min(t1,-b-sqrt(d0));}
  else{if(b>0.||d1<0.)return;t0=-b-sqrt(d1);t1=d0>0.?-b-sqrt(d0):-b+sqrt(d1);}
  /* 下から見るときは、遠くの雲をかすみに溶かす */
  float fade=uH0<B?smoothstep(150e3,60e3,t0):1.;if(fade<=0.)return;
  float len=min(t1-t0,uH0<B+D?14e3:40e3);int n=34;
  /* 刻みの位置を 3×3 画素で 1/9 ずつずらす。重ねるときの 9 画素の平均で、ずれがちょうど消える */
  ivec2 g3=ivec2(gl_FragCoord.xy)%3;int jt[9]=int[9](0,5,7,3,8,1,6,2,4);float j=(float(jt[g3.y*3+g3.x])+.5)/9.;
  float A=0.,sd=t0,ds;vec3 L=vec3(0.);float nu=dot(v,uSun),ph=.62+.55*pow(max(0.,nu),8.)+.12*nu;
  float mt=0.,ma=0.;
  for(int i=0;i<n;i++){
    float u0=float(i)/float(n),u1=float(i+1)/float(n);if(uH0>B&&uH0<B+D){u0=u0*u0;u1=u1*u1;}
    ds=len*(u1-u0);float t=t0+len*mix(u0,u1,j);vec3 q=v*t;float q2=uH0*(2.*RE+uH0)+t*(t+2.*b),h=q2/(RE+sqrt(RE*RE+q2));
    float px=max(t*uPix,ds*.12),lod=max(0.,log2(px/80.)),l3=max(0.,log2(px/18.));
    float d=dens(q,h,lod,l3);if(d<=.003)continue;
    float sh=dens(q+uSun*110.,h+110.*uSun.y,lod,l3+.5)*150.+dens(q+uSun*330.,h+330.*uSun.y,lod,l3+1.)*330.;
    float y=(h-B)/D,ta=sh*.016,lit=.68*exp(-ta)+.32*exp(-ta*.22),a=(1.-exp(-d*.028*ds))*(1.-A);
    L+=a*(lit*ph*vec3(1.)+0.)*1.;ma+=a*mix(.55,1.,y);mt+=a*t;A+=a;if(A>.985)break;}
  if(A<.004)return;
  vec3 S=sunT(RE+B+D*.6,dot(normalize(uUp*r+v*(mt/A)),uSun)),c=(L*S*.92+uSky*ma*.85)*.95/PI*1.18,I,T;
  march(uH0,uUp,v,uH0>100e3?(uH0-100e3)*.98:0.,mt/A,6,1.5,I,T);
  A*=fade;o=vec4(tone(c*T/max(A/fade,1e-3)*1.+I)*A,A);}`;
const FS_PUT = `${HEAD}uniform sampler2D tI;uniform vec2 uRes;out vec4 o;void main(){vec2 u=gl_FragCoord.xy/uRes,e=1./vec2(textureSize(tI,0));vec4 c=vec4(0.);for(int y=-1;y<2;y++)for(int x=-1;x<2;x++)c+=texture(tI,u+vec2(x,y)*e);o=c/9.;}`;
/** 使うシェーダ */
export const CLOUD_SRC = {
  cloud: [VS_QUAD, FS],
  cloudCopy: [VS_QUAD, FS_PUT],
  cloudCover: [VS_QUAD, FS_COV],
  cloudNoise: [VS_QUAD, FS_VOL],
} as const;
export class Clouds {
  private readonly vol: WebGLTexture;
  private readonly img: WebGLTexture;
  private readonly fb: WebGLFramebuffer;
  private w = 0;
  private h = 0;
  constructor(
    private readonly W: World,
    private readonly progs: Record<keyof typeof CLOUD_SRC, Prog>,
  ) {
    const { gl } = W;
    const { cloudCover: cov, cloudNoise: vol } = progs;
    this.fb = gl.createFramebuffer();
    this.vol = gl.createTexture();
    this.img = gl.createTexture();
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.bindTexture(gl.TEXTURE_2D, W.tCov);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, W.tCov, 0);
    gl.viewport(0, 0, CN, CN);
    gl.useProgram(cov.p);
    gl.uniform1f(cov.u('uN'), CN);
    W.full();
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.bindTexture(gl.TEXTURE_3D, this.vol);
    gl.texStorage3D(gl.TEXTURE_3D, Math.log2(VN) + 1, gl.R8, VN, VN, VN);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.viewport(0, 0, VN, VN);
    gl.useProgram(vol.p);
    gl.uniform1f(vol.u('uN'), VN);
    for (let i = 0; i < VN; i++) {
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.vol, 0, i);
      gl.uniform1f(vol.u('uZ'), (i + 0.5) / VN);
      W.full();
    }
    gl.generateMipmap(gl.TEXTURE_3D);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  /** 風で流れた分。t は打ち上げからの時間 [s] */
  static drift(wind: number, t: number): [number, number] {
    const k = wind * windAt(CLOUD) * t;
    return [DOWN[0] * k, DOWN[2] * k];
  }
  draw(v: View, f: Frame): void {
    const { W } = this,
      { gl } = W,
      w = Math.max(8, Math.round(W.w / 3)),
      h = Math.max(8, Math.round(W.h / 3)),
      { cloud: P, cloudCopy: copy } = this.progs;
    gl.activeTexture(gl.TEXTURE6);
    gl.bindTexture(gl.TEXTURE_2D, this.img);
    if (w !== this.w || h !== this.h) {
      this.w = w;
      this.h = h;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const [k, o] of [
        [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
        [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
        [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      ])
        gl.texParameteri(gl.TEXTURE_2D, k, o);
    }
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.STENCIL_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.img, 0);
    gl.viewport(0, 0, w, h);
    gl.useProgram(P.p);
    W.air(P);
    W.cover(P, 2);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_3D, this.vol);
    gl.uniform1i(P.u('tVol'), 3);
    gl.uniformMatrix3fv(P.u('uCam'), false, f.cam);
    gl.uniform2f(P.u('uAsp'), f.tx, f.ty);
    gl.uniform2f(P.u('uRes'), w, h);
    gl.uniform2f(P.u('uG'), v.eye[0], v.eye[2]);
    gl.uniform3fv(P.u('uUp'), f.up);
    gl.uniform3fv(P.u('uSky'), W.sky);
    gl.uniform1f(P.u('uH0'), f.h0);
    gl.uniform1f(P.u('uPix'), (2 * v.tan) / h);
    W.full();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W.w, W.h);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    /* 下から見上げるときは、手前の山に雲を重ねない（地面を描いた所は印が付いている） */
    if (f.h0 < CLOUD) {
      gl.enable(gl.STENCIL_TEST);
      gl.stencilFunc(gl.EQUAL, 0, 255);
      gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
    }
    gl.useProgram(copy.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.img);
    gl.uniform1i(copy.u('tI'), 0);
    gl.uniform2f(copy.u('uRes'), W.w, W.h);
    W.full();
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.BLEND);
  }
}
