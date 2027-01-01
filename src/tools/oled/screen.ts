/** 画面から画素までの図（WebGL2）。画素の並びをシェーダで描く。スマートフォンはダイヤ形の並び、テレビは 4 本の縦の並び */
import { resizeCanvas } from '@lib/gfx/canvas';
import { buildProgram, createFullscreenTriangle, getGL2 } from '@lib/gfx/gl';
import { GRID, type Kind, SIZE } from './pixel';

const VS = '#version 300 es\nlayout(location=0) in vec2 p;void main(){gl_Position=vec4(p,0,1);}';
const FS = `#version 300 es
precision highp float;uniform vec2 res;uniform float dpr;uniform vec4 rect;uniform vec2 grid;uniform float tv,level,bez,off;uniform sampler2D t;out vec4 o;
vec3 lin(vec3 c){return pow(c,vec3(2.2));}
vec3 pic(vec2 c){return lin(textureLod(t,(c)/grid,0.).rgb)*level;}
float box(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
/* 副画素の色。図に重ねる光（pixel.ts の LIGHT）より、ほかの色の混ざり方が少し少ない */
const vec3 R=vec3(1.,.035,.02),G=vec3(.05,.92,.1),B=vec3(.05,.12,1.),W=vec3(.95,.97,1.);
/* d は形の縁からの距離（内側が負） */
vec3 lamp(float d,vec3 c,float aa,float v,vec3 base){float f=1.-smoothstep(-aa,aa,d);float e=smoothstep(0.,-.1,d);
 vec3 dark=base*(.012*f+.03*(1.-smoothstep(0.,max(aa*1.2,.012),abs(d))));
 return c*v*(f*(.82+.3*e)+.16*exp(-max(d,0.)*11.)*(1.-f))+dark*off;}
void main(){vec2 p=vec2(gl_FragCoord.x,res.y-gl_FragCoord.y)/dpr;vec2 uv=(p-rect.xy)/rect.zw;float s=rect.z/grid.x;
 vec2 c=rect.xy+rect.zw*.5;float d=box(p-c,rect.zw*.5,bez*.8);vec3 col;
 float bd=box(p-c,rect.zw*.5+bez,bez*1.7);
 float yy=p.y/res.y*dpr;vec3 bg=mix(vec3(.018,.021,.026),vec3(.006,.007,.009),smoothstep(0.,1.,yy));
 bg*=1.-.55*exp(-max(bd,0.)/(bez*3.+8.));
 col=bg;
 if(bd<1.){float rim=smoothstep(-3.,-.5,bd)*(1.-smoothstep(-.2,1.,bd));vec3 body=vec3(.0035)+rim*vec3(.16,.17,.19)*(1.25-uv.y*.7);col=mix(col,body,1.-smoothstep(0.,1.,bd));}
 if(d<0.5){vec3 ph=lin(texture(t,uv).rgb)*level;float m=smoothstep(3.5,13.,s);vec3 e=vec3(0.);
  if(m>0.){vec2 q=uv*grid;float aa=.75/s;float gain=mix(3.4,1.12,smoothstep(6.,60.,s));
   if(tv<.5){
    for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 k=floor(q)+vec2(i,j);vec2 a=k+.5;vec2 v=q-a;bool red=mod(k.x+k.y,2.)<.5;vec3 h=pic(a);
     float rr=red?${SIZE.r}:${SIZE.b};float dd=(abs(v.x)+abs(v.y)-rr)*.7071;dd=length(max(abs(mat2(.7071,.7071,-.7071,.7071)*v)-rr*.7071+.05,0.))-.05+min(max(abs(v.x+v.y),abs(v.x-v.y))*.7071-rr*.7071+.05,0.);
     e+=red?lamp(dd,R,aa,h.r,R):lamp(dd,B,aa,h.b,B);
     vec2 g=floor(q+.5)+vec2(i,j);v=q-g;float sg=mod(g.x+g.y,2.)<.5?1.:-1.;v=mat2(.7071,sg*.7071,-sg*.7071,.7071)*v;vec2 ab=vec2(${SIZE.g.join()});float l=length(v/ab);dd=(l-1.)*min(ab.x,ab.y)*mix(1.,1.25,clamp(l-1.,0.,1.));
     e+=lamp(dd,G,aa,pic(g).g,G);}
   }else{gain*=1.05;
    for(int i=-1;i<=1;i++){vec2 k=floor(q)+vec2(i,0);vec3 h=pic(k+.5);float w=min(h.r,min(h.g,h.b));vec3 r3=h-w;
     for(int n=0;n<4;n++){vec2 v=q-k-vec2(.125+.25*float(n),.5);float dd=box(v,vec2(${SIZE.bar.join()}),.03);
      if(n==0)e+=lamp(dd,R,aa,r3.r,R);else if(n==1)e+=lamp(dd,W,aa,w,W);else if(n==2)e+=lamp(dd,B,aa,r3.b,B);else e+=lamp(dd,G,aa,r3.g,G);}}
   }
   e*=gain;}
  vec3 im=mix(ph,e,m);col=mix(col,im,1.-smoothstep(-.5,.5,d));}
 col=1.-exp(-col*1.5);col=col/(1.-exp(-1.5));
 o=vec4(pow(clamp(col,0.,1.),vec3(1./2.2)),1.);}`;

export interface ScreenView {
  /** 画面の左上の位置と大きさ [px] */
  rect: readonly [number, number, number, number];
  kind: Kind;
  /** 画面の明るさ */
  level: number;
  /** 枠の幅 [px] */
  bezel: number;
  /** 光っていない副画素の形を見せる度合い 0〜1 */
  off: number;
}
export class Screen {
  private readonly gl: WebGL2RenderingContext;
  private readonly p: WebGLProgram;
  private readonly tri: WebGLVertexArrayObject;
  private readonly tex: WebGLTexture;
  private readonly loc = new Map<string, WebGLUniformLocation | null>();

  constructor(readonly cv: HTMLCanvasElement) {
    const gl = getGL2(cv, { antialias: false, alpha: false });
    this.gl = gl;
    this.p = buildProgram(gl, VS, FS);
    this.tri = createFullscreenTriangle(gl).vao;
    this.tex = gl.createTexture();
  }
  /** 映す絵を入れ替える */
  image(src: TexImageSource): void {
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.generateMipmap(gl.TEXTURE_2D);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
  }
  private u(n: string): WebGLUniformLocation | null {
    if (!this.loc.has(n)) this.loc.set(n, this.gl.getUniformLocation(this.p, n));
    return this.loc.get(n) ?? null;
  }
  draw(o: ScreenView, w: number, h: number, dpr: number): void {
    const { gl, cv } = this;
    resizeCanvas(cv, w, h, dpr);
    gl.viewport(0, 0, cv.width, cv.height);
    gl.useProgram(this.p);
    gl.bindVertexArray(this.tri);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform2f(this.u('res'), cv.width, cv.height);
    gl.uniform1f(this.u('dpr'), dpr);
    gl.uniform4f(this.u('rect'), ...o.rect);
    gl.uniform2f(this.u('grid'), ...GRID[o.kind]);
    gl.uniform1f(this.u('tv'), o.kind === 'tv' ? 1 : 0);
    gl.uniform1f(this.u('level'), o.level);
    gl.uniform1f(this.u('bez'), o.bezel);
    gl.uniform1f(this.u('off'), o.off);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
