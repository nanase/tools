/** ヴァイオリンのページの入力の定義（数値の行・選択肢・表示の設定） */
import { linList } from '@lib/num/eseries';
import { minus } from '@lib/num/format';
import { linDef as lin, type ParamDef, rangeFix } from '@lib/ui/param-def';

/* ---------- 弓 ---------- */
export type BowKey = 'vb' | 'fb' | 'beta';
export const BOW_V: ParamDef = {
  ...lin({
    k: 'vb',
    nm: 'v_b',
    sym: '<i>v</i><sub>b</sub>',
    name: '弓の速さ',
    sub: '速いほど大きな音。弓圧の上限も速さに比例',
    unit: 'm/s',
    min: 0.05,
    max: 1,
    v: 0.25,
    ph: '例 0.25',
    step: 0.01,
    big: 0.05,
    s: 3,
  }),
  list: linList(0.05, 1, 0.01),
  lin: undefined,
  sign: 'pos',
};
export const BOW_F: ParamDef = {
  ...lin({
    k: 'fb',
    nm: 'F',
    sym: '<i>F</i>',
    name: '弓圧',
    sub: '弓を弦に押し付ける力（重音は 2 本の和）。弱すぎるとかすれた音、強すぎるとつぶれた音',
    unit: 'N',
    min: 0.02,
    max: 8,
    v: 0.5,
    ph: '例 0.5',
    step: 0.01,
    big: 0.1,
    s: 3,
  }),
  /* 0.02〜8 N は桁が広いので、小さいほど刻みを細かくする（欄の上では対数に近い並び） */
  list: [...linList(0.02, 0.2, 0.01), ...linList(0.25, 2, 0.05), ...linList(2.25, 8, 0.25)],
  lin: undefined,
  sign: 'pos',
};
export const BETA: ParamDef = {
  ...lin({
    k: 'beta',
    nm: 'β',
    sym: '<i>β</i>',
    name: '駒からの距離',
    sub: '駒から弓までの距離 ÷ 振動する長さ。駒に近いほど倍音の強い硬い音で、強い弓圧が必要',
    unit: '× L',
    min: 0.03,
    max: 0.25,
    v: 0.09,
    ph: '例 0.09',
    step: 0.005,
    big: 0.02,
    s: 3,
  }),
  list: linList(0.03, 0.25, 0.005),
  lin: undefined,
  sign: 'pos',
};

/**
 * 曲の弓を楽譜から決めた値のまま弾くときの、弓の欄の値。曲の弓には、欄の値をこの値で割った倍率を掛ける。
 * 欄の既定値はこれより弱めで、既定のままでも曲に倍率（弓速 0.83・弓圧 0.625・β 0.9）が掛かる。この組で試聴して決めた
 */
export const PIECE_BOW: Readonly<Record<BowKey, number>> = { vb: 0.3, fb: 0.8, beta: 0.1 };

/* ---------- 左手 ---------- */
export type LhKey = 'vw' | 'vh';
export const VIB_W: ParamDef = lin({
  k: 'vw',
  nm: '幅',
  sym: '',
  name: 'ビブラートの幅',
  sub: '音の高さを揺らす上下の全幅。曲では長い音の出だしの少し後から',
  unit: 'セント',
  min: 0,
  max: 100,
  v: 50,
  ph: '例 50',
  step: 1,
  big: 10,
});
export const VIB_HZ: ParamDef = lin({
  k: 'vh',
  nm: '速さ',
  sym: '',
  name: 'ビブラートの速さ',
  sub: '1 秒あたりに揺らす回数',
  unit: 'Hz',
  min: 3,
  max: 9,
  v: 5.9,
  ph: '例 5.9',
  step: 0.1,
  big: 0.5,
  s: 2,
});

/* ---------- 調弦 ---------- */
export type TuneKey = 'tnE' | 'tnA' | 'tnD' | 'tnG';
/** 符号つきの整数（正は +、負はマイナス記号） */
const cent = (v: number): string => (v > 0 ? `+${v}` : minus(String(v))),
  centT = (v: number): string => `${cent(v)} セント`;
/** 弦ごとの調弦のずれ [セント]（0 = E 線 … 3 = G 線）。開放弦の音の高さを、糸巻きで張力を変えてずらす */
export const TUNES: readonly (ParamDef & { k: TuneKey })[] = (['E', 'A', 'D', 'G'] as const).map((n) => ({
  ...lin({
    k: `tn${n}`,
    nm: `${n} 線`,
    sym: '',
    name: `${n} 線`,
    sub: '開放弦の平均律（A4 = 440 Hz）からのずれ（押さえた音も同じ）',
    unit: 'セント',
    min: -100,
    max: 100,
    v: 0,
    ph: '例 +10',
    step: 1,
    big: 5,
  }),
  k: `tn${n}` as TuneKey,
  sign: 'any' as const,
  format: { input: cent, step: cent, text: centT },
  fix: rangeFix(-100, 100, centT, 1),
}));

/* ---------- 部屋 ---------- */
export const DIST: ParamDef = lin({
  k: 'dist',
  nm: 'r',
  sym: '<i>r</i>',
  name: '聴く位置',
  sub: '楽器から聴く人までの距離（遠いほど部屋の響きが大きい）',
  unit: 'm',
  min: 1,
  max: 30,
  v: 4,
  ph: '例 4',
  step: 0.5,
  big: 2,
});

/* ---------- 演奏と音 ---------- */
/** 音量の初期値 [dB]（0 dB で、1 m 先の音圧 1 Pa をフルスケールにする） */
export const VOL0 = -16;
/* ---------- 選択肢 ---------- */
/** 弓が触れる弦の組（弓の傾きの 7 段）。s は弦（0 = E 線 … 3 = G 線） */
export const LEVELS = [
  { n: 'G', s: [3] },
  { n: 'G・D', s: [3, 2] },
  { n: 'D', s: [2] },
  { n: 'D・A', s: [2, 1] },
  { n: 'A', s: [1] },
  { n: 'A・E', s: [1, 0] },
  { n: 'E', s: [0] },
] as const;
/** 弦 q だけを弾く段 */
export const levelOf = (q: number): number => 6 - 2 * q;
/** 振幅の強調（実際の変位に掛ける倍率） */
export const EXAG = [1, 5, 20, 50] as const;
/** スローで見るときの速さ（実時間に対する割合の逆数） */
export const SLOW = [50, 200, 1000] as const;
/** 出力の波形に出す長さ [s] */
export const SPANS = [0.02, 0.1] as const;
/** 弱音器の質量 [kg]（駒の上端に載せる）。ゴムは約 1 g の実測（Elie ほか 2014）、金属は 5 g の計算例（Euphonics 7.5）に合わせた */
export const MUTES = [
  ['0', 'なし', 0],
  ['rubber', 'ゴム', 0.001],
  ['metal', '金属', 0.005],
] as const;
/** 楽器の個体（胴のモードの乱数のシード） */
export const SEEDS = [40, 7, 23, 61] as const;
