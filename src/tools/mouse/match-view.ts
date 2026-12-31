/** 「動きの検出」の場面。2 枚の画像を重ねた図と、ずらした位置ごとの一致度の柱 */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { clamp } from '@lib/num/clamp';
import { $, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { indexOf, K, Match, type Move, N, R } from './match';
import { gain } from './sensor';
import type { Surface } from './surface';

/** この幅より狭い図では、柱の図を画像の下に置く */
const NARROW = 760;
type Color = readonly [number, number, number];
const BACK = '#101315';
/** 前の画像・今の画像・重なった部分の、暗い側と明るい側の色 */
const PREV: readonly [Color, Color] = [
  [12, 26, 34],
  [110, 205, 232],
];
const NOW: readonly [Color, Color] = [
  [40, 20, 8],
  [255, 176, 96],
];
const GAP: readonly [Color, Color] = [
  [26, 34, 30],
  [255, 250, 225],
];
/** 柱の色。検出した位置・実際の位置・今の位置・ほか */
const BEST: Color = [143, 224, 106];
const REAL: Color = [240, 240, 236];
const HERE: Color = [255, 154, 76];
const REST: Color = [96, 122, 138];

const mix = ([p, q]: readonly [Color, Color], t: number): string =>
  `rgb(${p.map((v, i) => Math.round(v + (q[i] - v) * t)).join(' ')})`;
const shade = (c: Color, m: number): string => `rgb(${c.map((v) => Math.round(v * m)).join(' ')})`;

/** 上から見たマウスの輪郭・ボタンの境目とホイールの線・ホイール */
const MOUSE = [
  'M0 -19C8 -19 11 -14 11 -6C11 -1 10 2 11 8C11 15 7 19 0 19C-7 19 -11 15 -11 8C-10 2 -11 -1 -11 -6C-11 -14 -8 -19 0 -19Z',
  'M-10.8 -4Q0 0 10.8 -4M0 -19V-15M0 -7V-2M0 -26V-19',
  'M-1.7 -13.5A1.7 1.7 0 0 1 1.7 -13.5V-8.5A1.7 1.7 0 0 1 -1.7 -8.5Z',
] as const;

/** 図の配置 [px]。cell は 1 画素の大きさ、(x, y) は前の画像の左上、(bx, by) は柱の図の中心、bs は柱の間隔、tx は柱の図の見出しと結果の中央 */
interface Layout {
  readonly w: number;
  readonly h: number;
  readonly narrow: boolean;
  readonly cell: number;
  readonly x: number;
  readonly y: number;
  readonly bx: number;
  readonly by: number;
  readonly bs: number;
  readonly tx: number;
}
function layout(w: number, h: number): Layout {
  const narrow = w < NARROW,
    side = N + 2 * R;
  if (narrow) {
    const cell = Math.floor(Math.min(w - 20, 250) / side);
    return {
      w,
      h,
      narrow,
      cell,
      x: Math.round((w - N * cell) / 2),
      y: 40 + R * cell,
      /* 左上の「撮影範囲」に高い柱が重ならないように、右へ寄せる */
      bx: w / 2 + 36,
      by: 36 + side * cell + 164,
      bs: Math.min(13, (w - 60) / K / 2.2),
      tx: w / 2,
    };
  }
  const cell = Math.floor(Math.min(w * 0.56, h - 110) / side);
  return {
    w,
    h,
    narrow,
    cell,
    x: Math.round(w * 0.3 - (N * cell) / 2),
    y: Math.round((h - N * cell) / 2) - 6,
    bx: w * 0.79,
    by: h * 0.56,
    bs: Math.min(20, (w * 0.34) / K / 1.9),
    tx: w * 0.79,
  };
}

/** 「右へ 3 画素、上へ 2 画素」 */
function way([x, y]: Move): string {
  const part = (v: number, minus: string, plus: string): string =>
    v ? `${v > 0 ? plus : minus}へ ${Math.abs(v)} 画素` : '';
  return [part(x, '左', '右'), part(y, '上', '下')].filter(Boolean).join('、') || '動きなし';
}

export class MatchView {
  private readonly cv = $<HTMLCanvasElement>('#mus-pz');
  private readonly scanBtn = $<HTMLButtonElement>('#mus-scan');
  private readonly answer = $('#mus-ans');
  private readonly from = $('#mus-from');
  private readonly hint = $('#mus-hhint');
  private readonly loop = frameLoop((dt) => this.frame(dt), { maxDt: 0.05, noNegative: true });
  private match: Match | null = null;
  private g: CanvasRenderingContext2D | null = null;
  private L = layout(NARROW, 560);
  /** 今の画像を表示する位置 [画素]。整数の位置へ少し遅れて付いていく */
  private x = 0;
  private y = 0;
  /** 答えが出たときに、縁を太くする合図（1 から 0 へ） */
  private pop = 0;
  private drag: { id: number; x: number; y: number; at: Move } | null = null;

  constructor(private readonly sans: string) {
    this.listen();
    new ResizeObserver(() => this.wake()).observe(this.cv);
  }

  /* ---------- ページからの操作 ---------- */
  /** 撮る位置 [µm] と、直前に動かした向きを引き継いで開く */
  open(s: Surface, at: readonly [number, number], dir: Move): void {
    this.match ??= new Match(s);
    this.match.hand(s, ...at, dir);
    this.fresh();
  }
  lay(s: Surface): void {
    if (!this.match) return;
    this.match.lay(s);
    this.fresh();
  }
  /** ほかの場面へ移るとき。比較とドラッグをやめ、描くのを止める */
  close(): void {
    this.drag = null;
    this.match?.stop();
    this.pop = 0;
    this.loop.cancel();
    this.scannable(true);
  }

  private fresh(): void {
    const m = this.match;
    if (!m) return;
    this.drag = null;
    this.pop = 0;
    [this.x, this.y] = m.at;
    this.from.hidden = !m.handed;
    this.scannable(true);
    this.wake();
  }
  /** 比べている間は「全位置を比較」を押せなくする。disabled にすると、キーボードのフォーカスが外れる */
  private scannable(on: boolean): void {
    this.scanBtn.setAttribute('aria-disabled', String(!on));
  }
  private wake(): void {
    if (this.match) this.loop.resume();
  }

  /* ---------- 時間を進める ---------- */
  private frame(dt: number): boolean {
    const { match: m, cv } = this;
    if (!m || !cv.clientWidth) return false;
    let busy = m.scanning;
    if (m.step(dt)) this.pop = 1;
    this.scannable(!m.scanning);
    if (!this.drag) {
      const f = m.scanning || RM.matches ? 1 : 1 - Math.exp(-dt * 18),
        [x, y] = m.at;
      this.x += (x - this.x) * f;
      this.y += (y - this.y) * f;
      if (Math.abs(x - this.x) + Math.abs(y - this.y) > 0.004) busy = true;
      else [this.x, this.y] = m.at;
    }
    if (this.pop > 0) {
      this.pop = RM.matches ? 0 : Math.max(0, this.pop - dt * 2.2);
      busy = true;
    }
    this.draw(m);
    return busy;
  }

  /* ---------- 描く ---------- */
  private draw(m: Match): void {
    const { cv } = this,
      w = cv.clientWidth,
      h = cv.clientHeight,
      g = fitContext(cv, w, h, pixelRatio(2));
    if (!g) return;
    this.g = g;
    this.L = layout(w, h);
    g.fillStyle = BACK;
    g.fillRect(0, 0, w, h);
    g.textBaseline = 'alphabetic';
    this.images(g, m);
    this.bars(g, m);
    this.where(g);
  }
  private text(
    s: string,
    x: number,
    y: number,
    o: { size?: number; color?: string; align?: CanvasTextAlign; weight?: number } = {},
  ): void {
    const { g } = this;
    if (!g) return;
    g.font = `${o.weight ?? 600} ${o.size ?? 13}px ${this.sans}`;
    g.textAlign = o.align ?? 'left';
    g.fillStyle = o.color ?? '#aab3b8';
    g.fillText(s, x, y);
  }
  /** 前の画像を青、今の画像を橙で描く。重なった部分は、明るさの差が大きいほど白くする */
  private images(g: CanvasRenderingContext2D, m: Match): void {
    const { cell: c, x: X, y: Y, narrow } = this.L,
      all = [...m.prev.px, ...m.now.px],
      low = Math.min(...all),
      high = Math.max(...all),
      /* 弱い陰影を広げすぎると、ノイズだけの画像に見える */
      half = Math.max(0.14 / gain(m.prev), (high - low) / 2),
      tone = (v: number): number => clamp((v - (low + high) / 2 + half) / (2 * half), 0, 1),
      [ax, ay] = RM.matches ? m.at : [this.x, this.y],
      rx = Math.round(ax),
      ry = Math.round(ay),
      ox = X + ax * c,
      oy = Y + ay * c,
      size = N * c;
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        g.fillStyle = mix(PREV, tone(m.prev.px[y * N + x]));
        g.fillRect(X + x * c, Y + y * c, c - 1, c - 1);
      }
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const u = x + rx,
          v = y + ry,
          q = tone(m.now.px[y * N + x]);
        if (u >= 0 && v >= 0 && u < N && v < N) {
          g.fillStyle = BACK;
          g.fillRect(ox + x * c, oy + y * c, c, c);
          g.fillStyle = mix(GAP, Math.min(1, Math.abs(tone(m.prev.px[v * N + u]) - q) * 1.9));
        } else g.fillStyle = mix(NOW, q);
        g.fillRect(ox + x * c, oy + y * c, c - 1, c - 1);
      }
    g.lineWidth = 2;
    g.strokeStyle = '#52c4dd';
    g.strokeRect(X - 1.5, Y - 1.5, size + 2, size + 2);
    const right = m.found && m.at[0] === m.best[0] && m.at[1] === m.best[1];
    g.strokeStyle = right ? '#8fe06a' : '#ff9a4c';
    g.lineWidth = 2.5 + 5 * this.pop;
    g.strokeRect(ox - 1.5, oy - 1.5, size + 2, size + 2);
    const left = ax >= 0,
      below = ay >= 0,
      /* 上に出す「今の画像」は、広い図では左の「撮影範囲」から離して右の端にそろえる */
      end = left || (!narrow && !below);
    this.text('前の画像', left ? X : X + size, below ? Y - 9 : Y + size + 18, {
      color: '#7fd6ea',
      align: left ? 'left' : 'right',
    });
    this.text('今の画像', end ? ox + size : ox, below ? oy + size + 18 : oy - 9, {
      color: '#ffb375',
      align: end ? 'right' : 'left',
    });
    this.text(
      narrow ? '黒いほど差が小さい' : '重なった部分は黒いほど明るさの差が小さい',
      X + size / 2,
      narrow ? 15 : 26,
      { align: 'center', size: 12.5 },
    );
  }
  /** 斜め上から見た柱の図。差が小さい位置ほど高い */
  private bars(g: CanvasRenderingContext2D, m: Match): void {
    const { bx, by, bs, tx, narrow } = this.L,
      H = narrow ? 56 : 158,
      e = 0.46,
      P = (i: number, j: number, h: number): Move => [bx + (i - j) * bs, by + (i + j) * bs * 0.5 - h],
      quad = (p: readonly Move[], color: string): void => {
        g.fillStyle = color;
        g.beginPath();
        for (const q of p) g.lineTo(...q);
        g.closePath();
        g.fill();
      },
      missed = m.best[0] !== m.real[0] || m.best[1] !== m.real[1],
      top = narrow ? by - 124 : P(-R, -R, H)[1] - 34;
    this.text('ずらした位置ごとの一致度', tx, top, { align: 'center', color: '#e6e8e4', size: 14 });
    if (!narrow) this.text('柱が高いほど差が小さい', tx, top + 20, { align: 'center', size: 12.5 });
    for (let j = -R; j <= R; j++)
      for (let i = -R; i <= R; i++) {
        const q = indexOf(i, j),
          is = ([x, y]: Move): boolean => i === x && j === y,
          here = is(m.at),
          base = [
            [i - e, j - e],
            [i + e, j - e],
            [i + e, j + e],
            [i - e, j + e],
          ] as const;
        if (!m.seen[q]) {
          quad(
            base.map(([x, y]) => P(x, y, 0)),
            here ? '#4a555c' : '#20272c',
          );
          continue;
        }
        const h = Math.max(2, (1 - Math.sqrt(m.gaps[q] / m.worst) * 0.94) * H),
          color = m.found && missed && is(m.real) ? REAL : m.found && is(m.best) ? BEST : here ? HERE : REST,
          side = (a: Move, b: Move): Move[] => [P(...a, 0), P(...b, 0), P(...b, h), P(...a, h)];
        quad(side(base[3], base[2]), shade(color, 0.62));
        quad(side(base[1], base[2]), shade(color, 0.42));
        quad(
          base.map(([x, y]) => P(x, y, h)),
          shade(color, 1),
        );
      }
    const [x1, y1] = P(R + 1.1, 0, 0),
      [x2, y2] = P(0, R + 1.1, 0);
    this.text('右', x1 + 6, y1 + 10, { align: 'center' });
    this.text('下', x2 - 6, y2 + 10, { align: 'center' });
    const got = `検出した動き: ${way(m.best)}`,
      real = `実際の動き: ${way(m.real)}`;
    /* 図の中の文字は読み上げられないので、同じ文を読み上げ用にも出す */
    setText(this.answer, m.found ? (missed ? `${got}。${real}` : got) : '');
    if (!m.found) return;
    const y = narrow ? by + 86 : P(R, R, 0)[1] + 34,
      size = narrow ? 13.5 : 15;
    this.text(got, tx, y, {
      align: 'center',
      color: '#a9ec86',
      size: missed ? size : size + 1,
      weight: 700,
    });
    if (missed) this.text(real, tx, y + 22, { align: 'center', color: '#f0f0ec', size, weight: 700 });
  }
  /** 上から見たマウスと、画像に写る範囲。広い図では、画像の左に名前・マウスの順に縦に並べる */
  private where(g: CanvasRenderingContext2D): void {
    const { cell: c, x: X, y: Y, narrow } = this.L,
      room = X - R * c,
      k = narrow ? 0.92 : Math.min(1.7, (room - 24) / 26);
    if (!narrow && k <= 0.8) return;
    const mx = narrow ? 34 : Math.max(46, room / 2 - 2),
      my = narrow ? Y + (N + R) * c + 65 : 104,
      sy = my + 6 * k,
      q = 2.4 * k,
      [body, lines, wheel] = MOUSE.map((d) => new Path2D(d));
    g.save();
    g.translate(mx, my);
    g.scale(k, k);
    g.fillStyle = '#2b3338';
    g.fill(body);
    g.strokeStyle = '#9aa5ab';
    g.lineWidth = 1.5 / k;
    g.stroke(body);
    g.stroke(lines);
    g.fillStyle = '#9aa5ab';
    g.fill(wheel);
    g.restore();
    if (!narrow) {
      g.strokeStyle = 'rgb(82 196 221 / .7)';
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(mx + q, sy - q);
      g.lineTo(X - 2, Y - 2);
      g.moveTo(mx - q, sy + q);
      g.lineTo(X - 2, Y + N * c);
      g.stroke();
    }
    g.strokeStyle = '#52c4dd';
    g.lineWidth = 1.6;
    g.strokeRect(mx - q, sy - q, 2 * q, 2 * q);
    const align = narrow ? 'left' : 'center',
      x = narrow ? mx + 13 * k + 6 : mx,
      y = narrow ? my - 10 * k : 24;
    this.text('撮影範囲', x, y, { size: 12, align });
    this.text('約 1 mm 四方', x, y + 16, { size: 12, align });
  }

  /* ---------- 操作 ---------- */
  /** 今の画像を (x, y) [画素] へ動かす。表示は小数のまま、比べるのは一番近い整数の位置 */
  private put(m: Match, x: number, y: number): void {
    this.hint.toggleAttribute('data-off', true);
    const vx = clamp(x, -R, R),
      vy = clamp(y, -R, R);
    if (m.put(Math.round(vx), Math.round(vy))) this.pop = 1;
    if (this.drag) [this.x, this.y] = [vx, vy];
    this.wake();
  }
  private listen(): void {
    const { cv } = this;
    cv.addEventListener('pointerdown', (e) => {
      const m = this.match;
      if (!m || m.scanning || this.drag || e.button !== 0 || (e.pointerType === 'touch' && !this.touches(e))) return;
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, at: m.at };
      cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener('pointermove', (e) => {
      const { drag: d, match: m, L } = this;
      if (!d || !m || d.id !== e.pointerId) return;
      this.put(m, d.at[0] + (e.clientX - d.x) / L.cell, d.at[1] + (e.clientY - d.y) / L.cell);
    });
    for (const n of ['pointerup', 'pointercancel'] as const)
      cv.addEventListener(n, (e) => {
        if (this.drag?.id !== e.pointerId) return;
        this.drag = null;
        this.wake();
      });
    /* 指では、画像の上で始めたドラッグだけを受け、ほかではページをスクロールできるようにする */
    cv.addEventListener(
      'touchstart',
      (e) => {
        if (this.touches(e.changedTouches[0])) e.preventDefault();
      },
      { passive: false },
    );
    cv.addEventListener('keydown', (e) => {
      const m = this.match,
        d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!m || !d || m.scanning || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      this.put(m, m.at[0] + d[0], m.at[1] + d[1]);
    });
    this.scanBtn.addEventListener('click', () => {
      const m = this.match;
      if (!m || m.scanning) return;
      this.hint.toggleAttribute('data-off', true);
      this.drag = null;
      if (RM.matches) m.finish();
      else m.scan();
      this.wake();
    });
    $('#mus-next').addEventListener('click', () => {
      this.match?.next();
      this.fresh();
    });
  }
  /** 指を置いた点が、画像を動かせる範囲の中にあるか */
  private touches(p: { readonly clientX: number; readonly clientY: number }): boolean {
    const r = this.cv.getBoundingClientRect(),
      { cell, x: X, y: Y } = this.L,
      x = (p.clientX - r.left - X) / cell,
      y = (p.clientY - r.top - Y) / cell;
    return x > -R && x < N + R && y > -R && y < N + R;
  }
}
