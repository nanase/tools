/**
 * 皮膜の中の拡大図。電子は熱運動で飛び回り、電界で少しずつ右から左へ寄せられ、原子に当たるたびに向きが変わる。
 * 当たるまでに電界から受け取ったエネルギーを原子へ渡す。数・大きさ・速さは見やすさで決めた値
 */
import { electron, type G, text } from '@lib/circuit/carrier';
import { parkMiller } from '@lib/num/rng';
import { TA, TMAX } from './model';

interface Atom {
  x: number;
  y: number;
  /** 揺れの位相と、ぶつかって増えた揺れ（1 で最大） */
  a: number;
  b: number;
  hit: number;
}
interface Dot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 最後に当たった原子 */
  from: Atom | null;
}
/** 熱運動の速さ [px/s] */
const V0 = 150;
/** 軌跡を残す長さ [s] */
const TRAIL = 5;

export class Micro {
  private readonly atoms: Atom[] = [];
  private readonly dots: Dot[] = [];
  private trail: [number, number, number][] = [];
  private readonly rnd = parkMiller(11);
  private t = 0;
  private readonly R: number;
  private readonly r: number;
  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    const wide = w > 700,
      gap = wide ? 64 : 50;
    this.R = wide ? 15 : 12;
    this.r = wide ? 8 : 6.6;
    const ny = Math.round(h / (gap * 0.87)),
      dy = h / ny,
      nx = Math.round(w / gap),
      dx = w / nx;
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++)
        this.atoms.push({
          x: (i + (j % 2 ? 0.75 : 0.25)) * dx,
          y: (j + 0.5) * dy,
          a: this.rnd() * 7,
          b: this.rnd() * 7,
          hit: 0,
        });
    const n = wide ? 34 : 18;
    for (let i = 0; i < n; i++) {
      const at = this.atoms[Math.floor(((i + 0.5) / n) * this.atoms.length)],
        q: Dot = { x: at.x + dx / 2, y: at.y, vx: 0, vy: 0, from: null };
      this.turn(q);
      this.dots.push(q);
    }
    /* 1 個だけ、真ん中から追う */
    Object.assign(this.dots[0], { x: w * 0.62, y: h / 2 + dy / 2 });
  }
  private turn(q: Dot, a = this.rnd() * 2 * Math.PI): void {
    q.vx = V0 * Math.cos(a);
    q.vy = V0 * Math.sin(a);
  }
  /** drive は電界の強さ（最大で 1）。電流は左から右へ流れるので、電子は左へ加速する */
  step(dt: number, drive: number): void {
    const { w, h } = this,
      acc = -330 * drive,
      reach = this.R + this.r * 0.55,
      n = Math.ceil(dt / 0.01);
    this.t += dt;
    for (const a of this.atoms) a.hit *= Math.exp(-dt * 2.2);
    for (let s = 0; s < n; s++) {
      const d = dt / n;
      for (const q of this.dots) {
        q.vx += acc * d;
        q.x += q.vx * d;
        q.y += q.vy * d;
        if (q.x < -20) q.x += w + 40;
        else if (q.x > w + 20) q.x -= w + 40;
        if ((q.y < this.r && q.vy < 0) || (q.y > h - this.r && q.vy > 0)) q.vy *= -1;
        for (const a of this.atoms) {
          const [x, y] = [q.x - a.x, q.y - a.y];
          if (Math.abs(x) > reach || Math.abs(y) > reach || x * x + y * y > reach * reach) continue;
          if (x * q.vx + y * q.vy > 0) continue;
          /* 受け取った分のエネルギーを渡し、熱運動の速さに戻って、当たった面から離れる向きへ出る */
          const gain = (q.vx * q.vx + q.vy * q.vy) / (V0 * V0) - 1;
          if (gain > 0) a.hit = Math.min(1, a.hit + gain * 0.9);
          this.turn(q, Math.atan2(y, x) + (this.rnd() - 0.5) * 2.4);
          q.from = a;
          break;
        }
      }
      this.trail.push([this.dots[0].x, this.dots[0].y, this.t + d * s]);
    }
    while (this.trail.length && this.trail[0][2] < this.t - TRAIL) this.trail.shift();
  }
  /** 電子の速度の、横の向きの平均 [px/s]。左が負 */
  get drift(): number {
    return this.dots.reduce((s, q) => s + q.vx, 0) / this.dots.length;
  }
  draw(g: G, top: number, T: number): void {
    const { w, h, R, r, t } = this,
      u = Math.max(0, Math.min(1, (T - TA) / (TMAX - TA)));
    g.save();
    g.beginPath();
    g.rect(0, top, w, h);
    g.clip();
    g.translate(0, top);
    const bg = g.createLinearGradient(0, 0, 0, h),
      warm = (a: number, b: number): number => Math.round(a + (b - a) * u);
    bg.addColorStop(0, `rgb(${warm(22, 66)} ${warm(30, 30)} ${warm(40, 26)})`);
    bg.addColorStop(1, `rgb(${warm(16, 48)} ${warm(22, 22)} ${warm(30, 20)})`);
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    for (const a of this.atoms) {
      const amp = 0.8 + 5.2 * u + 3.5 * a.hit,
        x = a.x + amp * Math.sin(t * 23 + a.a),
        y = a.y + amp * Math.sin(t * 26.3 + a.b),
        q = g.createRadialGradient(x - R * 0.35, y - R * 0.4, R * 0.1, x, y, R);
      if (a.hit > 0.03) {
        const k = R * 2.1,
          o = g.createRadialGradient(x, y, R * 0.8, x, y, k);
        o.addColorStop(0, `rgb(255 150 70 / ${(a.hit * 0.75).toFixed(3)})`);
        o.addColorStop(1, 'rgb(255 150 70 / 0)');
        g.fillStyle = o;
        g.fillRect(x - k, y - k, k * 2, k * 2);
      }
      const v = Math.min(1, u * 0.8 + a.hit * 0.6),
        c = (p: number, s: number): number => Math.round(p + (s - p) * v);
      q.addColorStop(0, `rgb(${c(206, 255)} ${c(214, 214)} ${c(222, 170)})`);
      q.addColorStop(1, `rgb(${c(92, 208)} ${c(104, 92)} ${c(116, 42)})`);
      g.fillStyle = q;
      g.beginPath();
      g.arc(x, y, R, 0, 7);
      g.fill();
    }
    /* 1 個の電子が通った跡 */
    g.lineWidth = 2;
    g.lineJoin = 'round';
    for (let i = 1; i < this.trail.length; i++) {
      const [p, q] = [this.trail[i - 1], this.trail[i]];
      if (Math.abs(p[0] - q[0]) > 60) continue;
      g.strokeStyle = `rgb(160 228 250 / ${(0.85 * (1 - (t - q[2]) / TRAIL)).toFixed(3)})`;
      g.beginPath();
      g.moveTo(p[0], p[1]);
      g.lineTo(q[0], q[1]);
      g.stroke();
    }
    for (const q of this.dots) electron(g, q.x, q.y, r);
    const px = w > 700 ? 14 : 12.5;
    text(g, '皮膜の中（拡大）', 12, h - px, { px, align: 'left', color: '#f3f6f8', halo: '#0b1016' });
    text(g, '← 電子が移動する向き', w - 12, h - px, { px, align: 'right', color: '#a9e4f8', halo: '#0b1016' });
    g.restore();
  }
}
