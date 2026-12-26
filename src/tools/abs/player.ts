/** 記録の時刻を進め、下のバーに出す。終わりまで行ったら少し止まり、また初めから流す */
import { $, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';

/** 終わりで止まっている長さ [s]（見た目の時間） */
const REST = 2.6;
/** ブレーキを掛ける前から始める長さ [s] */
const LEAD = 0.35;

export class Player {
  /** ブレーキを掛けてからの時間 [s]。掛ける前は負 */
  t = 0;
  /** 見る速さ。1 で実際の速さ */
  rate = 1;
  private on = !RM.matches;
  private end = 1;
  private rest = 0;
  private held = false;
  /** 時刻のほかに、図を描き直す理由があるか */
  private dirty = true;
  private readonly bar = $('#ab-trk');
  private readonly loop = frameLoop(
    (dt) => {
      const was = this.t;
      if (this.on && !this.held) this.advance(dt);
      if (this.t === was && !this.dirty) return;
      this.dirty = false;
      this.show();
      this.draw(this.t);
    },
    { maxDt: 0.1 },
  );

  constructor(private readonly draw: (t: number) => void) {
    const { bar } = this,
      to = (e: PointerEvent): void => {
        const b = bar.getBoundingClientRect();
        this.seek(((e.clientX - b.left) / b.width) * this.end);
      };
    bar.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      bar.setPointerCapture(e.pointerId);
      this.held = true;
      to(e);
    });
    bar.addEventListener('pointermove', (e) => this.held && to(e));
    for (const k of ['pointerup', 'pointercancel'] as const)
      bar.addEventListener(k, () => {
        this.held = false;
      });
    bar.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const d = { ArrowRight: 0.02, ArrowUp: 0.02, ArrowLeft: -0.02, ArrowDown: -0.02, PageUp: 0.2, PageDown: -0.2 }[
          e.key
        ],
        to = e.key === 'Home' ? 0 : e.key === 'End' ? this.end : d === undefined ? null : Math.max(0, this.t) + d;
      if (to === null) return;
      e.preventDefault();
      this.play(false);
      this.seek(to);
    });
    $('#ab-home').addEventListener('click', () => this.seek(-LEAD));
    $('#ab-pp').addEventListener('click', () => this.play(!this.on));
    this.play(this.on);
  }

  /** 図が画面にある間だけ回す */
  run(on: boolean): void {
    if (on) this.loop.resume();
    else this.loop.cancel();
  }
  /** 次のコマで描き直す */
  touch(): void {
    this.dirty = true;
  }
  /** 新しい記録に替えて、初めから流す。動きを減らす設定では、途中の 1 コマを見せる */
  load(end: number): void {
    this.end = end;
    this.seek(RM.matches ? end * 0.4 : -LEAD);
  }

  private advance(dt: number): void {
    if (this.t < this.end) this.t = Math.min(this.end, this.t + dt * this.rate);
    else this.rest += dt;
    if (this.rest > REST) this.seek(-LEAD);
  }
  private play(on: boolean): void {
    this.on = on;
    if (on && this.t >= this.end) this.seek(-LEAD);
    this.rest = 0;
    const b = $('#ab-pp');
    b.classList.toggle('on', on);
    b.title = on ? '一時停止' : '再生';
    b.setAttribute('aria-label', b.title);
  }
  private seek(t: number): void {
    this.t = Math.max(-LEAD, Math.min(this.end, t));
    this.rest = 0;
    this.dirty = true;
  }
  private show(): void {
    const t = Math.max(0, this.t),
      at = `${(t / this.end) * 100}%`;
    $('#ab-fill').style.width = at;
    $('#ab-th').style.left = at;
    setText('#ab-t', t.toFixed(2));
    this.bar.setAttribute('aria-valuemax', this.end.toFixed(2));
    this.bar.setAttribute('aria-valuenow', t.toFixed(2));
    this.bar.setAttribute('aria-valuetext', `${t.toFixed(2)} 秒`);
  }
}
