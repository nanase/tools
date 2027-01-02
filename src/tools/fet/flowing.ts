/** 断面の図の粒。Stream は通り道に沿って一定の量で流れる列、Gas は領域の中で反発しながら揺れる集まり */
import { random } from '@lib/num/rng';

/** 電流 [A] を粒の流れる速さの割合にする。共有の flowSpeed と同じ 0.35 乗で、100 mA で 1 */
export const pace = (i: number): number => (i < 1e-4 ? 0 : Math.min(1.4, (i / 0.1) ** 0.35));
/** 番号 n から決まる 0〜1 の値。同じ番号ならいつも同じ */
export const hash = (n: number): number => {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};
/** 通り道を分けて数える区間の数 */
const M = 120;
/**
 * 通り道の粒。どの断面でも 1 秒に通る数が同じで、まばらな所ほど速い。
 * λ（1 px あたりの数）から位置を求めるので、電圧を変えると並びがなめらかに変わる。増える粒は入口から入る
 */
export class Stream {
  /** 通り過ぎた数 */
  phase = random();
  /** 入口から各区間の終わりまでの、粒の数の合計 */
  private readonly cum = new Float64Array(M + 1);
  /** 通り道の長さ [px] */
  len = 1;
  /** 長さと、場所 s ごとの 1 px あたりの粒の数を決める */
  shape(len: number, lam: (s: number) => number): void {
    this.len = len;
    for (let k = 0; k < M; k++) this.cum[k + 1] = this.cum[k] + (lam(((k + 0.5) / M) * len) * len) / M;
  }
  /** 進めて、出口へ着いた数を返す */
  step(n: number): number {
    const was = Math.floor(this.phase);
    this.phase += n;
    return Math.floor(this.phase) - was;
  }
  /** 粒ごとに、通り道の上の長さと、粒に固有の番号を渡す */
  each(put: (s: number, id: number) => void): void {
    const { cum } = this,
      N = cum[M],
      P = Math.floor(this.phase),
      u = this.phase - P;
    if (N < 0.5) return;
    let k = M;
    for (let n = 0; ; n++) {
      const id = n + P,
        at = N - n - 1 + u + (hash(id) - 0.5) * 0.7;
      if (N - n - 1 + u < -0.5) break;
      const q = Math.max(0, Math.min(N, at));
      while (k > 0 && cum[k - 1] > q) k--;
      while (k < M && cum[k] < q) k++;
      const a = cum[Math.max(0, k - 1)],
        d = cum[k] - a;
      put(((Math.max(0, k - 1) + (d > 1e-9 ? (q - a) / d : 0)) / M) * this.len, id);
    }
  }
}
export interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 足してからの時間 [s] */
  t: number;
}
/** 長方形の中の粒 */
export class Gas {
  list: Bit[] = [];
  /** 電流による左右の移動の速さ [px/s] */
  drift = 0;
  constructor(
    public x0 = 0,
    public y0 = 0,
    public x1 = 1,
    public y1 = 1,
    public gap = 30,
  ) {
    const n = Math.max(3, Math.round(((x1 - x0) * (y1 - y0)) / (gap * gap * 0.92)));
    for (let k = 0; k < n; k++) this.add(x0 + random() * (x1 - x0), y0 + random() * (y1 - y0), 1);
    for (let k = 0; k < 90; k++) this.step(1 / 30);
  }
  add(x: number, y: number, t = 0): void {
    this.list.push({ x, y, vx: 0, vy: 0, t });
  }
  /** (x, y) にいちばん近い粒を取り出す */
  take(x: number, y: number): void {
    let b = -1,
      l = 1e9;
    this.list.forEach((d, k) => {
      const q = (d.x - x) ** 2 + (d.y - y) ** 2;
      if (q < l) [b, l] = [k, q];
    });
    if (b >= 0) this.list.splice(b, 1);
  }
  step(dt: number): void {
    const { list: a, gap, x0, x1, y0, y1 } = this,
      R = gap * 1.5,
      kick = gap * 6 * Math.sqrt(dt);
    for (let i = 0; i < a.length; i++)
      for (let j = i + 1; j < a.length; j++) {
        const dx = a[i].x - a[j].x,
          dy = a[i].y - a[j].y,
          l = Math.hypot(dx, dy) + 0.01;
        if (l > R) continue;
        const f = ((1 - l / R) * gap * 55 * dt) / l;
        a[i].vx += dx * f;
        a[i].vy += dy * f;
        a[j].vx -= dx * f;
        a[j].vy -= dy * f;
      }
    const e = Math.exp(-5 * dt);
    for (const d of a) {
      d.t += dt;
      d.vx = d.vx * e + (random() - 0.5) * kick;
      d.vy = d.vy * e + (random() - 0.5) * kick;
      d.x = Math.max(x0, Math.min(x1, d.x + (d.vx + this.drift) * dt));
      d.y = Math.max(y0, Math.min(y1, d.y + d.vy * dt));
    }
  }
}
