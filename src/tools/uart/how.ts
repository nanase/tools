/** 「UART のしくみ」の工程。図は how-parts.ts、動きは style.css の uar-k-* */
import type { HowStep } from '@lib/ui/how';
import { driftFig, orderFig, parityFig, resyncFig, startFig, stopFig, voteFig, wiresFig } from './how-parts';

/** 押すと動く。anim は動きの 1 周の秒数 */
export const HOW: readonly HowStep[] = [
  { h: '3 本の線', fig: wiresFig(), anim: 4, p: '送る側の TX を受け取る側の RX につなぎ、GND を共通にします。' },
  {
    h: 'スタートビット',
    fig: startFig(),
    anim: 4,
    p: '待機中の線は High で、Low に変わると受信側の時計が動き始めます。',
  },
  { h: '下のビットから', fig: orderFig(), anim: 4.5, p: '文字を 8 ビットの数で表し、下のビットから順に線へ出します。' },
  {
    h: 'ストップビット',
    fig: stopFig(),
    anim: 4,
    p: '最後に線を High に戻し、次のスタートビットに備えます。',
  },
  {
    h: '3 回の読み取り',
    fig: voteFig(),
    anim: 4,
    p: '1 ビットの時間を 16 に刻み、真ん中の 3 回の多数決で値を決めます。',
  },
  {
    h: '時計のずれ',
    fig: driftFig(),
    anim: 4.5,
    p: '受信側の速さが違うと、読み取る位置は後のビットほど大きくずれます。',
  },
  {
    h: '文字ごとの合わせ直し',
    fig: resyncFig(),
    anim: 4.5,
    p: 'スタートビットのたびに時計を合わせるので、ずれは次の文字に残りません。',
  },
  {
    h: 'パリティ',
    fig: parityFig(),
    anim: 4,
    p: '1 の数を偶数か奇数にそろえるビットを足すと、1 ビットの誤りを見つけられます。',
  },
];
