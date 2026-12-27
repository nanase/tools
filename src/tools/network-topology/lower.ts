/** ページの下部の 3 つのパネル。エッジ数と消失率、条件を変えたときの消失率、送信元と宛先の組 */
import { Choice } from '@lib/ui/choice';
import { $, setHtml } from '@lib/ui/dom';
import { onThemeChange } from '@lib/ui/theme';
import { AXES, axisText, curveSvg, curveX, pct, pct1, type Series, scatterSvg } from './charts';
import { type Axis, pack, type Reply, type Runner } from './jobs';
import { type Cell, even, Matrix, type Metric, scaleMax, worst } from './matrix';
import type { Net } from './net';
import { nameOf, type PresetId, preset, SAME20 } from './presets';
import { type Cond, DEF, type Forced, type PairStats, type Stats } from './sim';

/** 今のグラフと、その成績 */
export interface Current {
  net: Net;
  /** 用意したグラフのままなら、その id。編集した後は null */
  id: PresetId | null;
  forced: Forced;
  mine: Stats | null;
}
export interface Host {
  c: Cond;
  runner: Runner;
  current(): Current;
  load(id: PresetId): void;
  setCond(k: Axis, v: number): void;
  resetCond(): void;
  /** 組の表で指している組を図に出す */
  showPair(cell: Cell | null): void;
}
export type Point = { m: number; loss: number };

/** 条件のグラフで参考に出すグラフと、流すパケットの数 */
const REFS: PresetId[] = ['star', 'desargues', 'complete'];
const REF_PACKETS = 100_000;
const PACKETS = 200_000;
const CURVE_PACKETS = 100_000;
const PAIR_PACKETS = 1_000_000;
/** これより小さい消失率の差は計算の誤差とみなす [ポイント]。20 万個のとき、種による標準偏差は 0.2 ポイントまで */
const NOISE = 0.25;
/** 続けて変えたとき、最後の変更からこれだけ待って計算する [ms] */
const WAIT_MS = 160;

const b = (s: string | number): string => `<b>${s}</b>`;

export class Lower {
  /** 編集で通ってきた点。条件やグラフを替えると空にする */
  trail: Point[] = [];
  /** 20 ノードのグラフの成績と、その条件。busy は計算中の条件 */
  private ranks: { id: PresetId; stats: Stats }[] = [];
  private rankKey = '';
  private rankBusy = '';
  private mine = new Map<number, number>();
  /** 参考の線。条件ごとに覚えておく */
  private readonly refs = new Map<string, Map<PresetId, Map<number, number>>>();
  private refKey = '';
  private hot: number | null = null;
  private pairs: PairStats | null = null;
  private pairMax = 1;
  private cell: Cell | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private frame = 0;
  private readonly scatter = $('#nt-sc');
  private readonly curve = $('#nt-cv');
  private readonly matrix = new Matrix($<HTMLCanvasElement>('#nt-mx'));
  private readonly axis: Choice<Axis>;
  private readonly metric: Choice<Metric>;

  constructor(private readonly host: Host) {
    this.axis = new Choice<Axis>($('#nt-ax'), () => {
      this.hot = null;
      this.runCurves();
      this.drawCurve();
    });
    this.metric = new Choice<Metric>($('#nt-mm'), () => this.drawMatrix());
    this.bindScatter();
    this.bindCurve();
    this.bindMatrix();
    new ResizeObserver(() => {
      this.drawScatter();
      this.drawCurve();
      this.drawMatrix();
    }).observe($('#nt-lo'));
    onThemeChange(() => this.drawMatrix());
  }

