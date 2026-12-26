/**
 * 極の表面と電解質の中の粒の動き。電子は外の回路だけを通り、イオンは電荷の符号で決まる向きへ流れる。
 * 極で出入りした電荷と、真ん中を通ったイオンの電荷の差（bias）を覚えておき、差が大きいほどイオンを強く引く。
 * イオンを止めると差がたまり、電子も出られなくなる
 */
import { random } from '@lib/num/rng';
import type { CellId } from './cells';
import { type Few, IONS, KINDS, type Kind, type Side, type Sp } from './kinds';

export type XY = [number, number];
/** 極の中の 1 か所。s は放電で変わる前（0）か後（1）か */
export interface Site {
  x: number;
  y: number;
  s: 0 | 1;
  /** 反応の途中か、粒が着くのを待っている */
  hold: boolean;
  /** 変わった時刻 */
  t: number;
}
export interface Pt {
  sp: Sp;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 濃さ */
  a: number;
  /** 極へ取り込まれるか、極から出てくる途中の行き先 */
  go: null | { x: number; y: number; done: () => void };
  hx: number;
  side: number;
  /** 多すぎるので、薄くして消す */
  leave: boolean;
}
export interface El {
  x: number;
  y: number;
  path: XY[];
  /** 道の上で進んだ長さ */
  k: number;
  done: () => void;
}
export interface Puff {
  x: number;
  y: number;
  t: number;
  k: 'gas' | 'grain';
}
/** 極の奥とのあいだを動く粒 */
export interface Roam {
  x: number;
  y: number;
  from: number;
  to: number;
  /** 進み（0〜1） */
  u: number;
  side: Side;
  /** 着いたときの状態 */
  s: 0 | 1;
  site: Site | null;
}
export interface Box {
  w: number;
  top: number;
  bottom: number;
  /** 極の幅 */
  edge: number;
  /** イオンの数の倍率 */
  many: number;
}
interface Turn {
  s: Side;
  sites: Site[];
  eat: Few;
  put: Few;
  to: 0 | 1;
}
const hash = (v: number): number => {
  const x = Math.sin(v * 12.9898 + 4.1) * 43758.5453;
  return x - Math.floor(x);
};
/** 極と電解質のあいだの電荷の差が、これより大きいと次の電子が出ない。イオンを止めると、少しの差で止まる */
const LIMIT = 12;
export const SHUT = 4;
/** 極の奥とのあいだを動く粒が着くまでの時間 [s] */
const ROAM_S = 1.5;
/** 図に出す粒の数と、計算した使った割合の差を、これより小さく保つ [個] */
const SLACK = 1.2;

export class Micro {
  readonly k: Kind;
  /** 極と電解質の境と、まん中 */
  readonly L: number;
  readonly R: number;
  readonly mid: number;
  neg: Site[];
  pos: Site[];
  ions: Pt[] = [];
  els: El[] = [];
  puffs: Puff[] = [];
  roams: Roam[] = [];
  t = 0;
  bias = 0;
  /** 1 秒に送る電子の数と、電子の速さ */
  rate = 1;
  speed = 210;
  /** 回路がつながっている */
  wire = true;
  /** イオンがまん中を通れる */
  pass = true;
  charge = false;
  /** 両方の極が同じ物質 */
  same = false;
  /** 自分では送らない */
  hand = false;
  /** イオンが着くのを待っていて、まだ電子を放していない回数 */
  private pending = 0;
  /** 図に置くイオンの数 */
  private readonly amount = new Map<Sp, number>();
  private acc = 0.9;
  private wait = 0;

