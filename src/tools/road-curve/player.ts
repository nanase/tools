/** 再生のボタンと時刻のバー。グラフを押しても時刻を動かせる */
import { $ } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { Clock, type Ear } from './clock';

/** 矢印キーと PageUp・PageDown で動かす時間 [s] */
const KEYS: Record<string, number | undefined> = {
  ArrowRight: 0.1,
  ArrowUp: 0.1,
  ArrowLeft: -0.1,
  ArrowDown: -0.1,
  PageUp: 1,
  PageDown: -1,
};

export class Player {
  readonly clock: Clock;
  private dirty = true;
  private readonly bar = $('#rdc-trk');
  private readonly loop = frameLoop(
    (dt) => {
      const moved = this.clock.step(dt);
      if (!moved && !this.dirty) return;
      this.dirty = false;
      this.show();
      this.draw(this.clock.t);
    },
    { maxDt: 0.1 },
  );

  constructor(
    ear: Ear,
    private readonly draw: (t: number) => void,
  ) {
    this.clock = new Clock(ear, !RM.matches);
    $('#rdc-pp').addEventListener('click', () => this.play(!this.clock.on));
    this.scrub(this.bar, 0, 0);
    this.bar.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const { t, t0, t1 } = this.clock,
        d = KEYS[e.key],
        to = e.key === 'Home' ? t0 : e.key === 'End' ? t1 : d === undefined ? null : t + d;
      if (to === null) return;
      e.preventDefault();
      this.play(false);
      this.clock.seek(to);
      this.touch();
    });
    this.play(this.clock.on);
  }

  /** 次のコマで描き直す */
  touch(): void {
    this.dirty = true;
  }
  /** 図が見えている間だけ回す */
  run(on: boolean): void {
    this.clock.hide(!on);
    if (on) this.loop.resume();
    else this.loop.cancel();
  }
  /** el を押すか横へなぞると、その位置の時刻へ動かす。left・right は両端の余白 [px] */
  scrub(el: HTMLElement, left: number, right: number): void {
    const { clock } = this,
      to = (e: PointerEvent): void => {
        const b = el.getBoundingClientRect(),
          f = (e.clientX - b.left - left) / (b.width - left - right);
        clock.seek(clock.t0 + f * (clock.t1 - clock.t0));
        this.touch();
      };
    el.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      el.setPointerCapture(e.pointerId);
      clock.held = true;
      to(e);
    });
    el.addEventListener('pointermove', (e) => {
      if (clock.held && el.hasPointerCapture(e.pointerId)) to(e);
    });
    for (const k of ['pointerup', 'pointercancel'] as const)
      el.addEventListener(k, () => {
        clock.held = false;
      });
  }

  private play(on: boolean): void {
    this.clock.play(on);
    const b = $('#rdc-pp');
    b.classList.toggle('on', on);
    b.title = on ? '一時停止' : '再生';
    b.setAttribute('aria-label', b.title);
    this.touch();
  }
  private show(): void {
    const { bar } = this,
      { t, t0, t1 } = this.clock,
      at = `${((t - t0) / (t1 - t0)) * 100}%`;
    $('#rdc-fill').style.width = at;
    $('#rdc-th').style.left = at;
    bar.setAttribute('aria-valuemin', t0.toFixed(1));
    bar.setAttribute('aria-valuemax', t1.toFixed(1));
    bar.setAttribute('aria-valuenow', t.toFixed(1));
    bar.setAttribute('aria-valuetext', `入口${t < 0 ? 'まで' : 'から'} ${Math.abs(t).toFixed(1)} 秒`);
  }
}
