/**
 * 元素のデータ（elements.json・undiscovered.json）の型と、周期・族・ブロックを足した元素の並び。
 * 値の作り方と出典は SOURCES.md にある
 */
import RAW from './elements.json';
import GHOST_RAW from './undiscovered.json';

/** [温度 K, log10 圧力 atm] */
export type Knot = readonly [number, number];
/** [圧力 atm, 温度 K] */
export type MeltRow = readonly [number, number];

/** 状態図のモデル。kind: std（三重点・蒸気圧・融解曲線）・he（ヘリウム 4）・melt（融点だけ）・none（資料なし） */
export interface PhaseData {
  kind: 'std' | 'he' | 'melt' | 'none';
  /** 出典と注記（ポップアップの「出典と注記」） */
  src: readonly string[];
  notes: readonly string[];
  /** 1 atm の融点・沸点（K） */
  tm?: number | null;
  tb?: number | null;
  /** 融点・沸点が推定か */
  mpe?: boolean;
  bpe?: boolean;
  /** 蒸気圧（昇華圧）の曲線の点。log10 P を 1/T の一次で補間する */
  knots?: readonly Knot[] | null;
  /** 資料の点のある温度の範囲（外は外挿で、図では破線） */
  kfrom?: number;
  kto?: number;
  /** 三重点 */
  tt?: number;
  pt?: number;
  /** 三重点を融点と蒸気圧の曲線から計算したか */
  tpcalc?: boolean;
  /** 臨界点 */
  tc?: number | null;
  pc?: number | null;
  tce?: boolean;
  /** 蒸気圧の曲線が推定か */
  curve_est?: boolean;
  /** 融解曲線を垂直と近似したか */
  vert?: boolean;
  /** 融解曲線 [圧力, 温度]。ヘリウムは温度の順（0.78 K の極小を含む） */
  melt?: readonly MeltRow[];
  /** 融解曲線は 1 atm の傾きからの直線の外挿 */
  meltLin?: boolean;
  /** 1 atm の昇華点 */
  sub?: number;
  /** 臨界温度の目安（臨界圧は不明） */
  tcx?: number;
  /** ヘリウムの λ 線 [圧力, 温度] */
  lam?: readonly MeltRow[];
  /** 硫黄の斜方と単斜の境: 1 atm 以下の転移の温度と、上の三重点 [温度, 圧力] */
  s8?: { tr: number; top: readonly [number, number] };
}

/** 崩壊形式と分岐比 % */
export type Decay = readonly [string, number | null];

/** elements.json の 1 件。推定のフラグ（…e）は 0 か 1 */
export interface ElementData {
  z: number;
  s: string;
  ja: string;
  en: string;
  /** 原子量。角括弧は代表の同位体の質量数 */
  w: string;
  c: string;
  cat: string;
  ph: PhaseData;
  m: number | null;
  bp: number | null;
  ns: number;
  d?: number;
  de?: number;
  dy?: number;
  /** 発見年の文（年だけでは足りない元素） */
  dj?: string;
  x?: number;
  ie?: number;
  iee?: number;
  ea?: number;
  eae?: number;
  ra?: number;
  rc?: number;
  rce?: number;
  hf?: number;
  hfe?: number;
  hv?: number;
  hve?: number;
  /** 2 原子分子の元素の、分子 1 mol あたりの資料の値 [kJ, 分子の式] */
  hfM?: readonly [number, string];
  hvM?: readonly [number, string];
  cp?: number;
  k?: number;
  ke?: number;
  ab?: number;
  rho?: number;
  xs?: string;
  xse?: number;
  mag?: string;
  mage?: number;
  magn?: string;
  cfge?: number;
  me?: number;
  be?: number;
  cate?: number;
  /** 最も半減期の長い同位体の半減期（秒）・質量数・≈ のフラグ・崩壊形式 */
  hl?: number;
  hlA?: number;
  hle?: number;
  dm?: readonly Decay[];
  /** 1 atm の昇華点・≈ のフラグ・資料の幅 */
  sb?: number;
  sbe?: number;
  sbr?: string;
}

/** undiscovered.json の 1 件（119〜168 番） */
export interface GhostData {
  ja: string;
  en: string;
  /** 予測の電子配置 */
  c: string;
  wiki: string;
  /** リンクの読み上げ名 */
  wl: string;
  /** 予測の性質（119・120 番） */
  pred?: { m?: string; bp?: string; d?: string; ie?: number; x?: number; ra?: number };
}

export type Block = 's' | 'p' | 'd' | 'f' | 'g';

/** 並びの情報。p は周期、idx は周期の中の順、g は族（f・g ブロックは null）、fi・gi はブロックの中の順 */
interface Place {
  z: number;
  s: string;
  p: number;
  idx: number;
  b: Block;
  g: number | null;
  fi?: number;
  gi?: number;
}

/** 発見済みの元素。m・bp は状態の判定と同じ曲線の 1 atm の値にそろえたもの（elements.ts の alignMeltBoil） */
export interface Elem extends ElementData, Place {
  ghost: false;
  /** 原子量の数（地のらせんの位置） */
  wn: number;
  /** そろえる前の一覧の値 */
  mOrig?: number;
  bpOrig?: number;
}
/** 未発見の元素 */
export interface Ghost extends GhostData, Place {
  ghost: true;
}
export type AnyElem = Elem | Ghost;

const STARTS = [1, 3, 11, 19, 37, 55, 87, 119];
export const periodOf = (z: number): number => {
  for (let p = 7; p >= 0; p--) if (z >= STARTS[p]) return p + 1;
  return 1;
};

/** 周期・族・ブロック（現行の 18 族の表）。第 8 周期は拡張周期表の並び（s 2・g 18・f 14・d 10・p 6） */
export function placeOf(z: number): Omit<Place, 's'> {
  const p = periodOf(z),
    i = z - STARTS[p - 1];
  if (p === 8) {
    if (i < 2) return { z, p, idx: i, b: 's', g: i + 1 };
    if (i < 20) return { z, p, idx: i, b: 'g', g: null, gi: i - 2 };
    if (i < 34) return { z, p, idx: i, b: 'f', g: null, fi: i - 20 };
    if (i < 44) return { z, p, idx: i, b: 'd', g: 3 + (i - 34) };
    return { z, p, idx: i, b: 'p', g: 13 + (i - 44) };
  }
  if (p === 1) return { z, p, idx: i, b: 's', g: z === 1 ? 1 : 18 };
  if (p <= 3) return { z, p, idx: i, b: i < 2 ? 's' : 'p', g: i < 2 ? i + 1 : i + 11 };
  if (p <= 5) {
    const g = i + 1;
    return { z, p, idx: i, b: g <= 2 ? 's' : g <= 12 ? 'd' : 'p', g };
  }
  if (i < 2) return { z, p, idx: i, b: 's', g: i + 1 };
  if (i < 16) return { z, p, idx: i, b: 'f', g: null, fi: i - 2 };
  const g = i - 16 + 3;
  return { z, p, idx: i, b: g <= 12 ? 'd' : 'p', g };
}

const ROOTS = ['nil', 'un', 'bi', 'tri', 'quad', 'pent', 'hex', 'sept', 'oct', 'enn'];
/** IUPAC の系統名の記号（119 → Uue） */
export function sysSym(z: number): string {
  const s = String(z)
    .split('')
    .map((d) => ROOTS[+d][0])
    .join('');
  return s[0].toUpperCase() + s.slice(1);
}

export const ELEMENT_DATA = RAW as unknown as readonly ElementData[];
export const GHOST_DATA = GHOST_RAW as unknown as Readonly<Record<string, GhostData>>;
