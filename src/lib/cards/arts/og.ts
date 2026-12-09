import { mod, P, pl, r1, TAU } from '../draw';

export const loop = 3;

/* オルガン: 口と円錐の足があるパイプの正面。和音を鳴らし、鳴っている管に定在波を描く */
export function art(t: number): string {
  let body = '',
    lip = '',
    foot = '';
  const top = (i: number): number => 4 + Math.abs(i - 5) * 3.4;
  for (let i = 0; i < 11; i++) {
    const x = 10 + i * 10;
    body += `M${x - 3} 34V${r1(top(i))}H${x + 3}V34H${x - 3}`;
    lip += `M${x - 2.2} 34Q${x} 29.6 ${x + 2.2} 34`;
    foot += `M${x - 3} 34L${x - 0.8} 43M${x + 3} 34L${x + 0.8} 43`;
  }
  let s = P('c', body) + P('c', foot) + P('c', 'M4 44H116') + P('a', lip);
  const CH = [
      [5, 2, 8],
      [3, 6, 9],
      [1, 5, 7],
      [4, 2, 8],
    ],
    per = 0.75,
    tau = mod(t, per);
  for (const i of t ? CH[Math.floor(t / per) % CH.length] : [5]) {
    /* 両端が開いた管の音圧の分布（両端が節） */
    const x = 10 + i * 10,
      y0 = top(i),
      len = 34 - y0,
      a = 2.2 * Math.cos((TAU * 7 * t) / 3) * (t ? Math.min(1, tau * 8) : 1);
    const side = (sg: number): string => {
      const p: [number, number][] = [];
      for (let k = 0; k <= 12; k++) p.push([x + sg * a * Math.sin((Math.PI * k) / 12), y0 + (len * k) / 12]);
      return pl(p);
    };
    s += P('b', side(1)) + P('b', side(-1));
    if (t && tau < 0.5)
      s += `<path class="a t" d="M${r1(x - 4 - tau * 10)} ${r1(31 + tau * 4)}Q${x} ${r1(27 - tau * 10)} ${r1(x + 4 + tau * 10)} ${r1(31 + tau * 4)}" opacity="${r1(1 - tau / 0.5)}"/>`;
  }
  return s;
}
