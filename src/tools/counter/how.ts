/**
 * カウンタと分周のしくみの札: [見出し, 小さな図（SVG）, 一言, 押したときの動きの 1 周の秒数]。押すと動く部品には ct-k-* を付ける
 * （動きは style.css の keyframes、決まりは styles/how.css）
 */
const rd = (v: number): number => Math.round(v * 10) / 10;
const fig = (s: string): string => `<svg class="ct-mini" viewBox="0 0 120 64" aria-hidden="true">${s}</svg>`;

/** 波を左から描く時間の窓（1 周に対する割合 a〜b） */
interface Sweep {
  a: number;
  b: number;
}
/**
 * 矩形波を左から一定の速さで描く緩急。線の長さの割合（縦の辺では一気に進む）を、
 * x が x0〜x1 を窓 a〜b で等速に進むように並べた linear()。同じ速さの波は縦の辺が同じ時刻にそろう
 */
function sweepEase(xs: readonly number[], x0: number, x1: number, dy: number, w: Sweep): string {
  const total = x1 - x0 + xs.length * dy;
  const t = (x: number) => `${+((w.a + ((w.b - w.a) * (x - x0)) / (x1 - x0)) * 100).toFixed(1)}%`;
  const f = (l: number) => Math.round((l / total) * 1000) / 1000;
  const pts = ['0', `0 ${t(x0)}`];
  for (const [i, x] of xs.entries()) {
    const l = x - x0 + i * dy;
    pts.push(`${f(l)} ${t(x)}`, `${f(l + dy)} ${t(x)}`);
  }
  pts.push(`1 ${t(x1)}`, '1');
  return `linear(${pts.join(',')})`;
}

/** 小さな矩形波。x0〜x1、上 yh・下 yl、周期 p [px]、位相 ph [px]。w を渡すと押したときに左から描く */
function sq(x0: number, x1: number, yh: number, yl: number, p: number, ph = 0, cls = 'hw on', w?: Sweep): string {
  const half = p / 2;
  const xs: number[] = [];
  let d = `M${x0} ${yh}`,
    v = 1,
    nx = x0 + (half - (ph % half));
  while (nx < x1) {
    d += `H${rd(nx)}V${v ? yl : yh}`;
    xs.push(rd(nx));
    v ^= 1;
    nx += half;
  }
  const k = w ? ` ct-k-draw" pathLength="1" style="--how-e:${sweepEase(xs, x0, x1, yl - yh, w)}` : '';
  return `<path class="${cls}${k}" d="${d}H${x1}"/>`;
}
/** 矢じり（先端 x, y・向き a） */
function ah(x: number, y: number, a: number, cls: string, s = 6): string {
  const c = Math.cos(a),
    n = Math.sin(a),
    bx = x - c * s,
    by = y - n * s;
  return `<path class="${cls}" d="M${rd(x)} ${rd(y)}L${rd(bx - n * s * 0.5)} ${rd(by + c * s * 0.5)}L${rd(bx + n * s * 0.5)} ${rd(by - c * s * 0.5)}Z"/>`;
}

export const HOW: readonly (readonly [string, string, string, number])[] = [
  [
    '水晶の 32768 Hz',
    fig(
      '<path class="hw" d="M44 10V44M76 10V44"/><rect class="hx ct-k-buzz" x="52" y="14" width="16" height="26"/><text class="ht ct-k-late" x="60" y="60" text-anchor="middle">32768 = 2<tspan dy="-5" font-size="8">15</tspan></text>',
    ),
    '時計に使われる水晶の周波数 32,768 Hz は、2 を 15 回掛けた数です。',
    4,
  ],
  [
    'T フリップフロップ',
    fig(
      `${sq(8, 112, 10, 24, 16, 8, 'hw in', { a: 0, b: 0.65 })}${sq(8, 112, 38, 52, 32, 16, 'hw on', { a: 0, b: 0.65 })}<path class="hg" d="M16 6V58M32 6V58M48 6V58M64 6V58M80 6V58M96 6V58"/>`,
    ),
    'T フリップフロップは入力の立ち上がりのたびに出力を反転します。',
    4.5,
  ],
  [
    '15 段で 1 Hz',
    fig(
      `${sq(8, 112, 6, 14, 4, 0, 'hw in')}${sq(8, 112, 24, 32, 16, 4, 'hw on', { a: 0, b: 0.4 })}${sq(8, 82, 42, 50, 64, 16, 'hw on', { a: 0.3, b: 0.65 })}<text class="ht ct-k-tip" x="112" y="50" text-anchor="end">1 Hz</text>`,
    ),
    '1 段ごとに周波数が半分になり、15 段つなぐとちょうど 1 Hz になります。',
    5,
  ],
  [
    '10 進と 6 進',
    fig(
      `<text class="ht" x="14" y="30">0 1 2 … 9</text><path class="hw on ct-k-back" pathLength="1" d="M96 34Q104 50 60 50Q16 50 20 40"/>${ah(20, 37, -Math.PI / 2, 'ha on ct-k-tip')}<text class="ht" x="106" y="30" text-anchor="end">→ 0</text>`,
    ),
    '秒と分の 1 の位は 0〜9 を、10 の位は 0〜5 をくり返して 0 に戻るたびに桁上げします。',
    4,
  ],
  [
    '24 で 0 に戻す',
    fig(
      `<text class="ht" x="60" y="24" text-anchor="middle">23:59:59</text><g class="ct-k-fall"><path class="hw" d="M60 30V38"/>${ah(60, 43, Math.PI / 2, 'ha')}</g><text class="ht on ct-k-drop" x="60" y="58" text-anchor="middle">00:00:00</text>`,
    ),
    '時は 24 進で数えるので、23:59:59 の次は 00:00:00 に戻ります。',
    3.5,
  ],
];
