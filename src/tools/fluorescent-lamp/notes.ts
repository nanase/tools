/** 図の上に重ねる、部品の名前・丸い拡大図・物差し */
import type { View } from './camera';
import { disc, font, type G, HALO, INK, INK2, LEAD, line, TAU, text, type XY } from './pen';

/** 部品の (x, y) から線を引き、(tx, ty) に名前を書く。線は名前の上か下につなぐ */
export function tag(g: G, name: string, [x, y]: XY, [tx, ty]: XY, size: number): void {
  g.strokeStyle = LEAD;
  g.lineWidth = 1.2;
  line(g, x, y, tx, ty + (ty < y ? 9 : -9));
  text(g, name, tx, ty, { font: font(size, 500), align: 'center', halo: HALO });
}
export interface Lens {
  x: number;
  y: number;
  r: number;
  /** 拡大する所 */
  to: XY;
}
/** 丸い拡大図と、拡大する所からの線 */
export function lens(g: G, { x, y, r, to }: Lens, draw: () => void): void {
  const a = Math.atan2(to[1] - y, to[0] - x);
  for (const [w, c] of [
    [3.6, 'rgb(8 12 16/.5)'],
    [1.5, 'rgb(236 242 246/.9)'],
  ] as const) {
    g.strokeStyle = c;
    g.lineWidth = w;
    line(g, x + Math.cos(a) * r, y + Math.sin(a) * r, to[0], to[1]);
  }
  disc(g, x, y, r);
  g.fillStyle = '#121920';
  g.fill();
  g.save();
  g.clip();
  draw();
  g.restore();
  g.lineWidth = 2;
  g.strokeStyle = 'rgb(226 234 240/.85)';
  disc(g, x, y, r);
  g.stroke();
}
/** 拡大図の名前と、今の働き。狭い画面では下、広い画面では右に置く */
export function caption(v: View, { x, y, r }: Lens, name: string, state: string): void {
  const { g } = v;
  if (v.phone) {
    text(g, name, x, y + r + 15, { font: font(13, 700), align: 'center', halo: HALO });
    text(g, state, x, y + r + 34, { font: font(12, 500), align: 'center', color: INK2, halo: HALO });
  } else {
    text(g, name, x + r + 16, y - 12, { font: font(15, 700), halo: HALO });
    text(g, state, x + r + 16, y + 12, { font: font(13, 500), color: INK2, halo: HALO });
  }
}
export function ring(g: G, x: number, y: number, r: number): void {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.stroke();
}
/** 右下の物差し。長さは 1・2・5 の並びから選ぶ */
export function ruler(v: View): void {
  if (v.z < 0.45) return;
  const { g } = v,
    want = 90 / v.s,
    ten = 10 ** Math.floor(Math.log10(want)),
    m = want / ten,
    mm = (m >= 5 ? 5 : m >= 2 ? 2 : 1) * ten,
    w = mm * v.s,
    x = v.w - (v.phone ? 62 : 84),
    y = v.h - 22;
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x - w, y - 5);
  g.lineTo(x - w, y);
  g.lineTo(x, y);
  g.lineTo(x, y - 5);
  g.stroke();
  text(g, length(mm), x - w / 2, y - 14, { font: font(12, 500), align: 'center', halo: HALO });
}
/** 物差しの長さの表示 */
export const length = (mm: number): string =>
  mm > 0.999 ? `${Math.round(mm)} mm` : mm > 0.099 ? `${mm.toFixed(1)} mm` : `${Math.round(mm * 1000)} µm`;
