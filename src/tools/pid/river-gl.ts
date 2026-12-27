/** 川の景色・水面・ボートを WebGL2 で自分のキャンバスに描く。矢印・目盛り・文字は river.ts が上に重ねる */
import { getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { MESH_FRAG, MESH_VERT, SCREEN_VERT, STILL_FRAG, WATER_FRAG } from './river-glsl';
import { boatMesh, buoyMesh, type Mesh, pierMesh } from './river-mesh';
import { BUOY_DY, DAY, DUSK, paletteRGB, rgb, rows, type Scene, SHORE_Y, type View } from './river-scene';

/** 見下ろす角（水平から 42°）の sin・cos */
const SIN = Math.sin((42 * Math.PI) / 180),
  COS = Math.cos((42 * Math.PI) / 180);
/** 光の来る向き（左上の手前） */
const LIGHT = ((x: number, y: number, z: number) => {
  const l = Math.hypot(x, y, z);
  return [x / l, y / l, z / l] as const;
})(-0.55, 0.7, 0.32);
/** 水の模様が横に繰り返す長さ。river-glsl.ts の PER と同じ */
const PER = 7680;
/** シェーダが 1 コマに受け取る泡の数 */
const FOAMS = 40;
/** ボートの線から、桟橋の先までの縦の差 */
const PIER_DY = 11;
const mod = (a: number, n: number) => ((a % n) + n) % n;
/** 縦の差 [px] → 水面の上での奥行きの差 */
const depth = (px: number) => px / SIN;
const zOf = (y: number) => depth(y - SHORE_Y);
type Uni = (name: string) => WebGLUniformLocation | null;
type Part = 'boat' | 'buoy' | 'pier';

export class RiverGL {
  private readonly gl: WebGL2RenderingContext;
  private readonly prog: Record<'still' | 'water' | 'mesh', WebGLProgram>;
  private readonly loc = new Map<string, WebGLUniformLocation | null>();
  private readonly tex: WebGLTexture;
  private readonly fbo: WebGLFramebuffer;
  private readonly none: WebGLVertexArrayObject;
  private readonly parts = new Map<Part, { vao: WebGLVertexArrayObject; buf: WebGLBuffer; n: number }>();
  private pal: number[] = [];
  /** 前に景色を描いた大きさと配色 */
  private key = '';
  private pierH = 0;

  /** WebGL2 を使えなければ投げる（getGL2）。描けるようになるのは prepare の後 */
  constructor(readonly cv: HTMLCanvasElement) {
    const gl = getGL2(cv, { alpha: false, antialias: true, stencil: true });
    this.gl = gl;
    this.prog = {
      still: startProgram(gl, SCREEN_VERT, STILL_FRAG),
      water: startProgram(gl, SCREEN_VERT, WATER_FRAG),
      mesh: startProgram(gl, MESH_VERT, MESH_FRAG),
    };
    this.tex = gl.createTexture();
    this.fbo = gl.createFramebuffer();
    this.none = gl.createVertexArray();
  }

  /** コンテキストを失っているか。失ったイベントが届く前でも分かる */
  get lost(): boolean {
    return this.gl.isContextLost();
  }

  /** 文脈を手放す（準備に失敗したとき） */
  release(): void {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  /** シェーダの準備を待つ */
  async prepare(): Promise<void> {
    await Promise.all(Object.values(this.prog).map((p) => programReady(this.gl, p)));
    this.put('boat', boatMesh());
    this.put('buoy', buoyMesh());
  }

  private uni(which: 'still' | 'water' | 'mesh'): Uni {
    const { gl, loc } = this,
      p = this.prog[which];
    gl.useProgram(p);
    return (n) => {
      const k = `${which}.${n}`;
      let u = loc.get(k);
      if (u === undefined) {
        u = gl.getUniformLocation(p, n);
        loc.set(k, u);
      }
      return u;
    };
  }

  private common(u: Uni, v: View): void {
    const { gl } = this;
    gl.uniform2f(u('size'), v.W, v.H);
    gl.uniform1f(u('dpr'), v.dpr);
    gl.uniform2f(u('pitch'), SIN, COS);
    gl.uniform1f(u('zc'), SHORE_Y);
    gl.uniform1f(u('zNear'), zOf(rows(v.H).y1));
    gl.uniform3f(u('light'), ...LIGHT);
    gl.uniform3fv(u('pal[0]'), this.pal);
  }

  private put(name: Part, m: Mesh): void {
    const { gl } = this,
      old = this.parts.get(name),
      vao = gl.createVertexArray(),
      buf = gl.createBuffer();
    if (old) {
      gl.deleteVertexArray(old.vao);
      gl.deleteBuffer(old.buf);
    }
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.data), gl.STATIC_DRAW);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, i * 12);
    }
    this.parts.set(name, { vao, buf, n: m.data.length / 9 });
  }

  /** 景色を描き直す（大きさか配色が変わったとき） */
  private still(v: View): void {
    const { gl } = this,
      w = Math.round(v.W * v.dpr),
      h = Math.round(v.H * v.dpr),
      key = `${w}|${h}|${v.dark}`;
    if (key === this.key) return;
    this.key = key;
    this.cv.width = w;
    this.cv.height = h;
    this.pal = paletteRGB(v.dark ? DUSK : DAY);
    /* 桟橋は岸の草の上から、ボートの手前まで */
    if (this.pierH !== v.H) {
      this.pierH = v.H;
      this.put('pier', pierMesh(zOf(rows(v.H).yc - PIER_DY) + 14));
    }
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, x] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, x);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    const u = this.uni('still');
    this.common(u, v);
    gl.bindVertexArray(this.none);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  draw(v: View, s: Scene): void {
    this.still(v);
    const { gl } = this,
      zb = zOf(rows(v.H).yc);
    gl.viewport(0, 0, this.cv.width, this.cv.height);
    gl.clear(gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    let u = this.uni('water');
    this.common(u, v);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.uniform1i(u('still'), 0);
    gl.uniform2f(u('adv'), mod(s.flow, PER), mod(s.flow * 0.9, PER));
    gl.uniform1f(u('time'), mod(s.t, 1000));
    gl.uniform2f(u('streak'), Math.abs(s.streak), s.streak < 0 ? -1 : 1);
    const b = s.boat;
    gl.uniform4f(u('boat'), b?.x ?? -9999, zb, b?.v ?? 0, b?.th ?? 0);
    const n = Math.min(FOAMS, s.foam.length),
      fa = new Float32Array(FOAMS * 3),
      wa = new Float32Array(FOAMS * 3);
    if (n) {
      s.foam.slice(-n).forEach((f, i) => {
        fa.set([f.x, f.age, 0.35 + 0.65 * f.k], i * 3);
        wa.set([f.dy * (6 + f.age * 16), 5 + f.age * 13, 0], i * 3);
      });
      gl.uniform3fv(u('foam[0]'), fa);
      gl.uniform3fv(u('wob[0]'), wa);
    }
    gl.uniform1i(u('foams'), n);
    gl.bindVertexArray(this.none);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    /* 物: 影 → 映り込み → 本体 */
    const p = v.dark ? DUSK : DAY;
    u = this.uni('mesh');
    this.common(u, v);
    gl.uniform3f(u('amb'), ...rgb(p.ambient));
    gl.uniform3f(u('sun'), ...rgb(p.sun));
    gl.uniform3f(u('deep'), ...rgb(p.deep));
    const bob = Math.sin(s.t * 0.9) * 0.35,
      items: [name: Part, x: number, y: number, z: number, pitch: number, roll: number, grow: number][] = [
        ['pier', s.start, 0, zb - depth(PIER_DY), 0, 0, 1],
      ];
    if (b)
      items.push(['boat', b.x, bob, zb, 0.05 * b.th + 0.008 * Math.sin(s.t * 0.7), 0.02 * Math.sin(s.t * 0.8 + 1), 1]);
    items.push([
      'buoy',
      s.buoy.x,
      bob,
      zb + depth(BUOY_DY),
      0.05 * Math.sin(s.t * 0.8),
      0.05 * Math.sin(s.t * 0.63),
      s.buoy.grow,
    ]);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);
    for (const pass of [0, 1, 2]) {
      gl.uniform1i(u('pass'), pass);
      if (pass === 0) {
        gl.enable(gl.STENCIL_TEST);
        gl.stencilFunc(gl.EQUAL, 0, 1);
        gl.stencilOp(gl.KEEP, gl.INCR, gl.INCR);
      } else {
        gl.disable(gl.STENCIL_TEST);
        gl.enable(gl.DEPTH_TEST);
        gl.clear(gl.DEPTH_BUFFER_BIT);
      }
      for (const [name, x, y, z, a, c, g] of items) {
        const part = this.parts.get(name);
        if (!part) continue;
        gl.uniform3f(u('at'), x, y, z);
        gl.uniform2f(u('tilt'), a, c);
        gl.uniform1f(u('grow'), g);
        gl.bindVertexArray(part.vao);
        gl.drawArrays(gl.TRIANGLES, 0, part.n);
      }
    }
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(null);
  }
}
