/**
 * 電極の格子の静電容量と、触れた位置の計算。長さは mm、静電容量は pF。
 * 画面に表示する数値は、すべてこのファイルの計算で求める。
 * 値は Kyoung & Hattori, J. Inf. Disp. 15(3), 145 (2014) の図 8〜11（5 mm 間隔のひし形電極、触れている面の直径 5 mm）から読み取った
 */

/** 電極の間隔 */
export const PITCH = 5;
/** 触れていないときの、送信電極と受信電極の間の静電容量 */
export const CM0 = 0.56;
/** 触れた交点の静電容量が減る量の最大値 */
export const DROP_MAX = 0.19;
/** タッチとみなす減少量。このツールで決めた値 */
export const THRESH = 0.03;
/** 自己容量方式で、タッチとみなす増加量。このツールで決めた値 */
export const SELF_THRESH = 0.05;
/** 触れた電極の自己容量が増える量の最大値 */
export const SELF_MAX = 1.23;

export type Kind = 'finger' | 'thin' | 'thick' | 'pen' | 'water';
/** 触れているもの。x・y は中心の位置、z はパネルとの距離 */
export interface Contact {
  x: number;
  y: number;
  z: number;
  kind: Kind;
}
/** 検出した位置。peak は、最も近い交点の減少量 */
export interface Found {
  x: number;
  y: number;
  peak: number;
}

type Table = readonly (readonly [number, number])[];
/** 図 9・10: 指との距離に対する、相互容量の減少量 */
const MUTUAL: Table = [
  [0, DROP_MAX],
  [0.25, 0.092],
  [0.5, 0.063],
  [1, 0.04],
  [1.5, 0.029],
  [2, 0.021],
  [3, 0.013],
  [4, 0.009],
  [6, 0.005],
  [8, 0.003],
  [10, 0.0017],
];
/** 図 10: 指との距離に対する、自己容量の増加量。距離の軸から、ガラスなどの厚さに当たる 0.13 mm を引いた */
const SELF: Table = [
  [0, SELF_MAX],
  [0.25, 0.48],
  [0.5, 0.32],
  [1, 0.2],
  [1.5, 0.16],
  [2, 0.13],
  [3, 0.1],
  [4, 0.078],
  [6, 0.058],
  [8, 0.046],
  [10, 0.037],
];
/** 表の間は対数で補間し、10 mm から 14 mm にかけて 0 まで減らす */
function look(t: Table, z: number): number {
  if (z >= 10) return Math.max(0, t[t.length - 1][1] * (1 - (z - 10) / 4));
  let i = 1;
  while (t[i][0] < z) i++;
  const [a, p] = t[i - 1],
    [b, q] = t[i];
  return p * (q / p) ** ((Math.max(0, z) - a) / (b - a));
}

/** 相互容量の減少量の横の広がり [mm²]。図 11 の点は 2.5 mm で 0.64、5 mm で 0.14 */
const WIDTH = 14;
/** 自己容量の増加量の横の広がり [mm²] */
const SELF_WIDTH = 10;

/** 手袋の厚さ。薄い手袋は手術用、厚い手袋は防寒用を想定した値 */
export const GLOVE: Readonly<Record<Kind, number>> = { finger: 0, thin: 0.2, thick: 2.5, pen: 0, water: 0 };
/** 水滴の中心で相互容量が増える量。増える向きは US 8773146、大きさと広がりは断面の計算（field.ts）に合わせた */
const WET = 0.195;
/** 水滴で自己容量が増える量 */
const WET_SELF = 0.012;

/** 交点 (x, y) の相互容量の変化。減る向きを正にする */
export function mutual(x: number, y: number, cs: readonly Contact[]): number {
  let keep = 1,
    wet = 0;
  for (const c of cs) {
    const d2 = (c.x - x) ** 2 + (c.y - y) ** 2;
    if (d2 > 260) continue;
    if (c.kind === 'water') wet += WET * Math.exp(-d2 / 8);
    else if (c.kind !== 'pen') keep *= 1 - (look(MUTUAL, c.z + GLOVE[c.kind]) * Math.exp(-d2 / WIDTH)) / DROP_MAX;
  }
  return DROP_MAX * (1 - keep) - wet;
}

/** 1 本の電極の自己容量の増加量。dist は、触れているものの中心から電極の中心線までの距離を返す */
export function selfRise(dist: (c: Contact) => number, cs: readonly Contact[]): number {
  let sum = 0;
  for (const c of cs) {
    if (c.kind === 'pen') continue;
    const near = Math.exp(-(dist(c) ** 2) / SELF_WIDTH);
    sum += near * (c.kind === 'water' ? WET_SELF : look(SELF, c.z + GLOVE[c.kind]));
  }
  return sum;
}

