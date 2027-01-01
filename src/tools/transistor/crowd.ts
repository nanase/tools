/**
 * 断面の図の、層の大きさと粒の動き。座標は図の左上からの px で、上にエミッタとベースの電極、下にコレクタの電極がある。
 * 「主な粒」はエミッタからコレクタへ向かう粒（npn 型では電子、pnp 型では正孔）、「ベースの粒」はベースの多数キャリアを指す。
 * エミッタに入る粒・ベースで使われる粒・コレクタから戻る粒の数の比は、計算した電流の比と同じにする
 */
import { random } from '@lib/num/rng';
import type { Mode, Pol } from './bjt';

/** 今のトランジスタの状態。電圧は npn 型の向きにそろえる */
export interface Now {
  pol: Pol;
  vbe: number;
  vbc: number;
  vce: number;
  ic: number;
  ib: number;
  fwd: number;
  rev: number;
  mode: Mode;
  /** ベースの厚さ（標準の何倍か） */
  w: number;
}
/** エミッタかコレクタの主な粒。列に並び、u は層の境目から列に沿って測った長さ。dx・dy は熱によるずれ */
interface Dot {
  x: number;
  u: number;
  dx: number;
  dy: number;
  vx: number;
  vy: number;
  col: number;
  /** 現れてからの時間 [s] */
  t: number;
}
/** 層の間を飛んでいる主な粒 */
interface Trip {
  x: number;
  y: number;
  vx: number;
  vy: number;
  col: number;
  /** コレクタから入ってきた粒か、いま上へ向かっているか */
  back: boolean;
  up: boolean;
  t: number;
  /** ベースのこの深さ（0〜1）まで進むと再結合する。0 なら通り抜ける */
  die: number;
}
/** ベースの粒の定位置。q はベースの中の高さ（0〜1）で、負ならエミッタの横の、電極から測った長さ [px] */
interface Site {
  x: number;
  q: number;
  h: Majority | null;
}
interface Majority {
  x: number;
  y: number;
  dx: number;
  dy: number;
  vx: number;
  vy: number;
  /** 電極から定位置へ移動している */
  run: boolean;
}
/** ベースからエミッタへ入る粒 */
interface Rise {
  x: number;
  y: number;
  goal: number;
}
/** 再結合した位置に広がる輪 */
export interface Flash {
  x: number;
  y: number;
  t: number;
}
/** 再結合の輪が消えるまでの時間 [s] */
export const FLASH = 0.55;

/** コレクタ電流と同じ 0.35 乗で、電流 [A] を粒の速さの割合にする。100 mA で 1 */
const pace = (i: number): number => (i < 2e-4 ? 0 : Math.min(1.4, (i / 0.1) ** 0.35));
/** 正規分布に近い乱数 */
const noise = (): number => (random() + random() + random() - 1.5) * 1.15;
const share = (a: number, b: number): number => a / Math.max(1e-9, b);

export class Crowd {
  w = 0;
  h = 0;
  /** 粒の半径と間隔 */
  r = 8;
  gap = 30;
  /** 上の電極の下端・エミッタの下端・下の電極の上端 */
  y0 = 0;
  ye = 0;
  yc = 0;
  /** エミッタの側とコレクタの側の空乏層の厚さ */
  d1 = 8;
  d2 = 30;
  now: Now = { pol: 'npn', vbe: 0, vbc: -6, vce: 6, ic: 0, ib: 0, fwd: 0, rev: 0, mode: 'off', w: 1 };
  /** エミッタ・コレクタの主な粒 */
  em: Dot[] = [];
  co: Dot[] = [];
  trips: Trip[] = [];
  sites: Site[] = [];
  rises: Rise[] = [];
  flash: Flash[] = [];
  /** 今の描き方でのベースの厚さ。目標へ少しずつ近づける */
  private tb = 0;
  /** コレクタから戻す粒と、ベースで使う粒の、まだ出していない分 */
  private owe = 0;
  private debt = 0;

