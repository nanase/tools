import { mod, P, r1 } from '../draw';

export const loop = 5.4;

/** フィボナッチ数の 1 周: 足す前の A・B と、書き戻す先（0 が A、1 が B） */
const TR: [number, number, number][] = [
  [0, 1, 0],
  [1, 1, 1],
  [1, 2, 0],
  [3, 2, 1],
  [3, 5, 0],
  [8, 5, 1],
];
const YA = 11,
  YB = 31;

/** 折れ線の道のりの割合 f の所 */
const along = (p: [number, number][], f: number): [number, number] => {
  const L = p.slice(1).map(([x, y], i) => Math.hypot(x - p[i][0], y - p[i][1]));
  let d = f * L.reduce((a, b) => a + b, 0);
  for (let i = 0; i < L.length; i++) {
    if (d <= L[i] || i === L.length - 1)
      return [p[i][0] + ((p[i + 1][0] - p[i][0]) * d) / L[i], p[i][1] + ((p[i + 1][1] - p[i][1]) * d) / L[i]];
    d -= L[i];
  }
  return p[0];
};

/* 4 ビット CPU の加算: 左の上が A、下が B のレジスタ（4 ビット、塗りが 1）、中央が ALU、右が出力の LED。
   和は LED の手前で折れ、下の線を回って A と B に交互に戻る。13 の次は桁があふれるので 0 と 1 から始め直す */
export function art(t: number): string {
  const u = mod(t / 0.9 + 3.62, 6),
    k = Math.floor(u),
    f = u - k,
    [a, b, to] = TR[k],
    sum = a + b,
    prev = k ? TR[k - 1][0] + TR[k - 1][1] : 13,
    wr = f > 0.93,
    val = [to === 0 && wr ? sum : a, to === 1 && wr ? sum : b],
    led = f > 0.45 ? sum : prev;
  let s = '';
  [YA, YB].forEach((y, r) => {
    s +=
      `<rect class="hd" x="11" y="${y - 6.5}" width="38" height="13" rx="1.5"/>` +
      (wr && to === r ? `<rect class="fa" x="11" y="${y - 6.5}" width="38" height="13" rx="1.5" opacity=".3"/>` : '') +
      `<rect class="${wr && to === r ? 'a' : 'c'}" x="11" y="${y - 6.5}" width="38" height="13" rx="1.5"/>`;
    for (let i = 0; i < 4; i++)
      s += `<rect class="${(val[r] >> (3 - i)) & 1 ? 'fb' : 'b t'}" x="${14 + i * 8.4}" y="${y - 3.4}" width="6.8" height="6.8"/>`;
  });
  const back: [number, number][] = [
    [79, 21],
    [84.5, 21],
    [84.5, 43.5],
    [5, 43.5],
    [5, to ? YB : YA],
    [10, to ? YB : YA],
  ];
  let tok = '';
  const sq = (c: string, [x, y]: [number, number]): string =>
    `<rect class="hd" x="${r1(x - 3.8)}" y="${r1(y - 3.8)}" width="7.6" height="7.6"/><rect class="${c}" x="${r1(x - 2.9)}" y="${r1(y - 2.9)}" width="5.8" height="5.8"/>`;
  if (f < 0.3) tok = sq('fb', [50 + 11 * (f / 0.3), YA]) + sq('fb', [50 + 11 * (f / 0.3), YB]);
  else if (f > 0.4 && !wr) tok = sq('fa', along(back, (f - 0.4) / 0.53));
  let l = '';
  [92, 99.4, 106.8, 114.2].forEach((x, i) => {
    l += `<circle class="${(led >> (3 - i)) & 1 ? 'fa' : 'c'}" cx="${x - 0.6}" cy="21" r="2.7"/>`;
  });
  const G = 'M61 4L79 13V29L61 38V25L65 21L61 17Z',
    hot = f >= 0.27 && f < 0.5;
  return (
    P('b', `M49 ${YA}H61M49 ${YB}H61`) +
    P(f > 0.4 ? 'a' : 'c', 'M79 21H88') +
    P(f > 0.4 ? 'a' : 'c', `M84.5 21V43.5H5V${to ? YB : YA}H11`) +
    P('c', to ? `M5 ${YB}V${YA}H11` : `M5 ${YB}H11`) +
    P('hd', G) +
    P('fa', G, ` opacity="${hot ? 0.5 : 0.2}"`) +
    P('c', G) +
    P('c', 'M72 17.5V24.5M68.5 21H75.5') +
    s +
    l +
    tok
  );
}
