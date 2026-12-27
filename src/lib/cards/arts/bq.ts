import { mod, P, r1 } from '../draw';

export const loop = 2;

const Y = [10, 25, 40],
  XL = 22,
  XC = 60,
  XR = 98;
type Pt = readonly [number, number];
/** 折れ線の上を u（0〜1）だけ進んだ点 */
const at = (p: readonly Pt[], u: number): Pt => {
  const L = p.slice(1).map((q, i) => Math.hypot(q[0] - p[i][0], q[1] - p[i][1]));
  let s = u * L.reduce((a, b) => a + b, 0);
  for (let i = 0; i < L.length; i++) {
    if (s <= L[i])
      return [p[i][0] + ((p[i + 1][0] - p[i][0]) * s) / L[i], p[i][1] + ((p[i + 1][1] - p[i][1]) * s) / L[i]];
    s -= L[i];
  }
  return p[p.length - 1];
};
const plus = (x: number, y: number): string =>
  `<circle class="fs" cx="${x}" cy="${y}" r="4"/>${P('c t', `M${x - 2} ${y}h4M${x} ${y - 2}v4`)}`;

const WIRE =
  P('b', `M4 10H${XL}M${XC} 25H${XL}M${XC} 40H${XL}V10`) +
  P('c', `M${XL} 10H${XC}V40`) +
  P('a', `M${XC} 10H116M${XC} 25H${XR}M${XC} 40H${XR}V10`);
const PARTS =
  P('fb', 'M36 25l9 -5v10ZM36 40l9 -5v10Z') +
  P('fa', 'M84 10l-9 -5v10ZM84 25l-9 -5v10ZM84 40l-9 -5v10Z') +
  P('fs', 'M54.5 14H65.5V21H54.5ZM54.5 29H65.5V36H54.5Z') +
  plus(XL, 10) +
  plus(XL, 25) +
  plus(XR, 10) +
  plus(XR, 25) +
  [10, 25, 40].map((y) => `<circle class="fc" cx="${XC}" cy="${y}" r="1.7"/>`).join('');

/* 双2次フィルタ: 直接形 II。中央の縦に遅延 2 つ、左へ戻る係数 a1・a2（青）、右へ出る係数 b0・b1・b2（黄）。
   1 周がサンプル 1 つ分で、入力と戻りが左の加算で合わさり、中央で分かれて右の加算と
   1 つ下の遅延へ進む。点は記号の下を通す */
export function art(t: number): string {
  const p = mod(t / loop + 0.2, 1);
  let s = WIRE;
  const dot = (c: string, path: readonly Pt[], a: number, b: number): void => {
    if (p < a || p >= b) return;
    const [x, y] = at(path, (p - a) / (b - a));
    s += `<circle class="hd" cx="${r1(x)}" cy="${r1(y)}" r="3.4"/><circle class="${c}" cx="${r1(x)}" cy="${r1(y)}" r="2.6"/>`;
  };
  dot(
    'fb',
    [
      [4, 10],
      [XL, 10],
    ],
    0,
    0.4,
  );
  for (const y of [Y[1], Y[2]]) {
    dot(
      'fb',
      [
        [XC, y],
        [XL, y],
        [XL, 10],
      ],
      0,
      0.4,
    );
    dot(
      'fa',
      [
        [XC, y],
        [XR, y],
        [XR, 10],
      ],
      0.1,
      0.8,
    );
  }
  dot(
    'fc',
    [
      [XL, 10],
      [XC, 10],
    ],
    0.4,
    0.6,
  );
  dot(
    'fa',
    [
      [XC, 10],
      [XR, 10],
    ],
    0.6,
    0.8,
  );
  dot(
    'fc',
    [
      [XC, 10],
      [XC, 25],
    ],
    0.6,
    0.8,
  );
  dot(
    'fc',
    [
      [XC, 25],
      [XC, 40],
    ],
    0.6,
    0.8,
  );
  dot(
    'fa',
    [
      [XR, 10],
      [116, 10],
    ],
    0.8,
    1,
  );
  return s + PARTS;
}
