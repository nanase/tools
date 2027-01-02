/** 図の下のスライダー。塗りの割合（--p）と値をまとめて書く */
import { clamp } from '@lib/num/clamp';

export class Slider {
  constructor(
    private readonly el: HTMLInputElement,
    onInput: (v: number) => void,
  ) {
    el.addEventListener('input', () => {
      this.fill();
      onInput(Number(el.value));
    });
    this.fill();
  }
  private fill(): void {
    const { min, max, value } = this.el;
    this.el.style.setProperty('--p', String(clamp((Number(value) - Number(min)) / (Number(max) - Number(min)), 0, 1)));
  }
  /** 上限と刻みを替える */
  scale(max: number, step: number): void {
    this.el.max = String(max);
    this.el.step = String(step);
  }
  /** 値を外から変える。onInput は呼ばない */
  set(v: number): void {
    this.el.value = String(v);
    this.fill();
  }
  /** 読み上げる値 */
  say(text: string): void {
    if (this.el.getAttribute('aria-valuetext') !== text) this.el.setAttribute('aria-valuetext', text);
  }
}