  get wide(): boolean {
    return this.w > 700;
  }
  /** エミッタとベースの左右の端・ベースの下端 */
  get e0(): number {
    return this.w * 0.09;
  }
  get e1(): number {
    return this.w * 0.66;
  }
  get b0(): number {
    return this.w * 0.035;
  }
  get b1(): number {
    return this.w * 0.955;
  }
  get yb(): number {
    return this.ye + this.tb;
  }
  /** 20 倍の厚さは図に収まらないので、約 2 倍に描く */
  private get thick(): number {
    return (this.yc - this.y0) * (this.now.w > 2 ? 0.42 : 0.2);
  }
  /** 粒を並べ直す */
  size(w: number, h: number): void {
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    const { wide } = this;
    this.r = wide ? 8.5 : 6.4;
    this.gap = wide ? 34 : 25;
    this.y0 = wide ? 34 : 31;
    this.yc = h - (wide ? 32 : 29);
    this.ye = this.y0 + (this.yc - this.y0) * 0.3;
    this.tb = this.thick;
    this.wells();
    this.em = [];
    this.co = [];
    this.trips = [];
    this.rises = [];
    this.flash = [];
    const { gap } = this,
      /* 隣の列と高さをずらす */
      stagger = (c: number, a: number): number => (c * 0.618 + a) % 1;
    for (let c = 0; c < this.cols('e'); c++)
      for (let u = gap * (0.2 + 0.6 * stagger(c, 0)); u < this.ye - this.y0 + gap; u += gap)
        this.em.push(this.dot('e', c, u));
    for (let c = 0; c < this.cols('c'); c++)
      for (let u = gap * stagger(c, 0.3); u < h; u += gap) this.co.push(this.dot('c', c, u));
    this.lattice();
    for (let k = 0; k < 60; k++) this.shake(1 / 30);
  }

  /* ---------- 粒の位置 ---------- */
  /** エミッタ（e）かコレクタ（c）の列の数と、列の x */
  private cols(k: 'e' | 'c'): number {
    return Math.floor((k === 'e' ? this.e1 - this.e0 - this.r * 2.4 : this.w) / this.gap);
  }
  private colX(k: 'e' | 'c', c: number): number {
    const [a, b] = k === 'e' ? [this.e0, this.e1] : [0, this.w];
    return a + ((c + 0.5) * (b - a)) / this.cols(k);
  }
  /** x にいちばん近いコレクタの列 */
  private near(x: number): number {
    const n = this.cols('c');
    return Math.max(0, Math.min(n - 1, Math.floor((x / this.w) * n)));
  }
  private dot(k: 'e' | 'c', c: number, u: number): Dot {
    return { x: this.colX(k, c), u, dx: 0, dy: 0, vx: 0, vy: 0, col: c, t: 1 };
  }
  emY(d: Dot): number {
    return Math.min(this.ye - 1 - this.r, this.ye - 2 - d.u + d.dy - this.r);
  }
  coY(d: Dot): number {
    return this.yb + this.d2 + this.r + Math.max(0, d.u + d.dy);
  }
  siteY(q: number): number {
    if (q < 0) return this.y0 - q;
    const top = this.ye + this.d1 + this.r;
    return top + Math.max(0, this.yb - 4 - this.r - top) * q;
  }
  /** 空乏層の厚さ。電圧の平方根に比例させ、見やすい幅にする */
  private wells(): void {
    const u = (this.yc - this.y0) / 220,
      { vbe, vbc } = this.now;
    this.d1 = 3 + 13 * u * Math.sqrt(Math.max(0, 0.86 - vbe));
    this.d2 = 5 + 21 * u * Math.sqrt(Math.max(0, 0.75 - vbc));
  }
  /** ベースの粒の定位置を並べる。前の位置に近い粒は引き継ぐ */
  private lattice(): void {
    const { gap, r, b0, b1, y0, ye } = this,
      g = gap * 1.25,
      top = ye + this.d1 + r,
      rows = Math.max(1, Math.floor((ye + this.thick - 4 - r - top) / (gap * 0.92)) + 1),
      old = this.sites,
      next: Site[] = [],
      add = (x: number, q: number): void => {
        const o = old.find((k) => k.h && Math.abs(k.x - x) < g * 0.6 && !next.some((n) => n.h === k.h));
        next.push({ x, q, h: o?.h ?? { x, y: this.siteY(q), dx: 0, dy: 0, vx: 0, vy: 0, run: false } });
      };
    for (let a = 0; a < rows; a++)
      for (let x = b0 + g * (a % 2 ? 0.95 : 0.55); x < b1 - r * 2; x += g) add(x, rows === 1 ? 0.5 : a / (rows - 1));
    /* エミッタの横の、電極へ続く部分 */
    for (let x = this.e1 + g * 0.75; x < b1 - r * 2; x += g)
      for (let y = y0 + r * 1.8; y < ye - r * 0.5; y += gap) add(x, y0 - y);
    this.sites = next;
  }