  /** 今のグラフの成績が出た */
  update(): void {
    const { mine, forced } = this.host.current();
    if (!mine) return;
    const last = this.trail.at(-1);
    if (!forced.n.length && !forced.e.length && (last?.m !== mine.m || last.loss !== mine.loss))
      this.trail.push({ m: mine.m, loss: mine.loss });
    this.point(null);
    this.drawScatter();
    this.drawCurve();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.calc(), WAIT_MS);
  }

  /** 別のグラフに替わった。前のグラフの組の表は消す */
  renew(): void {
    this.trail = [];
    this.halt();
    this.mine = new Map();
    this.pairs = null;
    this.matrix.clear();
    this.point(null);
    setHtml('#nt-mxs', '計算中…');
  }

  /** グラフか条件が変わった。前の計算を止め、答えを混ぜない */
  halt(): void {
    clearTimeout(this.timer);
    this.host.runner.stop('pair');
    this.host.runner.stop('curve');
  }

  private calc(): void {
    const { c, runner } = this.host,
      { net, forced } = this.host.current();
    runner.run('pair', { job: 'pair', nets: [pack(net)], c: { ...c }, packets: PAIR_PACKETS, forced }, (r) => {
      if (r.job !== 'pair' || r.n !== this.host.current().net.n) return;
      this.pairs = r.pair;
      this.drawMatrix();
    });
    this.runCurves();
    this.runRanks();
  }

  /* ---------- エッジ数と消失率 ---------- */
  /** 消失率が同じになる条件をまとめるキー */
  private condKey(): string {
    return JSON.stringify({ ...this.host.c, rate: 0 });
  }
  /** 20 ノードのグラフの成績が、今の条件のものか */
  private get fresh(): boolean {
    return this.rankKey === this.condKey();
  }

  private runRanks(): void {
    const { c, runner } = this.host,
      key = this.condKey();
    if (this.fresh) {
      runner.stop('ranks');
      this.rankBusy = '';
      return;
    }
    if (key === this.rankBusy) return;
    this.rankBusy = key;
    const out: typeof this.ranks = [];
    const nets = SAME20.map((id) => pack(preset(id), id));
    runner.run('ranks', { job: 'stats', nets, c: { ...c }, packets: PACKETS }, (r) => {
      if (r.job !== 'stats') return;
      out.push({ id: r.id as PresetId, stats: r.stats });
      if (out.length < SAME20.length) return;
      this.ranks = out;
      this.rankKey = key;
      this.rankBusy = '';
      this.drawScatter();
      this.drawCurve();
    });
  }

  private drawScatter(): void {
    const { net, id, mine } = this.host.current(),
      w = this.scatter.clientWidth;
    if (!mine || !w) return;
    const same = net.n === 20,
      name = (id ? nameOf(id) : '編集中') + (same ? '' : `（${net.n} ノード）`),
      focused = this.scatter.contains(document.activeElement);
    this.scatter.innerHTML = scatterSvg(
      w,
      [
        ...this.ranks
          .filter((r) => r.id !== id)
          .map((r) => ({ id: r.id, name: nameOf(r.id), m: r.stats.m, loss: r.stats.loss })),
        { id: '', name, m: mine.m, loss: mine.loss, me: true, other: !same },
      ],
      same ? this.trail : [],
    );
    if (focused) this.scatter.querySelector<SVGElement>('.nt-me')?.focus({ preventScroll: true });
    /* 前の条件のままの点は薄くして、今の値と比べさせない */
    this.scatter.classList.toggle('nt-old', !this.fresh);
    setHtml('#nt-goal', this.goal());
  }

  /** 同じ本数以下で最も消失率の低いグラフとの差 */
  private goal(): string {
    const { net, id, mine, forced } = this.host.current();
    if (!mine) return '';
    if (net.n !== 20) return '20 ノードのグラフどうしで比較';
    if (forced.n.length || forced.e.length) return '手動で故障させている間は比較なし';
    if (!this.fresh) return '計算中…';
    const best = this.ranks
      .filter((r) => r.id !== id && r.stats.m <= mine.m)
      .sort((x, y) => x.stats.loss - y.stats.loss)[0];
    if (!best) return `${b(mine.m)} 本以下のグラフがほかになし`;
    const gap = pct1(mine.loss) - pct1(best.stats.loss);
    return gap < NOISE
      ? `${b(mine.m)} 本以下のグラフの中で消失率が最も低い水準`
      : `${nameOf(best.id)}（${best.stats.m} 本）の ${b(`${pct(best.stats.loss)}%`)} まであと ${b(gap.toFixed(1))} ポイント`;
  }

  private bindScatter(): void {
    const open = (t: EventTarget | null): boolean => {
      const id = (t as Element | null)?.closest<SVGElement>('.nt-pt[data-id]')?.dataset.id;
      if (id) this.host.load(id as PresetId);
      return !!id;
    };
    this.scatter.addEventListener('click', (e) => open(e.target));
    this.scatter.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && open(e.target)) e.preventDefault();
    });
  }

  /* ---------- 条件を変えたときの消失率 ---------- */
  /** 参考の線が同じになる条件をまとめるキー */
  private curveKey(): string {
    const ax = this.axis.value;
    return JSON.stringify({ ...this.host.c, rate: 0, [ax]: 0, ax });
  }

  private runCurves(): void {
    const { runner } = this.host,
      { net, forced } = this.host.current(),
      axis = this.axis.value,
      { xs } = AXES[axis],
      c = { ...this.host.c },
      mine = new Map<number, number>();
    this.mine = mine;
    runner.run('curve', { job: 'curve', nets: [pack(net)], c, packets: CURVE_PACKETS, forced, axis, xs }, (r) => {
      if (r.job !== 'curve') return;
      mine.set(r.x, r.loss);
      this.laterCurve();
    });
    /* 参考の線は条件だけで決まるので、別に計算して、グラフの編集では打ち切らない */
    const key = this.curveKey(),
      old = this.refs.get(key);
    if (key === this.refKey || (old && REFS.every((id) => old.get(id)?.size === xs.length))) return;
    this.refKey = key;
    const got = new Map(REFS.map((id) => [id, new Map<number, number>()]));
    this.refs.set(key, got);
    const nets = REFS.map((id) => pack(preset(id), id));
    runner.run('refs', { job: 'curve', nets, c, packets: REF_PACKETS, axis, xs }, (r: Reply) => {
      if (r.job !== 'curve') return;
      got.get(r.id as PresetId)?.set(r.x, r.loss);
      this.laterCurve();
    });
  }

  private laterCurve(): void {
    this.frame ||= requestAnimationFrame(() => {
      this.frame = 0;
      this.drawCurve();
    });
  }

  private drawCurve(): void {
    const { c } = this.host,
      { id, mine } = this.host.current(),
      w = this.curve.clientWidth,
      ax = this.axis.value;
    if (!mine || !w) return;
    const refs = this.refs.get(this.curveKey());
    /* 今の条件の点は、ほかの場所に出している値にそろえる */
    const at = (p: ReadonlyMap<number, number> | undefined, now: number | undefined): Map<number, number> => {
      const q = new Map(p);
      return now === undefined || !q.size ? q : q.set(c[ax], now);
    };
    const rank = (r: PresetId): number | undefined =>
      this.fresh ? this.ranks.find((x) => x.id === r)?.stats.loss : undefined;
    const me: Series = { name: id ? nameOf(id) : '編集中', p: at(this.mine, mine.loss), me: true },
      series: Series[] = [
        ...REFS.map((r, kind) => ({ id: r, name: nameOf(r), p: at(refs?.get(r), rank(r)), kind })).filter(
          (r) => r.id !== id,
        ),
        me,
      ];
    this.curve.innerHTML = curveSvg(w, ax, series, { x: c[ax], loss: mine.loss }, this.hot);
    const { short, xs } = AXES[ax],
      now = `${short} ${axisText(ax, c[ax])}、消失率 ${pct(mine.loss)}%`;
    this.curve.setAttribute('aria-valuemax', String(xs.length - 1));
    this.curve.setAttribute('aria-valuenow', String(xs.findLastIndex((x) => x <= c[ax])));
    this.curve.setAttribute('aria-valuetext', now);
    const { hot } = this;
    if (hot !== null && me.p.has(hot)) {
      const say = (q: Series): string => (q.p.has(hot) ? `<span>${q.name} ${b(pct(q.p.get(hot) ?? 0))}</span>` : '');
      setHtml(
        '#nt-cvs',
        `<span>${short} ${b(axisText(ax, hot))}</span>${[me, ...series.slice(0, -1)].map(say).join('')}`,
      );
    } else
      setHtml('#nt-cvs', `<span>現在は ${short} ${b(axisText(ax, c[ax]))}</span><span>図を押すと条件を変更</span>`);
    this.syncReset();
  }

  /** 「条件のリセット」は、初めの条件と違うときだけ押せる */
  syncReset(): void {
    const { c } = this.host;
    $<HTMLButtonElement>('#nt-ini').disabled = (Object.keys(DEF) as (keyof Cond)[]).every((k) => DEF[k] === c[k]);
  }

  private bindCurve(): void {
    const el = this.curve;
    const near = (e: MouseEvent): number => {
      const ax = this.axis.value,
        X = curveX(el.clientWidth, ax),
        x = e.clientX - el.getBoundingClientRect().left;
      return AXES[ax].xs.reduce((p, q) => (Math.abs(X(q) - x) < Math.abs(X(p) - x) ? q : p));
    };
    const point = (v: number | null): void => {
      if (v === this.hot) return;
      this.hot = v;
      this.drawCurve();
    };
    const set = (v: number | undefined): void => {
      const ax = this.axis.value;
      if (v !== undefined && v !== this.host.c[ax]) this.host.setCond(ax, v);
    };
    el.addEventListener('pointermove', (e) => point(near(e)));
    el.addEventListener('pointerleave', () => point(null));
    el.addEventListener('click', (e) => set(near(e)));
    el.addEventListener('keydown', (e) => {
      const { xs } = AXES[this.axis.value],
        v = this.host.c[this.axis.value];
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') set(xs.find((x) => x > v));
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') set(xs.findLast((x) => x < v));
      else if (e.key === 'Home') set(xs[0]);
      else if (e.key === 'End') set(xs.at(-1));
      else return;
      e.preventDefault();
    });
    $('#nt-ini').addEventListener('click', () => this.host.resetCond());
  }

  /* ---------- 送信元と宛先の組 ---------- */
  private drawMatrix(): void {
    const { pairs } = this,
      { n } = this.host.current().net,
      metric = this.metric.value;
    if (!pairs) return;
    this.pairMax = scaleMax(pairs, metric);
    this.matrix.draw(pairs, n, metric, this.pairMax, this.cell);
    const hop = metric === 'hop';
    setHtml('#nt-mxn', hop ? '平均ホップ数' : '消失率');
    setHtml('#nt-mx1', hop ? String(this.pairMax) : `${Math.round(this.pairMax * 100)}%`);
    $('#nt-mxg').style.background = this.matrix.gradient();
    this.sayPair(pairs, n);
  }

  private sayPair(p: PairStats, n: number): void {
    if (!this.cell) {
      const w = worst(p, n),
        sum = (a: Float64Array): number => a.reduce((x, y) => x + y, 0);
      setHtml(
        '#nt-mxs',
        even(p, n, w.loss)
          ? `<span>大半の組で消失率はほぼ同じ</span><span>平均 ${b(`${pct(1 - sum(p.ok) / sum(p.sent))}%`)}</span>`
          : `<span>最も届きにくい組は ${b(w.cell[0])} から ${b(w.cell[1])} へ</span><span>消失率 ${b(`${pct(w.loss)}%`)}</span>`,
      );
      return;
    }
    const [s, d] = this.cell,
      i = s * n + d,
      loss = p.sent[i] ? `${pct(1 - p.ok[i] / p.sent[i])}%` : '—',
      hops = p.ok[i] ? (p.hops[i] / p.ok[i]).toFixed(1) : '—';
    setHtml(
      '#nt-mxs',
      `<span>${b(s)} から ${b(d)} へ</span><span>消失率 ${b(loss)}</span><span>平均 ${b(hops)} ホップ</span>`,
    );
  }

  private point(cell: Cell | null): void {
    if (String(cell) === String(this.cell)) return;
    this.cell = cell;
    this.host.showPair(cell);
    this.drawMatrix();
  }

  private bindMatrix(): void {
    const { cv } = this.matrix;
    cv.addEventListener('pointermove', (e) => this.pairs && this.point(this.matrix.at(e)));
    cv.addEventListener('click', (e) => this.pairs && this.point(this.matrix.at(e)));
    /* 指では、放した後も選んだ組を残す */
    cv.addEventListener('pointerleave', (e) => e.pointerType === 'mouse' && this.point(null));
    cv.addEventListener('blur', () => this.point(null));
    cv.addEventListener('keydown', (e) => {
      const go = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] }[e.key],
        { n } = this.host.current().net;
      if (!go || !this.pairs) return;
      e.preventDefault();
      let [s, d] = this.cell ?? [0, 0];
      /* 送信元と宛先が同じマスは飛ばす */
      do {
        s = (s + go[0] + n) % n;
        d = (d + go[1] + n) % n;
      } while (s === d);
      this.point([s, d]);
    });
  }
}
