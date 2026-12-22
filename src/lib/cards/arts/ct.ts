import { mod, P, r1 } from '../draw';

export const loop = 4;

const X0 = 25,
  X1 = 116,
  V = 91 / loop,
  YS = [8, 19, 30, 41];

/* カウンタと分周: 左に水晶と T フリップフロップ 3 段、右に流れる方形波。右端が今で、前の段が下がるたびに次の段が反転する */
export function art(t: number): string {
  const now = t + 3.37,
    q = (k: number, s: number): number => Math.floor(mod(s * 4 + 1e-6, 16) / 2 ** k) & 1;
  let s = P('c', 'M10.5 12.5V15M10.5 23.5V26M10.5 34.5V37');
  YS.forEach((y, k) => {
    const T = 2 ** k / 4,
      hi = y - 3.7,
      lo = y + 3.7,
      c = k ? 'a' : 'b';
    let line = `M${X0} ${r1(q(k, now - (X1 - X0 - 0.2) / V) ? hi : lo)}`,
      fill = '',
      from = X0;
    /* 反転する時刻ごとに線を折る。左端から 0.2 までの反転は描かず、始めの高さに含める */
    for (let j = Math.ceil((now - (X1 - X0) / V) / T); j * T <= now; j++) {
      const x = X1 - (now - j * T) * V,
        up = q(k, j * T + 1e-4) === 1;
      if (x < X0 + 0.2) continue;
      line += `H${r1(x)}V${r1(up ? hi : lo)}`;
      if (up) from = x;
      else fill += `M${r1(from)} ${r1(lo)}V${r1(hi)}H${r1(x)}V${r1(lo)}Z`;
    }
    line += `H${X1}`;
    const on = q(k, now) === 1;
    if (on) fill += `M${r1(from)} ${r1(lo)}V${r1(hi)}H${X1}V${r1(lo)}Z`;
    s += P(k ? 'fa' : 'fb', fill, ' opacity=".28"') + P(c, line);
    s += k
      ? P('fs', `M4 ${y - 4}h13v8h-13Z`) +
        (on ? P('fa', `M4 ${y - 4}h13v8h-13Z`, ' opacity=".6"') + P('c', `M4 ${y - 4}h13v8h-13Z`) : '') +
        P('c', `M4 ${y - 2.2}l3.4 2.2l-3.4 2.2`)
      : P('fb', `M8 ${y - 4}h5v8h-5Z`, ' opacity=".35"') + P('b', `M8 ${y - 4}h5v8h-5ZM4.6 ${y - 4}v8M16.4 ${y - 4}v8`);
  });
  return s;
}
