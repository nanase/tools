/** フォーカシングマスクのページの表示の文言と書式: 計算結果の値・グラフの凡例・マスクの説明・拡大の倍率 */

import type { MaskKind } from './mask';
import { sig } from './params';

/** 計算結果の値（末尾の 0 を残す）と単位 */
export const rv = (s: string, u: string) => `${s}<span class="u">${u}</span>`;
export const DASH = '—';
/** 有効数字 3 桁、符号つき */
export const sg3 = (v: number) => (v > 0 ? '+' : '') + sig(v, 3, true);
/** グラフの CH1 の凡例（マスクごと。空ならその凡例を隠す） */
export const GP_L1: Record<MaskKind, string> = {
  none: '',
  bahtinov: 'CH1 中央の光条のずれ e（µm）',
  tri: 'CH1 3 組の光条のずれ（µm、実線・破線・点線）',
  carey: 'CH1 2 つの X の間隔（µm）',
  hartmann: 'CH1 穴の像の間隔（µm）',
  scheiner: 'CH1 穴の像の間隔（µm）',
  jwst: '',
  image: '',
};
/** マスクの説明（正面の図の横）。画像のマスクだけ、画像を選んだかで変わる */
const MASK_NOTE: Record<MaskKind, string> = {
  none: '<b>マスクなし</b>。星像の大きさだけが手がかりで、ピントの手前と奥で同じ形になります。',
  bahtinov:
    '<b>バーティノフマスク</b>（P. Bahtinov、2005）。半円の格子が中央の光条を、四分円 2 つの格子が X 字の光条を作ります。ピントが合うと中央の光条が X の交点を通ります。',
  tri: '<b>トライ・バーティノフマスク</b>（C. Y. Tan、2016）。120° ずつの扇 3 つにバーティノフの模様を置きます。光軸がずれていると 3 組が同時には合いません。',
  carey:
    '<b>キャリー・マスク</b>（2009）。四分円 4 つの斜めの格子が、開きの違う 2 つの X 字の光条を作ります。ピントが合うと 2 つの X が対称に重なります。',
  hartmann:
    '<b>ハルトマンマスク</b>。3 つの穴の像が、ピントが合うと 1 つに重なります。三角形の向きで手前か奥かが分かります。',
  scheiner: '<b>シャイナーの円板</b>（C. Scheiner、1619）。2 つの穴の像が、ピントが合うと 1 つに重なります。',
  jwst: '<b>JWST の主鏡</b>。六角形 18 枚の鏡の縁が 6 本の大きな光条を、副鏡の縦の支柱が横の細い光条を作ります。口径は外接円の径です。',
  image: '<b>画像のマスク</b>。白（または黒）の所が光を通します。',
};
const IMAGE_HINT =
  '<b>画像のマスク</b>。画像を選ぶか、左の円にドロップしてください。白（または黒）の所が光を通します。';
export const maskNote = (kind: MaskKind, hasImage: boolean): string =>
  kind === 'image' && !hasImage ? IMAGE_HINT : MASK_NOTE[kind];
/** 説明の候補すべて（高さを測るときに、どの説明が高くなっても収まるようにする） */
export const allMaskNotes = (): string[] => [...Object.values(MASK_NOTE), IMAGE_HINT];
/** 説明の欄の data-ph に置く見本。いちばん長い説明（タグを除いた文字）。読み込み前の高さを仮に取る。測り直しは panels.ts の reserveHeight */
export const longestMaskNote = (): string =>
  allMaskNotes()
    .map((t) => t.replace(/<[^>]+>/g, ''))
    .reduce((a, b) => (b.length > a.length ? b : a));
/** 拡大の倍率の表示（1 未満は有効数字 2 桁） */
export const zoomText = (z: number) => (z < 1 ? sig(z, 2) : z < 10 ? z.toFixed(1) : z.toFixed(0));
