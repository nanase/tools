import { fx, mod, P, r1 } from '../draw';

export const loop = 4;

/* 音声の破損: 上がファイルのデータ、下が戻した音。壊した所から、次の区切りまで音が崩れる */
const X0 = 4,
  X1 = 116,
  WALL = [22, 60, 98],
  f = (x: number): number => 34 - 7 * Math.sin(x * 0.33) - 3.2 * Math.sin(x * 0.79 + 1);
export function art(t: number): string {
  const u = mod(t / loop + 0.2, 1),
    x = 25 + u * 70,
    end = WALL.find((w) => w > x + 0.5) ?? X1,
    g = (q: number): number => f(q) - 7 + 5 * Math.sin(q * 1.9);
  return (
    P('fb', `M${X0} 4H${X1}V12H${X0}Z`, ' opacity=".3"') +
    P('fc', WALL.map((w) => `M${w} 4h3v8h-3Z`).join('')) +
    P('c d t', WALL.map((w) => `M${w} 16V46`).join('')) +
    P('ka', `M${r1(x)} 12H${r1(x + 3)}L${end} 19V46H${r1(x)}Z`, ' opacity=".2"') +
    P('b', fx(f, X0, x, 40)) +
    P('b', fx(f, end, X1, 40)) +
    P('kr', fx(g, x, end, 60)) +
    P('ka', `M${r1(x - 0.5)} 2h4v12h-4Z`)
  );
}
