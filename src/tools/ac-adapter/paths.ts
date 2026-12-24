/** 電流の粒の通り道。配線の上は circuit.ts の接続をたどり、部品の中は体の高さを通る */
import { mod } from '@lib/num/mod';
import { pin, type XZ } from './circuit';
import type { V3 } from './matrix';
import { route } from './route';
import type { Dot } from './stage';

/** 道の点。[x, z] は基板のすぐ上 */
type Hop = V3 | XZ;

export class Path {
  readonly len: number;
  private readonly seg: number[];
  constructor(
    readonly p: readonly V3[],
    readonly gap = 3.2,
  ) {
    this.seg = p.slice(1).map((q, i) => Math.hypot(q[0] - p[i][0], q[1] - p[i][1], q[2] - p[i][2]));
    this.len = this.seg.reduce((a, b) => a + b, 0);
  }
  /** 始めから s [mm] の点 */
  at(s: number): V3 {
    let i = 0;
    while (i < this.seg.length - 1 && s > this.seg[i]) s -= this.seg[i++];
    const a = this.p[i],
      b = this.p[i + 1],
      f = this.seg[i] ? s / this.seg[i] : 0;
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
  }
  /** 進み ph [mm] の粒を o に足す */
  dots(o: Dot[], ph: number, c: V3, a: number, size = 1.9): void {
    if (a < 0.02) return;
    const n = Math.max(1, Math.round(this.len / this.gap)),
      g = this.len / n;
    for (let k = 0; k < n; k++) o.push({ p: this.at(mod(ph + k * g, this.len)), size, c, a });
  }
}
/** 基板の上の [x, z] の列を、基板のすぐ上の点の列にする */
const flat = (ps: readonly Hop[], y = 0.7): V3[] => ps.map((p) => (p.length === 3 ? p : [p[0], y, p[1]]));
/** 配線の組 net の中を、端子か点 a から b へ */
const go = (net: string, a: string | XZ, b: string | XZ): Hop[] => {
  const [p, q] = [a, b].map((v) => (typeof v === 'string' ? pin(v) : v)),
    r = route(net, p, q);
  if (!r) throw new Error(`つながっていない: ${net} ${a} ${b}`);
  return r;
};
/** 横に寝た部品 r の足を上って体を通り、下りる */
const over = (r: string, a: string, b: string, y: number): Hop[] => {
  const [p, q] = [pin(`${r}.${a}`), pin(`${r}.${b}`)],
    f = (t: number): V3 => [p[0] + (q[0] - p[0]) * t, y, p[1] + (q[1] - p[1]) * t];
  return [f(0.03), f(0.97)];
};
const FORK_L: XZ = [-36, -14],
  FORK_N: XZ = [-36, 13],
  PLUS: XZ = [-9.2, -14],
  MINUS: XZ = [-21.5, -2.5],
  blade = (z: number): Hop[] => [
    [-72, -1.2, z],
    [-54, -1.2, z],
    [-53, 0.7, z],
  ];
const Q: Record<string, Hop[]> = {
  L: [...blade(-3.35), ...go('L', 'PL.L', 'F1.1'), ...over('F1', '1', '2', 2.6), ...go('LF', 'F1.2', FORK_L)],
  N: [...go('N', FORK_N, 'PL.N'), ...blade(9.35).reverse()],
  P1: [...go('LF', FORK_L, 'D1.A'), ...over('D1', 'A', 'K', 2.9), ...go('V+', 'D1.K', 'D1.K')],
  P2: [...go('V-', MINUS, 'D3.A'), ...over('D3', 'A', 'K', 2.9), ...go('N', 'D3.K', FORK_N)],
  N1: [...go('N', FORK_N, 'D4.A'), ...over('D4', 'A', 'K', 2.9), ...go('V+', 'D4.K', 'D1.K')],
  N2: [...go('V-', MINUS, 'D2.A'), ...over('D2', 'A', 'K', 2.9), ...go('LF', 'D2.K', FORK_L)],
  C1: go('V+', 'D1.K', PLUS),
  C3: go('V+', PLUS, 'C1.+'),
  C4: go('V+', 'C1.+', PLUS),
  C2: go('V-', 'C1.-', MINUS),
  H1: [...go('V+', PLUS, 'T1.P1'), [14.2, 3.6, -6]],
  H2: [
    [14.2, 3.6, 6],
    ...go('D', 'T1.P2', 'Q1.D'),
    [4, 2.4, 2.6],
    [4, 4.5, 1],
    [6.54, 4.5, 1],
    [6.54, 2.4, 2.6],
    ...go('S', 'Q1.S', 'R3.1'),
    ...over('R3', '1', '2', 2.7),
    ...go('V-', 'R3.2', 'C1.-'),
  ],
  S1: [[35.8, 3.6, -6], ...go('SA', 'T1.S1', 'D5.A'), ...over('D5', 'A', 'K', 3.4), ...go('5V', 'D5.K', 'C3.+')],
  S2: [...go('0V', 'C3.-', 'T1.S2'), [35.8, 3.6, 6]],
  O1: [...go('5V', 'C3.+', 'J1.1'), [66.6, 3.4, -3.5], [81, 3.8, -3.5]],
  O2: [[81, 3.8, 3.5], [66.6, 3.4, 3.5], ...go('0V', 'J1.4', 'C3.-')],
  F1: [...go('5V', 'D5.K', 'R4.1'), ...over('R4', '1', '2', 2.7), ...go('LA', 'R4.2', 'U2.A')],
  F3: [...go('LK', 'U2.K', 'Z1.K'), ...over('Z1', 'K', 'A', 2.6), ...go('0V', 'Z1.A', [62, 3.5])],
  /* 制御 IC の FB 端子から、フォトカプラが電流を引き抜く */
  F2: go('FB', 'U1.FB', 'U2.C'),
  F4: go('V-', 'U2.E', 'C1.-'),
  G1: [...over('R2', '1', '2', 2.7), ...go('G', 'R2.2', 'Q1.G')],
};
export const PATHS = Object.fromEntries(
  Object.entries(Q).map(([k, p]) => [k, new Path(flat(p), k[0] === 'F' || k[0] === 'G' ? 2.6 : 3.4)]),
) as Record<string, Path>;
