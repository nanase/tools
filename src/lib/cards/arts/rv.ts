import { mod, P, r1 } from '../draw';

export const loop = 3;

const X0 = 4,
  Y0 = 5,
  W = 52,
  H = 38,
  SX = 18,
  SY = 15,
  LX = 43,
  LY = 32,
  T0 = 65,
  T1 = 116,
  YB = 43,
  RMAX = 122;
/** 音源の鏡像。[x, y, 反射の回数, 聞き手までの距離]。近い順 */
const IMG: [number, number, number, number][] = [];
for (let i = -4; i <= 4; i++)
  for (let j = -5; j <= 5; j++) {
    const x = X0 + i * W + (i % 2 ? W - (SX - X0) : SX - X0),
      y = Y0 + j * H + (j % 2 ? H - (SY - Y0) : SY - Y0);
    IMG.push([x, y, Math.abs(i) + Math.abs(j), Math.hypot(x - LX, y - LY)]);
  }
IMG.sort((a, b) => a[3] - b[3]);
/** 届いた音。直接音・早い反射（距離 62 未満）・後の残響に分ける */
const D0 = IMG[0][3],
  IR = IMG.filter(([, , n, d]) => n < 4 && d < RMAX).map(([, , n, d]) => ({
    d,
    k: n === 0 ? 0 : d < 62 ? 1 : 2,
    x: T0 + 2 + ((T1 - T0 - 3) * (d - D0)) / (RMAX - D0),
    h: 36 * (D0 / d) ** 0.55 * 0.86 ** n,
  }));

const bars = (b: string[]): string => (b[2] && P('c t', b[2])) + (b[1] && P('b', b[1])) + (b[0] && P('a w', b[0]));

/* 残響: 左は上から見た部屋の波面（直接音が黄、反射が青）、右はインパルス応答。鏡像から聞き手までの距離の順に線が左から並び、
   まだ届いていない音は薄い */
export function art(t: number): string {
  const u = mod(t + 1.08, loop) / loop,
    r = 2 + (RMAX + 26) * u,
    end = Math.min(1, (1 - u) * 6);
  let s = '';
  const bar = ['', '', ''],
    rest = ['', '', ''];
  for (const [x, y, n] of IMG)
    if (n < 4 && r > 3)
      s =
        `<circle class="${n ? 'b' : 'a'}" cx="${r1(x - X0)}" cy="${r1(y - Y0)}" r="${r1(r)}" opacity="${r1([1, 0.9, 0.4, 0.2][n] * end)}"/>` +
        s;
  for (const { d, k, x, h } of IR) (d <= r ? bar : rest)[k] += `M${r1(x)} ${YB}V${r1(YB - h)}`;
  return (
    `<svg x="${X0}" y="${Y0}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${s}</svg>` +
    P('c', `M${X0} ${Y0}h${W}v${H}h-${W}Z`) +
    `<circle class="hd" cx="${SX}" cy="${SY}" r="3.6"/><circle class="fa" cx="${SX}" cy="${SY}" r="2.6"/>` +
    `<circle class="hd" cx="${LX}" cy="${LY}" r="3.6"/><circle class="ka" cx="${LX}" cy="${LY}" r="2.6"/>` +
    `<g opacity=".3">${bars(rest)}</g><g opacity="${r1(0.3 + 0.7 * end)}">${bars(bar)}</g>` +
    P('c', `M${T0} ${YB}H${T1}`)
  );
}
