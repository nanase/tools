/**
 * 「しくみ」の 6 つの図（ビルド時に SVG にする）。
 * 動く部品には owr-k-* を付ける（動きは style.css の keyframes、決まりは styles/how.css）。
 * owr-k-q1〜q6 は、1 周の 65% を 6 つに分けた q 番目の時点で一度に切り替える
 */
import { miniSvg } from '@lib/bus/mini';

const W = 150;
const svg = (body: string): string => miniSvg('ow-mini', W, 70, body);
const text = (x: number, y: number, t: string, c = ''): string =>
  `<text x="${x}" y="${y}" class="ow-mt${c && ` ${c}`}">${t}</text>`;
const path = (c: string, d: string): string => `<path class="${c}" d="${d}"/>`;
/** 始めから順に引かれる線 */
const draw = (c: string, d: string): string => `<path pathLength="1" class="${c} owr-k-draw" d="${d}"/>`;
const dot = (x: number, y: number, c: string): string => `<circle cx="${x}" cy="${y}" r="3" class="${c}"/>`;

/** 寄生電源。上がデータ線、下がコンデンサの電圧。High の間に上がり、Low の間に下がる */
export function chargeFig(): string {
  return svg(
    path('ow-l0 ow-dash', 'M52 6V62M82 6V62M112 6V62') +
      draw('ow-l2', 'M22 12H52V28H82V12H112V28H144') +
      `<path class="owr-fc owr-k-wipe" d="M22 62V54L34 44L52 42L82 53L94 44L112 42L144 54V62Z"/>` +
      draw('owr-lc', 'M22 54L34 44L52 42L82 53L94 44L112 42L144 54') +
      text(37, 25, '充電', 'owr-tc') +
      text(97, 25, '充電', 'owr-tc'),
  );
}

/** 0 と 1 の Low の長さ。どちらも同じ時刻に読む */
export function writeFig(): string {
  const row = (y: number, low: number, v: string, at: number) =>
    text(12, y + 13, v, 'owr-tb') +
    path('ow-l2', `M24 ${y}H36M${low} ${y}H144`) +
    draw('owr-lm', `M36 ${y}V${y + 16}H${low}V${y}`) +
    dot(78, at, `owr-fs owr-k-pop owr-k-q4`);
  return svg(
    path('owr-ls ow-dash', 'M78 5V56') + row(9, 120, '0', 25) + row(36, 46, '1', 36) + text(78, 67, '30 µs', 'owr-ts'),
  );
}

/** センサの送信。短い Low の後、0 のときだけセンサが Low を保つ */
export function readFig(): string {
  const row = (y: number, end: number, v: string, at: number) =>
    text(12, y + 13, v, 'owr-tb owr-ts') +
    path('ow-l2', `M24 ${y}H36M${end} ${y}H144`) +
    draw('owr-lm', `M36 ${y}V${y + 16}H46${end > 46 ? '' : `V${y}`}`) +
    (end > 46 ? path('owr-ls owr-k-fade owr-k-q3', `M46 ${y + 16}H${end}V${y}`) : '') +
    dot(64, at, 'owr-fm owr-k-pop owr-k-q4');
  return svg(
    path('owr-lm ow-dash', 'M64 5V56') + row(9, 100, '0', 25) + row(36, 46, '1', 36) + text(64, 67, '15 µs', 'owr-tm'),
  );
}

/** ROM コード。一致した側だけが残る */
export function romFig(): string {
  const chip = (y: number, code: string, on: boolean) =>
    `<g class="${on ? '' : 'owr-off owr-k-dim owr-k-q4'}"><rect x="84" y="${y}" width="60" height="24" rx="4" class="owr-b${on ? ' owr-ls' : ''}"/>${text(114, y + 15.5, code)}</g>`;
  return svg(
    `<rect x="6" y="23" width="48" height="24" rx="4" class="owr-b owr-lm"/>` +
      text(30, 38.5, '28 1C', 'owr-tm') +
      draw('ow-l2', 'M54 35H69V17H84M69 35V53H84') +
      chip(5, '28 3F', false) +
      chip(41, '28 1C', true),
  );
}

/** 2 台が同時に送信したビットと、データ線の値 */
export function andFig(): string {
  const a = '0110',
    b = '0011',
    x0 = 48,
    u = 24;
  const cells = (bits: string, y: number, c: string, k: (i: number) => string) =>
    [...bits]
      .map(
        (v, i) =>
          `<g class="${k(i)}"><rect x="${x0 + i * u}" y="${y}" width="20" height="17" rx="2" class="${v === '1' ? `${c} owr-on` : c}"/>${text(x0 + i * u + 10, y + 12.5, v, v === '1' ? 'owr-t1' : '')}</g>`,
      )
      .join('');
  const line = [...a].map((v, i) => (v === '1' && b[i] === '1' ? '1' : '0')).join('');
  return svg(
    text(23, 15, 'センサ 1', 'owr-s9') +
      cells(a, 3, 'owr-cs', () => '') +
      text(23, 36, 'センサ 2', 'owr-s9') +
      cells(b, 24, 'owr-cs', () => '') +
      path('ow-l0 ow-dash', 'M4 45H146') +
      text(23, 61, 'データ線', 'owr-s9') +
      cells(line, 49, 'owr-cl', (i) => `owr-k-fade owr-k-q${i + 2}`),
  );
}

/** 強いプルアップ。抵抗と並ぶスイッチを閉じる */
export function strongFig(): string {
  return svg(
    text(14, 38, '5 V') +
      path('ow-l0', 'M26 34H36M36 16V52M36 16H50M82 16H96V52M96 34H112') +
      `<rect x="50" y="10" width="32" height="12" rx="2" class="owr-b ow-l0"/>` +
      text(66, 19.8, '抵抗', 'owr-s9') +
      path('ow-l0', 'M36 52H54M78 52H96') +
      path('owr-lc owr-w owr-k-close', 'M54 52H78') +
      draw('owr-lc owr-w', 'M26 34H36V52H54M78 52H96V34H112') +
      dot(54, 52, 'owr-fc1') +
      dot(78, 52, 'owr-fc1') +
      `<rect x="112" y="22" width="34" height="24" rx="4" class="owr-b owr-ls"/>` +
      text(129, 37.5, 'センサ', 'owr-s9'),
  );
}
