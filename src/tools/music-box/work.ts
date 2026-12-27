/** 円筒 1 本分の曲（歯の音・ピン・拍の線）と、その編集。DOM に触れない */
import { SONGS, type Song } from './songs';

/** 歯の数 */
export const COUNT = 23;
/**
 * 同じ歯のピンに要る間隔 [周]。これより近いと、前のピンを離した歯が下りきる前に次のピンが来て鳴らない
 */
export const NEED = 0.42 / 24;
/** 歯に選べる音の範囲（MIDI の番号）。23 本の歯の機械で使える 220〜2793 Hz（SOURCES.md） */
export const LOW = 57,
  HIGH = 101;
/** 曲の終わりから先頭までに空ける割合 */
export const GAP = 0.045;
/** 1 周の時間の範囲 [秒] */
export const REV_MIN = 12,
  REV_MAX = 60;

export interface Pin {
  /** 歯の番号（0 が最も低い） */
  k: number;
  /** 音の出る位置 [周]（0〜1） */
  u: number;
}
/** 拍の線。bar は小節の先頭の番号（先頭でなければ 0） */
export interface Line {
  u: number;
  bar: number;
}
export interface Work {
  /** 歯の音（MIDI の番号）。低い順 */
  teeth: number[];
  pins: Pin[];
  grid: Line[];
  /** 1 周の時間 [秒] */
  rev: number;
  /** 編集で 1 拍を分ける数の初めの値 */
  div: number;
}
export const copy = (w: Work): Work => ({ ...w, teeth: [...w.teeth], pins: w.pins.map((p) => ({ ...p })) });

/* ---------- 内蔵の曲 ---------- */
/** 曲の時刻 t を、円筒の位置 [周] に移す */
const place = (t: number, len: number): number => GAP / 2 + ((1 - GAP) * t) / len;
function lines(len: number, beat: number, bar: number, lead: number): Line[] {
  const out: Line[] = [];
  for (let t = lead % beat; t <= len; t += beat) {
    const n = (t - lead) / bar;
    out.push({ u: place(t, len), bar: Number.isInteger(n) && n >= 0 ? n + 1 : 0 });
  }
  return out;
}
/** 曲の音を歯に割り付ける。間の短い音は、同じ高さの歯を増やして打ち分ける */
function drum(s: Song): Pick<Work, 'teeth' | 'pins'> {
  const by = new Map<number, number[]>();
  for (const { t, n } of s.notes) by.set(n, [...(by.get(n) ?? []), place(t, s.len)]);
  const have = new Map([...by.keys()].map((n) => [n, 1]));
  /** 高さ n の音を今の本数の歯で打ち分けたときの、同じ歯に続くピンの最も短い間隔 */
  const tightest = (n: number): number => {
    const us = by.get(n) ?? [],
      c = have.get(n) ?? 1;
    let m = 1;
    for (let i = 0; i + c < us.length; i++) m = Math.min(m, us[i + c] - us[i]);
    return m;
  };
  for (let left = COUNT - by.size; left > 0; left--) {
    const n = [...by.keys()].reduce((a, b) => (tightest(b) < tightest(a) ? b : a));
    have.set(n, (have.get(n) ?? 1) + 1);
  }
  const teeth: number[] = [],
    pins: Pin[] = [];
  for (const n of [...by.keys()].sort((a, b) => a - b)) {
    const k0 = teeth.length,
      c = have.get(n) ?? 1;
    for (let i = 0; i < c; i++) teeth.push(n);
    (by.get(n) ?? []).forEach((u, i) => {
      pins.push({ k: k0 + (i % c), u });
    });
  }
  return { teeth, pins: pins.sort((a, b) => a.u - b.u) };
}
/** 何も打っていない円筒の歯。ソからドまでの幹音と、よく使う半音 */
export const PLAIN: readonly number[] = [
  67, 69, 71, 72, 74, 76, 77, 78, 79, 81, 82, 83, 84, 85, 86, 88, 89, 90, 91, 93, 94, 95, 96,
];
/** 内蔵の曲の円筒。知らない id は、何も打っていない円筒にする */
export function preset(id: string): Work {
  const s = SONGS.find((x) => x.id === id);
  if (!s) return { teeth: [...PLAIN], pins: [], grid: lines(24, 1, 4, 0), rev: 24, div: 2 };
  return { ...drum(s), grid: lines(s.len, s.beat, s.bar, s.lead), rev: s.rev, div: s.div };
}

/* ---------- 編集 ---------- */
/** 同じ歯の前のピンに近すぎて鳴らないピン */
export function dead(pins: readonly Pin[]): Set<Pin> {
  const out = new Set<Pin>(),
    by = new Map<number, Pin[]>();
  for (const p of pins) by.set(p.k, [...(by.get(p.k) ?? []), p]);
  for (const ps of by.values()) {
    if (ps.length < 2) continue;
    ps.sort((a, b) => a.u - b.u);
    /* 円筒はつながっているので、前との間が最も広いピンから数える */
    const gap = (i: number): number => ps[i].u - ps[(i + ps.length - 1) % ps.length].u + (i ? 0 : 1);
    let s = 0;
    for (let i = 1; i < ps.length; i++) if (gap(i) > gap(s)) s = i;
    let last = ps[s].u;
    for (let i = 1; i < ps.length; i++) {
      const p = ps[(s + i) % ps.length],
        u = p.u < ps[s].u ? p.u + 1 : p.u;
      if (u - last < NEED - 3e-6) out.add(p);
      else last = u;
    }
  }
  return out;
}
/** ピンを打てる両端。左端の 0 ちょうどに打つと 1 周目の先頭で鳴らず、右端の 1 に打つと次の周の先頭に重なる */
const START = 0.0005,
  END = 1 - START;
