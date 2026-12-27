/** 画像の最適化のページの入力の定義（PSNR の下限）と選択肢 */
import type { ParamDef } from '@lib/ui/param-def';

/** PSNR の下限 [dB]（0.5 dB 刻み） */
export const LIMIT: ParamDef = {
  k: 'lim',
  nm: 'PSNR',
  sym: '',
  name: 'PSNR の下限',
  sub: '元の画像との差の小ささ。これ以上の候補のうち、ファイルが最も小さいものを選ぶ。可逆の PNG は ∞',
  unit: 'dB',
  min: 20,
  max: 60,
  v: 40,
  ph: '例 40',
  lin: { step: 0.5, big: 5 },
  notation: 'plain',
  sig: 3,
  inputmode: 'decimal',
  bad: '数値を入力してください（例: 40）。',
  fix: (v) => {
    const c = Math.min(60, Math.max(20, v)),
      w = Math.round(c * 2) / 2;
    return [w, c === v ? '' : `${String(v)} dB は範囲外のため${w === 60 ? '上限' : '下限'} ${w} dB にしました。`];
  },
  pre: [
    [30, '30'],
    [35, '35'],
    [40, '40'],
    [45, '45'],
    [50, '50'],
  ],
};

/** 探す形式 [値, 表示, title] */
export const FORMATS = [
  ['auto', '自動', 'JPEG・PNG・WebP のすべてから探す'],
  ['jpeg', 'JPEG', 'JPEG だけから探す'],
  ['png', 'PNG', 'PNG だけから探す'],
  ['webp', 'WebP', 'WebP だけから探す（書き出せるブラウザだけ）'],
] as const;
export type FormatSel = (typeof FORMATS)[number][0];

/** 減色した PNG を候補に入れるか */
export const QUANTS = [
  ['on', '使う', '色を 256 色以下に減らした PNG も候補にする'],
  ['off', '使わない', 'PNG の候補は元の色のまま（可逆）だけにする'],
] as const;

/** 透明な所を塗る色（透明を扱えない JPEG と、PSNR を測るとき） */
export const BGS = [
  ['white', '白', '透明な所を白で塗る'],
  ['black', '黒', '透明な所を黒で塗る'],
] as const;
export type Bg = (typeof BGS)[number][0];

/** PSNR を測る色 */
export const KINDS = [
  ['rgb', 'RGB', 'R・G・B の 3 チャンネルの差で計算する'],
  ['y', 'Y', '明るさ（JFIF の Y）の差だけで計算する'],
] as const;
export type Kind = (typeof KINDS)[number][0];

/** 画像の表示 */
export const VIEWS = [
  ['opt', '最適化後', '選んだ候補をブラウザで復号した画像'],
  ['org', '元', '元の画像'],
  ['diff', '差', '最適化後と元の差（灰色が差 0）'],
] as const;

/** 差の強調 */
export const GAINS = [1, 4, 16] as const;
/** 拡大する範囲 [画素] */
export const ZOOMS = [16, 32, 64] as const;

/** 扱える画素の数の上限。これを超える画像は読み込まない（縮小すると元と比べられないため） */
export const MAX_PIXELS = 4096 * 4096;
