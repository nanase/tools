import { ease, P, r1 } from '../draw';

export const loop = 5;

/** 今と 10 万年後の位置。上が北、左が東。並びは柄の先から */
const ST: [number, number, number, number][] = [
  [-24.01, 9.25, -18.15, 11.76],
  [-15.03, 1.15, -21.33, 0.93],
  [-7.34, 0.57, -13.03, 0.41],
  [2.03, -0.94, -3.3, -1.17],
  [16.56, -11.76, 23.89, -12.18],
  [19.8, -2.76, 15.17, -3.16],
  [7.79, 4.51, 2.24, 4.53],
];
/** 進み u の形。ひしゃくの器は薄く塗る */
const dip = (ox: number, u: number, c: string): string => {
  const p = ST.map(([x, y, a, b]) => `${r1(ox + 1.06 * (x + (a - x) * u))} ${r1(24.3 + 1.06 * (y + (b - y) * u))}`),
    f = `f${c}`;
  return (
    P(f, `M${p[3]}L${p[4]}L${p[5]}L${p[6]}Z`, ' style="opacity:.22"') +
    P(c, `M${p.join('L')}L${p[3]}`) +
    p
      .map((q) => `<circle class="${f}" cx="${q.split(' ')[0]}" cy="${q.split(' ')[1]}" r="2.5" style="opacity:1"/>`)
      .join('')
  );
};

/* 固有運動: 左は今の形のまま、右は 10 万年後まで進む。位置は実際の固有運動から計算した値。
   止まっている絵は 10 万年後。0.6 秒待って今へ戻り、また進む */
export function art(t: number): string {
  const w = t % loop,
    u = w < 0.6 ? 1 : w < 1.2 ? 1 - ease((w - 0.6) / 0.6) : ease((w - 1.4) / 3.2);
  return dip(29.5, 0, 'c') + dip(90.3, u, 'a') + P('b', 'M50.5 30.5H60m-4 -4l4 4l-4 4');
}
