/** 「もしも」の場面と、選べる値 */
import type { Pos } from './radio';

export type If = 'normal' | 'many' | 'slow' | 'hide' | 'same' | 'near';
/** 隣の家の Wi-Fi のチャンネル */
export type Next = 'no' | 'same' | 'near' | 'far';
export type Speed = 's' | 'm' | 'f';

export interface Scene {
  v: If;
  name: string;
  note: string;
  /** 端末の数 */
  n: number;
  next: Next;
  /** はじめの場所から動かす端末 */
  pos?: Readonly<Record<number, Pos>>;
  /** 図の中の説明 */
  say: string;
}
export const SCENES: readonly Scene[] = [
  {
    v: 'normal',
    name: 'ふだんどおり',
    note: '3 台が順番に送る',
    n: 3,
    next: 'no',
    say: '端末はドラッグして動かせます。',
  },
  {
    v: 'many',
    name: '6 台に増えた',
    note: '順番待ちが長くなり、衝突も増える',
    n: 6,
    next: 'no',
    say: '時間を 6 台で分け合ううえに、衝突も増えます。1 台の通信速度は 3 台のときの半分を下回ります。',
  },
  {
    v: 'slow',
    name: '遠くの遅い端末',
    note: '1 台が時間を長く使い、全員が遅くなる',
    n: 3,
    next: 'no',
    pos: { 2: { x: 6.8, y: 12.8 } },
    say: '電波の弱いタブレットは同じ量のデータを送るのに長い時間がかかります。その間はほかの 2 台も待つので、電波が強くても遅くなります。',
  },
  {
    v: 'hide',
    name: '互いに電波が届かない 2 台',
    note: '相手の電波を検知できず、送信が重なる',
    n: 2,
    next: 'no',
    pos: { 0: { x: 3.6, y: 1 }, 1: { x: 2.4, y: 13.1 } },
    say: '2 台は互いの電波が届かないので、空いていると判断して送信し、親機の位置で衝突します。互いに電波が届く 2 台なら 1 台あたり約 15 Mbps です。',
  },
  {
    v: 'same',
    name: '隣と同じチャンネル',
    note: '隣の家とも順番を分け合う',
    n: 3,
    next: 'same',
    say: '隣の家の端末も同じチャンネル（電波の周波数の区分）を使うので、その送信が終わるのを待つ分だけ遅くなります。',
  },
  {
    v: 'near',
    name: '隣と 2 つ違いのチャンネル',
    note: '譲り合えず、電波が干渉する',
    n: 3,
    next: 'near',
    say: '隣の家の電波は内容を読み取れないので、互いに順番を待ちません。雑音を受けた端末は伝送速度を下げるので、同じチャンネルのときより遅くなります。',
  },
];
export const NEXTS: readonly (readonly [Next, string])[] = [
  ['no', 'なし'],
  ['same', '同じ'],
  ['near', '2 つ違い'],
  ['far', '5 つ違い'],
];
/** 自分の家と隣の家のチャンネルの番号 */
export const CH = 6;
export const NEXT_CH: Readonly<Record<Exclude<Next, 'no'>, number>> = { same: 6, near: 8, far: 11 };

export const SPEEDS: readonly (readonly [Speed, string])[] = [
  ['s', 'ゆっくり'],
  ['m', '標準'],
  ['f', '速い'],
];
/** 実際の時間を何倍に延ばして見せるか */
export const SLOW: Readonly<Record<Speed, number>> = { s: 7000, m: 2500, f: 700 };
export const slowText = (v: Speed): string => `時間を ${SLOW[v].toLocaleString('en-US')} 倍に延ばして表示`;
