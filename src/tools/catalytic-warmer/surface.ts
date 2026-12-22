/**
 * 触媒の表面の拡大図（canvas）。白金の粒に酸素が原子に分かれて付き、ベンジンの分子（ヘプタン C7H16）と組み変わって、
 * 1 分子から水 8 個と二酸化炭素 7 個が離れる。反応の速さは計算の発熱に、酸素の来る速さは空気の酸素の割合に合わせる
 */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { clamp } from '@lib/num/clamp';
import { perfNow } from '@lib/num/clock';
import { parkMiller } from '@lib/num/rng';
import { RM } from '@lib/ui/motion';
import { cssVars, onThemeChange } from '@lib/ui/theme';
import { AIR, FULL_Q, type Warmer } from './sim';

/** 表面に付いたヘプタン。c・h は残りの炭素と水素の数 */
interface Chain {
  slot: number;
  /** 付く位置の左端の白金の番号 */
  site: number;
  x: number;
  y: number;
  c: number;
  h: number;
  landed: boolean;
}
/** 飛んでいる分子 */
interface Fly {
  mol: 'o2' | 'h2o' | 'co2';
  x: number;
  y: number;
  /** 酸素の降りる位置（白金の番号） */
  site: number;
  vx: number;
  vy: number;
}
/** 止めた図に置く、離れていく分子 */
const STILL_MOLS = ['h2o', 'co2', 'h2o', 'h2o', 'co2', 'h2o', 'co2', 'h2o', 'h2o'] as const;

export class Surface {
  private readonly rnd = parkMiller(33);
  private g: CanvasRenderingContext2D | null = null;
  private W = 0;
  private H = 0;
  /** 白金の粒の間隔と数、並びの左端、表面の高さ */
  private a = 27;
  private n = 1;
  private left = 0;
  private top = 0;
  /** ヘプタンの置き場所の数と、その下で酸素を付けない白金 */
  private slots = 1;
  private keepOut = new Set<number>();
  private oxygen: boolean[] = [];
  private chains: Chain[] = [];
  private flying: Fly[] = [];
  /** 反応の回数の端数 */
  private due = 0;
  private col: Record<string, string> = {};

  constructor(private readonly cv: HTMLCanvasElement) {
    this.readColors();
    onThemeChange(() => this.readColors());
    this.resize();
    new ResizeObserver(() => this.resize()).observe(cv);
  }

  private readColors(): void {
    const v = cssVars(this.cv);
    this.col = {
      pt: v('--cw-pt'),
      o: v('--cw-o2'),
      c: v('--cw-cb'),
      h: v('--surface'),
      ink: v('--ink-2'),
      glass: v('--cw-glass'),
      glassl: v('--cw-glassl'),
    };
  }

  private resize(): void {
    const W = this.cv.clientWidth,
      H = this.cv.clientHeight;
    if (!W || !H || (W === this.W && H === this.H)) return;
    this.W = W;
    this.H = H;
    this.g = fitContext(this.cv, W, H, pixelRatio(2));
    this.a = W < 360 ? 22 : 27;
    this.n = Math.floor(W / this.a) - 2;
    this.left = (W - this.n * this.a) / 2;
    this.top = H - this.a * 2.4;
    this.slots = Math.max(1, Math.floor(this.n / 7));
    this.keepOut = new Set(
      Array.from({ length: this.slots }, (_, k) => [0, 1, 2, 3].map((d) => this.siteOf(k) + d)).flat(),
    );
    this.oxygen = Array.from({ length: this.n }, (_, i) => i % 2 === 0 && !this.keepOut.has(i));
    this.chains = [];
    this.flying = [];
    this.addChain();
    this.addChain();
  }

  private siteOf(slot: number): number {
    return Math.round(((slot + 0.5) * this.n) / this.slots - 2);
  }
  private restY(): number {
    return this.top - this.a * 0.62;
  }
  private addChain(): void {
    const slot = Array.from({ length: this.slots }, (_, k) => k).find((k) => !this.chains.some((c) => c.slot === k));
    if (slot === undefined) return;
    const site = this.siteOf(slot);
    this.chains.push({ slot, site, x: (site + 0.4) * this.a, y: -30, c: 7, h: 16, landed: false });
  }

