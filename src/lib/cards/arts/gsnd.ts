import { hn, mod, P, r1 } from '../draw';

export const loop = 3.2;

/* レトロゲーム音源: 2 つのパルス波・三角波・ノイズ。それぞれの音量の目盛りが拍に合わせて動く */
export function art(t: number): string {
  const f = Math.floor(mod(t, loop) / 0.1 + 1e-6);
  const box = (x: number, y: number, k: string, v: number, d: string): string => {
    let s = `<rect class="fs" x="${x}" y="${y}" width="54" height="21" rx="2.5"/>${P(k, d)}`;
    for (let i = 0; i < 6; i++)
      s += P(
        i < v ? `${k.split(' ')[0]} t` : 'c t',
        `M${x + 46} ${r1(y + 17.5 - i * 2.8)}h5`,
        i < v ? '' : ' opacity=".3"',
      );
    return s;
  };
  const pulse = (x: number, y: number, duty: number, a: number, sh: number): string => {
    let d = `M${x + 4} ${y + 10.5 + a}`;
    for (let i = 0; i < 3; i++) {
      const u = x + 4 + i * 13 + sh;
      d += `H${r1(u)}V${r1(y + 10.5 - a)}H${r1(u + 13 * duty)}V${r1(y + 10.5 + a)}`;
    }
    return `${d}H${x + 43}`;
  };
  const e = f % 8,
    a1 = 6.5 - e * 0.6,
    v2 = 4 - (f % 4) * 0.4,
    nb = f % 8 === 4 || f % 8 === 0 ? 0 : f % 4;
  const per = e < 3 ? 13 + e * 3 : 13;
  let tri = '';
  for (let x = 0; x <= 39; x += 1) {
    const u = mod(x / per, 1),
      y = 36 + (u < 0.5 ? 1 - 4 * u : 4 * u - 3) * 6;
    tri += `${x ? 'L' : 'M'}${8 + x - 4} ${r1(y)}`;
  }
  let ns = 'M66 36';
  for (let i = 0; i < 20; i++)
    ns += `H${66 + i * 2}V${r1(36 + (hn(i + f * 23) > 0.5 ? 1 : -1) * Math.max(0.6, 6 - nb * 1.8))}`;
  return (
    box(2, 2, 'a', 6 - Math.floor(e * 0.6), pulse(2, 2, e < 2 ? 0.125 : 0.25, a1, 1)) +
    box(62, 2, 'b', 4 - (f % 4 > 1 ? 1 : 0), pulse(62, 2, 0.5, v2, [0, 2, 4][f % 3])) +
    box(2, 25, 'c', 6, tri) +
    box(62, 25, 'c', 6 - nb * 2 < 0 ? 0 : 6 - nb * 2, ns)
  );
}
