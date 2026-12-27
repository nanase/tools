/**
 * 色分け: 状態・分類と、数値の性質。欄の背景色・欄の値の文字・ホバーとポップアップの値の文を作る。DOM に触れない。
 * 色は明るい配色の値で持ち、暗い配色では CSS（style.css の --pt-mix）と tone() で暗い地へ寄せる
 */
import type { Elem } from './data';
import { fmtG, fmtHL, fmtK, fmtTick, sup, YR } from './format';
import type { State } from './phase';

/** 状態の色 */
export const ST_HEX: Readonly<Record<State, string>> = {
  sol: '#c4dcee',
  liq: '#b3e0dc',
  sf: '#cde9cf',
  gas: '#f8e3bb',
  sc: '#f1c6c4',
  unk: '#eceee9',
};
/** 値のない欄 */
export const NA = '#e3e6e1';
/** 安定な元素（半減期の色分け） */
export const STAB = '#c3cad1';

/** 数値の性質の色の段（低い → 高い） */
const RAMP = ['#80b9df', '#91d5d2', '#b9e3c4', '#e7edb0', '#f5d69e', '#e9a3a0', '#c77399'].map((h) =>
  [1, 3, 5].map((i) => Number.parseInt(h.slice(i, i + 2), 16)),
);
/** 0〜1 の位置の色（rgb(…)） */
export function ramp(t: number): string {
  const u = Math.min(1, Math.max(0, t)) * (RAMP.length - 1),
    i = Math.min(RAMP.length - 2, Math.floor(u)),
    f = u - i;
  return `rgb(${RAMP[i].map((c, k) => Math.round(c + (RAMP[i + 1][k] - c) * f)).join(',')})`;
}

export interface NumMode {
  name: string;
  unit: string;
  sc: 'lin' | 'log';
  lo: number;
  hi: number;
  get(e: Elem): number | null | undefined;
  est?(e: Elem): unknown;
  /** 1 atm で昇華する元素（融点・沸点） */
  sub?(e: Elem): boolean;
  /** 値のない元素（ヘリウムの融点） */
  none?(e: Elem): boolean;
  /** 安定な元素（半減期） */
  stab?(e: Elem): boolean;
  fmt(v: number): string;
  tk: readonly number[];
  /** 目盛りの文字（数の代わり） */
  tkl?: readonly string[];
  /** 凡例の基準の条件 */
  cond?: string;
  /** 発見年: 古代を下の段に置く */
  year?: boolean;
  /** 値 → 0〜1 の位置（折れ線の目盛り） */
  tf?(v: number): number;
}

export interface CatMode {
  name: string;
  cond?: string;
  get(e: Elem): string | null | undefined;
  est?(e: Elem): unknown;
  /** [値, 名前, 色] */
  items: readonly (readonly [string, string, string])[];
}

const fmtInt = (v: number) => v.toFixed(0);

