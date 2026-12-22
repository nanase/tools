import { mod, P, pl, r1, TAU } from '../draw';

export const loop = 5;

const CX = 60,
  CY = 24,
  R = 22,
  TILT = (11 * Math.PI) / 180,
  SB = Math.sin(TILT),
  CB = Math.cos(TILT);
const pt = (r: number, a: number): [number, number] => [CX + r * R * Math.cos(a), CY + r * R * SB * Math.sin(a)];
/** 半径 r0〜r1（土星の半径が 1）の環の手前か奥の半分 */
const ring = (a: number, b: number, front: boolean): string => {
  const f = front ? 0 : 1,
    arc = (r: number, s: number, g: number): string =>
      `A${r1(r * R)} ${r1(r * R * SB)} 0 0 ${s} ${r1(CX + g * r * R)} ${CY}`;
  return `M${r1(CX - b * R)} ${CY}${arc(b, f, 1)}L${r1(CX + a * R)} ${CY}${arc(a, 1 - f, -1)}Z`;
};
/** 緯度 a から b [°] までの縞のうち見える側 */
const band = (a: number, b: number): string => {
  const edge = (la: number): [number, number][] => {
    const p: [number, number][] = [],
      v = (la * Math.PI) / 180;
    for (let i = 0; i <= 48; i++) {
      const l = -Math.PI + (i / 48) * TAU,
        y = Math.sin(v) * 0.91,
        z = Math.cos(v) * Math.cos(l);
      if (y * SB + z * CB > 0) p.push([CX + R * Math.cos(v) * Math.sin(l), CY - R * (y * CB - z * SB)]);
    }
    return p;
  };
  return `${pl([...edge(a), ...edge(b).reverse()])}Z`;
};
const DARK = band(48, 36) + band(24, 9) + band(-14, -30);
const RINGS = (front: boolean): string =>
  P('fc', ring(1.26, 1.5, front), ' style="opacity:.28"') +
  P('fc', ring(1.53, 1.94, front), ' style="opacity:.75"') +
  P('fc', ring(2.04, 2.27, front), ' style="opacity:.5"');
const BACK = RINGS(false),
  GLOBE =
    `<ellipse class="hd" cx="${CX}" cy="${CY}" rx="${R + 1}" ry="${r1(R * 0.91 + 1)}"/><ellipse class="fa" cx="${CX}" cy="${CY}" rx="${R}" ry="${r1(R * 0.91)}" opacity=".16"/>` +
    P('fc', DARK, ' style="opacity:.3"') +
    P('fa', DARK, ' opacity=".42"') +
    `<ellipse class="c" cx="${CX}" cy="${CY}" rx="${R}" ry="${r1(R * 0.91)}"/>`,
  FRONT = P('hd', ring(1.24, 2.3, true)) + RINGS(true),
  /* 土星の影が奥の環に落ちる所 */
  SHADE = P(
    'pd',
    (
      [
        [1.53, 1.94],
        [2.04, 2.27],
      ] as const
    )
      .map(
        ([a, b]) =>
          `${pl(
            (
              [
                [b, 0.9],
                [b, 1.16 + 0.08 * b],
                [a, 1.16 + 0.08 * a],
                [a, 0.9],
              ] as const
            ).map(([r, x]) => pt(r, -Math.acos(x / r))),
          )}Z`,
      )
      .join(''),
  );

/** 環の上の濃淡の筋（n 本を等しく並べ、1 周の間に m/n 回転） */
const streak = (r: number, n: number, m: number, t: number, front: boolean): string => {
  let d = '';
  for (let i = 0; i < n; i++) {
    const a0 = -((i + mod((m * t) / loop, 1)) * TAU) / n,
      p: [number, number][] = [];
    for (let k = 0; k <= 8; k++) {
      const a = a0 + (k / 8) * 0.42;
      if (Math.sin(a) > 0 === front) p.push(pt(r, a));
    }
    if (p.length > 1) d += pl(p);
  }
  return P('hl', d, ' style="stroke-width:1.2" opacity=".5"');
};

/* 土星: 球の縞と線は木星の図柄（jv.ts）と同じ塗りの重ね方で描く。北を手前に 11° 傾けて見る。環は外から A 環・カッシーニの間隙・B 環・薄い C 環。手前の環は左から右へ回る */
export const art = (t: number): string =>
  `<g transform="rotate(-5 ${CX} ${CY})">${BACK}${streak(1.73, 5, 4, t, false)}${streak(2.15, 5, 3, t, false)}${SHADE}${GLOBE}${FRONT}${streak(1.73, 5, 4, t, true)}${streak(2.15, 5, 3, t, true)}</g>`;
