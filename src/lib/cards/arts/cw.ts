import { gbDot, mod, P, r1 } from '../draw';

/* 火口の断面: 綿から上がるベンジン（黄）と酸素（赤）が触媒で結び付き、水（青）と二酸化炭素（灰）になって上の孔から出る */
export const loop = 3;

/** 触媒のガラス繊維。上端は平らにして、炎に見えないようにする */
const FIBER = Array.from(
  { length: 11 },
  (_, i) => `M${r1(43 + i * 3.2)} ${i % 2 ? 26.5 : 28}q1.500 ${i % 3 ? 2.5 : -1.5} 2.400 ${i % 2 ? 3.5 : 2}`,
).join('');

/** 出入りで薄れる粒の濃さ */
const fade = (u: number): number => r1(Math.min(1, u * 6, (1 - u) * 5));
const dot = (c: string, x: number, y: number, r: number, u: number): string =>
  `<g opacity="${fade(u)}">${gbDot(c, x, y, r)}</g>`;

export function art(t: number): string {
  const v = mod(t, loop) / loop;
  let s =
    `<g opacity=".3">${P('fa', 'M20 48V45Q20 42.500 27 41.500L42 40H78L93 41.500Q100 42.500 100 45V48Z')}</g>` +
    P('c', 'M12 48V19Q12 7 25 4.500M35 3H48M58 3H62M72 3H85M95 4.500Q108 7 108 19V48') +
    P(
      'c',
      'M20 48V45Q20 42.500 27 41.500L36 40.500V24Q36 20 40.500 19.500M100 48V45Q100 42.500 93 41.500L84 40.500V24Q84 20 79.500 19.500M43 40V35M77 40V35',
    ) +
    P('ka', 'M43 25H77Q79.500 25 79.500 27.500V32.500H40.500V27.500Q40.500 25 43 25Z') +
    P('c t', FIBER);
  for (let i = 0; i < 3; i++) {
    const u = mod(v + i / 3, 1);
    s += dot('fa', [50, 69, 60][i] + 1.5 * Math.sin(6 * u + i), 45 - 10 * u, 2.1, u);
  }
  for (let i = 0; i < 2; i++) {
    const u = mod(v + i * 0.5 + 0.2, 1),
      d = i % 2 ? 1 : -1,
      a = Math.min(1, u / 0.7),
      /* 火口の上の開いた所まで横に進み、触媒へ降りる */
      x = 60 + d * (41 - 27 * a),
      y = 14 + 9 * Math.max(0, (u - 0.5) / 0.5) ** 1.5;
    s += `<g opacity="${fade(u)}">${gbDot('fr', x - 2, y, 2.3)}${gbDot('fr', x + 2, y, 2.3)}</g>`;
  }
  for (let i = 0; i < 4; i++) {
    const u = mod(v + i / 4 + 0.12, 1),
      to = [53, 67, 53, 67][i],
      k = Math.min(1, u / 0.75);
    s += dot(i % 2 ? 'fb' : 'fc', 60 + (to - 60) * (0.3 + 0.7 * k), 22 - 22 * u, 2.3, u);
  }
  return s;
}