  /** lane は、負極の上から正極の上までの導線に沿った点 */
  constructor(
    readonly id: CellId,
    readonly box: Box,
    readonly lane: XY[],
  ) {
    this.k = KINDS[id];
    this.L = box.edge;
    this.R = box.w - box.edge;
    this.mid = box.w / 2;
    this.neg = this.lattice(this.k.neg, false);
    this.pos = this.lattice(this.k.pos, true);
    const { top, bottom } = box;
    for (const [sp, n] of this.k.pool) {
      const m = Math.max(2, Math.round(n * box.many * Math.min(1, (this.R - this.L) / 430)));
      this.amount.set(sp, m);
      for (let i = 0; i < m; i++) this.add(sp, this.spot(sp), top + 24 + ((i + 0.5) / m) * (bottom - top - 48), 1);
    }
  }
  private spot(sp: Sp): number {
    const { L, R, mid } = this;
    if (this.k.two && sp === 'Zn') return L + 20 + random() * (mid - L - 50);
    if (this.k.two && sp === 'Cu') return mid + 30 + random() * (R - mid - 50);
    return L + 22 + random() * (R - L - 44);
  }
  private add(sp: Sp, x: number, y: number, a = 0): Pt {
    const p: Pt = { sp, x, y, vx: 0, vy: 0, a, go: null, hx: x, side: Math.sign(x - this.mid) || 1, leave: false };
    this.ions.push(p);
    return p;
  }
  private lattice(s: Side, right: boolean): Site[] {
    const { top, bottom } = this.box;
    const layer = s.look === 'layerC' || s.look === 'layerO';
    const round = s.look === 'ball' || s.look === 'hydride';
    const dx = layer ? 34 : round ? 40 : 58;
    const dy = layer ? 48 : round ? 36 : 47;
    const cols = Math.floor((this.L - 6) / dx);
    const rows = Math.floor((bottom - top - 10) / dy);
    /* 積もる極は、表面に空きを残す */
    const bare = s.grow ? 2 : 0;
    const out: Site[] = [];
    for (let c = 0; c < Math.max(1, cols - bare); c++)
      for (let r = 0; r < rows; r++) {
        const depth = (bare + c + 0.5) * dx + 3 + (layer ? 0 : ((r % 2) - 0.5) * dx * 0.5);
        out.push({
          x: right ? this.R + depth : this.L - depth,
          y: top + dy * 0.5 + 6 + r * dy,
          s: 0,
          hold: false,
          t: -9,
        });
      }
    /* 表面に近い順に、少し乱して変わっていく */
    const far = (p: Site): number => this.depth(p) + hash(p.y) * dx * 0.9;
    return out.sort((p, q) => far(p) - far(q));
  }
  private depth(p: Site): number {
    return p.x < this.mid ? this.L - p.x : p.x - this.R;
  }
  /** 反応する物質の減り方を見せる極 */
  private worn(): [Side, Site[]][] {
    const { neg, pos } = this.k;
    return pos.grow || pos.gas
      ? [[neg, this.neg]]
      : [
          [neg, this.neg],
          [pos, this.pos],
        ];
  }
  /** はじめから使った割合を d にする */
  use(d: number): void {
    this.roams = [];
    for (const [, sites] of this.worn()) {
      /* 表面に近い順を少し乱し、反応する物質が表面にも残るようにする */
      const o = sites
        .map((q, i) => [(i / sites.length) * 0.35 + hash(i * 3.7 + 1), q] as const)
        .sort((x, y) => x[0] - y[0]);
      o.forEach(([, q], i) => {
        q.s = i < sites.length * d ? 1 : 0;
        q.hold = false;
        q.t = -9;
      });
    }
  }
  /**
   * 変わった粒の割合を、計算した使った割合 d に近づける。
   * 図で反応する数は実際よりはるかに少ないので、余る変化は、極の奥とのあいだを動く粒で表す
   */
  follow(d: number, dt: number): void {
    this.wait -= dt;
    if (this.wait > 0) return;
    for (const [side, sites] of this.worn()) {
      const now = sites.filter((q) => q.s === 1).length;
      const coming = this.roams.reduce((n, r) => n + (r.side === side && r.site ? (r.s ? 1 : -1) : 0), 0);
      const over = now + coming - sites.length * Math.max(0, Math.min(1, d));
      if (Math.abs(over) < SLACK) continue;
      const to = over > 0 ? 0 : 1;
      const free = sites.filter((q) => !q.hold && q.s !== to && this.t - q.t > 1);
      if (!free.length) continue;
      const site = free.reduce((a, b) => (b.t < a.t || (b.t === a.t && random() < 0.3) ? b : a));
      this.bring(side, site, to);
      this.wait = 0.22;
    }
  }
  private bring(side: Side, site: Site, to: 0 | 1): void {
    const out = site.x < this.mid ? -14 : this.box.w + 14;
    /* 変わったあとの物質がないときは、溶けて抜けるだけ */
    const none = !(to ? side.b : side.a)[0] && !side.roam;
    if (none || (side.roam && side.roam[1] !== to)) {
      site.s = to;
      site.t = this.t;
      if (!none) this.roams.push({ x: site.x, y: site.y, from: site.x, to: out, u: 0, side, s: to, site: null });
      return;
    }
    site.hold = true;
    this.roams.push({ x: out, y: site.y, from: out, to: site.x, u: 0, side, s: to, site });
  }

