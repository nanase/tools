/** 机の上の電池と機器を描く（WebGL2）。三角形と影の地図だけの軽い描き方 */
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import type { Desk } from './desk';
import { add, cross, dot, FLOATS, type P3, sub, unit } from './solid';

const HEAD = '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2DShadow;\n';
const V = `${HEAD}layout(location=0) in vec3 p;layout(location=1) in vec3 n;layout(location=2) in vec3 c;layout(location=3) in float k;
uniform mat4 m,sm;uniform vec4 spin;uniform vec3 hub;out vec3 P,N,C;out vec4 Q;flat out int K;
vec3 rot(vec3 v){float s=sin(spin.w),q=cos(spin.w);return v*q+cross(spin.xyz,v)*s+spin.xyz*dot(spin.xyz,v)*(1.-q);}
void main(){P=rot(p-hub)+hub;N=rot(n);C=c;K=int(k+.5);Q=sm*vec4(P+N*.03,1.);gl_Position=m*vec4(P,1.);}`;
const F = `${HEAD}in vec3 P,N,C;in vec4 Q;flat in int K;out vec4 o;uniform vec3 eye,lamp;uniform float glow,alpha;uniform sampler2DShadow sh;
const vec3 S=normalize(vec3(-.42,.86,.52));
float h(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float ns(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
float shade(){vec3 q=Q.xyz/Q.w*.5+.5;if(any(lessThan(q.xy,vec2(0)))||any(greaterThan(q,vec3(1))))return 1.;float s=0.;for(int i=0;i<9;i++)s+=texture(sh,vec3(q.xy+(vec2(i%3,i/3)-1.)*1.5/1536.,q.z-.0016));return s/9.;}
// まわりの明るさ。上に大きな照明、横に細い照明
vec3 env(vec3 r){float u=r.y*.5+.5;vec3 c=mix(vec3(.05,.055,.06),vec3(.34,.37,.4),smoothstep(.1,.95,u));
c+=vec3(1.5,1.45,1.35)*smoothstep(.55,.9,r.y)*smoothstep(.75,.2,abs(r.x+.15));c+=vec3(.75,.8,.9)*smoothstep(.12,.02,abs(r.x-.72))*smoothstep(-.2,.3,r.y);return c;}
vec3 tone(vec3 x){x*=1.05;return pow(clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.),vec3(1./2.2));}
void main(){vec3 v=normalize(eye-P),n=normalize(N);if(dot(n,v)<0.)n=-n;vec3 c=C;float s=shade(),up=n.y*.5+.5,f=pow(1.-max(0.,dot(n,v)),5.);
if(alpha<1.){vec3 L=c*(.5+.5*up)+env(reflect(-v,n))*(.05+.6*f);float a=clamp(alpha+f*.5,0.,1.);o=vec4(tone(L),a);return;}
if(K==1){o=vec4(tone(c),1.);return;}
float g=1.;
if(K==4){g=.62+.75*ns(P*26.)*ns(P*61.)*1.7;}
if(K==6)g=.9+.2*ns(P*vec3(40.,40.,40.));
if(K==5){float w=ns(vec3(P.x*.7,1.,P.z*9.));g=.86+.2*w+.06*ns(vec3(P.x*3.,2.,P.z*50.));}
c*=g;
vec3 L=c*mix(vec3(.13,.13,.14),vec3(.36,.39,.43),up)+c*vec3(2.05,1.95,1.8)*max(0.,dot(n,S))*s;
vec3 l=lamp-P;float d2=dot(l,l);l/=sqrt(d2);L+=c*vec3(3.4,2.3,1.05)*glow*(.25+.75*max(0.,dot(n,l)))/(d2*.35+.5);
vec3 r=reflect(-v,n);
if(K==3){L=L*.28+c*env(r)*1.25+vec3(f)*.25+vec3(1.,.72,.35)*c*glow*pow(max(0.,dot(r,l)),18.)*1.2;}
else if(K==2)L+=env(r)*(.035+.4*f)+vec3(.9)*s*pow(max(0.,dot(n,normalize(S+v))),60.)*.35;
else if(K==5)L+=env(r)*(.01+.12*f);
float fog=K==5?smoothstep(6.,17.,length(P.xz-vec2(0.,-1.))):0.;
o=vec4(tone(mix(L,vec3(.012,.015,.018),fog)),1.);}`;
const DV = `${HEAD}layout(location=0) in vec3 p;uniform mat4 sm;void main(){gl_Position=sm*vec4(p,1.);}`;
const DF = `${HEAD}void main(){}`;
const SH = 1536;
interface Buf {
  b: WebGLBuffer;
  a: WebGLVertexArrayObject;
  n: number;
}

