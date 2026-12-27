/** 点灯までの順番ごとの説明と、計算結果に出す値 */
import type { Phase, Run } from './circuit';
import { level } from './light';
import { WEARS, type Wear } from './wear';

const SAY: Record<Phase, string> = {
  glow: '点灯管の中で小さな放電が起き、その熱でバイメタル（熱で曲がる金属の板）が曲がる',
  heat: '接点が閉じて電流が流れ、両端の電極が熱くなる。点灯管の放電は止まり、バイメタルが冷えて元の形へ戻っていく',
  kick: 'バイメタルが戻って接点が開いた瞬間に、安定器が約 800 V の電圧を発生させる',
  run: '管の中で放電が続き、紫外線が蛍光体を光らせる',
  open: '左の電極が切れて電流が流れない。点灯管も光らない',
};
const OLD = '電極に塗ったエミッタ（電子を出す物質）が減っている。飛び散った分が管の両端に付いて黒ずむ';
/** 段が短い間隔で入れ替わるので、点滅の間は 1 つの説明を出し続ける */
const FLICKER = '点いても左の電極から電子が出にくいのですぐに消え、点灯管が働いて点灯をやり直す';
const UNCOATED = '蛍光体がないので紫外線はガラスに吸われて熱になり、放電の青白い光だけがわずかに見える';
/** phase は電源を切っている間 null */
export function explain(wear: Wear, phase: Phase | null, coat: boolean, flickers = false): string {
  if (!phase) return '電源を入れると点灯が始まる';
  if (flickers) return FLICKER;
  if (phase !== 'run') return SAY[phase];
  return wear === 'old' ? OLD : coat ? SAY.run : UNCOATED;
}
/** いちばん長い説明。画面で高さを先に取るのに使う */
export const LONGEST = SAY.heat;

export interface Reading {
  bright: string;
  amps: string;
  volts: string;
}
export interface Setting {
  wear: Wear;
  temp: number;
  coat: boolean;
}
/** 計算結果の表示。点くまでの値は、その段の目安 */
export function reading(run: Run, phase: Phase | null, { wear, temp, coat }: Setting): Reading {
  switch (phase) {
    case null:
      return { bright: '0', amps: '0 A', volts: '0 V' };
    case 'open':
      return { bright: '0', amps: '0 A', volts: '100 V' };
    case 'glow':
      return { bright: '0', amps: '約 0.02 A', volts: '100 V' };
    case 'heat':
      return { bright: '0', amps: '0.54 A', volts: '約 15 V' };
    case 'kick':
      return { bright: '0', amps: '約 0.35 A', volts: `最大 約 ${Math.round(run.peak / 100) * 100} V` };
    case 'run':
      return {
        bright: String(Math.round(level(temp, coat, WEARS[wear].light))),
        amps: `${run.amps.toFixed(2)} A`,
        volts: `${Math.round(run.volts)} V`,
      };
  }
}
