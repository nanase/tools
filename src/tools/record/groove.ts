/**
 * 刻んだ溝と、針がたどる動き。長さは µm、時間は disc.ts の数え方。
 * 左右が同じ音なら溝は横に振れ、逆の音なら深さが変わる
 */
import { type Cut, DEEPEST } from './cut';
import { FS, radiusAt, SCRATCH_AT, speedAt, TURN } from './disc';

export type Wall = 0 | 1;
/** 左右の壁に刻む割合。逆の音は −1 */
export type Sides = readonly [l: number, r: number];

/** 傷やほこりを除いた、溝の読み方の条件 */
export interface Shape {
  sides: Sides;
  /** 針先の、溝に沿う向きの丸みの半径 [µm] */
  tip: number;
  /** ほこりの量（0〜1）と傷 */
  dust: number;
  scratch: boolean;
}
export const SHAPE: Shape = { sides: [1, 1], tip: 18, dust: 0, scratch: false };

/** ほこりを置く区間の長さ [s]。1 つの区間に多くても 1 個置く */
const CELL = 0.012;
/** これより動かない壁は、音がないと見なす [µm] */
const STILL = 0.25;
/** 針先を、丸みの 0.8 倍の幅まで左右 M 点ずつ当てる */
const M = 8,
  REACH = 0.8;
const heights = new Float64Array(2 * M + 1);

