/**
 * カウンタと分周のしくみ: [見出し, 小さな図（SVG）, 一言, 押したときの動きの 1 周の秒数]。押すと動く部品には ct-k-* を付ける
 * （動きは style.css の keyframes、決まりは styles/how.css）
 */
import { lin, SEG7 } from './solid';

const rd = (v: number): number => Math.round(v * 10) / 10;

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

/** グラデーションの id を図ごとに分ける（k は図の名前） */
const uid = (s: string, k: string) => s.replace(/id="ct-/g, `id="${k}-`).replace(/url\(#ct-/g, `url(#${k}-`);
const svg = (k: string, defs: string, s: string): string =>
  uid(`<svg class="ct-mini" viewBox="0 0 150 92" aria-hidden="true"><defs>${defs}</defs>${s}</svg>`, k);
/** 点いた数字の 7 セグメント（小さいので線で描く） */
function seg(x: number, y: number, w: number, h: number, n: number): string {
  const t = w * 0.19,
    m = y + h / 2,
    a = t * 0.62,
    L: Record<string, string> = {
      a: `M${x + a} ${y}H${x + w - a}`,
      g: `M${x + a} ${m}H${x + w - a}`,
      d: `M${x + a} ${y + h}H${x + w - a}`,
      f: `M${x} ${y + a}V${m - a}`,
      b: `M${x + w} ${y + a}V${m - a}`,
      e: `M${x} ${m + a}V${y + h - a}`,
      c: `M${x + w} ${m + a}V${y + h - a}`,
    };
  const pick = (on: boolean) =>
    Object.keys(L)
      .filter((k) => SEG7[n].includes(k) === on)
      .map((k) => L[k])
      .join('');
  const p = (d: string, c: string) => `<path d="${d}" stroke="${c}" stroke-width="${+t.toFixed(2)}" fill="none"/>`;
  return p(pick(false), '#352a2b') + p(pick(true), '#ff7a38');
}
const led = (x: number, y: number, r: number, on: string, dark: string) =>
  `<circle cx="${x}" cy="${y}" r="${r + 1.6}" fill="#0e1214"/><circle cx="${x}" cy="${y}" r="${r}" fill="${dark}"/><circle cx="${x}" cy="${y}" r="${r * 0.72}" fill="${on}"/>`;
/** 黒い表示器（上の面つき） */
const plate = (x: number, y: number, w: number, h: number) =>
  `<path d="M${x} ${y}l4 -5h${w - 8}l4 5Z" fill="#4b4447"/><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#1c1719"/><rect x="${x}" y="${y + h}" width="${w}" height="2.5" fill="#000" opacity=".18"/>`;
const digits = (x: number, y: number, w: number, h: number, t: string): string => {
  let s = '';
  for (const c of t) {
    if (c === ':') {
      s += `<circle cx="${x + 1.6}" cy="${y + h * 0.32}" r="1.1" fill="#ff7a38"/><circle cx="${x + 1.6}" cy="${y + h * 0.68}" r="1.1" fill="#ff7a38"/>`;
      x += 6;
    } else {
      s += seg(x, y, w, h, Number(c));
      x += w + 4.6;
    }
  }
  return s;
};

const tine = (y: number, r: number) =>
  `<g class="ct-k-tine" style="--r:${r}deg;transform-origin:96px ${y + 3.5}px"><rect x="32" y="${y}" width="68" height="7" fill="url(#ct-q2)"/><path d="M41 ${y + 3.5}H98" stroke="#c79a3e" stroke-width="1.8"/></g>`;

export const HOW: readonly (readonly [string, string, string, number])[] = [
  [
    '水晶の 32768 Hz',
    svg(
      'cha1',
      lin('ct-can', [
        [0, '#8d969c'],
        [0.3, '#dbe2e5'],
        [0.62, '#98a2a9'],
        [1, '#5d676e'],
      ]) +
        lin('ct-q2', [
          [0, '#e2f1f6'],
          [1, '#a9cddb'],
        ]),
      `<ellipse cx="74" cy="58" rx="58" ry="5" fill="#000" opacity=".14"/><path d="M117 27.500H140M117 42.500H140" stroke="#a5afb4" stroke-width="2.600" stroke-linecap="round"/><path d="M116 14H28q-13 0 -13 13v16q0 13 13 13h88Z" fill="url(#ct-can)"/><rect x="111" y="12.500" width="8" height="45" rx="1.500" fill="#7d878d"/><rect x="22" y="19.500" width="85" height="31" rx="7" fill="#eef2f3"/><rect x="24" y="21.500" width="81" height="27" rx="5" fill="#20282d"/><rect x="94" y="26" width="11" height="18" fill="#b9d8e3"/>${tine(26, 1.6)}${tine(37, -1.6)}<text class="ht ct-k-late" x="75" y="82" text-anchor="middle">32768 = 2<tspan dy="-5" font-size="9.5">15</tspan></text>`,
    ),
    '時計に使われる水晶の周波数 32,768 Hz は、2 を 15 回掛けた数です。',
    4,
  ],
  [
    'T フリップフロップ',
    svg(
      'cha2',
      '',
      /* T フリップフロップの IC と、入力・出力の波形 */
      `<path d="M10 20l5 -6h34l-5 6Z" fill="#4a5156"/><path d="M44 20l5 -6v52l-5 7Z" fill="#15181a"/><rect x="10" y="20" width="34" height="53" fill="#2b3033"/>${[
        27, 65,
      ]
        .map(
          (y) =>
            `<rect x="4" y="${y - 2}" width="6" height="4" fill="#aab3b7"/><rect x="49" y="${y - 3}" width="5" height="4" fill="#aab3b7"/>`,
        )
        .join(
          '',
        )}<text class="ct-ht" x="27" y="50" text-anchor="middle">T</text>${led(20, 28, 3, '#74cfe6', '#24596a')}${led(34, 65, 3, '#ff9a58', '#a8481c')}<path class="hg" d="M76 10V80M94 10V80M112 10V80M130 10V80"/>${sq(58, 146, 16, 36, 18, 9, 'hw in', { a: 0, b: 0.65 })}${sq(58, 146, 54, 74, 36, 18, 'hw on', { a: 0, b: 0.65 })}`,
    ),
    'T フリップフロップは入力が 0 から 1 に変わる（立ち上がる）たびに出力を反転します。',
    4.5,
  ],
  [
    '15 段で 1 Hz',
    svg(
      'cha3',
      '',
      /* 1 段下りるごとに周期が 2 倍になる。手前の面に波形を描き、上の図と同じく、上の段の立ち下がり（反転出力の立ち上がり）で反転させる。
         先頭の段だけは水晶の立ち上がりで反転する。位相は段の横のずれ（10）を含めて合わせる */
      [0, 1, 2]
        .map((r) => {
          const x = 24 - r * 10,
            y = 14 + r * 27,
            w = 116,
            fl = 88 - (2 - r) * 9;
          return `<path d="M${x} ${y}l10 -9h${w}l-10 9Z" fill="var(--ct-st-t)"/><path d="M${x + w} ${y}l10 -9V${fl - 9}l-10 9Z" fill="var(--ct-st-s)"/><rect x="${x}" y="${y}" width="${w}" height="${fl - y}" fill="var(--ct-st-f)"/>${
            r === 0
              ? sq(x + 5, x + w - 5, y + 4, y + 13, 8, 0, 'hw in')
              : r === 1
                ? sq(x + 5, x + w - 5, y + 4, y + 13, 16, 6, 'hw on', { a: 0, b: 0.4 })
                : `${sq(x + 5, x + 74, y + 5, y + 14, 32, 4, 'hw on', { a: 0.3, b: 0.65 })}<text class="ht ct-k-tip" x="${x + w - 5}" y="${y + 14}" text-anchor="end">1 Hz</text>`
          }`;
        })
        .join(''),
    ),
    '1 段ごとに周波数が半分になり、15 段つなぐとちょうど 1 Hz になります。',
    5,
  ],
  [
    '10 進と 6 進',
    svg(
      'cha4',
      '',
      /* 1 の位の 10 進と、10 の位の 6 進 */
      [
        ['10', '9', 7],
        ['6', '5', 52],
      ]
        .map(([nm, last, y0]) => {
          const y = Number(y0);
          return `<text class="ht" x="34" y="${y + 18}" text-anchor="end">${nm}<tspan dx="2">進</tspan></text>${[
            '0',
            '1',
            '2',
            '…',
            String(last),
          ]
            .map((n, i) => {
              const x = 39 + i * 22 - (i > 2 ? 1 : 0);
              return n === '…'
                ? `<text class="ht" x="${x + 9}" y="${y + 18}" text-anchor="middle">…</text>`
                : `${plate(x, y, 19, 26)}${seg(x + 5, y + 5, 9, 16, Number(n))}`;
            })
            .join(
              '',
            )}<path class="hw on ct-k-back" pathLength="1" d="M135 ${y + 30}V${y + 35}H48.500V${y + 33}"/><path class="ha on ct-k-tip" d="M48.500 ${y + 28}l-3 6h6Z"/>`;
        })
        .join(''),
    ),
    '秒と分の 1 の位は 0〜9 を、10 の位は 0〜5 を繰り返して 0 に戻るたびに桁上げします。',
    4,
  ],
  [
    '24 で 0 に戻す',
    svg(
      'cha5',
      '',
      `${plate(12, 8, 126, 30)}${digits(21, 14, 11.5, 18, '23:59:59')}<g class="ct-k-fall"><path class="hw" d="M75 42V46"/><path class="ha" d="M75 52l-3.500 -7h7Z"/></g><g class="ct-k-drop">${plate(12, 59, 126, 30)}${digits(21, 65, 11.5, 18, '00:00:00')}</g>`,
    ),
    '時は 24 進で数えるので、23:59:59 の次は 00:00:00 に戻ります。',
    3.5,
  ],
];
