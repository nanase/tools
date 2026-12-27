/** 画像の破損のページの入力の選択肢 [値, 表示, title] */

/** ファイルの画像の長い辺の上限（3 形式に符号化し直すので小さめに） */
export const MAX_SIDE = 640;

export const SAMPLE_CHOICES = [
  ['photo', '写真風', '滑らかな面の多い画像'],
  ['illust', '島', '斜め上から見た島のミニチュア。16 色の画像'],
  ['soda', 'ソーダ', 'クリームソーダとプリン。16 色の画像'],
  ['screen', '画面', 'ウィンドウの重なるデスクトップ'],
  ['chart', 'テスト画像', '6 段の棚に並べた物。段ごとに適した PNG のフィルタが違う'],
  ['jpeg', '静物', '机の上の静物の画像'],
] as const;

export const PLACE_CHOICES = [
  ['data', 'データ', '画素のデータの中'],
  ['width', '幅', '幅の値の書き換え'],
  ['height', '高さ', '高さの値の書き換え'],
  ['color', '色の情報', 'PNG: IHDR のカラータイプ、JPEG: DQT、GIF: カラーテーブル'],
  ['table', '符号表', 'PNG: Deflate の先頭、JPEG: DHT、GIF: 最小符号長'],
] as const;

export const OP_CHOICES = [
  ['flip', 'ビット反転', '1 ビットの反転'],
  ['set', '書き換え', '1 バイトを乱数へ書き換え'],
  ['del', '削除', '1 バイトの削除'],
  ['ins', '挿入', '1 バイトの挿入'],
  ['cut', '切断', 'その位置から後ろの切り捨て'],
] as const;

export const COUNT_CHOICES = [
  [1, '1 か所'],
  [8, '8 か所'],
  [64, '64 か所'],
] as const;
