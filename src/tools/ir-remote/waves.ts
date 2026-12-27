/** 届いた光が番号に戻るまでの 4 段の波形。部屋の点滅と同じ時刻で進む */
import { clamp } from '@lib/num/clamp';
import { CYC, type Group, num, type Span } from './code';
import type { Link } from './link';
import { at, us } from './rx';

export type Zoom = 'all' | 'bit' | 'cyc';
export interface Box {
  /** 段の名前の左端と、波形の左端・幅 */
  name: number;
  x: number;
  w: number;
  /** 見ている範囲を示す線の高さと、1 段目の上端 */
  map: number;
  y: number;
  /** 段の高さと間 */
  hs: readonly number[];
  gap: number;
  small: boolean;
  /** 読み取りの段だけを出す */
  fold: boolean;
}
type G = CanvasRenderingContext2D;

export const COLOR = {
  ir: '#cfa3ff',
  tone: '#e9dcff',
  num: '#f2c230',
  out: '#52c4dd',
  ink: '#e6e8e4',
  sub: '#aab3b8',
  dim: '#7b868c',
  line: '#3b474e',
  good: '#7bd88f',
  bad: '#ff8a7a',
} as const;
const ROWS = [
  ['届いた光', '雑音も含む', COLOR.ir],
  ['38 kHz の成分', '細かい点滅だけを通す', COLOR.tone],
  ['38 kHz の強さ', '点線より上なら光あり', COLOR.num],
  ['読み取り', '間隔が長いと 1・短いと 0', COLOR.out],
] as const;
/** 点滅を 1 回ずつ見る幅の上限 [µs] */
const FINE = 1500;
/** 見る幅の下限 [µs] */
const MIN = 90;

function text(g: G, s: string, x: number, y: number, col: string, font: string, al: CanvasTextAlign = 'left'): void {
  g.font = font;
  g.fillStyle = col;
  g.textAlign = al;
  g.fillText(s, x, y);
}
const lineTo = (g: G, pts: readonly (readonly [number, number])[], col: string, w = 1): void => {
  g.strokeStyle = col;
  g.lineWidth = w;
  g.beginPath();
  for (const [x, y] of pts) g.lineTo(x, y);
  g.stroke();
};
/** まとまりの幅を示す、上へ折れた線 */
const bracket = (g: G, x0: number, x1: number, y: number, col: string): void =>
  lineTo(
    g,
    [
      [x0, y - 5],
      [x0, y - 1],
      [x1, y - 1],
      [x1, y - 5],
    ],
    col,
  );
/** a[from] から a[to] の前までの、最小（0 以下）と最大（0 以上） */
function range(a: Float32Array, from: number, to: number): [number, number] {
  let lo = 0;
  let hi = 0;
  for (let j = Math.max(0, from); j < Math.min(a.length, to); j++) {
    if (a[j] > hi) hi = a[j];
    if (a[j] < lo) lo = a[j];
  }
  return [lo, hi];
}

/** 描く 1 コマの寸法と時刻 */
interface Now {
  b: Box;
  /** 見ている範囲 [µs] と、時刻 → 画面の x */
  t0: number;
  t1: number;
  X: (t: number) => number;
  /** 届き終えた時刻 [µs] */
  rt: number;
  all: boolean;
  fine: boolean;
  end: number;
}

export class Waves {
  zoom: Zoom = 'all';
  /** 見ている範囲 [µs]。c は中央、w は幅 */
  private c: number;
  private w: number;
  private to: { c: number; w: number } | null = null;
  /** 送っている間、届いた所を追うか */
  private follow = true;

  constructor(
    private readonly l: Link,
    private readonly sans: string,
    private readonly mono: string,
    /** なぞって拡大の段が変わったとき */
    private readonly onZoom: (z: Zoom) => void,
  ) {
    this.w = this.span;
    this.c = this.w / 2;
  }

  get busy(): boolean {
    return !!this.to;
  }
  /** 見ている幅 */
  get width(): string {
    return this.w > 1000 ? `${(this.w / 1000).toFixed(this.w > 9999 ? 0 : 1)} ms` : `${Math.round(this.w)} µs`;
  }
  private get span(): number {
    return this.l.shot.f.end * 1.03;
  }
  private font(px: number, weight = 500): string {
    return `${weight} ${px}px ${this.sans}`;
  }

