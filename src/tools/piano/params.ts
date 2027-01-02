/** ピアノのページの入力の定義（数値の行・選択肢・表示の設定） */
import { dynOf } from '@lib/music/expression';
import { linDef as lin, type ParamDef } from '@lib/ui/param-def';
import { SPEEDS, V_MAX, V_MIN } from './velocity';

/* ---------- 打鍵 ---------- */
/** ハンマーの速さ [m/s] */
export const VEL: ParamDef = lin({
  k: 'vel',
  nm: 'v',
  sym: '<i>v</i><sub>H</sub>',
  name: 'ベロシティ',
  sub: '弦に当たる直前のハンマーの速さ · 速いほど大きく明るい音（曲では「ベロシティ」が固定のときに使用）',
  unit: 'm/s',
  min: V_MIN,
  max: V_MAX,
  v: 2.5,
  ph: '例 2.5',
  step: 0.05,
  big: 0.5,
  /* 目印は MIDI のベロシティと同じ表の速さ。初期値は mf と f の間 */
  pre: SPEEDS.flatMap(([vel, v]): [number, string][] => {
    const d = dynOf(vel);
    return ['pp', 'p', 'mf', 'f', 'ff'].includes(d) ? [[v, d]] : [];
  }),
});

/* ---------- 弦 ---------- */
/** ユニゾンの弦の調律のずれの幅 [セント] */
export const UNI: ParamDef = lin({
  k: 'uni',
  nm: 'Δ',
  sym: 'Δ<i>c</i>',
  name: 'ユニゾンのずれ',
  sub: '1 つの鍵に張られた 2〜3 本の弦の、第 1 部分音の高さのばらつきの幅 · 少しのずれで、うなりと「後に残る音」が出る',
  unit: 'セント',
  min: 0,
  max: 6,
  v: 1,
  sign: 'nonneg',
  ph: '例 1',
  step: 0.1,
  big: 0.5,
  s: 3,
  pre: [
    [0, '0'],
    [0.5, '0.5'],
    [1, '1'],
    [2, '2'],
    [4, '4'],
  ],
});

/* ---------- 響板 ---------- */
/** 響板の木材。エゾマツはスプルースとの比で、値は scripts/piano-board/shape.py の shape と同じ */
export const WOODS = [
  ['spruce', 'スプルース', '標準の木材'],
  ['fir', 'エゾマツ', 'スプルースの密度の 1.02 倍、ヤング率は木目の方向が 0.87 倍・直交方向が 1.38 倍'],
] as const;
export const THICK: ParamDef = lin({
  k: 'h',
  nm: 'h',
  sym: '<i>h</i>',
  name: '響板の厚さ',
  sub: '厚いほど硬く重い板（音は小さく、長く伸びる）',
  unit: 'mm',
  min: 6,
  max: 12,
  v: 9,
  ph: '例 9',
  step: 0.1,
  big: 0.5,
});

/* ---------- 残響（部屋） ---------- */
export const DIST: ParamDef = lin({
  k: 'dist',
  nm: 'r',
  sym: '<i>r</i>',
  name: '聴く位置',
  sub: '楽器から聴く人までの距離（遠いほど部屋の響きが大きい）',
  unit: 'm',
  min: 1,
  max: 30,
  v: 2.5,
  ph: '例 2.5',
  step: 0.5,
  big: 2,
});

/* ---------- 演奏と音 ---------- */
/** 音量の初期値 [dB]（0 dB で、1 m 先の音圧 1 Pa をフルスケールにする。ギターと同じ） */
export const VOL0 = -11;

/* ---------- 選択肢 ---------- */
/** ハンマーの硬さ（整音）: フェルトの硬さ K に掛ける倍率 */
export const HARD = [
  ['0.6', '柔らかい'],
  ['1', '標準'],
  ['1.6', '硬い'],
] as const;
/** 鍵盤の音の大きさ */
export const THUMP = [
  ['0', 'なし'],
  ['0.5', '小'],
  ['1', '標準'],
  ['2', '大'],
] as const;
/** A4 の周波数 [Hz] */
export const A4S = [440, 442, 443] as const;
/** 振幅の強調（実際の変位に掛ける倍率） */
export const EXAG = [1, 2, 5, 10, 20] as const;
/** スローで見るときの速さ（実時間に対する割合の逆数） */
export const SLOW = [1, 5, 10, 50, 100] as const;
/** 出力の波形に出す長さ [s] */
export const SPANS = [0.02, 0.2, 2] as const;
