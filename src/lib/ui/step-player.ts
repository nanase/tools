/**
 * 手順を 1 つずつ再生するバー（StepTransport.astro）の時計と配線。
 * アルゴリズムとデータ構造のページが使う。楽器の演奏の枠（lib/music/transport.ts）とは別物
 */
import { perfNow } from '@lib/num/clock';
import { $ } from '@lib/ui/dom';

export interface StepClockHooks {
  /** 再生中の 1 フレーム。dt は秒で、maxDt で頭を打つ */
  frame(dt: number): void;
  /** dirty か moving のフレームに呼ぶ。図の動きが残っていれば、ページが moving を true にする */
  draw(now: number): void;
  /** 再生を始める直前（音の準備など） */
  onStart?(): void;
  /** 再生の入り切りの最後（状態の表示など） */
  onChange?(): void;
  /** dt の上限（秒） */
  maxDt?: number;
}

/** requestAnimationFrame で回す再生の時計。DOM には触れない */
export class StepClock {
  playing = false;
  /** 次のフレームで描き直す */
  dirty = false;
  /** 図の動きが残っている（止まっていても描き続ける）。draw の中でページが書く */
  moving = false;
  /** take() が持ち越す端数の手数 */
  acc = 0;
  private last = 0;
  private raf = 0;
  private readonly watchers: ((on: boolean) => void)[] = [];
  private readonly maxDt: number;

  constructor(private readonly h: StepClockHooks) {
    this.maxDt = h.maxDt ?? 0.1;
  }

  /** 再生と一時停止の切り替え */
  set(on: boolean): void {
    this.playing = on;
    for (const w of this.watchers) w(on);
    if (on) {
      this.h.onStart?.();
      this.last = perfNow();
      this.kick();
    }
    this.h.onChange?.();
  }

  /** 入り切りを知らせる先を足す（再生ボタンの表示） */
  watch(fn: (on: boolean) => void): void {
    this.watchers.push(fn);
  }

  /** 次のフレームを頼む（頼んであれば何もしない） */
  kick(): void {
    if (!this.raf) this.raf = requestAnimationFrame(this.tick);
  }

  /** 次のフレームで描き直す */
  paint(): void {
    this.dirty = true;
    this.kick();
  }

  /** 毎秒 rate 手の速さで dt 秒に進む手数。端数は次へ持ち越す */
  take(rate: number, dt: number): number {
    this.acc += rate * dt;
    const k = Math.floor(this.acc);
    if (k <= 0) return 0;
    this.acc -= k;
    return k;
  }

  private readonly tick = (now: number): void => {
    this.raf = 0;
    const dt = Math.min(this.maxDt, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (this.playing) this.h.frame(dt);
    if (this.dirty || this.moving) {
      this.dirty = false;
      this.h.draw(now);
    }
    if (this.playing || this.moving) this.kick();
  };
}

export interface StepTransportOpts {
  /** 全体の手数 */
  total(): number;
  /** 今の手 */
  pos(): number;
  /** 毎秒の手数（経過時間の表示） */
  rate(): number;
  /** s 手目へ移る。sound はコマ送りのとき true */
  seek(s: number, sound?: boolean): void;
  /** 手数の単位。#tp-u があればそこへも書く */
  unit?: string | (() => string);
  /** 全体がこの秒数に満たなければ経過時間を出さない */
  minTime?: number;
  /** PageUp・PageDown で進む手数は全体のこの分の 1 */
  pageDiv?: number;
  /** 再生を始める前。既定は、終わりにいれば最初へ戻す */
  beforePlay?(): void;
  /** 最初へ。既定は止めて 0 手目へ */
  home?(): void;
  /** 次の手順。既定は止めて 1 手進め、音を鳴らす */
  next?(): void;
}

const mmss = (v: number): string => {
  const s = Math.floor(v);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const fmt = (v: number): string => v.toLocaleString('en-US');

/** 再生バーのボタン・つまみ・キー操作を時計につなぐ。返す sync() はバーの表示を今の手に合わせる */
export function bindStepTransport(
  clock: StepClock,
  o: StepTransportOpts,
  root: ParentNode = document,
): { sync(): void } {
  const pp = $('#tp-pp', root),
    trk = $('#tp-trk', root),
    fill = $('#tp-fill', root),
    th = $('#tp-th', root),
    a = $('#tp-a', root),
    b = $('#tp-b', root),
    u = root.querySelector<HTMLElement>('#tp-u'),
    t = $('#tp-t', root),
    minTime = o.minTime ?? 0.1,
    pageDiv = o.pageDiv ?? 20,
    unit = (): string => (typeof o.unit === 'function' ? o.unit() : (o.unit ?? '手順')),
    showPlay = (on: boolean): void => {
      const l = on ? '一時停止' : '再生';
      pp.classList.toggle('on', on);
      pp.title = l;
      pp.setAttribute('aria-label', l);
    };
  clock.watch(showPlay);
  if (clock.playing) showPlay(true);

  pp.addEventListener('click', () => {
    if (clock.playing) {
      clock.set(false);
      return;
    }
    if (o.beforePlay) o.beforePlay();
    else if (o.pos() >= o.total()) o.seek(0);
    clock.set(true);
  });
  $('#tp-home', root).addEventListener('click', () => {
    if (o.home) o.home();
    else {
      clock.set(false);
      o.seek(0);
    }
  });
  $('#tp-step', root).addEventListener('click', () => {
    if (o.next) o.next();
    else {
      clock.set(false);
      o.seek(o.pos() + 1, true);
    }
  });
  $('#tp-back', root).addEventListener('click', () => {
    clock.set(false);
    o.seek(o.pos() - 1, true);
  });

  const trkAt = (e: PointerEvent): number => {
    const r = trk.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width))) * o.total();
  };
  trk.addEventListener('pointerdown', (e) => {
    trk.setPointerCapture(e.pointerId);
    clock.set(false);
    o.seek(trkAt(e));
  });
  trk.addEventListener('pointermove', (e) => {
    if (trk.hasPointerCapture(e.pointerId)) o.seek(trkAt(e));
  });
  trk.addEventListener('keydown', (e) => {
    const tot = o.total(),
      p = o.pos(),
      big = Math.max(1, Math.round(tot / pageDiv)),
      to = {
        ArrowLeft: p - 1,
        ArrowDown: p - 1,
        ArrowRight: p + 1,
        ArrowUp: p + 1,
        PageDown: p - big,
        PageUp: p + big,
        Home: 0,
        End: tot,
      }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    clock.set(false);
    o.seek(to);
  });

  return {
    sync(): void {
      const tot = o.total(),
        p = o.pos(),
        rate = o.rate(),
        n = unit(),
        pc = `${((tot ? p / tot : 0) * 100).toFixed(2)}%`;
      fill.style.width = pc;
      th.style.left = pc;
      a.textContent = fmt(p);
      b.textContent = fmt(tot);
      if (u) u.textContent = n;
      t.textContent = tot / rate < minTime ? '' : `${mmss(p / rate)} / ${mmss(tot / rate)}`;
      trk.setAttribute('aria-valuemax', String(tot));
      trk.setAttribute('aria-valuenow', String(p));
      trk.setAttribute('aria-valuetext', `${fmt(p)} / ${fmt(tot)} ${n}`);
    },
  };
}