export const NUM = {
  ie: {
    name: '第一イオン化エネルギー',
    unit: 'eV',
    sc: 'lin',
    lo: 3.5,
    hi: 25,
    get: (e) => e.ie,
    est: (e) => e.iee,
    fmt: (v) => v.toFixed(2),
    tk: [5, 10, 15, 20, 25],
  },
  ea: {
    name: '電子親和力',
    unit: 'eV',
    sc: 'lin',
    lo: -2.5,
    hi: 3.75,
    get: (e) => e.ea,
    est: (e) => e.eae,
    fmt: (v) => (v < 0 ? '−' : '') + Math.abs(v).toFixed(2),
    tk: [-2, -1, 0, 1, 2, 3],
  },
  x: {
    name: '電気陰性度',
    unit: 'ポーリング',
    sc: 'lin',
    lo: 0.7,
    hi: 4,
    get: (e) => e.x,
    fmt: (v) => v.toFixed(2),
    tk: [1, 2, 3, 4],
  },
  ra: {
    name: '原子半径（計算値）',
    unit: 'pm',
    sc: 'lin',
    lo: 30,
    hi: 300,
    get: (e) => e.ra,
    fmt: fmtInt,
    tk: [50, 100, 150, 200, 250, 300],
  },
  rc: {
    name: '共有結合半径',
    unit: 'pm',
    sc: 'lin',
    lo: 25,
    hi: 260,
    get: (e) => e.rc,
    est: (e) => e.rce,
    fmt: fmtInt,
    tk: [50, 100, 150, 200, 250],
  },
  m: {
    name: '融点',
    unit: 'K',
    sc: 'lin',
    lo: 0,
    hi: 4000,
    get: (e) => e.m,
    est: (e) => e.me,
    sub: (e) => !!e.sb,
    none: (e) => e.z === 2,
    fmt: fmtInt,
    tk: [0, 1000, 2000, 3000, 4000],
    cond: '1 atm',
  },
  bp: {
    name: '沸点',
    unit: 'K',
    sc: 'lin',
    lo: 0,
    hi: 6300,
    get: (e) => e.bp,
    est: (e) => e.be,
    sub: (e) => !!e.sb,
    fmt: fmtInt,
    tk: [0, 2000, 4000, 6000],
    cond: '1 atm',
  },
  hf: {
    name: '融解熱',
    unit: 'kJ/mol',
    sc: 'log',
    lo: 0.01,
    hi: 200,
    get: (e) => e.hf,
    est: (e) => e.hfe,
    fmt: fmtG,
    tk: [0.01, 0.1, 1, 10, 100],
    cond: '融点・原子 1 mol あたり',
  },
  hv: {
    name: '蒸発熱',
    unit: 'kJ/mol',
    sc: 'log',
    lo: 0.05,
    hi: 1000,
    get: (e) => e.hv,
    est: (e) => e.hve,
    fmt: fmtG,
    tk: [0.1, 1, 10, 100, 1000],
    cond: '沸点・原子 1 mol あたり',
  },
  cp: {
    name: '比熱',
    unit: 'J/(g·K)',
    sc: 'log',
    lo: 0.08,
    hi: 16,
    get: (e) => e.cp,
    fmt: fmtG,
    tk: [0.1, 1, 10],
    cond: '25 ℃',
  },
  k: {
    name: '熱伝導率',
    unit: 'W/(m·K)',
    sc: 'log',
    lo: 0.003,
    hi: 600,
    get: (e) => e.k,
    est: (e) => e.ke,
    fmt: fmtG,
    tk: [0.01, 0.1, 1, 10, 100],
    cond: '300 K 付近',
  },
  d: {
    name: '密度',
    unit: 'g/cm³',
    sc: 'log',
    lo: 1e-4,
    hi: 30,
    get: (e) => e.d,
    est: (e) => e.de,
    fmt: fmtG,
    tk: [1e-4, 0.01, 1, 10],
    cond: '室温付近・気体は 0 ℃ 1 atm',
  },
  rho: {
    name: '電気抵抗率',
    unit: 'µΩ·cm',
    sc: 'log',
    lo: 1,
    hi: 1e19,
    get: (e) => (e.rho != null ? e.rho * 1e8 : null),
    fmt: fmtG,
    tk: [1, 1e3, 1e6, 1e9, 1e12, 1e15, 1e18],
    cond: '20 ℃ 付近',
  },
  ab: {
    name: '地殻中の存在量',
    unit: 'mg/kg',
    sc: 'log',
    lo: 1e-13,
    hi: 1e6,
    get: (e) => e.ab,
    fmt: fmtG,
    tk: [1e-12, 1e-8, 1e-4, 1, 1e4],
  },
  hl: {
    name: '最長半減期',
    unit: '年',
    sc: 'log',
    lo: 1e-11,
    hi: 1e20,
    get: (e) => (e.ns === 0 && e.hl != null ? e.hl / YR : null),
    est: (e) => !!e.hle,
    stab: (e) => e.ns > 0,
    fmt: (v) => fmtHL(v * YR, true),
    tk: [1 / YR, 1, 1e9, 1e18],
    tkl: ['1 秒', '1 年', '10 億年', '10¹⁸ 年'],
    cond: '基底状態の核種・NUBASE2020',
  },
  ns: {
    name: '安定同位体の数',
    unit: '個',
    sc: 'lin',
    lo: 0,
    hi: 10,
    get: (e) => e.ns,
    fmt: fmtInt,
    tk: [0, 2, 4, 6, 8, 10],
    cond: 'NUBASE2020 で安定と記載された基底状態の核種',
  },
  /* 発見年: 1700 年より前を下の 2 割に詰めた折れ線の目盛り。古代はさらに下の段 */
  dy: {
    name: '発見年',
    unit: '年',
    sc: 'lin',
    lo: 1200,
    hi: 2010,
    get: (e) => e.dy,
    fmt: (v) => (v < 0 ? '古代' : String(v)),
    tk: [1200, 1500, 1700, 1800, 1900, 2000],
    year: true,
    tf: (v) => (v < 1700 ? (0.2 * (v - 1200)) / 500 : 0.2 + (0.8 * (v - 1700)) / 310),
  },
} satisfies Record<string, NumMode>;

