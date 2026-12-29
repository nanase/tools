/* 液晶: 画面の 1 画素の拡大。見る所が山から空へ動くと、赤・緑・青の 3 本の明るさが変わる */
import { P, r1, TAU } from '../draw';

export const loop = 6;
export function art(t: number): string {
  const u = 0.5 - 0.5 * Math.cos((t / loop) * TAU),
    y = 25.2 - 14 * u,
    sky = Math.max(0, Math.min(1, (22 - y) / 5)),
    v = [0.25 + 0.7 * sky, 0.5 + 0.28 * sky, 0.95 - 0.65 * sky];
  let grid = '';
  for (let x = 9; x < 48; x += 6.5) grid += `M${x} 8V36`;
  for (let y = 14; y < 36; y += 5.6) grid += `M5 ${y}H51`;
  const bar = (k: number, c: string): string => {
    const x = 74 + k * 14;
    return `<rect x="${x}" y="6" width="10.5" height="36" style="fill:#1b2026;stroke:none"/><g opacity="${r1(v[k] * 100) / 100}"><rect x="${x}" y="6" width="10.5" height="36" style="fill:var(${c});stroke:none"/></g>`;
  };
  return (
    P('fa', 'M5 8H51V25L40 17L28 27L18 21L5 30Z', ' style="opacity:.3"') +
    P('fb', 'M5 30L18 21L28 27L40 17L51 25V36H5Z', ' style="opacity:.45"') +
    P('c t', grid, ' opacity=".35"') +
    '<rect class="c" x="3" y="6" width="50" height="32" rx="2.5"/>' +
    P('c', 'M20 44H36M28 38V44') +
    P('kr t', `M41.5 ${r1(y)}L70 3M41.5 ${r1(y + 5.6)}L70 45`) +
    `<rect class="kr" x="35" y="${r1(y)}" width="6.5" height="5.6"/>` +
    '<rect class="hd" x="70" y="3" width="47" height="42" rx="2"/>' +
    bar(0, '--ic-red') +
    bar(1, '--sp3') +
    bar(2, '--ch2') +
    '<rect class="kr" x="70" y="3" width="47" height="42" rx="2"/>'
  );
}