  /** 届いた所を左寄りに置く中央 */
  private lead(w: number): number {
    return clamp(this.l.rt - w * 0.22, w / 2, this.span - w / 2);
  }
  private view(z: Zoom, small: boolean): { c: number; w: number } {
    const { f } = this.l.shot;
    if (z === 'all') return { c: this.span / 2, w: this.span };
    /* 送っていなければ、ボタンの番号の初めのビットを見せる */
    const [t] = f.cell[f.groups.find((q) => q.kind === 'btn')?.from ?? 0];
    if (z === 'cyc') return { c: t + f.T * 0.5, w: 190 };
    const w = f.T * (small ? 7 : 10);
    return { c: this.l.run ? this.lead(w) : t + w * 0.46, w };
  }
  /** 拡大の段を替える */
  go(z: Zoom, small: boolean): void {
    this.zoom = z;
    this.follow = true;
    this.to = this.view(z, small);
    if (!this.l.still) return;
    this.c = this.to.c;
    this.w = this.to.w;
    this.to = null;
  }
  /** 送る点滅の長さが変わったとき */
  fit(): void {
    if (this.zoom === 'all') {
      this.c = this.span / 2;
      this.w = this.span;
      this.to = null;
    }
    this.clamp();
  }
  private clamp(): void {
    this.w = clamp(this.w, MIN, this.span);
    this.c = clamp(this.c, this.w / 2, this.span - this.w / 2);
  }
  private grab(): void {
    this.to = null;
    this.follow = false;
  }
  /** 見る幅を k 倍にする。u は動かさない所（0〜1） */
  scale(k: number, u: number): void {
    this.grab();
    const t = this.c + (u - 0.5) * this.w;
    this.w = clamp(this.w * k, MIN, this.span);
    this.c = t - (u - 0.5) * this.w;
    this.clamp();
    const z: Zoom = this.w > this.span * 0.5 ? 'all' : this.w > FINE ? 'bit' : 'cyc';
    if (z === this.zoom) return;
    this.zoom = z;
    this.onZoom(z);
  }
  /** 見る所を、幅の u 倍だけ動かす */
  move(u: number): void {
    this.grab();
    this.c += u * this.w;
    this.clamp();
  }
  /** 全体の u（0〜1）の所へ移る */
  jump(u: number): void {
    this.grab();
    this.c = u * this.span;
    this.clamp();
  }

  step(dt: number): void {
    const { l, to } = this;
    const chase = this.zoom === 'bit' && l.run && this.follow;
    if (!to) {
      if (chase && l.slow) this.c += (this.lead(this.w) - this.c) * (1 - Math.exp(-dt * 10));
      return;
    }
    if (chase) to.c = this.lead(to.w);
    /* 幅は比で変える。中央は、幅が変わった分だけ寄せる */
    const k = 1 - Math.exp(-dt * 4);
    const w = this.w * (to.w / this.w) ** k;
    const gap = to.w - this.w;
    this.c += (to.c - this.c) * Math.max(k, Math.abs(gap) < 1e-6 ? k : Math.min(1, (w - this.w) / gap));
    this.w = w;
    if (Math.abs(w / to.w - 1) >= 0.004) return;
    this.w = to.w;
    if (!chase) this.c = to.c;
    this.to = null;
  }

  draw(g: G, b: Box): void {
    const { l, c, w } = this;
    const t0 = c - w / 2;
    const n: Now = {
      b,
      t0,
      t1: c + w / 2,
      X: (t) => b.x + ((t - t0) / w) * b.w,
      rt: l.rt,
      all: w > l.shot.f.end * 0.5,
      fine: w <= FINE,
      end: b.x + b.w,
    };
    g.textBaseline = 'alphabetic';
    if (!b.fold) this.map(g, n);
    let y = b.y;
    let last = y;
    ROWS.forEach((_, i) => {
      if (b.fold && i < 3) return;
      last = y;
      this.row(g, n, i, y);
      y += b.hs[i] + b.gap;
    });
    this.arrival(g, n, last);
    g.save();
    g.beginPath();
    g.rect(b.x, last - 2, b.w, b.hs[3] + 60);
    g.clip();
    this.bits(g, n, last);
    this.foot(g, n, last + b.hs[3] + 10);
    g.restore();
  }

