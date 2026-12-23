/** 山の図の WebGL2 の描画。山の網・画面で太さのそろった線と面・点を描く */
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import type { Camera, P3 } from './camera';
import { Relief } from './relief';

export type Color = readonly [r: number, g: number, b: number, a: number];

/* v は 外側にある点の割合 と 高さの割合 */
const HILL_V = `#version 300 es
layout(location=0) in vec3 p;layout(location=1) in vec2 n;layout(location=2) in vec2 l;
uniform mat4 m;out vec3 w;out vec2 g,v;
void main(){w=p;g=n;v=l;gl_Position=m*vec4(p,1.);}`;
/* 点が 1 割ずつ入る所に、等高線を引く */
const HILL_F = `#version 300 es
precision highp float;
in vec3 w;in vec2 g,v;
uniform vec3 foot,top,ink,eye;
out vec4 o;
void main(){
  if(max(abs(w.x),abs(w.y))>1.)discard;
  vec3 n=normalize(vec3(g,1.)),l=normalize(vec3(-.45,.35,.85)),h=normalize(l+normalize(eye-w));
  vec3 c=mix(foot,top,pow(clamp(v.y,0.,1.),.8))*mix(.6,1.06,max(0.,dot(n,l)));
  c+=pow(max(0.,dot(n,h)),36.)*.16*smoothstep(.03,.3,v.y);
  float t=v.x*10.,f=fwidth(t),e=abs(fract(t-.5)-.5)/max(f,1e-5);
  c=mix(c,ink,(1.-smoothstep(.55,1.25,e))*smoothstep(.75,.3,f)*.5);
  float a=smoothstep(0.,.018,v.y);
  o=vec4(c*a,a);
}`;
const FLAT_V = `#version 300 es
layout(location=0) in vec4 p;layout(location=1) in vec4 c;
out vec4 k;
void main(){k=c;gl_Position=p;}`;
const FLAT_F = `#version 300 es
precision mediump float;
in vec4 k;uniform float q;out vec4 o;
void main(){o=vec4(k.rgb*k.a,k.a)*q;}`;
const DOT_V = `#version 300 es
layout(location=0) in vec3 p;
uniform mat4 m;uniform float s;
void main(){gl_Position=m*vec4(p,1.);gl_Position.z-=.004*gl_Position.w;gl_PointSize=s;}`;
const DOT_F = `#version 300 es
precision mediump float;
uniform vec4 c;out vec4 o;
void main(){float a=smoothstep(.5,.36,length(gl_PointCoord-.5))*c.a;o=vec4(c.rgb*a,a);}`;

/** 頂点の位置と色を合わせた数 */
const FLAT = 8;

/** 線と面をためておく所。クリップ座標にしてから足すので、線の太さが画面でそろう */
class Strokes {
  private buf = new Float32Array(FLAT * 3 * 1024);
  private n = 0;
  constructor(private readonly cam: Camera) {}

  get data(): Float32Array {
    return this.buf.subarray(0, this.n);
  }
  clear(): void {
    this.n = 0;
  }
  private corner(p: ArrayLike<number>, c: Color): void {
    if (this.n + FLAT > this.buf.length) {
      const big = new Float32Array(this.buf.length * 2);
      big.set(this.buf);
      this.buf = big;
    }
    this.buf.set(p, this.n);
    this.buf.set(c, this.n + 4);
    this.n += FLAT;
  }
  private face(a: ArrayLike<number>, b: ArrayLike<number>, c: ArrayLike<number>, d: ArrayLike<number>, k: Color): void {
    for (const p of [a, b, c, a, c, d]) this.corner(p, k);
  }
  quad(ps: readonly [P3, P3, P3, P3], color: Color): void {
    const [a, b, c, d] = ps.map((p) => this.cam.clip(p));
    this.face(a, b, c, d, color);
  }
  /** 折れ線。px は太さ、lift は手前へ寄せる量 */
  line(ps: readonly P3[], px: number, color: Color, lift = 0): void {
    const { w, h } = this.cam,
      q = ps.map((p) => this.cam.clip(p));
    for (let i = 0; i + 1 < q.length; i++) {
      const a = q[i],
        b = q[i + 1];
      let dx = (b[0] / b[3] - a[0] / a[3]) * w,
        dy = (b[1] / b[3] - a[1] / a[3]) * h;
      const l = Math.hypot(dx, dy) || 1;
      dx /= l;
      dy /= l;
      /* 線の端を少し延ばし、折れ目にすき間を作らない */
      const end = (v: readonly number[], side: number, along: number): number[] => [
        v[0] + ((-dy * side + dx * along) * px * v[3]) / w,
        v[1] + ((dx * side + dy * along) * px * v[3]) / h,
        v[2] - lift * v[3],
        v[3],
      ];
      this.face(end(a, 1, -0.4), end(b, 1, 0.4), end(b, -1, 0.4), end(a, -1, -0.4), color);
    }
  }
}

