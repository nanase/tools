/** 4 つのシーンが共有する状態。時刻・受信機の場所・衛星・受信機の時計 */
import { C, dot, len, type Site, SLOTS, satAt, scale, site, sub, type V3 } from './orbit';

/** 衛星の色（線形でない sRGB） */
const HUES: readonly V3[] = [
  [0.95, 0.43, 0.38],
  [0.96, 0.6, 0.3],
  [0.52, 0.82, 0.45],
  [0.94, 0.5, 0.72],
  [0.36, 0.76, 0.92],
  [0.69, 0.61, 1],
  [0.24, 0.78, 0.68],
  [0.95, 0.79, 0.34],
];
/** 衛星ごとの色の番号。同時に見える衛星の色がなるべく重ならないように選んだ */
const HUE = [6, 7, 5, 0, 6, 3, 4, 5, 4, 3, 1, 2, 1, 7, 2, 6, 0, 2, 3, 0, 1, 7, 4, 5];
/** 仮に割り当てた PRN 番号 */
const PRN: Record<string, number> = {
  A1: 24,
  A2: 31,
  A3: 30,
  A4: 7,
  B1: 16,
  B2: 25,
  B3: 28,
  B4: 12,
  C1: 29,
  C2: 27,
  C3: 8,
  C4: 17,
  D1: 2,
  D2: 1,
  D3: 21,
  D4: 4,
  E1: 20,
  E2: 22,
  E3: 5,
  E4: 18,
  F1: 14,
  F2: 15,
  F3: 13,
  F4: 23,
};

export interface Star {
  i: number;
  prn: number;
  hue: V3;
  /** 地球に固定した座標 [m] */
  pos: V3;
  /** 受信機から見た向き（東・北・上） */
  dir: V3;
  r: number;
  /** 高さ [°] */
  el: number;
  /** 地平線より上 */
  up: boolean;
}

export class World {
  /** 標準の配置の時刻からの秒 */
  t = 0;
  lat = 35.68;
  lon = 139.75;
  s: Site = site(this.lat, this.lon);
  /** 受信機の時計の進み [s] */
  err = 0.0043;
  /** 利用者が隠した衛星 */
  readonly off = new Set<number>();
  sats: Star[] = [];

  constructor(t: number) {
    this.t = t;
    this.update();
  }
  move(lat: number, lon: number): void {
    this.lat = lat;
    this.lon = lon;
    this.s = site(lat, lon);
    this.update();
  }
  update(): void {
    const { s } = this;
    this.sats = SLOTS.map(([name], i) => {
      const pos = satAt(i, this.t),
        v = sub(pos, s.pos),
        r = len(v),
        d = scale(v, 1 / r),
        el = (Math.asin(dot(d, s.u)) * 180) / Math.PI;
      return {
        i,
        prn: PRN[name],
        hue: HUES[HUE[i]],
        pos,
        dir: [dot(d, s.e), dot(d, s.n), dot(d, s.u)],
        r,
        el,
        up: el > 8,
      };
    });
  }
  /** 見えていて、隠していない衛星 */
  get seen(): Star[] {
    return this.sats.filter((q) => q.up && !this.off.has(q.i));
  }
  /** c の中から、空に広がる 4 機を選ぶ */
  four(c: readonly Star[]): Star[] {
    let best: Star[] = c.slice(0, 4),
      top = -1;
    const vol = (g: Star[]): number => {
      const [a, b, d, e] = g.map((q) => q.dir),
        u = sub(b, a),
        v = sub(d, a),
        w = sub(e, a);
      return Math.abs(
        u[0] * (v[1] * w[2] - v[2] * w[1]) - u[1] * (v[0] * w[2] - v[2] * w[0]) + u[2] * (v[0] * w[1] - v[1] * w[0]),
      );
    };
    for (let a = 0; a < c.length; a++)
      for (let b = a + 1; b < c.length; b++)
        for (let d = b + 1; d < c.length; d++)
          for (let e = d + 1; e < c.length; e++) {
            const g = [c[a], c[b], c[d], c[e]],
              k = new Set(g.map((q) => q.hue)).size,
              v = vol(g) * (k === 4 ? 1 : 0.12) * (g.every((q) => q.el > 18) ? 1 : 0.4);
            if (v > top) {
              top = v;
              best = g;
            }
          }
    return best;
  }
}

/** 光が距離 r [m] を進む時間 [ms] */
export const flight = (r: number): number => (r / C) * 1000;
