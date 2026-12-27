/**
 * 「SPI のしくみ」の図のうち、機器とレジスタの見える 5 つ（ビルド時に SVG にする）。
 * 機器はバスの図と同じ、手前を切った IC で描く
 */
import { miniSvg } from '@lib/bus/mini';
import { CELL_SHADE, IC } from './paint';

const poly = (ps: readonly (readonly number[])[], fill: string) =>
  `<polygon points="${ps.map((p) => p.join(',')).join(' ')}" fill="${fill}"/>`;
const rect = (x: number, y: number, w: number, h: number, fill: string, a = '') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"${a && ` ${a}`}/>`;
/** 始めから順に引かれる線。k は動きの時点の class */
const draw = (c: string, d: string, k = '') =>
  `<path pathLength="1" class="${c} spi-h-w spi-k-draw${k ? ` ${k}` : ''}" d="${d}"/>`;
const line = (c: string, d: string) => `<path class="${c} spi-h-w" d="${d}"/>`;
/** 矢じり。k は出る時点の class */
const head = (c: string, x: number, y: number, dx: number, dy: number, k = '') =>
  `<polygon class="${c}${k ? ` spi-k-fade ${k}` : ''}" points="${[
    [x, y],
    [x - dx * 6 - dy * 3.6, y - dy * 6 + dx * 3.6],
    [x - dx * 6 + dy * 3.6, y - dy * 6 - dx * 3.6],
  ]
    .map((p) => p.join(','))
    .join(' ')}"/>`;

/** 手前を切った IC。(x, y) から幅 w・高さ h の正面に、奥行き 4 の上と右の面を付ける */
function box(x: number, y: number, w: number, h: number, edge = 3): string {
  return (
    poly(
      [
        [x, y],
        [x + 4, y - 4],
        [x + w + 4, y - 4],
        [x + w, y],
      ],
      IC.roof,
    ) +
    poly(
      [
        [x + w, y],
        [x + w + 4, y - 4],
        [x + w + 4, y + h - 4],
        [x + w, y + h],
      ],
      IC.side,
    ) +
    rect(x, y, w, h, IC.front) +
    rect(x, y, w, 0.8, IC.rim) +
    rect(x + edge, y + edge, w - 2 * edge, h - 2 * edge, IC.well) +
    rect(x + edge, y + h - edge - 2, w - 2 * edge, 2, IC.floor)
  );
}
/** ビットのマス。m マスタの色、s スレーブの色。c は動きの class */
function bit(x: number, y: number, w: number, h: number, k: 'm' | 's', c = ''): string {
  const d = 1.6,
    cls = `class="spi-h-b sp-f${k}${c ? ` ${c}` : ''}"`;
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.2" ${cls}/><rect x="${x}" y="${y + h - d}" width="${w}" height="${d}" fill="#000" opacity="${CELL_SHADE}"/>`;
}
/** 遅れて現れるマス */
const late = (s: string) => `<g class="spi-k-late">${s}</g>`;
/** 箱の中に書く、機器の名前（縦書き） */
const tall = (x: number, y: number, t: string) => `<text x="${x}" y="${y}" class="sp-mt spi-vt spi-h-n">${t}</text>`;
const text = (x: number, y: number, t: string) => `<text x="${x}" y="${y}" class="sp-mt">${t}</text>`;