interface Ready {
  gl: WebGL2RenderingContext;
  hill: Part;
  flat: Part;
  dot: Part;
  faces: number;
}
/** シェーダと頂点配列の組 */
class Part {
  readonly vao: WebGLVertexArrayObject;
  private readonly buf: WebGLBuffer;
  private readonly at = new Map<string, WebGLUniformLocation | null>();
  /** sizes は属性ごとの数の個数。0 番から順に割り当てる */
  constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly program: WebGLProgram,
    sizes: readonly number[],
  ) {
    this.vao = gl.createVertexArray();
    this.buf = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    const stride = sizes.reduce((a, b) => a + b) * 4;
    let off = 0;
    sizes.forEach((n, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride, off);
      off += n * 4;
    });
  }
  use(data: Float32Array): void {
    const { gl } = this;
    gl.useProgram(this.program);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STREAM_DRAW);
  }
  u(name: string): WebGLUniformLocation | null {
    let l = this.at.get(name);
    if (l === undefined) {
      l = this.gl.getUniformLocation(this.program, name);
      this.at.set(name, l);
    }
    return l;
  }
}

export class HillGL {
  readonly strokes: Strokes;
  private r: Ready | null = null;
  constructor(
    private readonly cv: HTMLCanvasElement,
    private readonly cam: Camera,
  ) {
    this.strokes = new Strokes(cam);
  }

  get ready(): boolean {
    return !!this.r;
  }
  /** シェーダを用意する。文脈が戻ったときにも呼ぶ */
  async init(): Promise<void> {
    const gl = getGL2(this.cv, { antialias: true, alpha: true, premultipliedAlpha: true }),
      ps = [startProgram(gl, HILL_V, HILL_F), startProgram(gl, FLAT_V, FLAT_F), startProgram(gl, DOT_V, DOT_F)];
    for (const p of ps) await programReady(gl, p);
    const hill = new Part(gl, ps[0], [3, 2, 2]),
      faces = Relief.faces();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, faces, gl.STATIC_DRAW);
    this.r = { gl, hill, flat: new Part(gl, ps[1], [4, 4]), dot: new Part(gl, ps[2], [3]), faces: faces.length };
    gl.bindVertexArray(null);
  }
  /** 文脈を失ったら、描くのをやめる */
  drop(): void {
    this.r = null;
  }

  begin(): void {
    if (!this.r) return;
    const { gl } = this.r;
    gl.viewport(0, 0, this.cv.width, this.cv.height);
    gl.clearColor(0, 0, 0, 0);
    gl.depthMask(true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    /* 重なりの前後を残すのは山だけにする */
    gl.depthMask(false);
  }

  /** ためた線と面を描く。hidden があれば、山に隠れる所もその濃さで描く */
  flush(hidden = 0): void {
    const { data } = this.strokes;
    if (!this.r || !data.length) return;
    const { gl, flat } = this.r,
      n = data.length / FLAT;
    flat.use(data);
    if (hidden) {
      gl.depthFunc(gl.GREATER);
      gl.uniform1f(flat.u('q'), hidden);
      gl.drawArrays(gl.TRIANGLES, 0, n);
      gl.depthFunc(gl.LESS);
    }
    gl.uniform1f(flat.u('q'), 1);
    gl.drawArrays(gl.TRIANGLES, 0, n);
    this.strokes.clear();
  }

  hill(mesh: Float32Array, color: { foot: Color; top: Color; line: Color }): void {
    if (!this.r) return;
    const { gl, hill, faces } = this.r;
    hill.use(mesh);
    gl.uniformMatrix4fv(hill.u('m'), false, this.cam.matrix);
    gl.uniform3fv(hill.u('foot'), color.foot.slice(0, 3));
    gl.uniform3fv(hill.u('top'), color.top.slice(0, 3));
    gl.uniform3fv(hill.u('ink'), color.line.slice(0, 3));
    gl.uniform3fv(hill.u('eye'), this.cam.eye);
    gl.depthMask(true);
    gl.drawElements(gl.TRIANGLES, faces, gl.UNSIGNED_INT, 0);
    gl.depthMask(false);
  }

  /** 点。size は画素での直径。front なら山に隠れない */
  dots(at: Float32Array, color: Color, size: number, front = false): void {
    if (!this.r) return;
    const { gl, dot } = this.r;
    if (front) gl.disable(gl.DEPTH_TEST);
    dot.use(at);
    gl.uniformMatrix4fv(dot.u('m'), false, this.cam.matrix);
    gl.uniform1f(dot.u('s'), size);
    gl.uniform4fv(dot.u('c'), color);
    gl.drawArrays(gl.POINTS, 0, at.length / 3);
    if (front) gl.enable(gl.DEPTH_TEST);
  }
}
