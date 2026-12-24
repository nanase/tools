/** 工程の再生の時計と、バー・工程のボタン。バーは秒で動かすので、手数で動かす bindStepTransport は使わず、時計だけを使う */
import { clamp } from '@lib/num/clamp';
import { $, $$ } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';
import { StepClock } from '@lib/ui/step-player';
import { STAGES, stageAt, startOf, TOTAL } from './process';

/** 矢印キー・PageUp と PageDown で進む秒数 */
const KEYS: Partial<Record<string, number>> = {
  ArrowLeft: -0.3,
  ArrowDown: -0.3,
  ArrowRight: 0.3,
  ArrowUp: 0.3,
  PageDown: -2,
  PageUp: 2,
  Home: -TOTAL,
  End: TOTAL,
};
/** 工程の境で前の工程と読まれないよう、少しだけ中へ入れる [秒] */
const IN = 0.001;

export class Player {
  private sec = 0;
  private readonly clock: StepClock;
  private readonly track = $('#tp-trk');
  private readonly stages = $$<HTMLButtonElement>('#fi-stages button');

  constructor(private readonly draw: (stage: number, f: number) => void) {
    this.clock = new StepClock({
      frame: (dt) => {
        this.sec = Math.min(TOTAL, this.sec + dt);
        this.clock.dirty = true;
        if (this.sec >= TOTAL) this.clock.set(false);
      },
      draw: () => this.show(),
    });
    const pp = $('#tp-pp');
    this.clock.watch((on) => {
      pp.classList.toggle('on', on);
      pp.title = on ? '一時停止' : '再生';
      pp.setAttribute('aria-label', pp.title);
    });
    pp.addEventListener('click', () => {
      if (!this.clock.playing && this.sec >= TOTAL) this.sec = 0;
      this.clock.set(!this.clock.playing);
      this.clock.paint();
    });
    $('#tp-home').addEventListener('click', () => this.seek(0));
    $('#tp-back').addEventListener('click', () => {
      /* 続けて押しても前へ戻れるよう、始まったばかりの工程は飛ばす */
      this.seek(startOf(stageAt(this.sec - 0.3)[0]) + IN);
    });
    $('#tp-step').addEventListener('click', () => {
      const [i] = stageAt(this.sec);
      this.seek(i === STAGES.length - 1 ? TOTAL : startOf(i + 1) + IN);
    });
    this.stages.forEach((b, i) => {
      b.addEventListener('click', () => this.jump(i));
    });
    this.bindTrack();
  }
  /** 初めから再生する。動きを減らす設定では、でき上がった所で止めておく */
  start(): void {
    this.sec = RM.matches ? TOTAL : 0;
    this.clock.set(!RM.matches);
    this.clock.paint();
  }
  /** 今の時点を描き直す */
  paint(): void {
    this.clock.paint();
  }
  /** GPU の描画が止まった */
  stop(): void {
    this.clock.set(false);
  }
  private seek(sec: number): void {
    this.sec = clamp(sec, 0, TOTAL);
    this.clock.paint();
  }
  /** 工程の初めから再生する。動きを減らす設定では、その工程が済んだ姿を見せる */
  private jump(i: number): void {
    this.seek(RM.matches ? startOf(i + 1) - IN : startOf(i) + IN);
    this.clock.set(!RM.matches);
  }
  private bindTrack(): void {
    const t = this.track,
      at = (e: PointerEvent): void => {
        const r = t.getBoundingClientRect();
        this.seek(((e.clientX - r.left) / Math.max(1, r.width)) * TOTAL);
      };
    t.addEventListener('pointerdown', (e) => {
      t.setPointerCapture(e.pointerId);
      this.clock.set(false);
      at(e);
    });
    t.addEventListener('pointermove', (e) => {
      if (t.hasPointerCapture(e.pointerId)) at(e);
    });
    t.addEventListener('keydown', (e) => {
      const by = KEYS[e.key];
      if (by === undefined) return;
      e.preventDefault();
      this.clock.set(false);
      this.seek(this.sec + by);
    });
  }
  private show(): void {
    const [i, f] = stageAt(this.sec),
      at = this.sec / TOTAL,
      pc = `${(at * 100).toFixed(2)}%`;
    $('#tp-fill').style.width = pc;
    $('#tp-th').style.left = pc;
    this.track.setAttribute('aria-valuenow', at.toFixed(2));
    this.track.setAttribute('aria-valuetext', STAGES[i]);
    this.stages.forEach((b, k) => {
      b.setAttribute('aria-pressed', String(k === i));
    });
    this.draw(i, f);
  }
}
