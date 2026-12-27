/** 信号の切り替わりの図。横が 1 周の時間で、区切りを左右に引いて長さを変える。今の時刻に縦線を出す */
import { clamp } from '@lib/num/clamp';
import { ARROW_MAX, AXIS_NAMES, GREEN_MAX, type TimeKey } from './params';
import type { Road } from './road';
import type { Plan, Stage } from './signal';

type Tone = 'g' | 'y' | 'r' | 'f';
interface Bar {
  t0: number;
  t1: number;
  tone: Tone;
  text?: string;
}
interface Row {
  name: string;
  head?: boolean;
  bars: Bar[];
}
interface Grip {
  key: TimeKey;
  name: string;
  stage: Stage;
  min: number;
  max: number;
}

/** 図の右端の時刻の刻みと、目盛りの間隔 [s] */
const SPAN_STEP = 15;
const TICK = 10;
/** 図の中の文字の、1 字と両端の余白の幅 [px] */
const CHAR = 11;
const PAD = 12;

const el = (cls: string, text = ''): HTMLElement => {
  const e = document.createElement('div');
  e.className = cls;
  e.textContent = text;
  return e;
};

export class Timeline {
  private plan: Plan | null = null;
  private road: Road | null = null;
  private span = SPAN_STEP;
  private readonly rows = el('sig-tr');
  private readonly now = el('sig-now');
  private readonly grips = el('sig-gs');
  private readonly ticks = el('sig-tk');
  private dragging: TimeKey | null = null;

  constructor(
    root: HTMLElement,
    private readonly onChange: (k: TimeKey, v: number) => void,
  ) {
    const over = el('sig-ov');
    this.now.setAttribute('aria-hidden', 'true');
    this.ticks.setAttribute('aria-hidden', 'true');
    over.append(this.now, this.grips);
    root.append(this.rows, this.ticks, over);
    let was = 0;
    new ResizeObserver(() => {
      if (root.clientWidth === was) return;
      was = root.clientWidth;
      this.redraw();
    }).observe(root);
  }

  /** 幅が変わったときに描き直す */
  redraw(): void {
    if (this.plan && this.road) this.set(this.plan, this.road);
  }

  /** 図を描き直す */
  set(plan: Plan, road: Road): void {
    this.plan = plan;
    this.road = road;
    const need = Math.ceil((plan.cycle + 2) / SPAN_STEP) * SPAN_STEP;
    /* 引いている間は縮めない。引いた指と区切りがずれるため */
    this.span = this.dragging ? Math.max(this.span, need) : need;
    this.drawRows();
    this.drawTicks();
    this.drawGrips();
  }

  /** 今の時刻の線を動かす */
  at(clock: number): void {
    this.now.style.left = this.pct(clock);
  }

  private pct(t: number): string {
    return `${((t / this.span) * 100).toFixed(3)}%`;
  }

  private build(): Row[] {
    const { plan, road } = this;
    if (!plan || !road) return [];
    const { cross, axes } = road.layout,
      rows: Row[] = [],
      fill = (list: Bar[]): Bar[] => {
        /* 色のない所を赤で埋める */
        const out: Bar[] = [];
        let t = 0;
        for (const b of [...list].sort((p, q) => p.t0 - q.t0)) {
          if (b.t0 > t) out.push({ t0: t, t1: b.t0, tone: 'r' });
          out.push(b);
          t = b.t1;
        }
        if (t < plan.cycle) out.push({ t0: t, t1: plan.cycle, tone: 'r' });
        return out;
      },
      width = this.rows.clientWidth - this.ticks.offsetLeft - PAD || 1,
      roomOf = (t0: number, t1: number): number => ((t1 - t0) / this.span) * width - PAD,
      /* 入りきる一番長い書き方を選ぶ。どれも入らなければ何も書かない */
      sec = (s: Stage, head = ''): string => {
        const n = String(Math.round(s.t1 - s.t0)),
          room = roomOf(s.t0, s.t1),
          wide = (t: string): number => [...t].reduce((w, c) => w + (/[\d ]/.test(c) ? CHAR * 0.66 : CHAR + 1), 0);
        return [`${head}${n} 秒`, n].find((t) => wide(t) <= room) ?? '';
      };
    for (const a of [0, 1]) {
      const of = plan.stages.filter((s) => s.axis === a),
        arrows = of.filter((s) => s.kind === 'arrow' || s.kind === 'arrowYellow');
      rows.push({
        name: `${AXIS_NAMES[a]}の車`,
        head: a > 0,
        bars: fill(
          of
            .filter((s) => s.kind === 'green' || s.kind === 'yellow' || s.kind === 'arrowYellow')
            .map((s) => ({
              t0: s.t0,
              t1: s.t1,
              tone: s.kind === 'green' ? 'g' : 'y',
              text: s.kind === 'green' ? sec(s, '青 ') : '',
            })),
        ),
      });
      if (axes[a].right)
        rows.push({
          name: '右折矢印',
          bars: fill(
            arrows.filter((s) => s.kind === 'arrow').map((s) => ({ t0: s.t0, t1: s.t1, tone: 'g', text: sec(s) })),
          ),
        });
      if (cross === 'zebra') {
        const g = of[0],
          end = g.t1 - 2,
          flash = end - plan.flash[a];
        rows.push({
          name: '歩行者',
          bars: fill([
            { t0: g.t0, t1: flash, tone: 'g' },
            { t0: flash, t1: end, tone: 'f' },
          ]),
        });
      }
    }
    const w = plan.stages.find((s) => s.kind === 'walk');
    if (w)
      rows.push({
        name: '歩行者',
        head: true,
        bars: fill([
          {
            t0: w.t0,
            t1: w.t1 - plan.flashAll,
            tone: 'g',
            text: roomOf(w.t0, w.t1 - plan.flashAll) > CHAR ? '青' : '',
          },
          { t0: w.t1 - plan.flashAll, t1: w.t1, tone: 'f' },
        ]),
      });
    return rows;
  }

