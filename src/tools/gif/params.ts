/** GIF のページの入力の選択肢 [値, 表示, title] */

/** 減色して符号化する画像の長い辺の上限 */
export const MAX_SIDE = 512;

export const SAMPLE_CHOICES = [
  ['kingfisher', 'カワセミ', '24×24・7 色と透過色。1 符号ずつ追える大きさ'],
  ['rocket', 'ロケット', '16×16・7 色と透過色。符号がいちばん少ない'],
  ['cat', '猫', '24×24・6 色と透過色。1 符号ずつ追える大きさ'],
  ['tartan', 'タータン', '4 色の格子縞の繰り返し。辞書の列が長く育つ'],
  ['knit', '編み物', '7 色の編み目の繰り返し。タータンより辞書の列が短い'],
  ['soft', '写真風', '色が多い。減色と誤差拡散の差が出る'],
] as const;
export type SampleId = (typeof SAMPLE_CHOICES)[number][0];

export const COLOR_CHOICES = [
  [2, '2'],
  [4, '4'],
  [16, '16'],
  [64, '64'],
  [256, '256'],
] as const;

export const DITHER_CHOICES = [
  ['0', 'なし', '最も近い色に置き換える'],
  ['1', '誤差拡散', 'Floyd–Steinberg。階調は滑らかになるが、同じ並びが減る'],
] as const;

/** 工程のタブの項目（処理の順） */
export const CHAPTERS = [
  ['pal', 'パレット'],
  ['il', 'インターレース'],
  ['lzw', 'LZW'],
  ['file', 'ファイル'],
] as const;
