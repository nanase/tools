/** 間欠泉のモデルを 1 つの条件で動かし、温泉の種類と噴出の間隔を測る（scripts/geyser-regimes.ts と、その値のテストが使う） */
import { Geyser, USUAL } from '../../src/tools/geyser/model';
import { KINDS, type Kind } from '../../src/tools/geyser/range';

const HOUR = 3600;
/** 測る時間の上限 [s] */
const LIMIT = 400 * HOUR;

/** 変わらなくなったかを比べる値。水面・底・中ほど・上の水温 */
const state = (g: Geyser): number[] => [g.level * 20, g.temp[0], g.temp[g.n >> 1], g.temp[g.n - 1]];

/** 種類（KINDS の番号）と、噴出の間隔 [分]。3 回噴くか、変わらなくなるまで続ける */
export function measure(inflow: number, heat: number): [kind: number, gap: number] {
  const g = new Geyser({ ...USUAL, inflow, heat }),
    /* 縦穴が満ちるまでの時間の目安に合わせて、比べる間隔を延ばす */
    every = Math.max(2 * HOUR, 7500 / inflow);
  let next = 10000 / inflow,
    last = state(g),
    same = 0;
  while (g.eruptions.length < 3 && g.t < LIMIT && same < 4) {
    g.step(g.erupting ? 0.5 : 10);
    if (g.t < next) continue;
    next += every;
    const now = state(g);
    same = now.every((v, i) => Math.abs(v - last[i]) < 0.3) ? same + 1 : 0;
    last = now;
  }
  const [, second, third] = g.eruptions,
    kind = ((): Kind => {
      /* 出る水が 4 m³ に満たない噴出と、間隔が 25 時間を超える噴出は、間欠泉に数えない */
      if (third && second.out / 960 > 4 && third.gap < 25 * HOUR) return 'geyser';
      if (third ? heat / inflow > 1.4e6 : g.level > 8.5) return 'steam';
      return inflow < 5 ? 'spouter' : 'pool';
    })();
  return [KINDS.indexOf(kind), kind === 'geyser' ? Math.round(third.gap / 6) / 10 : 0];
}