/** 4 本の線 */
export function wiresFig(): string {
  const row = (y: number, c: string, f: string, t: string, back: boolean, e: string, a: string) =>
    (back ? draw(c, `M112 ${y}H48`, e) : draw(c, `M38 ${y}H104`, e)) +
    head(f, back ? 43 : 109, y, back ? -1 : 1, 0, a) +
    text(76, y - 3.4, t);
  return miniSvg(
    'sp-mini',
    150,
    66,
    box(6, 8, 30, 54) +
      box(110, 8, 30, 54) +
      tall(21, 35, 'マスタ') +
      tall(125, 35, 'スレーブ') +
      row(17, 'sp-l1', 'spi-h-f1', 'SCK', false, 'spi-k-e1', 'spi-k-a1') +
      row(30, 'sp-lm', 'sp-fm', 'MOSI', false, 'spi-k-e2', 'spi-k-a2') +
      row(43, 'sp-ls', 'sp-fs', 'MISO', true, 'spi-k-e2', 'spi-k-a2') +
      row(56, 'sp-l2', 'spi-h-f2', 'CS', false, 'spi-k-e3', 'spi-k-a3'),
  );
}
/** CS で選ぶ。選ばれた 1 台だけが応答し、中のビットに色が付く */
export function csFig(): string {
  const dev = (x: number, on: boolean) =>
    box(x, 40, 26, 22) +
    (on ? `<rect x="${x}" y="40" width="26" height="22" rx="1" class="sp-box sp-on spi-k-sel"/>` : '') +
    [0, 1, 2]
      .map((k) => (on ? late(bit(x + 4.5 + k * 6, 47, 5, 8, 's')) : rect(x + 4.5 + k * 6, 47, 5, 8, '#4a5258')))
      .join('');
  return miniSvg(
    'sp-mini',
    150,
    66,
    box(4, 10, 28, 52) +
      tall(18, 36, 'マスタ') +
      line('sp-l2', 'M36 27H54V32') +
      line('sp-l2 spi-h-off', 'M36 18.5H92V32') +
      line('sp-l2 spi-h-off', 'M36 10H130V32') +
      head('spi-h-f2', 54, 37, 0, 1) +
      head('spi-h-f2 spi-h-off', 92, 37, 0, 1) +
      head('spi-h-f2 spi-h-off', 130, 37, 0, 1) +
      dev(41, true) +
      dev(79, false) +
      dev(117, false),
  );
}
/** シフトレジスタの交換。上がマスタ、下がスレーブで、切り替わる時点は q 番目 */
export function exchangeFig(): string {
  const row = (y: number, top: boolean) =>
    box(14, y, 116, 22) +
    Array.from({ length: 8 }, (_, k) => {
      const q = top ? 8 - k : k + 1;
      return bit(18.6 + k * 13.6, y + 4.5, 11.6, 13, top ? 's' : 'm', `spi-k-f${top ? 's' : 'm'} spi-k-q${q}`);
    }).join('');
  return miniSvg(
    'sp-mini',
    150,
    66,
    `${line('sp-l0', 'M15 16H6V51H9')}${line('sp-l0', 'M133 51H145V16H140')}${head('spi-h-f0', 14, 51, 1, 0)}${row(5, true)}${row(40, false)}${head('spi-h-f0', 135.5, 16, -1, 0)}`,
  );
}
/** ビットの順。番号は送る順 */
export function orderFig(): string {
  return miniSvg(
    'sp-mini',
    150,
    66,
    box(35, 24, 109, 22) +
      line('sp-lm', 'M35 35H12') +
      head('sp-fm', 6, 35, -1, 0) +
      text(20, 28, 'MOSI').replace('sp-mt', 'sp-mt spi-st') +
      Array.from(
        { length: 8 },
        (_, k) =>
          bit(39.5 + k * 12.6, 28.5, 11, 13, 'm') +
          `<text x="${45 + k * 12.6}" y="15" class="sp-mt spi-k-fade spi-k-q${k + 1}">${k + 1}</text>`,
      ).join('') +
      text(46, 60, 'MSB') +
      text(132, 60, 'LSB'),
  );
}
/** デイジーチェーン。前の機器から押し出されたビットが、隣の箱へ移る */
export function chainFig(): string {
  const xs = [4, 42, 80, 118];
  return miniSvg(
    'sp-mini',
    150,
    66,
    xs.map((x) => box(x, 18, 26, 37)).join('') +
      tall(17, 35.3, 'マスタ') +
      draw('sp-lm', 'M17 13V5H131V7', 'spi-k-e1') +
      head('sp-fm', 131, 13, 0, 1, 'spi-k-a1') +
      draw('sp-ls', 'M117 28H113M79 28H75M41 28H37', 'spi-k-e3') +
      [108, 70, 32].map((x) => head('sp-fs', x, 28, -1, 0, 'spi-k-a3')).join('') +
      late(bit(126, 38, 9, 10, 'm')) +
      `<g class="spi-h-s">${bit(88, 38, 9, 10, 's')}</g><g class="spi-h-s">${bit(50, 38, 9, 10, 's')}</g>`,
  );
}
