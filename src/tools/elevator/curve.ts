/** 混み具合と待ち時間のグラフ。左右に動かして来る人を変える */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { clamp } from '@lib/num/clamp';
import { latestWorker } from '@lib/ui/latest-worker';
import { cssVars } from '@lib/ui/theme';
import { METHODS, type Method } from './lift';
import { NAME } from './names';
import { PEOPLE } from './params';
import { type Job, measure, Sweep, shortest, type Waits, XS } from './sweep';
import type { Setup } from './world';

/** 図の余白 [px] */
const LEFT = 40;
const RIGHT = 112;
const TOP = 26;
const BOTTOM = 34;
/** 縦の目盛りの上限と間隔 [s] */
const MAX = 120;
const STEP = 30;
const TICKS = [300, 600, 900, 1200, 1500];
/** 線の右に置く名前の、縦の間隔 [px] */
const NAME_GAP = 16;
/** 指で値を変え始めるまでの横の動き [px] */
const DRAG_PX = 8;

/** 短い割り当て方を 1 文にする */
export function verdict(lines: readonly (readonly number[])[]): string {
  const say = (m: readonly Method[]): string =>
      m.length === METHODS.length
        ? 'どれも同じくらい'
        : m.length > 1
          ? `${m.map((k) => `「${NAME[k]}」`).join('と')}の待ち時間が短い`
          : `「${NAME[m[0]]}」の待ち時間が最短`,
    low = say(shortest(lines, 'low')),
    high = say(shortest(lines, 'high'));
  return low === high ? `空いていても混んでいても${low}` : `空いていると${low}\n混むと${high}`;
}

export class Curve {
  private people = 0;
  private setup: Setup | null = null;
  private sweep: Sweep | null = null;
  private lines: number[][] | null = null;
  /** 計算の途中で条件が変わった */
  private stale = false;
  private readonly worker = latestWorker<Waits>({
    spawn: () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
    onReply: (w) => this.reply(w),
    onFail: () => this.next(),
  });

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly tip: HTMLElement,
    /** 来る人を選んだ */
    private readonly pick: (people: number) => void,
  ) {
    new ResizeObserver(() => this.draw()).observe(canvas);
    this.listen();
  }

  /** ビルか人の流れが変わったら計算し直し、来る人だけなら目印を動かす */
  set(s: Setup): void {
    const old = this.setup;
    this.setup = s;
    this.people = s.people;
    this.draw();
    if (old && (['flow', 'cars', 'floors', 'room'] as const).every((k) => old[k] === s[k])) return;
    this.sweep = new Sweep(s);
    this.stale = true;
    this.next();
  }

  private next(): void {
    const job = this.sweep?.job;
    if (!job) return;
    this.worker.request<Job>(
      () => {
        this.stale = false;
        return job;
      },
      (j) => this.reply(measure(j)),
    );
  }
  private reply(w: Waits): void {
    this.worker.settle();
    /* 条件が変わる前に頼んだ計算は捨てる */
    if (!this.stale && this.sweep?.add(w)) {
      this.lines = this.sweep.lines;
      this.draw();
    }
    this.next();
  }

  private listen(): void {
    const { canvas } = this;
    let on = false,
      /** タッチした位置。値を変え始めたら null */
      down: number | null = null;
    const at = (e: PointerEvent): void => {
      const r = canvas.getBoundingClientRect(),
        u = clamp((e.clientX - r.left - LEFT) / (r.width - LEFT - RIGHT), 0, 1),
        v = PEOPLE.min + u * (PEOPLE.max - PEOPLE.min),
        people = Math.round(v / PEOPLE.step) * PEOPLE.step;
      if (people !== this.people) this.pick(people);
    };
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      canvas.setPointerCapture(e.pointerId);
      /* 縦に送る指で値が変わらないよう、指では横に動いたか、動かさずに離したときに変える */
      on = e.pointerType !== 'touch';
      down = on ? null : e.clientX;
      if (on) at(e);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (down !== null && Math.abs(e.clientX - down) >= DRAG_PX) {
        on = true;
        down = null;
      }
      if (on) at(e);
    });
    canvas.addEventListener('pointerup', (e) => {
      if (down !== null) at(e);
      on = false;
      down = null;
    });
    canvas.addEventListener('pointercancel', () => {
      on = false;
      down = null;
    });
  }

  draw(): void {
    const { canvas } = this,
      w = canvas.clientWidth,
      h = canvas.clientHeight,
      g = w ? fitContext(canvas, w, h, pixelRatio(3)) : null;
    if (!g) return;
    const css = cssVars(),
      right = w - RIGHT,
      base = h - BOTTOM,
      X = (v: number): number => LEFT + ((v - PEOPLE.min) / (PEOPLE.max - PEOPLE.min)) * (right - LEFT),
      Y = (v: number): number => TOP + (1 - v / MAX) * (base - TOP),
      sans = `11.5px ${css('--sans')}`;
    g.clearRect(0, 0, w, h);

    /* 目盛り */
    g.font = `500 11.5px ${css('--mono')}`;
    g.lineWidth = 1;
    g.strokeStyle = css('--line');
    g.fillStyle = css('--ink-2');
    g.textAlign = 'right';
    for (let v = 0; v <= MAX; v += STEP) {
      g.beginPath();
      g.moveTo(LEFT, Y(v));
      g.lineTo(right, Y(v));
      g.stroke();
      g.fillText(String(v), LEFT - 7, Y(v) + 4);
    }
    g.textAlign = 'center';
    for (const v of TICKS) g.fillText(String(v), X(v), base + 16);
    g.font = `500 ${sans}`;
    g.textAlign = 'left';
    g.fillText('平均の待ち時間（秒）', 6, 12);
    g.textAlign = 'right';
    g.fillText('1 時間に来る人数', right, h - 4);

    /* いまの混み具合 */
    const x = X(this.people);
    g.strokeStyle = css('--ink');
    g.fillStyle = css('--ink');
    g.setLineDash([4, 3]);
    g.beginPath();
    g.moveTo(x, TOP - 4);
    g.lineTo(x, base);
    g.stroke();
    g.setLineDash([]);
    g.beginPath();
    g.moveTo(x - 6, TOP - 9);
    g.lineTo(x + 6, TOP - 9);
    g.lineTo(x, TOP - 1);
    g.fill();

    if (!this.lines) return;
    g.save();
    g.beginPath();
    g.rect(LEFT, TOP, w - LEFT, base - TOP + 2);
    g.clip();
    g.lineWidth = 2.5;
    g.lineJoin = 'round';
    const ends = this.lines.map((a, i) => {
      g.strokeStyle = css(`--ev-${METHODS[i]}`);
      g.beginPath();
      a.forEach((v, k) => {
        g.lineTo(X(XS[k]), Y(v));
      });
      g.stroke();
      return { m: METHODS[i], y: Math.max(TOP + 6, Y(a[a.length - 1])) };
    });
    g.restore();
    /* 名前は重ならないように縦へずらす */
    ends.sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + NAME_GAP);
    for (let i = ends.length - 1, low = base; i >= 0; i--, low -= NAME_GAP) ends[i].y = Math.min(ends[i].y, low);
    g.textAlign = 'left';
    g.font = `600 ${sans}`;
    for (const { m, y } of ends) {
      g.fillStyle = css(`--ev-${m}`);
      g.fillText(NAME[m], right + 7, y + 4);
    }
    const t = verdict(this.lines);
    if (this.tip.textContent !== t) this.tip.textContent = t;
  }
}
