import { ease, mod, P, r1 } from '../draw';

/* 経路探索（川と橋のある街で、出発点から目的地まで道が延びる。目的地へまっすぐ向かえず、橋を通って回る） */
export const loop = 5;
/** 止まっている絵に選んだ時刻 [s]。道が目的地に着いている */
const T0 = 4;
/** 道が目的地まで伸びる時間 [s] と、目的地のピンが跳ねる間 */
const GO = 2.8;
const HOP = [2.7, 3.3] as const;
const START = [20, 34] as const;
const GOAL = [98, 17] as const;
const WAY: readonly (readonly [number, number])[] = [START, [20, 40], [84, 40], [84, 26], [98, 26], GOAL];
const LEN = WAY.slice(1).map(([x, y], i) => Math.abs(x - WAY[i][0]) + Math.abs(y - WAY[i][1]));
const ALL = LEN.reduce((a, b) => a + b, 0);

/** 出発点から長さ s までの道 */
function way(s: number): string {
  let d = `M${START}`,
    left = s;
  for (let i = 0; i < LEN.length && left > 0; i++) {
    const u = Math.min(1, left / LEN[i]),
      [x0, y0] = WAY[i],
      [x1, y1] = WAY[i + 1];
    d += `L${r1(x0 + (x1 - x0) * u)} ${r1(y0 + (y1 - y0) * u)}`;
    left -= LEN[i];
  }
  return d;
}
/** 先が (x, y) を指すピン。まわりを背景色で縁取る */
function pin(fill: string, [x, y]: readonly [number, number], up: number): string {
  const d = `M${x} ${r1(y - up)}c-3-5-6-7-6-11a6 6 0 1 1 12 0c0 4-3 6-6 11z`;
  return `${P('hl', d)}${P(fill, d)}<circle class="hd" cx="${x}" cy="${r1(y - 11 - up)}" r="2.1"/>`;
}

export function art(t: number): string {
  const p = mod(t + T0, loop),
    u = (p - HOP[0]) / (HOP[1] - HOP[0]),
    up = u > 0 && u < 1 ? Math.sin(u * Math.PI) * 4 : 0;
  return (
    P(
      'c t',
      'M4 12H50M4 26H52M4 40H52M68 40H116M68 26H116M72 12H116M12 3V46M28 3V46M44 3V46M84 3V46M98 3V46M111 3V46',
      ' opacity=".6"',
    ) +
    P('c', 'M58 1C52 12 66 22 60 33S57 44 58 47', ' style="stroke-width:11;opacity:.2;stroke-linecap:butt"') +
    P('hl', 'M52 40H68') +
    P('c', 'M50 37.4H70M50 42.6H70') +
    P('b w', way(ease(p / GO) * ALL), ' style="stroke-linecap:round"') +
    pin('fb', START, 0) +
    pin('fa', GOAL, up)
  );
}
