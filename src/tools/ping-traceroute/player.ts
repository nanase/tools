/** コマンド 1 回ぶんのパケットを、見せる時間の並びに置いて再生する */
import { $, setText } from '@lib/ui/dom';
import { StepClock } from '@lib/ui/step-player';
import { type Probe, SEA, type Step, type Tool, TRIES } from './core';

/** 見せる区間。step がなければ、着いた所で待つ */
export interface Span {
  t0: number;
  t1: number;
  step: Step | null;
}
export interface Show {
  p: Probe;
  /** 何個目か（0 から） */
  k: number;
  /** 組の初め。ping は 1 個ずつ、traceroute は同じ TTL の 3 個で 1 組 */
  head: boolean;
  t0: number;
  /** 応答が届くか、消えた時刻 */
  t1: number;
  /** 結果がターミナルに出る時刻（応答がなければ、待つ分だけ遅い） */
  tr: number;
  spans: Span[];
}

/** 同じ TTL の 3 個を続けて送る間隔 [s] */
const GAP = 0.3;
/** 結果を読めるように、次の組を送るまで置く間 [s] */
const REST: Record<Tool, number> = { ping: 1, trace: 0.5 };
/** 消えた所の絵と説明を見せる時間 [s]。過ぎたら、応答なしの結果をターミナルに出す */
export const GONE = 1.2;
/** ルーティングループで行き来を繰り返す区間は、この数を超えたら早送りする */
export const FAST = 13;
/** 1 区間を見せる時間 [s]。海底ケーブルは実際の時間に合わせて長くする */
function moveSec(tool: Tool, s: Step, n: number, k: number): number {
  if (n > FAST && s.m === 'req') return 0.045;
  const trace = tool === 'trace',
    sea = Math.min(s.a, s.b) === SEA ? 0.5 + (s.t1 - s.t0) * 0.006 : 0;
  if (s.m !== 'req') return (trace ? 0.16 : 0.28) + sea;
  if (trace) return (n ? 0.17 : 0.75) + sea;
  /* 1 個目の ping だけ、ルータごとの説明を読める速さにする */
  return (k ? 0.26 : 0.95) + sea;
}

/** 着いた所で待つ時間 [s]。ms は実際の時間 */
const waitSec = (tool: Tool, ms: number): number => (tool === 'trace' ? 0.85 : 1) + ms * 0.02;

export function plan(tool: Tool, ps: readonly Probe[]): Show[] {
  const out: Show[] = [];
  let start = 0.5,
    end = 0;
  ps.forEach((p, k) => {
    const head = tool === 'ping' || k % TRIES === 0;
    if (k) start = head ? end + REST[tool] : start + GAP;
    if (head) end = start;
    let t = start,
      waited = false;
    const spans: Span[] = [],
      add = (d: number, step: Step | null): void => {
        spans.push({ t0: t, t1: t + d, step });
        t += d;
      };
    p.steps.forEach((s, n) => {
      if (!waited && s.m !== 'req') {
        waited = true;
        add(waitSec(tool, p.wait[1] - p.wait[0]), null);
      }
      add(moveSec(tool, s, n, k) * (s.cut ?? 1), s);
    });
    const tr = p.rtt === null ? t + GONE : t;
    out.push({ p, k, head, t0: start, t1: t, tr, spans });
    end = Math.max(end, tr);
  });
  return out;
}
export const spanAt = (s: Show, t: number): Span | undefined => s.spans.find((g) => t >= g.t0 && t < g.t1);

export interface Progress {
  sent: number;
  /** 結果の出たパケット。前のパケットの結果が出るまでは数えない */
  done: number;
  all: boolean;
}
export function progress(shows: readonly Show[], t: number): Progress {
  let sent = 0,
    done = 0;
  for (const s of shows) if (s.t0 <= t) sent++;
  while (done < shows.length && shows[done].tr <= t) done++;
  return { sent, done, all: done === shows.length };
}

