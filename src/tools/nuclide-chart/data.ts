/**
 * 核種の表（nuclides.json）の型と、引きやすい形に直した表。
 * nuclides.json は scripts/nuclide-chart.ts が NUBASE2020 から作る（出典は SOURCES.md）。
 * 大きいので、ページは client.ts で import() して読み、読み終えてから Table を作る
 */
import { EL } from './names';

/** 表に書かれた崩壊の型: [型, 記号（= ~ < > は割合つき、=? は観測済みで割合不明、? は未観測）, 割合 %] */
export type RawMode = [string, string, number | null];
/** 核異性体: [m か n, 半減期の種類, 半減期 s, 半減期の表記, 励起エネルギーの表記, スピンとパリティ, 崩壊の型, 同位体比] */
export type RawIso = [string, string, number | null, string, string, string, RawMode[], number | null];
/**
 * nuclides.json の 1 行: [Z, N, 半減期の種類, 半減期 s, 半減期の表記, 崩壊の型, 崩壊の分岐 [型, 割合, 仮定なら 1],
 * 天然の同位体比 %, 質量超過 keV, 質量超過が推定なら 1, スピンとパリティ, 発見された年, 核異性体]
 */
export type Row = [
  number,
  number,
  string,
  number | null,
  string,
  RawMode[],
  [string, number, number][],
  number | null,
  number | null,
  number,
  string,
  number | null,
  RawIso[],
];

/** 崩壊の分岐。p は親から見た割合、g は割合を仮定した分岐 */
export interface Branch {
  m: string;
  p: number;
  g: boolean;
}

/**
 * 核種（基底状態）。k は半減期の種類: S 安定・M 測定・E 推定・L 上限か下限・P 粒子を放出・N 不明。
 * t は計算に使う半減期（安定は Infinity、分からなければ 10⁻²¹ 秒）。g は主な崩壊の組（colors.ts）
 */
export interface Nuclide {
  i: number;
  z: number;
  n: number;
  a: number;
  k: string;
  s: number | null;
  d: string;
  raw: RawMode[];
  br: Branch[];
  ab: number | null;
  me: number | null;
  mx: boolean;
  jp: string;
  y: number | null;
  iso: RawIso[];
  sy: string;
  t: number;
  g: Group;
  /** 核子あたりの結合エネルギー MeV */
  be: number | null;
}

/** 色分けの組: 安定・β⁻・β⁺ と電子捕獲・α・陽子放出・中性子放出・自発核分裂・そのほか */
export type Group = 'S' | 'B-' | 'B+' | 'A' | 'p' | 'n' | 'F' | 'U';

/** 水素原子・中性子の質量超過 keV（AME2020） */
export const ME_P = 7288.971,
  ME_N = 8071.318;

export const MAGIC = [2, 8, 20, 28, 50, 82, 126] as const;

/** 崩壊で Z・N が変わる量。ここにない型（SF・遅発核分裂・クラスター崩壊・割合の不足分 ? など）は行き先を追わない */
export const MODE: Readonly<Record<string, readonly [number, number]>> = {
  'B-': [1, -1],
  'B+': [-1, 1],
  EC: [-1, 1],
  A: [-2, -2],
  p: [-1, 0],
  n: [0, -1],
  '2p': [-2, 0],
  '3p': [-3, 0],
  '2n': [0, -2],
  '3n': [0, -3],
  'B-n': [1, -2],
  'B-2n': [1, -3],
  'B-3n': [1, -4],
  'B-4n': [1, -5],
  'B-p': [0, -1],
  'B-d': [0, -2],
  'B-t': [0, -3],
  'B-A': [-1, -3],
  'B+p': [-2, 1],
  'B+2p': [-3, 1],
  'B+3p': [-4, 1],
  'B+A': [-3, -1],
  'B+pA': [-4, -1],
  '2B-': [2, -2],
  '2B+': [-2, 2],
};

/** 崩壊の型を、色分けの組にまとめる */
export function grp(m: string | undefined): Group {
  if (!m) return 'U';
  if (m === 'A') return 'A';
  if (m === 'SF') return 'F';
  if (/^2?B-/.test(m)) return 'B-';
  if (/^(2?B\+|EC|e\+)/.test(m)) return 'B+';
  if (/p$/.test(m)) return 'p';
  if (/n$/.test(m)) return 'n';
  return 'U';
}

/** 核種の表。at(z, n) で引く */
export class Table {
  readonly list: Nuclide[];
  /** 中性子の数ごとの Z の範囲・陽子の数ごとの N の範囲（魔法数の線の長さ） */
  readonly rangeN: Record<number, [number, number]> = {};
  readonly rangeZ: Record<number, [number, number]> = {};
  private readonly map = new Map<number, Nuclide>();

  constructor(rows: readonly Row[]) {
    this.list = rows.map((a, i) => {
      const [z, n, k, s, d, raw, br, ab, me, mx, jp, y, iso] = a,
        A = z + n,
        b = br.map(([m, p, g]) => ({ m, p, g: !!g })),
        r: Nuclide = {
          i,
          z,
          n,
          a: A,
          k,
          s,
          d,
          raw,
          br: b,
          ab,
          me,
          mx: !!mx,
          jp,
          y,
          iso,
          sy: EL[z],
          t: k === 'S' ? Infinity : (s ?? 1e-21),
          g: k === 'S' ? 'S' : grp(b[0]?.m),
          be: me == null || A < 2 ? null : (z * ME_P + n * ME_N - me) / A / 1000,
        };
      this.map.set(z * 1000 + n, r);
      this.rangeN[n] ??= [999, -1];
      this.rangeZ[z] ??= [999, -1];
      const rn = this.rangeN[n],
        rz = this.rangeZ[z];
      rn[0] = Math.min(rn[0], z);
      rn[1] = Math.max(rn[1], z);
      rz[0] = Math.min(rz[0], n);
      rz[1] = Math.max(rz[1], n);
      return r;
    });
  }

  at(z: number, n: number): Nuclide | undefined {
    return this.map.get(z * 1000 + n);
  }

  /** 崩壊の型 m で行き着く核種。行き先を追えない型か、表にない核種なら undefined */
  child(r: Nuclide, m: string): Nuclide | undefined {
    const d = MODE[m];
    return d ? this.at(r.z + d[0], r.n + d[1]) : undefined;
  }
}

/** β 安定線: 半経験的質量公式から、質量数 A で最も安定な Z */
export const zst = (A: number): number => A / (1.98 + 0.0155 * A ** (2 / 3));
/** β 安定線の点 [N, Z]（A = 2〜291） */
export const BETA_LINE: readonly (readonly [number, number])[] = Array.from({ length: 290 }, (_, i) => {
  const A = i + 2,
    z = zst(A);
  return [A - z, z] as const;
});
