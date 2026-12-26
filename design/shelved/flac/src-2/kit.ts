/** 図の共通の部品: 文字・ビットの札・ライス符号の表・ビットの列 */
import { COL } from '@lib/gfx/wave-canvas';
import { unfold } from './codec';
import { alphaOf } from './ink';
import { type Item, sgn } from './small';

export type G = CanvasRenderingContext2D;
export const clamp = (v: number, a = 0, b = 1): number => Math.max(a, Math.min(b, v));
export const ease = (v: number): number => {
  const c = clamp(v);
  return c * c * (3 - 2 * c);
};
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const mono = (px: number, w = 600): string => `${w} ${px}px ${COL.mono}`;
export const sans = (px: number, w = 400): string => `${w} ${px}px ${COL.sans}`;
export function text(g: G, s: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = 'left'): number {
  g.font = font;
  g.fillStyle = color;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillText(s, x, y);
  return g.measureText(s).width;
}
/** 地の色で縁取った文字。線の上に置く */
export function halo(g: G, s: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = 'left'): void {
  g.font = font;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.strokeStyle = COL.screen;
  g.lineWidth = 5;
  g.strokeText(s, x, y);
  g.fillStyle = color;
  g.fillText(s, x, y);
}
export function box(g: G, x: number, y: number, w: number, h: number, r: number, fill?: string, line?: string, lw = 1): void {
  g.beginPath();
  g.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (line) {
    g.strokeStyle = line;
    g.lineWidth = lw;
    g.stroke();
  }
}
export function line(g: G, pts: readonly (readonly [number, number])[], color: string, w = 1.5, dash: number[] = []): void {
  g.strokeStyle = color;
  g.lineWidth = w;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.setLineDash(dash);
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
  g.setLineDash([]);
  g.lineCap = 'butt';
}
export function arrow(g: G, x0: number, y0: number, x1: number, y1: number, color: string, w = 2, s = 6): void {
  const a = Math.atan2(y1 - y0, x1 - x0),
    d = Math.hypot(x1 - x0, y1 - y0),
    h = Math.min(s, d);
  if (d < 0.5) return;
  line(g, [[x0, y0], [x1 - Math.cos(a) * h * 0.8, y1 - Math.sin(a) * h * 0.8]], color, w);
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(x1, y1);
  for (const t of [2.6, -2.6]) g.lineTo(x1 + Math.cos(a + t) * h * 1.25, y1 + Math.sin(a + t) * h * 1.25);
  g.fill();
}
export function dot(g: G, x: number, y: number, r: number, fill: string, ring?: string, lw = 2): void {
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fillStyle = fill;
  g.fill();
  if (ring) {
    g.strokeStyle = ring;
    g.lineWidth = lw;
    g.stroke();
  }
}
/** 角を丸めた折れ線 */
export function wire(g: G, p: readonly (readonly [number, number])[], color: string, w = 2, r = 8): void {
  g.strokeStyle = color;
  g.lineWidth = w;
  g.beginPath();
  g.moveTo(p[0][0], p[0][1]);
  for (let i = 1; i < p.length - 1; i++) g.arcTo(p[i][0], p[i][1], p[i + 1][0], p[i + 1][1], r);
  const e = p[p.length - 1];
  g.lineTo(e[0], e[1]);
  g.stroke();
}

