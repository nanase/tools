/** 写真と、変換結果を描く */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { EDGE, LAYERS, type Made, type Mode, type Side } from './msg';
import { cycles, mirror, placeOf, type Spot, waveRows, zoomFor } from './wave';

type G = CanvasRenderingContext2D;
const TAU = 2 * Math.PI;

/** 1 つの変換の絵。Worker から届くたびに描き替える */
export interface Sheets {
  /** 選んだ波を重ねた写真 */
  pic: HTMLCanvasElement;
  /** 変換結果の、使わない波（灰色）・使う波（色）・段差を表す波（赤） */
  dim: HTMLCanvasElement;
  lit: HTMLCanvasElement;
  red: HTMLCanvasElement;
  tile: (HTMLCanvasElement | null)[];
  made: Made | null;
  ready: boolean;
}
/** なぞった点。[繰り返しの回数の横, 縦, 太さ, なぞった画像] */
export type Mark = [x: number, y: number, r: number, from: Side];

export interface View {
  /** 写真の一辺の画素 */
  n: number;
  kind: Side;
  mode: Mode;
  /** 層ごとの重み */
  w: readonly number[];
  /** 輪の大きさ（繰り返しの回数） */
  ring: number;
  /** 写真の外側を見せる進み（0〜1） */
  zoom: number;
  /** DFT から DCT への切り替わりの進み（0〜1） */
  turn: number;
  trail: readonly Mark[];
  /** 光らせる層（-1 で無し）と、その強さ */
  mark: number;
  glow: number;
  /** 輪のつまみ。大きさと向き */
  knob: { r: number; angle: number } | null;
  /** 選んだ点の縞。写真に縞を重ねる */
  spot: Spot | null;
  /** ポインタの位置にマークを付ける */
  pin: boolean;
  /** 図だけを見せる。輪やマークを描かない */
  bare: boolean;
}

export function sheet(n: number): HTMLCanvasElement {
  return Object.assign(document.createElement('canvas'), { width: n, height: n });
}
/** 画素を絵に写す */
export function put(cv: HTMLCanvasElement, n: number, px: Uint8ClampedArray<ArrayBuffer>): void {
  if (cv.width !== n) {
    cv.width = n;
    cv.height = n;
  }
  cv.getContext('2d')?.putImageData(new ImageData(px, n, n), 0, 0);
}

/* ---------- 写真 ---------- */
export function drawPhoto(cv: HTMLCanvasElement, sides: readonly Sheets[], v: View): void {
  const W = cv.clientWidth,
    g = W ? fitContext(cv, W, W, pixelRatio(2)) : null;
  if (!g) return;
  /** 縮めて、まわりに並ぶ写真を見せる */
  const k = (W / v.n) * 0.44 ** v.zoom;
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, W);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.save();
  g.translate(W / 2, W / 2);
  g.scale(k, k);
  if (v.turn < 1) spread(g, sides[0].pic, 1, v);
  if (v.turn > 0) spread(g, sides[1].pic, v.turn, v);
  const m = v.spot ? zoomFor(v.n, cycles(v.kind, v.spot), k) : 1;
  /* 囲みの線が縞で途切れて見えないよう、縞を先に描く */
  if (v.spot && m === 1) {
    const w = Math.round(W),
      a = W / k,
      from = (v.n - a) / 2;
    g.drawImage(wide.get(v.kind, v.n, v.spot, w, from, from, a / w), -a / 2, -a / 2, a, a);
  }
  if (v.zoom > 0) frame(g, sides[v.kind].made, k, v);
  g.restore();
  if (v.spot && m > 1) lens(g, W, k, m, v, v.spot);
}
/** 写真を並べる。DFT から DCT へ切り替わるにつれて、隣の写真が裏返る */
function spread(g: G, pic: HTMLCanvasElement, alpha: number, { n, zoom, turn }: View): void {
  const R = zoom > 0 ? 2 : 0,
    /* 隣との間に背景色が透けないよう、画面の 0.6 画素ずつ重ねる（両側で 1 画素を超えないと透ける） */
    lap = zoom > 0 ? 0.6 / g.getTransform().a : 0;
  for (let j = -R; j <= R; j++)
    for (let i = -R; i <= R; i++) {
      g.save();
      g.globalAlpha = alpha;
      g.translate(i * n, j * n);
      g.scale(i & 1 ? 1 - 2 * turn : 1, j & 1 ? 1 - 2 * turn : 1);
      g.drawImage(pic, -n / 2 - lap, -n / 2 - lap, n + 2 * lap, n + 2 * lap);
      g.restore();
    }
}
/** 元の写真を白い線で囲み、外側を暗くする。DFT では、端の段差のある所を赤くする */
function frame(g: G, made: Made | null, k: number, { n, kind, zoom, turn }: View): void {
  const h = n / 2;
  g.beginPath();
  g.rect(-3 * n, -3 * n, 6 * n, 6 * n);
  g.rect(-h, -h, n, n);
  g.fillStyle = `rgb(0 0 0 / ${0.26 * zoom})`;
  g.fill('evenodd');
  g.lineWidth = 2.5 / k;
  g.strokeStyle = `rgb(255 255 255 / ${zoom})`;
  g.strokeRect(-h, -h, n, n);
  if (kind || !made || turn >= 1) return;
  const c = 6 / k,
    st = n / made.n,
    a = zoom * (1 - turn);
  g.fillStyle = '#ff3b4e';
  for (let i = 0; i < made.n; i += 2) {
    const p = i * st - h;
    g.globalAlpha = a * made.gapX[i];
    g.fillRect(p, -h - c / 2, 2 * st, c);
    g.fillRect(p, h - c / 2, 2 * st, c);
    g.globalAlpha = a * made.gapY[i];
    g.fillRect(-h - c / 2, p, c, 2 * st);
    g.fillRect(h - c / 2, p, c, 2 * st);
  }
}

