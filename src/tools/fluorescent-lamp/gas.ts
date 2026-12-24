/** 管の中の粒（電子・水銀・アルゴン・紫外線・見える光）の動き。長さは mm、時間は見やすい速さの秒 */
import { mulberry32 } from '@lib/num/rng';
import { CATHODE, RIN } from './camera';
import { TAU } from './pen';

export interface Mover {
  x: number;
  y: number;
  vx: number;
  vy: number;
}
interface Electron extends Mover {
  /** 次にぶつかれるまでの時間 */
  wait: number;
}
export interface Atom extends Mover {
  /** 励起が続く残りの時間。0 以下なら元の状態 */
  excited: number;
  /** 紫外線を出した直後などに、紫外線を吸わない残りの時間 */
  idle: number;
}
export interface Light extends Mover {
  life: number;
  /** 光の色の番号。紫外線では使わない */
  k: number;
}
export interface Spot {
  x: number;
  y: number;
  a: number;
  /** 光の色の番号。蛍光体がなく熱になるときは -1 */
  k: number;
}
export interface Drive {
  /** 放電の強さ 0〜1 */
  run: number;
  heat: number;
  /** 電子の進む向き。1 で左の電極から出る */
  dir: 1 | -1;
  /** 左の電極から電子が出にくい */
  weak: boolean;
  coat: boolean;
}
/** 放電がこれより弱い間は、電子は電極のまわりに漂う */
const FAINT = 0.05;
/** 水銀原子が受け取るエネルギー [eV] と、速さ 21 のときの電子のエネルギー [eV] */
const EXCITE = 4.9,
  UNIT_EV = 2.2;
/** 見える光を描く時間 [s] */
export const LIGHT_LIFE = 1.1;

const near = (a: Mover, b: Mover, r2: number): boolean => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 < r2;
/** 条件に合うものを残す。並びはその場で詰める */
function keep<T>(list: T[], ok: (v: T) => boolean): void {
  let n = 0;
  for (const v of list) if (ok(v)) list[n++] = v;
  list.length = n;
}

export class Gas {
  readonly electrons: Electron[] = [];
  readonly mercury: Atom[] = [];
  readonly argon: Atom[] = [];
  readonly uv: Light[] = [];
  readonly light: Light[] = [];
  readonly spots: Spot[] = [];
  private readonly rnd = mulberry32(3);
  private due = 0;
  /** 粒を動かす範囲の左右の端。右の端は図の幅で変わる */
  readonly left = -257;
  right = -182;

