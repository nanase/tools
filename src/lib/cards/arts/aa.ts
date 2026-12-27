import { P, r1, TAU } from '../draw';

export const loop = 4;

/* アンチエイリアス: 傾きが揺れる線と 6 × 2 の画素。画素ごとに 4 つのサンプル点（D3D の 4x）のうち線より下の点を光らせ、
     その数だけ画素を下から塗る。線と光る点は背景色で縁取り、塗りの上でも見えるようにする（4 秒で 1 周、12 コマ/秒） */
export function art(t: number): string {
  const q = Math.floor(t * 12) / 12,
    a = -0.42 + 0.28 * Math.sin((q * TAU) / 4),
    c = Math.cos(a),
    s = Math.sin(a),
    below = (x: number, y: number) => (x - 60) * s - (y - 24) * c < 0,
    cw = 18,
    x0 = 60 - cw * 3,
    y0 = 24 - cw;
  let grid = '',
    on = '',
    off = '',
    fill = '',
    halo = '';
  const dot = (x: number, y: number, r: number) =>
    `M${r1(x - r)} ${r1(y)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 -${2 * r} 0Z`;
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < 6; i++) {
      const bx = x0 + i * cw,
        by = y0 + j * cw;
      grid += `M${bx} ${by}h${cw}v${cw}h-${cw}Z`;
      let n = 0;
      for (const [ox, oy] of [
        [-2, -6],
        [6, -2],
        [-6, 2],
        [2, 6],
      ]) {
        const px = bx + (0.5 + ox / 16) * cw,
          py = by + (0.5 + oy / 16) * cw;
        if (below(px, py)) {
          on += dot(px, py, 1.6);
          halo += dot(px, py, 2.8);
          n++;
        } else off += dot(px, py, 1.6);
      }
      if (n) fill += `M${bx + 1} ${by + cw - 1}h${cw - 2}v-${r1(((cw - 2) * n) / 4)}h-${cw - 2}Z`;
    }
  const ex = c * 70,
    ey = s * 70,
    ln = `M${r1(60 - ex)} ${r1(24 - ey)}L${r1(60 + ex)} ${r1(24 + ey)}`;
  return (
    P('fc', fill, ' shape-rendering="crispEdges"') +
    P('c t', grid) +
    P('hl', ln) +
    P('a', ln) +
    P('hd', halo) +
    P('fa', on) +
    P('c t', off)
  );
}