/** ビットの札。z: 0 の数、one: 区切りの 1、low: 組の中の番号、raw: そのまま書いた桁、same: 前の値と同じ桁 */
export type Kind = 'z' | 'one' | 'low' | 'raw' | 'same';
export function tile(g: G, k: Kind, c: string, x: number, y: number, w: number, h: number, a = 1): void {
  const m = w > 9 ? 0.75 : 0.4,
    old = g.globalAlpha;
  g.globalAlpha = old * a;
  const fill = k === 'one' ? COL.ink : k === 'low' ? COL.ch1 : k === 'z' ? alphaOf(COL.ch1, 0.24) : k === 'raw' ? alphaOf(COL.ch2, 0.3) : alphaOf(COL.ink3, 0.16);
  box(g, x + m, y, w - 2 * m, h, Math.min(3, w / 5), fill);
  if (w > 8.5) text(g, c, x + w / 2, y + h / 2 + 0.5, mono(Math.min(14, w * 0.78, h * 0.86), 600), k === 'one' || k === 'low' ? COL.screen : k === 'same' ? COL.ink3 : COL.ink, 'center');
  g.globalAlpha = old;
}
export interface Bit {
  k: Kind;
  c: string;
  /** 値の番号 */
  i: number;
}
export const codeBits = (t: Item, i: number): Bit[] =>
  t.r === null
    ? [...t.raw].map((c) => ({ k: 'raw' as const, c, i }))
    : [...Array.from({ length: Math.min(400, t.q) }, () => ({ k: 'z' as const, c: '0', i })), { k: 'one' as const, c: '1', i }, ...[...t.low].map((c) => ({ k: 'low' as const, c, i }))];
export const rawBits = (t: Item, i: number): Bit[] => [...t.raw].map((c, j) => ({ k: j < t.same ? ('same' as const) : ('raw' as const), c, i }));

export interface Flow {
  /** 札 1 枚の幅と高さ、1 行の枚数、行の間隔 */
  w: number;
  h: number;
  per: number;
  gap: number;
  /** 値の途中で折り返さない */
  pack?: boolean;
}
/** 札ごとの列と行 */
export function cells(bits: readonly Bit[], f: Flow): [number, number][] {
  const o: [number, number][] = [];
  let c = 0,
    r = 0;
  for (let s = 0; s < bits.length; ) {
    let e = s;
    while (e < bits.length && bits[e].i === bits[s].i) e++;
    if (f.pack && c && c + e - s > f.per && e - s <= f.per) {
      c = 0;
      r++;
    }
    for (; s < e; s++) {
      if (c >= f.per) {
        c = 0;
        r++;
      }
      o.push([c++, r]);
    }
  }
  return o;
}
/** ビットの列を折り返して並べる。値ごとの下線と名前を付ける。返す値は、値 i の最初の札の真ん中 */
export function flow(g: G, bits: readonly Bit[], x: number, y: number, f: Flow, o: { sel?: number; name?: (i: number) => string; under?: boolean; seen?: number }): Map<number, [number, number]> {
  const at = new Map<number, [number, number]>(),
    seen = o.seen ?? bits.length,
    pos = cells(bits, f);
  let s = 0;
  while (s < bits.length) {
    let e = s;
    while (e < bits.length && bits[e].i === bits[s].i) e++;
    const i = bits[s].i,
      on = o.sel === undefined || o.sel === i,
      lit = on || o.sel === -1;
    for (let j = s; j < e; ) {
      const row = pos[j][1];
      let z = j;
      while (z < e && pos[z][1] === row) z++;
      const x0 = x + pos[j][0] * f.w,
        x1 = x0 + (z - j) * f.w,
        yy = y + row * (f.h + f.gap);
      if (!at.has(i)) at.set(i, [x0 + Math.min(z - j, 3) * f.w * 0.5, yy]);
      for (let n = j; n < z && n < seen; n++) tile(g, bits[n].k, bits[n].c, x + pos[n][0] * f.w, yy, f.w, f.h, lit ? 1 : 0.5);
      if (o.under && j < seen) {
        const c = on && o.sel !== undefined ? COL.accent : COL.ink3;
        line(g, [[x0 + 2, yy + f.h + 3.5], [x1 - 2, yy + f.h + 3.5]], c, on ? 2.5 : 1);
        if (o.name && j === s) text(g, o.name(i), Math.max(x0 + 2, (x0 + x1) / 2), yy + f.h + 13, mono(12, on ? 700 : 500), on ? COL.ink : COL.ink2, 'center');
      }
      j = z;
    }
    s = e;
  }
  return at;
}
export const rowsOf = (bits: readonly Bit[], f: Flow): number => (cells(bits, f).at(-1)?.[1] ?? 0) + 1;

