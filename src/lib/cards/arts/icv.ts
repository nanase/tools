import { mod, P, r1 } from '../draw';

export const loop = 4;

const HEAD =
    'M-15.5 -3L-14.7 -15.5L-6.5 -10.5Q0 -12 6.5 -10.5L14.7 -15.5L15.5 -3Q17 5 11.5 10Q6 14.5 0 14.5Q-6 14.5 -11.5 10Q-17 5 -15.5 -3Z',
  FACE =
    'M-9.4 -0.5a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0 -5.2 0ZM4.2 -0.5a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0 -5.2 0ZM-2.4 5.5H2.4L0 8.3Z',
  W = 36,
  Y0 = 6,
  XL = 4,
  XR = 80,
  /** 窓の 1 辺。6×6 か所を順に計算する */
  WS = 6;
const clip = (x: number, y: number, w: number, h: number, body: string): string =>
  w > 0 && h > 0 ? `<svg x="${x}" y="${y}" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}">${body}</svg>` : '';
const EDGE = `<g transform="translate(${XR + W / 2} 24.5)">${P('a', HEAD + FACE)}</g>`;
/** カーネル: 中央 +8、周り −1（エッジ検出） */
const KX = 47.5,
  KC = 8,
  cells = (f: (i: number) => boolean, d: (x: number, y: number) => string): string =>
    Array.from({ length: 9 }, (_, i) => (f(i) ? d(KX + (i % 3) * KC, 12 + Math.floor(i / 3) * KC) : '')).join('');
const KERNEL =
  P(
    'fb',
    cells(
      (i) => i !== 4,
      (x, y) => `M${x} ${y}h${KC}v${KC}h-${KC}Z`,
    ),
    ' fill-opacity=".22"',
  ) +
  P(
    'fa',
    cells(
      (i) => i === 4,
      (x, y) => `M${x} ${y}h${KC}v${KC}h-${KC}Z`,
    ),
  ) +
  P(
    'b',
    cells(
      (i) => i !== 4,
      (x, y) => `M${x + 2.4} ${y + 4}h3.2`,
    ),
  ) +
  P('hd', 'M58.6 20.8h1.8v2.3h2.3v1.8h-2.3v2.3h-1.8v-2.3h-2.3v-1.8h2.3Z') +
  P('c t', `M${KX} 12h24v24h-24ZM${KX + 8} 12v24M${KX + 16} 12v24M${KX} 20h24M${KX} 28h24`);

/* 画像の畳み込み: 塗った絵・エッジ検出のカーネル・輪郭だけの出力を、式の形に並べる。
   窓が左の絵を左上から順に動き、右に出力ができていく */
export function art(t: number): string {
  const f = mod(Math.floor(t * 12 + 1e-9) + 40, 48),
    n = Math.min(35, f),
    row = Math.floor(n / 6),
    wx = (n % 6) * WS,
    wy = Y0 + row * WS,
    fade = f >= 44 ? r1((48 - f) / 5) : 1,
    out = clip(XR, Y0, W, row * WS, EDGE) + clip(XR, wy, wx + WS, WS, EDGE);
  let s = `<g transform="translate(${XL + W / 2} 24.5)">${P('fb', HEAD)}${P('hd', FACE)}</g>`;
  s += P('c t', `M${XL} ${Y0}h${W}v${W}h-${W}ZM${XR} ${Y0}h${W}v${W}h-${W}Z`) + KERNEL;
  /* ＊ と ＝ */
  s += P('c t', 'M43.7 21.4V26.6M41.5 22.7L45.9 25.3M41.5 25.3L45.9 22.7') + P('c t', 'M73.6 22.6h4M73.6 25.4h4');
  s += fade < 1 ? `<g opacity="${fade}">${out}</g>` : out;
  if (f < 36)
    for (const x of [XL, XR])
      s += P('hl', `M${x + wx} ${wy}h${WS}v${WS}h-${WS}Z`) + P('kr', `M${x + wx} ${wy}h${WS}v${WS}h-${WS}Z`);
  return s;
}
