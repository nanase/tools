/** 種類ごとの断面: プレーナ型（縦型）と接合型。トレンチ型は trench.ts、CMOS は section.ts を 2 つ並べる */
import { type G, ion, text } from '@lib/circuit/carrier';
import { hash, pace, Stream } from './flowing';
import { carriers, charge, DARK, FILL, INK, lead, metal, OXIDE, plate, SPACE, shade } from './paint';
import { type Now, REST } from './section';

abstract class Base {
  w = 0;
  h = 0;
  now: Now = REST;
  /** 進めた時間 [s] */
  private t = 0;
  /** なめらかに追う値 */
  protected v = { q: 0, vgs: 0, f: 0 };
  /** i 番目の粒の揺れ [px] */
  protected readonly wob = (i: number): number => Math.sin(this.t / 0.26 + i * 2.1) * 1.6;
  size(w: number, h: number): void {
    this.w = w;
    this.h = h;
  }
  get wide(): boolean {
    return this.w > 560;
  }
  get px(): number {
    return this.wide ? 14.5 : 13;
  }
  get r(): number {
    return this.wide ? 7.6 : 5.8;
  }
  get gap(): number {
    return this.wide ? 32 : 23;
  }
  step(dt: number, now: Now): void {
    this.now = now;
    this.t += dt;
    const k = Math.min(1, dt * 7);
    this.v.q += (now.q - this.v.q) * k;
    this.v.vgs += (now.vgs - this.v.vgs) * k;
    this.v.f += (pace(now.id) - this.v.f) * k;
    this.flow(dt);
  }
  protected abstract flow(dt: number): void;
  protected abstract paint(g: G): void;
  draw(g: G, x: number, y: number): void {
    g.save();
    g.beginPath();
    g.rect(x, y, this.w, this.h);
    g.clip();
    g.translate(x, y);
    g.fillStyle = SPACE;
    g.fillRect(0, 0, this.w, this.h);
    this.paint(g);
    g.restore();
  }
}
/** 縦型のプレーナ。電子は表面のソースから横へ進み、ゲートの下で向きを変えて裏のドレインへ抜ける */
export class Planar extends Base {
  private readonly lanes = [new Stream(), new Stream(), new Stream(), new Stream()];
  private get ys(): number {
    return this.wide ? 58 : 50;
  }
  private get yc(): number {
    return this.h - (this.wide ? 30 : 27);
  }
  /** ゲートの幅の半分・ソースの内側の端（中央から）・p 型の内側の端 */
  private get geo() {
    const { w } = this;
    return { gate: w * 0.2, src: w * 0.185, body: w * 0.085 };
  }
  private point(s: number, lane: number): [number, number] {
    const { src, body } = this.geo,
      y = this.ys + this.r + 1,
      a = this.w * 0.11,
      c = src - body,
      turn = body * (0.15 + 0.7 * hash(lane + 3));
    if (s < a) return [src + a - s, y + (1 - s / a) * 6 + hash(lane) * 12 * (1 - s / a)];
    if (s < a + c) return [src - (s - a), y + hash(lane) * 5];
    const u = s - a - c,
      R = body - turn;
    if (u < R) return [body - u, y + (u / Math.max(1, R)) ** 2 * 16];
    return [turn + (u - R) * 0.12 * (hash(lane + 7) + 0.3), y + 16 + (u - R)];
  }
  protected flow(dt: number): void {
    const { src, body } = this.geo,
      a = this.w * 0.11,
      c = src - body,
      on = Math.min(1, this.v.q / 0.06);
    this.lanes.forEach((l) => {
      l.shape(a + c + body + this.h, (s) => ((s > a && s < a + c ? 1.3 : 0.55) * on) / this.gap);
      l.step(this.v.f * 2.6 * dt);
    });
  }
  protected paint(g: G): void {
    const { w, h, r, gap, px, ys, yc, now, v, wob } = this,
      { gate, src, body } = this.geo,
      [main, minor] = carriers('n'),
      cx = w / 2,
      deep = (yc - ys) * 0.46,
      on = Math.min(1, v.q / 0.1);
    g.fillStyle = shade(g, 'n', ys, yc);
    g.fillRect(0, ys, w, yc - ys);
    const well = (sd: number, d: number, z: number, R: number): void => {
      const x = cx + sd * (body - d),
        e = sd > 0 ? w + 9 : -9;
      g.beginPath();
      g.moveTo(x, ys);
      g.lineTo(x, ys + z + d - R);
      g.quadraticCurveTo(x, ys + z + d, x + sd * R, ys + z + d);
      g.lineTo(e, ys + z + d);
      g.lineTo(e, ys);
      g.fill();
    };
    for (const sd of [-1, 1]) {
      g.fillStyle = DARK;
      well(sd, (this.wide ? 24 : 15) * (1.25 - 0.75 * on), deep, 24);
      g.fillStyle = shade(g, 'p', ys, ys + deep);
      well(sd, 0, deep, 20);
      g.fillStyle = FILL.n[0];
      const a = cx + sd * src,
        b = cx + sd * (src + w * 0.17);
      g.beginPath();
      g.roundRect(Math.min(a, b), ys, Math.abs(b - a), deep * 0.42, [0, 0, 9, 9]);
      g.fill();
      for (let y = ys + deep * 0.56, i = 0; y < ys + deep - r; y += gap * 0.95, i++)
        for (let x = body + gap * 0.8 + (i % 2) * gap * 0.5; x < w / 2; x += gap * 1.2)
          minor(g, cx + sd * x, y + wob(x * sd), r);
      for (let x = src + w * 0.18 + gap; x < w / 2; x += gap * 1.2) minor(g, cx + sd * x, ys + deep * 0.28 + wob(x), r);
      for (let k = 0; k < 5; k++)
        main(
          g,
          cx + sd * (src + r + 4 + ((k + 0.5) / 5) * (w * 0.17 - r * 2 - 8)) + wob(k),
          ys + deep * (k % 2 ? 0.26 : 0.16) + wob(k * sd),
          r,
        );
    }
    for (let y = ys + deep + (this.wide ? 40 : 26), i = 0; y < yc + r; y += gap * 0.95, i++)
      for (let x = ((i % 2) * 0.5 + 0.3) * gap * 1.25; x < w; x += gap * 1.25) main(g, x + wob(x), y + wob(x + y), r);
    /* ゲートの真下の n 型の電子 */
    for (let y = ys + r + 5, i = 0; y < ys + deep + gap * 0.6; y += gap * 0.9, i++)
      main(g, cx + (i % 2 ? 1 : -1) * body * 0.22 + wob(i), y + wob(i + 3), r);
    for (const [n, l] of this.lanes.entries())
      l.each((s, id) => {
        const [x, y] = this.point(s, id * 4 + n);
        if (y < yc) main(g, cx + (n % 2 ? 1 : -1) * x, y, r);
      });
    g.fillStyle = OXIDE;
    g.fillRect(cx - gate - 9, 27, gate * 2 + 18, ys - 27);
    metal(g, '', 0, 2, cx - gate - 12, ys - 3, px);
    metal(g, '', cx + gate + 12, 2, cx - gate - 12, ys - 3, px);
    /* 左右の電極は、ゲートの上でつながる */
    g.fillStyle = '#cdb97f';
    g.fillRect(0, 2, w, 20);
    text(g, 'ソース', w * 0.14, ys / 2 + 1, { px, weight: 700, color: '#221b08' });
    text(g, 'ソース', w * 0.86, ys / 2, { px, weight: 700, color: '#221b08' });
    metal(g, 'ゲート', cx - gate, 30, gate * 2, ys - 36, px - 1);
    const n = Math.round((Math.max(0, v.vgs) / 6) * (this.wide ? 12 : 8));
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) / n;
      if (Math.abs(u - 0.5) > (this.wide ? 0.08 : 0.17))
        charge(g, cx - gate + u * gate * 2, ys - 6 - r * 0.62, r * 0.6, true);
    }
    metal(g, 'ドレイン', -4, yc, w + 8, h - yc + 4, px);
    plate(g, 'n 型', cx + src + w * 0.085, ys + deep * 0.42 - px - 8, px - 1.5, INK.n, 'c');
    plate(g, 'p 型', w - 8, ys + deep - px - 12, px, INK.p, 'r');
    plate(g, 'n 型', w - 8, yc - px - 13, px, INK.n, 'r');
    const xc = (src + body) / 2,
      yl = ys + r * 2 + 14,
      thick = (this.wide ? 24 : 15) * (1.25 - 0.75 * on),
      ye = ys + deep + thick + (this.wide ? 12 : 8);
    if (now.id > 0) {
      lead(g, cx - xc, yl, cx - xc, ys + r + 2);
      plate(g, 'チャネル', cx - xc, yl, px - 1, '#fff', 'c');
    }
    lead(g, cx + xc, yl, cx + xc, ys - 3);
    plate(g, '酸化膜', cx + xc, yl, px - 1, '#efe8cd', 'c');
    lead(g, cx - w * 0.3, ye, cx - w * 0.3, ys + deep + thick / 2);
    plate(g, '空乏層', cx - w * 0.3, ye, px - 1, '#cfd6db', 'c');
  }
}
/** 接合型。n 型の通り道を、上下の p 型のゲートから広がる空乏層が狭める */
export class Junction extends Base {
  private readonly lanes = Array.from({ length: 5 }, () => new Stream());
  private get box() {
    const { w, h } = this;
    const e = this.wide ? 0.11 : 0.125;
    return { l: w * e, r: w * (1 - e), t: h * 0.24, b: h * 0.76 };
  }
  /** 空乏層の厚さ。−3 V で上下がつながる */
  private deep(u: number): number {
    const { t, b } = this.box,
      half = (b - t) / 2,
      z = Math.sqrt((0.7 + Math.max(0, -this.v.vgs)) / 3.7);
    return half * Math.min(1, z * (1 + 0.18 * u) + 0.01);
  }
  protected flow(dt: number): void {
    const { l, r } = this.box,
      on = Math.max(0, 1 - this.deep(0.5) / ((this.box.b - this.box.t) / 2));
    for (const q of this.lanes) {
      q.shape(r - l, () => Math.min(1, on * 3) * (0.8 / this.gap));
      q.step(this.v.f * 2.4 * dt);
    }
  }
  protected paint(g: G): void {
    const { w, h, r, gap, px, wob } = this,
      { l, r: R, t, b } = this.box,
      [g0, g1] = [w * 0.28, w * 0.72],
      mid = (t + b) / 2,
      half = (b - t) / 2,
      /* ゲートの外側では、厚さの半分の幅で斜めに薄くなる */
      D = (x: number): number => {
        const u = Math.max(0, Math.min(1, (x - g0) / (g1 - g0))),
          d = this.deep(u),
          out = Math.max(g0 - x, x - g1, 0);
        return Math.max(0, d - out * 2);
      };
    g.fillStyle = shade(g, 'n', t, b);
    g.fillRect(l, t, R - l, b - t);
    g.fillStyle = DARK;
    for (const sd of [-1, 1]) {
      const e = mid + sd * half;
      g.beginPath();
      g.moveTo(g0 - this.deep(0) * 0.5, e);
      for (let k = 0; k <= 30; k++) {
        const u = k / 30;
        g.lineTo(g0 + (g1 - g0) * u, e - sd * this.deep(u));
      }
      g.lineTo(g1 + this.deep(1) * 0.5, e);
      g.fill();
      g.fillStyle = shade(g, 'p', sd < 0 ? h * 0.1 : b, sd < 0 ? t : h * 0.9);
      g.fillRect(g0, sd < 0 ? t - h * 0.1 : b, g1 - g0, h * 0.1);
      g.fillStyle = DARK;
    }
    for (let y = t + gap * 0.5, i = 0; y < b; y += gap * 0.85, i++)
      for (let x = l + gap * (i % 2 ? 0.8 : 0.35); x < R - 4; x += gap * 1.15) {
        const open = Math.abs(y - mid) > half - D(x);
        ion(g, x, y, r * 0.6, true, open && D(x) > 0, { fill: '#69747b', dim: 0.24 });
      }
    for (const sd of [-1, 1])
      for (let x = g0 + gap * 0.5; x < g1; x += gap)
        carriers('n')[1](g, x + wob(x), mid + sd * (half + h * 0.05) + wob(x * sd) * 0.6, r);
    const [main] = carriers('n'),
      closed = Math.max(...[0, 0.5, 1].map((u) => this.deep(u))) > half - r * 0.6;
    /* ゲートの外側に残る電子 */
    for (const [a, z] of [
      [l, g0],
      [g1, R],
    ])
      for (let y = t + r + 3, i = 0; y < b - r; y += gap * 0.9, i++)
        for (let x = a + r + 3 + (i % 2) * gap * 0.5; x < z - r; x += gap * 1.05)
          if ((closed || i % 2) && Math.abs(y - mid) + r + 2 < half - Math.max(D(x - r - 2), D(x + r + 2)))
            main(g, x + wob(x + y), y + wob(y), r);
    if (!closed)
      for (const [n, q] of this.lanes.entries())
        q.each((s) => {
          const x = l + s,
            lane = ((n + 0.5) / this.lanes.length) * 2 - 1,
            room = half - D(x) - r,
            edge = x < g0 ? (g0 - x) / (g0 - l) : x > g1 ? (x - g1) / (R - g1) : 0,
            a = half - this.deep(0) - r,
            z = half - this.deep(1) - r,
            give = x < g0 ? a + (half - r - a) * edge : x > g1 ? z + (half - r - z) * edge : room;
          main(g, x, mid + lane * give + wob(s * 0.02 + n), r);
        });
    metal(g, 'ソース', 6, t, l - 6, b - t, this.wide ? px : 11.5);
    metal(g, this.wide ? 'ドレイン' : '', R, t, w - R - 6, b - t, px);
    if (!this.wide) {
      g.save();
      g.translate(R + (w - R - 6) / 2, mid);
      text(g, 'ドレ', 0, -8, { px: 12, weight: 700, color: '#221b08' });
      text(g, 'イン', 0, 8, { px: 12, weight: 700, color: '#221b08' });
      g.restore();
    }
    metal(g, 'ゲート', g0 + (g1 - g0) * 0.2, 4, (g1 - g0) * 0.6, t - h * 0.1 - 4, px);
    metal(g, 'ゲート', g0 + (g1 - g0) * 0.2, b + h * 0.1, (g1 - g0) * 0.6, h * 0.14 - 4, px);
    plate(g, 'n 型', l + 8, b - px - 13, px, INK.n);
    plate(g, 'p 型', g1 - 6, b + (h * 0.1 - px - 9) / 2, px - 1, INK.p, 'r');
    plate(g, '空乏層', (g0 + g1) / 2, closed ? mid - px / 2 - 5 : t + 5, px, '#cfd6db', 'c');
  }
}
