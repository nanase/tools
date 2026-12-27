/** 天体衝突のページの入力の定義 */
import { comma } from '@lib/num/format';
import type { ParamDef } from '@lib/ui/param-def';
import type { BodyKey, ImpactorKey, TargetKey } from './model';
import type { Fate } from './run';

export type PKey = 'L' | 'v' | 'th';

/** 計算結果の長さの表記（例 50.0 m、500 m、1.00 km、12,300 km）。桁をそろえて末尾の 0 も残す */
export function fmtLen(m: number): string {
  /* どの単位と桁にするかは、丸めた後の値で決める */
  const one = m.toFixed(1);
  if (Number(one) < 100) return `${one} m`;
  if (Math.round(m) < 1000) return `${m.toFixed(0)} m`;
  const two = (m / 1000).toFixed(2);
  if (Number(two) < 10) return `${two} km`;
  const km = (m / 1000).toFixed(1);
  return Number(km) < 100 ? `${km} km` : `${comma(Math.round(m / 1000))} km`;
}
/** 図の縮尺の長さの表記。切りのよい値なので末尾の 0 を落とす（例 50 m、1 km） */
export const fmtScale = (m: number): string => fmtLen(m).replace(/^\d+\.\d+/, (n) => String(Number(n)));
/** 形の下の補足。1 行に入らないので 2 行にする（style.css と impact.astro の data-ph にも同じ改行がある） */
export const kindNote = (Dc: number): string => `${fmtLen(Dc)} 以上で\n複雑クレーター`;
const lenView = (v: number) => (v >= 1000 ? `${Number((v / 1000).toFixed(2))} km` : `${v} m`);

export const PARAMS: (ParamDef & { k: PKey })[] = [
  {
    k: 'L',
    nm: '直径',
    sym: '<i>L</i>',
    name: '衝突体の直径',
    sub: '衝突体は球とする',
    unit: 'm',
    min: 10,
    max: 3000000,
    v: 1000,
    ph: '例 1k',
    list: [
      10, 15, 20, 30, 40, 60, 80, 100, 150, 200, 300, 500, 700, 1000, 1500, 2000, 3000, 5000, 7000, 10000, 15000, 20000,
      30000, 50000, 100000, 200000, 300000, 500000, 1000000, 2000000, 3000000,
    ],
    log: true,
    format: {
      input: (v) =>
        v >= 1e6 ? `${Number((v / 1e6).toFixed(2))}M` : v >= 1000 ? `${Number((v / 1000).toFixed(2))}k` : String(v),
      view: lenView,
      step: lenView,
      text: lenView,
    },
    bad: '数値を入力してください（例: 1k）。',
    pre: [
      [100, '100 m'],
      [1000, '1 km'],
      [10000, '10 km'],
      [100000, '100 km'],
      [1000000, '1000 km'],
    ],
  },
  {
    k: 'v',
    nm: '速度',
    sym: '<i>v</i>',
    name: '衝突体の速度',
    sub: '大気に入る前の速度',
    unit: 'km/s',
    min: 5,
    max: 70,
    v: 20,
    ph: '例 20',
    list: [5, 8, 11, 15, 20, 25, 30, 40, 50, 70],
    notation: 'plain',
    inputmode: 'decimal',
    format: { input: String, step: String, text: (v) => `${v} km/s` },
    bad: '数値を入力してください（例: 20）。',
    pre: [
      [11, '11'],
      [20, '20'],
      [50, '50'],
    ],
  },
  {
    k: 'th',
    nm: '角度',
    sym: '<i>θ</i>',
    name: '入射角',
    sub: '地面から測った角度。90° は真上から',
    unit: '°',
    min: 10,
    max: 90,
    v: 45,
    ph: '例 45',
    list: [10, 15, 20, 30, 45, 60, 75, 90],
    snap: true,
    notation: 'plain',
    inputmode: 'decimal',
    format: { input: String, step: String, text: (v) => `${v}°` },
    bad: '数値を入力してください（例: 45）。',
    pre: [
      [30, '30'],
      [45, '45'],
      [90, '90'],
    ],
  },
];

export const IMP_CHOICES = [
  ['stone', '岩石'],
  ['iron', '鉄'],
  ['ice', '氷'],
] as const;
export const BODY_CHOICES = [
  ['earth', '地球'],
  ['moon', '月'],
  ['mars', '火星'],
  ['venus', '金星'],
] as const;
export const AIR_CHOICES = [
  ['1', 'あり'],
  ['0', 'なし'],
] as const;
export const TGT_CHOICES = [
  ['rock', '岩石'],
  ['sand', '砂'],
  ['water', '水'],
] as const;
export const Q_CHOICES = [
  ['70', '標準'],
  ['100', '細かい', '計算に 3 倍ほどかかる'],
  ['140', 'とても細かい', '計算に 8 倍ほどかかる'],
] as const;
export const RATE_CHOICES = [
  ['0.25', '1/4'],
  ['0.5', '1/2'],
  ['1', '標準'],
  ['2', '2 倍'],
] as const;

