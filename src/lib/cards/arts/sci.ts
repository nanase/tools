import { mod, P, r1 } from '../draw';

export const loop = 7;

/** キーの字と記号の線: 幅と、中心を原点にした道筋。小文字の高さは 5 */
const LETTER: Record<string, [number, string]> = {
  s: [4.2, 'M2 -1.6C1.3 -2.8 -1.9 -2.9 -1.9 -1.2C-1.9 0.4 2 -0.4 2 1.2C2 2.9 -1.5 2.8 -2.1 1.5'],
  i: [1, 'M0 -2.5V2.5M0 -5.2V-5.1'],
  n: [4, 'M-1.9 2.5V-2.5M-1.9 -0.4C-1.4 -3.2 1.9 -3.3 1.9 -0.3V2.5'],
  o: [4.4, 'M-2.2 0C-2.2 -3.4 2.2 -3.4 2.2 0S-2.2 3.4 -2.2 0Z'],
  l: [1, 'M0 -5.6V2.5'],
  g: [4, 'M1.9 -2.5V3.2C1.9 5.7 -1.1 5.7 -1.8 4.4M1.9 0C1.9 -3.4 -2.1 -3.4 -2.1 0S1.9 3.4 1.9 0'],
  π: [7, 'M-3.6 -2.3H3.6M-1.7 -2.3C-1.7 0 -1.9 1.5 -2.6 2.6M1.5 -2.3V1.4C1.5 2.6 2.4 2.8 3.2 2.2'],
  '√': [9, 'M-4.6 0.3L-2.9 -0.6L-0.8 4L2 -5.2H5'],
};
/** 数字の折れ線。中心が原点で、幅 6・高さ 10 */
const DIGIT: Record<string, string> = {
  0: 'M-3 -5H3V5H-3Z',
  2: 'M-3 -5H3V0H-3V5H3',
  3: 'M-3 -5H3V5H-3M-1.6 0H3',
  6: 'M3 -5H-3V5H3V0H-3',
  8: 'M-3 -5H3V5H-3ZM-3 0H3',
};
const at = (x: number, y: number, k: number): string => ` transform="translate(${r1(x)} ${r1(y)}) scale(${k})"`;

const word = (cl: string, w: string, x: number, y: number, k: number): string => {
  const q = [...w].map((c) => LETTER[c]);
  let p = -(q.reduce((s, c) => s + c[0], 0) + 1.9 * (q.length - 1)) / 2,
    h = '';
  for (const [d, path] of q) {
    h += P(cl, path, at(x + (p + d / 2) * k, y, k));
    p += d + 1.9;
  }
  return h;
};
/** 幅 24・高さ 20.6 のキー。関数の字は ch2、定数の字は ch1 */
const key = (w: string, x: number, y: number, k: number, on = false): string => {
  const d = on ? 1 : 0,
    box = `x="${x}" y="${r1(y + d)}" width="24" height="20.6" rx="3"`,
    dy = (/[ilt√]/.test(w) ? 1.2 * k : 0) - (w.includes('g') ? k : 0);
  return `<rect class="hd" ${box}/>${on ? `<rect class="fa" ${box} style="opacity:.42"/>` : ''}<rect class="${on ? 'a' : 'c'}" ${box}/>${word(on ? 'c' : w === 'π' ? 'a' : 'b', w, x + 12, y + 10.3 + d + dy, k)}`;
};
const num = (cl: string, s: string, x: number, y: number, k = 1): string => {
  let h = '',
    p = x;
  for (const c of s)
    if (c === '.') {
      h += `<circle class="fa" cx="${r1(p - 1.6 * k)}" cy="${r1(y + 4.4 * k)}" r="${1.5 * k}"/>`;
      p += 4 * k;
    } else {
      h += P(cl, DIGIT[c], at(p, y, k));
      p += 9.6 * k;
    }
  return h;
};
/** 数を待っている欄 */
const slot = (x: number, y: number): string =>
  `<rect class="b d" x="${r1(x - 4.5)}" y="${r1(y - 5.5)}" width="9" height="11" rx="1.6"/>`;

/* 関数電卓: 左の √ のキーを押すと、右の表示に教科書の形の式ができ、右下に答えが出る。止まった絵は答えまで出たところ */
export function art(t: number): string {
  const u = mod(t + 5, loop),
    step = [0.5, 1.4, 2.2, 3, 3.8].filter((s) => u >= s).length,
    on = (u > 0.5 && u < 0.95) || step === 5;
  let s =
    key('sin', 1.5, 1.8, 1.25) + key('√', 28.5, 1.8, 1.35, on) + key('log', 1.5, 25, 1.25) + key('π', 28.5, 25, 1.5);
  s +=
    '<rect class="fc" x="57" y="1.8" width="61.5" height="43.8" rx="3" style="opacity:.1"/><rect class="c" x="57" y="1.8" width="61.5" height="43.8" rx="3"/>';
  if (!step) return s + slot(71, 16);
  s += P('b', 'M62.5 13L65 11.8L67.8 18.6L71.2 5.6H82') + (step === 1 ? slot(76.4, 13.2) : num('c', '3', 76.4, 13.2));
  if (step >= 3) s += P('c', 'M62 23H83') + (step === 3 ? slot(72.5, 32.5) : num('c', '2', 72.5, 32));
  if (step === 5) s += num('a', '0.866', 84.5, 38, 0.8);
  return s;
}
