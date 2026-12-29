/** 接合のまわりを拡大した図。電子と正孔の動き・動けないイオン・空乏層を 2D で描く */
import { random } from '@lib/num/rng';
import { depletion, type Kind } from './device';
import { electron, type G, hole, text } from './paint';

/** 1 つの粒。境目からの距離 u で持ち、空乏層が広がると一緒に下がる */
interface Dot {
  u: number;
  row: number;
  /** 熱でゆれる分 */
  dx: number;
  dy: number;
  vx: number;
  vy: number;
  /** 現れてからの時間（消える粒は負の数から 0 へ進む） */
  t: number;
}
/** 左から来て、x で吸収される光の粒 */
interface Ray {
  x: number;
  y: number;
  row: number;
  end: number;
}
/** 空乏層を渡っている粒 */
interface Trip {
  e: boolean;
  x: number;
  y: number;
  row: number;
  /** 着く位置と、そこで待つ相手 */
  goal: number;
  mate: Dot | null;
}
interface Look {
  /** 粒の半径 */
  r: number;
  /** 粒の間隔 */
  gap: number;
  /** 100 mA のときに粒が進む速さ [px/s] */
  speed: number;
  /** 字の大きさ */
  px: number;
}
type Side = 'p' | 'n' | 'm';
export class Micro {
  private side: Record<Side, Dot[]> = { p: [], n: [], m: [] };
  private trips: Trip[] = [];
  private gone: { e: boolean; x: number; y: number; t: number }[] = [];
  /** 当たっている光が作る電流 [A] */
  light = 0;
  private rays: Ray[] = [];
  private due = 0;
  private flash: { x: number; y: number; t: number; born: boolean }[] = [];
  /** 空乏層の幅。電圧に遅れて追いつく */
  private wd = 0;
  private readonly rows: number;
  /** v は作った時点の、ダイオードの電圧 [V] */
  constructor(
    public kind: Kind,
    public w: number,
    public h: number,
    public look: Look,
    v: number,
  ) {
    this.wd = depletion(kind, v) * w;
    this.rows = Math.max(2, Math.round(h / (look.gap * 0.94)));
    for (let row = 0; row < this.rows; row++) {
      const a = random();
      for (const k of this.metal ? (['n', 'm'] as const) : (['p', 'n'] as const)) {
        const g = this.space(k);
        for (let u = (k === 'p' ? a : (a + 0.5) % 1) * g; u < w; u += g) this.side[k].push(this.dot(u, row));
      }
    }
    for (let k = 0; k < 90; k++) this.shake(1 / 30);
  }
  get metal(): boolean {
    return this.kind.id === 'sb';
  }
  /** p 型と n 型（金属と n 型）の境目 */
  get j(): number {
    return this.w * 0.5;
  }
  get L(): number {
    return this.metal ? this.j : this.j - this.wd / 2;
  }
  get R(): number {
    return this.metal ? this.j + this.wd : this.j + this.wd / 2;
  }
  private space(k: Side): number {
    return this.look.gap * (k === 'm' ? 0.5 : 1);
  }
  private dot(u: number, row: number): Dot {
    return { u, row, dx: 0, dy: 0, vx: 0, vy: 0, t: 0 };
  }
  private x(k: Side, d: Dot): number {
    return (k === 'n' ? this.R + d.u : this.L - d.u) + d.dx + (k === 'n' ? 1 : -1) * this.look.r;
  }
  private y(d: Dot): number {
    const { r } = this.look;
    return Math.max(r + 1, Math.min(this.h - r - 1, ((d.row + 0.5) * this.h) / this.rows + d.dy));
  }
  /** 粒の、空乏層の端からの距離 [px] */
  at(k: Side): number[] {
    return this.side[k].map((d) => d.u);
  }
  private shake(dt: number): void {
    const kick = this.look.gap * 9 * Math.sqrt(dt),
      n = () => random() + random() - 1;
    for (const k of ['p', 'n', 'm'] as const)
      for (const d of this.side[k]) {
        d.vx += -d.dx * 16 * dt - d.vx * 2.2 * dt + n() * kick;
        d.vy += -d.dy * 16 * dt - d.vy * 2.2 * dt + n() * kick;
        d.dx += d.vx * dt;
        d.dy += d.vy * dt;
        d.t += dt;
      }
  }
  /** 電圧 v [V]・電流 i [A] の状態で dt 進める */
  step(dt: number, v: number, i: number): void {
    const { side, look } = this;
    this.wd += (depletion(this.kind, v) * this.w - this.wd) * Math.min(1, dt * 7);
    this.shake(dt);
    const a = Math.abs(i),
      { full } = this.kind,
      pace = (q: number): number => (q < full * 1e-4 ? 0 : look.speed * Math.min(1.5, (q / full) ** 0.42)),
      /* 漏れる電流では粒を動かさない。接合面から粒を補う降伏と光のほかで動かすと、空乏層より外へ離れ続ける */
      go = i > 0 ? pace(a) : this.kind.id === 'zd' || this.light ? -pace(a) : 0;
    for (const k of ['p', 'n', 'm'] as const) {
      const g = this.space(k),
        list = side[k];
      if (k === 'm') for (const d of list) d.u += go * 0.55 * dt;
      else for (const d of list) d.u -= go * dt;
      if (k === 'm' ? !this.metal : k === 'p' && this.metal) continue;
      /* 端の電極から入る粒と、出ていく粒 */
      const far = this.w * 0.62 + this.wd;
      for (let row = 0; row < this.rows; row++) {
        const mine = list.filter((d) => d.row === row),
          max = Math.max(-g, ...mine.map((d) => d.u)),
          min = Math.min(far, ...mine.map((d) => d.u));
        if (max < far) list.push(this.dot(max + g, row));
        if (k === 'm' && min > g) list.push(this.dot(min - g, row));
        if (go < 0 && min > g && this.kind.id === 'zd') {
          /* 降伏。p 型の結びつきから電子が抜けて渡り、あとに正孔が残る */
          if (k === 'p') {
            const d = this.dot(min - g, row);
            list.push(d);
            const [x, y] = [this.x('p', d), this.y(d)];
            this.trips.push({ e: true, x, y, row, goal: this.R + look.r, mate: null });
            this.flash.push({ x, y, t: 0, born: true });
          }
        }
      }
      side[k] = list.filter((d) => d.u < far + g * 2);
    }
    if (go > 0) this.cross();
    this.shine(dt, pace(this.light), go > 0);
    this.travel(dt);
    for (const f of this.flash) f.t += dt;
    for (const f of this.gone) f.t += dt;
    this.flash = this.flash.filter((f) => f.t < 0.5);
    this.gone = this.gone.filter((f) => f.t < 0.35);
  }
  /** 光の粒が吸収され、電子と正孔の組ができる。空乏層の電界が、電子を n 型へ、正孔を p 型へ運ぶ */
  private shine(dt: number, pace: number, lost: boolean): void {
    const { look, w, L, R, rays } = this,
      v = w * 0.9;
    this.due += (dt * pace * this.rows) / look.gap;
    while (this.due > 1) {
      this.due--;
      const row = Math.floor(random() * this.rows),
        y = ((row + 0.15 + random() * 0.7) * this.h) / this.rows,
        m = look.r * 1.4;
      rays.push({ x: -look.r * 4, y, row, end: L + m + random() * Math.max(1, R - L - m * 2) });
    }
    this.rays = rays.filter((q) => {
      q.x += v * dt;
      if (q.x < q.end) return true;
      this.flash.push({ x: q.end, y: q.y, t: 0, born: true });
      if (!lost)
        for (const e of [true, false])
          this.trips.push({ e, x: q.end, y: q.y, row: q.row, goal: e ? R + look.r : L - look.r, mate: null });
      return false;
    });
  }
  /** 順方向: 境目に着いた粒が空乏層を越え、反対側の相手へ向かう */
  private cross(): void {
    const { side, w } = this;
    for (const k of ['p', 'n'] as const) {
      const e = k === 'n';
      for (const d of side[k].filter((q) => q.u <= 0)) {
        side[k].splice(side[k].indexOf(d), 1);
        const t: Trip = { e, x: this.x(k, d), y: this.y(d), row: d.row, goal: 0, mate: null };
        if (this.metal) t.goal = this.j - this.look.r * 2.5;
        else {
          const want = w * (0.02 + random() * 0.15);
          let best = Number.POSITIVE_INFINITY;
          for (const q of side[e ? 'p' : 'n']) {
            if (this.trips.some((o) => o.mate === q)) continue;
            const l = Math.abs(q.u - want) + Math.abs(q.row - d.row) * this.look.gap * 0.8;
            if (q.u > 0 && l < best) [best, t.mate] = [l, q];
          }
        }
        this.trips.push(t);
      }
    }
  }
  private travel(dt: number): void {
    const { side, look, w } = this,
      v = Math.max(110, 0.27 * w);
    this.trips = this.trips.filter((t) => {
      const far = t.mate && side[t.e ? 'p' : 'n'].includes(t.mate) ? t.mate : null,
        k: Side = t.e ? 'p' : 'n',
        X = far ? this.x(k, far) : t.goal || (t.e ? this.L - w * 0.08 : this.R + w * 0.08),
        Y = far ? this.y(far) : t.y,
        dx = X - t.x,
        dy = Y - t.y,
        l = Math.hypot(dx, dy),
        s = v * dt;
      if (l > s + look.r * (far ? 1.1 : 0)) {
        t.x += (dx / l) * s;
        t.y += (dy / l) * s;
        return true;
      }
      if (far) {
        /* 電子が正孔に入り、どちらも消える */
        side[k].splice(side[k].indexOf(far), 1);
        this.gone.push({ e: true, x: X, y: Y, t: 0 }, { e: false, x: X, y: Y, t: 0 });
        this.flash.push({ x: X, y: Y, t: 0, born: false });
      } else if (t.goal > this.j) side.n.push(this.dot(0, t.row));
      else if (!t.e && this.kind.id === 'ph') side.p.push(this.dot(0, t.row));
      else this.gone.push({ e: t.e, x: t.x, y: t.y, t: 0 });
      return false;
    });
  }

