/**
 * 枝 1 本の計算と、描く画素への移し替え。Worker（worker.ts）でも、Worker を使えないときのメインスレッドでも同じものを動かす
 */
import { type Border, Growth, type Measure } from './growth';
import { countWithin, ROOT3_2, type Texel, texelRadius, texels } from './lattice';

/** 枝の数と、計算する大きさ（半径・上半分の高さ。格子の間隔が単位） */
export const ARMS = 6;
export const RADIUS = 150;
export const HALF_HEIGHT = 95;
/** 凍った順の番号の上限。描くときはこれを 255 に縮める */
export const AGE_MAX = 1000;

/** Worker への依頼。すべての枝を、同じ時刻まで進める */
export interface Ask {
  id: number;
  /** 新しい結晶を始める（種） */
  seed?: number;
  t: number;
  g: number;
  amp: number;
  age: number;
  /** 手数の上限と、進める先の時刻（0 なら決めない） */
  steps: number;
  until: number;
  /** 前の回の、結晶全体の大きさと枝ごとの境 */
  wholeR: number;
  wholeZ: number;
  borders: readonly (readonly [Border, Border])[] | null;
  /** 描く画素も返す: 半径と段の数 */
  show: { radius: number; layers: number } | null;
}

/** 枝 1 本の答え */
export interface Part {
  arm: number;
  r: number;
  z: number;
  time: number;
  dt: number;
  steps: number;
  full: boolean;
  broken: boolean;
  border: [Border, Border];
  /** 画素ごとの [氷の濃さ, 凍った順の番号]。段ごとに、枝の画素の並びで入る */
  pixels: Uint8Array | null;
  measure: Measure | null;
}

export type ToWorker = { arms: number[] } | { ask: Ask };
export type FromWorker = { ready: true } | { id: number; parts: Part[] };

/** 画素 1 つの値を作る格子の点の数 */
const TAPS = 7;
/** この距離（の 2 乗）より近い点の値を、近いほど重く混ぜる */
const TAP_REACH = 1.35;
const TAP_BLUR = 0.42;

export class Limb {
  private readonly list: Texel[];
  private readonly taps: Int32Array;
  private readonly share: Float32Array;
  private dt = 0;

  /** 形の乱れがなければ 6 本とも同じなので、growth を渡すと 1 つの計算を何本もの枝で使える（絵の生成用） */
  constructor(
    private readonly arm: number,
    readonly growth = new Growth(RADIUS, HALF_HEIGHT),
  ) {
    this.list = texels(arm, texelRadius(RADIUS));
    this.taps = new Int32Array(this.list.length * TAPS).fill(-1);
    this.share = new Float32Array(this.list.length * TAPS);
    const cos = Math.cos((-arm * Math.PI) / 3),
      sin = Math.sin((-arm * Math.PI) / 3);
    for (const [i, [, X, Y]] of this.list.entries()) this.blend(i, X * cos - Y * sin, X * sin + Y * cos);
  }

  /** 画素 i に混ぜる格子の点と重みを決める。(x, y) は枝の向きを x にした座標 */
  private blend(i: number, x: number, y: number): void {
    const { grid } = this.growth,
      r0 = Math.round(y / ROOT3_2),
      q0 = Math.round(x - r0 / 2),
      near: [d2: number, id: number][] = [];
    for (let r = r0 - 1; r <= r0 + 1; r++)
      for (let q = q0 - 2; q <= q0 + 2; q++) {
        const d2 = (q + r / 2 - x) ** 2 + (r * ROOT3_2 - y) ** 2;
        if (d2 < TAP_REACH) near.push([d2, grid.find(q, r, y < 0 ? 1 : 0)]);
      }
    const use = near.sort((p, q) => p[0] - q[0]).slice(0, TAPS),
      weights = use.map(([d2]) => Math.exp(-d2 / TAP_BLUR)),
      sum = weights.reduce((p, w) => p + w, 0);
    use.forEach(([, id], j) => {
      this.taps[i * TAPS + j] = id;
      this.share[i * TAPS + j] = weights[j] / sum;
    });
  }

