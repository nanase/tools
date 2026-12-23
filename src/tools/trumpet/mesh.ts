/**
 * トランペットの立体の面を作る道具（DOM に依存しない）。座標は図の座標（1.73 px/mm）で、x は右、y は下、z は手前。
 * 面に溜めるときに y を上向きに直す。頂点は 9 つの数: 位置 3・法線 3・素材・値（気柱の読む点の番号、またはローレットの角度）・組。
 * 面は頂点の番号 3 つずつで表し、隣り合う面で頂点を使い回す
 */
export type V3 = readonly [number, number, number];
export const FLOATS = 9;

export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V3, b: V3): V3 => add(a, b, -1);
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** 素材 */
export const MAT = {
  brass: 0,
  silver: 1,
  pearl: 2,
  felt: 3,
  cork: 4,
  /** 気柱（管の内側の面。値は読む点の番号） */
  air: 5,
  /** 切り口 */
  cutBrass: 6,
  cutSilver: 7,
  /** ローレット（値は角度） */
  knurl: 8,
  lip: 9,
} as const;

/** 切り口をふさぐふたの組。LID + 1〜3 は、押したピストンの抜差しのふた */
export const LID = 7;

/** 沿う線の 1 点での、管の外と内の半径・切り開く角の半分 [rad]・値 */
export interface Ring {
  p: V3;
  r: number;
  ri?: number;
  open?: number;
  a?: number;
}

/** 描く形にまとめた面 */
export interface Geo {
  data: Float32Array;
  index: Uint32Array;
}

export class Mesh {
  private readonly data: number[] = [];
  private readonly index: number[] = [];
  /** 切り開く向き（見る側） */
  constructor(readonly toward: V3) {}

  private push(p: V3, n: V3, m: number, a: number, g: number): void {
    this.data.push(p[0], -p[1], p[2], n[0], -n[1], n[2], m, a, g);
  }

  /** 格子の面: rows × cols の点（位置・法線・値） */
  grid(rows: readonly (readonly { p: V3; n: V3; a?: number }[])[], m: number, g = 0): void {
    const at: number[][] = rows.map((r) =>
      r.map((v) => {
        this.push(v.p, v.n, m, v.a ?? 0, g);
        return this.data.length / FLOATS - 1;
      }),
    );
    for (let i = 0; i + 1 < rows.length; i++)
      for (let j = 0; j + 1 < rows[i].length; j++) {
        this.face(at[i][j], at[i + 1][j], at[i + 1][j + 1]);
        this.face(at[i][j], at[i + 1][j + 1], at[i][j + 1]);
      }
  }

  /** 三角形を足す。2 点が重なってつぶれたものは捨てる */
  private face(...q: readonly [number, number, number]): void {
    const d = this.data,
      same = (a: number, b: number) => {
        const i = a * FLOATS,
          j = b * FLOATS;
        return Math.abs(d[i] - d[j]) + Math.abs(d[i + 1] - d[j + 1]) + Math.abs(d[i + 2] - d[j + 2]) < 1e-5;
      };
    if (same(q[0], q[1]) || same(q[1], q[2]) || same(q[2], q[0])) return;
    this.index.push(...q);
  }

  /** keep（三角形の重心の z）を満たす面と、その頂点だけをまとめる */
  build(keep: (z: number) => boolean = () => true): Geo {
    const { data, index } = this,
      to = new Int32Array(data.length / FLOATS).fill(-1),
      out: number[] = [],
      idx: number[] = [];
    let n = 0;
    for (let i = 0; i < index.length; i += 3) {
      const z = (k: number) => data[index[i + k] * FLOATS + 2];
      if (!keep((z(0) + z(1) + z(2)) / 3)) continue;
      for (let c = 0; c < 3; c++) {
        const k = index[i + c];
        if (to[k] < 0) {
          to[k] = n++;
          for (let j = 0; j < FLOATS; j++) out.push(data[k * FLOATS + j]);
        }
        idx.push(to[k]);
      }
    }
    return { data: Float32Array.from(out), index: Uint32Array.from(idx) };
  }

