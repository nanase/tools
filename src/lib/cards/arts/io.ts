import { ease, mod, P, r1 } from '../draw';

export const loop = 4.5;
/* 同じ写真を 3 つの形式で保存したファイル。面積を、見本の画像を下限 40 dB で探したときの大きさ（PNG 約 230 kB・
   WebP 約 215 kB・JPEG 約 68 kB）の比にそろえた。右下のマークはページの候補の図と同じで、四角が PNG、三角が WebP、丸が JPEG */
const F = [
    { kb: 230, x: 4, k: 'sq' },
    { kb: 215, x: 41, k: 'tri' },
    { kb: 68, x: 77, k: 'dot' },
  ],
  H = 41,
  ASP = 0.78,
  Y = 45;
const hOf = (kb: number): number => H * Math.sqrt(kb / 230);
function file(x: number, h: number, k: string, on: boolean): string {
  const w = h * ASP,
    q = h * 0.2,
    X = (u: number): number => r1(x + w * u),
    V = (v: number): number => r1(Y - h * (1 - v)),
    page = `M${r1(x)} ${Y}V${V(0)}H${r1(x + w - q)}L${r1(x + w)} ${r1(Y - h + q)}V${Y}Z`,
    pic = `M${X(0.14)} ${V(0.29)}H${X(0.86)}V${V(0.72)}H${X(0.14)}Z`;
  let s =
    P('hd', page) +
    (on ? P('fa', page, ' opacity=".25"') : '') +
    P(on ? 'a' : 'c', `${page}M${r1(x + w - q)} ${V(0)}V${r1(Y - h + q)}H${r1(x + w)}`) +
    P('fb', pic, ' opacity=".28"') +
    P(
      'fc',
      `M${X(0.14)} ${V(0.72)}V${V(0.62)}L${X(0.36)} ${V(0.44)}L${X(0.54)} ${V(0.6)}L${X(0.66)} ${V(0.51)}L${X(0.86)} ${V(0.65)}V${V(0.72)}Z`,
    ) +
    `<circle class="fa" cx="${X(0.68)}" cy="${V(0.385)}" r="${r1(h * 0.052)}"/>`;
  const m = h * 0.075,
    mx = x + w * 0.5,
    my = Y - h * 0.14;
  s +=
    k === 'sq'
      ? P('fb', `M${r1(mx - m)} ${r1(my - m)}h${r1(2 * m)}v${r1(2 * m)}h${r1(-2 * m)}Z`)
      : k === 'tri'
        ? P('ka', `M${r1(mx)} ${r1(my - m * 1.2)}L${r1(mx + m * 1.25)} ${r1(my + m)}H${r1(mx - m * 1.25)}Z`)
        : `<circle class="fa" cx="${r1(mx)}" cy="${r1(my)}" r="${r1(m * 1.15)}"/>`;
  return s;
}
/* 動かすと、同じ大きさから 1 つずつ縮み、いちばん小さい JPEG にチェックが付く */
export function art(t: number): string {
  const T = t ? mod(t, loop) : loop,
    /* チェックが消えてから、JPEG を大きくする */
    grow = ease((T - 0.15) / 0.45);
  let s = '';
  F.forEach((f, i) => {
    const u = T < 0.6 ? 1 - grow : ease((T - 0.7 - i * 0.6) / 0.7),
      h = H + (hOf(f.kb) - H) * u;
    s += file(f.x, h, f.k, i === 2 && (T < 0.15 || T > 2.9));
  });
  const c = T < 0.15 ? 1 - T / 0.15 : ease((T - 2.9) / 0.35);
  if (c > 0.02) s += P('a w', 'M100 33.500L105 39L115 26', ` opacity="${r1(c)}"`);
  return s;
}
