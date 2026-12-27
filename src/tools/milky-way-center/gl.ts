/** 映像の本体。画像の層を重ね、その上に星の点を足す */
import { buildProgram, getGL2 } from '@lib/gfx/gl';
import { clamp } from '@lib/num/clamp';
import { perfNow } from '@lib/num/clock';
import {
  type Band,
  covers,
  darken,
  FRINGE,
  GLOW,
  LAYERS,
  type Layer,
  layerAlpha,
  liveShare,
  TONE_ORDER,
  TONES,
  type ToneName,
  toneShare,
  visibleGain,
} from './layers';
import { drift, STARS, toScreen } from './orbit';
import { DRIFTS } from './orbits';
import { SEC, smooth, V_IR, V_LIVE, type View } from './view';

const BASE = `${import.meta.env.BASE_URL}milky-way-center/`;
const HEAD = '#version 300 es\nprecision highp float;\n';

const PIC_V = `${HEAD}in vec2 a;uniform vec2 c,h;out vec2 uv;
void main(){uv=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(c+a*h,0.,1.);}`;
/* q は濃くする量。t は外側の画像の調子（場所ごとの倍率 g と足す量 p）に合わせる割合。fe・fy はふちをなじませる幅 */
const PIC_F = `${HEAD}in vec2 uv;uniform sampler2D s,g,p;uniform vec2 gs;uniform float al,fe,fy,ex,q,t;out vec4 o;
void main(){vec4 c=texture(s,uv);vec3 k=c.rgb;
if(t>0.){vec2 w=(uv-.5)*gs+.5;k=clamp(mix(k,k*texture(g,w).rgb+texture(p,w).rgb,t),0.,1.);}
if(q>0.)k=pow(k,vec3(1.+q));
if(fe>0.){vec2 e=smoothstep(vec2(0.),vec2(fe),min(uv,1.-uv));c.a*=e.x*e.y;}
if(fy>0.)k*=smoothstep(0.,fy,min(uv.y,1.-uv.y));
o=vec4(k*ex,c.a*al);}`;
/* 星。中心の明るい部分に、まわりの淡い光を足す。mode 0 は可視光の星、1 は中心の星団 */
const DOT_V = `${HEAD}in vec2 a;in float m;in vec3 k;uniform vec2 c,sc;uniform float lim,px,al,mode;out vec3 kk;out float g;
void main(){float d=lim-m;gl_Position=vec4((a-c)*sc,0.,1.);
float f=mode<.5?clamp(d*.42,0.,3.4):clamp(.35+d*.36,0.,3.2);
float s=mode<.5?1.6+f*1.5:2.2+f*f*1.55+f*1.6;
g=al*(mode<.5?clamp(d*.9,0.,1.):clamp(.25+d*.5,0.,1.));
gl_PointSize=min(s*px*(mode<.5?2.:3.4),120.);if(d<=-.7)gl_Position=vec4(9.);kk=k;}`;
const DOT_F = `${HEAD}in vec3 kk;in float g;uniform float mode;out vec4 o;
void main(){float r=length(gl_PointCoord*2.-1.);if(r>1.)discard;
float a=exp(-r*r*(mode<.5?5.:14.)),b=mode<.5?0.:.2*pow(1.-r,3.);
o=vec4(mix(kk,vec3(1.),a*a*.85)*(a+b)*g,1.);}`;

type Uniforms = Record<string, WebGLUniformLocation | null>;
interface Program {
  p: WebGLProgram;
  u: Uniforms;
}
interface Dots {
  vao: WebGLVertexArrayObject;
  buf: WebGLBuffer;
  n: number;
}
/** 可視光の星の表。half は範囲の半分 [°]、faint はこの表の星が見え始める等級、far は中心からの遠さの順に並べた値 */
interface Field extends Dots {
  half: number;
  faint: number;
  far: Float32Array;
}
interface Picture {
  st: 'none' | 'wait' | 'ready' | 'on' | 'fail';
  bmp?: ImageBitmap;
  tex?: WebGLTexture;
  /** テクスチャにした時刻か、読めなかった時刻 [ms] */
  at: number;
}

