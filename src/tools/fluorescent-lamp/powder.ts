/** 蛍光体の粉の層と、紫外線を受けて光る動き。長さは mm */
import { mod } from '@lib/num/mod';
import { mulberry32 } from '@lib/num/rng';
import { LAYER, RIN } from './camera';
import type { Light } from './gas';
import { TAU } from './pen';

export interface Grain {
  x: number;
  y: number;
  r: number;
  /** 光の色の番号 */
  k: number;
  /** 形のでこぼこ */
  edge: readonly number[];
  /** 光の強さと、紫外線を受けてから光を出すまでの残りの時間 */
  lit: number;
  wait: number;
  /** くり返した並びのうち、紫外線が当たった粒の x */
  hitX: number;
}
/** 粒の並びをくり返す幅 */
export const PERIOD = 0.125;
/** 光が画面に残る時間 [s] */
const LIFE = 4;
/** 紫外線の光子のうち、見える光を出させる割合 */
const YIELD = 0.86;
/** 見える光のうち、いったん管の中へ戻る割合 */
const INWARD = 0.24;

function pack(): Grain[] {
  const r = mulberry32(12),
    out: Grain[] = [];
  for (let t = 0; t < 5200; t++) {
    /* 大きな粒を先に置き、すき間を小さな粒で埋める */
    const size = (t < 1500 ? 1.75 + 1.5 * r() : 0.75 + 0.9 * r()) * 1e-3,
      x = r() * PERIOD,
      y = RIN - LAYER + size + r() * (LAYER - 2 * size),
      gap = (q: Grain): number => {
        const d = Math.abs(q.x - x);
        return Math.hypot(Math.min(d, PERIOD - d), q.y - y);
      };
    if (out.some((q) => gap(q) < (q.r + size) * 0.9)) continue;
    const k = Math.floor(r() * 3),
      edge = Array.from({ length: 8 }, () => 0.84 + 0.26 * r());
    out.push({ x, y, r: size, k, edge, lit: 0, wait: 0, hitX: 0 });
  }
  return out.sort((a, b) => a.r - b.r);
}
interface Ray extends Light {
  /** 紫外線が粒に当たり始める、層の中の深さ */
  depth: number;
}
/** 図に見えている範囲 */
export interface Window {
  x: number;
  y: number;
  w: number;
  h: number;
}
export class Powder {
  /** 紫外線（k = -1）と見える光 */
  rays: Ray[] = [];
  heats: { x: number; y: number; a: number }[] = [];
  private made: Grain[] | null = null;
  private due = 0;
  private readonly rnd = mulberry32(21);

  /** 粒を並べる計算に時間がかかるので、初めて見せるときに作る */
  get grains(): Grain[] {
    this.made ??= pack();
    return this.made;
  }
  /** rate は 1 秒に届く紫外線の数 */
  step(dt: number, win: Window, rate: number, coat: boolean): void {
    const r = this.rnd;
    this.due += dt * rate;
    while (this.due > 1) {
      this.due--;
      const t = (r() - 0.5) * 1.5;
      this.rays.push({
        x: win.x + (r() - 0.5) * win.w * 0.86,
        y: win.y - win.h / 2,
        vx: Math.sin(t) * 0.017,
        vy: Math.cos(t) * 0.017,
        k: -1,
        life: 0,
        depth: 0.0004 + r() * 0.011,
      });
    }
    this.rays = this.rays.filter((p) => {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life += dt;
      return !this.absorbed(p, coat) && p.life <= LIFE && Math.abs(p.y - win.y) <= win.h;
    });
    for (const q of this.grains) this.shine(q, dt);
    for (const p of this.heats) p.a -= dt * 0.9;
    this.heats = this.heats.filter((p) => p.a > 0);
  }
  private absorbed(p: Ray, coat: boolean): boolean {
    if (p.k >= 0) return false;
    if (!coat) {
      if (p.y <= RIN + 0.0012) return false;
      this.heats.push({ x: p.x, y: p.y, a: 1 });
      return true;
    }
    if (p.y <= RIN - LAYER + p.depth) return false;
    const x = mod(p.x, PERIOD),
      q = this.grains.find((o) => o.r > 0.0012 && Math.hypot(o.x - x, o.y - p.y) < o.r);
    if (!q) return false;
    q.lit = 1;
    q.wait = 0.34 + 0.2 * this.rnd();
    q.hitX = p.x - x + q.x;
    return true;
  }
  private shine(q: Grain, dt: number): void {
    if (q.wait <= 0) {
      q.lit = Math.max(0, q.lit - dt * 1.5);
      return;
    }
    q.wait -= dt;
    if (q.wait > 0) return;
    const r = this.rnd;
    if (r() >= YIELD) {
      this.heats.push({ x: q.hitX, y: q.y, a: 1 });
      return;
    }
    const t = (r() - 0.5) * 2 + (r() < INWARD ? TAU / 2 : 0);
    this.rays.push({
      x: q.hitX,
      y: q.y,
      vx: Math.sin(t) * 0.02,
      vy: Math.cos(t) * 0.02,
      k: q.k,
      life: 0,
      depth: 0,
    });
  }
  /** 光っている途中の粒を消す */
  clear(): void {
    this.rays = [];
    this.heats = [];
    for (const q of this.made ?? []) {
      q.lit = 0;
      q.wait = 0;
    }
  }
}
export const fade = (life: number): number => LIFE - life;
