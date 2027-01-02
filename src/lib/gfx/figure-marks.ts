/** 暗い図の canvas に重ねる、縁取りのある文字・折れ線・長さの目盛り。液晶・有機EL・白熱電球が使う */
import type { P2 } from './view3d';

type G = CanvasRenderingContext2D;

let sans = '';
/** 縁取りのある文字。y は文字の中央 */
export function text(
  g: G,
  s: string,
  x: number,
  y: number,
  size = 12.5,
  align: CanvasTextAlign = 'center',
  color = '#e6e8e4',
): void {
  sans ||= getComputedStyle(document.body).fontFamily;
  g.font = `600 ${size}px ${sans}`;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.strokeStyle = 'rgb(8 11 15/.86)';
  g.lineWidth = 4;
  g.strokeText(s, x, y);
  g.fillStyle = color;
  g.fillText(s, x, y);
}

/** 折れ線。dash を渡すと破線になる */
export function line(g: G, p: readonly P2[], color: string, width: number, dash: readonly number[] = []): void {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.setLineDash([...dash]);
  g.beginPath();
  for (const q of p) g.lineTo(...q);
  g.stroke();
  g.setLineDash([]);
}

/** 長さ [mm] を読みやすい単位で書く */
export function lengthOf(mm: number): string {
  const [k, u] =
    mm >= 1000 ? [1e-3, 'm'] : mm >= 10 ? [0.1, 'cm'] : mm >= 1 ? [1, 'mm'] : mm >= 1e-3 ? [1e3, 'µm'] : [1e6, 'nm'];
  return `${Number((mm * k).toPrecision(2))} ${u}`;
}
/** max [px] 以内に収まる、切りのよい長さ [mm]。mm は 1 px の長さ */
export function roundLength(mm: number, max: number): number {
  const L = mm * max;
  const e = 10 ** Math.floor(Math.log10(L));
  return [5, 2].map((k) => k * e).find((v) => v <= L) ?? e;
}
/** 長さの目盛り。mm は 1 px の長さ、(x, y) は左下の角、max は長さの上限 [px] */
export function bar(g: G, mm: number, x: number, y: number, max = 120): void {
  const v = roundLength(mm, max);
  const px = v / mm;
  const p: P2[] = [
    [x, y - 6],
    [x, y],
    [x + px, y],
    [x + px, y - 6],
  ];
  g.lineJoin = 'miter';
  line(g, p, 'rgb(8 11 15/.8)', 4.5);
  line(g, p, '#fff', 1.8);
  text(g, lengthOf(v), x + px / 2, y - 13);
}
