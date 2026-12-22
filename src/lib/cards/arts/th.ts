import { mod, P, r1 } from '../draw';

export const loop = 4;

/* 雷鳴: 雲から地面へ落ちた稲妻と、離れた家。窓は光と同時に照り、音の波面はあとから地面に沿って進む。
   止まっている絵は、光った直後に波面が稲妻を離れたところ */
const BOLT = 'M33 17L24 29.5H30.5L25.5 43L39.5 26H32.5L38.5 17Z',
  CX = 31,
  CY = 33,
  GY = 43.5;
const arc = (R: number, dir: number): string => {
  /* 下の端は地面、上の端は上向き 38° まで */
  const lo = Math.asin(Math.min(1, (GY - 1.2 - CY) / R)),
    up = 0.66;
  const e = (a: number): string => `${r1(CX + dir * R * Math.cos(a))} ${r1(CY + R * Math.sin(a))}`;
  return `M${e(-up)}A${r1(R)} ${r1(R)} 0 0 ${dir > 0 ? 1 : 0} ${e(lo)}`;
};
export function art(t: number): string {
  const u = mod(t + 1.15, loop),
    lit = u < 1.3 ? 1 : Math.max(0, 1 - (u - 1.3) / 0.5),
    /* 次の稲妻の直前に波面は枠の外へ消える */
    R = 24 * u,
    hit = R > 62 && R < 84 ? 0.7 * Math.sin(u * 60) * (1 - (R - 62) / 22) : 0;
  let s = '';
  for (let k = 0; k < 3; k++) {
    const r = R - 6.5 * k;
    if (r < 12 || r > 82) continue;
    const o = r1(Math.min(1, (r - 12) / 3 + 0.3) * (1 - k * 0.22) * Math.min(1, (82 - r) / 12));
    s += P('b', arc(r, 1), ` opacity="${o}"`);
    if (r < 25) s += P('b', arc(r, -1), ` opacity="${r1(o * Math.min(1, (25 - r) / 4))}"`);
  }
  s += P('c', `M4 ${GY}H116`);
  s += P('fa', BOLT, ` opacity="${r1(0.2 + 0.8 * lit)}"`);
  s += P('fs', 'M14 19Q6 19 6 13.5Q6 9 12 8.5Q14 3.5 21 4.5Q26 1.8 32 4.5Q39 2 43 6.5Q53 5.5 54 12.5Q54 19 46 19Z');
  s += P('fc', 'M14 19Q6 19 6 13.5Q14 16 24 13.5Q36 17 54 12.5Q54 19 46 19Z');
  const g =
    P('hd', `M91 ${GY}V29L102 19L113 29V${GY}Z`) +
    P('c', `M91 ${GY}V29M113 29V${GY}M87.5 31.5L102 18.5L116 31.5`) +
    P('c', `M104.5 ${GY}V35h5V${GY}`) +
    P('fa', 'M94.5 31.5h6v6h-6Z', ` opacity="${r1(lit)}"`) +
    P('c t', 'M94.5 31.5h6v6h-6Z');
  return `${s}<g transform="translate(${r1(hit)} 0)">${g}</g>`;
}
