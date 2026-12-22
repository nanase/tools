import { gbDot, mod, P, r1 } from '../draw';

export const loop = 4;

const N = 10,
  T0 = 0.95,
  DT = 0.27,
  G = -0.8;

/* IIR フィルタ: y[n] = x[n] − 0.8 y[n−1]。パルスを 1 つ入れると、輪を 1 周するたびに符号が替わり、
   大きさが 0.8 倍になった出力が右に 1 本ずつ並ぶ。止まっている絵は並び終えたところ */
export function art(t: number): string {
  const u = mod(t, loop),
    fade = u < 0.5 ? 1 - u / 0.5 : 0,
    X = 16,
    Q = 54;
  let s =
    P('b', `M5 12V4.5M4 12H${X}`) +
    gbDot('fb', 5, 4.8, 1.8) +
    P('c', `M${X} 12H${Q}`) +
    P('a', `M${Q} 12H61M${Q} 12V38H${X}V20`) +
    P('fa', `M${X} 17l-3.4 6h6.8Z`) +
    P('c t', 'M66 24H116');
  let st = '';
  for (let n = 0; n < N; n++) {
    const born = u >= T0 + n * DT,
      h = 18 * G ** n * (born ? 1 : fade);
    if (Math.abs(h) < 0.3) continue;
    const x = 69 + n * 5.1;
    st += `M${r1(x)} 24V${r1(24 - h)}`;
    s += gbDot('fa', x, 24 - h, 1.7);
  }
  s += P('a', st);
  /* 回るパルス。大きさは周ごとに 0.8 倍へ近づける */
  if (u >= 0.5 && u < T0 + (N - 1) * DT) {
    let x: number,
      y = 12,
      r = 3.2;
    if (u < T0) x = 4 + ((Q - 4) * (u - 0.5)) / (T0 - 0.5);
    else {
      const k = (u - T0) / DT,
        n = Math.floor(k),
        L = 2 * (Q - X) + 52;
      const d = (k - n) * L;
      r = 1.4 + 1.8 * 0.8 ** n;
      if (d < 26) {
        x = Q;
        y = 12 + d;
      } else if (d < 26 + Q - X) {
        x = Q - (d - 26);
        y = 38;
      } else if (d < 52 + Q - X) {
        x = X;
        y = 38 - (d - 26 - Q + X);
      } else x = X + d - 52 - Q + X;
    }
    s += gbDot('hd', x, y, r1(r + 0.8)) + gbDot(u < T0 && x < X ? 'fb' : 'fa', x, y, r1(r));
  }
  return (
    s +
    P('fs', 'M36 32H49V44H36Z') +
    P('c t', 'M38.4 37H42L38.4 41.5H42M43.4 35.8H45M46.9 34V37.6') +
    P('fa', 'M22 38l9 -5.5v11Z') +
    `<circle class="fs" cx="${X}" cy="12" r="4.6"/>` +
    P('c', `M${X - 2.2} 12h4.4M${X} 9.8v4.4`) +
    gbDot('fa', Q, 12, 2)
  );
}