  /** 1 回分の点滅と、見ている範囲 */
  private map(g: G, { b, t0, t1, rt, all, end }: Now): void {
    const O = (t: number): number => b.x + (t / this.span) * b.w;
    const fade = all ? 0.35 : 1;
    g.globalAlpha = fade;
    g.fillStyle = '#171c22';
    g.fillRect(b.x, b.map, b.w, 8);
    g.fillStyle = COLOR.ir;
    for (const [p, q] of this.l.shot.f.on) {
      g.globalAlpha = (p <= rt ? 0.9 : 0.3) * fade;
      g.fillRect(O(p), b.map + 2, Math.max(1.2, O(q) - O(p)), 4);
    }
    g.globalAlpha = 1;
    if (all) return;
    const u = Math.max(b.x, O(t0));
    const v = Math.min(end, Math.max(O(t1), u + 3));
    g.strokeStyle = '#fff';
    g.lineWidth = 1.5;
    g.strokeRect(u, b.map - 1, v - u, 10);
    g.fillStyle = 'rgba(255,255,255,.06)';
    g.beginPath();
    g.moveTo(u, b.map + 9);
    g.lineTo(v, b.map + 9);
    g.lineTo(end, b.y);
    g.lineTo(b.x, b.y);
    g.fill();
  }

  /** i 段目の名前と波形 */
  private row(g: G, n: Now, i: number, y: number): void {
    const { b } = n;
    const h = b.hs[i];
    const [name, note, col] = ROWS[i];
    if (b.small) {
      text(g, name, b.x, y - 4, col, this.font(11, 600));
      text(g, note, b.x + 82, y - 4, COLOR.sub, this.font(10.5));
    } else {
      text(g, name, b.name, y + (h > 30 ? 15 : 14), col, this.font(13, 600));
      text(g, note, b.name, y + (h > 30 ? 31 : 30), COLOR.sub, this.font(11.5));
    }
    g.fillStyle = '#10141a';
    g.fillRect(b.x, y, b.w, h);
    g.save();
    g.beginPath();
    g.rect(b.x, y, b.w, h);
    g.clip();
    if (i === 3) this.judged(g, n, y, h);
    else this.trace(g, n, i, y, h);
    g.restore();
  }

  /** 光ありと判定した区間 */
  private judged(g: G, { t0, t1, X, rt, fine }: Now, y: number, h: number): void {
    const { out, n } = this.l.shot.rx;
    const from = Math.max(0, at(t0 - 12000));
    const to = Math.min(n, at(t1 + 3000));
    let s = -1;
    g.fillStyle = 'rgba(82,196,221,.5)';
    for (let k = from; k <= to; k++) {
      const v = k < to && out[k] === 1;
      if (v && s < 0) s = k;
      if (v || s < 0) continue;
      const p = us(s);
      const q = Math.min(us(k), rt);
      if (q > p) g.fillRect(X(p), y, Math.max(1, X(q) - X(p)), fine ? h : 8);
      s = -1;
    }
  }

