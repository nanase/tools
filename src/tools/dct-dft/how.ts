/**
 * しくみの枠の 8 つの図（172 × 104）。文は steps.ts にある。
 * 小さな絵を実際に変換して描く。黄は DFT、青緑は DCT、赤は端の段差。
 * 止まっているときは完成した絵で、図を押すと初めから順に進む
 */
import { clamp } from '@lib/num/clamp';
import { type HowFig, mountHowAnim } from '@lib/ui/how-anim';
import { cssVars } from '@lib/ui/theme';
import { put, sheet } from './draw';
import { backward, forward, type Kind } from './fast';
import { boundary, cosines, share } from './seam';
import { waveRows } from './wave';

type G = CanvasRenderingContext2D;
type Rgb = readonly [number, number, number];
const W = 172,
  H = 104,
  /** 小さな絵の一辺の画素 */
  N = 128,
  M = N * N,
  TAU = 2 * Math.PI;
/** テーマの色（prepare で読む） */
const C = { bg: '', ink: '', line: '', red: '#ff3b4e' };
const HUE: Record<Kind, Rgb> = { dft: [255, 196, 64], dct: [84, 236, 226] };
/** 1 周の a から b までの間の進み */
const part = (k: number, a: number, b: number): number => {
  const v = clamp((k - a) / (b - a), 0, 1);
  return v * v * (3 - 2 * v);
};

/* ---------- 小さな絵 ---------- */
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
/** 夕方の空と山。上下と左右の端で明るさが違う */
function dusk(x: number, y: number): Rgb {
  const ridge = 0.62 + 0.2 * Math.abs(x - 0.24) * 2 - 0.07 * Math.sin(9 * x),
    near = 0.86 - 0.1 * Math.sin(3 * x);
  if (y > near) return [30, 44, 40];
  if (y > ridge) return [70, 84, 110];
  if (Math.hypot(x - 0.68, y - 0.36) < 0.13) return [255, 246, 214];
  return mix([72, 128, 190], [250, 190, 130], clamp(y / 0.75, 0, 1));
}
/** 端までちょうどくり返す斜めの縞 */
const stripe = (x: number, y: number): Rgb =>
  mix([28, 74, 122], [240, 234, 214], 0.5 + 0.5 * Math.sin(TAU * 6 * (x + y)));

/** 絵を 1 枚変換したもの */
class Tiny {
  readonly pic = sheet(N);
  /** 色ごとの実部と虚部 */
  private readonly co: [Float32Array, Float32Array][];
  private readonly spec: HTMLCanvasElement;
  private readonly red = sheet(N);
  private readonly out = sheet(N);