/** ライス符号の表。残差を 0・−1・+1・−2… の順に並べ、2 の k 乗個ずつの組に分ける */
export interface Table {
  x: number;
  y: number;
  w: number;
  /** 行の高さと行数 */
  rh: number;
  rows: number;
  k: number;
  /** 光らせる残差 */
  sel: number | null;
  /** 光らせ方の強さ */
  lit?: number;
  title?: string;
  sub?: string;
  /** 光らせた行の札を何枚まで読んだか（読む側） */
  read?: number;
}
export interface TableAt {
  /** 光らせた行の左端・札の右端・真ん中の高さ */
  l: number;
  r: number;
  y: number;
  /** 札の左端と幅 */
  tx: number;
  tw: number;
  bottom: number;
}
export function table(g: G, t: Table): TableAt | null {
  const { x, w, rh, k } = t,
    big = k > 2,
    size = 2 ** k,
    u = t.sel === null ? -1 : t.sel >= 0 ? 2 * t.sel : -2 * t.sel - 1,
    at = u < 0 ? -1 : big ? u >> k : u,
    head = 26,
    y0 = t.y + head;
  /* 選んだ行が下にはみ出すときは、2 行目から先を送る */
  const off = at >= t.rows ? at - t.rows + 1 : 0;
  const hw = text(g, t.title ?? 'ライス符号の表', x, t.y + 9, sans(13, 700), COL.ink);
  if (t.sub) text(g, t.sub, x + hw + 10, t.y + 9, sans(12), COL.ink2);
  const late: (() => void)[] = [];
  const nx = x + (big ? 104 : 58),
    tx = nx + (big ? 14 : 34),
    zs = big ? t.rows + off : Math.ceil((t.rows + off) / size),
    /* 組ごとに 0 が 1 つ増える */
    tw = Math.min(20, (x + w - tx - 4) / Math.min(zs + 1 + k, 16)),
    th = Math.min(rh - 5, 19);
  let out: TableAt | null = null;
  for (let n = 0; n < t.rows; n++) {
    const m = n === 0 || !off ? n : n + off,
      y = y0 + n * rh,
      cy = y + rh / 2,
      on = m === at,
      q = big ? m : m >> k,
      j = big ? 0 : m & (size - 1);
    if (off && n === 1) {
      text(g, '⋮', nx - 16, cy, sans(14, 700), COL.ink3, 'center');
      continue;
    }
    if (on) box(g, x - 4, y + 0.5, w + 4, rh - 1, 6, alphaOf(COL.accent, 0.16 * (t.lit ?? 1)), alphaOf(COL.accent, t.lit ?? 1), 2);
    else if (!big && q % 2 === 0) box(g, x - 4, y, w + 4, rh, 0, alphaOf(COL.ink3, 0.07));
    const c = on ? COL.ink : COL.ink2;
    if (big) {
      const lo = (q * size) / 2,
        hi = lo + size / 2 - 1;
      text(g, (t.sel ?? 0) >= 0 ? `${lo ? '+' : ''}${lo}〜+${hi}` : `−${lo + 1}〜−${hi + 1}`, nx, cy, mono(12.5, on ? 700 : 500), c, 'right');
    }
    else text(g, sgn(unfold(m)), x + 34, cy, mono(14, on ? 700 : 500), on ? COL.ch1 : c, 'right');
    if (!big && size > 1 && j === 0) {
      const h = Math.min(size, t.rows - n) * rh;
      line(g, [[nx - 12, y + 5], [nx - 8, y + 5], [nx - 8, y + h - 5], [nx - 12, y + h - 5]], COL.ink3, 1);
      const hit = u >= 0 && u >> k === q;
      late.push(() => void text(g, `組 ${q}`, nx - 3, hit ? cy + (u - m) * rh : y + h / 2, sans(12, hit ? 700 : 400), hit ? COL.ink : COL.ink2));
    }
    const bits: Bit[] = [
      ...Array.from({ length: q }, () => ({ k: 'z' as const, c: '0', i: 0 })),
      { k: 'one', c: '1', i: 0 },
      ...Array.from({ length: k }, (_, b) => ({ k: 'low' as const, c: big ? (on ? (((u & (size - 1)) >> (k - 1 - b)) & 1).toString() : '·') : ((j >> (k - 1 - b)) & 1).toString(), i: 0 })),
    ];
    const cap = Math.floor((x + w - tx) / tw);
    bits.slice(0, cap).forEach((b, i) => {
      const hid = on && t.read !== undefined && i >= t.read;
      if (big && q + 1 + k > cap && i === 2 && q > 3) return text(g, '…', tx + i * tw + tw / 2, cy, mono(12), COL.ink3, 'center');
      return tile(g, b.k, b.c, tx + i * tw, cy - th / 2, tw, th, hid ? 0.25 : on || t.sel === null ? 1 : 0.62);
    });
    if (on) out = { l: x - 4, r: tx + Math.min(cap, bits.length) * tw, y: cy, tx, tw, bottom: y0 + t.rows * rh };
  }
  for (const f of late) f();
  return out;
}
/** 予測の作図: 直前の 2 つの差をもう 1 回足す。u は伸び具合（0〜1） */
export function extend(g: G, X: (i: number) => number, Y: (v: number) => number, v: readonly number[], i: number, order: number, p: number, u: number, o: { steps?: boolean; label?: string } = {}): void {
  const c = COL.ink;
  if (order === 0) {
    dot(g, X(i), Y(0), 6, COL.screen, c);
    return;
  }
  if (order === 1) {
    line(g, [[X(i - 1), Y(v[i - 1])], [mix(X(i - 1), X(i), ease(u)), Y(v[i - 1])]], c, 2, [2, 5]);
  } else if (order === 2) {
    const [a, b] = [v[i - 2], v[i - 1]],
      x0 = X(i - 2),
      x1 = X(i - 1),
      x2 = X(i),
      e = ease(clamp(u * 1.3));
    line(g, [[x0, Y(a)], [x1, Y(b)]], c, 2);
    line(g, [[x1, Y(b)], [mix(x1, x2, e), mix(Y(b), Y(p), e)]], c, 2, [2, 5]);
    if (o.steps && Math.abs(Y(a) - Y(b)) > 7) {
      const d = sgn(b - a),
        up = b > a;
      for (const [xa, ya, yb, on] of [[x1, Y(a), Y(b), true], [x2, Y(b), Y(p), e > 0.95]] as const) {
        if (!on) continue;
        const xs = xa === x1 ? x0 : x1;
        line(g, [[xs, ya], [xa, ya]], alphaOf(COL.ink3, 0.9), 1, [3, 3]);
        arrow(g, xa, ya, xa, yb + (up ? 7 : -7), COL.ink2, 1.6, 5);
        halo(g, d, xa - 5, ya + (up ? 12 : -12), mono(13, 700), COL.ink2, 'right');
      }
    }
  } else {
    /* 3 個・4 個を通る曲線 */
    const s = i - order,
      f = (t: number) => {
        let q = 0;
        for (let a = 0; a < order; a++) {
          let l = 1;
          for (let b = 0; b < order; b++) if (b !== a) l *= (t - b) / (a - b);
          q += l * v[s + a];
        }
        return q;
      },
      pts = Array.from({ length: 41 }, (_, j) => (j / 40) * order).filter((t) => t <= order - 1 + ease(u));
    line(g, pts.filter((t) => t <= order - 1).map((t) => [X(s + t), Y(f(t))]), c, 2);
    line(g, pts.filter((t) => t >= order - 1).map((t) => [X(s + t), Y(f(t))]), c, 2, [2, 5]);
  }
  if (u > 0.75) dot(g, X(i), Y(p), 6.5, COL.screen, c, 2);
}