export const CATS = {
  cat: {
    name: '分類',
    get: (e) => e.cat,
    est: (e) => e.cate,
    items: [
      ['alk', 'アルカリ金属', '#eba7a3'],
      ['ae', 'アルカリ土類金属', '#f6caa0'],
      ['tm', '遷移金属', '#9ec8e8'],
      ['ptm', 'ポスト遷移金属', '#b4dacf'],
      ['met', '半金属', '#d4e6a6'],
      ['nm', '非金属', '#f7e3a3'],
      ['hal', 'ハロゲン', '#c6e4f1'],
      ['ng', '貴ガス', '#d9cbee'],
      ['ln', 'ランタノイド', '#f3bfd3'],
      ['an', 'アクチノイド', '#e3cbb8'],
    ],
  },
  block: {
    name: 'ブロック',
    get: (e) => e.b,
    items: [
      ['s', 's ブロック', '#e9a3a0'],
      ['p', 'p ブロック', '#f5d69e'],
      ['d', 'd ブロック', '#80b9df'],
      ['f', 'f ブロック', '#b9e3c4'],
    ],
  },
  xs: {
    name: '結晶構造',
    cond: '室温・常圧の代表の相（気体の元素は低温の固体）',
    get: (e) => e.xs,
    est: (e) => e.xse,
    items: [
      ['bcc', '体心立方', '#80b9df'],
      ['fcc', '面心立方', '#b3e0dc'],
      ['cub', '立方（その他）', '#cfe2f2'],
      ['dia', 'ダイヤモンド型', '#a6d6c1'],
      ['hcp', '六方最密', '#f5d69e'],
      ['dhcp', '二重六方最密', '#eebf8f'],
      ['hex', '六方', '#f8e7c4'],
      ['rhom', '菱面体', '#e9a3a0'],
      ['tet', '正方', '#d6c7ec'],
      ['orth', '斜方', '#e7bfdc'],
      ['mono', '単斜', '#d8d3c6'],
    ],
  },
  mag: {
    name: '磁性',
    cond: '20 ℃（293 K）付近の資料の値',
    get: (e) => e.mag,
    est: (e) => e.mage,
    items: [
      ['dia', '反磁性', '#c9def0'],
      ['par', '常磁性', '#f8e3bb'],
      ['fer', '強磁性', '#e9a3a0'],
      ['afm', '反強磁性', '#d6c7ec'],
    ],
  },
} satisfies Record<string, CatMode>;

export type NumKey = keyof typeof NUM;
export type CatKey = keyof typeof CATS;
export type Mode = 'state' | NumKey | CatKey;

export const numOf = (m: Mode): NumMode | undefined => (m in NUM ? (NUM as Record<string, NumMode>)[m] : undefined);
export const catOf = (m: Mode): CatMode | undefined => (m in CATS ? (CATS as Record<string, CatMode>)[m] : undefined);

/** 分類の値 → 名前 */
export const CAT_NAME: Readonly<Record<string, string>> = Object.fromEntries(CATS.cat.items.map(([c, n]) => [c, n]));

/** 色分けの選択肢のまとまり */
export const MODE_GROUPS: readonly (readonly [string, readonly (readonly [Mode, string])[]])[] = [
  [
    '状態と分類',
    [
      ['state', '状態'],
      ['cat', '分類'],
      ['block', 'ブロック'],
    ],
  ],
  [
    '原子',
    [
      ['ie', '第一イオン化エネルギー'],
      ['ea', '電子親和力'],
      ['x', '電気陰性度'],
      ['ra', '原子半径（計算値）'],
      ['rc', '共有結合半径'],
    ],
  ],
  [
    '熱',
    [
      ['m', '融点'],
      ['bp', '沸点'],
      ['hf', '融解熱'],
      ['hv', '蒸発熱'],
      ['cp', '比熱'],
      ['k', '熱伝導率'],
    ],
  ],
  [
    '物質',
    [
      ['d', '密度'],
      ['rho', '電気抵抗率'],
      ['xs', '結晶構造'],
      ['mag', '磁性'],
    ],
  ],
  [
    '原子核',
    [
      ['hl', '最長半減期'],
      ['ns', '安定同位体の数'],
    ],
  ],
  [
    '地球と歴史',
    [
      ['ab', '地殻中の存在量'],
      ['dy', '発見年'],
    ],
  ],
];
export const MODE_NAME: Readonly<Record<Mode, string>> = Object.fromEntries(
  MODE_GROUPS.flatMap(([, a]) => a.map(([k, n]) => [k, n])),
) as Record<Mode, string>;
export const isMode = (v: string): v is Mode => v in MODE_NAME;

