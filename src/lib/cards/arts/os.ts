import { mod, P, pl, r1, TAU } from '../draw';

export const loop = 6;

/* CH1（横）は 1 周に 2 回、CH2（縦）は 3 回振れる。同じ時刻の 2 つの値を横と縦に取った点が右の図形をなぞる。
   CH1 の位相をゆっくり 1 周ずらすので、図形は開いたり重なったりする。点は 6 秒で 2 周する */
const X = (q: number, p: number): number => Math.sin(2 * q + p),
  Y = (q: number): number => Math.sin(3 * q);
export function art(t: number): string {
  const p = (TAU * t) / loop,
    q = TAU * mod((2 * t) / loop + 0.3, 1),
    w1: [number, number][] = [],
    w2: [number, number][] = [],
    li: [number, number][] = [];
  for (let i = 0; i <= 48; i++) {
    const a = (TAU * i) / 48;
    w1.push([4 + (42 * i) / 48, 13 - 8.4 * X(a, p)]);
    w2.push([4 + (42 * i) / 48, 35 - 8.4 * Y(a)]);
  }
  for (let i = 0; i < 96; i++) li.push([87 + 28 * X((TAU * i) / 96, p), 24 - 19 * Y((TAU * i) / 96)]);
  const wx = r1(4 + (42 * q) / TAU),
    y1 = r1(13 - 8.4 * X(q, p)),
    y2 = r1(35 - 8.4 * Y(q)),
    fx_ = r1(87 + 28 * X(q, p)),
    fy = r1(24 - 19 * Y(q));
  const dot = (c: string, x: number, y: number, r: number): string =>
    `<circle class="hd" cx="${x}" cy="${y}" r="${r + 1}"/><circle class="${c}" cx="${x}" cy="${y}" r="${r}"/>`;
  return (
    P('c t', `M4 13H46M4 35H46M59 24H115M87 5V43M${wx} 4V44`, ' opacity=".4"') +
    P('b', pl(w1)) +
    P('b', pl(w2)) +
    P('c', 'M50 20.5L53.5 24L50 27.5') +
    P('a', `${pl(li)}Z`) +
    dot('fb', wx, y1, 2.2) +
    dot('fb', wx, y2, 2.2) +
    dot('ka', fx_, fy, 2.6)
  );
}