  /** 光・38 kHz の成分・その強さ */
  private trace(g: G, now: Now, i: number, y: number, h: number): void {
    const { l } = this;
    const { rx, f } = l.shot;
    const { b, t0, t1, X, rt } = now;
    const a = [rx.opt, rx.bp, rx.lv][i];
    const mid = i === 1;
    const zero = mid ? y + h / 2 : y + h - 1;
    const [lo, hi] = range(a, at(t0), at(t1));
    const k = (mid ? h / 2 - 2 : h - 4) / Math.max(rx.emin * 1.6, hi * 1.1, -lo * 1.1);
    g.fillStyle = ROWS[i][2];
    g.strokeStyle = ROWS[i][2];
    /* まだ部屋を飛んでいる点滅 */
    if (i === 0 && l.run && l.slow) {
      g.globalAlpha = 0.3;
      for (const [p, q] of f.on) {
        const u = Math.max(X(p), X(rt));
        const v = X(Math.min(q, l.t));
        if (p < l.t && v > u) g.fillRect(u, y + 5, v - u, h - 6);
      }
      g.globalAlpha = 1;
    }
    g.save();
    g.beginPath();
    g.rect(b.x, y, clamp(X(Math.min(rt, t1)) - b.x, 0, b.w), h);
    g.clip();
    if (i === 2) this.area(g, now, a, zero, k);
    else if (at(this.w) / b.w > 0.6) this.dense(g, now, a, zero, k);
    else if (i === 0) this.pulses(g, now, a, zero, k);
    else this.curve(g, now, a, zero, k);
    g.restore();
    if (i !== 2) return;
    /* 光ありとみなす強さ */
    g.setLineDash([4, 4]);
    const pts: [number, number][] = [];
    for (let x = 0; x <= b.w; x += 3)
      pts.push([b.x + x, zero - rx.th[clamp(at(t0 + (x / b.w) * this.w), 0, rx.n - 1)] * k]);
    lineTo(g, pts, '#fff', 1.2);
    g.setLineDash([]);
  }

  /** 0.5 px ごとの、サンプルの範囲 */
  private *columns({ b, t0 }: Now): Generator<[x: number, from: number, to: number]> {
    const n = Math.max(2, Math.round(b.w) * 2);
    let p = at(t0);
    for (let k = 0; k < n; k++) {
      const q = at(t0 + ((k + 1) / n) * this.w);
      yield [b.x + k / 2, p, Math.max(p + 1, q)];
      p = q;
    }
  }
  private area(g: G, now: Now, a: Float32Array, zero: number, k: number): void {
    g.beginPath();
    g.moveTo(now.b.x, zero);
    for (const [x, p, q] of this.columns(now)) g.lineTo(x, zero - range(a, p, q)[1] * k);
    g.lineTo(now.end, zero);
    g.fill();
  }
  /** 1 px にサンプルがいくつも入る幅。最小から最大までを塗る */
  private dense(g: G, now: Now, a: Float32Array, zero: number, k: number): void {
    const both = a === this.l.shot.rx.bp;
    for (const [x, p, q] of this.columns(now)) {
      const [lo, hi] = range(a, p, q);
      g.fillRect(x, zero - hi * k, 0.55, (hi - (both ? lo : 0)) * k + 0.4);
    }
  }
  private pulses(g: G, { t0, t1, X }: Now, a: Float32Array, zero: number, k: number): void {
    for (let i = Math.max(0, at(t0)); i < Math.min(a.length, at(t1)); i++) {
      const h = Math.max(0, a[i]) * k;
      g.fillRect(X(us(i)), zero - h, X(us(i + 1)) - X(us(i)) + 0.4, h);
    }
  }
  private curve(g: G, { t0, t1, X }: Now, a: Float32Array, zero: number, k: number): void {
    const Y = (i: number): number => zero - a[i] * k;
    g.lineWidth = 2;
    g.beginPath();
    for (let i = Math.max(1, at(t0) - 2); i < Math.min(a.length - 1, at(t1) + 2); i++)
      g.quadraticCurveTo(X(us(i + 0.5)), Y(i), X(us(i + 1)), (Y(i) + Y(i + 1)) / 2);
    g.stroke();
  }

  /** 受光部に届いた時刻の線 */
  private arrival(g: G, { b, t0, t1, X, rt, end }: Now, last: number): void {
    if (!(rt > t0 && rt < t1)) return;
    const x = X(rt);
    if (!b.fold) {
      const left = x > end - 130;
      text(
        g,
        '受光部に届いた部分',
        x + (left ? -7 : 7),
        b.y + b.hs[0] + b.gap + b.hs[1] / 2 + 4,
        COLOR.ink,
        this.font(b.small ? 10.5 : 11.5, 600),
        left ? 'right' : 'left',
      );
    }
    g.strokeStyle = '#fff';
    g.globalAlpha = 0.8;
    g.lineWidth = 1.2;
    g.beginPath();
    /* 狭い幅では段の間に名前があるので、線を分ける */
    let y = b.y;
    for (const [i, h] of b.hs.entries()) {
      if (b.fold && i < 3) continue;
      if (b.small || i === 3) {
        g.moveTo(x, b.small ? y : b.y - 3);
        g.lineTo(x, b.small ? y + h : last + h + 2);
      }
      y += h + b.gap;
    }
    g.stroke();
    g.globalAlpha = 1;
  }

