/**
 * 横型の MOSFET の断面。左からソース・ゲート・ドレイン。チャネルの粒の密度は、場所ごとの電圧から求めた量に比例させ、
 * どの断面でも同じ量が通るように速さを決める。飽和領域ではドレインの近くでチャネルが途切れる（ピンチオフ）
 */
import { type G, ion, text } from '@lib/circuit/carrier';
import { random } from '@lib/num/rng';
import { Gas, hash, pace, Stream } from './flowing';
import { KIND, type Mode, type Pol } from './mos';
import { carriers, charge, DARK, FILL, INK, lead, metal, OXIDE, plate, SPACE, shade } from './paint';

/** 今の状態。電圧は n チャネルの向きにそろえる。q はしきい値を超えた分 [V] */
export interface Now {
  ch: Pol;
  vgs: number;
  vds: number;
  q: number;
  id: number;
  mode: Mode;
}
export const REST: Now = { ch: 'n', vgs: 0, vds: 6, q: 0, id: 0, mode: 'off' };
interface Site {
  x: number;
  y: number;
  dx: number;
  dy: number;
  vx: number;
  vy: number;
}
export class MosSection {
  w = 0;
  h = 0;
  now: Now = REST;
  /** 上の電極の下端・半導体の表面・領域の下端 */
  private ym = 0;
  private ys = 0;
  private yw = 0;
  private r = 8;
  private gap = 30;
  private src = new Gas();
  private drn = new Gas();
  private sites: Site[] = [];
  private readonly ch = new Stream();
  /** なめらかに追う値 */
  private v = { vgs: 0, vds: 6, q: 0, f: 0 };
  /** well は、p 型の基板に作った n 型のウェルの中の p チャネル（CMOS の IC） */
  constructor(
    private readonly bare = false,
    private readonly well: boolean = false,
  ) {}