/** 寄せないときに、キーボードで 1 拍を分ける数 */
const FREE_DIV = 8;
/** 位置 u を、拍を div 等分した所へ寄せる。div が 0 なら寄せない */
export function snap(grid: readonly Line[], u: number, div: number): number {
  const v = Math.min(END, Math.max(START, u));
  if (!div || grid.length < 2) return v;
  let i = 0;
  while (i < grid.length - 2 && v >= grid[i + 1].u) i++;
  const a = grid[i].u,
    step = (grid[i + 1].u - a) / div;
  return Math.min(END, Math.max(START, a + Math.round((v - a) / step) * step));
}
/** 位置 u の次（dir が 1）か前（−1）の、ピンを打てる所。拍の長さは曲の途中で変わることがある */
export function beside(grid: readonly Line[], u: number, div: number, dir: 1 | -1): number {
  const n = div || FREE_DIV;
  let best = u;
  for (let i = 0; i < grid.length - 1; i++) {
    const a = grid[i].u,
      b = grid[i + 1].u;
    for (let j = 0; j <= n; j++) {
      const v = Math.min(END, Math.max(START, a + ((b - a) * j) / n));
      if ((v - u) * dir > 1e-6 && (best === u || (best - v) * dir > 0)) best = v;
    }
  }
  return best;
}
/** 歯 k の音を by 半音変える。歯は低い順に並ぶので、並べ直してピンも一緒に移す。戻り値は歯の新しい番号 */
export function retune(w: Work, k: number, by: number): number {
  const n = w.teeth[k] + by;
  if (n < LOW || n > HIGH) return k;
  const order = w.teeth.map((t, i) => ({ i, t: i === k ? n : t }));
  order.sort((a, b) => a.t - b.t || (by > 0 ? a.i - b.i : b.i === k ? 1 : a.i === k ? -1 : a.i - b.i));
  w.teeth = order.map((o) => o.t);
  const to = new Map(order.map((o, i) => [o.i, i]));
  for (const p of w.pins) p.k = to.get(p.k) ?? p.k;
  return to.get(k) ?? k;
}

/* ---------- 保存の形 ---------- */
export interface Packed {
  teeth: number[];
  /** [歯, 位置を 100 万分の 1 周で表した整数] */
  pins: [number, number][];
  grid: [number, number][];
  rev: number;
  div: number;
}
const FINE = 1e6,
  MAX_PINS = 3000;
export const pack = (w: Work): Packed => ({
  teeth: [...w.teeth],
  pins: [...w.pins].sort((a, b) => a.u - b.u || a.k - b.k).map((p) => [p.k, Math.round(p.u * FINE)]),
  grid: w.grid.map((l) => [Math.round(l.u * FINE), l.bar]),
  rev: w.rev,
  div: w.div,
});
const isPairs = (v: unknown): v is [number, number][] =>
  Array.isArray(v) && v.every((p) => Array.isArray(p) && p.length === 2 && p.every((x) => Number.isInteger(x)));
/** 保存した形を読む。形が違うものと、範囲を外れた値のあるものは null */
export function unpack(v: unknown): Work | null {
  if (!v || typeof v !== 'object') return null;
  const { teeth, pins, grid, rev, div } = v as Partial<Record<keyof Packed, unknown>>;
  if (!Array.isArray(teeth) || teeth.length !== COUNT) return null;
  if (!teeth.every((n, i) => Number.isInteger(n) && n >= LOW && n <= HIGH && (!i || n >= teeth[i - 1]))) return null;
  if (!isPairs(pins) || pins.length > MAX_PINS || !pins.every(([k, u]) => k >= 0 && k < COUNT && u >= 0 && u < FINE))
    return null;
  if (!isPairs(grid) || grid.length < 2 || !grid.every(([u], i) => u >= 0 && u <= FINE && (!i || u > grid[i - 1][0])))
    return null;
  if (typeof rev !== 'number' || !(rev >= REV_MIN && rev <= REV_MAX)) return null;
  if (typeof div !== 'number' || ![0, 1, 2, 3, 4].includes(div)) return null;
  return {
    teeth: [...teeth],
    pins: pins.map(([k, u]) => ({ k, u: u / FINE })),
    grid: grid.map(([u, bar]) => ({ u: u / FINE, bar })),
    rev,
    div,
  };
}
/** 歯とピンが同じか */
export const samePins = (a: Work, b: Work): boolean => same({ ...a, rev: b.rev }, b);
/** 同じ曲か（歯・ピン・1 周の時間が同じ） */
export function same(a: Work, b: Work): boolean {
  const [x, y] = [pack(a), pack(b)].map(({ teeth, pins, rev }) => JSON.stringify([teeth, pins, rev]));
  return x === y;
}