  constructor() {
    this.fillArgon();
    this.setMercury(8);
  }
  private atom(speed: number): Atom {
    const a = this.rnd() * TAU;
    return {
      x: CATHODE + 8 + this.rnd() * (this.right - CATHODE - 8),
      y: (this.rnd() * 2 - 1) * (RIN - 2.4),
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      excited: 0,
      idle: 0,
    };
  }
  /** 右の端を図の幅に合わせ、原子も同じ割合で詰める。狭い画面でも、初めから図の中に見えるようにする */
  fit(right: number): void {
    const from = CATHODE + 8,
      k = (right - from) / (this.right - from);
    if (k === 1) return;
    for (const a of [...this.argon, ...this.mercury]) a.x = from + (a.x - from) * k;
    this.right = right;
    this.fillArgon();
  }
  /** アルゴンの数を、範囲の広さに合わせる */
  private fillArgon(): void {
    const n = Math.round(0.82 * (this.right - CATHODE - 8));
    while (this.argon.length < n) this.argon.push(this.atom(3));
    this.argon.length = n;
  }
  setMercury(n: number): void {
    while (this.mercury.length < n) this.mercury.push(this.atom(1.8));
    this.mercury.length = n;
  }
  step(dt: number, d: Drive): void {
    if (d.run <= FAINT) this.fadeOut(dt);
    this.emit(dt, d);
    keep(this.electrons, (q) => this.moveElectron(q, dt, d));
    for (const a of this.argon) this.moveAtom(a, dt);
    for (const a of this.mercury) this.moveAtom(a, dt);
    keep(this.uv, (p) => this.moveUv(p, dt, d.coat));
    keep(this.light, (p) => {
      this.fly(p, dt);
      return p.life <= LIGHT_LIFE;
    });
    keep(this.spots, (p) => {
      p.a -= dt * 1.7;
      return p.a > 0;
    });
  }
  /** 放電が消えたら、励起と紫外線も消える */
  private fadeOut(dt: number): void {
    for (const a of this.mercury) a.excited = 0;
    this.uv.length = 0;
    for (const p of this.light) p.life += dt * 4;
  }
  /** 電極から出る電子と、右の電極から来る電子 */
  private emit(dt: number, { run, heat, dir, weak }: Drive): void {
    const r = this.rnd,
      on = run > FAINT;
    this.due += dt * (on ? (weak && dir > 0 ? 5 : 40) : heat > 0.5 ? 14 : 0);
    while (this.due > 1) {
      this.due--;
      if (this.electrons.length > (on ? 32 : 10)) continue;
      const a = (r() - 0.5) * 2.2;
      this.electrons.push(
        dir > 0 || !on
          ? { x: CATHODE + 1.5, y: (r() - 0.5) * 12, vx: 14 * Math.cos(a), vy: 14 * Math.sin(a), wait: 0 }
          : { x: this.right, y: (r() - 0.5) * 22, vx: -20, vy: (r() - 0.5) * 20, wait: 0 },
      );
    }
  }
  /** 範囲から出たら false */
  private moveElectron(q: Electron, dt: number, { run, heat, dir }: Drive): boolean {
    const on = run > FAINT;
    q.wait -= dt;
    if (on) q.vx += dir * 62 * run * dt;
    else {
      q.vx += (CATHODE + 5 - q.x) * 6 * dt;
      q.vy -= q.y * 2 * dt;
    }
    q.x += q.vx * dt;
    q.y += q.vy * dt;
    if (Math.abs(q.y) > RIN - 1) {
      q.y = Math.sign(q.y) * (RIN - 1);
      q.vy *= -0.8;
    }
    if (q.wait <= 0) this.collide(q);
    if (q.x < this.left || (!on && heat < 0.35)) return false;
    if (!on) return this.rnd() >= dt * 0.35;
    return dir > 0 ? q.x <= this.right + 2 : q.x >= CATHODE;
  }
  private collide(q: Electron): void {
    const r = this.rnd,
      speed = Math.hypot(q.vx, q.vy),
      ev = (speed / 21) ** 2 * UNIT_EV,
      turn = (spread: number, v: number, wait: number): void => {
        const t = Math.atan2(q.vy, q.vx) + (r() - 0.5) * spread;
        q.vx = Math.cos(t) * v;
        q.vy = Math.sin(t) * v;
        q.wait = wait;
      };
    /* アルゴンは重いので、向きだけが変わる */
    if (this.argon.some((a) => near(a, q, 1.3))) turn(2.6, speed * 0.98, 0.12);
    const hg = this.mercury.find((a) => near(a, q, 5.2));
    if (!hg) return;
    let v = speed;
    if (ev > EXCITE && hg.excited <= 0) {
      hg.excited = 0.45 + r() * 0.3;
      v = 21 * Math.sqrt(Math.max(0.3, ev - EXCITE) / UNIT_EV);
    }
    turn(2, v, 0.16);
  }
  private moveAtom(a: Atom, dt: number): void {
    a.x += a.vx * dt;
    a.y += a.vy * dt;
    if (a.x < CATHODE + 6) a.vx = Math.abs(a.vx);
    if (a.x > this.right) a.vx = -Math.abs(a.vx);
    if (Math.abs(a.y) > RIN - 2.4) a.vy = -Math.sign(a.y) * Math.abs(a.vy);
    a.idle = Math.max(0, a.idle - dt);
    if (a.excited <= 0) return;
    a.excited -= dt;
    if (a.excited > 0) return;
    const t = this.rnd() * TAU;
    this.uv.push({ x: a.x, y: a.y, vx: Math.cos(t) * 34, vy: Math.sin(t) * 34, life: 0, k: 0 });
    a.idle = 0.5;
  }
  private fly(p: Light, dt: number): void {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life += dt;
  }
  /** 壁に着くか、ほかの水銀に吸われたら false */
  private moveUv(p: Light, dt: number, coat: boolean): boolean {
    const r = this.rnd;
    this.fly(p, dt);
    if (p.x > this.right + 4 || p.x < this.left) return false;
    if (p.life > 0.12)
      for (const a of this.mercury) {
        if (!near(a, p, 4.4)) continue;
        if (a.excited <= 0 && a.idle <= 0 && r() < 0.5) {
          a.excited = 0.3 + r() * 0.3;
          return false;
        }
        a.idle = Math.max(a.idle, 0.12);
      }
    if (Math.abs(p.y) < RIN) return true;
    const side = Math.sign(p.y),
      k = coat ? Math.floor(r() * 3) : -1;
    this.spots.push({ x: p.x, y: RIN * side, a: 1, k });
    if (coat) {
      const t = (r() - 0.5) * 1.9;
      this.light.push({ x: p.x, y: RIN * side, vx: Math.sin(t) * 30, vy: Math.cos(t) * 30 * side, life: 0, k });
    }
    return false;
  }
}
