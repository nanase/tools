import { cut, ease, mod, P, r1 } from '../draw';

export const loop = 5.5;

const DG = ['', 'm1.2 1.5l2 -1.5v8', 'h5v4h-5v4h5', 'h5v8h-5m1 -4h4', 'v4.8h5m-1.2 -2.4v5.6', 'm5 0h-5v4h5v4h-5'];
const THREE = [
  [0, 0, 5, 0],
  [5, 0, 5, 8],
  [5, 8, 0, 8],
  [1, 4, 5, 4],
];
const W = 12,
  H = 13,
  Y = 31,
  TY = 4;
const box = (x: number, y: number, w: number): string => `M${r1(x)} ${r1(y)}h${r1(w)}v${H}h${r1(-w)}Z`;

/* B 木: 次数 5。1・2・4・5 の箱へ 3 が入ってあふれ（破線）、1・2 と 4・5 の箱に割れて、3 が新しい根へ上がる。
   動かすと逆にたどって 4 つの箱へ戻し、もう一度 3 を入れる。止まっている絵は割れた直後 */
export function art(t: number): string {
  const u = mod(t, loop),
    /* sp: 割れた割合、put: 3 が箱に入った割合 */
    sp = u < 1.2 ? 1 : u < 2 ? 1 - ease((u - 1.2) / 0.8) : u < 4.1 ? 0 : ease((u - 4.1) / 0.9),
    put = u < 2.1 ? 1 : u < 2.6 ? 1 - ease((u - 2.1) / 0.5) : u < 3 ? 0 : ease((u - 3) / 0.5),
    full = put >= 1 && sp <= 0,
    xs = [0, 30 - 24 * sp, 42 - 24 * sp, 54, 54 + 12 * put, 66 + 12 * put],
    y3 = sp > 0 ? Y + (TY - Y) * sp : Y - 27 * (1 - put);
  let s = '';
  if (sp > 0) {
    const o = ` opacity="${r1(sp)}"`;
    s +=
      P('c', `M54 ${TY + H}L${r1(30)} ${Y}M66 ${TY + H}L90 ${Y}`, o) +
      `<g${o}>${P('fs', box(54, TY, 48))}${P('c t', `M66 ${TY}v${H}M78 ${TY}v${H}M90 ${TY}v${H}`)}</g>`;
    const lx = 30 - 24 * sp,
      w = 24 + 24 * sp;
    s += P('fs', box(lx, Y, w)) + P('fs', box(66, Y, w));
    let g = `M${r1(lx + W)} ${Y}v${H}M78 ${Y}v${H}`;
    if (sp > 0.5) g += `M${r1(lx + 24)} ${Y}v${H}M90 ${Y}v${H}`;
    if (sp > 0.98) g += `M${r1(lx + 36)} ${Y}v${H}M102 ${Y}v${H}`;
    s += P('c t', g);
    /* 3 が抜けた跡から上への矢印 */
    if (u < 1.2 || u > 4) s += P('a', `M60 ${Y + H - 2}V24.5`) + P('fa', 'M60 19.4l-4 6h8Z');
  } else {
    const w = 48 + 12 * put;
    s += `${P('hd', box(30, Y, w))}<g opacity=".16">${P('fc', box(30, Y, w))}</g>`;
    s += P(full ? 's0 w' : 'c', box(30, Y, w), full ? ' stroke-dasharray="5 3"' : '');
    let g = `M42 ${Y}v${H}M54 ${Y}v${H}M66 ${Y}v${H}`;
    if (put >= 1) g += `M78 ${Y}v${H}`;
    s += P('c t', g);
  }
  [1, 2, 4, 5].forEach((q) => {
    s += P('c', `M${r1(xs[q] + 3.5)} ${Y + 2.5}${DG[q]}`);
  });
  const o3 = sp > 0 ? 1 : Math.min(1, put * 2.5);
  if (o3 > 0) s += `<g opacity="${r1(o3)}">${P('fa', box(54, y3, W))}${cut(THREE, 57.5, y3 + 2.5)}</g>`;
  return s;
}
