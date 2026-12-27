/**
 * 「I2C のしくみ」の図のうち、部品の見える 2 つ（オープンドレイン・プルアップ抵抗）を立体の部品で描く（ビルド時に SVG にする）。
 * IC・抵抗・スイッチ・線の色は、バスの図（scene.ts）と同じ定数から取る
 */
import { miniSvg } from '@lib/bus/mini';
import { mix } from '@lib/gfx/color';
import { CHIP, POWER, resistorCode } from './parts';

const f1 = (v: number) => String(Math.round(v * 10) / 10);
const rect = (x: number, y: number, w: number, h: number, fill: string, a = '') =>
  `<rect x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(h)}" fill="${fill}"${a && ` ${a}`}/>`;
const poly = (ps: number[][], fill: string) =>
  `<polygon points="${ps.map((p) => `${f1(p[0])},${f1(p[1])}`).join(' ')}" fill="${fill}"/>`;

/** 面実装の抵抗。x が左の端、y が線の高さ。上の面に 3 桁の値を刷る */
const chipR = (x: number, y: number, ohm: number) =>
  rect(x, y - 6, 26, 13, CHIP.edge, 'rx="1"') +
  rect(x, y - 6, 26, 10.4, CHIP.pin, 'rx="1"') +
  rect(x + 4, y - 6, 18, 13, '#0c0e10') +
  rect(x + 4, y - 6, 18, 10.8, CHIP.resistor) +
  `<text x="${x + 13}" y="${f1(y + 2.1)}" class="i2c-h-code">${resistorCode(ohm)}</text>`;

/** グランドの記号の形の端子 */
const gnd = (x: number, y: number) =>
  `<g>${rect(x - 6, y, 12, 2.2, 'currentColor')}${rect(x - 3.8, y + 3.4, 7.6, 2.2, 'currentColor')}${rect(x - 1.6, y + 6.8, 3.2, 2.2, 'currentColor')}</g>`;
/** SDA の線（丸棒）。High で明るく、Low で暗い。押すと、スイッチが閉じた瞬間に暗くなる */
const sda = (d: string, w: number) =>
  `<path class="i2c-h-sda" style="stroke-width:${w}" d="${d}"/><path style="stroke:#fff;stroke-width:${f1(w * 0.22)}" opacity=".35" d="${d}" transform="translate(0 -${f1(w * 0.2)})"/>`;

/** オープンドレイン。左の端で抵抗が SDA を VDD へつなぎ、手前を切った IC の中のスイッチが SDA をグランドへつなぐ */
export function openDrainFig(): string {
  const top = mix(CHIP.top, '#ffffff', 0.22),
    ic = (x: number, closed: boolean) => {
      const c = x + 17,
        lever = closed
          ? `<path class="i2c-h-l i2c-h-close" d="M${c} 46v9"/>`
          : `<path class="i2c-h-l" d="M${c} 46l7.6 4.7"/>`;
      return (
        poly(
          [
            [x, 37],
            [x + 4, 33],
            [x + 38, 33],
            [x + 34, 37],
          ],
          top,
        ) +
        poly(
          [
            [x + 34, 37],
            [x + 38, 33],
            [x + 38, 63],
            [x + 34, 67],
          ],
          CHIP.front,
        ) +
        rect(x, 37, 34, 30, CHIP.top) +
        rect(x + 3, 40, 28, 24, CHIP.well) +
        rect(x + 3, 40, 28, 1.6, CHIP.lip) +
        /* 線から下りる配線は線の色。閉じると、その配線からグランドまでの経路がその機器の色になる */
        `<g class="i2c-h-tap${closed ? ' i2c-h-on' : ''}"><path class="i2c-h-l i2c-h-flat" d="M${c} 25.5V38"/><circle cx="${c}" cy="25.5" r="3.6" fill="currentColor"/></g>` +
        `<g class="i2c-h-path${closed ? ' i2c-h-on' : ''}"><path class="i2c-h-l i2c-h-flat" d="M${c} 38V46"/>` +
        gnd(c, 55) +
        lever +
        `<circle cx="${c}" cy="46" r="2.4" fill="currentColor"/><circle cx="${c}" cy="46" r=".9" fill="#101315"/></g>`
      );
    };
  return miniSvg(
    'i2-mini',
    152,
    68,
    `${rect(3, 3, 4, 25, POWER.vdd)}<text x="22" y="12" class="i2-mt">VDD</text>` +
      sda('M31 25.5H148', 5) +
      chipR(7, 25.5, 4700) +
      ic(40, false) +
      ic(84, true) +
      '<text x="138" y="18" class="i2-mt">SDA</text><text x="138" y="50" class="i2-mt i2c-k-hi">High</text><text x="138" y="50" class="i2-mt i2c-k-pop i2c-k-end">Low</text>',
  );
}

/** 小さい抵抗と大きい抵抗の立ち上がりを上下に並べる（点線は理想の形）。押すと左から描く。sweep は tr を出す時 */
export function pullUpFig(sweep: string): string {
  const row = (y: number, tau: number, ohm: number, v: string) => {
    const hi = y - 9,
      lo = y + 9,
      ps = Array.from({ length: 27 }, (_, i) => `L${52 + i * 2} ${f1(hi + (lo - hi) * Math.exp((-i * 2) / tau))}`);
    return (
      chipR(5, y - 5, ohm) +
      `<text x="18" y="${y + 11.5}" class="i2-mt">${v}</text>` +
      `<path class="i2-l0 i2-dash" d="M42 ${lo}H52V${hi}H104V${lo}H148"/>` +
      `<path class="i2-l1 i2c-k-sweep" d="M42 ${lo}H52${ps.join('')}V${lo}H148"/>`
    );
  };
  return miniSvg(
    'i2-mini',
    152,
    68,
    `${row(13, 2.2, 470, '470 Ω')}${row(42, 15, 47e3, '47 kΩ')}<text x="64" y="64" class="i2-mt i2c-k-pop"${sweep}>tr</text>`,
  );
}
