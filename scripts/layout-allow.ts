/**
 * bun run layout の許可リスト。意図したはみ出し・重なりなどを、ページとセレクタで外す。
 * selector は崩れを出した要素（重なりでは 2 つのどちらか）に Element.matches で合わせる。重なりでは pair で相手も絞れる。
 * kind を省くと、どの種類にも合う。widths を省くと、どの幅にも合う。why には、なぜ外すかを書く。
 * 前からある崩れ（直す前提で外しておくもの）には existing: true を付け、直したら項目を消す
 */
import type { Kind } from './layout-page';

export interface Allow {
  /** ページ名。'*' はどのページにも合う */
  page: string;
  kind?: Kind;
  selector: string;
  /** 重なりの相手のセレクタ */
  pair?: string;
  /** 合わせる幅 [px] */
  widths?: number[];
  why: string;
  /** 前からある崩れ。意図した作りではない */
  existing?: true;
}

export const ALLOW: Allow[] = [
  {
    page: '*',
    kind: 'overlap',
    selector: '.thm .thm-sys',
    pair: '.thm .thm-sw',
    why: '配色の切り替え。つまみ（.thm-sw）が「端末に合わせる」の右の余白に重なる作り',
  },
  {
    page: '*',
    kind: 'overlap',
    selector: '.clps>.pha button',
    pair: '.clps>summary',
    why: '畳める枠の見出し（summary）の右端に、戻すボタンなどを重ねて置く作り',
  },
  {
    page: '*',
    kind: 'overlap',
    selector: '.kk.b',
    pair: '.kk.w',
    why: '鍵盤（OctaveKeyboard）。黒鍵を白鍵の上に重ねる',
  },
  {
    page: 'temperament',
    kind: 'overlap',
    selector: '#kb button.b',
    pair: '#kb button.w',
    why: '鍵盤。黒鍵を白鍵の上に重ねる',
  },
  {
    page: 'temperament',
    kind: 'frame-overflow',
    selector: '#kb .dv',
    why: '鍵盤の音のずれの数値。黒鍵では鍵の幅をわずかに超える',
  },
  {
    page: 'image-corruption',
    kind: 'frame-overflow',
    selector: '.ic-mark',
    why: '壊した位置の印。チャンクの境目に重ねて置く',
  },
  {
    page: 'png',
    kind: 'text-clip',
    selector: '#strip span',
    why: 'チャンクの並び。幅はバイト数に比例させ、入らない名前は切る',
  },
  {
    page: 'png',
    kind: 'text-clip',
    selector: '#lad .tk',
    why: '圧縮の手順の升。幅は長さに比例させ、入らない説明は切る',
  },
  { page: 'shading', kind: 'frame-overflow', selector: '.sh-t u', why: '基準の目盛り。バーの上下へ 2 px 出す' },
  /* 状態に応じて出す表示。出していない間も場所を取っておくため、visibility: hidden で隠す */
  {
    page: 'colorcode',
    kind: 'invisible',
    selector: '#tcC',
    why: '許容差の色の一覧。許容差の帯を選ぶまで場所だけ取っておく',
  },
  { page: 'fm-synth', kind: 'invisible', selector: '#w-norm', why: '音量の正規化の表示。正規化が効いたときだけ出す' },
  {
    page: 'gif',
    kind: 'invisible',
    selector: '#ch-next',
    why: '「次の工程」のボタン。最後の工程では場所だけ取っておく',
  },
  {
    page: 'passive-combination',
    kind: 'invisible',
    selector: '#runBtn',
    why: '探索し直すボタン。条件を変えたときだけ出す',
  },
  {
    page: 'pendulum',
    kind: 'invisible',
    selector: '#st-hit',
    why: 'レールの端の知らせ。台車が端に当たったときだけ出す',
  },
  { page: 'pid', kind: 'invisible', selector: '#rv-pl, #rv-pr', why: '外乱を加えるボタン。動かしている間だけ出す' },
  {
    page: 'pid',
    kind: 'invisible',
    selector: '#rv-dv, #rv-out',
    why: '発散・画面の外の知らせ。そうなったときだけ出す',
  },
  {
    page: 'state-machine',
    kind: 'invisible',
    selector: '#sm-nc',
    why: '「変化なし」の表示。入力で状態が変わらなかったときだけ出す',
  },
  {
    page: 'temperament',
    kind: 'invisible',
    selector: '#lg-e',
    why: '2 次のうなりの凡例。図に 2 次のうなりがあるときだけ出す',
  },
  { page: 'temperament', kind: 'invisible', selector: '#s-now', why: '鳴っている音律の表示。鳴らしている間だけ出す' },
  { page: 'tide', kind: 'invisible', selector: '#p-ar', why: '月の引力中心との差の選択。選べる表示のときだけ出す' },
  { page: 'wavelet-denoise', kind: 'invisible', selector: '#ab-busy', why: '計算中の表示。計算している間だけ出す' },
  /* 前からある崩れ。直したら項目を消す */
  {
    page: '*',
    kind: 'invisible',
    selector: '.sbar>:last-child',
    widths: [412],
    why: '図の上のステータスの行で、最後の表示が幅 0 まで縮んで消える',
    existing: true,
  },
  {
    page: 'jjy-decoder',
    kind: 'invisible',
    selector: '.sbar>:last-child',
    widths: [1000, 1280],
    why: '図の上のステータスの行で、最後の表示が幅 0 まで縮んで消える',
    existing: true,
  },
  {
    page: 'noise',
    kind: 'invisible',
    selector: '.sbar>:last-child',
    widths: [1000],
    why: '図の上のステータスの行で、最後の表示が幅 0 まで縮んで消える',
    existing: true,
  },
  {
    page: 'oscilloscope',
    kind: 'invisible',
    selector: '.sbar>:last-child',
    widths: [1000],
    why: '図の上のステータスの行で、最後の表示が幅 0 まで縮んで消える',
    existing: true,
  },
  {
    page: 'pendulum',
    kind: 'invisible',
    selector: '.sbar>:last-child',
    widths: [1000],
    why: '図の上のステータスの行で、最後の表示が幅 0 まで縮んで消える',
    existing: true,
  },
  {
    page: 'kalman',
    kind: 'page-overflow',
    selector: '#subst math',
    widths: [412],
    why: '理論の節の数式が横にはみ出す',
    existing: true,
  },
  {
    page: 'timer555',
    kind: 'page-overflow',
    selector: '.thy-body math',
    widths: [412],
    why: '理論の節の数式が横にはみ出す',
    existing: true,
  },
  {
    page: 'engine',
    kind: 'text-clip',
    selector: '#p-pr .seg button',
    widths: [412],
    why: '区切りボタンの文字（±5 kPa）が切れる',
    existing: true,
  },
  {
    page: 'fm-synthesizer',
    kind: 'text-clip',
    selector: '#p-dst .seg button:nth-of-type(-n+2)',
    widths: [412],
    why: '区切りボタンの文字（チャンネルと同じ番号）が切れる',
    existing: true,
  },
  {
    page: 'logic-gates',
    kind: 'text-clip',
    selector: '#p-wave .seg button:nth-of-type(3)',
    widths: [412],
    why: '区切りボタンの文字（塗りつぶし）が切れる',
    existing: true,
  },
  {
    page: 'moon',
    kind: 'text-clip',
    selector: '#p-sp .seg button:nth-of-type(n+2)',
    widths: [412],
    why: '区切りボタンの文字（×600 など）が切れる',
    existing: true,
  },
  {
    page: 'biquad',
    kind: 'text-clip',
    selector: '#o-sum',
    widths: [1000],
    why: 'インパルス応答の総和の数値が切れる',
    existing: true,
  },
  {
    page: 'focusing-mask',
    kind: 'text-clip',
    selector: '#o-mv .u',
    widths: [412],
    why: '光条のずれの単位が切れる',
    existing: true,
  },
  {
    page: 'pendulum',
    kind: 'text-clip',
    selector: '#o-cl, #o-cl *',
    why: '閉ループの極の一覧が状態 b で切れる',
    existing: true,
  },
  {
    page: 'solar-eclipse',
    kind: 'frame-overflow',
    selector: '#slabs .slab',
    why: '地図の年の札が地図の上端で切れる',
    existing: true,
  },
];
