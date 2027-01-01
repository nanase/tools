/**
 * しくみの工程。絵は viewBox 0 0 160 86 の SVG の中身で、線と塗りの class は style.css の .tpn-how にある:
 * tpn-h-l 線、tpn-h-f 塗り、tpn-h-d 補助の破線、tpn-h-w ガラスなどの輪郭。
 * 色は包む g の tpn-h-tx（送信電極）・tpn-h-rx（受信電極）・tpn-h-hit（指と検出した位置）・tpn-h-bad（誤検出）で決める
 */
import type { HowStep } from '@lib/ui/how';

type Tone = 'tx' | 'rx' | 'hit' | 'bad';
const svg = (s: string): string => `<svg class="tpn-fg" viewBox="0 0 160 86" aria-hidden="true">${s}</svg>`;
const tone = (t: Tone, s: string): string => `<g class="tpn-h-${t}">${s}</g>`;
const text = (x: number, y: number, s: string, c = ''): string => `<text class="${c}" x="${x}" y="${y}">${s}</text>`;
const path = (c: string, d: string, style = ''): string =>
  `<path class="${c}"${style && ` style="${style}"`} d="${d}"/>`;
const rect = (c: string, x: number, y: number, w: number, h: number, style = ''): string =>
  `<rect class="${c}"${style && ` style="${style}"`} x="${x}" y="${y}" width="${w}" height="${h}"/>`;
const dot = (c: string, x: number, y: number, r: number): string =>
  `<circle class="${c}" cx="${x}" cy="${y}" r="${r}"/>`;
/** 1 周の a% から b% までの間に動かす */
const span = (a: number, b: number): string => `--how-e:linear(0,0 ${a}%,1 ${b}%,1)`;
/** a% から b% までの間だけ、初めの姿にする */
const during = (a: number, b: number): string => `--how-e:linear(1,1 ${a}%,0 ${a}%,0 ${b}%,1 ${b}%,1)`;
const appear = (a: number, s: string): string => `<g class="tpn-k-in" style="${span(a, a + 5)}">${s}</g>`;

/* 1: 指が下りると、外側の電気力線が受信電極から指へ移る */
function nearby(): string {
  const mirror = (f: (m: 1 | -1) => string): string => f(-1) + f(1),
    at = (m: 1 | -1, x: number): number => 80 + m * x;
  const outer = mirror((m) => path('tpn-h-l', `M${at(m, 9)} 62C${at(m, 14)} 26 ${at(m, 52)} 26 ${at(m, 56)} 62`)),
    inner = mirror((m) => path('tpn-h-l', `M${at(m, 14)} 62C${at(m, 18)} 50 ${at(m, 38)} 50 ${at(m, 42)} 62`)),
    caught = mirror(
      (m) =>
        path('tpn-h-l tpn-k-in', `M${at(m, 9)} 62C${at(m, 9)} 56 ${at(m, 8)} 52 ${at(m, 7)} 47.5`, span(30, 42)) +
        path('tpn-h-l tpn-k-in', `M${at(m, 3)} 62V48`, span(30, 42)),
    );
  return svg(
    tone('rx', `<g class="tpn-h-gone tpn-k-gone" style="${span(28, 44)}">${outer}</g>${inner}`) +
      tone('hit', caught) +
      path('tpn-h-w', 'M4 52H156') +
      tone('tx', rect('tpn-h-f', 62, 62, 36, 6)) +
      tone('rx', rect('tpn-h-f', 8, 62, 44, 6) + rect('tpn-h-f', 108, 62, 44, 6)) +
      text(80, 80, '送信電極', 'tpn-h-ctx') +
      text(30, 80, '受信電極', 'tpn-h-crx') +
      text(130, 80, '受信電極', 'tpn-h-crx') +
      `<g class="tpn-k-down" style="${span(6, 34)}">${path('tpn-h-skin', 'M60 -2V28C60 42 69 47 80 47S100 42 100 28V-2Z')}${text(80, 24, '指')}</g>`,
  );
}

