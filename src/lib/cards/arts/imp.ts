import { clamp } from '../../num/clamp';
import { fx, hn, mod, P, r1 } from '../draw';

export const loop = 53 / 12;

/*
 * 天体衝突: 丸い天体の縁へ衝突体が落ち、穴が 4 段で開く。破片は遠くへ去る筋と、地表へ落ちる粒に分かれる。
 * 止まっているときは落下の途中で、地表はまだ変わっていない。1 周は 53 コマ（12 コマ/秒）
 */
export function art(t: number): string {
  const u = mod(Math.floor(t * 12) + 5, 53) / 53,
    hit = 0.2,
    g = clamp(Math.ceil((u - hit) / 0.06) / 4, 0, 1),
    R = 22 * g,
    dep = 9 * g,
    rim = 3 * g,
    arc = (r: number, x: number): number => 124 - Math.sqrt(r * r - (x - 60) ** 2),
    gy = (x: number): number => {
      const a = Math.abs(x - 60);
      return arc(96, x) - rim * Math.exp(-(((a - R) / 4.5) ** 2)) + (a < R ? dep * (1 - (a / Math.max(R, 1)) ** 2) : 0);
    };
  let s =
    P(
      'c t g',
      fx((x) => arc(88, x), 4, 116, 40),
    ) +
    P(
      'c t g',
      fx((x) => arc(81, x), 4, 116, 40),
    ) +
    P('a', fx(gy, 4, 116, 56));
  if (u < hit) {
    const k = 1 - u / hit,
      x = 60 + 34 * k,
      y = 24 - 18 * k;
    s +=
      P('a', `M${r1(x + 5)} ${r1(y - 3.3)}L${r1(x + 13)} ${r1(y - 8.5)}`) +
      `<circle class="fa" cx="${r1(x)}" cy="${r1(y)}" r="3.6"/>`;
  } else if (u < hit + 0.06) {
    /* 当たった瞬間の放射の線 */
    let d = '';
    for (let i = 0; i < 7; i++) {
      const a = Math.PI * (1 + (i + 0.5) / 7),
        c = Math.cos(a),
        e = Math.sin(a);
      d += `M${r1(60 + 6 * c)} ${r1(28 + 6 * e)}L${r1(60 + 17 * c)} ${r1(28 + 17 * e)}`;
    }
    s += P('a', d);
  }
  let far = '';
  for (let i = 0; i < 18; i++) {
    const out = i % 3 === 0,
      side = i % 2 ? 1 : -1,
      tau = u - hit - hn(i + 3) * 0.1;
    if (tau <= 0) continue;
    const ang = (((out ? 22 : 38) + hn(i + 11) * (out ? 26 : 28)) * Math.PI) / 180,
      sp = out ? 105 + hn(i + 31) * 45 : 70 + hn(i + 21) * 70,
      vx = sp * Math.cos(ang) * side,
      vy = sp * Math.sin(ang),
      x = 60 + side * 4 + vx * tau,
      y = 28 - vy * tau + (out ? 0 : 200) * tau * tau;
    if (x < 3 || x > 117 || y < 1) continue;
    if (out) far += `M${r1(x)} ${r1(y)}L${r1(x - vx * 0.05)} ${r1(y + vy * 0.05)}`;
    else if (y <= gy(clamp(x, 4, 116))) s += `<circle class="fa" cx="${r1(x)}" cy="${r1(y)}" r="1.3"/>`;
  }
  return far ? s + P('b', far) : s;
}
