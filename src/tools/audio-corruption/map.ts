/** ファイルのバイトを、1 行に区切り 1 つずつ並べた図と、その下に並べる 3 形式の波形 */
import type { Hurt, Result } from './hurt';
import { PER_BLOCK } from './ima';
import type { Src } from './model';
import { alpha, type Ink, open, SANS, spans, type View, xOf } from './paint';

/** 図に表示する範囲 [サンプル] と行の数。1 行は ADPCM の 1 ブロック分 */
export const ROWS = 40;
export const T0 = 12 * PER_BLOCK,
  T1 = T0 + ROWS * PER_BLOCK;

/** 1 行: バイトの範囲と音の範囲 */
export interface Row {
  b0: number;
  b1: number;
  t0: number;
  t1: number;
}
export function rowsOf(s: Src): Row[] {
  /* MP3 のフレームは範囲の端をまたぐので、少しでも重なるものを出す */
  if (s.fmt !== 'pcm') return s.units.filter((u) => u.t1 > T0 && u.t0 < T1);
  return Array.from({ length: ROWS }, (_, i) => {
    const t0 = T0 + i * PER_BLOCK,
      t1 = t0 + PER_BLOCK;
    return { b0: s.at + t0 * 2, b1: s.at + t1 * 2, t0, t1 };
  });
}
/** 行の左のマークの幅、ヘッダのマスのある上の段の高さ、ヘッダのマスの大きさ */
const GUT = 4,
  TOP = 18,
  HEAD_W = 60,
  HEAD_H = 12;

/** 図の上の位置 (x, y) に当たる所。ヘッダのマスなら head */
export type Spot = 'head' | { t: number; cell: number } | null;
export function spotAt(s: Src, w: number, h: number, x: number, y: number): Spot {
  if (y < TOP) return s.fmt !== 'mp3' && x < HEAD_W + 10 ? 'head' : null;
  const rows = rowsOf(s),
    i = Math.max(0, Math.min(rows.length - 1, Math.floor(((y - TOP) / (h - TOP)) * rows.length))),
    f = Math.max(0, Math.min(0.999, (x - GUT) / (w - GUT))),
    { t0, t1 } = rows[i];
  return { t: Math.round(t0 + f * (t1 - t0)), cell: i * 40 + Math.floor(f * 40) };
}

