import { mod, P, r1, TAU } from '../draw';

export const loop = 2;

/* スピーカ: 斜め前から見た木の箱。コーンが前後に動き、音が右へ広がる */
const oval = (c: string, x: number, y: number, r: number, ex = ''): string =>
  `<ellipse class="${c}" cx="${r1(x)}" cy="${y}" rx="${r1(r * 0.86)}" ry="${r}"${ex}/>`;
export function art(t: number): string {
  const m = Math.sin((TAU * t) / loop + 0.6),
    X = 57.5;
  return (
    P('w1', 'M22 8L40 2.5V46L22 40Z') +
    P('fc', 'M40 2.5L74 5V43.5L40 46Z', ' opacity=".38"') +
    P('c t', 'M26.5 7V41.2M31 5.5V42.8M35.5 4V44.5', ' opacity=".35"') +
    P('c', 'M22 8L40 2.5L74 5V43.5L40 46L22 40ZM40 2.5V46') +
    oval('fs', X, 11.3, 4.4) +
    oval('fc', X, 11.3, 1.8) +
    oval('hd', X, 29, 12) +
    oval('c', X, 29, 12) +
    oval('fc', X + m * 0.4, 29, 9.2, ' opacity=".6"') +
    oval('hd', X - 0.9 + m, 29, 4) +
    oval('fc', X - 0.9 + m, 29, 3) +
    [0, 1, 2]
      .map((n) => {
        const u = mod(t / loop + n / 3 + 0.2, 1),
          r = 24 + 30 * u,
          x = r1(57 + r * Math.cos(0.52)),
          y = r * Math.sin(0.52);
        return P(
          'a',
          `M${x} ${r1(27 - y * 0.86)}A${r1(r)} ${r1(r)} 0 0 1 ${x} ${r1(27 + y * 0.72)}`,
          ` opacity="${r1(Math.min(1, 4 * u, 3 * (1 - u)))}"`,
        );
      })
      .join('')
  );
}