  /** (x0, y0) を左上にして描く */
  draw(g: G, x0: number, y0: number): void {
    const { w, h, look, L, R, j } = this,
      r = look.r;
    g.save();
    g.beginPath();
    g.rect(x0, y0, w, h);
    g.clip();
    g.translate(x0, y0);
    const fade = (a: string, b: string): CanvasGradient => {
      const q = g.createLinearGradient(0, 0, 0, h);
      q.addColorStop(0, a);
      q.addColorStop(1, b);
      return q;
    };
    g.fillStyle = this.metal ? fade('#5a6268', '#434a50') : fade('#4a2c1c', '#372015');
    g.fillRect(0, 0, j, h);
    g.fillStyle = fade('#17415a', '#0f2e42');
    g.fillRect(j, 0, w - j, h);
    /* 空乏層は、動ける粒がいないので暗く沈める */
    g.fillStyle = '#05080acc';
    g.fillRect(L, 0, R - L, h);
    /* 動けないイオン。p 型は −、n 型は + */
    const gap = look.gap,
      s = r * 0.62;
    const ion = (x: number, y: number, plus: boolean): void => {
      const open = x > L && x < R;
      g.globalAlpha = open ? 1 : 0.3;
      g.fillStyle = open ? '#59646b' : '#8a949a';
      g.beginPath();
      g.roundRect(x - s, y - s, s * 2, s * 2, s * 0.4);
      g.fill();
      g.fillStyle = open ? '#fff' : '#0c1114';
      const k = s * 0.62,
        q = s * 0.17;
      g.fillRect(x - k, y - q, k * 2, q * 2);
      if (plus) g.fillRect(x - q, y - k, q * 2, k * 2);
      g.globalAlpha = 1;
    };
    const rows = Math.max(2, Math.floor(h / gap)),
      py = h / rows;
    for (let b = 0; b < rows; b++)
      for (let a = 0; ; a++) {
        const dx = (a + (b % 2 ? 0.75 : 0.25)) * gap;
        if (dx > w) break;
        if (!this.metal && j - dx > 0) ion(j - dx, (b + 0.5) * py, false);
        if (j + dx < w) ion(j + dx, (b + 0.5) * py, true);
      }
    g.strokeStyle = '#ffffff30';
    g.lineWidth = 1;
    g.setLineDash([5, 5]);
    g.beginPath();
    g.moveTo(j, 0);
    g.lineTo(j, h);
    g.stroke();
    g.setLineDash([]);
    for (const f of this.flash) {
      const u = f.t / 0.5;
      /* 生まれるときは橙の輪が広がり、消えるときは白い輪が縮む */
      g.strokeStyle = f.born ? `rgba(255,190,130,${1 - u})` : `rgba(255,255,255,${0.8 * (1 - u)})`;
      g.lineWidth = 2 * (1 - u) + 0.4;
      g.beginPath();
      g.arc(f.x, f.y, r * (f.born ? 1 + u * 1.7 : 2.2 - u * 1.4), 0, 7);
      g.stroke();
    }
    for (const k of ['m', 'p', 'n'] as const)
      for (const d of this.side[k]) {
        if (k === 'm' ? !this.metal : k === 'p' && this.metal) continue;
        const x = this.x(k, d);
        if (x < -r * 2 || x > w + r * 2) continue;
        g.globalAlpha = Math.min(1, d.t * 5) * (k === 'm' ? 0.75 : 1);
        if (k === 'p') hole(g, x, this.y(d), r);
        else electron(g, x, this.y(d), k === 'm' ? r * 0.8 : r);
      }
    g.globalAlpha = 1;
    /* 光の粒。波の形で描く */
    g.strokeStyle = '#ffe45c';
    g.lineWidth = Math.max(1.6, r * 0.26);
    for (const q of this.rays) {
      g.beginPath();
      for (let k = 0; k <= 16; k++) g.lineTo(q.x - (r * 4 * k) / 16, q.y + Math.sin(k * 1.18) * r * 0.5);
      g.stroke();
    }
    for (const t of this.trips) (t.e ? electron : hole)(g, t.x, t.y, r);
    for (const q of this.gone) {
      g.globalAlpha = 1 - q.t / 0.35;
      (q.e ? electron : hole)(g, q.x, q.y, r);
    }
    g.globalAlpha = 1;
    const bw = look.px * 3;
    const plate = (x: number, name: string, color: string): void => {
      g.fillStyle = '#0a0e11f5';
      g.beginPath();
      g.roundRect(x, 8, bw, look.px + 9, 5);
      g.fill();
      text(g, name, x + bw / 2, 8 + (look.px + 9) / 2 + 0.5, { px: look.px, weight: 700, color });
    };
    plate(8, this.metal ? '金属' : 'p 型', this.metal ? '#e6eaec' : '#ffc39a');
    plate(w - 8 - bw, 'n 型', '#a6e0f5');
    const c = (L + R) / 2,
      y = h - 15;
    if (R - L > 5) {
      g.fillStyle = '#0a0e11f0';
      g.beginPath();
      g.roundRect(c - look.px * 1.75, y - look.px * 0.75, look.px * 3.5, look.px * 1.5, 4);
      g.fill();
      text(g, '空乏層', c, y, { px: look.px, weight: 700, color: '#fff' });
      g.strokeStyle = '#ffffffb0';
      g.lineWidth = 1.6;
      g.beginPath();
      for (const x of [L, R]) {
        g.moveTo(x, h - 37);
        g.lineTo(x, h - 27);
      }
      g.moveTo(L, h - 32);
      g.lineTo(R, h - 32);
      g.stroke();
    }
    g.restore();
  }
}
