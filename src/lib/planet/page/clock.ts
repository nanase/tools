/**
 * 天体のページの日時: 表示する時刻、「現在」に合わせて進む状態、再生、描画のフレームの依頼。
 * 「現在」（#nowbtn・#nowLed）・再生（#play）・刻み（#tstep）のボタンと、日時の入力（#dp）をつなぐ
 */
import { type Cal, jdOfMs } from '../../astro/time';
import { epochNow, perfNow } from '../../num/clock';
import { DatePicker } from '../../ui/date-picker';
import { dateTimeToJd, toDateTime } from '../../ui/date-picker-core';
import { $ } from '../../ui/dom';

/** 今の JD */
export const nowJd = (): number => jdOfMs(epochNow());

export interface ClockOptions {
  /** 今の JD */
  now(): number;
  /** 再生の速さ（実時間の何倍か） */
  speed(): number;
  /** 1 フレームを描く。全体を描き直すかは PageClock.full で読む */
  draw(): void;
  /** 「現在」に合わせて 1 秒ごとに進めるとき、全体を描き直すか。既定は描き直す */
  followAll?: boolean;
  /** 1 秒ごとの見回りで、「現在」に合わせて進めなかったときに呼ぶ */
  offTick?(): void;
  /** 再生を止めたとき、全体の描き直しを頼むか。既定は頼む */
  redrawOnStop?: boolean;
}

export class PageClock {
  /** 表示する日時の JD */
  jd: number;
  /** 現在の日時に合わせて進む状態（開いたときと「現在」を押したとき）。日時を動かすと止まる */
  live = true;
  playing = false;
  /** 次のフレームで全体を描き直す */
  full = true;
  private raf = 0;
  private last = 0;

  constructor(private readonly o: ClockOptions) {
    this.jd = o.now();
    setInterval(() => {
      if (document.hidden) return;
      if (this.live && !this.playing) this.setJd(o.now(), true, o.followAll ?? true);
      else o.offTick?.();
    }, 1000);
    $('#nowbtn').addEventListener('click', () => {
      if (this.playing) this.stop();
      this.setJd(o.now(), true);
      this.setLive(true);
    });
    $('#tstep').addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('button[data-s]');
      if (b) this.setJd(this.jd + Number(b.dataset.s) / 86400);
    });
    $('#play').addEventListener('click', () => {
      if (this.playing) return this.stop();
      this.setLive(false);
      this.playing = true;
      this.last = perfNow();
      $('#play').setAttribute('aria-pressed', 'true');
      this.later();
    });
  }

  now(): number {
    return this.o.now();
  }

  /** 次のフレームで描く。all なら全体を描き直す */
  later(all = false): void {
    if (all) this.full = true;
    if (!this.raf) this.raf = requestAnimationFrame(this.frame);
  }

  /** 日時を移す。keepLive でなければ「現在」に合わせるのをやめる */
  setJd(v: number, keepLive = false, all = true): void {
    this.jd = v;
    if (!keepLive) this.setLive(false);
    this.later(all);
  }

  setLive(on: boolean): void {
    this.live = on;
    $('#nowbtn').setAttribute('aria-pressed', String(on));
    $('#nowLed').classList.toggle('on', on);
  }

  stop(): void {
    this.playing = false;
    $('#play').setAttribute('aria-pressed', 'false');
    if (this.o.redrawOnStop ?? true) this.later(true);
  }

  /* lib/ui/frame-loop.ts は描いた後で次のフレームを頼むが、ここは再生中なら描く前に頼む（もとのページの順のまま） */
  private readonly frame = (now: number): void => {
    this.raf = 0;
    if (this.playing) {
      this.jd += ((now - this.last) / 86400000) * this.o.speed();
      this.last = now;
      this.raf = requestAnimationFrame(this.frame);
    }
    this.o.draw();
    this.full = false;
  };
}

/** 日時の入力（#dp）。local と tzh は表示の時刻帯 */
export function clockPicker(clock: PageClock, local: (jd: number) => Cal, tzh: () => number): DatePicker {
  return new DatePicker($('#dp'), {
    get: () => toDateTime(local(clock.jd)),
    set: (v) => clock.setJd(dateTimeToJd(v, tzh())),
    today: () => local(clock.now()),
  });
}
