import { gbDot, mod, P, pl, TAU } from '../draw';

export const loop = 7.8;

/*
 * 色空間（design/pages/color-space.md の「カードの図柄」）: 6 色の角を持つ立体が回りながら、
 * sRGB の立方体 → HSV の円錐 → HSL の双円錐と形を変える。外形だけを太線で描き、内側の辺は奥ほど薄い細線にする
 */
type Pt = [number, number];
const colors = ['s0', 's2', 's3', 'b', 's4', 's5'];

// 投影した点の凸包を一筆でたどる。円錐の左右の接点は色点の間にも来る。
function outline(points: Pt[]): string {
  const half = (pts: Pt[]): Pt[] => {
    const h: Pt[] = [];
    for (const p of pts) {
      while (h.length >= 2) {
        const a = h[h.length - 2],
          b = h[h.length - 1];
        if ((b[0] - a[0]) * (p[1] - a[1]) > (b[1] - a[1]) * (p[0] - a[0])) break;
        h.pop();
      }
      h.push(p);
    }
    h.pop();
    return h;
  };
  points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return `${pl([...half(points), ...half(points.reverse())])}Z`;
}

// sRGB の立方体 → HSV の円錐 → HSL の双円錐。各形を 1.3 秒保ち、1.3 秒で次の形へ移る。
export function art(t: number): string {
  const u = mod(t, loop),
    phase = Math.floor(u / 2.6),
    f = Math.max(0, (u - 2.6 * phase) / 1.3 - 1),
    m = f * f * (3 - 2 * f),
    round = phase === 0 ? m : phase === 1 ? 1 : 1 - m,
    height = phase === 0 ? 1 : phase === 1 ? 1 - m / 2 : 0.5,
    K: Pt = [64, 42],
    W: Pt = [64, 10],
    start = -0.63,
    rot = start - (TAU * u) / loop,
    // 真円の間は楕円の分割位置を固定し、色点だけを回す。
    angle = (k: number) => (round === 1 ? start : rot) + (TAU * k) / 6,
    ellipse = (a: number): Pt => [64 + 26 * Math.cos(a), 42 - 32 * height + 6 * Math.sin(a)],
    cube = colors.map(
      (_, k): Pt => [64 + 20 * Math.cos(angle(k)), 42 - (32 * (1 + (k % 2))) / 3 + 2.9 * Math.sin(angle(k))],
    );
  const ring: Pt[] = [],
    n = round ? 12 : 1;
  let edges = '',
    dots = '';
  // 内部の辺はすべて細線。奥ほど薄くし、白黒からの辺は円錐になるにつれて消す。
  const wire = (p: Pt[], k: number, strength = 1) =>
    P('c t', pl(p), ` opacity="${(strength * (0.62 + 0.38 * Math.sin(angle(k)))).toFixed(2)}"`);
  for (let k = 0; k < 6; k++) {
    const a = cube[k],
      b = cube[(k + 1) % 6],
      arc: Pt[] = [];
    for (let i = 0; i <= n; i++) {
      const s = i / n,
        [x, y] = ellipse(angle(k + s));
      arc.push([
        (1 - round) * (a[0] + s * (b[0] - a[0])) + round * x,
        (1 - round) * (a[1] + s * (b[1] - a[1])) + round * y,
      ]);
    }
    ring.push(...arc.slice(0, -1));
    edges += wire(arc, k + 0.5);
    if (round < 1) edges += wire([k % 2 ? W : K, arc[0]], k, 1 - round);
    const [x, y] = round === 1 ? ellipse(rot + (TAU * k) / 6) : arc[0];
    dots += gbDot(colors[k], x, y, 1.3) + gbDot(colors[k], x, y, 0.4);
  }
  return (
    P('c t d', 'M28 42a36 3.5 0 1 0 72 0a36 3.5 0 1 0 -72 0') +
    P('c t', 'M22 42V10M22 10h3M22 18h3M22 26h3M22 34h3M22 42h3') +
    edges +
    P('c', outline([...ring, K, W])) +
    dots +
    gbDot('fc', 64, 42, 2.3) +
    gbDot('fs', 64, 10, 2)
  );
}
