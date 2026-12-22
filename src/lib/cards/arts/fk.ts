import { gbDot, P, pl, r1, TAU } from '../draw';

export const loop = 4;

type V = [number, number];
const F: V = [68, 18],
  B: V = [42, 25.4],
  /** 筒の軸の傾き */
  A = Math.atan2(F[1] - B[1], F[0] - B[0]);
/** 半径 1 の円の上の点を、斜めから見た筒の先の楕円へ写す（u が手前と奥、v が上下） */
const on = (c: V, rx: number, ry: number, u: number, v: number): V => [
  c[0] + rx * u * Math.cos(A) - ry * v * Math.sin(A),
  c[1] + rx * u * Math.sin(A) + ry * v * Math.cos(A),
];
const oval = (c: V, rx: number, ry: number, a0 = 0, a1 = TAU, n = 32): V[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / n;
    return on(c, rx, ry, Math.cos(a), Math.sin(a));
  });
/** 多角形を半平面 nx·x + ny·y ≤ d で切る */
const cut = (p: V[], nx: number, ny: number, d: number): V[] => {
  const o: V[] = [];
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length],
      da = nx * a[0] + ny * a[1] - d,
      db = nx * b[0] + ny * b[1] - d;
    if (da <= 0) o.push(a);
    if (da < 0 !== db < 0) o.push([a[0] + ((b[0] - a[0]) * da) / (da - db), a[1] + ((b[1] - a[1]) * da) / (da - db)]);
  });
  return o;
};
/** マスクの隙間: 下半分は縦、上の左右は 20° ずつ逆に傾く */
const SLIT = (() => {
  const disc: V[] = Array.from({ length: 40 }, (_, i) => [
      0.88 * Math.cos((i * TAU) / 40),
      0.88 * Math.sin((i * TAU) / 40),
    ]),
    lo = cut(disc, 0, -1, -0.07),
    hi = cut(disc, 0, 1, -0.07),
    th = (20 * Math.PI) / 180;
  let d = '';
  for (const [zone, a] of [
    [lo, 0],
    [cut(hi, 1, 0, -0.05), -th],
    [cut(hi, -1, 0, -0.05), th],
  ] as [V[], number][])
    for (let k = -4; k <= 4; k++) {
      const nx = Math.cos(a),
        ny = Math.sin(a),
        m = k * 0.27,
        q = cut(cut(zone, nx, ny, m + 0.072), -nx, -ny, -m + 0.072);
      if (q.length > 2) d += `${pl(q.map(([x, y]) => on(F, 12.5, 14.5, x, y)))}Z`;
    }
  return d;
})();
const TUBE = `${pl([...oval(B, 10, 12, Math.PI / 2, (3 * Math.PI) / 2, 16), on(F, 12.5, 14.5, 0, -1), on(F, 12.5, 14.5, 0, 1)])}Z`,
  MASK = `${pl(oval(F, 12.5, 14.5))}Z`;
const SCOPE =
  P('c', 'M52 36L42 48M54 36L66 48M53 36V48') +
  P('hd', TUBE) +
  P('fc', TUBE, ' style="opacity:.18"') +
  P('c', TUBE) +
  P('hd', MASK) +
  P('fc', MASK) +
  P('hd', SLIT) +
  P('c', MASK) +
  P('c', 'M31.5 28.5H28') +
  P('fs', 'M4 17H28V39H4Z');

/* 望遠鏡とマスク: 右上の星の光がマスクを通り、左の画面に 3 本の光条が写る。
   ピントが合うと中央の光条が X の交点を通り、ずれると上下へ離れる */
export function art(t: number): string {
  const off = 5.5 * Math.sin((TAU * t) / loop),
    tw = 1 + 0.12 * Math.sin((TAU * 3 * t) / loop),
    ym = 28 - 0.6 * off,
    yx = 28 + 0.4 * off,
    h = 9.5,
    k = h * Math.tan((20 * Math.PI) / 180),
    [sx, sy] = [106, 9],
    r = 6 * tw,
    q = 1.3;
  const star = `M${sx} ${r1(sy - r)}L${sx + q} ${sy - q}L${r1(sx + r)} ${sy}L${sx + q} ${sy + q}L${sx} ${r1(sy + r)}L${sx - q} ${sy + q}L${r1(sx - r)} ${sy}L${sx - q} ${sy - q}Z`;
  return (
    SCOPE +
    P('b', `M${16 - h} ${r1(yx - k)}L${16 + h} ${r1(yx + k)}M${16 - h} ${r1(yx + k)}L${16 + h} ${r1(yx - k)}`) +
    P('a', `M${16 - h} ${r1(ym)}H${16 + h}`) +
    P('a t d', 'M99 6L78 11.6M101 14.5L84 19.4M104 17L86 27') +
    P('fa', star) +
    gbDot('fc', 92, 40, 0.9) +
    gbDot('fc', 112, 27, 1.1) +
    gbDot('fc', 88, 5, 0.9)
  );
}
