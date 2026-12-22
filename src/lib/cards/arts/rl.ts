import { mod, P } from '../draw';

export const loop = 4;

/* リレーの実物の横からの姿。左下の L 字の鉄の台に、軸で留めた鉄片（接極子）とコイル。鉄片の先の接点が下の接点に当たると、
   電池 → 台 → 鉄片 → 接点 → ランプの輪に電流が流れる。コイル（青）は別の回路 */
export function art(t: number): string {
  const u = mod(t, loop),
    coil = u < 1.3 || u >= 2.7,
    /* 引き寄せは一気に、戻りも速い */
    x = u < 1.38 ? 1 : u < 1.52 ? 1 - (u - 1.38) / 0.14 : u < 2.82 ? 0 : u < 2.98 ? ((u - 2.82) / 0.16) ** 2 : 1,
    on = x === 1,
    w = on ? 'a' : 'c',
    ang = -4.4 * (1 - x);
  let turn = '';
  for (const y of [22, 26, 30, 34]) turn += `M20 ${y + 1.5}L46 ${y - 0.5}`;
  let ray = '';
  if (on)
    for (const a of [-135, -90, -45, 45, 90, 135]) {
      const c = Math.cos((a * Math.PI) / 180),
        s = Math.sin((a * Math.PI) / 180);
      ray += `M${(98 + 12.5 * c).toFixed(1)} ${(20 + 12.5 * s).toFixed(1)}l${(3 * c).toFixed(1)} ${(3 * s).toFixed(1)}`;
    }
  return (
    P(w, 'M66 20V29H80V20H88M108 20H115V42H95M88 42H56') +
    P('c', 'M95 38V45.5M88 40V44') +
    P('fs', 'M6 44V11H11V39H56V44Z') +
    P('fc', 'M6 44V11H11V39H56V44Z', ' style="opacity:.35"') +
    '<rect class="fs" x="28" y="12.6" width="10" height="8"/>' +
    `<rect class="hd" x="20" y="19" width="26" height="18" rx="1.5"/><rect class="fb" x="20" y="19" width="26" height="18" rx="1.5" opacity="${coil ? 0.45 : 0.12}"/>` +
    P(coil ? 'b' : 'c', `${turn}M20 19H46V37H20Z`) +
    `<g transform="rotate(${ang.toFixed(1)} 8.5 9)"><rect class="fs" x="6" y="7" width="64" height="5" rx="1"/><rect class="fc" x="6" y="7" width="64" height="5" rx="1" style="opacity:.35"/><circle class="${on ? 'fa' : 'fc'}" cx="66" cy="13.6" r="2.4" style="opacity:1"/></g>` +
    /* コイルの引き出し線と、台と鉄片を通るランプの電流 */
    P(coil ? 'b' : 'c', 'M46 23H55M46 33H55') +
    `<circle class="${coil ? 'fb' : 'fc'}" cx="56" cy="23" r="2" style="opacity:1"/><circle class="${coil ? 'fb' : 'fc'}" cx="56" cy="33" r="2" style="opacity:1"/>` +
    (on ? P('a', 'M56 41.7H8.5V9.5H66V12') : '') +
    `<circle class="fs" cx="8.5" cy="9.5" r="2"/><circle class="${on ? 'fa' : 'fc'}" cx="66" cy="18.4" r="2.4" style="opacity:1"/>` +
    `<circle class="${on ? 'fa' : 'hd'}" cx="98" cy="20" r="9.5"/><circle class="c" cx="98" cy="20" r="9.5"/>` +
    P('c', 'M91.3 13.3L104.7 26.7M104.7 13.3L91.3 26.7') +
    P('a', ray)
  );
}