  draw(w: Warmer, dt: number): void {
    if (RM.matches) this.pose(w);
    else if (dt > 0) this.step(w, Math.min(dt, 0.05));
    this.paint(w);
  }

  /** 動きを減らす設定で出す、1 枚の絵 */
  private pose(w: Warmer): void {
    this.oxygen = this.oxygen.map((_, i) => w.x > AIR * 0.06 && !this.keepOut.has(i) && i % 2 === 0);
    if (w.fuel < 0.005) this.chains = [];
    else {
      while (this.chains.length < this.slots) this.addChain();
      for (const c of this.chains) c.y = this.restY();
    }
    this.flying = !w.on
      ? []
      : STILL_MOLS.map((mol, i) => ({
          mol,
          x: this.W * (0.06 + 0.11 * i),
          y: this.top - this.a * 2.2 - ((i * 53) % Math.max(30, this.top - this.a * 3.2)),
          site: 0,
          vx: 0,
          vy: 0,
        }));
  }

  private step(w: Warmer, dt: number): void {
    const { rnd, a, oxygen } = this,
      air = w.x / AIR,
      hasFuel = w.fuel >= 0.005;
    if (!hasFuel && rnd() < dt) this.chains.shift();
    if (hasFuel && rnd() < dt * 1.1) this.addChain();
    for (const c of this.chains) {
      const gap = this.restY() - c.y;
      c.y += gap * Math.min(1, dt * 2.4);
      if (Math.abs(gap) < 2) c.landed = true;
    }
    /* 酸素の分子が、空いた 2 つの白金へ降りる */
    if (rnd() < dt * 9 * air) {
      const i = Math.floor(rnd() * (this.n - 1)),
        free = (k: number) => !oxygen[k] && !this.keepOut.has(k);
      if (free(i) && free(i + 1) && !this.flying.some((m) => m.mol === 'o2' && m.site === i))
        this.flying.push({ mol: 'o2', site: i, x: (i + 1) * a + (rnd() - 0.5) * 60, y: -8, vx: 0, vy: 95 });
    }
    /* 酸素が尽きかけても、表面に残った酸素は使い切る */
    const rate = Math.max(clamp(w.q / FULL_Q, 0, 1.2), air < 0.06 ? 0.25 : 0);
    this.due += dt * rate * 5.2;
    while (this.due > 1) {
      this.due--;
      if (!this.react()) break;
    }
    this.chains = this.chains.filter((c) => c.c || c.h);
    this.flying = this.flying.filter((m) => {
      if (m.mol === 'o2') m.x += ((m.site + 1) * a - m.x) * dt * 3;
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.mol !== 'o2') return m.y > -20;
      if (m.y <= this.top - a * 0.5) return true;
      oxygen[m.site] = oxygen[m.site + 1] = true;
      return false;
    });
  }

  /** 水か二酸化炭素を 1 個作って離す。近くの酸素が足りなければ何もしない */
  private react(): boolean {
    const { rnd, a, oxygen } = this,
      ready = this.chains.filter((c) => c.landed && (c.c || c.h));
    if (!ready.length) return false;
    const c = ready[Math.floor(rnd() * ready.length)],
      dist = (i: number) => Math.abs(i - c.site - 1.5),
      near = oxygen.flatMap((o, i) => (o && dist(i) < this.n * 0.4 ? [i] : [])).sort((p, q) => dist(p) - dist(q)),
      /* 水素と炭素が同じ割合で減るように選ぶ */
      water = c.h > 0 && (!c.c || c.h / 16 >= c.c / 7),
      need = water ? 1 : 2;
    if (near.length < need) return false;
    for (const i of near.slice(0, need)) oxygen[i] = false;
    this.flying.push({
      mol: water ? 'h2o' : 'co2',
      site: 0,
      x: c.x + (7 - c.c) * a * 0.42,
      y: this.restY(),
      vx: (rnd() - 0.5) * 40,
      vy: water ? -46 : -42,
    });
    if (water) c.h -= 2;
    else c.c--;
    return true;
  }

  private paint(w: Warmer): void {
    const { g, a, col } = this;
    if (!g) return;
    g.clearRect(0, 0, this.W, this.H);
    g.save();
    g.translate(this.left, 0);
    this.fibre(g);
    const ball = (x: number, y: number, r: number, c: string) => {
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fillStyle = c;
      g.fill();
      g.lineWidth = 1;
      g.strokeStyle = col.ink;
      g.stroke();
    };
    /* 白金の粒 2 段。熱いほど震えて橙になる */
    const hot = clamp((w.T - 60) / 320, 0, 1),
      shake = RM.matches ? 0 : hot * 1.4;
    for (const row of [1, 0])
      for (let i = -row; i < this.n; i++) {
        const x = (i + 0.5 + row * 0.5) * a + Math.sin(perfNow() / 70 + i * 2 + row) * shake,
          y = this.top + a * (0.45 + row * 0.82);
        ball(x, y, a * 0.52, col.pt);
        if (!hot) continue;
        g.globalAlpha = hot * 0.55;
        g.fillStyle = '#ff8a2e';
        g.fill();
        g.globalAlpha = 1;
      }
    this.oxygen.forEach((o, i) => {
      if (o) ball((i + 0.5) * a, this.top - a * 0.28, a * 0.25, col.o);
    });
    for (const c of this.chains) this.chain(g, c, ball);
    for (const m of this.flying) {
      if (m.mol === 'o2') for (const s of [-1, 1]) ball(m.x + s * a * 0.19, m.y, a * 0.23, col.o);
      else if (m.mol === 'h2o') {
        for (const s of [-6, 6]) ball(m.x + s, m.y + 4, 3.2, col.h);
        ball(m.x, m.y, a * 0.22, col.o);
      } else {
        for (const s of [-1, 1]) ball(m.x + s * a * 0.36, m.y, a * 0.22, col.o);
        ball(m.x, m.y, 5.2, col.c);
      }
    }
    g.restore();
  }

  private chain(
    g: CanvasRenderingContext2D,
    c: Chain,
    ball: (x: number, y: number, r: number, c: string) => void,
  ): void {
    const { col } = this,
      at = (i: number): [number, number] => [c.x + i * this.a * 0.42, c.y + (i % 2 ? -5 : 3)],
      first = 7 - c.c,
      withH = Math.ceil(c.h / 2);
    g.strokeStyle = col.ink;
    g.lineWidth = 2;
    g.beginPath();
    for (let i = first; i < 7; i++) g.lineTo(...at(i));
    g.stroke();
    for (let i = first; i < 7; i++) {
      const [x, y] = at(i),
        hy = y + (i % 2 ? -8.5 : 8.5);
      if (6 - i < withH) for (const s of [-3, 3.5]) ball(x + s, hy, 3, col.h);
      ball(x, y, 5.2, col.c);
    }
  }

  /** 白金の粒を支えるガラス繊維 */
  private fibre(g: CanvasRenderingContext2D): void {
    const { W, H, col } = this,
      l = -this.left,
      y = this.top + this.a * 1.72;
    g.beginPath();
    g.moveTo(l, y + 7);
    g.quadraticCurveTo(l + W / 2, y - 7, l + W, y + 7);
    g.lineTo(l + W, H);
    g.lineTo(l, H);
    g.closePath();
    g.fillStyle = col.glass;
    g.fill();
    g.strokeStyle = col.glassl;
    g.lineWidth = 1.5;
    g.stroke();
    g.beginPath();
    g.moveTo(l, y + 15);
    g.quadraticCurveTo(l + W / 2, y + 2, l + W, y + 15);
    g.strokeStyle = 'rgb(255 255 255 / .45)';
    g.lineWidth = 2.5;
    g.stroke();
  }
}
