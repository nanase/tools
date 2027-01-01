/** 「しくみ」の工程。図は how-parts.ts、動きは style.css の owr-k-* */
import type { HowStep } from '@lib/ui/how';
import { andFig, chargeFig, readFig, romFig, strongFig, writeFig } from './how-parts';

/** 押すと動く。anim は動きの 1 周の秒数 */
export const HOW: readonly HowStep[] = [
  {
    h: '寄生電源',
    fig: chargeFig(),
    anim: 4.5,
    p: 'データ線が High の間にコンデンサへ充電し、Low の間はその電力で動きます。',
  },
  {
    h: '0 と 1 の送信',
    fig: writeFig(),
    anim: 4,
    p: 'センサは Low になってから約 30 µs 後の電圧を読み取り、0 と 1 を区別します。',
  },
  {
    h: '温度の受信',
    fig: readFig(),
    anim: 4,
    p: 'マイコンが 1 ビットごとに短く Low にし、センサは 0 のときだけ Low を保ちます。',
  },
  {
    h: 'ROM コード',
    fig: romFig(),
    anim: 4,
    p: 'マイコンが ROM コードを送信すると、一致したセンサだけが次の命令に応答します。',
  },
  {
    h: '2 台の同時送信',
    fig: andFig(),
    anim: 4.5,
    p: '1 台でも 0 を送信するとデータ線は Low になり、もう 1 台の 1 は読み取れません。',
  },
  {
    h: '強いプルアップ',
    fig: strongFig(),
    anim: 4,
    p: '温度の測定中は抵抗を通さずに 5 V へ接続し、測定に必要な電流を供給します。',
  },
];