  /** 読み取りの遅れ [µs]。0 と 1 の区切りを、判定した区間にそろえる */
  private get late(): number {
    const t = us(this.l.shot.rx.out.indexOf(1));
    return t > 0 && t < 400 ? t : 0;
  }
  /** 読み終えたビットの数 */
  private got(rt: number): number {
    return this.l.shot.read.bits.filter((q) => q.t <= rt).length;
  }

  /** ビットの区切りと、読み取った 0 と 1 */
  private bits(g: G, { b, t0, t1, X, rt, fine, end }: Now, y: number): void {
    if (fine) return;
    const { f, read } = this.l.shot;
    const { late } = this;
    const got = this.got(rt);
    const h = b.hs[3];
    const w = (f.T * 2 * b.w) / this.w;
    f.cell.forEach((cell, i) => {
      const [p, q] = cell.map((t) => t + late);
      if (q < t0 || p > t1) return;
      const x = Math.round(X(p)) + 0.5;
      lineTo(
        g,
        [
          [x, y],
          [x, y + h],
        ],
        '#4a565e',
      );
      if (w < 12) return;
      const m = (Math.max(b.x, X(p)) + Math.min(end, X(q))) / 2;
      if (i < got) {
        const px = w > 60 ? 15 : b.small ? 9 : 13;
        text(g, String(read.bits[i].v), m, y + h - 2.5, '#eafaff', `700 ${px}px ${this.mono}`, 'center');
      } else if (i === read.bad && rt >= read.t)
        text(g, '?', m, y + h - 2, COLOR.bad, `700 14px ${this.mono}`, 'center');
    });
  }

  /** 読み取りの段の下。全体なら番号、拡大なら時間の長さ */
  private foot(g: G, now: Now, y: number): void {
    const { f } = this.l.shot;
    const { b, t0, t1, X, rt, all, fine } = now;
    const { late } = this;
    if (all) {
      this.start(g, now, y);
      for (const q of f.groups) this.group(g, now, q, y);
      return;
    }
    const size = (span: Span, s: string, col: string): void => {
      const [u, v] = span.map(X);
      for (const x of [u, v])
        lineTo(
          g,
          [
            [x, y - 4],
            [x, y + 4],
          ],
          col,
          1.3,
        );
      lineTo(
        g,
        [
          [u, y],
          [v, y],
        ],
        col,
        1.3,
      );
      text(g, s, (u + v) / 2, y + 19, col, this.font(b.small ? 11 : 12.5, 600), 'center');
    };
    if (fine) {
      /* 見ている所の左にある、点滅の 1 周期 */
      const on = f.on.findLast(([p]) => p <= this.c) ?? f.on[0];
      const s = us(at(on[0]));
      const a = s + Math.ceil((this.c - 40 - s) / CYC) * CYC;
      if (a > t0 && a + CYC < t1 && rt > a) size([a, a + CYC], '約 26 µs で 1 回（1 秒に 38,000 回）', '#eafaff');
      return;
    }
    const got = this.got(rt);
    f.cell.forEach(([p, q], i) => {
      if (q < t0 || p > t1 || i >= got || X(q) - X(p) <= (b.small ? 84 : 96)) return;
      const { v } = this.l.shot.read.bits[i];
      size([p + late, q + late], `${((q - p) / 1000).toFixed(2)} ms → ${v}`, v ? '#eafaff' : COLOR.sub);
    });
  }

  private start(g: G, { b, X, rt }: Now, y: number): void {
    const { f } = this.l.shot;
    const x0 = X(this.late);
    const x1 = X(f.lead) - 6;
    const on = rt > f.lead;
    bracket(g, x0, x1, y, on ? COLOR.sub : COLOR.line);
    text(
      g,
      b.small ? '始まり' : '始まりの合図',
      this.startAt(b, x0, x1),
      y + (b.small ? 14 : 19),
      on ? COLOR.ink : COLOR.dim,
      this.font(b.small ? 11 : 12.5),
      'center',
    );
  }

