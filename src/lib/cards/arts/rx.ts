import { mod, P, r1 } from '../draw';

const FPS = 3;
export const loop = 15 / FPS;

/** 文字の線。幅 5・高さ 10 で左上が原点 */
const GL: Record<string, string> = {
  '/': 'M0 10.5L5 -0.5',
  '\\': 'M0.4 0L4.6 10',
  d: 'M5 0V10M5 4H0V10H5',
  '{': 'M4 -0.4H2.6V4L1 5L2.6 6V10.4H4',
  '}': 'M1 -0.4H2.4V4L4 5L2.4 6V10.4H1',
  '3': 'M0 0H5V10H0M1 5H5',
  '4': 'M0 0V6H5M4 3V10',
  '-': 'M0.4 5H4.6',
  '0': 'M0 0H5V10H0Z',
  '1': 'M1 1.6L3 0V10M1 10H5',
  T: 'M0 0H5M0 3.6H5M2.5 3.6V10',
};
const g = (c: string, x: number, y: number, k: number): string => {
  /* 大きさ k の文字を絶対座標にする */
  let out = '',
    m = '';
  for (const q of GL[c].match(/[MLHVZ]|-?[\d.]+/g) ?? []) {
    if (/[A-Z]/.test(q)) {
      m = q;
      out += q;
      if (m === 'M' || m === 'L') m += 'x';
    } else if (m === 'H') out += r1(x + +q * k);
    else if (m === 'V') out += r1(y + +q * k);
    else if (m[1] === 'x') {
      out += `${r1(x + +q * k)} `;
      m = `${m[0]}y`;
    } else {
      out += r1(y + +q * k);
      m = `${m[0]}x`;
    }
  }
  return out;
};
const PAT = '/\\d{3}-\\d{4}/',
  TXT = 'T100-0001';
/** 文章の何文字目がパターンのどの範囲か */
const PART = (i: number): [number, number] => (i < 4 ? [1, 6] : i === 4 ? [6, 7] : [7, 12]);
const PX = (i: number): number => 7 + i * 8.4,
  TX = (i: number): number => 4 + i * 12.45;

/* 正規表現: 上にパターン \d{3}-\d{4}、下に文章「〒100-0001」。〒 で外れて次の文字から照合し直し、
   照合中のパターンの部分と文字を青、一致した範囲を黄にする。止まっている絵は一致した所 */
export function art(t: number): string {
  /* コマ 0: 〒、1〜8: 数字と -、9〜: 一致 */
  const k = mod(Math.floor(t * FPS + 1e-6) + 10, 15),
    hit = k >= 9,
    part = PART(Math.max(1, k));
  let s = '',
    pc = '',
    pb = '';
  [...PAT].forEach((c, i) => {
    const d = g(c, PX(i), 6, 1);
    if (!hit && i >= part[0] && i < part[1]) pb += d;
    else pc += d;
  });
  s += hit ? P('b', pc) : P('c', pc) + P('b', pb);
  const box = (a: number, b: number): string => `M${r1(TX(a) + 0.3)} 23.6H${r1(TX(b) - 0.3)}V44.2H${r1(TX(a) + 0.3)}Z`;
  if (hit) s += P('fa', box(1, 9), ' opacity=".28"') + P('a', box(1, 9));
  else {
    if (k > 1) s += P('fa', box(1, k), ' opacity=".28"');
    s += P(k ? 'fb' : 'fr', box(k, k + 1), ' opacity=".35"') + P(k ? 'b' : 's0', box(k, k + 1));
  }
  let tc = '',
    ta = '';
  [...TXT].forEach((c, i) => {
    const d = g(c, TX(i) + 2.8, 27.4, 1.3);
    if (i && i < (hit ? 9 : k)) ta += d;
    else tc += d;
  });
  return s + P('c', tc) + P('a', ta);
}