export class Cam {
  pos: P3 = [0, 0, 1];
  m = new Float32Array(16);
  private f: P3 = [0, 0, -1];
  private r: P3 = [1, 0, 0];
  private u: P3 = [0, 1, 0];
  private h: [number, number] = [1, 1];
  /** at を見る。wide は at の所で画面の横に入る長さ */
  set(at: P3, pitch: number, wide: number, w: number, h: number): void {
    const t = 0.23;
    const D = wide / 2 / t;
    this.pos = add(at, [0, Math.sin(pitch), Math.cos(pitch)], D);
    this.f = unit(sub(at, this.pos));
    this.r = unit(cross(this.f, [0, 1, 0]));
    this.u = cross(this.r, this.f);
    this.h = [t, (t * h) / w];
    const [N, Z] = [D * 0.3, D * 3];
    for (let i = 0; i < 4; i++) {
      const g = (q: P3): number => (i < 3 ? q[i] : -dot(q, this.pos));
      const z = g(this.f);
      this.m[i * 4] = g(this.r) / this.h[0];
      this.m[i * 4 + 1] = g(this.u) / this.h[1];
      this.m[i * 4 + 2] = ((Z + N) / (Z - N)) * z - (i === 3 ? (2 * Z * N) / (Z - N) : 0);
      this.m[i * 4 + 3] = z;
    }
  }
  /** 画面の点（0〜1）を通る線が、高さ y の水平な面に当たる所 */
  hit(sx: number, sy: number, y = 0): P3 {
    const d = add(add(this.f, this.r, (sx - 0.5) * 2 * this.h[0]), this.u, (0.5 - sy) * 2 * this.h[1]);
    return add(this.pos, d, (y - this.pos[1]) / d[1]);
  }
  proj(p: P3): [number, number, number] {
    const v = sub(p, this.pos);
    const z = dot(v, this.f);
    return [0.5 + dot(v, this.r) / z / this.h[0] / 2, 0.5 - dot(v, this.u) / z / this.h[1] / 2, z];
  }
}
export class Bench {
  private readonly gl: WebGL2RenderingContext;
  private ready = false;
  private at: Desk | null = null;
  private p: WebGLProgram;
  private dp: WebGLProgram;
  private bufs: Record<'solid' | 'spin' | 'liquid' | 'glass', Buf>;
  private fb: WebGLFramebuffer;
  private tex: WebGLTexture;
  private dirty = true;
  private sm = new Float32Array(16);
  private loc = new Map<string, WebGLUniformLocation | null>();
  constructor(
    private cv: HTMLCanvasElement,
    readonly cam: Cam,
  ) {
    const gl = getGL2(cv, { antialias: true, alpha: false });
    this.gl = gl;
    this.p = startProgram(gl, V, F);
    this.dp = startProgram(gl, DV, DF);
    this.bufs = { solid: this.buf(), spin: this.buf(), liquid: this.buf(), glass: this.buf() };
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SH, SH);
    for (const [a, b] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, a, b);
    this.fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.tex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    /* 影の向きは、シェーダの S と同じ */
    const S = unit([-0.42, 0.86, 0.52]);
    const r = unit(cross([0, 1, 0], S));
    const u = cross(S, r);
    const R = 8.5;
    [r, u, S].forEach((a, j) => {
      for (let i = 0; i < 3; i++) this.sm[i * 4 + j] = (a[i] * (j === 2 ? -1 : 1)) / (j === 2 ? 14 : R);
    });
    this.sm[15] = 1;
  }
  async prepare(): Promise<void> {
    await programReady(this.gl, this.p);
    await programReady(this.gl, this.dp);
    this.ready = true;
  }
  private buf(): Buf {
    const { gl } = this;
    const a = gl.createVertexArray();
    const b = gl.createBuffer();
    gl.bindVertexArray(a);
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    let o = 0;
    [3, 3, 3, 1].forEach((n, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, FLOATS * 4, o * 4);
      o += n;
    });
    return { a, b, n: 0 };
  }
  /** 形を入れ替える */
  set(d: Desk): void {
    for (const k of ['solid', 'spin', 'liquid', 'glass'] as const) this.fill(k, d[k]);
    this.at = d;
  }
  private fill(k: keyof Bench['bufs'], d: number[]): void {
    const { gl } = this;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufs[k].b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW);
    this.bufs[k].n = d.length / FLOATS;
    this.dirty = true;
  }
  private u(n: string): WebGLUniformLocation | null {
    if (!this.loc.has(n)) this.loc.set(n, this.gl.getUniformLocation(this.p, n));
    return this.loc.get(n) ?? null;
  }
  /** w × h の画素で描く。open はスイッチの開き [rad] */
  draw(w: number, h: number, glow: number, open: number): void {
    const { gl, cv, bufs, at } = this;
    if (!this.ready || !at) return;
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    if (this.dirty) {
      this.dirty = false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
      gl.viewport(0, 0, SH, SH);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(this.dp);
      gl.uniformMatrix4fv(gl.getUniformLocation(this.dp, 'sm'), false, this.sm);
      this.go(bufs.solid);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    gl.viewport(0, 0, cv.width, cv.height);
    gl.clearColor(0.1, 0.115, 0.13, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.p);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform1i(this.u('sh'), 0);
    gl.uniformMatrix4fv(this.u('m'), false, this.cam.m);
    gl.uniformMatrix4fv(this.u('sm'), false, this.sm);
    gl.uniform3fv(this.u('eye'), this.cam.pos);
    gl.uniform3fv(this.u('lamp'), at.lamp);
    gl.uniform1f(this.u('glow'), glow);
    gl.uniform1f(this.u('alpha'), 1);
    gl.uniform3fv(this.u('hub'), at.hub);
    gl.uniform4f(this.u('spin'), 0, 1, 0, 0);
    this.go(bufs.solid);
    gl.uniform4f(this.u('spin'), 0, 0, 1, open);
    this.go(bufs.spin);
    gl.uniform4f(this.u('spin'), 0, 1, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.uniform1f(this.u('alpha'), 0.34);
    this.go(bufs.liquid);
    gl.uniform1f(this.u('alpha'), 0.07);
    this.go(bufs.glass);
    gl.depthMask(true);
    gl.bindVertexArray(null);
  }
  private go(b: Buf): void {
    if (!b.n) return;
    this.gl.bindVertexArray(b.a);
    this.gl.drawArrays(this.gl.TRIANGLES, 0, b.n);
  }
}