  get wide(): boolean {
    return this.w > 560;
  }
  private get tiny(): boolean {
    return this.w < 300;
  }
  get px(): number {
    return this.wide ? 14.5 : this.tiny ? 11 : 13;
  }
  /** ソースの右端・ドレインの左端 */
  private get xs(): number {
    return this.w * 0.3;
  }
  private get xd(): number {
    return this.w * 0.7;
  }
  /** ウェルの下端。ウェルがなければ図の外 */
  private get yn(): number {
    return this.well ? this.ys + (this.h - this.ys) * 0.74 : this.h + 99;
  }
  /** ウェルの中か。ウェルがなければ常に真 */
  private held(x: number, y: number, m = 0): boolean {
    return !this.well || (x > this.w * 0.02 + m && x < this.w * 0.98 - m && y < this.yn - m);
  }
  size(w: number, h: number): void {
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.r = this.wide ? 8.2 : this.tiny ? 5 : 6.2;
    this.gap = this.wide ? 33 : this.tiny ? 19 : 24;
    this.ym = this.wide ? 36 : 31;
    this.ys = this.ym + (this.wide ? 20 : this.tiny ? 9 : 16);
    this.yw = this.ys + (h - this.ys) * 0.44;
    const { r, ys, yw, gap, xs, xd } = this,
      m = r + 2,
      g = gap * 0.92;
    this.src = new Gas(w * 0.05 + m, ys + m, xs - m, yw - m - 2, g);
    this.drn = new Gas(xd + m, ys + m, w * 0.95 - m, yw - m - 2, g);
    this.sites = [];
    const p = gap * 1.28;
    for (let y = ys + p * 0.55, k = 0; y < h - r; y += p * 0.86, k++)
      for (let x = p * (k % 2 ? 0.95 : 0.45); x < w - 4; x += p) {
        const near = (a: number, b: number): boolean => x > a - r && x < b + r && y < yw + r;
        if (!near(w * 0.05, xs) && !near(xd, w * 0.95)) this.sites.push({ x, y, dx: 0, dy: 0, vx: 0, vy: 0 });
      }
    for (let k = 0; k < 60; k++) this.shake(1 / 30);
  }
  /** チャネルの左端からの割合 u での、ソースから見た電圧 [V] */
  private volt(u: number): number {
    const { q, vds } = this.v,
      d = Math.min(vds, q);
    return q - Math.sqrt(Math.max(0, q * q - u * (2 * q * d - d * d)));
  }
  private get unit(): number {
    return (this.h - this.ys) / 200;
  }
  /** ソース・ドレインのまわりと、表面から下の空乏層の厚さ */
  private get d1(): number {
    return 11 * this.unit;
  }
  private get d2(): number {
    return 13 * this.unit * Math.sqrt(0.75 + this.v.vds);
  }
  private deep(x: number): number {
    const { xs, xd, v, unit } = this,
      u = Math.max(0, Math.min(1, (x - xs) / (xd - xs))),
      on = Math.min(1, Math.max(0, v.vgs) / KIND[this.now.ch].vt);
    return 30 * unit * Math.sqrt(0.9 * on + (v.q > 0.02 ? this.volt(u) : 0)) * (on > 0.01 ? 1 : 0);
  }
  private shake(dt: number): void {
    const kick = this.gap * 7 * Math.sqrt(dt);
    for (const d of this.sites) {
      d.vx += (-d.dx * 18 - d.vx * 2.4) * dt + (random() - 0.5) * kick;
      d.vy += (-d.dy * 18 - d.vy * 2.4) * dt + (random() - 0.5) * kick;
      d.dx += d.vx * dt;
      d.dy += d.vy * dt;
    }
  }
  step(dt: number, now: Now): void {
    if (now.ch !== this.now.ch) this.v = { ...this.v, q: 0, vgs: 0 };
    this.now = now;
    const k = Math.min(1, dt * 9),
      { v, xs, xd, gap, ys, r } = this;
    v.vgs += (now.vgs - v.vgs) * k;
    v.vds += (now.vds - v.vds) * k;
    v.q += (now.q - v.q) * k;
    v.f += (pace(now.id) * 9 - v.f) * k;
    const on = Math.min(1, v.q / 0.06),
      len = xd - xs + 2 * r;
    /* 3 V で 3 列分の密度。ピンチオフした所にも、速く通り抜ける粒を少し残す */
    this.ch.shape(len, (s) => {
      const u = s / len,
        n = Math.max(0, v.q - this.volt(u));
      return (on * Math.max(0.32, Math.min(2.8, n * 1.05 + 0.12))) / gap;
    });
    this.src.drift = (v.f * gap * gap * 0.92) / (this.yw - ys - 2 * r);
    this.drn.drift = this.src.drift * 0.8;
    const n = this.ch.step(v.f * dt);
    for (let i = 0; i < n; i++) {
      this.src.take(xs, ys + r);
      this.src.add(this.w * (0.07 + 0.12 * random()), ys + r);
      this.drn.add(xd + r, ys + r, 1);
      this.drn.take(this.w * (0.8 + 0.1 * random()), ys);
    }
    this.src.step(dt);
    this.drn.step(dt);
    this.shake(dt);
  }
  draw(g: G, x: number, y: number): void {
    g.save();
    g.beginPath();
    g.rect(x, y, this.w, this.h);
    g.clip();
    g.translate(x, y);
    this.layers(g);
    this.ions(g);
    this.dots(g);
    this.top(g);
    this.names(g);
    g.restore();
  }
  private tub(g: G, a: number, b: number, d = 0): void {
    const { ys, yw } = this,
      R = (this.wide ? 20 : 12) + d,
      [l, q, z] = [a - d, b + d, yw + d];
    g.moveTo(l, ys);
    g.lineTo(l, z - R);
    g.arcTo(l, z, l + R, z, R);
    g.lineTo(q - R, z);
    g.arcTo(q, z, q, z - R, R);
    g.lineTo(q, ys);
    g.closePath();
  }
  private layers(g: G): void {
    const { w, h, ys, xs, xd, now } = this,
      b = now.ch === 'n' ? 'p' : 'n';
    g.fillStyle = shade(g, this.well ? 'p' : b, ys, h);
    g.fillRect(0, ys, w, h - ys);
    if (this.well)
      for (const [d, c] of [
        [5, DARK],
        [0, FILL.n[1]],
      ] as const) {
        g.fillStyle = c;
        g.beginPath();
        g.roundRect(w * 0.02 - d, ys - 20, w * 0.96 + 2 * d, this.yn - ys + 20 + d, 14);
        g.fill();
      }
    g.fillStyle = DARK;
    g.beginPath();
    this.tub(g, w * 0.05, xs, this.d1);
    g.fill();
    g.beginPath();
    this.tub(g, xd, w * 0.95, this.d2);
    g.fill();
    g.beginPath();
    g.moveTo(xs, ys);
    for (let k = 0; k <= 40; k++) {
      const x = xs + ((xd - xs) * k) / 40;
      g.lineTo(x, ys + this.deep(x));
    }
    g.lineTo(xd, ys);
    g.fill();
    for (const [a, z] of [
      [w * 0.05, xs],
      [xd, w * 0.95],
    ]) {
      g.fillStyle = shade(g, now.ch, ys, this.yw);
      g.beginPath();
      this.tub(g, a, z);
      g.fill();
      g.strokeStyle = '#ffffff55';
      g.lineWidth = 1.2;
      g.setLineDash([5, 5]);
      g.stroke();
      g.setLineDash([]);
    }
  }
  /** 点 (x, y) が空乏層の中か */
  private empty(x: number, y: number): boolean {
    const { w, ys, yw, xs, xd, d1, d2 } = this;
    return (
      (x > xs && x < xd && y < ys + this.deep(x)) ||
      (x > w * 0.05 - d1 && x < xs + d1 && y < yw + d1) ||
      (x > xd - d2 && x < w * 0.95 + d2 && y < yw + d2)
    );
  }
  private ions(g: G): void {
    const { w, h, r, gap, ys, yw, xs, xd, now } = this,
      p = gap * 1.12;
    for (let y = ys + p * 0.55, k = 0; y < h - 4; y += p * 0.82, k++)
      for (let x = p * (k % 2 ? 0.75 : 0.25); x < w; x += p) {
        const n = (y < yw && ((x > w * 0.05 && x < xs) || (x > xd && x < w * 0.95))) || !this.held(x, y);
        ion(g, x, y, r * 0.6, n === (now.ch === 'n'), !n && this.empty(x, y), { fill: '#69747b', dim: 0.24 });
      }
  }
  private dots(g: G): void {
    const { w, h, r, ys, yw, xs, xd, d1, d2, now } = this,
      [main, minor] = carriers(now.ch);
    /* 空乏層から押し出された粒は、境目の外側に残る */
    for (const s of this.sites) {
      let [x, y] = [s.x + s.dx, s.y + s.dy];
      if (!this.held(s.x, s.y, r)) {
        if (!this.held(s.x, s.y, -r)) main(g, x, y, r);
        continue;
      }
      if (y < yw + d2 + r && x > xd - d2 - r && x < w * 0.95 + d2 + r) {
        if (s.x > xd - r && s.x < w * 0.95 + r) y = Math.max(y, yw + d2 + r);
        else x = s.x < xd ? Math.min(x, xd - d2 - r) : Math.max(x, w * 0.95 + d2 + r);
      } else if (y < yw + d1 + r && x > w * 0.05 - d1 - r && x < xs + d1 + r) {
        if (s.x > w * 0.05 - r && s.x < xs + r) y = Math.max(y, yw + d1 + r);
        else x = s.x < xs ? Math.min(x, w * 0.05 - d1 - r) : Math.max(x, xs + d1 + r);
      }
      if (x > xs && x < xd) y = Math.max(y, ys + this.deep(x) + r);
      if (y < h + r && x > -r && x < w + r) minor(g, x, y, r);
    }
    for (const gas of [this.src, this.drn])
      for (const d of gas.list) {
        g.globalAlpha = Math.min(1, d.t * 5);
        main(g, d.x, d.y, r);
      }
    g.globalAlpha = 1;
    this.ch.each((s, id) => {
      const u = s / this.ch.len,
        n = Math.max(0, this.v.q - this.volt(u)),
        t = Math.min(this.wide ? 17 : this.tiny ? 6 : 11, n * (this.wide ? 14 : 9));
      main(
        g,
        xs - r + s,
        ys +
          r * 0.95 +
          (id % 2 ? 0.75 + 0.25 * hash(id) : 0.2 * hash(id)) * t +
          Math.sin(this.ch.phase * 2 + id * 5) * 1.2,
        r,
      );
    });
  }
  /** 酸化膜・電極・ゲートの電荷 */
  private top(g: G): void {
    const { w, h, ym, ys, xs, xd, r, px, now } = this,
      e = this.wide ? 12 : this.tiny ? 0 : 5,
      [g0, g1] = [xs - e, xd + e];
    g.fillStyle = SPACE;
    g.fillRect(0, 0, w, ys);
    g.fillStyle = OXIDE;
    g.fillRect(0, ys - 6, w * 0.1, 6);
    g.fillRect(w * 0.9, ys - 6, w * 0.1, 6);
    g.fillRect(this.tiny ? xs - 2 : w * 0.235, ym, this.tiny ? xd - xs + 4 : w * 0.53, ys - ym);
    if (!this.tiny)
      text(g, '酸化膜（絶縁体）', w / 2, (ym + ys) / 2 + 0.5, {
        px: this.wide ? 13 : 11,
        weight: 700,
        color: '#3a3522',
      });
    metal(g, 'ゲート', g0, 4, g1 - g0, ym - 4, px, this.wide ? 13 : 12);
    const [a, b] = this.tiny ? [2, w * 0.245] : [w * 0.08, w * 0.145];
    metal(g, 'ソース', a, 4, b, ys - 3, px);
    metal(g, 'ドレイン', w - a - b, 4, b, ys - 3, px);
    const c = r * (this.tiny ? 0.66 : 0.62),
      slots = Math.floor((xd - xs) / (c * 2.25)),
      n = Math.min(slots, (Math.max(0, this.v.vgs) / 6) * slots);
    for (let k = 0; k < Math.floor(n); k++)
      charge(g, xs + ((k + 0.5) * (xd - xs)) / Math.floor(n), ym - c - 1.5, c, now.ch === 'n');
    if (h < 1) return;
  }
  private names(g: G): void {
    const { w, h, px, ys, yw, xs, xd, now, v } = this,
      [a, b] = now.ch === 'n' ? (['n', 'p'] as const) : (['p', 'n'] as const),
      m = this.wide ? 12 : 5;
    if (!this.tiny) {
      plate(g, `${a} 型`, w * 0.05 + m, yw - px - 12, px, INK[a]);
      plate(g, `${a} 型`, w * 0.95 - m, yw - px - 12, px, INK[a], 'r');
    }
    plate(g, `${b} 型`, this.tiny ? 8 : 10, (this.well ? this.yn - 2 : h) - px - 13, px, INK[b]);
    if (this.well) plate(g, 'p 型', 8, h - px - 11, px, INK.p);
    if (this.bare) return;
    const on = v.q > 0.08,
      L = xd - xs,
      dy = ys + Math.max(this.deep(xd), this.wide ? 44 : 30) + (this.wide ? 14 : 8),
      at = (u: number): number => xs + L * u;
    if (on) {
      const sat = now.mode === 'sat',
        u = sat ? 0.28 : 0.5;
      lead(g, at(u), dy, at(u), ys + this.r * 1.6);
      plate(g, 'チャネル', at(u), dy, px, '#fff', 'c');
      if (sat) {
        lead(g, at(0.84), dy, at(0.95), ys + this.r);
        plate(g, 'ピンチオフ', at(0.76), dy, px, '#fff', 'c');
      }
    }
    if (!this.tiny && this.d2 > px + 4)
      plate(g, '空乏層', w * 0.84, yw + this.d2 / 2 - (px + 9) / 2, px, '#cfd6db', 'c');
  }
}