/** 送信電極（横の行）と受信電極（縦の列）の交点の、静電容量の変化 */
export class Grid {
  readonly v: Float32Array;
  constructor(
    readonly nx: number,
    readonly ny: number,
  ) {
    this.v = new Float32Array(nx * ny);
  }
  get w(): number {
    return this.nx * PITCH;
  }
  get h(): number {
    return this.ny * PITCH;
  }
  at(i: number, j: number): number {
    return this.v[j * this.nx + i];
  }
  /** 送信電極 1 本に電圧を加えて、その行の交点を測る */
  row(j: number, cs: readonly Contact[]): void {
    for (let i = 0; i < this.nx; i++) this.v[j * this.nx + i] = mutual((i + 0.5) * PITCH, (j + 0.5) * PITCH, cs);
  }
  scan(cs: readonly Contact[]): void {
    for (let j = 0; j < this.ny; j++) this.row(j, cs);
  }
  /** まわりの 8 つの交点より減少量が大きいか。同じ値が並ぶときは、先に測った交点だけを選ぶ */
  private top(i: number, j: number): boolean {
    const p = this.at(i, j);
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++) {
        const x = i + a,
          y = j + b;
        if ((!a && !b) || x < 0 || y < 0 || x >= this.nx || y >= this.ny) continue;
        const q = this.at(x, y);
        if (q > p || (q === p && (b < 0 || (!b && a < 0)))) return false;
      }
    return true;
  }
  /** 減少量がまわりより大きく、しきい値以上の交点を選び、縦横の隣と合わせた重心を求める */
  find(): Found[] {
    const out: Found[] = [],
      { nx, ny } = this,
      side = (i: number, j: number): number =>
        i < 0 || j < 0 || i >= nx || j >= ny ? OUTSIDE : Math.max(0, this.at(i, j));
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const p = this.at(i, j);
        if (p < THRESH || !this.top(i, j)) continue;
        out.push({
          x: (i + 0.5 + shift(side(i - 1, j), p, side(i + 1, j), WIDTH)) * PITCH,
          y: (j + 0.5 + shift(side(i, j - 1), p, side(i, j + 1), WIDTH)) * PITCH,
          peak: p,
        });
      }
    return out;
  }
}

/** 格子の外にあり、値のない隣 */
const OUTSIDE = -1;
/**
 * 両隣の値 a・b と合わせた重心のずれ（電極の間隔を 1 とする）。格子の端では、ない側の値を反対側から補う
 * @param width 横の広がりを exp(−d²/width) としたときの width [mm²]
 */
function shift(a: number, p: number, b: number, width: number): number {
  /* 両隣の積は、中央の 2 乗の exp(−2·PITCH²/width) 倍になる */
  const product = Math.exp((-2 * PITCH ** 2) / width),
    other = (q: number): number => Math.min(p, (p * p * product) / Math.max(q, 1e-4));
  const l = a < 0 ? other(b) : a,
    r = b < 0 ? other(l) : b;
  return (r - l) / (l + p + r);
}

/** 1 列に並んだ電極の値から、しきい値以上の山の位置を求める（自己容量方式） */
export function peaks(v: readonly number[], th: number): number[] {
  const out: number[] = [];
  v.forEach((p, i) => {
    const a = i ? v[i - 1] : OUTSIDE,
      b = i < v.length - 1 ? v[i + 1] : OUTSIDE;
    if (p >= th && p > a && p >= b) out.push((i + 0.5 + shift(a, p, b, SELF_WIDTH)) * PITCH);
  });
  return out;
}

/** もう片方の膜を通る経路の抵抗。膜 1 枚の端から端までの抵抗を 1 とする */
const BRIDGE = 0.6;
/**
 * 4 線式の抵抗膜で読み取る位置（0〜1）。
 * 1 か所を押すとその位置になる。2 か所を押すと、電圧を加えた膜の 2 点がもう 1 枚の膜でつながり、間の電圧になる
 */
export function film(at: readonly number[]): number | null {
  if (!at.length) return null;
  const a = Math.min(...at),
    b = Math.max(...at),
    d = b - a;
  if (!d) return a;
  const mid = (d * BRIDGE) / (d + BRIDGE);
  return (a + mid / 2) / (a + mid + 1 - b);
}