/** stars.bin の中身。範囲の半分 [°] と星の数、見え始める等級 */
export const FIELDS: readonly (readonly [half: number, n: number, faint: number])[] = [
  [9, 8191, 0],
  [3.375, 11534, 10.4],
  [1.2, 10098, 12.6],
  [0.45, 5748, 14.8],
  [0.15, 2329, 17],
  [0.0525, 328, 19.5],
];
/** 縮尺ごとの、見える星の限りの等級 */
const LIMITS = [
  [12, 9.6],
  [4.5, 11.8],
  [1.6, 14],
  [0.6, 16.2],
  [0.2, 18.8],
  [0.07, 21],
  [0.01, 22],
] as const;
export function limitMag(v: number, w: number): number {
  const wide = 3.2 * Math.log10(Math.min(1.3, w / 1200));
  if (v > 12) return 9.6 - Math.log(v / 12) * 2.6 + wide;
  for (let i = 1; i < LIMITS.length; i++) {
    const [v0, m0] = LIMITS[i - 1],
      [v1, m1] = LIMITS[i];
    if (v >= v1) return m0 + ((m1 - m0) * Math.log(v / v0)) / Math.log(v1 / v0) + wide;
  }
  return 22 + wide;
}
/** 星の色。Gaia の BP−RP から */
function starColor(c: number): [number, number, number] {
  const t = clamp((c - 0.2) / 3, 0, 1);
  return [clamp(0.72 + t * 0.6, 0, 1), clamp(0.84 - t * 0.12, 0, 1), clamp(1.12 - t * 0.72, 0, 1)];
}

/** 層の画像を、縮尺がどこまで近づいたら読み始めるか（現れ始める縮尺の何倍か） */
const AHEAD = 4;
/** 読み終えた画像を現すまでの時間 [ms] */
const FADE = 500;
const LIVE_COLOR = [0.72, 0.86, 1] as const;

/** 読めなかったときに、もう一度読むまでの時間 [ms] */
const RETRY = [1000, 4000];
/** 読めなかった画像を、操作に合わせて読み直してよくなるまでの時間 [ms] */
const AGAIN = 8000;
async function bytes(name: string, n = 0): Promise<ArrayBuffer> {
  try {
    const r = await fetch(BASE + name);
    if (!r.ok) throw new Error(`${name}: ${r.status}`);
    return await r.arrayBuffer();
  } catch (e) {
    if (n >= RETRY.length) throw e;
    await new Promise((done) => setTimeout(done, RETRY[n]));
    return bytes(name, n + 1);
  }
}
/** 星の表は、読めなくても画像だけで映せる */
const skip = (): void => {};

export class SkyGL {
  readonly gl: WebGL2RenderingContext;
  private readonly pic: Program;
  private readonly dot: Program;
  private readonly quad: WebGLVertexArrayObject;
  private readonly pics = new Map<string, Picture>();
  private readonly tones = new Map<ToneName, [WebGLTexture, WebGLTexture]>();
  private fields: Field[] = [];
  /** 中心の星団の、動かない星と動く星 */
  private still: Dots | null = null;
  private readonly live: Dots;
  private readonly liveData: Float32Array;
  private readonly small = Math.min(screen.width, screen.height) < 700;

  /** @param wake 画像が届いて、描き直しが要るときに呼ぶ */
  constructor(
    private readonly cv: HTMLCanvasElement,
    private readonly wake: () => void,
  ) {
    const gl = getGL2(cv, { antialias: false, alpha: false, premultipliedAlpha: false });
    this.gl = gl;
    this.pic = this.program(PIC_V, PIC_F);
    this.dot = this.program(DOT_V, DOT_F);
    this.quad = gl.createVertexArray();
    gl.bindVertexArray(this.quad);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    for (const l of [...LAYERS, GLOW]) this.pics.set(l.name, { st: 'none', at: 0 });
    const mags = [...STARS.map((s) => s.mag), ...DRIFTS.map((d) => d[1])];
    this.liveData = new Float32Array(mags.length * 6);
    for (const [i, m] of mags.entries()) this.liveData.set([0, 0, m, ...LIVE_COLOR], i * 6);
    this.live = this.dots(this.liveData, gl.DYNAMIC_DRAW);
  }

  /** 表を読む。星の表は後から届いてよいので、調子の表だけを待つ */
  async load(): Promise<void> {
    void bytes('stars.bin').then((b) => this.setFields(b), skip);
    void bytes('center.bin').then((b) => this.setStill(b), skip);
    this.setTones(await bytes('tone.bin'));
  }
  /** いま主に映す画像を読めなかったか */
  failed(band: Band, v: number): boolean {
    const l = LAYERS.findLast((q) => q.band === band && layerAlpha(q, v) > 0.5);
    return !!l && this.pics.get(l.name)?.st === 'fail';
  }

