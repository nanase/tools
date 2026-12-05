/**
 * 「しくみ」の段: 小さな図（SVG の文字列。ビルド時に描く）と見出し・説明の文。
 * 文は標本化定理のページにならい、です・ます調で段から段へつなげる。
 * 表せない周波数は本体の図と同じく灰色の地で見せ、fs / 2 の線は引かない
 */
export interface Step {
  t: string;
  p: string[];
  svg: string;
}

const W = 150,
  H = 66,
  Y0 = 33;
const f1 = (v: number) => v.toFixed(1);
const svg = (s: string): string =>
  `<svg class="os-mini" viewBox="0 0 ${W} ${H}" aria-hidden="true"><defs><marker id="os-ah" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0L8 4L0 8z" class="os-ah"/></marker></defs>${s}</svg>`;
const t = (x: number, y: number, s: string) => `<text x="${x}" y="${y}" class="os-mt">${s}</text>`;
const axis = '<path class="os-l0" d="M6 58H144"/>';
/** 表せない周波数（灰色の地） */
const out = (x: number) => `<rect class="os-out" x="${x}" y="8" width="${144 - x}" height="50"/>`;
/** スペクトルの縦線 [x, 高さ] */
const bars = (cls: string, list: readonly (readonly [number, number])[]) =>
  `<path class="${cls}" d="${list.map(([x, h]) => `M${f1(x)} 58V${f1(58 - h)}`).join('')}"/>`;
/** 奇数倍音（1/k）の位置と高さ。x0 が基本、dx が倍音の間隔 */
const odd = (x0: number, dx: number, n: number, h0 = 36) =>
  Array.from({ length: n }, (_, i) => [x0 + i * dx, h0 / (2 * i + 1) ** 0.7] as const);
const dot = (x: number, y: number, r = 2.4) => `<circle cx="${f1(x)}" cy="${f1(y)}" r="${r}" class="os-fd"/>`;
const sq = (x: number) => ((((x - 10) / 44) % 1) + 1) % 1 < 0.5;
const sqY = (x: number) => (sq(x) ? Y0 - 18 : Y0 + 18);
/** 矩形波を x0〜x1 で描く */
const sqPath = (x0: number, x1: number): string => {
  let d = `M${x0} ${sqY(x0)}`;
  for (let x = x0; x <= x1; x += 0.5) d += `L${f1(x)} ${sqY(x)}`;
  return d;
};
const sine = (x: number) => Math.sin(((x - 6) / 138) * 2 * Math.PI * 1.5);
const clip = (x: number) => Math.max(-1, Math.min(1, 3 * sine(x)));
const curve = (f: (x: number) => number, a = 20): string => {
  let d = '';
  for (let x = 6; x <= 144; x += 1) d += `${d ? 'L' : 'M'}${x} ${f1(Y0 - a * f(x))}`;
  return d;
};

export const HOW: readonly Step[] = [
  {
    t: '素朴な矩形波',
    p: ['矩形波は、値を +1 と −1 で切り替えるだけで作れます。', 'ただし角が鋭いので、奇数倍の倍音が限りなく続きます。'],
    svg: svg(
      `<path class="os-si" d="${sqPath(6, 144)}"/>${Array.from({ length: 13 }, (_, k) => 9 + k * 11)
        .map((x) => dot(x, sqY(x)))
        .join('')}`,
    ),
  },
  {
    t: '折り返し',
    p: [
      'サンプリング周波数 fs で表せない高い倍音は、fs − f の位置へ折り返します。',
      '元の音と関係のない高さに現れるので、ざらついた雑音に聞こえます。',
    ],
    svg: svg(
      `${out(104)}${axis}${bars('os-sg', odd(14, 18, 5))}${bars('os-sa', [
        [86, 9],
        [50, 7],
        [32, 6],
      ])}<path class="os-l0" d="M122 14Q100 2 90 14" marker-end="url(#os-ah)"/>${t(124, 52, '表せない')}`,
    ),
  },
  {
    t: 'N 倍の速さで作る',
    p: [
      'サンプリング周波数を N 倍にして作ると、表せる周波数も N 倍に広がります。',
      '折り返すのは、もっと高くて小さな倍音だけになります。',
    ],
    svg: svg(`${out(134)}${axis}${bars('os-sg', odd(14, 12, 10))}${bars('os-sa', [[100, 3]])}`),
  },
  {
    t: 'ローパスフィルタ',
    p: [
      '次に、元のサンプリング周波数で表せない成分をローパスフィルタで取り除きます。',
      '倍音の多くはまだ折り返していないので、きれいに切り落とせます。',
    ],
    svg: svg(
      `${axis}${bars('os-sg', odd(14, 12, 4))}${bars(
        'os-sg os-faint',
        odd(14, 12, 10).slice(4),
      )}<path class="os-sk" d="M6 12H52Q58 12 62 58"/>`,
    ),
  },
  {
    t: '間引き',
    p: [
      '最後に、標本を N 個に 1 個だけ残して元のサンプリング周波数に戻します。',
      '高い成分はもう取り除いてあるので、間引いても新たな折り返しはほとんど生まれません。',
    ],
    svg: svg(
      `<path class="os-sr" d="${curve((x) => Math.tanh(3 * Math.sin(((x - 6) / 138) * 2 * Math.PI)))}"/>${Array.from(
        { length: 24 },
        (_, k) => 6 + k * 6,
      )
        .map((x, k) => dot(x, Y0 - 20 * Math.tanh(3 * Math.sin(((x - 6) / 138) * 2 * Math.PI)), k % 4 === 0 ? 3 : 1.2))
        .join('')}`,
    ),
  },
  {
    t: '残る折り返し',
    p: [
      '生成の段で表せなかった倍音は、すでに折り返しています。',
      'このため折り返し雑音は 0 になりませんが、矩形波なら倍率を 2 倍にするごとに約 6 dB 下がります。',
    ],
    svg: svg(
      `${axis}${bars('os-sa', [
        [50, 28],
        [100, 14],
      ])}<path class="os-l0 os-dsh" d="M38 30H112"/>${t(50, 22, '1 倍')}${t(100, 36, '2 倍')}`,
    ),
  },
  {
    t: '歪みで生まれる倍音',
    p: [
      '正弦波も、増幅して ±1 で切ると角ができて高い倍音が生まれます。',
      'そのため歪みのエフェクトでも、同じように倍率を上げて処理します。',
    ],
    svg: svg(`<path class="os-si" d="${curve(sine)}"/><path class="os-sr" d="${curve(clip)}"/>`),
  },
];