/* ---------- 選んだ点の縞 ---------- */
/** 縞の山の色。変換結果の色とそろえる。谷は黒 */
const CREST = [
  [255, 206, 92],
  [112, 240, 230],
] as const;
/** 縞の絵を取っておき、同じ縞なら作り直さない */
class Cloth {
  private readonly cv = sheet(1);
  private key = '';
  private px = new ImageData(1, 1);
  /** 一辺 w の縞。写真の (x0, y0) から、1 マスに step 画素ずつ進む */
  get(kind: Side, n: number, spot: Spot, w: number, x0: number, y0: number, step: number): HTMLCanvasElement {
    const key = [kind, n, spot.u, spot.v, w, x0, y0, step].join();
    if (key === this.key) return this.cv;
    this.key = key;
    if (this.px.width !== w) {
      this.px = new ImageData(w, w);
      this.cv.width = w;
      this.cv.height = w;
    }
    const o = this.px.data,
      [r, g, b] = CREST[kind],
      line = new Float32Array(w),
      fill = waveRows(kind, n, spot, w, x0, y0, step);
    for (let y = 0, p = 0; y < w; y++) {
      fill(y, line);
      for (let x = 0; x < w; x++, p += 4) {
        const s = line[x],
          up = s > 0;
        o[p] = up ? r : 0;
        o[p + 1] = up ? g : 0;
        o[p + 2] = up ? b : 0;
        o[p + 3] = up ? 150 * s : -165 * s;
      }
    }
    this.cv.getContext('2d')?.putImageData(this.px, 0, 0);
    return this.cv;
  }
}
const wide = new Cloth(),
  close = new Cloth();
/** 拡大した窓の一辺と右下の余白、拡大する所の写真の上の位置。どれも写真の一辺に対する割合 */
const LENS = { size: 0.53, right: 0.03, bottom: 0.03, from: 0.22 };