  constructor(
    at: (x: number, y: number) => Rgb,
    readonly kind: Kind,
    /** 結果の絵の点を太らせる幅。少ない点だけになる絵で使う */
    private readonly fat = 0,
  ) {
    /* 縁がぎざぎざにならないよう、1 画素の中の 9 点を平均する */
    const rgb = Array.from({ length: M }, (_, i) => {
      const sum = [0, 0, 0];
      for (let q = 0; q < 9; q++)
        for (const [c, v] of at(
          ((i % N) + ((q % 3) + 0.5) / 3) / N,
          (Math.floor(i / N) + (Math.floor(q / 3) + 0.5) / 3) / N,
        ).entries())
          sum[c] += v / 9;
      return sum;
    });
    this.co = [0, 1, 2].map((c) => [Float32Array.from(rgb, (p) => p[c]), new Float32Array(M)]);
    put(
      this.pic,
      N,
      this.pixels(
        this.co.map(([a]) => a),
        0,
        1,
      ),
    );
    this.spec = this.look(Float32Array.from(rgb, (p) => 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2]));
    for (const [re, im] of this.co) forward(kind, N, re, im);
  }
  private pixels(p: readonly Float32Array[], up: number, gain: number): Uint8ClampedArray<ArrayBuffer> {
    const o = new Uint8ClampedArray(4 * M);
    for (let i = 0; i < M; i++) {
      for (let c = 0; c < 3; c++) o[4 * i + c] = up + gain * p[c][i];
      o[4 * i + 3] = 255;
    }
    return o;
  }
  /** くり返しの回数 */
  private fine(i: number): number {
    const u = i % N,
      v = Math.floor(i / N);
    return this.kind === 'dct' ? Math.hypot(u, v) / 2 : Math.hypot(Math.min(u, N - u), Math.min(v, N - v));
  }
  /** くり返しの回数が from から to までの波だけを足した絵。平均の明るさを含まなければ、灰色を中心にして gain 倍する */
  waves(from: number, to: number, gain = 1): HTMLCanvasElement {
    const p = this.co.map(([re, im]) => {
      const a = re.slice(),
        b = im.slice();
      for (let i = 0; i < M; i++) {
        const f = this.fine(i);
        if (f >= from && f < to) continue;
        a[i] = 0;
        b[i] = 0;
      }
      backward(this.kind, N, a, b);
      return a;
    });
    put(this.out, N, this.pixels(p, from > 0 ? 128 : 0, gain));
    return this.out;
  }
  /** 結果の絵と、段差から出た波だけを赤くした絵 */
  private look(a: Float32Array): HTMLCanvasElement {
    const { kind } = this,
      dft = kind === 'dft',
      zero = new Float32Array(M),
      v = new Float32Array(M),
      vi = new Float32Array(M),
      cos = cosines(N),
      o = new Uint8ClampedArray(4 * M),
      r = new Uint8ClampedArray(4 * M),
      cv = sheet(N);
    if (dft) boundary(N, a, v);
    forward(kind, N, a, zero);
    if (dft) forward(kind, N, v, vi);
    const level = (i: number): number => Math.min(1, Math.log10(1 + Math.hypot(a[i], zero[i])) / 3.6);
    for (let d = 0; d < M; d++) {
      const x = d % N,
        y = Math.floor(d / N),
        i = dft ? ((y + N / 2) % N) * N + ((x + N / 2) % N) : d,
        m = this.grown(i, level),
        q = dft && i ? share(a[i], zero[i], v[i], vi[i], cos[i % N] + cos[Math.floor(i / N)] - 4) : 0,
        c = m < 0.55 ? mix([0, 0, 0], HUE[kind], m / 0.55) : mix(HUE[kind], [255, 255, 255], (m - 0.55) / 0.45);
      for (let k = 0; k < 3; k++) o[4 * d + k] = c[k];
      o[4 * d + 3] = 255;
      r.set([255, 59, 78, 255 * Math.min(1, 1.6 * q) * Math.min(1, 1.6 * m)], 4 * d);
    }
    put(this.red, N, r);
    put(cv, N, o);
    return cv;
  }
  /** まわり fat 画素の中でいちばん強い波の明るさ */
  private grown(i: number, level: (i: number) => number): number {
    const { fat } = this,
      dct = this.kind === 'dct';
    let top = 0;
    for (let b = -fat; b <= fat; b++)
      for (let c = -fat; c <= fat; c++) {
        const x = (i % N) + c,
          y = Math.floor(i / N) + b;
        if (c * c + b * b > fat * fat || (dct && (x < 0 || y < 0 || x >= N || y >= N))) continue;
        top = Math.max(top, level(((y + N) % N) * N + ((x + N) % N)));
      }
    return top;
  }
  /** 一辺 s の結果の絵。lit は明るくする輪の大きさ、red は赤い線の伸び */
  drawSpec(g: G, x: number, y: number, s: number, lit = 2 * N, red = 0): void {
    const u = s / N,
      dct = this.kind === 'dct',
      cx = dct ? x : x + s / 2,
      cy = dct ? y : y + s / 2,
      r = Math.max(0, lit) * u * (dct ? 2 : 1);
    const shown = g.globalAlpha;
    g.save();
    g.beginPath();
    g.rect(x, y, s, s);
    g.clip();
    g.fillStyle = '#000';
    g.fillRect(x, y, s, s);
    g.globalAlpha = 0.28 * shown;
    g.drawImage(this.spec, x, y, s, s);
    g.globalAlpha = shown;
    g.save();
    g.beginPath();
    g.arc(cx, cy, r, 0, TAU);
    g.clip();
    g.drawImage(this.spec, x, y, s, s);
    g.restore();
    if (red > 0) {
      const h = (s / 2) * red;
      g.beginPath();
      g.rect(cx - h, cy - h, 2 * h, 2 * h);
      g.clip();
      g.drawImage(this.red, x, y, s, s);
    }
    g.restore();
    if (r > 0 && r < s) {
      g.save();
      g.beginPath();
      g.rect(x, y, s, s);
      g.clip();
      g.beginPath();
      g.arc(cx, cy, r, 0, TAU);
      g.strokeStyle = '#fff';
      g.lineWidth = 1.4;
      g.stroke();
      g.restore();
    }
  }
}
const made: Record<string, Tiny> = {};
const tiny = (what: 'dusk' | 'stripe', kind: Kind): Tiny => {
  made[what + kind] ??= new Tiny(what === 'dusk' ? dusk : stripe, kind, what === 'dusk' ? 0 : 3);
  return made[what + kind];
};