  private drawRows(): void {
    this.rows.replaceChildren(
      ...this.build().map((r) => {
        const row = el(`sig-r${r.head ? ' sig-rh' : ''}`),
          track = el('sig-t');
        for (const b of r.bars) {
          const s = el(`sig-b sig-b-${b.tone}`);
          s.style.left = this.pct(b.t0);
          s.style.width = this.pct(b.t1 - b.t0);
          if (b.text) s.append(el('sig-bt', b.text));
          track.append(s);
        }
        row.append(el('sig-n', r.name), track);
        return row;
      }),
    );
  }

  private drawTicks(): void {
    const { plan, span } = this,
      out: HTMLElement[] = [];
    if (!plan) return;
    const step = span > 150 ? TICK * 3 : span > 90 ? TICK * 2 : TICK;
    for (let t = 0; t < plan.cycle - span * 0.13; t += step) {
      const e = el('sig-ti', String(t));
      e.style.left = this.pct(t);
      out.push(e);
    }
    const end = el('sig-ti sig-te', `1 周 ${Math.round(plan.cycle)} 秒`);
    end.style.left = this.pct(plan.cycle);
    out.push(end);
    this.ticks.replaceChildren(...out);
  }

  private list(): Grip[] {
    const { plan } = this;
    if (!plan) return [];
    return plan.stages.flatMap((stage): Grip[] => {
      const a = stage.axis;
      if (stage.kind === 'green')
        return [
          {
            key: a ? 'green1' : 'green0',
            name: `${AXIS_NAMES[a]}の青`,
            stage,
            min: Math.ceil(plan.min[a]),
            max: GREEN_MAX,
          },
        ];
      if (stage.kind === 'arrow')
        return [{ key: a ? 'arrow1' : 'arrow0', name: `${AXIS_NAMES[a]}の右折矢印`, stage, min: 1, max: ARROW_MAX }];
      if (stage.kind === 'walk')
        return [{ key: 'walk', name: '歩行者の青', stage, min: Math.ceil(plan.minWalk), max: 90 }];
      return [];
    });
  }

  private drawGrips(): void {
    const list = this.list();
    for (const old of [...this.grips.children] as HTMLElement[])
      if (!list.some((g) => g.key === old.dataset.k)) old.remove();
    for (const g of list) {
      let b = this.grips.querySelector<HTMLElement>(`[data-k="${g.key}"]`);
      if (!b) {
        b = this.grip(g.key);
        this.grips.append(b);
      }
      const v = Math.round(g.stage.t1 - g.stage.t0);
      b.style.left = this.pct(g.stage.t1);
      b.setAttribute('aria-label', g.name);
      b.setAttribute('aria-valuemin', String(g.min));
      b.setAttribute('aria-valuemax', String(g.max));
      b.setAttribute('aria-valuenow', String(v));
      b.setAttribute('aria-valuetext', `${v} 秒`);
    }
  }

  private grip(key: TimeKey): HTMLElement {
    const b = document.createElement('div'),
      find = (): Grip | undefined => this.list().find((g) => g.key === key),
      put = (v: number): void => {
        const g = find();
        if (!g) return;
        const next = clamp(Math.round(v), g.min, g.max);
        if (next !== Math.round(g.stage.t1 - g.stage.t0)) this.onChange(key, next);
      };
    let from = { x: 0, v: 0, px: 1 };
    b.className = 'sig-g';
    b.dataset.k = key;
    b.tabIndex = 0;
    b.setAttribute('role', 'slider');
    b.append(document.createElement('i'));
    b.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      e.preventDefault();
      b.focus({ preventScroll: true });
      b.setPointerCapture(e.pointerId);
      const g = find();
      if (!g) return;
      from = { x: e.clientX, v: g.stage.t1 - g.stage.t0, px: this.grips.clientWidth / this.span };
      this.dragging = key;
      b.classList.add('sig-on');
    });
    b.addEventListener('pointermove', (e) => {
      if (this.dragging !== key) return;
      /* 引いている間に図の幅が広がっても値が飛ばないように、押した位置からの移動量で決める */
      put(from.v + (e.clientX - from.x) / from.px);
    });
    for (const t of ['pointerup', 'pointercancel'] as const)
      b.addEventListener(t, () => {
        if (this.dragging !== key) return;
        this.dragging = null;
        b.classList.remove('sig-on');
        this.redraw();
      });
    b.addEventListener('keydown', (e) => {
      const g = find(),
        d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -5, PageUp: 5 }[e.key];
      if (!g || d === undefined) return;
      e.preventDefault();
      put(g.stage.t1 - g.stage.t0 + d);
    });
    return b;
  }
}