/** 数値の性質の値 → 0〜1 の位置 */
export function tNum(sp: NumMode, v: number): number {
  const tr = sp.sc === 'log' ? Math.log10 : (x: number) => x;
  let t = sp.tf ? sp.tf(v) : (tr(Math.max(v, sp.sc === 'log' ? 1e-300 : -1e9)) - tr(sp.lo)) / (tr(sp.hi) - tr(sp.lo));
  if (sp.year && v < sp.lo) t = 0;
  return Math.min(1, Math.max(0, t));
}

export interface ModeVal {
  /** 欄の背景色（明るい配色の値） */
  bg: string;
  /** 欄の値の文字 */
  txt?: string;
  v?: number;
  na?: boolean;
  est?: boolean;
  stab?: boolean;
  sub?: boolean;
  none?: boolean;
}

/** 色分けの値 */
export function modeVal(e: Elem, mode: Mode, st: State): ModeVal {
  if (mode === 'state') return { bg: ST_HEX[st] };
  const C = catOf(mode);
  if (C) {
    const v = C.get(e);
    if (v == null) return { bg: NA, na: true, txt: '不明' };
    const it = C.items.find(([c]) => c === v);
    return { bg: it?.[2] ?? NA, txt: it?.[1] ?? v, est: !!C.est?.(e) };
  }
  const sp = numOf(mode) as NumMode,
    v = sp.get(e);
  if (v == null) {
    if (sp.stab?.(e)) return { bg: STAB, stab: true, txt: '安定' };
    if (sp.sub?.(e)) return { bg: NA, na: true, sub: true, txt: '昇華', est: !!e.sbe };
    if (sp.none?.(e)) return { bg: NA, na: true, none: true, txt: 'なし' };
    return { bg: NA, na: true, txt: '不明' };
  }
  const est = !!sp.est?.(e);
  return { bg: ramp(tNum(sp, v)), txt: (est ? '≈' : '') + sp.fmt(v), v, est };
}

/** 発見年の文 */
export function yearText(e: Elem): string {
  if (e.dj) return e.dj;
  if (e.dy == null) return '不明';
  return e.dy < 0 ? '古代' : `${e.dy} 年`;
}

/** 崩壊形式の名前（NUBASE の記号から） */
export const DM_JA: Readonly<Record<string, string>> = {
  A: 'α崩壊',
  'B-': 'β⁻崩壊',
  'B+': 'β⁺崩壊・電子捕獲（合計）',
  EC: '電子捕獲',
  SF: '自発核分裂',
  IT: '核異性体転移',
};
/** 主な崩壊形式: 最初の形式と、1 % 以上の 2 番目の形式 */
export function dmText(e: Elem): string {
  const a = (e.dm ?? []).filter(([, r], i) => i === 0 || (r != null && r >= 1));
  if (!a.length) return '不明';
  return a.length === 1
    ? (DM_JA[a[0][0]] ?? a[0][0])
    : a.map(([k, r]) => `${DM_JA[k] ?? k} ${r == null ? '' : `${+r.toPrecision(3)} %`}`.trim()).join('・');
}
/** 同位体の名前（²³⁸U） */
export const isoName = (e: Elem): string => sup(e.hlA ?? '') + e.s;

/** ホバーとポップアップの値の文 */
export function modeText(e: Elem, mode: Mode, st: State): string {
  const r = modeVal(e, mode, st);
  if (r.stab) return `安定（安定同位体 ${e.ns} 個）`;
  if (mode === 'hl' && !r.na && e.hl != null) return `${isoName(e)} ${r.est ? '≈' : ''}${fmtHL(e.hl)}`;
  if (r.sub) return `1 atm で昇華（昇華点 ${fmtK(e.sb, e.sbe)}）`;
  if (r.none) return '1 atm では固化しない（固化には約 25 atm 以上が必要）';
  if (r.na) return '不明';
  if (catOf(mode)) return (r.txt ?? '') + (r.est ? '（予測）' : '') + (mode === 'mag' && e.magn ? `（${e.magn}）` : '');
  const sp = numOf(mode) as NumMode;
  const alt = mode === 'hf' ? e.hfM : mode === 'hv' ? e.hvM : undefined;
  return sp.year ? yearText(e) : `${r.txt} ${sp.unit}${alt ? `（${alt[1]} 1 mol では ${fmtG(alt[0])} kJ）` : ''}`;
}

/** 欄の値の文字（小さい欄の半減期は短い表記） */
export function cellText(e: Elem, mode: Mode, st: State, small: boolean, short: (sec: number) => string): string {
  const r = modeVal(e, mode, st);
  if (small && mode === 'hl' && r.v != null && e.hl != null) return (r.est ? '≈' : '') + short(e.hl);
  return r.txt ?? '';
}

/** 目盛りの文字 */
export const tickText = (sp: NumMode, v: number, i: number): string => sp.tkl?.[i] ?? fmtTick(v);