/* ---------- 図 ---------- */
/** 2 枚並べる絵の一辺と、左右の余白・縦の位置。左右の端は図面に入りきらず切れるので、余白を広めに取る */
const S = 72,
  X = 10,
  Y = (H - S) / 2;
function clear(g: G): void {
  g.fillStyle = C.bg;
  g.fillRect(0, 0, W, H);
  g.imageSmoothingQuality = 'high';
}
function edge(g: G, x: number, y: number, s: number, col = C.line, w = 1): void {
  g.strokeStyle = col;
  g.lineWidth = w;
  g.strokeRect(x, y, s, s);
}
/** 細かさの違う 3 枚の波。毎回は計算せず、取っておく */
const parts: HTMLCanvasElement[] = [];
/** 写真が、細かさの違う 3 枚の波に分かれる */
function split(g: G, k: number): void {
  clear(g);
  const t = tiny('dusk', 'dct'),
    s = 58;
  for (const [i, [from, to, gain]] of (
    [
      [6, N, 2.4],
      [2, 6, 1.6],
      [0.4, 2, 1],
    ] as const
  ).entries()) {
    const q = part(k, 0.15 + 0.22 * (2 - i), 0.5 + 0.22 * (2 - i)),
      x = 10 + (102 - 18 * i - 10) * q,
      y = 23 + (12 - 12 * i) * q;
    g.globalAlpha = Math.min(1, 3 * q);
    if (!parts[i]) {
      parts[i] = sheet(N);
      parts[i].getContext('2d')?.drawImage(t.waves(from, to, gain), 0, 0);
    }
    g.drawImage(parts[i], x, y, s, s);
    edge(g, x, y, s, C.bg, 1.5);
  }
  g.globalAlpha = 1;
  g.drawImage(t.pic, X, 23, s, s);
  edge(g, X, 23, s, C.bg, 1.5);
}
/** 輪が広がるにつれて、ぼけた絵が元に戻る */
function gather(g: G, k: number): void {
  clear(g);
  const t = tiny('dusk', 'dft'),
    r = k >= 1 ? 2 * N : 1.2 * 76 ** part(k, 0, 0.94);
  g.drawImage(k >= 1 ? t.pic : t.waves(0, r), X, Y, S, S);
  t.drawSpec(g, W - X - S, Y, S, r);
}
/** 同じ細かさの輪が、DFT では真ん中から、DCT では左上から広がる */
function rings(g: G, k: number): void {
  clear(g);
  const r = 6 + 22 * part(k, 0, 0.9);
  tiny('dusk', 'dft').drawSpec(g, X, Y, S, r);
  tiny('dusk', 'dct').drawSpec(g, W - X - S, Y, S, r);
}
let cloth: HTMLCanvasElement | null = null;
/** 点が真ん中から離れながら回ると、縞が細かくなりながら傾く。反対側の点も同じ縞を表す */
function point(g: G, k: number): void {
  clear(g);
  const t = tiny('dusk', 'dft'),
    q = part(k, 0, 0.9),
    r = 4 + 18 * q,
    a = -0.9 * q,
    at = { u: r * Math.cos(a), v: r * Math.sin(a) },
    m = 2 * N,
    px = new Uint8ClampedArray(4 * m * m),
    line = new Float32Array(m),
    fill = waveRows(0, N, at, m, 0, 0, N / m);
  for (let y = 0, p = 0; y < m; y++) {
    fill(y, line);
    for (let x = 0; x < m; x++, p += 4) {
      const up = line[x] > 0;
      px.set(up ? HUE.dft : [0, 0, 0], p);
      px[p + 3] = 190 * Math.abs(line[x]);
    }
  }
  cloth ??= sheet(m);
  put(cloth, m, px);
  g.drawImage(t.pic, X, Y, S, S);
  g.drawImage(cloth, X, Y, S, S);
  const left = W - X - S,
    u = S / N;
  t.drawSpec(g, left, Y, S);
  for (const [d, size] of [
    [-1, 2.4],
    [1, 4],
  ] as const) {
    g.beginPath();
    g.arc(left + S / 2 + d * at.u * u, Y + S / 2 + d * at.v * u, size, 0, TAU);
    g.lineWidth = 2.6;
    g.strokeStyle = '#000';
    g.stroke();
    g.lineWidth = 1.4;
    g.strokeStyle = '#fff';
    g.stroke();
  }
}
/** 隣に並べた写真。flip なら 1 枚おきに裏返す */
function tiles(g: G, k: number, flip: boolean): void {
  clear(g);
  const pic = tiny('dusk', 'dft').pic,
    s = 58,
    x = (W - s) / 2,
    y = (H - s) / 2,
    q = part(k, 0.08, 0.62),
    /* 隣との間に地の色のすき間が出ないよう、画面の 1 画素ずつ重ねる */
    lap = 1 / g.getTransform().a,
    gap = 16 * (1 - q),
    turn = 0.15 + 0.85 * q;
  for (let j = -1; j <= 1; j++)
    for (let i = -2; i <= 2; i++) {
      if (!i && !j) continue;
      g.save();
      if (flip) {
        /* 辺を軸にして、裏返しながら開く */
        g.translate(x + s / 2 + i * s, y + s / 2 + j * s);
        g.scale(i & 1 ? -turn : 1, j & 1 ? -turn : 1);
      } else g.translate(x + s / 2 + i * (s + gap), y + s / 2 + j * (s + gap));
      g.drawImage(pic, -s / 2 - lap, -s / 2 - lap, s + 2 * lap, s + 2 * lap);
      g.restore();
    }
  /* 1 枚ずつ薄くすると重ねた所だけが濃い線になるので、並べた後で全体を 1 度だけ薄くする */
  g.globalAlpha = 1 - 0.72 * q;
  g.fillStyle = C.bg;
  g.fillRect(0, 0, W, H);
  g.globalAlpha = 1;
  g.drawImage(pic, x, y, s, s);
  const e = part(k, 0.62, 0.92);
  edge(g, x, y, s, '#fff', 1.6);
  if (flip || !e) return;
  g.globalAlpha = e;
  edge(g, x, y, s, C.red, 3);
  g.globalAlpha = 1;
}
/** 段差の縁から、結果の絵に十字が伸びる */
function cross(g: G, k: number): void {
  clear(g);
  const t = tiny('dusk', 'dft');
  g.drawImage(t.pic, X, Y, S, S);
  g.globalAlpha = part(k, 0, 0.25);
  edge(g, X, Y, S, C.red, 3);
  g.globalAlpha = 1;
  t.drawSpec(g, W - X - S, Y, S, 2 * N, part(k, 0.25, 0.9));
}
/** 端がつながる縞と、その DFT・DCT */
function fits(g: G, k: number): void {
  clear(g);
  const s = 48,
    y = (H - s) / 2,
    x = (i: number): number => 9 + i * (s + 5);
  g.drawImage(tiny('stripe', 'dft').pic, x(0), y, s, s);
  g.globalAlpha = part(k, 0.1, 0.4);
  tiny('stripe', 'dft').drawSpec(g, x(1), y, s);
  g.globalAlpha = part(k, 0.5, 0.8);
  if (k > 0.5) tiny('stripe', 'dct').drawSpec(g, x(2), y, s);
  g.globalAlpha = 1;
}

const FIGS: readonly HowFig[] = [
  { draw: split, dur: 2.8 },
  { draw: gather, dur: 3.2 },
  { draw: rings, dur: 2.4 },
  { draw: point, dur: 3 },
  { draw: (g, k) => tiles(g, k, false), dur: 2.4 },
  { draw: cross, dur: 2.6 },
  { draw: (g, k) => tiles(g, k, true), dur: 2.4 },
  { draw: fits, dur: 2.6 },
];
export function mountHow(host: HTMLElement): void {
  mountHowAnim(host, FIGS, {
    w: W,
    h: H,
    zoom: 1.5,
    prepare() {
      const v = cssVars(host);
      Object.assign(C, { bg: v('--screen'), ink: v('--screen-ink'), line: v('--grid') });
    },
  });
}