/** 時刻 [サンプル] を渡すと崩れ方を返す関数を作る。音がない所は崩れたとみなす */
export type StateAt = (t: number) => 0 | 1 | 2;
export function stateAt(r: Result): StateAt {
  const a = new Uint8Array(T1 + 4000);
  for (const p of r.spans) if (p.st && p.t0 < a.length) a.fill(p.st === 3 ? 2 : p.st, p.t0, p.t1);
  return (t) => (a[Math.floor(t)] ?? 0) as 0 | 1 | 2;
}
/** now は鳴っている位置 [サンプル]。止まっていれば null */
export function drawMap(
  cv: HTMLCanvasElement,
  ink: Ink,
  s: Src,
  r: Result,
  at: StateAt,
  list: readonly Hurt[],
  now: number | null,
): void {
  const o = open(cv);
  if (!o) return;
  const { g, w, h } = o,
    rows = rowsOf(s),
    rh = (h - TOP) / rows.length,
    n = w > 700 ? 128 : 56,
    cw = (w - GUT) / n,
    gap = rh > 7 ? 1.4 : 0.8,
    x = (q: Row, b: number): number => GUT + ((b - q.b0) / (q.b1 - q.b0)) * (w - GUT);
  if (s.fmt !== 'mp3') {
    g.fillStyle = list.some((q) => q.k === 'head') ? ink.hit : ink.ink2;
    g.fillRect(0, 0, HEAD_W, HEAD_H);
    g.fillStyle = ink.surface;
    g.font = `600 9.5px ${SANS}`;
    g.textAlign = 'center';
    g.fillText('ヘッダ', HEAD_W / 2, 9.5);
  }
  const lost = list.some((q) => q.k === 'del' || q.k === 'gap');
  rows.forEach((q, i) => {
    const y = TOP + i * rh;
    for (let c = 0; c < n; c++) {
      const v = s.bytes[q.b0 + Math.floor((c / n) * (q.b1 - q.b0))] ?? 0,
        /* 前の行の崩れが行の先頭のマスに入らないよう、マスの中央の時刻で見る */
        st = at(q.t0 + ((c + 0.5) / n) * (q.t1 - q.t0));
      g.fillStyle = alpha([ink.ok, ink.shift, ink.bad][st], 0.16 + (v / 255) * (st === 2 ? 0.8 : 0.42));
      g.fillRect(GUT + c * cw, y, cw - (cw > 5 ? 0.8 : 0), rh - gap);
    }
    /* 区切りの始まりのマーク。欠落で始まりを取り違えた行は崩れた色にする */
    if (s.fmt !== 'pcm') {
      g.fillStyle = lost && at(q.t0 + 40) === 2 ? ink.bad : ink.ink2;
      g.fillRect(0, y, 5, rh - gap);
    }
  });
  for (const [a, b] of r.hits)
    for (let i = 0; i < rows.length; i++) {
      const q = rows[i],
        p = Math.max(a, q.b0),
        e = Math.min(b, q.b1);
      if (p >= e) continue;
      const wide = Math.max(5, x(q, e) - x(q, p)),
        x0 = (x(q, p) + x(q, e) - wide) / 2,
        y = TOP + i * rh;
      g.fillStyle = ink.surface;
      g.fillRect(x0 - 1.2, y - 1.7, wide + 2.4, rh - gap + 3.4);
      g.fillStyle = ink.hit;
      g.fillRect(x0, y - 0.5, wide, rh - gap + 1);
    }
  if (now === null) return;
  const i = rows.findIndex((q) => now >= q.t0 && now < q.t1);
  if (i < 0) return;
  const q = rows[i],
    y = TOP + i * rh;
  g.strokeStyle = g.fillStyle = ink.ink;
  g.lineWidth = 1.5;
  g.strokeRect(0.75, y - 1, w - 1.5, rh + 0.6);
  g.fillRect(GUT + ((now - q.t0) / (q.t1 - q.t0)) * (w - GUT) - 1.5, y - 3, 3, rh + 4);
}

/** 形式ごとの波形。どの形式も同じ時間の軸と縦の倍率で描き、壊した時刻に線を引く。clean は倍率を決める元の音 */
export function drawStrip(
  cv: HTMLCanvasElement,
  ink: Ink,
  r: Result,
  clean: Float32Array,
  list: readonly Hurt[],
  now: number | null,
): void {
  const o = open(cv);
  if (!o) return;
  const { g, w, h } = o,
    v: View = { t0: T0, t1: T1, x: 0, w };
  let m = 0.1;
  for (let i = T0; i < T1; i += 5) m = Math.max(m, Math.abs(clean[i] ?? 0));
  const amp = h / 2 / (m * 1.2);
  /* 崩れが短くても見えるよう、波の後ろを塗る */
  g.fillStyle = alpha(ink.bad, 0.2);
  for (const p of r.spans)
    if (p.st > 1 && p.t1 > T0 && p.t0 < T1) {
      const x = Math.max(0, xOf(v, p.t0));
      g.fillRect(x, 0, Math.max(2, Math.min(w, xOf(v, p.t1)) - x), h);
    }
  spans(g, ink, r.y, r.spans, v, h / 2, amp, (h / 2 - 1) / amp);
  g.fillStyle = ink.hit;
  for (const q of list) if (q.k !== 'head') g.fillRect(xOf(v, q.t) - 0.75, 0, 1.5, h);
  if (now === null) return;
  g.fillStyle = ink.ink;
  g.fillRect(xOf(v, now) - 0.75, 0, 1.5, h);
}