/**
 * 再生のバーと時計。バーは時刻で動かし、数字だけパケットの数で出すので、
 * 手数で動かす lib/ui/step-player.ts の bindStepTransport は使わず、時計だけを使う
 */
export class Player {
  shows: Show[] = [];
  t = 0;
  total = 1;
  readonly clock: StepClock;
  constructor(private readonly draw: () => void) {
    this.clock = new StepClock({
      frame: (dt) => {
        this.t = Math.min(this.total, this.t + dt);
        this.clock.dirty = true;
        if (this.t >= this.total) this.clock.set(false);
      },
      draw: () => {
        this.sync();
        this.draw();
      },
      maxDt: 0.05,
    });
    const pp = $('#tp-pp'),
      trk = $('#tp-trk');
    this.clock.watch((on) => {
      pp.classList.toggle('on', on);
      pp.title = on ? '一時停止' : '再生';
      pp.setAttribute('aria-label', pp.title);
    });
    pp.addEventListener('click', () => {
      if (this.clock.playing) return this.clock.set(false);
      if (this.t >= this.total) this.t = 0;
      this.clock.set(true);
    });
    $('#tp-home').addEventListener('click', () => this.seek(0));
    $('#tp-back').addEventListener('click', () => {
      /* 再生中に続けて押しても前へ戻れるよう、始まったばかりの組は飛ばす */
      const s = this.shows.filter((x) => x.head && x.t0 < this.t - 0.6);
      this.seek(s.length ? s[s.length - 1].t0 : 0);
    });
    $('#tp-step').addEventListener('click', () => {
      const s = this.shows.find((x) => x.head && x.t0 > this.t + 0.01);
      this.seek(s ? s.t0 : this.total);
    });
    const at = (e: PointerEvent): void => {
      const r = trk.getBoundingClientRect();
      this.seek(((e.clientX - r.left) / Math.max(1, r.width)) * this.total);
    };
    trk.addEventListener('pointerdown', (e) => {
      trk.setPointerCapture(e.pointerId);
      this.clock.set(false);
      at(e);
    });
    trk.addEventListener('pointermove', (e) => {
      if (trk.hasPointerCapture(e.pointerId)) at(e);
    });
    trk.addEventListener('keydown', (e) => {
      const d = {
        ArrowLeft: -0.2,
        ArrowDown: -0.2,
        ArrowRight: 0.2,
        ArrowUp: 0.2,
        PageDown: -2,
        PageUp: 2,
        Home: Number.NEGATIVE_INFINITY,
        End: Number.POSITIVE_INFINITY,
      }[e.key];
      if (d === undefined) return;
      e.preventDefault();
      this.clock.set(false);
      this.seek(this.t + d);
    });
  }
  /** 新しい並びにする。play なら初めから再生し、そうでなければ結果の出そろった所で止めておく */
  load(s: Show[], play: boolean): void {
    this.shows = s;
    this.total = Math.max(...s.map((x) => x.tr)) + 0.4;
    this.t = play ? 0 : this.total;
    this.clock.set(play);
    this.clock.paint();
  }
  seek(t: number): void {
    this.t = Math.max(0, Math.min(this.total, t));
    this.clock.paint();
  }
  /** k 個目を送る所から再生する */
  replay(k: number): void {
    this.seek(this.shows[k].t0);
    this.clock.set(true);
  }
  get progress(): Progress {
    return progress(this.shows, this.t);
  }
  private sync(): void {
    const f = `${((this.t / this.total) * 100).toFixed(2)}%`,
      n = String(this.shows.length),
      { sent } = this.progress,
      trk = $('#tp-trk');
    $('#tp-fill').style.width = f;
    $('#tp-th').style.left = f;
    setText('#tp-a', String(sent));
    setText('#tp-b', n);
    trk.setAttribute('aria-valuemax', n);
    trk.setAttribute('aria-valuenow', String(sent));
    trk.setAttribute('aria-valuetext', `${sent} / ${n} 個`);
  }
}
