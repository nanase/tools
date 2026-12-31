/**
 * シリアル通信のページ（I2C・SPI など）の再生の部品。設定が変わるたびに 1 回の通信を模擬し、その記録を再生位置に合わせて描く。
 * 開いた直後から再生し（start() の前に playing を false にすると、止めて開く）、終わりで少し止まってから先頭へ戻る。
 * hooks の once を付けると、終わりで止まったままにする。playTo() は、ある時刻から別の時刻までを再生して止まる。
 * 再生バー（#tp-pp・#tp-home・#tp-back・#tp-step・#tp-trk と、#tp-fill・#tp-th・#tp-a・#tp-b・#tp-t の表示）の配線と、
 * 模擬の取りまとめ・時計を担当する。模擬・結果の表示・図の描き方はページが hooks で渡す。
 * 手順を 1 つずつ進める再生（lib/ui/step-player.ts・StepTransport.astro）とは別物で、こちらは連続した時間を動く。
 * 再生バーのマークアップは、手順の再生の部品と id を合わせて各ページが持つ
 */

import { clampLoWins } from '../num/clamp';
import { $, setText as txt } from '../ui/dom';
import { frameLoop } from '../ui/frame-loop';
import { RM } from '../ui/motion';
import { onThemeChange } from '../ui/theme';

/** 終わりで止まる時間 [s] */
const HOLD = 1.6;

/** 模擬の結果のうち、再生が使うもの。時刻の単位は、秒のほかでもページの中でそろっていればよい */
export interface BusSim {
  /** 通信の全長 [s] */
  dur: number;
  /** 1 クロックの時間 [s] */
  T: number;
}

export interface BusPlayerHooks<S extends BusSim> {
  /** ページの root。色を読み直す・大きさを見張る相手 */
  root: Element;
  /** 状態の文字（#i2-st など）と LED（#i2-led など）の selector */
  status: { text: string; led: string };
  /** 再生速度の初めの値（1 クロックの時間に対する倍率 / 秒） */
  rate: number;
  /** 今の設定から 1 回の通信を模擬する。設定が変わった同じフレームの分をまとめて 1 回だけ呼ぶ */
  simulate(): S;
  /** 前後のボタンが止まる時刻（昇順） */
  stops(s: S): number[];
  /** 模擬のたびに、結果の表示などを更新する。pt は先頭へ戻した後の位置 */
  show(s: S): void;
  /** 再生バーの「今のクロック / 全クロック」。stops は stops(s) の値 */
  clocks(s: S, pt: number, stops: number[]): [number, number];
  /** 再生バーの時刻の表記 */
  fmtT(t: number): string;
  /** 図を描く。再生バーの表示はこの後に player が更新する */
  draw(s: S, pt: number): void;
  /** テーマの色を読み直す */
  readCols(root: Element): void;
  /** 終わりで再生を止め、先頭へ戻らない。「最初へ」のボタンでも再生を止める */
  once?: boolean;
  /**
   * 前後のボタンで再生する範囲 [始まり, 終わり]。dir は次なら 1、前なら −1。同じ時刻なら、再生せずにそこへ移る。
   * 省くと、stops の前後の時刻へ移る。null を返すと何もしない
   */
  range?(s: S, pt: number, dir: 1 | -1): readonly [number, number] | null;
  /**
   * 時刻 pt での再生速度。区間によって速さを変えるページが渡し、rate の代わりに使う。速さは stops の時刻でだけ変わるものとし、
   * 1 コマの間に stops をまたぐときは、残りの時間を次の区間の速さで進める
   */
  rateAt?(s: S, pt: number): number;
}

export class BusPlayer<S extends BusSim> {
  sim: S | null = null;
  /** 今の位置 [s] */
  pt = 0;
  playing = !RM.matches;
  /** 終わりで止まっている残りの時間 [s] */
  hold = 0;
  rate: number;
  /** 前後のボタンで止まる時刻 */
  stops: number[] = [];
  dirty = true;
  /** 再生を止める時刻。null なら終わりまで再生する */
  private until: number | null = null;
  private queued = false;
  private readonly pp = $<HTMLButtonElement>('#tp-pp');
  private readonly trk = $('#tp-trk');

  constructor(private readonly h: BusPlayerHooks<S>) {
    this.rate = h.rate;
  }

  /** 設定が変わったら呼ぶ。同じフレームの変更をまとめて 1 回だけ模擬する */
  recompute(): void {
    if (this.queued) return;
    this.queued = true;
    queueMicrotask(() => {
      this.queued = false;
      const s = this.h.simulate();
      this.sim = s;
      this.stops = this.h.stops(s);
      if (this.pt > s.dur) {
        this.pt = 0;
        this.hold = 0;
      }
      this.h.show(s);
      this.dirty = true;
    });
  }

  /** 位置を動かす。終わりの停止は解く */
  seek(t: number): void {
    if (!this.sim) return;
    this.pt = clampLoWins(t, 0, this.sim.dur);
    this.hold = 0;
    this.dirty = true;
  }

  /** playTo() の範囲を再生しているか */
  get partial(): boolean {
    return this.playing && this.until !== null;
  }

  /** 再生を止める */
  pause(): void {
    this.until = null;
    if (!this.playing) return;
    this.playing = false;
    this.syncPlay();
  }

