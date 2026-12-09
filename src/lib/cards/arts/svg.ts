import { mod, P, r1, TAU } from '../draw';

export const loop = 4;

/* SVG テーマ: 明るい地と暗い地に、テーマで配色と構図が変わる絵を並べる。
     昼は左上の太陽と山、夜は右上の三日月と明るい線の山と星。
     動かすと 0.5 s 後に消して、地平線 → 山 → 太陽と月 → 光と星の順に線から描き直す（12 コマ/s） */
export function art(t: number): string {
  const L = 31.5,
    D = 88.5,
    sx = L - 13,
    mx = D + 15,
    s = mod(Math.floor(t * 12 + 1e-6) / 12, 4),
    /* 描き直しの各段の進み（0〜1）。s < 0.5 は描き終えた絵 */
    f = (a: number, b: number): number => (s < 0.5 ? 1 : Math.min(1, Math.max(0, (s - a) / (b - a)))),
    hz = f(0.6, 0.9),
    ms = f(0.9, 1.3),
    mb = f(1.3, 1.9),
    sm = f(1.9, 2.2),
    nr = Math.floor(8 * f(2.2, 2.8) + 1e-6),
    ns = Math.floor(5 * f(2.2, 2.8) + 1e-6);
  /* 折れ線の先頭から k（0〜1）の長さまで */
  const part = (p: number[][], k: number): number[][] => {
    const seg = p.slice(1).map((q, i) => Math.hypot(q[0] - p[i][0], q[1] - p[i][1]));
    let rest = k * seg.reduce((a, b) => a + b, 0);
    const o = [p[0]];
    for (const [i, d] of seg.entries()) {
      const u = Math.min(1, rest / d);
      o.push([p[i][0] + (p[i + 1][0] - p[i][0]) * u, p[i][1] + (p[i + 1][1] - p[i][1]) * u]);
      rest -= d;
      if (rest <= 0) break;
    }
    return o;
  };
  const line = (p: number[][]): string => `M${p.map(([x, y]) => `${r1(x)} ${r1(y)}`).join('L')}`;
  /* 山 2 つ。描いている途中は線だけ、描き終えたら塗る */
  const mt = (c: string, ink: string, x: number): string => {
    const a = [
        [x - 21, 34],
        [x - 11, 26],
        [x - 1, 34],
      ],
      b = [
        [x - 7, 34],
        [x + 5, 16],
        [x + 18, 34],
        [x - 7, 34],
      ];
    return (
      (ms <= 0 ? '' : ms < 1 ? P(ink, line(part(a, ms))) : P(c, line(a))) +
      (mb <= 0 ? '' : mb < 1 ? P(ink, line(part(b, mb))) : P(c, `${line(b.slice(0, 3))}Z`))
    );
  };
  const hor = (c: string, x: number): string => (hz > 0 ? P(c, `M${x - 25} 34H${r1(x - 25 + 50 * hz)}`) : '');
  /* 太陽の光は 8 本 */
  let ray = '';
  for (let i = 0; i < nr; i++) {
    const q = -Math.PI / 8 + (i / 8) * TAU;
    ray += `M${r1(sx + 6 * Math.cos(q))} ${r1(16 + 6 * Math.sin(q))}L${r1(sx + 8 * Math.cos(q))} ${r1(16 + 8 * Math.sin(q))}`;
  }
  const STARS: [number, number, number][] = [
    [D - 18, 12, 0.9],
    [D - 8, 9, 0.7],
    [D - 13, 20, 0.7],
    [D + 3, 10, 0.9],
    [D + 21, 24, 0.7],
  ];
  const stars = STARS.slice(0, ns)
    .map(([x, y, r]) => `<circle class="sk" cx="${x}" cy="${y}" r="${r}"/>`)
    .join('');
  /* 三日月は右側が光る。暗い部分も薄く描いて丸さを見せる。太陽と月は中心から大きくなる */
  const R = r1(4.8 * sm),
    sun = sm > 0 ? `<circle class="sn" cx="${sx}" cy="16" r="${r1(4.2 * sm)}"/>` : '',
    moon =
      sm > 0
        ? `<circle class="mn g0" cx="${mx}" cy="14" r="${R}"/>` +
          P(
            'mn',
            `M${mx} ${r1(14 - R)}A${R} ${R} 0 0 1 ${mx} ${r1(14 + R)}A${r1(R * 0.55)} ${R} 0 0 0 ${mx} ${r1(14 - R)}Z`,
          )
        : '';
  return (
    '<clipPath id="ca-svg-l"><rect x="6" y="7" width="51" height="34"/></clipPath><clipPath id="ca-svg-r"><rect x="63" y="7" width="51" height="34"/></clipPath>' +
    '<rect class="pl c" x="6" y="7" width="51" height="34" rx="1.5"/><rect class="pd c" x="63" y="7" width="51" height="34" rx="1.5"/>' +
    `<g clip-path="url(#ca-svg-l)">${sun}${ray ? P('sr', ray) : ''}${mt('ml', 'il', L)}${hor('il', L)}</g>` +
    `<g clip-path="url(#ca-svg-r)">${stars}${moon}${mt('md', 'ih', D)}${hor('ih', D)}</g>`
  );
}
