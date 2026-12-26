/**
 * 断面で見るシャドウマップ。しくみの図は、影の範囲をどれもここの計算で決める。
 * 光源は遠くにあって光は平行とし、シャドウマップは光に垂直な 1 列の画素になる
 */
export type P2 = readonly [number, number];
/** 光を受ける面。断面なので線分になる */
export type Face = readonly [P2, P2];
export interface Beam {
  /** 光の来る向きと水平のなす角 [度]。光は左上から来る */
  el: number;
  /** 画像の中央を通る点 */
  at: P2;
  /** 画像に収める幅 */
  cover: number;
  /** 画素数 */
  n: number;
  /** 深度を測り始める所（at からの距離） */
  from: number;
}
const dot = (a: P2, b: P2): number => a[0] * b[0] + a[1] * b[1];

export class Map1 {
  /** 光源へ向かう向きと、画素の並ぶ向き */
  readonly l: P2;
  readonly u: P2;
  /** 画素ごとに記録した深度。何にも当たらなければ Infinity */
  readonly z: readonly number[];
  constructor(
    readonly b: Beam,
    faces: readonly Face[],
  ) {
    const e = (b.el * Math.PI) / 180;
    this.l = [-Math.cos(e), Math.sin(e)];
    this.u = [Math.sin(e), Math.cos(e)];
    this.z = Array.from({ length: b.n }, (_, i) => this.first(this.mid(i), faces));
  }
  /** 画素の幅 */
  get px(): number {
    return this.b.cover / this.b.n;
  }
  /** 画素 i の中央の位置（画像の中央からの長さ） */
  mid(i: number): number {
    return (i + 0.5) * this.px - this.b.cover / 2;
  }
  /** 画像の上の位置と深度を、断面の点に直す */
  point(s: number, d: number): P2 {
    const k = this.b.from - d;
    return [this.b.at[0] + this.u[0] * s + this.l[0] * k, this.b.at[1] + this.u[1] * s + this.l[1] * k];
  }
  /** 点の、画像の上の位置と深度 */
  where(p: P2): { s: number; d: number } {
    const q: P2 = [p[0] - this.b.at[0], p[1] - this.b.at[1]];
    return { s: dot(q, this.u), d: this.b.from - dot(q, this.l) };
  }
  /** 点の入る画素の番号 */
  texel(p: P2): number {
    return Math.floor((this.where(p).s + this.b.cover / 2) / this.px);
  }
  /** 位置 s を通る光が最初に当たる面までの深度 */
  private first(s: number, faces: readonly Face[]): number {
    let best = Number.POSITIVE_INFINITY;
    for (const [a, c] of faces) {
      const A = this.where(a),
        C = this.where(c),
        t = (s - A.s) / (C.s - A.s);
      if (t >= 0 && t <= 1) best = Math.min(best, A.d + (C.d - A.d) * t);
    }
    return best;
  }
  /** 点の深度からバイアスを引いた値が、記録した深度以下なら光が届く */
  lit(p: P2, bias = 0): boolean {
    const i = this.texel(p);
    return i < 0 || i >= this.b.n || this.where(p).d - bias <= this.z[i] + 1e-6;
  }
}
/** 幅のある光源が作る半影の幅。相似な三角形から求める */
export const penumbra = (light: number, blocker: number, receiver: number): number =>
  ((receiver - blocker) * light) / blocker;
