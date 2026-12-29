/** 5CB（4-シアノ-4'-ペンチルビフェニル）の分子。結合の長さと角度から組んだ形で、長い軸を x に置く。単位は nm */

import { cross, unit, type V3 } from './mat';
import type { Rods } from './stack';

type Atom = { p: V3; k: 'c' | 'h' | 'n' };
export const ATOMS: Atom[] = (() => {
  const a: Atom[] = [];
  const R = 0.1395;
  const ring = (x: number, tw: number): void => {
    const [c, s] = [Math.cos(tw), Math.sin(tw)];
    for (let i = 0; i < 6; i++) {
      const t = (i * Math.PI) / 3;
      const [u, v] = [Math.cos(t), Math.sin(t)];
      a.push({ p: [x + R * u, R * v * c, R * v * s], k: 'c' });
      if (i % 3) a.push({ p: [x + 0.2475 * u, 0.2475 * v * c, 0.2475 * v * s], k: 'h' });
    }
  };
  /* 2 つのベンゼン環は約 40° ねじれている */
  ring(-0.2135, 0);
  ring(0.2135, 0.7);
  a.push({ p: [-0.2135 - R - 0.144, 0, 0], k: 'c' }, { p: [-0.2135 - R - 0.144 - 0.116, 0, 0], k: 'n' });
  /* ペンチル基。折れ曲がりながら長い軸の向きへ伸びる */
  const [dx, dy] = [0.153 * Math.cos(0.605), 0.153 * Math.sin(0.605)];
  let x = 0.2135 + R + 0.151;
  let y = 0;
  for (let i = 0; i < 5; i++) {
    a.push({ p: [x, y, 0], k: 'c' });
    const o = i % 2 ? 1 : -1;
    for (const z of [0.089, -0.089]) a.push({ p: [x, y + o * 0.062, z], k: 'h' });
    if (i === 4) a.push({ p: [x + 0.09, y - o * 0.062, 0], k: 'h' });
    x += dx;
    y += i % 2 ? -dy : dy;
  }
  const m = (Math.min(...a.map((q) => q.p[0])) + Math.max(...a.map((q) => q.p[0]))) / 2;
  return a.map((q) => ({ ...q, p: [q.p[0] - m, q.p[1], q.p[2]] as V3 }));
})();
/** 注目する 1 つの色。桃色が炭素、白が水素、青が窒素。元素の色を使うのはこの 1 つだけ */
const HOT = { c: [0.95, 0.2, 0.36], h: [0.95, 0.84, 0.82], n: [0.1, 0.3, 1] } as const;
/** まわりの分子の色。手前から奥へ、背景へ溶けるように暗くする */
const NEAR: V3 = [0.13, 0.3, 0.38];
const FAR: V3 = [0.004, 0.007, 0.01];
const RAD = { c: 0.125, h: 0.085, n: 0.125 } as const;
/** 分子の部分。x の範囲で分ける */
export const GROUP = { n: [-9, -0.4], ring: [-0.4, 0.37], tail: [0.37, 9] } as const;

interface One {
  at: V3;
  a: number;
  b: number;
  f: number;
  s: number;
  roll: number;
  lum: number;
}
/** 液晶の中の分子の群れ。向き n のまわりにゆらいでいる。中央の 1 つに注目し、まわりは数を減らして 1 色で描く */
export class Swarm {
  private readonly all: One[] = [];
  private t = 0;
  /** 注目する分子の、いまの原子の位置（ATOMS と同じ順） */
  readonly hero: V3[] = ATOMS.map(() => [0, 0, 0]);
  constructor(half: V3, max = 90) {
    let seed = 11;
    const rnd = (): number => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    this.all.push({ at: [0, 0, 0], a: 0.6, b: 0.07, f: 0.6, s: 1, roll: 0.5, lum: 1 });
    for (let tries = 0; tries < 30000 && this.all.length < max; tries++) {
      const at = [0, 1, 2].map((i) => (rnd() * 2 - 1) * half[i]) as V3;
      if (this.all.some((o, i) => Math.hypot(o.at[0] - at[0], o.at[1] - at[1], o.at[2] - at[2]) < (i ? 1.12 : 1.3)))
        continue;
      this.all.push({
        at,
        a: rnd() * 6.283,
        b: 0.1 + 0.24 * rnd(),
        f: 0.5 + rnd() * 1.2,
        s: rnd() < 0.5 ? -1 : 1,
        roll: rnd() * 6.283,
        lum: 0.72 + 0.5 * rnd(),
      });
    }
  }
  step(dt: number): void {
    this.t += dt;
  }
  /** n = 平均の向き、eye = 見る人の側を向く単位ベクトル */
  rods(n: V3, eye: V3): Rods[] {
    const { all, t } = this;
    const e1 = unit(cross(Math.abs(n[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1], n));
    const e2 = cross(n, e1);
    const kinds = (['c', 'h', 'n'] as const).map((k) => ({
      k,
      list: ATOMS.map((q, i) => ({ ...q, i })).filter((q) => q.k === k),
    }));
    /* 注目する分子より手前にあるものは描かない */
    const seen = all
      .map((o, i) => ({ o, i, z: o.at[0] * eye[0] + o.at[1] * eye[1] + o.at[2] * eye[2] }))
      .filter((q) => !q.i || q.z < 0.35);
    const batch = (list: typeof seen, hot: boolean): Rods[] =>
      kinds.map(({ k, list: at }) => {
        const d = new Float32Array(list.length * at.length * 10);
        let m = 0;
        for (const { o, z } of list) {
          const a = o.a + t * o.f * 0.35;
          const b = o.b * (1 + 0.25 * Math.sin(t * o.f + o.a));
          const [cb, sb] = [Math.cos(b), Math.sin(b)];
          const X = [0, 1, 2].map((j) => o.s * (cb * n[j] + sb * (Math.cos(a) * e1[j] + Math.sin(a) * e2[j]))) as V3;
          const U = unit(cross(Math.abs(X[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], X));
          const V = cross(X, U);
          const w = o.roll + t * o.f * (hot ? 0.25 : 0.6);
          const [c, s] = [Math.cos(w), Math.sin(w)];
          const Y = [0, 1, 2].map((j) => c * U[j] + s * V[j]);
          const Zz = [0, 1, 2].map((j) => -s * U[j] + c * V[j]);
          const f = Math.min(1, Math.max(0, (z + 4.6) / 4.6)) ** 1.7 * o.lum;
          const col = hot ? HOT[k] : [0, 1, 2].map((j) => FAR[j] + (NEAR[j] - FAR[j]) * f);
          for (const { p, i } of at) {
            for (let j = 0; j < 3; j++) {
              const q = o.at[j] + X[j] * p[0] + Y[j] * p[1] + Zz[j] * p[2];
              d[m++] = q;
              if (hot) this.hero[i][j] = q;
            }
            d[m++] = 0;
            d[m++] = 0;
            d[m++] = 1;
            for (let j = 0; j < 3; j++) d[m++] = col[j];
            d[m++] = 1;
          }
        }
        return {
          data: d,
          n: list.length * at.length,
          r: RAD[k],
          l: RAD[k],
          after: 0,
          gloss: hot ? 1 : 0.12,
          ink: hot ? 0.75 : 1,
        };
      });
    return [...batch(seen.slice(1), false), ...batch(seen.slice(0, 1), true)];
  }
}
