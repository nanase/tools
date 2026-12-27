/** 鳴らす音を選ぶ鍵盤。押している間だけ down の音を鳴らし、すべて離すと up。押したまま横へ動かすと音が移る */
import { keySpan } from '@lib/music/keyboard';
import { isBlack, noteName } from '@lib/music/note';
import { Held } from './held';
import { kanaOf, LOW, TOP } from './tone';

/** 黒鍵の幅（白鍵に対する比） */
const BLACK = 0.62;
/** click だけの操作で鳴らす時間 [ms] */
const TAP = 700;

export class Keyboard {
  private readonly held = new Held();
  private lit = 0;
  constructor(
    private readonly el: HTMLElement,
    private readonly down: (m: number) => void,
    private readonly up: () => void,
  ) {
    const keys: string[] = [];
    for (let m = LOW; m <= TOP; m++) {
      const [x, w] = keySpan(LOW, TOP, m, 0, 100, BLACK),
        black = isBlack(m),
        cls = black ? 'rc-bk' : 'rc-wk';
      keys.push(
        `<button type="button" class="rc-k ${cls}" data-m="${m}" style="left:${x.toFixed(3)}%;width:${w.toFixed(3)}%" aria-label="${kanaOf(m)}（${noteName(m)}）">${black ? '' : `<span>${kanaOf(m).replace(/.*高い/, '')}</span>`}</button>`,
      );
    }
    el.innerHTML = keys.join('');
    const ptr = (e: PointerEvent): string => `p${e.pointerId}`;
    el.addEventListener('pointerdown', (e) => {
      const m = this.at(e);
      if (!m || e.button) return;
      el.setPointerCapture(e.pointerId);
      this.press(ptr(e), m);
    });
    el.addEventListener('pointermove', (e) => {
      const m = this.held.has(ptr(e)) ? this.at(e) : 0;
      if (m) this.press(ptr(e), m);
    });
    for (const k of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
      el.addEventListener(k, (e) => this.sync(this.held.release(ptr(e))));
    el.addEventListener('keydown', (e) => {
      const m = Number((e.target as HTMLElement).dataset.m);
      if (!m || (e.key !== ' ' && e.key !== 'Enter')) return;
      e.preventDefault();
      this.press(`k${e.key}`, m);
    });
    el.addEventListener('keyup', (e) => {
      if (e.key === ' ') e.preventDefault();
      this.sync(this.held.release(`k${e.key}`));
    });
    el.addEventListener('focusout', () => this.sync(this.held.releaseAll('k')));
    /* 読み上げソフトなど、click だけを送る操作 */
    el.addEventListener('click', (e) => {
      const m = Number((e.target as HTMLElement).closest<HTMLElement>('.rc-k')?.dataset.m);
      if (e.detail || !m || this.held.now) return;
      this.press('c', m);
      setTimeout(() => this.sync(this.held.release('c')), TAP);
    });
  }
  private at(e: PointerEvent): number {
    const k = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('.rc-k');
    return Number(k?.dataset.m ?? 0);
  }
  private press(id: string, m: number): void {
    if (this.held.press(id, m)) this.down(m);
  }
  /** 離したあと、鳴らす音が変わっていれば伝える */
  private sync(changed: boolean): void {
    if (!changed) return;
    if (this.held.now) this.down(this.held.now);
    else this.up();
  }
  /** 音 m の鍵を光らせる。on が false なら、鳴っていないことを示すために薄くする */
  light(m: number, on: boolean): void {
    this.el.classList.toggle('rc-rest', !on);
    if (m === this.lit) return;
    this.lit = m;
    for (const k of this.el.querySelectorAll<HTMLElement>('.rc-k'))
      k.classList.toggle('rc-on', Number(k.dataset.m) === m);
  }
}
