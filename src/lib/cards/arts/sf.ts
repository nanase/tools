import { mod, P, r1 } from '../draw';

/*
 * サイフォン: 上の容器が減り、下の容器が増え、両方の水面が同じ高さになって止まる。管の中を光の点が流れる
 * （8 コマ/秒で 32 コマ、25 コマ目から止まる）。器は丸い底、水には斜めの光 2 本（ページの断面図と同じ画風）
 */
const ROUTE = 'M32 31V15Q32 4 43 4H64Q75 4 80 14L91 34Q93 37 93 40';
/** 管の中心線を折れ線にしたもの（流れの点を並べる） */
const quad = (p0: number[], c: number[], p1: number[], n: number): [number, number][] =>
  Array.from({ length: n }, (_, i) => {
    const t = (i + 1) / n,
      u = 1 - t;
    return [u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1]];
  });
const PTS: [number, number][] = [
  [32, 31],
  [32, 15],
  ...quad([32, 15], [32, 4], [43, 4], 6),
  [64, 4],
  ...quad([64, 4], [75, 4], [80, 14], 6),
  [91, 34],
  ...quad([91, 34], [93, 37], [93, 40], 3),
];

/** 折れ線に沿って間隔 sp の点（位相 ph は 0〜1） */
function along(pts: [number, number][], sp: number, ph: number, r: number): string {
  let d = '',
    off = ph * sp;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1],
      [x1, y1] = pts[i],
      L = Math.hypot(x1 - x0, y1 - y0);
    let s = off;
    for (; s < L; s += sp) {
      const x = x0 + ((x1 - x0) * s) / L,
        y = y0 + ((y1 - y0) * s) / L;
      d += `M${r1(x - r)} ${r1(y)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
    }
    off = s - L;
  }
  return d;
}

/** 底の角が半径 4 の器の、水面 y から下の水（左の内壁 x0・右の内壁 x1・底 yb） */
function pool(x0: number, x1: number, yb: number, y: number): string {
  const yc = yb - 4;
  if (y <= yc) return `M${x0} ${r1(y)}H${x1}V${yc}Q${x1} ${yb} ${x1 - 4} ${yb}H${x0 + 4}Q${x0} ${yb} ${x0} ${yc}Z`;
  const dx = r1(Math.sqrt(16 - (y - yc) ** 2));
  return `M${r1(x0 + 4 - dx)} ${r1(y)}H${r1(x1 - 4 + dx)}A4 4 0 0 1 ${x1 - 4} ${yb}H${x0 + 4}A4 4 0 0 1 ${r1(x0 + 4 - dx)} ${r1(y)}Z`;
}
/** 水の斜めの光 2 本（左上の x から、水面 y の少し下に。深さ dp に合わせて短くする） */
function glint(x: number, y: number, dp: number): string {
  const L = Math.min(11, dp - 6);
  if (L < 3) return '';
  const t = y + 3,
    k = L / 11,
    s = (v: number) => r1(v);
  return (
    `M${s(x)} ${s(t)}H${s(x + 4)}L${s(x + 4 - 8 * k)} ${s(t + L)}H${s(x - 8 * k)}Z` +
    `M${s(x + 6.5)} ${s(t)}H${s(x + 8.5)}L${s(x + 8.5 - 5 * k)} ${s(t + 7 * k)}H${s(x + 6.5 - 5 * k)}Z`
  );
}

export const loop = 4;

export function art(t: number): string {
  const k = mod(Math.floor(t * 8 + 1e-9), 32),
    u = Math.min(1, k / 24),
    h1 = 15 + 15 * u,
    h2 = 45 - 15 * u;
  let s = P('fb', pool(7, 45, 36, h1)) + P('hd', glint(17, h1, 36 - h1));
  if (h2 < 44.6) s += P('fb', pool(75, 113, 45, h2)) + P('hd', glint(85, h2, 45 - h2));
  s += P('c', 'M5 10H7V32Q7 36 11 36H41Q45 36 45 32V10H47M73 23H75V41Q75 45 79 45H109Q113 45 113 41V23H115');
  s += P('c w', ROUTE) + P('b', ROUTE);
  if (k < 25) s += P('hd', along(PTS, 6, ((k % 3) / 3 + 0.5) % 1, 0.7));
  return s;
}