  run(ask: Ask): Part {
    const g = this.growth;
    g.disorder(ask.amp);
    g.air(ask.t, ask.g);
    if (ask.seed !== undefined) {
      g.reset(ask.seed, this.arm);
      this.dt = 0;
    } else if (ask.borders) {
      g.join(0, ask.borders[(this.arm + 1) % ARMS][1]);
      g.join(1, ask.borders[(this.arm + ARMS - 1) % ARMS][0]);
    }
    g.wholeR = ask.wholeR;
    g.wholeZ = ask.wholeZ;
    g.age = ask.age;
    g.until = ask.until;
    let dt = 0;
    for (let n = 0; n < ask.steps && !g.full; n++) {
      if (ask.until && g.time >= ask.until * 0.999999) break;
      g.step();
      dt = Math.max(dt, g.dt);
    }
    if (dt) this.dt = dt;
    return {
      arm: this.arm,
      r: g.maxR,
      z: g.maxZ,
      time: g.time,
      dt: this.dt,
      steps: g.steps,
      full: g.full,
      broken: g.broken,
      border: [g.border(0), g.border(1)],
      pixels: ask.show && this.paint(ask.show.radius, ask.show.layers),
      measure: ask.show && g.measure(),
    };
  }

  /** 氷の濃さ（氷 = 1、氷がたまりかけた点 = たまった量）をなめらかにして、画素へ移す */
  private paint(radius: number, layers: number): Uint8Array<ArrayBuffer> {
    const { state, mass, born, cols, maxZ, age } = this.growth,
      { taps, share } = this,
      n = countWithin(this.list, radius),
      /* 上下にもなめらかにするので、1 段多く作る */
      h = layers + 1,
      dense = new Float32Array(n * h),
      when = new Uint8Array(n * h),
      scale = 255 / AGE_MAX;
    for (let z = 0; z < h; z++) {
      const o = z * cols,
        q = z * n;
      if (z > maxZ + 1) {
        when.fill(age * scale, q);
        break;
      }
      for (let i = 0; i < n; i++) {
        let v = 0,
          b = 0,
          w = 0;
        for (let e = i * TAPS; e < (i + 1) * TAPS; e++) {
          const id = taps[e];
          if (id < 0 || id >= cols) continue;
          const k = o + id;
          if (state[k] === 2) {
            v += share[e];
            b += share[e] * born[k];
            w += share[e];
          } else if (state[k] === 1) v += share[e] * Math.min(0.96, mass[k]);
        }
        dense[q + i] = v;
        when[q + i] = (w ? b / w : age) * scale;
      }
    }
    /* テクスチャの 1 段目は、中央の面の 1 つ下（上と同じ形）にする */
    const out = new Uint8Array(n * layers * 2);
    let o = 0;
    for (let k = 0; k < layers; k++) {
      const z = k === 0 ? 1 : k - 1,
        mid = z * n,
        up = Math.min(h - 1, z + 1) * n,
        down = (z === 0 ? 1 : z - 1) * n;
      for (let i = 0; i < n; i++) {
        out[o++] = 255 * (dense[mid + i] * 0.64 + (dense[up + i] + dense[down + i]) * 0.18);
        out[o++] = when[mid + i];
      }
    }
    return out;
  }
}

/** 6 本の枝の画素を、1 つの立体の画像（RG8 の 3D テクスチャ）に並べる。lists は枝ごとの画素の並び */
export function stack(
  parts: readonly Part[],
  lists: readonly Texel[][],
  radius: number,
  depth: number,
): { width: number; depth: number; data: Uint8Array<ArrayBuffer> } {
  const width = 2 * radius + 3,
    c = radius + 1,
    data = new Uint8Array(width * width * depth * 2);
  for (const { arm, pixels } of parts) {
    if (!pixels) continue;
    const list = lists[arm],
      n = countWithin(list, radius);
    let o = 0;
    for (let k = 0; k < depth; k++)
      for (let i = 0; i < n; i++) {
        const [, x, y] = list[i],
          q = ((k * width + y + c) * width + x + c) * 2;
        data[q] = pixels[o++];
        data[q + 1] = pixels[o++];
      }
  }
  return { width, depth, data };
}
