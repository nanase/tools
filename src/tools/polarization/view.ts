/** 偏光板ごしの景色。絵・割合・振動のマーク・円い偏光板 */
import { fitContext, pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { bindFullscreenTriangle, getGL2 } from '@lib/gfx/gl';
import { programReady, startProgram } from '@lib/gfx/gl-program';
import { clamp } from '@lib/num/clamp';
import { type Lens, SCENES, type SceneId, type State } from './cases';
import { disc, font, type G, knob, vib } from './glyph';
import { fishes, GLOWS, SUN_DIR, shotOf, swim, TEXTURES, type Texture } from './scenes';
import { D2R, TAU } from './vec';
import { VIEW_V, viewShader } from './view-shaders';

const BASE = import.meta.env.BASE_URL;
/** 割合を読む絵の 1 辺と、振動のマークのために図の全体を読む絵の横の画素の数 */
const PROBE = 24;
const GRID = 48;
/** 円の中のマークの場所。円と一緒に動く。狭い幅では初めの 2 つだけ */
const INNER = [
  [-0.42, -0.24],
  [0.42, 0.24],
  [0.36, -0.42],
  [-0.36, 0.42],
] as const;

interface Ready {
  p: WebGLProgram;
  tex: WebGLTexture[];
  u: (n: string) => WebGLUniformLocation | null;
}
/** 読み取った光。q・u は偏光の向きと割合、i は明るさ */
interface Light {
  q: number;
  u: number;
  i: number;
}
const DARK: Light = { q: 0, u: 0, i: 0 };
const decode = (a: Uint8Array, k: number): Light => ({
  q: (a[k] / 255) * 2 - 1,
  u: (a[k + 1] / 255) * 2 - 1,
  i: ((a[k + 2] / 255) * 2) ** 2,
});
/** 透過軸 phi [rad] の偏光板を通る割合 */
const through = (l: Light, phi: number): number => 0.5 * (1 + l.q * Math.cos(2 * phi) + l.u * Math.sin(2 * phi));

export class View {
  private readonly gl: WebGL2RenderingContext;
  private readonly made = new Map<SceneId, Promise<Ready>>();
  private readonly target: { fb: WebGLFramebuffer; tex: WebGLTexture };
  private id: SceneId = 'pond';
  private cur: Ready | null = null;
  private w = 1;
  private h = 1;
  readonly lens: Lens = { x: 0, y: 0, r: 0.3 };
  /** 偏光板を景色の全体にかける */
  all = false;
  /** 振動のマークを表示する */
  see = true;
  private readonly fish = fishes();
  /** 割合は、いつも同じ場所の鯉で読む */
  private readonly still = fishes();
  /** 図の全体と、円の中の読み取り。値が変わったら消す */
  private grid: { d: Uint8Array; h: number } | null = null;
  private inside: Uint8Array | null = null;

  constructor(
    private readonly s: State,
    private readonly cv: HTMLCanvasElement,
    private readonly ov: HTMLCanvasElement,
  ) {
    const gl = getGL2(cv, { antialias: false, alpha: false });
    this.gl = gl;
    bindFullscreenTriangle(gl);
    this.target = { fb: gl.createFramebuffer() as WebGLFramebuffer, tex: gl.createTexture() as WebGLTexture };
  }

  /* ---------- 準備 ---------- */
  private async texture({ file, wrap, mip }: Texture): Promise<WebGLTexture> {
    const r = await fetch(`${BASE}polarization/${file}.webp`);
    if (!r.ok) throw new Error(`${file}: ${r.status}`);
    const im = await createImageBitmap(await r.blob(), {
      premultiplyAlpha: 'premultiply',
      colorSpaceConversion: 'none',
    });
    const { gl } = this;
    const t = gl.createTexture() as WebGLTexture;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, im);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap === 'xy' ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    im.close();
    return t;
  }
  private make(id: SceneId): Promise<Ready> {
    const old = this.made.get(id);
    if (old) return old;
    const { gl } = this;
    const run = async (): Promise<Ready> => {
      const p = startProgram(gl, VIEW_V, viewShader(id), 'p');
      const [tex] = await Promise.all([Promise.all(TEXTURES[id].map((t) => this.texture(t))), programReady(gl, p)]);
      const at = new Map<string, WebGLUniformLocation | null>();
      return {
        p,
        tex,
        u: (n) => {
          if (!at.has(n)) at.set(n, gl.getUniformLocation(p, n));
          return at.get(n) ?? null;
        },
      };
    };
    const now = run();
    this.made.set(id, now);
    /* 読み込みに失敗した場面は、次に開いたときに読み直す */
    now.catch(() => this.made.delete(id));
    return now;
  }
  /** 場面を替える。用意ができて、まだその場面なら true */
  async open(id: SceneId): Promise<boolean> {
    this.id = id;
    this.cur = null;
    Object.assign(this.lens, SCENES[id].lens);
    this.dirty();
    const r = await this.make(id);
    if (this.id !== id) return false;
    this.cur = r;
    return true;
  }
  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    this.grid = null;
  }
  /** 光の向きが変わったので、割合を読み直す */
  dirty(): void {
    this.grid = null;
    this.inside = null;
  }
  setAll(on: boolean): void {
    this.all = on;
    this.inside = null;
  }

  /* ---------- 描画 ---------- */
  /** w × h の絵を描く用意。out なら、絵の代わりに振動の向きと明るさを書き出す */
  private setup(r: Ready, w: number, h: number, t: number, dpr: number, out: boolean): void {
    const { gl, lens, id, s } = this;
    const shot = shotOf(id, s.pitch);
    gl.useProgram(r.p);
    gl.uniform2f(r.u('uRes'), w, h);
    gl.uniform2f(r.u('uOrg'), 0, 0);
    gl.uniform1f(r.u('uT'), out ? 0 : t);
    gl.uniform1f(r.u('uDpr'), dpr);
    gl.uniform1f(r.u('uTan'), shot.tan);
    gl.uniform1f(r.u('uPhi'), s.ang * D2R);
    gl.uniform1i(r.u('uAll'), Number(this.all));
    gl.uniform1i(r.u('uOut'), Number(out));
    gl.uniform1i(r.u('uLayer'), 0);
    gl.uniformMatrix3fv(r.u('uCam'), false, shot.cam);
    gl.uniform3f(r.u('uPos'), ...shot.pos);
    gl.uniform3f(r.u('uLens'), w / 2 + lens.x * h, h / 2 + lens.y * h, lens.r * h);
    if (id === 'sky') gl.uniform3f(r.u('uSun'), ...SUN_DIR);
    if (id === 'pond')
      gl.uniform4fv(
        r.u('uFish'),
        (out ? this.still : this.fish).flatMap((q) => [q.x, q.y, q.h, q.p]),
      );
    for (const [i, n] of ['uA', 'uB', 'uC'].entries()) {
      if (!r.tex[i]) break;
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, r.tex[i]);
      gl.uniform1i(r.u(n), i);
    }
  }
  /** 光 a・b（uLayer の番号）のそれぞれで、点 (x, y) を左下とする w × h の範囲を描いて読む。a が先に並ぶ */
  private read(r: Ready, w: number, h: number, a: number, b: number, x = 0, y = 0): Uint8Array {
    const { gl, target } = this;
    gl.activeTexture(gl.TEXTURE7);
    gl.bindTexture(gl.TEXTURE_2D, target.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h * 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target.tex, 0);
    for (const [i, l] of [a, b].entries()) {
      gl.viewport(0, h * i, w, h);
      gl.uniform1i(r.u('uLayer'), l);
      gl.uniform2f(r.u('uOrg'), x, y - h * i);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    const px = new Uint8Array(w * h * 8);
    gl.readPixels(0, 0, w, h * 2, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return px;
  }
  /**
   * 円の中だけを決まった細かさの絵に描いて読む。円の場所と大きさは図の高さを 1 として決めるので、
   * 図の幅が違っても同じ所を読む。景色の全体のときは、真ん中の正方形を読む
   */
  private probe(r: Ready): Uint8Array {
    const { x, y, r: R } = this.all ? { x: 0, y: 0, r: 0.5 } : this.lens;
    const h = PROBE / (2 * R);
    this.setup(r, h, h, 0, 1, true);
    return this.read(r, PROBE, PROBE, 1, 2, h * (0.5 + x) - PROBE / 2, h * (0.5 + y) - PROBE / 2);
  }
  private scan(r: Ready): { d: Uint8Array; h: number } {
    const h = Math.max(12, Math.round((GRID * this.h) / this.w));
    this.setup(r, GRID, h, 0, 1, true);
    return { d: this.read(r, GRID, h, 1, 0), h };
  }
  /** 円の中で偏光板を通る割合 */
  private count(d: Uint8Array): void {
    const phi = this.s.ang * D2R;
    const c = (PROBE - 1) / 2;
    this.s.pass = [0, 1].map((l) => {
      let sum = 0;
      let got = 0;
      for (let j = 0; j < PROBE; j++)
        for (let i = 0; i < PROBE; i++) {
          if (!this.all && Math.hypot(i - c, j - c) > PROBE / 2) continue;
          const v = decode(d, ((l * PROBE + j) * PROBE + i) * 4);
          sum += v.i;
          got += v.i * through(v, phi);
        }
      return sum > PROBE * PROBE * 1e-4 ? got / sum : null;
    }) as State['pass'];
  }

  /** dt だけ進めて描く。用意ができていなければ false */
  draw(t: number, dt: number, dpr: number): boolean {
    const { cur: r, gl, w, h } = this;
    if (!r) return false;
    if (this.id === 'pond' && dt) swim(this.fish, t, dt);
    resizeCanvas(this.cv, w, h, dpr, 1);
    this.inside ??= this.probe(r);
    this.grid ??= this.scan(r);
    this.count(this.inside);
    const { width, height } = this.cv;
    gl.viewport(0, 0, width, height);
    this.setup(r, width, height, t, dpr, false);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const g = fitContext(this.ov, w, h, pixelRatio(2));
    if (g) {
      g.clearRect(0, 0, w, h);
      if (this.see) this.arrows(g, t);
      this.dial(g);
    }
    return true;
  }
  /** 図の点での光。l が 0 なら消したい光、1 なら全部 */
  private light(l: number, x: number, y: number): Light {
    if (!this.grid) return DARK;
    const { d, h } = this.grid;
    const i = clamp(Math.floor((x / this.w) * GRID), 0, GRID - 1);
    const j = clamp(Math.floor((1 - y / this.h) * h), 0, h - 1);
    return decode(d, ((l * h + j) * GRID + i) * 4);
  }
  /** 円の中心と半径 [px] */
  private circle(): [x: number, y: number, r: number] {
    const { lens: l, w, h } = this;
    return [w / 2 + l.x * h, h / 2 - l.y * h, l.r * h];
  }
  /** 消したい光のある所に、振動のマークを描く。円の中では偏光板を通った後の振動にする */
  private arrows(g: G, t: number): void {
    const { w, h, all } = this;
    const small = w < 500;
    const [cx, cy, R] = this.circle();
    const [step, r] = small ? [84, 17] : [116, 27];
    const [nx, ny] = [Math.floor(w / step), Math.floor(h / step)];
    const at: [x: number, y: number, inside: boolean][] = [];
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const x = (w * (i + 0.5)) / nx + (j % 2 ? step / 4 : -step / 4);
        const y = (h * (j + 0.5)) / ny;
        if (all || Math.hypot(x - cx, y - cy) >= R + r * 1.4) at.push([x, y, all]);
      }
    if (!all) for (const [u, v] of small ? INNER.slice(0, 2) : INNER) at.push([cx + u * R, cy + v * R, true]);
    const phi = this.s.ang * D2R;
    for (const [n, [x, y, inside]] of at.entries()) {
      if (x < r || x > w - r || y < r || y > h - r) continue;
      const l = this.light(0, x, y);
      if (l.i < GLOWS[this.id] || l.i < 0.12 * this.light(1, x, y).i) continue;
      const a = inside ? Math.max(0.3, Math.sqrt(through(l, phi))) : 1;
      g.globalAlpha = inside ? Math.min(1, 0.25 + 1.5 * (a - 0.3)) : 1;
      const v = inside
        ? { psi: phi, p: 1, a }
        : { psi: Math.atan2(l.u, l.q) / 2, p: Math.min(1, Math.hypot(l.q, l.u)), a };
      vib(g, x, y, r, v, t + n * 0.37, '244,208,110', small ? 1.8 : 2.2);
      g.globalAlpha = 1;
    }
  }
  /** 透過軸の目印の中心と半径。景色の全体のときは隅に小さく出す */
  private axis(): [x: number, y: number, r: number] {
    const { w, h } = this;
    if (!this.all) return this.circle();
    return w < 500 ? [w - 52, h - 52, 30] : [70, h - 70, 40];
  }
  private dial(g: G): void {
    const { w, h, all } = this;
    const [x, y, R] = this.axis();
    if (all) disc(g, x, y, R + 14, 'rgba(10,13,17,.78)');
    else {
      /* 偏光板の金属の輪 */
      const metal = g.createLinearGradient(x - R, y - R, x + R, y + R);
      for (const [p, c] of [
        [0, '#6d757d'],
        [0.35, '#1d2126'],
        [0.62, '#3c434a'],
        [1, '#0e1114'],
      ] as const)
        metal.addColorStop(p, c);
      for (const [r, lw, col] of [
        [R + 5, 11, metal],
        [R + 10, 1, 'rgba(255,255,255,.28)'],
        [R, 1, 'rgba(255,255,255,.28)'],
      ] as const) {
        g.lineWidth = lw;
        g.strokeStyle = col;
        g.beginPath();
        g.arc(x, y, r, 0, TAU);
        g.stroke();
      }
    }
    const a = this.s.ang * D2R;
    const [c, s] = [Math.cos(a), -Math.sin(a)];
    g.strokeStyle = 'rgba(120,225,255,.95)';
    g.lineWidth = 2;
    g.setLineDash([7, 5]);
    g.beginPath();
    for (const k of [1, -1]) {
      const from = k * R * (all ? 0.1 : 0.8);
      g.moveTo(x + c * from, y + s * from);
      g.lineTo(x + c * k * R, y + s * k * R);
    }
    g.stroke();
    g.setLineDash([]);
    for (const k of [-1, 1]) knob(g, x + c * k * (R + 5), y + s * k * (R + 5), k > 0 ? 10 : 5.5, k > 0);
    if (all) return;
    /* 名前はつまみの横に置く */
    const text = '透過軸';
    g.font = font(w < 500 ? 12 : 13);
    const tw = g.measureText(text).width + 14;
    const lx = clamp(x + c * (R + 5) + (c >= 0 ? 17 : -tw - 17), 6, w - tw - 6);
    const ly = clamp(y + s * (R + 11), 16, h - 16);
    g.fillStyle = 'rgba(10,13,17,.8)';
    g.beginPath();
    g.roundRect(lx, ly - 12, tw, 24, 6);
    g.fill();
    g.fillStyle = '#b9efff';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(text, lx + 7, ly + 0.5);
  }

  /* ---------- 操作 ---------- */
  /** 図の点でできること。縁は回転、円の中は移動 */
  zone(x: number, y: number): 'turn' | 'move' | null {
    const [cx, cy, R] = this.axis();
    const d = Math.hypot(x - cx, y - cy);
    if (this.all) return d < R + 18 ? 'turn' : null;
    if (Math.abs(d - R - 4) < 20) return 'turn';
    return d < R ? 'move' : null;
  }
  /** 図の点が、円の中心から見てどの向きにあるか [度] */
  angleAt(x: number, y: number): number {
    const [cx, cy] = this.axis();
    return Math.atan2(cy - y, x - cx) / D2R;
  }
  /** 円を dx・dy [px] だけ動かす */
  move(dx: number, dy: number): void {
    const { lens: l, w, h } = this;
    const side = (0.48 * w) / h;
    l.x = clamp(l.x + dx / h, -side, side);
    l.y = clamp(l.y - dy / h, -0.45, 0.4);
    this.inside = null;
  }
}