/** 細かくて縞を見分けられない波を、写真の一部を m 倍に拡大した窓に出す */
function lens(g: G, W: number, k: number, m: number, { n, kind }: View, spot: Spot): void {
  const L = Math.round(W * LENS.size),
    x = Math.round(W * (1 - LENS.right) - L),
    y = Math.round(W * (1 - LENS.bottom) - L),
    /** 拡大する所の一辺（画面の長さ）と、左上の角 */
    a = L / m,
    ax = W / 2 + (LENS.from - 0.5) * n * k - a / 2,
    d = pixelRatio(2);
  /* 描き終えた写真の一部をそのまま広げる */
  g.save();
  g.shadowColor = 'rgb(0 0 0 / .7)';
  g.shadowBlur = 14;
  g.fillStyle = '#000';
  g.fillRect(x, y, L, L);
  g.restore();
  g.drawImage(g.canvas, ax * d, ax * d, a * d, a * d, x, y, L, L);
  const px = (ax - W / 2) / k + n / 2;
  g.drawImage(close.get(kind, n, spot, L, px, px, a / k / L), x, y, L, L);
  /* 広げた所を四角で示し、窓と線でつなぐ */
  g.beginPath();
  g.rect(ax, ax, a, a);
  g.rect(x, y, L, L);
  g.moveTo(ax + a, ax);
  g.lineTo(x + L, y);
  g.moveTo(ax, ax + a);
  g.lineTo(x, y + L);
  g.lineWidth = 3.5;
  g.strokeStyle = 'rgb(0 0 0 / .45)';
  g.stroke();
  g.lineWidth = 1.5;
  g.strokeStyle = '#fff';
  g.stroke();
}

/* ---------- 変換した結果 ---------- */
export function drawChart(cv: HTMLCanvasElement, sides: readonly Sheets[], v: View): void {
  const S = cv.clientWidth,
    g = S ? fitContext(cv, S, S, pixelRatio(2)) : null;
  if (!g) return;
  g.globalAlpha = 1;
  g.fillStyle = '#000';
  g.fillRect(0, 0, S, S);
  if (v.turn < 1) result(g, S, sides[0], 0, 1, v);
  if (v.turn > 0) result(g, S, sides[1], 1, v.turn, v);
  g.globalAlpha = 1;
  if (v.spot && v.pin) pin(g, S, v, v.spot);
}
/** ポインタの位置のマーク。DFT では、同じ縞になる反対側の点にも細いマークを付ける */
function pin(g: G, S: number, { n, kind }: View, spot: Spot): void {
  const twin = mirror(kind, n, spot);
  for (const [at, r] of [
    [twin, 5],
    [spot, 8],
  ] as const) {
    if (!at) continue;
    const [x, y] = placeOf(kind, n, at);
    g.beginPath();
    g.arc(x * S, y * S, r, 0, TAU);
    g.lineWidth = 4;
    g.strokeStyle = 'rgb(0 0 0 / .6)';
    g.stroke();
    g.lineWidth = 2;
    g.strokeStyle = '#fff';
    g.stroke();
  }
}
/** 使っている波の所だけ、色つきの絵を重ねる。k は描く変換で、切り替わりの間は両方を描く */
function result(g: G, S: number, s: Sheets, k: Side, alpha: number, v: View): void {
  /** いちばんゆるやかな波の位置と、繰り返しの回数 1 つ分の長さ */
  const mid = k ? 0 : S / 2,
    u = ((k ? 2 : 1) * S) / v.n,
    whole = 2 * v.n,
    z = k ? 0 : v.zoom;
  const disc = (r: number): void => {
    g.moveTo(mid + r * u, mid);
    g.arc(mid, mid, r * u, 0, TAU);
  };
  const band = (l: number): void => {
    disc(EDGE[l] ?? whole);
    if (l) disc(EDGE[l - 1]);
  };
  const paint = (a: number, shape: () => void): void => {
    if (a <= 0 || !s.ready) return;
    g.save();
    g.beginPath();
    shape();
    g.clip('evenodd');
    g.globalAlpha = alpha * a;
    g.drawImage(s.lit, 0, 0, S, S);
    if (z > 0) {
      g.globalAlpha = alpha * a * z;
      g.drawImage(s.red, 0, 0, S, S);
    }
    g.restore();
  };
  g.globalAlpha = alpha;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  if (s.ready) g.drawImage(s.dim, 0, 0, S, S);
  if (v.mode === 'layers') {
    if (v.w.every((x) => x === 1)) paint(1, () => g.rect(0, 0, S, S));
    else for (let l = 0; l < LAYERS; l++) paint(v.w[l], () => band(l));
  } else if (v.mode === 'in') paint(1, () => disc(v.ring));
  else if (v.mode === 'out')
    paint(1, () => {
      disc(whole);
      disc(v.ring);
    });
  else if (s.ready) g.drawImage(traced(S, s, k, mid, u, z, v.trail), 0, 0, S, S);

  if (v.bare) return;
  const arc = (r: number): void => {
    g.beginPath();
    g.arc(mid, mid, r * u, 0, TAU);
    g.stroke();
  };
  if (v.mode === 'layers') {
    if (v.mark >= 0 && v.glow > 0) {
      const a = Math.min(1, v.glow * 3);
      g.beginPath();
      band(v.mark);
      g.fillStyle = `rgb(255 255 255 / ${0.28 * a})`;
      g.fill('evenodd');
      g.lineWidth = 2;
      g.strokeStyle = `rgb(255 255 255 / ${a})`;
      g.stroke();
    }
    if (v.spot) return;
    g.lineWidth = 1;
    g.strokeStyle = 'rgb(255 255 255 / .38)';
    for (const [l, r] of EDGE.entries()) if (!v.knob || l !== HELD) arc(r);
    g.lineWidth = 1.5;
    g.strokeStyle = 'rgb(255 255 255 / .7)';
    if (v.knob) arc(v.knob.r);
  } else if (v.mode !== 'pen') {
    g.lineWidth = 5;
    g.strokeStyle = 'rgb(0 0 0 / .5)';
    arc(v.ring);
    g.lineWidth = 2.5;
    g.strokeStyle = '#fff';
    arc(v.ring);
  }
  if (v.knob) knob(g, mid, v.knob.r * u, v.knob.angle, k);
}
/** 層を重ねて見せている間に、つまみを付ける輪 */
export const HELD = 3;