  /* ---------- 動き ---------- */
  step(dt: number, now: Now): void {
    const thicker = now.w !== this.now.w;
    this.now = now;
    if (thicker) this.lattice();
    this.tb += (this.thick - this.tb) * Math.min(1, dt * 6);
    this.wells();
    this.shake(dt);
    const v = (this.wide ? 62 : 44) * pace(now.ic + now.ib);
    this.emitter(dt, v);
    this.collector(dt, v);
    this.fly(dt);
    this.rise(dt);
    this.feed(dt);
    for (const f of this.flash) f.t += dt;
    this.flash = this.flash.filter((f) => f.t < FLASH);
  }
  /** 熱で揺らす */
  private shake(dt: number): void {
    const kick = this.gap * 7 * Math.sqrt(dt),
      move = (d: { dx: number; dy: number; vx: number; vy: number }): void => {
        d.vx += (-d.dx * 18 - d.vx * 2.4) * dt + noise() * kick;
        d.vy += (-d.dy * 18 - d.vy * 2.4) * dt + noise() * kick;
        d.dx += d.vx * dt;
        d.dy += d.vy * dt;
      };
    for (const d of [...this.em, ...this.co]) {
      move(d);
      d.t += dt;
    }
    for (const { h } of this.sites) if (h) move(h);
  }
  /** エミッタの粒を速さ v [px/s] で境目へ進め、着いた粒をベースへ入れる */
  private emitter(dt: number, v: number): void {
    const { gap, now } = this;
    this.em = this.em.filter((d) => {
      d.u -= v * dt;
      if (d.u > 0) return true;
      this.debt += share(now.ib, now.ib + now.ic);
      let die = 0;
      if (this.debt >= 1) {
        this.debt--;
        /* 厚いベースでは途中で再結合し、薄いベースではベースの粒がエミッタへ入る */
        if (now.w > 2) die = 0.25 + random() * 0.5;
        else this.lift(d);
      }
      this.trips.push({ x: d.x + d.dx, y: this.emY(d), vx: 0, vy: 0, col: d.col, back: false, up: false, t: 0, die });
      return false;
    });
    /* 電極から補う */
    const top = new Array<number>(this.cols('e')).fill(-gap);
    for (const d of this.em) top[d.col] = Math.max(top[d.col], d.u);
    top.forEach((u, c) => {
      if (u < this.ye - this.y0) this.em.push(this.dot('e', c, u + gap));
    });
  }
  /** コレクタの粒を電極へ進め、飽和では一部をベースへ戻す */
  private collector(dt: number, v: number): void {
    const { gap, now, e0, e1 } = this,
      n = this.cols('e'),
      /* エミッタの真下と、その両脇の 1 列ずつが進む */
      down = (v * share(now.ic, now.ic + now.ib) * n) / (n + 2);
    for (const d of this.co) if (Math.abs(d.x - (e0 + e1) / 2) < (e1 - e0) / 2 + gap) d.u += down * dt;
    this.owe += (dt * n * v * share(now.rev, now.fwd)) / gap;
    for (; this.owe > 1; this.owe--) {
      const col = this.near(e0 + random() * (e1 - e0));
      this.trips.push({
        ...{ x: this.colX('c', col), y: this.yb + this.d2, vx: 0, vy: 0, col },
        ...{ back: true, up: true, t: 0, die: 0 },
      });
    }
    /* 列の下の端を補う。流れている間は上から入る粒で埋まるので補わない */
    const low = new Array<number>(this.cols('c')).fill(-gap),
      count = low.map(() => 0);
    for (const d of this.co) {
      low[d.col] = Math.max(low[d.col], d.u);
      count[d.col]++;
    }
    low.forEach((u, c) => {
      if (u < this.yc - this.yb - this.d2 && !(v && count[c] > 1 && u > gap)) this.co.push(this.dot('c', c, u + gap));
    });
    this.co = this.co.filter((d) => this.yb + this.d2 + d.u < this.yc + gap * 1.2);
  }
  /** 層の間の粒を進める */
  private fly(dt: number): void {
    const { ye, yb, d1, d2, r, b0, b1, now } = this,
      u = this.h / 280,
      sat = now.mode === 'sat',
      V = 95 * u;
    this.trips = this.trips.filter((t) => {
      t.t += dt;
      if (t.y < ye + d1 && !t.up) {
        t.vy = V;
        t.y += V * dt;
        return true;
      }
      if (t.y < yb - 4) {
        /* ベースには電界がなく、熱の動きで広がりながら通り抜ける */
        const k = 420 * u * Math.sqrt(dt),
          drift = (t.up ? -1 : 1) * V * (sat ? 0.5 : 0.8);
        t.vx += noise() * k * 1.3 - t.vx * 5 * dt;
        t.vy += noise() * k * (sat ? 1.1 : 0.7) + (drift - t.vy) * 6 * dt;
        t.x = Math.max(b0 + r * 2, Math.min(b1 - r * 2, t.x + t.vx * dt));
        t.y = Math.max(ye + d1 * 0.6 + r * 0.4, t.y + t.vy * dt);
        if (t.up && (t.y < ye + d1 + r * 1.2 || t.t > 0.9)) t.up = false;
        if (!t.die || (t.y - ye) / (yb - ye) <= t.die) return true;
        this.flash.push({ x: t.x, y: t.y, t: 0 });
        this.refill(this.nearest((s) => Math.hypot(s.x - t.x, this.siteY(s.q) - t.y)));
        return false;
      }
      if (t.up) {
        t.y -= V * dt;
        return true;
      }
      /* 空乏層の電界が、コレクタへ引き込む */
      const c = t.back ? t.col : this.near(t.x),
        x = this.colX('c', c);
      t.vy = Math.max(t.vy, V * 0.5) + 900 * u * dt * Math.min(1.6, 0.4 + (0.75 - now.vbc) * 0.4);
      t.vx += ((x - t.x) * 40 - t.vx * 9) * dt;
      t.x += t.vx * dt;
      t.y += t.vy * dt;
      if (t.y < yb + d2 + r) return true;
      if (!t.back) this.co.push({ ...this.dot('c', c, 0), dx: t.x - x, vy: Math.min(60, t.vy * 0.2) });
      return false;
    });
  }
  /** ベースの中の、定位置にいる粒のうち、far がいちばん小さいもの */
  private nearest(far: (s: Site) => number): Site | null {
    let best: Site | null = null,
      l = Number.POSITIVE_INFINITY;
    for (const s of this.sites) {
      if (!s.h || s.h.run || s.q < 0) continue;
      const d = far(s);
      if (d < l) [best, l] = [s, d];
    }
    return best;
  }
  /** 使われたベースの粒を、電極から補う */
  private refill(s: Site | null): void {
    if (!s) return;
    const x = this.w * (0.815 + (random() - 0.5) * 0.08);
    s.h = { x, y: this.y0 + this.r, dx: 0, dy: 0, vx: 0, vy: 0, run: true };
  }
  /** エミッタの粒 d のそばから、ベースの粒をエミッタへ入れる */
  private lift(d: Dot): void {
    const s = this.nearest((k) => Math.abs(k.x - d.x));
    if (!s?.h) return;
    this.rises.push({ x: s.x + s.h.dx, y: this.siteY(s.q), goal: this.ye - this.gap * 0.9 });
    this.refill(s);
  }
  /** エミッタへ入った粒を進め、着いた所で主な粒と再結合させる */
  private rise(dt: number): void {
    this.rises = this.rises.filter((q) => {
      q.y -= (this.h / 280) * 60 * dt;
      if (q.y > q.goal) return true;
      const far = (d: Dot): number => Math.abs(this.emY(d) - q.y),
        pair = this.em.filter((d) => Math.abs(d.x - q.x) < this.gap).sort((a, b) => far(a) - far(b))[0];
      if (pair) pair.t = 0;
      this.flash.push({ x: q.x, y: q.y, t: 0 });
      return false;
    });
  }
  /** 電極から補ったベースの粒を、エミッタの下へ回り込ませて定位置へ運ぶ */
  private feed(dt: number): void {
    const { e1, r, gap } = this,
      go = (this.wide ? 300 : 190) * dt,
      mid = (this.ye + this.d1 + this.yb) / 2;
    for (const { x, q, h } of this.sites) {
      if (!h?.run) continue;
      /* まずエミッタの右下の角まで下り、次に横へ、最後に定位置へ進む */
      const corner = h.x > e1 + r && x < e1 && h.y < mid - 3,
        far = Math.abs(h.x - x) > gap,
        tx = corner ? Math.max(e1 + gap * 0.6, h.x - 40) : x,
        ty = corner || far ? mid : this.siteY(q),
        l = Math.hypot(tx - h.x, ty - h.y);
      if (l > go + 1) {
        h.x += ((tx - h.x) / l) * go;
        h.y += ((ty - h.y) / l) * go;
      } else if (corner || far) {
        h.x = tx;
        h.y = ty;
      } else h.run = false;
    }
  }
}
