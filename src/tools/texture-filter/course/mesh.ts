/**
 * 道ばたの物の面。座標は道に沿って測り、x は道の中心からの横（右が正）・y は高さ・z は進む向き [m]。
 * 道の曲がりは頂点シェーダで足す。遠い順に描けるよう、z の大きい順に並べて頂点の配列にする
 */

export type V3 = readonly [number, number, number];
/** 1 頂点の数の並び: x・y・z・u・v・層・明るさ */
export const STRIDE = 7;
/** 層の番号に足すと、絵の上下の端で止める（下の端の色が上の端ににじまない） */
const STOP = 0.25;
/** STOP に加えて足すと、左右の端でも止める（くり返さない 1 枚の絵） */
const SIDE = 0.125;
/** 足すと、絵をその先の曲がりの向きに合わせて左右に返す（周ごとに曲がりが変わるので、描くときに決める） */
export const TURN = 0.5;
/** 道に沿う面を区切る長さ [m]。曲がりに沿わせるため */
const PIECE = 10;

export class Mesh {
  private readonly q: { z: number; v: number[] }[] = [];

  /** 四角の面。頂点は左下・右下・左上・右上、uv は (左, 上, 右, 下) */
  quad(a: V3, b: V3, c: V3, d: V3, layer: number, uv = [0, 0, 1, 1], shade = 1): void {
    const v: number[] = [];
    const put = (p: V3, u: number, w: number) => v.push(p[0], p[1], p[2], u, w, layer, shade);
    put(a, uv[0], uv[3]);
    put(b, uv[2], uv[3]);
    put(c, uv[0], uv[1]);
    put(c, uv[0], uv[1]);
    put(b, uv[2], uv[3]);
    put(d, uv[2], uv[1]);
    this.q.push({ z: Math.max(a[2], b[2]), v });
  }
  /** こちらを向いて立つ絵。x は中心 */
  board(x: number, z: number, w: number, h: number, layer: number, y = 0, uv?: number[], shade = 1): void {
    const l = x - w / 2,
      r = x + w / 2;
    this.quad([l, y, z], [r, y, z], [l, y + h, z], [r, y + h, z], layer + STOP + SIDE, uv, shade);
  }
  /** 物の足元から手前へ落ちる影。layer の絵の形を地面に倒し、len だけ手前、side だけ横へ伸ばす */
  shadow(x: number, z: number, w: number, len: number, side: number, layer: number, dark = 0.34): void {
    const l = x - w / 2,
      r = x + w / 2,
      e = z - len;
    this.quad(
      [l, 0.05, z],
      [r, 0.05, z],
      [l + side, 0.05, e],
      [r + side, 0.05, e],
      layer + STOP + SIDE,
      undefined,
      -dark,
    );
  }
  /** 道に沿う面。len はテクスチャ 1 枚の長さ、tall は 1 枚の高さ [m]（省くと面の高さ）。lean は上の端の横のずれ */
  wall(
    x: number,
    z0: number,
    z1: number,
    y0: number,
    y1: number,
    layer: number,
    len: number,
    o: { tall?: number; lean?: number; shade?: number; v?: [number, number] } = {},
  ): void {
    const [v0, v1] = o.v ?? [o.tall ? 1 - (y1 - y0) / o.tall : 0, 1],
      top = x + (o.lean ?? 0);
    for (let z = z0; z < z1 - 1e-6; z += PIECE) {
      const e = Math.min(z1, z + PIECE);
      this.quad(
        [x, y0, z],
        [x, y0, e],
        [top, y1, z],
        [top, y1, e],
        o.tall ? layer : layer + STOP,
        [z / len, v0, e / len, v1],
        o.shade,
      );
    }
  }
  /** ほかの並びも合わせた新しい並び */
  with(o: Mesh): Mesh {
    const m = new Mesh();
    m.q.push(...this.q, ...o.q);
    return m;
  }
  /** 遠い順に並べた頂点と、その z（奥の端） */
  build(): { data: Float32Array<ArrayBuffer>; z: number[] } {
    this.q.sort((a, b) => b.z - a.z);
    return { data: new Float32Array(this.q.flatMap((e) => e.v)), z: this.q.map((e) => e.z) };
  }
}
