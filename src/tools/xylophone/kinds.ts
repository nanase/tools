/** 4 つの楽器の音域と板の寸法。寸法の出典は SOURCES.md */
import { isBlack, noteHz } from '@lib/music/note';
import { carve, MATS, type Material, type MatId, type Mode, modesOf, type Profile } from './bar';
import { TUNED } from './tuned';

export type KindId = 'xylo' | 'marimba' | 'glock' | 'vibes';
/** 音の番号と寸法 [m] の並び。間は音の番号に比例させる */
type Sizes = readonly (readonly [note: number, size: number])[];
export interface Kind {
  id: KindId;
  name: string;
  mat: MatId;
  /** 音域（MIDI の番号。実際に鳴る高さ） */
  lo: number;
  hi: number;
  /** 板の長さ・幅・厚さ */
  len: Sizes;
  wid: Sizes;
  thick: Sizes;
  /** 2 つ目・3 つ目の振動を、1 つ目の何倍に合わせるか。0 なら裏を削らない */
  r2: number;
  r3: number;
  /** 共鳴管があるか */
  tube: boolean;
  /** 曲の演奏に使うばちの数 */
  hands: 2 | 4;
}
const inch = (v: readonly (readonly [number, number])[]): Sizes => v.map(([n, s]) => [n, s * 0.0254]);
export const KINDS: Record<KindId, Kind> = {
  xylo: {
    id: 'xylo',
    name: 'シロフォン',
    mat: 'wood',
    lo: 60,
    hi: 108,
    len: [
      ...inch([
        [60, 14.3125],
        [64, 13.25],
        [68, 12.1875],
        [72, 11.0625],
        [76, 10.125],
        [80, 9.125],
        [84, 8.1875],
        [88, 7.5],
        [92, 6.6875],
        [96, 6.0625],
      ]),
      [108, 0.12],
    ],
    wid: [
      [60, 0.048],
      [108, 0.04],
    ],
    thick: inch([
      [60, 0.98],
      [96, 0.96],
    ]),
    r2: 3,
    r3: 7,
    tube: true,
    hands: 2,
  },
  marimba: {
    id: 'marimba',
    name: 'マリンバ',
    mat: 'wood',
    lo: 36,
    hi: 96,
    len: inch([
      [36, 21.75],
      [40, 20.6875],
      [44, 19.125],
      [48, 18.1875],
      [52, 17.25],
      [56, 15.9375],
      [60, 15],
      [64, 14.25],
      [68, 13],
      [72, 12.25],
      [76, 11.4375],
      [80, 10.375],
      [84, 9.625],
      [88, 8.9375],
      [92, 7.875],
      [96, 7.1875],
    ]),
    wid: inch([
      [36, 2.8125],
      [40, 2.625],
      [48, 2.4375],
      [52, 2.4375],
      [60, 2.125],
      [64, 2],
      [72, 1.875],
      [76, 1.875],
      [84, 1.75],
      [88, 1.75],
      [96, 1.625],
    ]),
    thick: inch([
      [36, 1],
      [40, 0.99],
      [48, 0.94],
      [52, 0.93],
      [60, 0.92],
      [64, 0.94],
      [72, 0.93],
      [76, 0.93],
      [84, 0.87],
      [96, 0.87],
    ]),
    r2: 4,
    r3: 10,
    tube: true,
    hands: 4,
  },
  glock: {
    id: 'glock',
    name: 'グロッケン',
    mat: 'steel',
    lo: 79,
    hi: 108,
    len: [
      [79, 0.2456],
      [108, 0.106],
    ],
    wid: [[79, 0.0325]],
    thick: [[79, 0.009]],
    r2: 0,
    r3: 0,
    tube: false,
    hands: 2,
  },
  vibes: {
    id: 'vibes',
    name: 'ビブラフォン',
    mat: 'alu',
    lo: 48,
    hi: 96,
    len: [
      [48, 0.414],
      [96, 0.145],
    ],
    wid: [
      [48, 0.057],
      [96, 0.038],
    ],
    thick: [[48, 0.0127]],
    r2: 4,
    r3: 10,
    tube: true,
    hands: 4,
  },
};
export const KIND_IDS = ['xylo', 'marimba', 'glock', 'vibes'] as const satisfies readonly KindId[];

export interface Bar {
  n: number;
  /** 音の名前が示す高さ [Hz]。板を作り替えても変わらない */
  f0: number;
  L: number;
  b: number;
  h0: number;
  h: Profile;
  mat: Material;
  modes: Mode[];
}
/** 並びの間を補って読む。端の外は端の値 */
export function read(t: Sizes, n: number): number {
  for (let i = 0; i + 1 < t.length; i++) {
    const [a, p] = t[i],
      [b, q] = t[i + 1];
    if (n <= b) return p + ((q - p) * Math.max(0, n - a)) / (b - a);
  }
  return t[t.length - 1][1];
}
/** 板の寸法と材料の変更。省いた項目は、もとの板のまま */
export interface Edit {
  mat?: MatId;
  /** 長さと中央の厚さ [m] */
  L?: number;
  h1?: number;
}
/** 計算で決めた削り方（tuned.ts）から、音 n の板を組み立てる */
export function makeBar(k: Kind, n: number, e: Edit = {}): Bar {
  const [L0, h10, c, q] = TUNED[k.id][n - k.lo],
    L = e.L ?? L0,
    b = read(k.wid, n),
    h0 = read(k.thick, n),
    h = carve(h0, Math.min(h0, e.h1 ?? h10), c, q),
    mat = MATS[e.mat ?? k.mat];
  return { n, f0: noteHz(n), L, b, h0, h, mat, modes: modesOf(mat, L, b, h, 5) };
}
const cache = new Map<string, Bar>();
export function barOf(k: Kind, n: number): Bar {
  const key = `${k.id}${n}`,
    bar = cache.get(key) ?? makeBar(k, n);
  cache.set(key, bar);
  return bar;
}
/** 板の質量 [kg] */
export function massOf({ mat, L, b, h }: Pick<Bar, 'mat' | 'L' | 'b' | 'h'>): number {
  let s = 0;
  for (let i = 0; i + 1 < h.length; i++) s += (h[i] + h[i + 1]) / 2 / (h.length - 1);
  return mat.rho * L * b * s;
}
const KANA = ['ド', 'ド♯', 'レ', 'レ♯', 'ミ', 'ファ', 'ファ♯', 'ソ', 'ソ♯', 'ラ', 'ラ♯', 'シ'];
export const kana = (n: number): string => KANA[n % 12];
/** 楽器の音域にある白鍵の番号 */
export const whites = (k: Kind): number[] =>
  Array.from({ length: k.hi - k.lo + 1 }, (_, i) => k.lo + i).filter((n) => !isBlack(n));
