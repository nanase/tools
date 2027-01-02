/** 図の下に表示する数値 */
import { commaJa } from '@lib/num/format';
import { visible } from './light';
import type { State } from './state';

/** これより低い温度では、光の割合を表示しない [K] */
const DIM = 700;

export interface Readout {
  volt: string;
  temp: string;
  lumen: string;
  power: string;
  vis: string;
  ir: string;
  /** 可視光の割合 [%]。光らないときは 0 */
  share: number;
}
export const voltText = (kind: State['kind'], v: number): string =>
  `${kind === 'home' ? Math.round(v) : v.toFixed(1)} V`;
/** 小さい値ほど細かく書く */
const fine = (v: number): string =>
  v < 0.005 ? '0' : v < 1 ? v.toFixed(2) : v < 10 ? v.toFixed(1) : commaJa(Math.round(v));

export function readout(st: State): Readout {
  const { F, volt, kind } = st;
  const p = volt * F.i;
  const on = F.mid > DIM;
  const vis = visible(F.mid) * 100;
  return {
    volt: voltText(kind, volt),
    temp: `${commaJa(Math.round((F.mid - 273) / 10) * 10)} ℃`,
    lumen: `${fine(F.budget().lm)} lm`,
    power: `${p < 10 ? p.toFixed(2) : Math.round(p)} W`,
    vis: on ? `${vis < 0.1 ? '0' : vis.toFixed(1)} %` : '—',
    ir: on ? `${(100 - vis).toFixed(1)} %` : '—',
    share: on ? vis : 0,
  };
}
