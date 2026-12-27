/** 波形・楽譜・変化のグラフの描画 */
import { surface } from '@lib/gfx/wave-canvas';
import { noteName } from '@lib/music/note';
import { bend, env, KIND, type Patch, stepsOf, type Take, type Tune } from './tune';
export const HUE = ['#dfba55', '#68b4c6', '#8fb886', '#c3a0b4'] as const;
const BG = '#0d1114',
  INK2 = '#aab3b8',
  FONT = '"IBM Plex Sans JP","Hiragino Sans",sans-serif';
type G = CanvasRenderingContext2D;
export interface Look {
  w: Tune;
  take: Take;
  heard: boolean[];
  sel: number;
}
/** 曲を通した高さの範囲（ノイズと太鼓を除く） */
const memo = new WeakMap<Tune, [number, number]>();
function range(w: Tune): [number, number] {
  let r = memo.get(w);
  if (r) return r;
  let lo = 200,
    hi = 0;
  for (const x of w.tr.slice(0, 3).flat())
    if (!x.hit) {
      lo = Math.min(lo, x.n);
      hi = Math.max(hi, x.n);
    }
  const more = Math.max(0, 16 - (hi - lo)) / 2;
  r = [lo - 2 - more, hi + 2 + more];
  memo.set(w, r);
  return r;
}
/** 高さから縦の位置へ */
const yOf = (n: number, lo: number, hi: number, y0: number, y1: number): number =>
  y1 - ((n - lo) / (hi - lo)) * (y1 - y0);
/** 値の表の番号。曲の終わりから戻った後（again）の 1 小節は、終わりの余韻が重なった別の値を読む */
export const cell = (k: Take, j: number, again: boolean): number =>
  again && j >= k.loop && j < k.loop + k.tail ? j - k.loop + k.n : j;
/** 選んだ音を 1 コマずつの高さと音量で描く。from〜to は画面に入る行で、曲の外の行は描かない */
function shape(
  g: G,
  l: Look,
  c: number,
  from: number,
  to: number,
  X: (r: number) => number,
  y0: number,
  y1: number,
  th: number,
  r2: [number, number],
  again: boolean,
): void {
  const { w, take } = l,
    F = w.fpr,
    [lo, hi] = r2,
    pf = (X(1) - X(0)) / F,
    b = Math.min(take.n, Math.ceil(to * F)),
    dim = l.heard[c] ? 1 : 0.25,
    pit = take.pit[c],
    vol = take.vol[c],
    who = take.who[c];
  g.fillStyle = HUE[c];
  /* 音符の長さ */
  g.globalAlpha = 0.16 * dim;
  for (const x of w.tr[c])
    if (!x.hit && x.t + x.d > from && x.t < to)
      g.fillRect(X(x.t), yOf(x.n, lo, hi, y0, y1) - th / 2 - 1, X(x.d) - X(0) - 1, th + 2);
  for (let j = Math.max(0, Math.floor(from * F)); j < b; ) {
    const i = cell(take, j, again),
      v = vol[i];
    if (!v || w.tr[c][who[i] - 1]?.hit) {
      j++;
      continue;
    }
    let e = j + 1;
    for (; e < b; e++) {
      const q = cell(take, e, again);
      if (pit[q] !== pit[i] || vol[q] !== v || who[q] !== who[i]) break;
    }
    const y = Math.min(y1 + th / 2, Math.max(y0 - th / 2, yOf(pit[i], lo, hi, y0, y1)));
    g.globalAlpha = dim * (0.3 + (0.7 * v) / 15);
    g.fillRect(X(j / F), y - th / 2, Math.max(1, (e - j) * pf), th);
    j = e;
  }
  g.globalAlpha = 1;
}
const dot = (g: G, l: Look, c: number, j: number, x: number, y0: number, y1: number, r2: [number, number]): void => {
  const v = l.take.vol[c][j];
  if (!v || !l.heard[c]) return;
  const y = Math.min(y1 + 2, Math.max(y0 - 2, yOf(l.take.pit[c][j], r2[0], r2[1], y0, y1)));
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(x, y, 2.5 + (v / 15) * 2.5, 0, 7);
  g.fill();
};
/** 楽譜に入る行の数。1 行の幅を 11〜13 px にして、狭い画面では見せる小節を減らす */
export const rowsIn = (w: number): number => Math.max(24, Math.min(72, w / 12));
/**
 * 4 つの音を重ねた楽譜。再生位置の線は真ん中に置き、音符を右から左へ流す。
 * 曲の終わりの右には、戻り先からの音符を続けて描く。left は戻り先の左に曲の終わりを描くか（戻った後だけ）
 */
