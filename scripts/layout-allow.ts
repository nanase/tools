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
    selector: '.how-g>.how-ar',
    pair: '.how .how-b',
    why: '「しくみ」パネル（HowSteps）。端の矢印を、まだスクロールできる側の工程の図に重ねて置く作り（design/page.md の「しくみのパネル」）',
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
    page: 'recorder',
    kind: 'overlap',
    selector: '.rc-bk',
    pair: '.rc-wk',
    why: '鍵盤。黒鍵を白鍵の上に重ねる',
  },
  {
    page: 'recorder',
    kind: 'text-clip',
    selector: '.rc-hole span',
    why: '孔の番号。指に隠れないよう、孔のボタンの上（裏の孔は下）に離して置く',
  },
  {
    page: 'recorder',
    kind: 'frame-overflow',
    selector: '#rc-mark span',
    why: '拡大している所の印の名前。印の上に置く',
  },
  {
    page: 'recorder',
    kind: 'frame-overflow',
    selector: '.rc-zoom canvas',
    why: '歌口の拡大。計算は管の下まで行い、見せるのは上の部分だけにする',
  },
  {
    page: 'route-finding',
    kind: 'text-clip',
    selector: '.rtf-pin b',
    why: '出発点と目的地の名前。印の先が指す交差点を隠さないよう、印のボタンの下に出す',
  },
  {
    page: 'pcm',
    kind: 'overlap',
    selector: '.pcm-dock *',
    pair: ':not(.pcm-dock *)',
    why: '画面の下に留まる試聴。その下を本文の操作が流れる作りで、しくみの手前まで送れば留まるのをやめる',
  },
  {
    page: 'adpcm',
    kind: 'overlap',
    selector: '.pcm-dock *',
    pair: ':not(.pcm-dock *)',
    why: '画面の下に留まる試聴。その下を本文の操作が流れる作りで、しくみの手前まで送れば留まるのをやめる',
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
  {
    page: 'video-compression',
    kind: 'frame-overflow',
    selector: '.vc-scr',
    widths: [412, 559, 560],
    why: '映像。狭い画面では、カードの枠を越えて画面の端まで広げる',
  },
  /* 状態に応じて出す表示。出していない間も場所を取っておくため、visibility: hidden で隠す */
  {
    page: 'colorcode',
    kind: 'invisible',
    selector: '#tcC',
    why: '許容差の色の一覧。許容差の帯を選ぶまで場所だけ取っておく',
  },
  {
    page: 'am-radio',
    kind: 'invisible',
    selector: '#am-r-iu',
    why: '混信との差の単位。混信の局がないときは値を「–」にし、単位は場所だけ取っておく',
  },
  { page: 'fir', kind: 'invisible', selector: '#z-outs', why: '表示の外の零点の数。図の外に零点があるときだけ出す' },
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
    page: 'ping-traceroute',
    kind: 'invisible',
    selector: '.pg-off',
    why: '端末のまだ出ていない文字。出たときに行が動かないように場所だけ取っておく',
  },
  {
    page: 'route-finding',
    kind: 'invisible',
    selector: '#rtf-key-goal',
    why: '凡例の「目的地の側」。双方向探索のときだけ出し、ほかの探し方では場所だけ取っておく',
  },
  {
    page: 'scales',
    kind: 'invisible',
    selector: '.wsc-abouts > div:not(.on)',
    why: '選んでいない音階の説明。音階を替えても高さが変わらないように場所だけ取っておく',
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
  { page: 'tide', kind: 'invisible', selector: '#p-ar', why: '月の引力中心との差の選択。選べる表示のときだけ出す' },
  { page: 'wavelet-denoise', kind: 'invisible', selector: '#ab-busy', why: '計算中の表示。計算している間だけ出す' },
  /* 前からある崩れ。直したら項目を消す */
];
