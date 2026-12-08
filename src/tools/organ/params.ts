/** オルガンのページの入力の定義（数値の行・選択肢・表示の設定） */
import { linList } from '@lib/num/eseries';
import { linDef, type ParamDef } from '@lib/ui/param-def';

/** 一様な刻みの数値の行。単位の無い行も、表記の末尾に区切りの空白を残す */
const lin = (d: Parameters<typeof linDef>[0]): ParamDef => linDef(d, true);

/* ---------- 風 ---------- */
/** 手鍵盤の風箱の圧力 [Pa]（第 2 手鍵盤は 0.9 倍、ペダルは 1.15 倍にする） */
export const WIND: ParamDef = lin({
  k: 'wind',
  nm: 'P',
  sym: '<i>P</i>',
  name: '風圧',
  sub: '第 1 手鍵盤の風箱の圧力 · 第 2 手鍵盤はその 0.9 倍、ペダルは 1.15 倍 · 高いほどジェットが速く、音が大きく明るくなり、強すぎると上のモードへ跳ぶ（倍音で鳴る）',
  unit: 'Pa',
  min: 400,
  max: 1400,
  v: 800,
  ph: '例 800',
  step: 10,
  big: 50,
  pre: [
    [600, '600', '約 60 mm 水柱（バロック時代の楽器に多い）'],
    [800, '800'],
    [1000, '1000'],
  ],
});

/* ---------- 整音 ---------- */
/** 管の太さ: Töpfer の標準スケールからの偏差 [半音] */
export const SCALE: ParamDef = lin({
  k: 'scale',
  nm: 'S',
  sym: 'Δ<i>s</i>',
  name: 'スケール',
  sub: '管の内径を、Töpfer の標準スケール（8 フィートの C で 155.5 mm、16 半音で半分）から何半音ぶん太くするか · 太いほど高い倍音が弱く、柔らかい音になる',
  unit: '',
  min: -10,
  max: 12,
  v: 0,
  ph: '例 0',
  step: 1,
  big: 2,
  sign: 'any',
  s: 3,
});
/** カットアップ ÷ 口の幅 */
export const CUT: ParamDef = lin({
  k: 'cut',
  nm: 'β',
  sym: '<i>β</i>',
  name: 'カットアップ',
  sub: '口の高さ（ジェットが渡る距離）÷ 口の幅 · 高いほど柔らかく遅い立ち上がり、低いほど明るく速い立ち上がり',
  unit: '',
  min: 0.15,
  max: 0.5,
  v: 0.25,
  ph: '例 0.25',
  step: 0.01,
  big: 0.05,
  s: 3,
});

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
  v: 15,
  ph: '例 15',
  step: 0.5,
  big: 2,
});

/** スウェル（第 2 手鍵盤の箱の扉の開き）[%]。0 は閉じている */
export const SWELL: ParamDef = {
  k: 'swell',
  nm: 'スウェル',
  sym: '',
  name: 'スウェル',
  sub: '第 2 手鍵盤の箱の扉の開き · 閉じるほど小さい音で、高音ほど減衰',
  unit: '%',
  min: 0,
  max: 100,
  v: 100,
  ph: '例 50',
  list: linList(0, 100, 5),
  jump: 4,
  sign: 'nonneg',
  notation: 'plain',
  format: {
    input: (v) => String(Math.round(v)),
    view: (v) => (v ? String(Math.round(v)) : '閉'),
    text: (v) => `${Math.round(v)} %`,
  },
  fix: (v) => {
    const w = Math.round(Math.min(100, Math.max(0, v)));
    return [w, w !== Math.round(v) ? `${Math.round(v)} % は範囲外のため${w ? '上限' : '下限'} ${w} % にしました` : ''];
  },
  bad: '読めない値です（例 50）',
  pre: [
    [0, '閉'],
    [50, '50'],
    [100, '100'],
  ],
};

/* ---------- 演奏と音 ---------- */
/** 音量の初期値 [dB]（0 dB で、1 m 先の音圧 1 Pa をフルスケールにする）。プレヌムの和音は 1 m 先で数 Pa になる */
export const VOL0 = -25;

/* ---------- 選択肢 ---------- */
/** A4 の周波数 [Hz] */
export const A4S = [415, 440, 465] as const;
/** 振幅の強調（実際の変位に掛ける倍率） */
export const EXAG = [0.5, 1, 2, 4] as const;
/** スローで見るときの速さ（実時間に対する割合の逆数） */
export const SLOW = [1, 5, 10, 50, 100] as const;
/** 出力の波形に出す長さ [s] */
export const SPANS = [0.02, 0.2, 2] as const;
/** スペクトラムの横軸の右端 [Hz] */
export const FMAX = [2000, 5000, 10000] as const;
