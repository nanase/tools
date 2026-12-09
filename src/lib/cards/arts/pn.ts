import { fx, mod, P, pl, r1, TAU } from '../draw';

/* ---------- ピアノ: 上から見たグランドの、弦の奥の端 ---------- */
const ptop = (x: number): number => 4 + 26 * ((x - 4) / 112) ** 1.5;

export const loop = 0.32 * 7 + 1.2;

/* ピアノ: 上から見たグランド。分散和音を弾き、打った弦が振れて輪が広がる */
export function art(t: number): string {
  const out: [number, number][] = [
    [4, 38],
    [4, 2],
  ];
  for (let x = 8; x <= 116; x += 4) out.push([x, ptop(x) - 2]);
  out.push([116, 38]);
  let st = '',
    wk = '',
    bk = '';
  for (let x = 7; x <= 113; x += 3.5) st += `M${x} 37V${r1(ptop(x) + 0.5)}`;
  for (let k = 1; k < 28; k++) {
    wk += `M${4 + 4 * k} 38V46`;
    if ([1, 2, 4, 5, 6].includes(k % 7)) bk += `M${4 + 4 * k} 38V43`;
  }
  let s =
    P('c', pl(out)) +
    P('c t', st) +
    P(
      'b',
      fx((x) => ptop(x) + 4.5, 8, 112, 26),
    ) +
    `<rect class="c" x="4" y="38" width="112" height="8"/>${P('c t', wk)}${P('c w', bk)}`;
  /* ド・ミ・ソ… の白鍵。止まっているときは 4 つ目を打った直後 */
  const NOTES = [7, 9, 11, 14, 16, 18, 21],
    per = 0.32,
    tt = mod(t, per * NOTES.length + 1.2);
  NOTES.forEach((k, i) => {
    const tau = t ? tt - i * per : i === 3 ? 0.12 : -1;
    if (tau < 0) return;
    const x = 6 + 4 * k,
      top = r1(ptop(x) + 0.5),
      m = r1((37 + top) / 2),
      d = 1.6 * Math.exp(-1.2 * tau) * (0.4 + 0.6 * Math.abs(Math.cos(TAU * 3 * tau)));
    if (d > 0.15) s += P('a', `M${x} 37Q${r1(x + 2 * d)} ${m} ${x} ${top}Q${r1(x - 2 * d)} ${m} ${x} 37Z`);
    if (tau < 0.7)
      s += `<circle class="a t" cx="${x}" cy="33" r="${r1(1.5 + 16 * tau)}" opacity="${r1(1 - tau / 0.7)}"/>`;
  });
  return s;
}