  /**
   * 線に沿った管。open のある点では、見る側を ±open の角だけ切り開き、内側の面（素材 inner）と切り口（素材 cut）を付ける
   */
  tube(
    rings: readonly Ring[],
    o: {
      mat: number;
      cut?: number;
      inner?: number;
      g?: number;
      seg?: number;
      toward?: V3;
      caps?: boolean;
      /** 付けるふたの組 */
      lid?: number;
    },
  ): void {
    const { mat, g = 0, seg = 40 } = o,
      n = rings.length,
      t = rings.map((_, i) => unit(sub(rings[Math.min(n - 1, i + 1)].p, rings[Math.max(0, i - 1)].p))),
      L = [0];
    for (let i = 1; i < n; i++) L.push(L[i - 1] + len(sub(rings[i].p, rings[i - 1].p)));
    const slope = (f: (r: Ring) => number, i: number) => {
      const a = Math.max(0, i - 1),
        b = Math.min(n - 1, i + 1);
      return (f(rings[b]) - f(rings[a])) / (L[b] - L[a] || 1);
    };
    const frame = t.map((d) => {
      const across = (v: V3) => add(v, d, -dot(v, d));
      let u = across(o.toward ?? this.toward);
      /* 見る側へまっすぐ伸びる所では、管と直角の向きを別に決める */
      if (len(u) < 0.05) u = across([0, 1, 0]);
      u = unit(u);
      return [u, cross(d, u)] as const;
    });
    const wall = (f: (r: Ring) => number, m: number, valued: boolean) =>
      this.grid(
        rings.map((q, i) => {
          const k = slope(f, i),
            r = f(q),
            w = q.open ?? 0;
          return Array.from({ length: seg + 1 }, (_, j) => {
            const th = w + ((2 * Math.PI - 2 * w) * j) / seg,
              e = add([0, 0, 0], frame[i][0], Math.cos(th)),
              d = add(e, frame[i][1], Math.sin(th));
            return { p: add(q.p, d, r), n: unit(add(d, t[i], -k)), a: valued ? (q.a ?? 0) : 0 };
          });
        }),
        m,
        g,
      );
    wall((q) => q.r, mat, false);
    if (rings.some((q) => q.ri !== undefined)) {
      /* 切り口をふさぐふた。値は切り口の中央からの割合で、中央から順に開く */
      if (o.lid)
        this.grid(
          rings.map((q, i) => {
            const k = slope((x) => x.r, i),
              w = q.open ?? 0;
            return Array.from({ length: 17 }, (_, j) => {
              const u = j / 8 - 1,
                d = add(add([0, 0, 0], frame[i][0], Math.cos(u * w)), frame[i][1], Math.sin(u * w));
              return { p: add(q.p, d, q.r), n: unit(add(d, t[i], -k)), a: Math.abs(u) };
            });
          }),
          mat,
          o.lid,
        );
      wall((q) => q.ri ?? q.r, o.inner ?? MAT.air, true);
      for (const s of [1, -1])
        this.grid(
          rings.map((q, i) => {
            const th = s * (q.open ?? 0),
              d = add(add([0, 0, 0], frame[i][0], Math.cos(th)), frame[i][1], Math.sin(th)),
              nn = add(add([0, 0, 0], frame[i][0], Math.sin(Math.abs(th))), frame[i][1], -s * Math.cos(th));
            return [q.r, q.ri ?? q.r].map((r, a) => ({ p: add(q.p, d, r), n: nn, a }));
          }),
          o.cut ?? MAT.cutBrass,
          g,
        );
    }
    if (o.caps)
      for (const [i, s] of [
        [0, -1],
        [n - 1, 1],
      ] as const)
        this.disc(rings[i].p, add([0, 0, 0], t[i], s), rings[i].r, mat, g);
  }

  /** 円板 */
  disc(c: V3, n: V3, r: number, m: number, g = 0, r0 = 0): void {
    const u = unit(cross(n, Math.abs(n[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0])),
      v = cross(n, u);
    this.grid(
      [r0, r].map((k) =>
        Array.from({ length: 37 }, (_, j) => {
          const a = (j * Math.PI) / 18;
          return { p: add(add(c, u, k * Math.cos(a)), v, k * Math.sin(a)), n };
        }),
      ),
      m,
      g,
    );
  }

  /** 軸 c + d·h のまわりの回転体。prof は [h, r] の列。角は同じ点を 2 度書く */
  lathe(c: V3, d: V3, prof: readonly (readonly [number, number])[], m: number, g = 0, seg = 40): void {
    const u = unit(cross(d, Math.abs(d[2]) > 0.8 ? [1, 0, 0] : [0, 0, 1])),
      v = cross(d, u);
    for (let i = 0; i + 1 < prof.length; i++) {
      const [h0, r0] = prof[i],
        [h1, r1] = prof[i + 1],
        l = Math.hypot(h1 - h0, r1 - r0);
      if (l < 1e-6) continue;
      /* 隣の面となめらかにつながるときは、法線を平均する */
      const nr = (k: number): readonly [number, number] => {
        const a = prof[k],
          b = prof[k + 1];
        if (!a || !b) return [0, 0];
        const q = Math.hypot(b[0] - a[0], b[1] - a[1]);
        return q < 1e-6 ? [0, 0] : [-(b[1] - a[1]) / q, (b[0] - a[0]) / q];
      };
      const me = nr(i),
        mix = (o: readonly [number, number]) =>
          o[0] * me[0] + o[1] * me[1] > 0.6 ? ([me[0] + o[0], me[1] + o[1]] as const) : me;
      const ends = [
        [h0, r0, mix(nr(i - 1))],
        [h1, r1, mix(nr(i + 1))],
      ] as const;
      this.grid(
        ends.map(([h, r, q]) =>
          Array.from({ length: seg + 1 }, (_, j) => {
            const a = (2 * Math.PI * j) / seg,
              e = add(add([0, 0, 0], u, Math.cos(a)), v, Math.sin(a));
            return { p: add(add(c, d, h), e, r), n: unit(add(add([0, 0, 0], e, q[1]), d, q[0])), a };
          }),
        ),
        m,
        g,
      );
    }
  }

  /** xy の輪郭（凸でなくてよいが、中心から見通せる形）を、z の厚みで押し出した板 */
  plate(out: readonly (readonly [number, number])[], z0: number, z1: number, m: number, g = 0): void {
    const n = out.length,
      cx = out.reduce((s, p) => s + p[0], 0) / n,
      cy = out.reduce((s, p) => s + p[1], 0) / n;
    for (let i = 0; i < n; i++) {
      const a = out[i],
        b = out[(i + 1) % n],
        nn = unit([b[1] - a[1], a[0] - b[0], 0]);
      this.grid(
        [z0, z1].map((z) => [a, b].map((p) => ({ p: [p[0], p[1], z] as V3, n: nn }))),
        m,
        g,
      );
      for (const [z, s] of [
        [z0, -1],
        [z1, 1],
      ] as const)
        this.grid(
          [
            [a, b],
            [
              [cx, cy],
              [cx, cy],
            ],
          ].map((r) => r.map((p) => ({ p: [p[0], p[1], z] as V3, n: [0, 0, s] as V3 }))),
          m,
          g,
        );
    }
  }
}
