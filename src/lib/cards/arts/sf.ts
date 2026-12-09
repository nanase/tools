import { mod, P, r1 } from '../draw';

/* サイフォン: 上の容器が減り、下の容器が増える。管の中を点が流れる（8 コマ/秒で 32 コマ、25 コマ目から止まる） */
const SF_TUBE: [number, number][] = [
  [30, 40],
  [30, 5],
  [35, 2],
  [79, 2],
  [85, 6],
  [92, 38],
];

/** 折れ線に沿って間隔 sp の点（位相 ph は 0〜1） */
function sfAlong(pts: [number, number][], sp: number, ph: number): string {
  let d = '',
    off = ph * sp;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1],
      [x1, y1] = pts[i],
      L = Math.hypot(x1 - x0, y1 - y0);
    let s = off;
    for (; s < L; s += sp) {
      const x = x0 + ((x1 - x0) * s) / L,
        y = y0 + ((y1 - y0) * s) / L;
      d += `M${r1(x - 1.1)} ${r1(y)}a1.1 1.1 0 1 0 2.2 0a1.1 1.1 0 1 0 -2.2 0Z`;
    }
    off = s - L;
  }
  return d;
}

export const loop = 4;

export function art(t: number): string {
  const k = mod(Math.floor(t * 8 + 1e-9), 32),
    u = Math.min(1, k / 24),
    h1 = r1(14 + 22 * u),
    h2 = r1(44 - 14 * u);
  let s = P('c', 'M8 10V42H40V10M80 24V45H112V24');
  if (h1 < 41.4) s += P('fb', `M9 ${h1}H39V41.5H9Z`);
  if (h2 < 44.4) s += P('fb', `M81 ${h2}H111V44.5H81Z`);
  s += P('c', `M${SF_TUBE.map(([x, y]) => `${x} ${y}`).join('L')}`);
  if (k < 25) s += P('fb', sfAlong(SF_TUBE, 6, (k % 3) / 3));
  return s;
}