  private program(vs: string, fs: string): Program {
    const { gl } = this,
      p = buildProgram(gl, vs, fs, 'a'),
      u: Uniforms = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < n; i++) {
      const name = gl.getActiveUniform(p, i)?.name;
      if (name) u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  }
  /** 1 点は x・y・等級・色 3 つ */
  private dots(data: Float32Array, usage: number): Dots {
    const { gl } = this,
      vao = gl.createVertexArray(),
      buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    for (const [name, size, at] of [
      ['a', 2, 0],
      ['m', 1, 8],
      ['k', 3, 12],
    ] as const) {
      const l = gl.getAttribLocation(this.dot.p, name);
      gl.enableVertexAttribArray(l);
      gl.vertexAttribPointer(l, size, gl.FLOAT, false, 24, at);
    }
    return { vao, buf, n: data.length / 6 };
  }

  private setFields(b: ArrayBuffer): void {
    const v = new DataView(b);
    let at = 0;
    this.fields = FIELDS.map(([half, n, faint]) => {
      const a = new Float32Array(n * 6),
        far = new Float32Array(n);
      for (let j = 0; j < n; j++, at += 6) {
        const x = v.getInt16(at, true) / 32767,
          y = v.getInt16(at + 2, true) / 32767;
        a.set([x, y, v.getUint8(at + 4) / 10, ...starColor(v.getUint8(at + 5) / 50)], j * 6);
        far[j] = Math.max(Math.abs(x), Math.abs(y));
      }
      return { ...this.dots(a, this.gl.STATIC_DRAW), half, faint, far };
    });
    this.wake();
  }
  private setStill(b: ArrayBuffer): void {
    const v = new DataView(b),
      n = b.byteLength / 8,
      a = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) {
      const [x, y] = toScreen(v.getInt16(i * 8, true) / 1000, v.getInt16(i * 8 + 2, true) / 1000);
      a.set([x, y, v.getUint8(i * 8 + 4) / 10], i * 6);
      for (let c = 0; c < 3; c++) a[i * 6 + 3 + c] = v.getUint8(i * 8 + 5 + c) / 255;
    }
    this.still = this.dots(a, this.gl.STATIC_DRAW);
    this.wake();
  }
  private setTones(b: ArrayBuffer): void {
    const { gl } = this,
      all = new Int16Array(b);
    let at = 0;
    for (const name of TONE_ORDER) {
      const { nx, ny } = TONES[name];
      const table = (from: number): WebGLTexture => {
        const a = new Float32Array(nx * ny * 4);
        for (let i = 0; i < nx * ny; i++) for (let c = 0; c < 3; c++) a[i * 4 + c] = all[at + i * 6 + from + c] / 100;
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, nx, ny, 0, gl.RGBA, gl.FLOAT, a);
        this.clampEdges();
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        return t;
      };
      this.tones.set(name, [table(0), table(3)]);
      at += nx * ny * 6;
    }
  }
  private clampEdges(): void {
    const { gl } = this;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  /* ---------- 画像の読み込み ---------- */
  private async fetchPicture(name: string, wide: boolean): Promise<void> {
    const p = this.pics.get(name);
    if (!p || (p.st !== 'none' && !(p.st === 'fail' && perfNow() - p.at > AGAIN))) return;
    p.st = 'wait';
    try {
      const blob = new Blob([await bytes(`${name}.avif`)], { type: 'image/avif' });
      /* 狭い画面では、画面の画素より細かい画像を持たない */
      p.bmp = await createImageBitmap(blob, {
        premultiplyAlpha: 'none',
        ...(this.small && !wide ? { resizeWidth: 1100, resizeQuality: 'high' } : {}),
      });
      p.st = 'ready';
      this.wake();
    } catch {
      p.st = 'fail';
      p.at = perfNow();
      this.wake();
    }
  }
  /** 届いた画像を、1 回に 1 枚だけテクスチャにする。まとめて送ると、動きが引っかかる */
  private upload(soft: (name: string) => boolean): void {
    for (const [name, p] of this.pics) {
      if (p.st !== 'ready' || !p.bmp) continue;
      const { gl } = this,
        a = soft(name);
      p.tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, p.tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, a ? gl.RGBA8 : gl.RGB8, a ? gl.RGBA : gl.RGB, gl.UNSIGNED_BYTE, p.bmp);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      this.clampEdges();
      p.bmp.close();
      p.bmp = undefined;
      p.st = 'on';
      p.at = perfNow();
      return;
    }
  }
  /** 今の縮尺と、この先に要る画像を読み始める。近赤外線へ替わる手前では、その画像も用意する */
  private request(s: View, bands: readonly Band[]): void {
    const near = (l: Layer): boolean => s.v < l.from * AHEAD && s.v > 1e-4 * l.w && (l.w < 200 || s.v > l.w / 40);
    const soon = !bands.includes('i') && s.v < V_IR * AHEAD;
    for (const l of LAYERS)
      if (bands.includes(l.band) ? near(l) : soon && l.band === 'i' && near(l))
        void this.fetchPicture(l.name, l.w > 200);
    if (s.v < V_LIVE * AHEAD) void this.fetchPicture(GLOW.name, false);
  }
  /** まだ映していない光の画像を、先に読み始める */
  want(band: Band, s: View): void {
    this.request(s, [band]);
  }
  /** いま映すべき画像が 1 枚でもテクスチャになっているか */
  ready(band: Band, s: View): boolean {
    return LAYERS.some((l) => l.band === band && layerAlpha(l, s.v) > 0.5 && this.pics.get(l.name)?.tex);
  }

  /* ---------- 描画 ---------- */
  /** 動く星を時刻 t [年] の位置へ動かす */
  move(t: number): void {
    const { gl, liveData: a } = this;
    let i = 0;
    for (const s of STARS) {
      const [x, y] = s.at(t);
      a[i] = x;
      a[i + 1] = y;
      i += 6;
    }
    for (let k = 0; k < DRIFTS.length; k++, i += 6) [a[i], a[i + 1]] = drift(k, t);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.live.buf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, a);
  }

  /**
   * 1 コマ描く。split が null なら画面の全体に、可視光の上へ近赤外線を mix の濃さで重ねる。
   * split があれば、その割合の位置より左を可視光、右を近赤外線にする
   */
  draw(s: View, dpr: number, mix: number, split: number | null): void {
    const { gl, cv } = this;
    const bands: Band[] = split !== null || (mix > 0 && mix < 1) ? ['v', 'i'] : [mix > 0 ? 'i' : 'v'];
    this.request(s, bands);
    this.upload((n) => LAYERS.some((l) => l.name === n && l.soft));
    gl.viewport(0, 0, cv.width, cv.height);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0.012, 0.014, 0.02, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    if (split !== null) {
      this.band('v', s, dpr, 1, 1, 0, split);
      this.band('i', s, dpr, 1, 1, split, 1);
      return;
    }
    /* 可視光の画像は薄めない。薄めると、替わる途中で画面が暗くなる */
    if (mix < 1) this.band('v', s, dpr, 1, 1 - mix, 0, 1);
    if (mix > 0) this.band('i', s, dpr, mix, mix, 0, 1);
  }

  /** 1 つの光で描く。x0〜x1 は画面の幅に対する範囲、dots は星の点の濃さ */
  private band(band: Band, s: View, dpr: number, share: number, dots: number, x0: number, x1: number): void {
    const { gl, cv } = this;
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(Math.round(x0 * cv.width), 0, Math.round((x1 - x0) * cv.width), cv.height);
    this.pictures(band, s, share);
    gl.useProgram(this.dot.p);
    gl.blendFunc(gl.ONE, gl.ONE);
    if (band === 'v') this.fieldDots(s, dpr, dots);
    else this.liveDots(s, dpr, dots);
  }

  private pictures(band: Band, s: View, share: number): void {
    const { gl } = this,
      { u } = this.pic,
      now = perfNow(),
      high = (s.v * s.h) / s.w;
    const list = LAYERS.filter((l) => l.band === band).map((l) => {
      const p = this.pics.get(l.name),
        age = p?.tex ? (now - p.at) / FADE : 0,
        a = layerAlpha(l, s.v) * Math.min(1, age);
      if (p?.tex && age < 1) this.wake();
      return { l, tex: p?.tex, a, whole: a === 1 && covers(l, s) };
    });
    /* 内側の画像が画面をおおっていれば、外側は描かない */
    const from = Math.max(
      0,
      list.findLastIndex((e) => e.whole),
    );
    gl.useProgram(this.pic.p);
    gl.bindVertexArray(this.quad);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform1i(u.s, 0);
    gl.uniform1i(u.g, 1);
    gl.uniform1i(u.p, 2);
    gl.uniform2f(u.c, (-2 * s.cx) / s.v, (-2 * s.cy) / high);
    const put = (tex: WebGLTexture, w: number, h: number): void => {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform2f(u.h, w / s.v, h / high);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    for (const { l, tex, a } of list.slice(from)) {
      if (!tex || a <= 0) continue;
      const all = l.w > 200,
        t = toneShare(l, Math.max(s.v, (high * l.w) / l.h)),
        tone = this.tones.get(l.src as ToneName);
      gl.uniform1f(u.al, a * share);
      gl.uniform1f(u.fe, all || l.soft ? 0 : FRINGE);
      gl.uniform1f(u.fy, all ? 0.09 : 0);
      gl.uniform1f(u.ex, band === 'v' ? visibleGain(s.v) : 1);
      gl.uniform1f(u.q, darken(l, s.v));
      gl.uniform1f(u.t, tone ? t : 0);
      if (tone && t > 0) {
        const { w, h } = TONES[l.src as ToneName];
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, tone[0]);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, tone[1]);
        gl.uniform2f(u.gs, l.w / w, l.h / h);
      }
      put(tex, l.w, l.h);
    }
    /* 星が動き始めたら、写真の星を消して、星を除いた背景に替える */
    const live = band === 'i' ? liveShare(s.v) : 0,
      glow = this.pics.get(GLOW.name)?.tex;
    if (live > 0 && glow) {
      gl.uniform1f(u.al, live * share);
      gl.uniform1f(u.fe, 0.05);
      for (const k of [u.fy, u.q, u.t]) gl.uniform1f(k, 0);
      gl.uniform1f(u.ex, (0.6 - 0.54 * smooth(6 * SEC, 1.2 * SEC, s.v)) * smooth(0.002 * SEC, 0.01 * SEC, s.v));
      put(glow, GLOW.w, GLOW.h);
    }
  }

  /** 可視光の星。写真より近づいた所を、星の表の点で補う */
  private fieldDots(s: View, dpr: number, share: number): void {
    const { gl } = this,
      { u } = this.dot,
      a = share * smooth(11, 5, s.v),
      lim = limitMag(s.v, s.w),
      high = (s.v * s.h) / s.w;
    if (a <= 0) return;
    gl.uniform1f(u.mode, 0);
    gl.uniform1f(u.lim, lim);
    gl.uniform1f(u.al, a);
    gl.uniform1f(u.px, dpr);
    const reach = Math.max(s.v, high) / 2 + Math.max(Math.abs(s.cx), Math.abs(s.cy));
    for (const f of this.fields) {
      if (f.faint > lim) continue;
      /* 中心から近い順に並んでいるので、画面に入る星までで止める */
      let lo = 0,
        hi = f.n;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (f.far[m] < reach / f.half) lo = m + 1;
        else hi = m;
      }
      gl.uniform2f(u.c, s.cx / f.half, s.cy / f.half);
      gl.uniform2f(u.sc, (2 * f.half) / s.v, (2 * f.half) / high);
      gl.bindVertexArray(f.vao);
      gl.drawArrays(gl.POINTS, 0, lo);
    }
  }

  /** 中心の星団の星 */
  private liveDots(s: View, dpr: number, share: number): void {
    const { gl } = this,
      { u } = this.dot,
      live = liveShare(s.v),
      high = (s.v * s.h) / s.w;
    if (live <= 0) return;
    gl.uniform1f(u.mode, 1);
    gl.uniform1f(u.lim, 16.6 + 2 * smooth(9 * SEC, SEC, s.v));
    gl.uniform1f(u.al, share * live);
    gl.uniform1f(u.px, dpr * (1.25 + 0.35 * smooth(6 * SEC, SEC, s.v)) * (s.w < 600 ? 0.8 : 1));
    gl.uniform2f(u.c, s.cx / SEC, s.cy / SEC);
    gl.uniform2f(u.sc, (2 * SEC) / s.v, (2 * SEC) / high);
    for (const d of [s.v > 1e-3 * SEC ? this.still : null, this.live]) {
      if (!d) continue;
      gl.bindVertexArray(d.vao);
      gl.drawArrays(gl.POINTS, 0, d.n);
    }
  }
}