  /** 「始まりの合図」の文字の中央。左の端からはみ出さない所に置く */
  private startAt(b: Box, x0: number, x1: number): number {
    return Math.max(b.x + (b.small ? 17 : START), (x0 + x1) / 2);
  }

  /** まとまりの名前と、読み取った番号。確かめる値は合ったかどうかを出す */
  private group(g: G, { b, X, rt }: Now, q: Group, y: number): void {
    const { f, read } = this.l.shot;
    const minor = q.kind === 'sub' || q.n === 4;
    if (minor && b.small) return;
    const ok = this.got(rt) >= q.from + q.n;
    const x0 = X(f.cell[q.from][0]);
    const x1 = X(f.cell[q.from + q.n - 1][1]) - 2;
    const m = (x0 + x1) / 2;
    bracket(g, x0, x1, y, ok ? COLOR.sub : COLOR.line);
    if (minor) {
      if (q.n > 4 || q.kind === 'sum') text(g, q.name, m, y + 18, ok ? COLOR.sub : COLOR.dim, this.font(11), 'center');
      return;
    }
    const bits = read.bits.slice(q.from, q.from + q.n).map((k) => k.v);
    const v = num(bits);
    const check = q.kind === 'inv' || q.kind === 'sum';
    /* 反転は、読み取ったすぐ前の番号と比べる */
    const prev = num(read.bits.slice(q.from - q.n, q.from).map((k) => k.v));
    const good = q.kind === 'inv' ? (v ^ prev) === 255 : v === q.v;
    const value = !ok ? '' : check ? verdict(q.kind, good, b.small) : String(v);
    const vf = check ? this.font(b.small ? 11 : 12.5, 600) : `700 ${b.small ? 15 : 19}px ${this.mono}`;
    const vc = !check ? COLOR.num : good ? COLOR.good : COLOR.bad;
    const nc = ok ? COLOR.ink : COLOR.dim;
    if (b.small) {
      text(g, SHORT[q.kind], m, y + 14, nc, this.font(11), 'center');
      text(g, value, m, y + 31, vc, vf, 'center');
      return;
    }
    /* 桁の足し算。先に届いた桁から 1・2・4・8… */
    const sum = ok && !check ? `${bits.flatMap((k, i) => (k ? [2 ** i] : [])).join('+')}=` : '';
    const sf = `500 11.5px ${this.mono}`;
    const size = (s: string, font: string): number => {
      g.font = font;
      return s ? g.measureText(s).width + 7 : 0;
    };
    const nw = size(q.name, this.font(12.5));
    const vw = size(value, vf);
    let sw = sum.includes('+') ? size(sum, sf) : 0;
    const left = (): number => m - (nw + vw + sw - 7) / 2;
    /* 入りきらないか、「始まりの合図」に近づきすぎるときは、足し算を省く */
    const lead = this.startAt(b, X(this.late), X(f.lead) - 6) + START + 10;
    if (nw + vw + sw > x1 - x0 + 21 || left() < lead) sw = 0;
    const x = Math.max(left(), lead);
    text(g, q.name, x, y + 19, nc, this.font(12.5));
    if (sw) text(g, sum, x + nw, y + 19, COLOR.sub, sf);
    text(g, value, x + nw + (sw ? sw - 3 : 0), y + 19.5, vc, vf);
  }
}

/** 「始まりの合図」の文字の幅の半分 [px] */
const START = 38;
/** 狭い幅で使う名前 */
const SHORT: Record<Group['kind'], string> = { dev: '機器', btn: 'ボタン', inv: '反転', sum: '確認', sub: '補助' };
function verdict(kind: Group['kind'], good: boolean, small: boolean): string {
  if (kind === 'sum') return good ? '✓ 一致' : '✕ 不一致';
  if (good) return small ? '✓ 逆' : '✓ すべて逆';
  return '✕ 逆でない';
}
