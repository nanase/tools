import { mod, P, r1, TAU } from '../draw';

export const loop = 3;

/** 電線の上の温まった空気の層 [左右の幅の半分, 高さ] */
const AIR: [number, number][] = [
  [38, 26],
  [29, 20],
  [19, 13.5],
];

/* 配線の発熱（ページの「線」）: 端子へ熱が逃げるので、電線は中央がいちばん熱い。塗りの濃さが温度で、
   空気の層は上へだけ広がる。白い粒は電流、縦の波は昇る空気 */
export function art(t: number): string {
  const u = mod(t, loop) / loop;
  let air = '',
    hot = '',
    up = '',
    dots = '';
  for (const [w, h] of AIR)
    air += P(
      'fa',
      `M${60 - w} 32C${60 - w} ${32 - h * 0.75} ${60 - w * 0.55} ${32 - h} 60 ${32 - h}S${60 + w} ${32 - h * 0.75} ${60 + w} 32Z`,
      ' opacity=".15"',
    );
  for (const w of [40, 32, 23, 13]) hot += P('fa', `M${60 - w} 31.5h${2 * w}v7h${-2 * w}Z`, ' opacity=".34"');
  for (const x of [40, 60, 80]) {
    const top = x === 60 ? 5 : 11;
    let d = '';
    for (let y = 27; y >= top; y -= 1)
      d += `${d ? 'L' : 'M'}${r1(x + 2.3 * Math.sin((y / 11) * TAU + TAU * 2 * u + x))} ${y}`;
    up += P('a', d);
  }
  for (let k = 0; k < 8; k++)
    dots += `<circle class="hd" cx="${r1(20 + mod(k * 10 + u * 40 + 5, 80))}" cy="35" r="1.5"/>`;
  const term = (x: number): string =>
    `<rect class="fs" x="${x}" y="24" width="16" height="20" rx="2"/><circle class="c" cx="${x + 8}" cy="34" r="4.4"/>${P('c', `M${x + 5.6} 36.4l4.8 -4.8`)}`;
  return (
    air + up + P('hd', 'M20 31.5H100V38.5H20Z') + hot + dots + P('c', 'M20 31.5H100M20 38.5H100') + term(4) + term(100)
  );
}
