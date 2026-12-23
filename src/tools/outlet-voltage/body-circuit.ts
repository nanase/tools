/** 触れた人から大地までの、小さな回路図。乾いた床では、床の抵抗と、体と大地の間の容量が並ぶ */
import { text } from './draw';

/** 回路図の大きさ [px]。狭い画面では、値を省いて小さくする */
const SIZE = { wide: { w: 138, h: 164 }, narrow: { w: 82, h: 128 } } as const;

export function bodyCircuit(x: number, y: number, wet: boolean, narrow: boolean): string {
  const { w, h } = narrow ? SIZE.narrow : SIZE.wide,
    mid = w / 2,
    font = narrow ? 9.5 : 12,
    /* 上から、外箱・人の抵抗・床・大地の高さ */
    [top, body, split, join, bottom] = narrow ? [20, 28, 58, 104, 111] : [24, 34, 74, 128, 138],
    [rw, rh] = narrow ? [9, 20] : [12, 26],
    wire = (d: string) => `<path class="ov-ln" d="${d}" stroke="var(--ink)" stroke-width="1.6"/>`,
    resistor = (cx: number, ry: number) =>
      `<rect x="${cx - rw / 2}" y="${ry}" width="${rw}" height="${rh}" fill="var(--surface)" stroke="var(--ink)" stroke-width="1.6"/>`,
    label = (lx: number, ly: number, s: string, anchor?: 'middle' | 'end') => text([lx, ly], s, { size: font, anchor }),
    [a, b] = narrow ? [20, w - 20] : [34, w - 34],
    part = split + 8,
    after = part + rh,
    plate = part + rh / 2,
    floor = wet
      ? wire(`M${mid} ${split}V${join}`) +
        /* 狭い画面では 1 行に収まらない */
        (narrow
          ? label(mid + 6, 78, 'ぬれた') + label(mid + 6, 90, '床')
          : label(mid + 8, (split + join) / 2 + 4, 'ぬれた床'))
      : wire(
          `M${a} ${split}H${b}M${a} ${split}V${part}M${a} ${after}V${join}M${b} ${split}V${plate - 3}M${b} ${plate + 3}V${join}M${a} ${join}H${b}`,
        ) +
        wire(`M${b - 8} ${plate - 3}h16M${b - 8} ${plate + 3}h16`) +
        resistor(a, part) +
        (narrow
          ? label(a + 7, plate + 3.5, '床') + label(b - 5, after + 5, '容量', 'end')
          : label(a - 10, plate + 4, '床', 'end') + label(b - 5, after + 4, '静電容量', 'end'));
  return (
    `<g transform="translate(${x} ${y})"><rect width="${w}" height="${h}" rx="7" fill="var(--surface)" stroke="var(--line-2)"/>` +
    label(mid, narrow ? 14 : 17, '外箱', 'middle') +
    wire(`M${mid} ${top}V${body}M${mid} ${body + rh}V${split}M${mid} ${join}V${bottom}`) +
    resistor(mid, body) +
    label(mid + rw / 2 + 5, body + rh / 2 + 4, '人') +
    floor +
    wire(`M${mid - 9} ${bottom}h18M${mid - 5.5} ${bottom + 4}h11M${mid - 2} ${bottom + 8}h4`) +
    `${label(mid + 14, bottom + 7, '大地')}</g>`
  );
}