export function roll(cv: HTMLCanvasElement, l: Look, pos: number, left: boolean): void {
  const s = surface(cv);
  if (!s) return;
  const { g, w: W, h } = s,
    { w, take } = l,
    p = pos / w.fpr,
    px = W / rowsIn(W),
    mid = Math.round(W / 2),
    a = p - mid / px,
    b = p + (W - mid) / px,
    r2 = range(w),
    top = 28,
    dr = Math.min(40, h * 0.2),
    y1 = h - dr - 9,
    order = [3, 2, 1, 0].filter((c) => c !== l.sel);
  order.push(l.sel);
  g.fillStyle = BG;
  g.fillRect(0, 0, W, h);
  g.font = `600 11.5px ${FONT}`;
  g.textBaseline = 'middle';
  const span = w.rows - w.loop;
  for (let k = left ? -1 : 0; k * span + w.loop < b || k === 0; k++) {
    /* k 周目。画面に入る行を、曲の中の行で表す */
    const o = k * span,
      again = left || k > 0,
      head = again ? w.loop : 0,
      from = Math.max(head, a - o),
      to = Math.min(w.rows, b - o),
      X = (r: number): number => mid + (r + o - p) * px;
    if (to <= from) continue;
    for (let r = Math.ceil(from / w.beat) * w.beat; r < to; r += w.beat) {
      g.fillStyle = r % w.bar ? '#192126' : '#35424a';
      g.fillRect(Math.round(X(r)), 0, 1, h);
    }
    /* 曲の先頭と、終わりから戻った位置は太い線で区切る */
    if (from === head) {
      g.fillStyle = '#7d8a92';
      g.fillRect(Math.round(X(head)) - 1, 0, 3, h);
    }
    g.fillStyle = INK2;
    for (let r = Math.floor(from / w.bar) * w.bar; r < to; r += w.bar) g.fillText(String(r / w.bar + 1), X(r) + 6, 13);
    for (const c of order) {
      const dim = l.heard[c] ? 1 : 0.2;
      if (c < 3 && c === l.sel) {
        shape(g, l, c, from, to, X, top, y1, 7, r2, again);
        continue;
      }
      g.fillStyle = HUE[c];
      for (const x of w.tr[c]) {
        if (x.hit || x.t + x.d <= from || x.t >= to) continue;
        const now = x.t + o <= p && p < x.t + x.d + o;
        g.globalAlpha = dim * (now || c === l.sel ? 1 : 0.68);
        if (c === 3) g.fillRect(X(x.t), h - dr + ((x.n - 2) / 9) * (dr - 9), px * 0.7, 4);
        else {
          const y = yOf(x.n, r2[0], r2[1], top, y1);
          g.fillRect(X(x.t), y - 2.5, Math.max(1.5, x.d * px - 1.5), 5);
        }
      }
    }
    g.globalAlpha = 1;
  }
  g.fillStyle = '#263036';
  g.fillRect(0, h - dr - 4, W, 1);
  g.fillStyle = '#fff';
  g.fillRect(mid - 1, 0, 2, h);
  const j = cell(take, Math.min(take.n - 1, Math.floor(pos)), left);
  for (let c = 0; c < 3; c++) {
    const i = take.who[c][j];
    if (!i || !w.tr[c][i - 1].hit) dot(g, l, c, j, mid, top, y1, r2);
  }
}
/** 波形。左端を波の立ち上がりにそろえる。横は ms ミリ秒 */
export function scope(
  g: G,
  x0: number,
  W: number,
  h: number,
  c: number,
  a: Float32Array,
  rate: number,
  ms: number,
  dim: boolean,
  top = 0,
): void {
  const n = Math.round((rate * ms) / 1000);
  let from = a.length - n - 2;
  if (c < 3) {
    const stop = Math.max(1, from - Math.round(rate * 0.03));
    let i = from;
    while (i > stop && !(a[i - 1] < 0 && a[i] >= 0)) i--;
    if (i > stop) from = i;
  }
  const full = (c < 2 ? 0.00752 : c === 2 ? 0.00851 : 0.00494) * 15,
    H = h - top,
    mid = top + H * (c < 2 ? 0.7 : 0.5),
    k = (H * (c < 2 ? 0.72 : c === 2 ? 0.84 : 0.74)) / full;
  g.save();
  g.beginPath();
  g.rect(x0, 0, W, h);
  g.clip();
  g.fillStyle = '#222c32';
  g.fillRect(x0, Math.round(mid), W, 1);
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const x = x0 + (i / n) * W,
      y = mid - a[Math.max(0, from + i)] * k;
    if (i) g.lineTo(x, y);
    else g.moveTo(x, y);
  }
  g.strokeStyle = HUE[c];
  g.globalAlpha = dim ? 0.35 : 1;
  g.lineWidth = 2;
  g.lineJoin = 'round';
  g.stroke();
  g.lineTo(x0 + W, mid);
  g.lineTo(x0, mid);
  g.fillStyle = HUE[c];
  g.globalAlpha = dim ? 0.04 : 0.14;
  g.fill();
  g.restore();
}
export function wave(cv: HTMLCanvasElement, c: number, a: Float32Array, rate: number, ms: number, dim: boolean): void {
  const s = surface(cv);
  if (!s) return;
  s.g.fillStyle = BG;
  s.g.fillRect(0, 0, s.w, s.h);
  scope(s.g, 0, s.w, s.h, c, a, rate, ms, dim, 22);
}
/** 1 つの音の高さと音量の変化。at は鳴らし始めからのコマ数 */
export function curve(
  cv: HTMLCanvasElement,
  c: number,
  p: Patch,
  chd: readonly number[] | null,
  n: number,
  at: number,
): void {
  const s = surface(cv);
  if (!s) return;
  const { g, w: W, h } = s,
    kind = KIND[c],
    L = 40,
    N = 48,
    X = (k: number): number => L + (k / N) * (W - L - 6),
    col = HUE[c];
  g.fillStyle = BG;
  g.fillRect(0, 0, W, h);
  g.font = `600 11.5px ${FONT}`;
  g.textBaseline = 'middle';
  const axis = h - 17,
    split = kind === 'noise' ? 6 : kind === 'tri' ? axis * 0.68 : axis * 0.5;
  for (let q = 0; q <= 4; q++) {
    g.fillStyle = '#222c32';
    g.fillRect(Math.round(X(q * 12)), 6, 1, axis - 6);
    g.fillStyle = INK2;
    g.textAlign = q === 4 ? 'right' : 'center';
    g.fillText(q === 4 ? `${(0.2 * q).toFixed(1)} s` : (0.2 * q).toFixed(1), Math.min(W - 4, X(q * 12)), h - 7);
  }
  g.textAlign = 'left';
  if (kind !== 'noise') {
    const st = stepsOf(p, chd, n),
      v = Array.from({ length: N }, (_, k) => bend(p, k, st, -5)),
      hi = Math.max(1, ...v) * 1.1,
      lo = Math.min(-1, ...v) * 1.1,
      Y = (x: number): number => split - 8 - ((x - lo) / (hi - lo)) * (split - 18);
    g.fillStyle = INK2;
    g.fillText('高さ', 6, split / 2);
    g.fillStyle = '#2b363d';
    g.fillRect(L, Math.round(Y(0)), W - L - 6, 1);
    g.fillStyle = col;
    for (let k = 0; k < N; k++) g.fillRect(X(k), Y(v[k]) - 1.75, X(1) - X(0) + 0.4, 3.5);
    g.fillStyle = '#263036';
    g.fillRect(0, Math.round(split), W, 1);
  }
  g.fillStyle = INK2;
  g.fillText('音量', 6, (split + axis) / 2);
  const Hh = axis - split - 8;
  for (let k = 0; k < N; k++) {
    const v =
        kind === 'tri'
          ? k < (N * p.len) / 100
            ? 15
            : 0
          : kind === 'noise'
            ? Math.round(p.vol * Math.exp(-k / Math.max(1, (4.5 * p.len) / 100)))
            : env(p, k),
      y = (v / 15) * Hh;
    g.fillStyle = col;
    g.globalAlpha = 0.3;
    g.fillRect(X(k) + 0.5, axis - y, X(1) - X(0) - 1, y);
    g.globalAlpha = 1;
    if (v) g.fillRect(X(k) + 0.5, axis - y, X(1) - X(0) - 1, 2);
  }
  if (at >= 0 && at < N) {
    g.fillStyle = '#ffffffc0';
    g.fillRect(X(at) - 0.75, 4, 1.5, axis - 4);
  }
}
/** いまの音名。j は値の表の番号 */
export const tag = (l: Look, c: number, j: number): string => {
  const i = l.take.who[c][j];
  if (!i || c === 3) return '';
  const x = l.w.tr[c][i - 1];
  return x.hit ? '' : noteName(x.n);
};
