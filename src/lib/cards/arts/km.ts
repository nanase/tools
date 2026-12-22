import { mod, P, r1 } from '../draw';

export const loop = 6;

const X0 = 11,
  CW = 26,
  Y0 = 9,
  CH = 18;
/** 列の符号（00・01・11・10）と、行ごとの値 */
const COLS = ['00', '01', '11', '10'],
  V = ['0010', '0111'];
/** 囲み [線, 塗り, 始めのマスの左上, 伸びる向き, 内側への寄せ] */
const GRP: [string, string, number, number, 'h' | 'v', number][] = [
  ['kr', 'ka', 2, 0, 'v', 2.1],
  ['b', 'fb', 1, 1, 'h', 3.6],
  ['a', 'fa', 2, 1, 'h', 1.6],
];
const num = (v: string, x: number, y: number, h: number, c: string): string =>
  v === '1'
    ? P(c, `M${r1(x - h * 0.45)} ${r1(y - h * 0.6)}L${r1(x + h * 0.1)} ${r1(y - h)}V${r1(y + h)}`)
    : `<rect class="${c}" x="${r1(x - h * 0.6)}" y="${r1(y - h)}" width="${r1(h * 1.2)}" height="${r1(2 * h)}" rx="${r1(h * 0.6)}"/>`;

/* カルノー図: 3 入力の多数決。横は 2 つの入力をグレイコードの順（00・01・11・10）に、縦は残りの入力の 0・1 に並べる。
   1 が 2 つ並ぶ所を囲むと 1 つの項になり、3 つの囲みで全部の 1 を覆う。真ん中の 1 はどの囲みにも入る */
export function art(t: number): string {
  const u = mod(t, loop);
  let s = '';
  for (let c = 0; c < 4; c++)
    for (let i = 0; i < 2; i++) s += num(COLS[c][i], X0 + (c + 0.5) * CW - 2.6 + i * 5.2, 5, 2, 'c t');
  s += num('0', 6.6, Y0 + CH / 2, 2, 'c t') + num('1', 6.6, Y0 + CH * 1.5, 2, 'c t');
  s +=
    P('c', `M${X0} ${Y0}h${4 * CW}v${2 * CH}h${-4 * CW}Z`) +
    P(
      'c t',
      `M${X0} ${Y0 + CH}h${4 * CW}M${X0 + CW} ${Y0}v${2 * CH}M${X0 + 2 * CW} ${Y0}v${2 * CH}M${X0 + 3 * CW} ${Y0}v${2 * CH}`,
    );
  let line = '';
  GRP.forEach(([l, f, c, r, dir, pad], i) => {
    /* 初めの 1.2 秒は全部、次に消えて、1 つずつ 1 マスから 2 マスへ伸びる */
    const a = 1.8 + i * 1.15,
      g = u < 1.2 ? 1 : u < a ? -1 : Math.min(1, Math.max(0, (u - a - 0.35) / 0.5)),
      q = g * g * (3 - 2 * g);
    if (g < 0) return;
    const x = X0 + c * CW + (dir === 'v' ? 4.6 : pad),
      y = Y0 + r * CH + pad * (dir === 'v' ? 0.9 : 1),
      w = (dir === 'h' ? CW * (1 + q) : CW - 7.1) - (dir === 'v' ? 2.1 : 2 * pad),
      h = (dir === 'v' ? CH * (1 + q) : CH) - 2 * pad * (dir === 'v' ? 0.9 : 1),
      at = `x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}" rx="5"`;
    s += `<rect class="${f}" ${at} style="opacity:.25"/>`;
    line += `<rect class="${l}" ${at}/>`;
  });
  s += line;
  for (let r = 0; r < 2; r++)
    for (let c = 0; c < 4; c++)
      s += num(V[r][c], X0 + (c + 0.5) * CW, Y0 + (r + 0.5) * CH, 4.4, V[r][c] === '1' ? 'c w' : 'c g');
  return s;
}