/* 2: 送信電極を上から 1 本ずつ選び、その行の交点を一度に測る */
function scan(): string {
  const [x0, y0, px, py, nx, ny] = [42, 14, 22, 17, 5, 4],
    hit = [
      [0, 0.05, 0.1, 0.05, 0],
      [0, 0.15, 0.6, 0.25, 0],
      [0, 0.25, 1, 0.4, 0.05],
      [0, 0.05, 0.2, 0.1, 0],
    ];
  let rows = '',
    cells = '';
  for (let j = 0; j < ny; j++) {
    const y = y0 + j * py,
      a = 4 + j * 15;
    rows +=
      path('tpn-h-l tpn-h-thin', `M30 ${y}H142`) +
      path('tpn-h-l tpn-h-bold tpn-k-lit', `M30 ${y}H142`, during(a, a + 15));
    for (let i = 0; i < nx; i++)
      cells += `<g class="tpn-k-in" style="${span(a + 5, a + 8)}"><circle class="tpn-h-cell" cx="${x0 + i * px}" cy="${y}" r="5"/><circle class="tpn-h-f" opacity="${hit[j][i]}" cx="${x0 + i * px}" cy="${y}" r="5"/></g>`;
  }
  const cols = Array.from({ length: nx }, (_, i) => path('tpn-h-l tpn-h-thin', `M${x0 + i * px} 5V74`)).join('');
  return svg(
    tone('rx', cols) +
      tone('tx', rows) +
      tone('hit', cells) +
      text(15, 42, '送信', 'tpn-h-ctx') +
      text(86, 83, '受信', 'tpn-h-crx'),
  );
}

/* 3: 中央と両隣の減少量の重心。中央の電極から、減少量の大きい隣の側へずれる */
function centroid(): string {
  const pitch = 25,
    v = [3, 11, 42, 29, 5],
    base = 66,
    mid = 80 + (pitch * (v[3] - v[1])) / (v[1] + v[2] + v[3]);
  const bars = v
    .map((h, i) => {
      const s = `--tpn-y:${base}px;${span(4, 30)}`;
      return rect(
        `${i && i < 4 ? 'tpn-h-f' : 'tpn-h-f tpn-h-weak'} tpn-k-rise`,
        80 + (i - 2) * pitch - 8,
        base - h,
        16,
        h,
        s,
      );
    })
    .join('');
  return svg(
    tone('rx', bars) +
      path('tpn-h-w', `M12 ${base}H148`) +
      tone('hit', appear(42, path('tpn-h-l', `M${mid.toFixed(1)} 16V${base}`) + text(mid, 11, '重心', 'tpn-h-c'))) +
      path('tpn-h-w tpn-h-thin', `M30 ${base + 4}v5M55 ${base + 4}v5M30 ${base + 6.5}H55`) +
      text(59, base + 15, '電極の間隔 5 mm', 'tpn-h-left'),
  );
}

/* 4: 2 本の指。電極ごとに測ると 4 点、交点ごとに測ると 2 点になる */
function pair(): string {
  const p = 13,
    at = (x0: number, i: number): number => x0 + i * p,
    y0 = 12,
    cols = [1, 3],
    rows = [3, 1];
  const net = (x0: number): string =>
    Array.from({ length: 5 }, (_, i) =>
      path('tpn-h-w tpn-h-faint', `M${at(x0, i)} 5V71M${x0 - 7} ${y0 + i * p}H${x0 + 59}`),
    ).join('');
  const [a, b] = [21, 87];
  const lines =
    tone('rx', cols.map((i) => path('tpn-h-l tpn-h-bold tpn-k-in', `M${at(a, i)} 5V71`, span(6, 12))).join('')) +
    tone(
      'tx',
      rows.map((j) => path('tpn-h-l tpn-h-bold tpn-k-in', `M${a - 7} ${y0 + j * p}H${a + 59}`, span(20, 26))).join(''),
    );
  const pts = (x0: number, from: number): string =>
    appear(from, tone('hit', cols.map((i, n) => dot('tpn-h-f', at(x0, i), y0 + rows[n] * p, 5)).join('')));
  const wrong = appear(
    40,
    tone('bad', cols.map((i, n) => dot('tpn-h-ring', at(a, i), y0 + rows[1 - n] * p, 5)).join('')),
  );
  return svg(
    net(a) + net(b) + lines + pts(a, 40) + wrong + pts(b, 50) + text(47, 83, '自己容量') + text(113, 83, '相互容量'),
  );
}

export const STEPS: readonly HowStep[] = [
  {
    h: '指に向かう電気力線',
    fig: nearby(),
    anim: 4,
    p: '指が近づくと電気力線の一部が指に向かい、送信電極と受信電極の間の静電容量が減ります。',
  },
  {
    h: 'すべての交点の測定',
    fig: scan(),
    anim: 4.5,
    p: '送信電極に 1 本ずつ順に電圧を加え、受信電極との交点ごとに静電容量を測ります。',
  },
  {
    h: '電極の間の位置の計算',
    fig: centroid(),
    anim: 3.5,
    p: '隣り合う交点の静電容量の減少量から重心を求めると、電極の間隔より細かい位置が分かります。',
  },
  {
    h: '2 本の指の区別',
    fig: pair(),
    anim: 4.5,
    p: '電極ごとに測る自己容量では指のない 2 点も候補になり、交点ごとに測ると区別できます。',
  },
];