/** 輪のつまみ。つかんで動かせることを、内と外を向いた矢印で見せる */
function knob(g: G, mid: number, r: number, angle: number, k: Side): void {
  /* DCT の絵には右下の 4 分の 1 しかない */
  const a = k ? Math.atan2(Math.abs(Math.sin(angle)), Math.abs(Math.cos(angle))) : angle;
  g.save();
  g.translate(mid + r * Math.cos(a), mid + r * Math.sin(a));
  g.rotate(a);
  g.beginPath();
  g.arc(0, 0, 12, 0, TAU);
  g.fillStyle = '#fff';
  g.shadowColor = 'rgb(0 0 0 / .6)';
  g.shadowBlur = 6;
  g.fill();
  g.shadowBlur = 0;
  g.beginPath();
  g.moveTo(-7, 0);
  g.lineTo(7, 0);
  for (const d of [-1, 1]) {
    g.moveTo(d * 4, -3.2);
    g.lineTo(d * 7.4, 0);
    g.lineTo(d * 4, 3.2);
  }
  g.lineWidth = 1.8;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = '#16181b';
  g.stroke();
  g.restore();
}

let stencil: HTMLCanvasElement | null = null;
/** なぞった範囲だけを残したカラーの画像。なぞった丸を別の画像に描き、それをマスクにして切り抜く */
function traced(
  S: number,
  s: Sheets,
  k: Side,
  mid: number,
  u: number,
  z: number,
  trail: readonly Mark[],
): HTMLCanvasElement {
  stencil ??= sheet(1);
  const d = pixelRatio(2),
    g = fitContext(stencil, S, S, d);
  if (!g) return stencil;
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;
  g.clearRect(0, 0, S, S);
  g.beginPath();
  const dot = (x: number, y: number, r: number): void => {
    g.moveTo(mid + (x + r) * u, mid + y * u);
    g.arc(mid + x * u, mid + y * u, r * u, 0, TAU);
  };
  for (const [x, y, r, from] of trail) {
    if (k) {
      dot(Math.abs(x), Math.abs(y), r);
      continue;
    }
    dot(x, y, r);
    dot(-x, -y, r);
    if (from) {
      dot(-x, y, r);
      dot(x, -y, r);
    }
  }
  g.fill();
  g.globalCompositeOperation = 'source-in';
  g.imageSmoothingQuality = 'high';
  g.drawImage(s.lit, 0, 0, S, S);
  if (z > 0) {
    g.globalCompositeOperation = 'source-atop';
    g.globalAlpha = z;
    g.drawImage(s.red, 0, 0, S, S);
  }
  return stencil;
}