  /** from から to まで再生して止まる。動きを減らす設定では、再生せずに to へ移る */
  playTo(from: number, to: number): void {
    if (!this.sim) return;
    if (RM.matches || to <= from) {
      this.pause();
      this.seek(to);
      return;
    }
    this.seek(from);
    this.until = clampLoWins(to, 0, this.sim.dur);
    this.playing = true;
    this.syncPlay();
  }

  /** 前後のボタン */
  private move(dir: 1 | -1): void {
    const { sim, stops } = this;
    if (sim && this.h.range) {
      const r = this.h.range(sim, this.pt, dir);
      if (r) this.playTo(r[0], r[1]);
      return;
    }
    this.pause();
    if (dir > 0) this.seek(stops.find((t) => t > this.pt + 1e-12) ?? sim?.dur ?? 0);
    else this.seek(stops.filter((t) => t < this.pt - 1e-12).at(-1) ?? 0);
  }

  /** 図の上を押す・なぞると、at(clientX) の時刻へ動く */
  dragOn(el: HTMLElement, at: (x: number) => number): void {
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      this.seek(at(e.clientX));
      const move = (m: PointerEvent) => this.seek(at(m.clientX));
      const up = () => {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
      };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    });
  }

  /** 再生バーとテーマ・大きさの見張りをつなぎ、時計を回し始める。ページの入力を作り終えてから呼ぶ */
  start(): void {
    const { pp, trk } = this;
    pp.addEventListener('click', () => {
      this.until = null;
      this.playing = !this.playing;
      if (this.playing && this.sim && this.pt >= this.sim.dur) this.seek(0);
      this.syncPlay();
    });
    $('#tp-home').addEventListener('click', () => {
      if (this.h.once) this.pause();
      this.seek(0);
    });
    $('#tp-back').addEventListener('click', () => this.move(-1));
    $('#tp-step').addEventListener('click', () => this.move(1));
    this.dragOn(trk, (x) => {
      const r = trk.getBoundingClientRect();
      return clampLoWins((x - r.left) / r.width, 0, 1) * (this.sim?.dur ?? 0);
    });
    trk.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d || !this.sim) return;
      e.preventDefault();
      $<HTMLButtonElement>(d > 0 ? '#tp-step' : '#tp-back').click();
    });
    onThemeChange(() => this.recolor());
    new ResizeObserver(() => {
      this.dirty = true;
    }).observe(this.h.root);
    this.recolor();
    this.syncPlay();
    this.recompute();
    frameLoop((dt) => this.step(dt), { maxDt: 0.1 }).start();
  }

  private recolor(): void {
    this.h.readCols(this.h.root);
    this.dirty = true;
  }

  private syncPlay(): void {
    const { pp } = this;
    pp.classList.toggle('on', this.playing);
    const l = this.playing ? '一時停止' : '再生';
    pp.title = l;
    pp.setAttribute('aria-label', l);
    this.syncStatus();
  }

  /** 状態の文字と LED。再生・一時停止のボタンを押した直後にも、描き直しを待たずに合わせる */
  private syncStatus(): void {
    const { text, led } = this.h.status;
    txt(text, this.playing ? (this.hold > 0 ? '完了' : '再生中') : '一時停止中');
    $(led).className = `led${this.playing ? (this.hold > 0 ? ' half' : ' on') : ''}`;
  }

  private syncTransport(s: S): void {
    const u = s.dur ? this.pt / s.dur : 0,
      pc = `${(u * 100).toFixed(2)}%`;
    $('#tp-fill').style.width = pc;
    $('#tp-th').style.left = pc;
    this.trk.setAttribute('aria-valuenow', String(Math.round(u * 100)));
    const [a, b] = this.h.clocks(s, this.pt, this.stops);
    txt('#tp-a', String(a));
    txt('#tp-b', String(b));
    txt('#tp-t', `${this.h.fmtT(this.pt)} / ${this.h.fmtT(s.dur)}`);
    this.syncStatus();
  }

  /** dt 秒だけ再生した後の位置 */
  private advance(s: S, dt: number): number {
    const { h } = this;
    if (!h.rateAt) return this.pt + dt * this.rate * s.T;
    let t = this.pt;
    for (const edge of [...this.stops.filter((x) => x > t), Infinity]) {
      const v = h.rateAt(s, t) * s.T;
      if (t + dt * v < edge) return t + dt * v;
      dt -= (edge - t) / v;
      t = edge;
    }
    return t;
  }

  private step(dt: number): void {
    const s = this.sim;
    if (!s) return;
    if (this.playing) {
      if (this.hold > 0) {
        this.hold -= dt;
        if (this.hold <= 0) this.pt = 0;
      } else {
        this.pt = this.advance(s, dt);
        const end = this.until ?? (this.h.once ? s.dur : null);
        if (end !== null && this.pt >= end) {
          this.pt = end;
          this.pause();
        } else if (this.pt >= s.dur) {
          this.pt = s.dur;
          this.hold = HOLD;
        }
      }
      this.dirty = true;
    }
    if (this.dirty) {
      this.dirty = false;
      this.h.draw(s, this.pt);
      this.syncTransport(s);
    }
  }
}
