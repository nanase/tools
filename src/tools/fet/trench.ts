/**
 * 電力用の FET のチップの切り口。溝にゲートを埋め込んだセルが並ぶ。長さはすべて µm で、n チャネルだけを描く。
 * セルの間隔は、Vishay AN605 の 1 平方インチに 1 億 7800 万個から求めた。層の厚さと溝の寸法は代表的な値
 */
import { type G, text } from '@lib/circuit/carrier';
import { hash, pace, Stream } from './flowing';
import { KIND } from './mos';
import { carriers, charge, DARK, FILL, INK, lead, metal, OXIDE, plate, SPACE } from './paint';
import { type Now, REST } from './section';

const PITCH = 1.9,
  /** ゲートの溝の幅の半分・深さ、酸化膜の厚さ、ソースと p 型の深さ、表の電極の厚さ */
  HALF = 0.24,
  DEEP = 1.12,
  OX = 0.09,
  SRC = 0.3,
  BODY = 0.84,
  METAL = 4,
  /** 図の高さに入れる長さ */
  VIEW = 1.95;
/** 溝の中心から、酸化膜の外側まで */
const SIDE = HALF + OX;
export class Trench {
  private w = 0;
  private h = 0;
  private now: Now = REST;
  /** なめらかに追う値 */
  private v = { q: 0, vgs: 0, f: 0 };
  /** 進めた時間 [s] */
  private t = 0;
  private readonly lanes = Array.from({ length: 4 }, () => new Stream());
  /** i 番目の粒の揺れ [px] */
  private readonly wob = (i: number): number => Math.sin(this.t / 0.26 + i * 2.1) * 1.6;
  size(w: number, h: number): void {
    this.w = w;
    this.h = h;
  }
  private get wide(): boolean {
    return this.w > 560;
  }
  /** 1 µm の長さ [px] */
  private get s(): number {
    return this.h / VIEW;
  }
  /** チップの表面の y */
  private get y0(): number {
    return this.wide ? 44 : 38;
  }
  private get gap(): number {
    return this.wide ? 30 : 22;
  }
  private get r(): number {
    return this.wide ? 7 : 5.6;
  }
  /** 空乏層の厚さ [µm] */
  private get thin(): number {
    return 0.08 + 0.3 * Math.sqrt(this.now.vds / 6);
  }
  step(dt: number, now: Now): void {
    this.now = now;
    this.t += dt;
    const k = Math.min(1, dt * 9),
      { v, s, gap } = this;
    v.q += (now.q - v.q) * k;
    v.vgs += (now.vgs - v.vgs) * k;
    v.f += (pace(now.id) - v.f) * k;
    const on = Math.min(1, v.q / 0.06);
    for (const l of this.lanes) {
      l.shape((DEEP + 0.9) * s, (y) => {
        const d = y / s,
          ch = d > SRC && d < BODY;
        return ((ch ? Math.max(0.35, Math.min(2.6, v.q * 1.6 + 0.2)) : 0.8) * on) / gap;
      });
      l.step(v.f * 3.4 * dt);
    }
  }
  draw(g: G, x: number, y: number): void {
    const { w, h, s, y0 } = this;
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.translate(x, y);
    g.fillStyle = SPACE;
    g.fillRect(0, 0, w, h);
    metal(g, '', -24, y0 - METAL * s, w + 48, METAL * s, 0);
    g.fillStyle = FILL.n[0];
    g.fillRect(0, y0, w, h);
    const X = (u: number): number => w / 2 + u * s,
      Y = (d: number): number => y0 + d * s;
    this.cells(g, X, Y);
    this.names(g, X, Y);
    g.restore();
  }
  private names(g: G, X: (u: number) => number, Y: (d: number) => number): void {
    const { w, h, s, wide } = this,
      px = wide ? 14.5 : 13,
      half = (px + 9) / 2,
      mid = PITCH / 2,
      ink = { px, weight: 700, color: '#221b08' } as const;
    text(g, 'ソース', X(-mid), Y(0) / 2, ink);
    text(g, 'ゲート', X(0), Y(DEEP * 0.5), { ...ink, px: px - 1 });
    plate(g, 'n 型', X(-(SIDE + 0.17)), Y(SRC * 0.5) - half, px, INK.n, 'c');
    if (wide) {
      plate(g, 'p 型', X(-mid), Y((SRC + BODY) / 2) - half, px, INK.p, 'c');
      plate(g, 'n 型', X(-mid), Y(BODY + 0.36), px, INK.n, 'c');
    } else plate(g, 'p 型', 6, Y((SRC + BODY) / 2) - half, px, INK.p);
    if (this.v.q > 0.08) plate(g, 'チャネル', X(SIDE) + (wide ? 34 : 24), Y((SRC + BODY) / 2) - half, px, '#fff');
    const ox = Y(DEEP + 0.24),
      sd = wide ? -1 : 1;
    lead(g, X(sd * 0.5) - sd * 20, ox, X(sd * HALF * 0.72), Y(DEEP + OX * 0.35));
    plate(g, '酸化膜', X(sd * 0.5), ox, px, '#efe8cd', 'c');
    plate(g, '空乏層', X(mid), Y(BODY) + (this.thin * s) / 2 - half, px, '#cfd6db', 'c');
    plate(g, 'ドレインへ ↓', w - 10, h - px - 14, px, '#fff', 'r');
  }
  private cells(g: G, X: (u: number) => number, Y: (d: number) => number): void {
    const { w, h, s, v, r, wob } = this,
      m = Math.ceil(w / (PITCH * s) / 2) + 1,
      cols = Array.from({ length: 2 * m + 1 }, (_, k) => k - m),
      [main, minor] = carriers('n');
    g.fillStyle = FILL.p[0];
    g.fillRect(0, Y(0), w, BODY * s);
    /* 低濃度の n 型の側へ広がる空乏層。電流が流れるほど薄くなる */
    const d = this.thin * s;
    g.fillStyle = DARK;
    g.fillRect(0, Y(BODY), w, d);
    for (const k of cols) {
      const c = k * PITCH;
      g.fillStyle = FILL.n[0];
      g.fillRect(X(c - SIDE - 0.34), Y(0), (2 * SIDE + 0.68) * s, SRC * s);
      /* オンのときは、溝の下の空乏層が消える */
      if (v.q > 0.02) {
        g.globalAlpha = Math.min(1, v.q * 3);
        g.fillStyle = FILL.n[1];
        g.fillRect(X(c - SIDE - 0.16), Y(BODY), (2 * SIDE + 0.32) * s, d + 1);
        g.globalAlpha = 1;
      }
      g.fillStyle = OXIDE;
      g.beginPath();
      g.roundRect(X(c - SIDE), Y(-0.16), 2 * SIDE * s, (DEEP + OX + 0.16) * s, [0, 0, SIDE * 0.7 * s, SIDE * 0.7 * s]);
      g.fill();
      g.fillStyle = '#c9ae6a';
      g.beginPath();
      g.roundRect(X(c - HALF), Y(0.04), 2 * HALF * s, (DEEP - 0.04) * s, [0, 0, HALF * 0.7 * s, HALF * 0.7 * s]);
      g.fill();
    }
    const grid = this.gap * 1.3;
    for (const k of cols) {
      const c = k * PITCH,
        [l0, l1] = [X(c + SIDE) + r, X(c + PITCH - SIDE) - r];
      if (l1 < 0 || l0 > w) continue;
      /* p 型の正孔。ゲートの横からは遠ざかる */
      const away = Math.min(1, Math.max(0, v.vgs) / KIND.n.vt) * 0.13 * s;
      for (let y = Y(SRC) + r, i = 0; y < Y(BODY) - r; y += grid * 0.8, i++)
        for (let x = l0 + away; x < l1 - away + 1; x += grid)
          minor(g, Math.min(l1 - away, x + (i % 2) * grid * 0.45), y + wob(x + y), r);
      /* 2 つのソースと、下の n 型の電子 */
      for (const q of [X(c + SIDE + 0.17), X(c + PITCH - SIDE - 0.17)])
        for (const e of [0.3, 0.72]) main(g, q + wob(q + e * 9) + (e - 0.5) * 18, Y(SRC * e) + wob(q), r);
      for (let y = Y(BODY) + d + r, i = 0; y < h + r; y += grid, i++)
        for (let x = X(c) + ((i * 0.37 + 0.2) % 1) * grid; x < X(c + PITCH); x += grid * 1.15) {
          const u = Math.min(Math.abs(x - X(c)), Math.abs(x - X(c + PITCH)));
          if (u > SIDE * s + r || y > Y(DEEP + OX) + r + 2) main(g, x + wob(x), y + wob(y + x), r);
        }
      /* チャネルを通って下へ抜ける電子 */
      for (const sd of [-1, 1])
        this.lanes[(((k * 2 + (sd > 0 ? 1 : 0)) % 4) + 4) % 4].each((len, id) => {
          const u = len / s,
            out = Math.max(0, u - BODY),
            thick = Math.min(0.12, v.q * 0.04) * s,
            spread = u >= SRC ? 0 : (1 - u / SRC) * 0.12 * s,
            side = SIDE * s + r * 0.9 + hash(id) * thick + spread,
            /* 溝の底を過ぎたら、溝の下へ回り込む */
            under = Math.min(1, Math.max(0, u - DEEP - OX - 0.06) / 0.5) * (0.1 + hash(id + 9) * 0.3) * s;
          main(g, X(c) + sd * (side - under + out * out * (hash(id + 5) - 0.2) * s), Y(u), r);
        });
      /* ゲートにたまった電荷 */
      const q = Math.round((Math.max(0, v.vgs) / 6) * 9),
        R = r * 0.56;
      for (let j = 0; j < q; j++)
        for (const sd of [-1, 1])
          charge(g, X(c) + sd * (HALF * s - R - 2), Y(0.12 + ((j + 0.5) / q) * (DEEP - 0.34)), R, true);
    }
  }
}
