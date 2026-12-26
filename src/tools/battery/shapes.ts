/** 切り開いた電池の形。中身の寸法は実物の断面図をもとに、見分けられるよう層を厚くしている */
import type { CellId } from './cells';
import { add, FLOATS, type Frame, frame, M, type P3, Solid, to } from './solid';

const TILT = 0.5;

export type Out = { s: Solid; liquid: Solid; glass: Solid };
export const isTank = (id: CellId): id is 'pb' | 'dan' | 'vol' => id === 'pb' || id === 'dan' || id === 'vol';
const can = (s: Solid, f: Frame, h: number, r: number, color: string, band: string): void => {
  s.ring(f, -h + 0.06, h * 0.52, r, r + 0.018, color, M.shiny);
  s.ring(f, h * 0.52, h - 0.06, r, r + 0.018, band, M.shiny);
};
/** 筒形の電池の、切り口の上の点 */
const cutPt = (f: Frame, x: number, s: number): P3 => to(f, x, s, 0.03);

function alk(o: Out, f: Frame): P3 {
  const { s } = o;
  can(s, f, 2.48, 0.7, '#2d6670', '#d8c9a4');
  s.ring(f, -2.4, 2.42, 0.668, 0.7, '#d5dade', M.metal);
  s.ring(f, 2.4, 2.46, 0, 0.67, '#d5dade', M.metal);
  s.ring(f, 2.46, 2.57, 0, 0.27, '#e2e6e8', M.metal);
  s.ring(f, -2.02, 2.4, 0.46, 0.668, '#343036', M.grain);
  s.ring(f, -2.1, 2.4, 0.432, 0.46, '#f0ebda', M.cloth);
  s.ring(f, -1.98, 2.36, 0, 0.432, '#8d9ca8', M.grain);
  s.ring(f, -2.42, 1.15, 0, 0.05, '#e0ac48', M.metal, false);
  s.ring(f, -2.3, -2.06, 0.05, 0.666, '#cfd8c8', M.plain);
  s.ring(f, -2.48, -2.4, 0, 0.6, '#e2e6e8', M.metal);
  return cutPt(f, 0.25, -0.446);
}
function cz(o: Out, f: Frame): P3 {
  const { s } = o;
  can(s, f, 2.48, 0.7, '#8a4038', '#d9d2be');
  s.ring(f, -2.3, 2.2, 0.62, 0.7, '#b9c4cc', M.metal);
  s.ring(f, -2.36, -2.29, 0, 0.7, '#b9c4cc', M.metal);
  s.ring(f, -2.2, 1.75, 0.59, 0.62, '#efe8d2', M.cloth);
  s.ring(f, -2.29, -2.2, 0, 0.62, '#c9b48a', M.cloth);
  s.ring(f, -2.2, 1.68, 0.2, 0.59, '#2b292c', M.grain);
  s.ring(f, 1.68, 1.75, 0.2, 0.62, '#c9b48a', M.cloth);
  s.ring(f, -1.95, 2.42, 0, 0.2, '#565a60', M.shiny, false);
  s.ring(f, 2.08, 2.3, 0.2, 0.69, '#4d7f5c', M.plain);
  s.ring(f, 2.36, 2.42, 0.2, 0.62, '#e2e6e8', M.metal);
  s.ring(f, 2.42, 2.56, 0, 0.27, '#e2e6e8', M.metal);
  s.ring(f, -2.48, -2.38, 0, 0.62, '#e2e6e8', M.metal);
  return cutPt(f, 0.1, -0.605);
}
/** 薄い極板とセパレータを巻いた電池 */
function wound(o: Out, f: Frame, li: boolean): P3 {
  const { s } = o;
  const h = li ? 3.26 : 2.48;
  const r = li ? 0.9 : 0.7;
  can(s, f, h, r, li ? '#3f4f94' : '#3f7d52', li ? '#c9cede' : '#e6e6da');
  s.ring(f, -h + 0.04, h - 0.1, r - 0.032, r, '#d5dade', M.metal);
  s.ring(f, -h, -h + 0.06, 0, r - 0.01, '#d5dade', M.metal);
  const n = li ? 6 : 4;
  const r0 = 0.15;
  const p = (r - 0.05 - r0) / n;
  const [na, nc, pa, pc] = li
    ? ['#2c2f33', '#d98048', '#5a4a5c', '#dfe4e7']
    : ['#6c737e', '#aeb5bd', '#3f5a4a', '#c3cbc4'];
  const e = h - 0.36;
  for (let i = 0; i < n; i++) {
    const b = r0 + i * p;
    const L = (x: number, y: number, a: number, z: number, c: string, k: 0 | 3 | 4 | 6): void =>
      s.ring(f, x, y, b + a * p, b + z * p, c, k);
    L(-e, e - 0.12, 0, 0.17, na, M.grain);
    L(-e - 0.06, e - 0.12, 0.17, 0.24, nc, M.metal);
    L(-e, e - 0.12, 0.24, 0.41, na, M.grain);
    L(-e - 0.04, e - 0.04, 0.41, 0.5, '#f4f0e2', M.cloth);
    L(-e + 0.08, e - 0.18, 0.5, 0.67, pa, M.grain);
    L(-e + 0.08, e - 0.1, 0.67, 0.74, pc, M.metal);
    L(-e + 0.08, e - 0.18, 0.74, 0.91, pa, M.grain);
    L(-e - 0.04, e - 0.04, 0.91, 1, '#f4f0e2', M.cloth);
  }
  s.ring(f, h - 0.3, h - 0.06, r - 0.16, r - 0.03, '#33363a', M.plain);
  s.ring(f, h - 0.16, h - 0.06, 0, r - 0.16, '#e2e6e8', M.metal);
  s.ring(f, h - 0.06, h + 0.09, 0, li ? 0.33 : 0.27, '#e2e6e8', M.metal);
  const k = r0 + (n - 2) * p;
  s.ring(f, e - 0.12, h - 0.12, k + 0.67 * p, k + 0.74 * p + 0.012, pc, M.metal);
  s.ring(f, -h + 0.05, -e, k + 0.15 * p, k + 0.26 * p, nc, M.metal);
  const m = r0 + (n - 1) * p;
  return cutPt(f, 0.1, -(m + 0.455 * p));
}
/** 水槽に極板を入れた電池。o の高さは机の上 */
function tank(o: Out, f0: Frame, id: 'pb' | 'dan' | 'vol'): P3 {
  const f = frame([f0.o[0], 0, f0.o[2]]);
  const { s, liquid, glass } = o;
  const [W, H, D] = id === 'pb' ? [1.75, 2.1, 0.75] : [2.1, 1.95, 0.72];
  glass.box(f, [0, H / 2 + 0.03, 0], [W, H / 2, D], '#dfeef2', M.shiny);
  glass.box(f, [0, H / 2 + 0.06, 0], [W - 0.06, H / 2 - 0.03, D - 0.06], '#dfeef2', M.shiny);
  const top = H - 0.32;
  if (id === 'dan') {
    liquid.box(f, [-W / 2, top / 2 + 0.06, 0], [W / 2 - 0.09, top / 2, D - 0.08], '#9fc6cc', M.shiny);
    liquid.box(f, [W / 2, top / 2 + 0.06, 0], [W / 2 - 0.09, top / 2, D - 0.08], '#1f6fd0', M.shiny);
    s.box(f, [0, H / 2 + 0.05, 0], [0.05, H / 2 - 0.04, D - 0.07], '#b8674a', M.cloth);
  } else liquid.box(f, [0, top / 2 + 0.06, 0], [W - 0.08, top / 2, D - 0.08], '#8db9bf', M.shiny);
  if (id === 'pb') {
    const xs = [-1.2, -0.6, 0, 0.6, 1.2];
    xs.forEach((x, i) => {
      const ng = i % 2 === 0;
      s.box(f, [x, 0.95, 0], [0.13, 0.78, D - 0.16], ng ? '#8e98a4' : '#6b3326', M.grain);
      s.box(f, [x, 1.85, ng ? -0.3 : 0.3], [0.05, 0.14, 0.07], '#a9b2bb', M.metal);
      if (i < 4) s.box(f, [x + 0.3, 0.95, 0], [0.02, 0.84, D - 0.13], '#ece9de', M.cloth);
    });
    s.box(f, [0, 2.03, -0.3], [1.3, 0.05, 0.09], '#a9b2bb', M.metal);
    s.box(f, [0, 2.03, 0.3], [0.75, 0.05, 0.09], '#a9b2bb', M.metal);
    s.post(to(f, -1.3, 0, -0.3), 2.0, 2.45, 0.13, 0.12, '#b9c1c9', M.metal);
    s.post(to(f, 1.3, 0, 0.3), 2.0, 2.45, 0.13, 0.12, '#b9c1c9', M.metal);
    s.box(f, [1.0, 2.03, 0.3], [0.32, 0.05, 0.09], '#a9b2bb', M.metal);
    return to(f, -0.9, 0.6, D - 0.12);
  }
  s.box(f, [-1.2, 1.25, 0], [0.45, 1.05, 0.05], '#aab6bf', M.metal);
  s.box(f, [1.2, 1.25, 0], [0.45, 1.05, 0.05], '#d07c48', M.metal);
  for (const x of [-1.2, 1.2]) s.box(f, [x, 2.34, 0], [0.09, 0.14, 0.12], '#d9dee2', M.metal);
  return to(f, 0, 0.55, 0.3);
}

export const blank = (): Out => ({ s: new Solid(), liquid: new Solid(), glass: new Solid() });

/** 切り開いた電池を縮めて机に置き、電解質のある所の位置を返す */
export function cellAt(o: Out, id: CellId, at: P3, k: number): P3 {
  const t = blank();
  const tub = isTank(id);
  const f = frame([0, tub ? 0 : id === 'li' ? 0.92 : 0.72, 0], TILT);
  const spot =
    id === 'alk'
      ? alk(t, f)
      : id === 'cz'
        ? cz(t, f)
        : id === 'li' || id === 'mh'
          ? wound(t, f, id === 'li')
          : tank(t, f, id);
  const mv = (p: P3): P3 => add(at, p, k);
  for (const q of ['s', 'liquid', 'glass'] as const)
    for (let i = 0; i < t[q].d.length; i += FLOATS) {
      const v = t[q].d.slice(i, i + FLOATS);
      o[q].d.push(...mv([v[0], v[1], v[2]]), ...v.slice(3));
    }
  return mv(spot);
}
