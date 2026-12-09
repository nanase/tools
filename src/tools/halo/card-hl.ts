import { P, r1, TAU } from '@lib/cards/draw';
import { czaAlt, parDist, R22 } from './labels';

export const loop = TAU / 0.8;

/* ハロ（暈）: 太陽がゆっくり昇り沈みし、幻日は太陽が高いほど内暈から離れ、環天頂アークは天頂へ寄って
     太陽高度 32° を超えると消える。1° を 0.5 にとり、地平線の下は切る */
export function art(t: number): string {
  const k = 0.5,
    e = 22 + 14 * Math.sin(t * 0.8),
    sx = 60,
    sy = 44 - e * k,
    rr = r1(R22 * k);
  let s = P('c d', `M6 ${r1(sy)}H114`);
  s += `<circle class="b" cx="${sx}" cy="${r1(sy)}" r="${rr}"/>`;
  const pd = parDist(e);
  if (!Number.isNaN(pd))
    for (const g of [-1, 1]) s += `<circle class="a" cx="${r1(sx + g * pd * k)}" cy="${r1(sy)}" r="1.4"/>`;
  /* 上端接弧（内暈の上に接する V） */
  const ty = sy - rr;
  s += P('b', `M${sx - 9} ${r1(ty - 2.6)}Q${sx} ${r1(ty + 1.2)} ${sx + 9} ${r1(ty - 2.6)}`);
  const cz = czaAlt(e);
  if (!Number.isNaN(cz)) {
    const cy = 44 - cz * k,
      w = 10 + (32 - e) * 0.25;
    s += P('a', `M${r1(sx - w)} ${r1(cy - 3)}Q${sx} ${r1(cy + 3)} ${r1(sx + w)} ${r1(cy - 3)}`);
  }
  return `<clipPath id="ca-hl"><rect x="0" y="0" width="120" height="44"/></clipPath><g clip-path="url(#ca-hl)">${s}<circle class="a" cx="${sx}" cy="${r1(sy)}" r="2.2"/></g>${P('c', 'M4 44H116')}`;
}