  private near(sp: Sp, x: number, y: number): Pt | null {
    let best: Pt | null = null;
    let m = 1e9;
    for (const p of this.ions) {
      if (p.sp !== sp || p.go || p.leave) continue;
      if (!this.pass && Math.sign(p.x - this.mid) !== Math.sign(x - this.mid)) continue;
      const d = Math.hypot(p.x - x, (p.y - y) * 0.7);
      if (d < m) {
        m = d;
        best = p;
      }
    }
    return best;
  }
  private turnOf(neg: boolean): Turn {
    const s = neg ? this.k.neg : this.k.pos;
    const f = !this.charge;
    return {
      s,
      sites: neg ? this.neg : this.pos,
      eat: f ? s.eat : s.put,
      put: f ? s.put : s.eat,
      to: f ? 1 : 0,
    };
  }
  private pick({ sites, to, s }: Turn): Site[] {
    if (s.gas || s.grow) {
      /* 銅の表面 */
      const face = sites.filter((q) => this.depth(q) < (s.grow ? 140 : 60));
      return Array.from({ length: s.per }, () => face[Math.floor(random() * face.length)] ?? sites[0]);
    }
    const fresh = sites.filter((q) => q.s !== to);
    if (this.hand && !fresh.length) return [];
    /* 残りが少ないときは、先に送った電子が向かっている粒と、変わったあとの粒も使い、電流に合う数の電子を送る */
    return [...fresh.filter((q) => !q.hold), ...fresh.filter((q) => q.hold), ...sites.filter((q) => q.s === to)].slice(
      0,
      s.per,
    );
  }
  /** 送っている途中の電子がない */
  get idle(): boolean {
    return !this.els.length && !this.pending;
  }
  /** 次の電子が出てくる所 */
  get next(): Site | undefined {
    const { sites, to } = this.turnOf(!this.charge);
    return sites.find((q) => !q.hold && q.s !== to);
  }
  /** 電子 2 個を送る。start は、手で運んだときに放した位置 */
  send(start?: XY): boolean {
    if (this.same || !this.wire) return false;
    if (this.bias + (this.pass ? 0 : this.els.length + this.pending * 2) >= (this.pass ? LIMIT : SHUT)) return false;
    const from = this.turnOf(!this.charge);
    const to = this.turnOf(this.charge);
    const A = this.pick(from);
    const B = this.pick(to);
    if (!A.length || !B.length) return false;
    for (const s of [...A, ...B]) s.hold = true;
    const take = (n: number, sites: Site[], eat: Few, done: () => void): void => {
      if (!n) done();
      let left = n;
      const got = (): void => {
        if (--left === 0) done();
      };
      for (const [sp, m] of eat) for (let i = 0; i < m; i++) this.pull(sp, sites[i % sites.length], got);
    };
    const count = (f: Few): number => f.reduce((n, [, m]) => n + m, 0);
    const finish = (d: Turn, sites: Site[]): void => {
      for (const s of sites) this.turn(s, d);
      for (const [sp, n] of d.put) for (let i = 0; i < n; i++) this.out(sp, sites[i % sites.length]);
    };
    let landed = 0;
    const land = (): void => {
      if (++landed < 2) return;
      this.bias += 2;
      take(count(to.eat), B, to.eat, () => {
        finish(to, B);
        if (to.s.gas) this.puffs.push({ x: this.R - 8, y: B[0].y, t: this.t, k: 'gas' });
        if (to.s.grow) this.pile(B[0]);
      });
    };
    const fly = (path: (i: number) => XY[]): void => {
      for (let i = 0; i < 2; i++) {
        const p = path(i);
        this.els.push({ x: p[0][0], y: p[0][1], path: p, k: -i * 26, done: land });
      }
    };
    if (start) fly((i) => this.rest(start, B[i % B.length]));
    /* 必要なイオンが着いてから、電子を放す */
    this.pending++;
    take(count(from.eat), A, from.eat, () => {
      this.pending--;
      finish(from, A);
      if (!start) fly((i) => this.route(A[i % A.length], B[i % B.length], i));
    });
    return true;
  }
  /** 電子が通る道。a は出る所、b は受け取る所 */
  private route(a: Site, b: Site, i: number): XY[] {
    const n = this.charge ? [...this.lane].reverse() : this.lane;
    const o = i ? 7 : -7;
    return [[a.x, a.y + o], ...n, [b.x, b.y + o]];
  }
  /** 手で運んだ所から先の道 */
  private rest(p: XY, b: Site): XY[] {
    const r = this.charge ? [...this.lane].reverse() : this.lane;
    const end: XY = [b.x, b.y];
    if (p[1] > this.box.top && p[0] < this.mid === b.x < this.mid) return [p, end];
    const away = (q: XY): number => Math.hypot(q[0] - p[0], q[1] - p[1]);
    const near = r.reduce((m, q, k) => (away(q) < away(r[m]) ? k : m), 0);
    return [p, ...r.slice(near + 1), end];
  }
  private turn(s: Site, d: Turn): void {
    s.hold = false;
    s.t = this.t;
    if (!d.s.grow && !d.s.gas) s.s = d.to;
  }
  /** 銅が表面に積もる */
  private pile(near: Site): void {
    if (Math.min(...this.pos.map((s) => s.x)) < this.R - 26) return;
    const x = Math.min(...this.pos.filter((s) => Math.abs(s.y - near.y) < 4).map((s) => s.x)) - 40;
    if (x > this.R - 30) this.pos.push({ x, y: near.y, s: 0, hold: false, t: this.t });
  }
  private edge(s: Site): number {
    return s.x < this.mid ? this.L + 16 : this.R - 16;
  }
  private out(sp: Sp, s: Site): void {
    const p = this.add(sp, s.x, s.y + (random() - 0.5) * 14);
    p.go = {
      x: this.edge(s) + (s.x < this.mid ? 1 : -1) * random() * 26,
      y: s.y + (random() - 0.5) * 34,
      done: () => undefined,
    };
  }
  private pull(sp: Sp, s: Site, done: () => void): void {
    const p = this.near(sp, s.x, s.y) ?? this.add(sp, this.edge(s), s.y);
    /* 層の間へは、層に沿って横から入る */
    const x = this.k.pos.look === 'layerO' ? s.x : s.x + (s.x < this.mid ? 13 : -13);
    p.go = {
      x,
      y: s.y,
      done: () => {
        this.ions.splice(this.ions.indexOf(p), 1);
        done();
      },
    };
  }