const hash = (n: number): number => {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

export class Groove {
  cut: Cut | null = null;
  s: Shape = { ...SHAPE };

  /** 変位の補間（3 次）。x はサンプルの番号 */
  private at(a: Int16Array, x: number): number {
    const n = a.length,
      i = Math.floor(x),
      f = x - i;
    let i1 = i % n;
    if (i1 < 0) i1 += n;
    const p0 = a[i1 ? i1 - 1 : n - 1],
      p1 = a[i1],
      i2 = i1 + 1 === n ? 0 : i1 + 1,
      p2 = a[i2],
      p3 = a[i2 + 1 === n ? 0 : i2 + 1];
    return p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)));
  }

  /** 深さの振れが上限に収まるように、さらに弱める割合 */
  get keep(): number {
    const m = this.cut?.max,
      [l, r] = this.s.sides;
    if (!m) return 1;
    const deep = !l ? m.r * Math.SQRT1_2 : !r ? m.l * Math.SQRT1_2 : l * r < 0 ? m.sum : m.diff;
    return Math.min(1, DEEPEST / Math.max(deep, 1e-6));
  }

  /** 溝の内側へ出っ張る向きの、変位の倍率 */
  private scale(wall: Wall): number {
    return (wall ? -1 : 1) * this.s.sides[wall] * this.keep * (this.cut?.unit ?? 0);
  }

  /** 溝の内側へ出っ張る量 */
  height(wall: Wall, t: number): number {
    const c = this.cut;
    if (!c) return 0;
    return this.scale(wall) * this.at(wall ? c.R : c.L, t * FS) + this.dirt(wall, t, speedAt(radiusAt(t)));
  }

  /**
   * 溝の図に出す、傷かほこりの時刻。傷は t より前のいちばん近いもの、ほこりは t の少し先のもので、
   * 両方あるときは k の偶奇で交互に選ぶ。どちらもなければ null
   */
  spot(t: number, k: number): number | null {
    const v = speedAt(radiusAt(t));
    if (this.s.dust > 0 && !(this.s.scratch && k % 2 === 0))
      for (let i = 0; i < 24000; i++) {
        const x = t + (i * 14) / v;
        if (this.dirt(0, x, v) > 5) return x;
      }
    return this.s.scratch ? Math.max(0, (Math.floor(t / TURN - SCRATCH_AT) + SCRATCH_AT) * TURN) : null;
  }

  /** 針の前後 half 秒で、壁がほとんど動いていないか */
  quiet(t: number, half = 0.0016): boolean {
    for (const wall of [0, 1] as const) {
      let lo = Number.POSITIVE_INFINITY,
        hi = Number.NEGATIVE_INFINITY;
      for (let i = -16; i <= 16; i++) {
        const h = this.height(wall, t + (i / 16) * half);
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
      }
      if (hi - lo > STILL) return false;
    }
    return true;
  }

  /** a から b [s] までの間にある、目につく傷とほこり。wall は盛り上がりのある壁 */
  flaws(a: number, b: number): { name: string; t: number; wall: Wall }[] {
    const out: { name: string; t: number; wall: Wall }[] = [];
    if (this.s.scratch)
      for (let k = Math.ceil(a / TURN - SCRATCH_AT); (k + SCRATCH_AT) * TURN <= b; k++)
        out.push({ name: '傷', t: (k + SCRATCH_AT) * TURN, wall: 0 });
    if (this.s.dust > 0)
      for (let k = Math.floor(a / CELL); k <= b / CELL; k++) {
        const m = this.mote(k);
        if (m && m.size > 0.45 && m.t >= a && m.t <= b) out.push({ name: 'ほこり', t: m.t, wall: m.wall });
      }
    return out;
  }
  /** k 番目の区間にあるほこり。なければ null */
  private mote(k: number): { t: number; wall: Wall; size: number } | null {
    if (hash(k * 4 + 1) > this.s.dust * 0.2) return null;
    return { t: (k + 0.2 + 0.6 * hash(k * 4 + 2)) * CELL, wall: hash(k * 4 + 3) < 0.5 ? 0 : 1, size: hash(k * 4) };
  }

  /** ほこりと傷の盛り上がり。v は溝の速さ */
  dirt(wall: Wall, t: number, v: number): number {
    let h = 0;
    if (this.s.scratch) {
      const ph = t / TURN - SCRATCH_AT,
        d = (ph - Math.round(ph)) * TURN * v;
      if (Math.abs(d) < 160) h += 13 * Math.exp(-((d / 38) ** 2)) * (wall ? 0.75 : 1);
    }
    if (this.s.dust > 0) {
      const c = Math.floor(t / CELL);
      for (let k = c - 1; k <= c + 1; k++) {
        const m = this.mote(k);
        if (!m) continue;
        const d = (m.t - t) * v,
          { size } = m;
        if (Math.abs(d) < 90)
          h += (m.wall === wall ? 1 : 0.15) * (2 + 9 * size * size) * Math.exp(-((d / (9 + 9 * size)) ** 2));
      }
    }
    return h;
  }

  /**
   * 丸みのある針先が壁に触れたときの、壁からの押し上げ量。
   * clean が真なら、丸みのない針で傷もほこりもない溝を読んだ量（刻んだとおりの動き）
   */
  trace(wall: Wall, t: number, clean = false): number {
    const c = this.cut;
    if (!c) return 0;
    const a = wall ? c.R : c.L,
      g = this.scale(wall);
    if (clean) return g * this.at(a, t * FS);
    const v = speedAt(radiusAt(t)),
      R = this.s.tip,
      du = (REACH * R) / M,
      x0 = t * FS,
      dx = (du * FS) / v,
      dirty = this.s.dust > 0 || this.s.scratch;
    let best = Number.NEGATIVE_INFINITY,
      at = 0;
    for (let i = -M; i <= M; i++) {
      const u = i * du,
        h = g * this.at(a, x0 + i * dx) + (dirty ? this.dirt(wall, t + u / v, v) : 0) + Math.sqrt(R * R - u * u) - R;
      heights[i + M] = h;
      if (h > best) {
        best = h;
        at = i + M;
      }
    }
    /* 触れる点はサンプルの間にあるので、放物線を当てて頂点を求める */
    if (at > 0 && at < 2 * M) {
      const l = heights[at - 1],
        r = heights[at + 1],
        q = l - 2 * best + r;
      if (q < 0) best -= (r - l) ** 2 / (8 * q);
    }
    return best;
  }
}