/** 表示の範囲のボタン。crater と near は、天体の一部だけを解くときに出す */
export const RANGES = [
  ['crater', 'クレーター'],
  ['near', '周辺'],
  ['body', '天体全体'],
  ['far', '遠く'],
] as const;
export type RangeKey = (typeof RANGES)[number][0];

/** 工程の名前。天体全体を解くときは whole で、結果が決まったら fate も渡す */
export const stageNames = (whole: boolean, fate?: Fate): readonly string[] => {
  if (!whole) return ['接触', '掘削', '崩壊', '噴出物の落下', '完成'];
  if (fate === 'break') return ['接触', '掘削', '飛散'];
  return ['接触', '掘削', fate === 'part' ? '集まり直し' : '崩壊と落下', '完成'];
};

/** 天体全体を解いた結果の名前 */
export const FATES: Record<Fate, string> = { keep: 'ほぼ残る', part: '一部を失う', break: '壊れる' };

export interface Preset {
  nm: string;
  title: string;
  L: number;
  v: number;
  th: number;
  imp: ImpactorKey;
  body: BodyKey;
  tgt: TargetKey;
}
/** 実在のクレーターの例。衝突体の大きさは Collins ほか 2005 の例と、直径が合う値 */
export const PRESETS: readonly Preset[] = [
  { nm: 'バリンジャー', title: '直径 1.2 km', L: 40, v: 20, th: 45, imp: 'iron', body: 'earth', tgt: 'rock' },
  { nm: 'リース', title: '直径 24 km', L: 1750, v: 20, th: 45, imp: 'stone', body: 'earth', tgt: 'rock' },
  { nm: 'チクシュルーブ', title: '直径 180 km', L: 18000, v: 20, th: 45, imp: 'stone', body: 'earth', tgt: 'rock' },
  { nm: 'ティコ（月）', title: '直径 85 km', L: 5000, v: 20, th: 45, imp: 'stone', body: 'moon', tgt: 'rock' },
  {
    nm: '南極エイトケン（月）',
    title: '直径 2,500 km',
    L: 300000,
    v: 15,
    th: 45,
    imp: 'stone',
    body: 'moon',
    tgt: 'rock',
  },
];

/** 実際には起きていない、天体の形が変わるほどの衝突 */
export const IFS: readonly Preset[] = [
  { nm: '月に 1,000 km', title: '月の直径の約 3 割', L: 1e6, v: 20, th: 45, imp: 'stone', body: 'moon', tgt: 'rock' },
  { nm: '月に 3,000 km', title: '月の直径の約 9 割', L: 3e6, v: 20, th: 45, imp: 'stone', body: 'moon', tgt: 'rock' },
  {
    nm: '地球に 3,000 km',
    title: '地球の直径の約 1/4',
    L: 3e6,
    v: 20,
    th: 45,
    imp: 'stone',
    body: 'earth',
    tgt: 'rock',
  },
];

/** 時間の表記 */
export function fmtT(s: number): string {
  /* どの単位と桁にするかは、丸めた後の値で決める */
  const two = s.toFixed(2);
  if (Number(two) < 1) return `${two} 秒`;
  const one = s.toFixed(1);
  if (Number(one) < 10) return `${one} 秒`;
  if (Math.round(s) < 120) return `${s.toFixed(0)} 秒`;
  const min = (s / 60).toFixed(1);
  return Number(min) < 60 ? `${min} 分` : `${(s / 3600).toFixed(1)} 時間`;
}

/** 上付きの指数で書く（例 7.4 × 10⁴） */
export function sci(x: number): string {
  /* どの書き方にするかは、丸めた後の値で決める */
  if (Math.round(x) < 1e4) {
    const two = x.toPrecision(2);
    return Number(two) < 100 ? two : x.toFixed(0);
  }
  let e = Math.floor(Math.log10(x));
  /* 丸めで仮数が 10 に上がったら、指数へ繰り上げる */
  if (Number((x / 10 ** e).toFixed(1)) >= 10) e++;
  const sup = String(e).replace(/\d/g, (c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+c]);
  return `${(x / 10 ** e).toFixed(1)} × 10${sup}`;
}
export const fmtMt = (J: number): string => {
  const Mt = J / 4.184e15,
    kt = (Mt * 1000).toPrecision(3);
  /* 3 桁に丸めて 1000 kt になる値は Mt で書く */
  return Number(kt) < 1000 ? `${kt} kt` : `${sci(Mt)} Mt`;
};