  step(dt: number): void {
    this.t += dt;
    if (!this.hand && this.wire && !this.same) {
      /* 1 コマの増え方が小さくても、たまれば必ず送る */
      this.acc += (dt * this.rate) / 2;
      while (this.acc >= 1) {
        this.acc -= 1;
        this.send();
      }
    }
    this.fly(dt);
    this.swim(dt);
    this.wander(dt);
    if (this.k.meet) this.join();
    this.spread(dt);
    this.puffs = this.puffs.filter((p) => this.t - p.t < (p.k === 'grain' ? 14 : 3.2));
  }
  private fly(dt: number): void {
    for (const e of [...this.els]) {
      e.k += dt * this.speed;
      const p = e.path;
      let k = Math.max(0, e.k);
      let i = 0;
      let l = 0;
      for (; i < p.length - 1; i++) {
        l = Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]);
        if (k <= l) break;
        k -= l;
      }
      if (i >= p.length - 1) {
        this.els.splice(this.els.indexOf(e), 1);
        e.done();
        continue;
      }
      const f = k / (l || 1);
      e.x = p[i][0] + (p[i + 1][0] - p[i][0]) * f;
      e.y = p[i][1] + (p[i + 1][1] - p[i][1]) * f;
    }
  }
  /** イオン。電荷の差が 0 に近いときは揺れるだけ */
  private swim(dt: number): void {
    const { L, R, mid } = this;
    const { top, bottom } = this.box;
    const dir = this.charge ? -1 : 1;
    /* 電流が大きく、差が 6 を超えたら、上限に届いて電子が止まる前に取り戻せるよう強く引く */
    const pull = (Math.max(0, Math.min(3, this.bias)) + Math.max(0, Math.min(6, this.bias - 6)) * 0.5) * 26;
    /* 種類ごとに、まん中からの寄りを戻す */
    const lean = new Map<Sp, number>();
    if (this.pass && !this.k.two)
      for (const [sp] of this.k.pool) {
        const a = this.ions.filter((q) => q.sp === sp && !q.go);
        lean.set(sp, a.length ? mid - a.reduce((u, q) => u + q.x, 0) / a.length : 0);
      }
    for (const p of [...this.ions]) {
      p.a = Math.min(1, p.a + dt * (p.leave ? -1.5 : 3));
      if (p.a <= 0) {
        this.ions.splice(this.ions.indexOf(p), 1);
        continue;
      }
      const o = IONS[p.sp];
      if (p.go) {
        const dx = p.go.x - p.x;
        const dy = p.go.y - p.y;
        const d = Math.hypot(dx, dy);
        const v = Math.min(d, dt * 170);
        if (d < 3) {
          const g = p.go;
          p.go = null;
          p.hx = p.x;
          g.done();
        } else if (Math.abs(dy) > 5 && p.x > L + 6 && p.x < R - 6) {
          /* 先に縦をそろえ、そのあと横から入る */
          p.y += Math.sign(dy) * Math.min(Math.abs(dy), v * 0.8);
          p.x += (dx / d) * v * 0.45;
        } else {
          p.x += (dx / d) * v;
          p.y += (dy / d) * v;
        }
        continue;
      }
      /* 極のすぐ前に溜まらないように散らす */
      const wall = Math.max(0, 60 - (p.x - L)) - Math.max(0, 60 - (R - p.x));
      p.vx += (wall * 5 + (lean.get(p.sp) ?? 0) * 2.2 + (random() - 0.5) * 1260) * dt;
      p.vy += (random() - 0.5) * 1260 * dt;
      p.vx *= Math.exp(-dt * 3.2);
      p.vy *= Math.exp(-dt * 3.2);
      const before = p.x;
      p.x += (p.vx + (o.main ? Math.sign(o.q) * dir * pull : (p.hx - p.x) * 0.5)) * dt;
      p.y += p.vy * dt;
      p.x = Math.max(L + o.r + 2, Math.min(R - o.r - 2, p.x));
      const label = Math.abs(p.x - mid) < 40 + o.r ? 28 : 0;
      p.y = Math.max(top + o.r + 2, Math.min(bottom - o.r - 4 - label, p.y));
      if (this.pass && !(this.k.two && p.sp === 'Cu')) continue;
      /* 仕切りを越えない */
      const g = o.r + 5;
      const s = before < mid ? -1 : 1;
      if ((p.x - mid) * s < g) p.x = mid + s * g;
    }
    /* まん中を越えた電荷を数える */
    for (const p of this.ions) {
      const s = Math.sign(p.x - mid) || p.side;
      if (s === p.side) continue;
      this.bias -= IONS[p.sp].q * s * dir;
      p.side = s;
    }
    this.balance();
  }
  /** 反応で増え減りしたイオンの数を、はじめの数に近づける。図の外の溶液と行き来するとみなす */
  private balance(): void {
    const { top, bottom } = this.box;
    for (const sp of new Set([...this.amount.keys(), ...this.ions.map((p) => p.sp)])) {
      const base = this.amount.get(sp) ?? 8;
      const free = this.ions.filter((p) => p.sp === sp && !p.leave);
      /* 電流を運ぶイオンの、まん中を通る前の側。ここが足りなくなると、電子が止まる */
      const { q, main } = IONS[sp];
      const from = main ? -Math.sign(q) * (this.charge ? -1 : 1) : 0;
      if (free.length < base * 0.75 && this.amount.has(sp) && !this.k.meet) {
        /* 差がたまっていれば通る前の側へ、運びすぎていれば通ったあとの側へ足す */
        const x = this.spot(sp);
        const flip = !this.k.two && (x - this.mid) * from * (this.bias > 0 ? 1 : -1) < 0;
        this.add(sp, flip ? 2 * this.mid - x : x, top + 20 + random() * (bottom - top - 40));
      }
      if (free.length <= base * 1.3 + 1) continue;
      /* 通る前の側には、はじめの数の 6 割を残す */
      const still = free.filter((p) => !p.go);
      const after = still.filter((p) => (p.x - this.mid) * from <= 0);
      const over = still.length - after.length > base * 0.6 ? still : after;
      if (over.length) over[Math.floor(random() * over.length)].leave = true;
    }
  }
  private wander(dt: number): void {
    for (const r of [...this.roams]) {
      r.u = Math.min(1, r.u + dt / ROAM_S);
      const e = r.u * r.u * (3 - 2 * r.u);
      r.x = r.from + (r.to - r.from) * e;
      if (r.u < 1) continue;
      this.roams.splice(this.roams.indexOf(r), 1);
      if (!r.site) continue;
      r.site.s = r.s;
      r.site.hold = false;
      r.site.t = this.t - 1;
    }
  }
  /** 重なりをほぐす */
  private spread(dt: number): void {
    const free = this.ions.filter((p) => !p.go);
    for (let i = 0; i < free.length; i++)
      for (let j = i + 1; j < free.length; j++) {
        const [a, b] = [free[i], free[j]];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const m = IONS[a.sp].r + IONS[b.sp].r + 1;
        const d = Math.hypot(dx, dy) || 1;
        if (d >= m) continue;
        const f = ((m - d) / d) * 13 * dt;
        a.x -= dx * f;
        a.y -= dy * f;
        b.x += dx * f;
        b.y += dy * f;
      }
  }
  /** 亜鉛イオンと水酸化物イオンが出会うと、溶けにくい粒になる */
  private join(): void {
    const z = this.ions.filter((p) => p.sp === 'Zn' && !p.go);
    if (z.length < 6) return;
    for (const p of z) {
      const c = this.ions
        .filter(
          (q) =>
            q.sp === 'OH' &&
            !q.go &&
            Math.hypot(q.x - p.x, q.y - p.y) < 46 &&
            Math.sign(q.x - this.mid) === Math.sign(p.x - this.mid),
        )
        .slice(0, 2);
      if (c.length < 2) continue;
      for (const q of [p, ...c]) this.ions.splice(this.ions.indexOf(q), 1);
      this.puffs.push({ x: p.x, y: p.y, t: this.t, k: 'grain' });
      return;
    }
  }
}
