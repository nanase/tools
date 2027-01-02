/** 画面の鍵盤（Keys.astro）。押した鍵・離した鍵を伝え、選んでいる鍵とオクターブを保存する */
import { KEY_HI, KEY_LO } from '@lib/acoustics/piano/strings';
import { noteName } from '@lib/music/note';
import { widthQuery } from '@lib/ui/breakpoints';
import { $, $$, setText } from '@lib/ui/dom';
import { store } from '@lib/ui/store';
import { storedNumber } from '@lib/ui/stored';
import { NOTE0, OCT } from './params';

const inRange = (lo: number, hi: number) => (v: number) => Number.isInteger(v) && v >= lo && v <= hi;
const c0Of = (o: number) => 12 * (o + 1);
const noteOf = (b: HTMLElement) => Number(b.dataset.n);
const isPress = (e: KeyboardEvent) => e.key === 'Enter' || e.key === ' ';
/** キーボードで押している鍵の、downs での番号（指の番号と重ならない） */
const KEYED = -1;

export class Keyboard {
  /** 選んでいる鍵（C4 が 60） */
  note: number = storedNumber('kb:n', inRange(KEY_LO, KEY_HI)) ?? NOTE0;
  /** 狭い画面で見せる左端の C のオクターブ */
  private oct: number = storedNumber('kb:o', inRange(OCT.min, OCT.max)) ?? OCT.v;
  private readonly box = $('#kb');
  private readonly keys = $$<HTMLButtonElement>('.kk', this.box);
  /** 88 鍵を全部並べる幅（style.css と同じ境目） */
  private readonly full = widthQuery('--pc');
  /** 押している指（とキーボード）ごとの鍵 */
  private readonly downs = new Map<number, number>();

  constructor(private readonly on: { down: (n: number, mouse: boolean) => void; up: (n: number) => void }) {
    for (const b of this.keys) {
      const n = noteOf(b),
        lab = b.querySelector('span');
      b.setAttribute('aria-label', noteName(n));
      if (lab && n % 12 === 0) lab.textContent = noteName(n);
    }
    this.full.addEventListener('change', () => this.sync());
    for (const [id, d] of [
      ['#octDn', -1],
      ['#octUp', 1],
    ] as const)
      $(id).addEventListener('click', () => {
        this.oct = Math.max(OCT.min, Math.min(OCT.max, this.oct + d));
        store('kb:o', this.oct);
        this.sync();
      });
    this.listen();
    this.sync();
  }
  /** 鍵 n を選ぶ */
  select(n: number): void {
    if (n === this.note) return;
    this.note = n;
    store('kb:n', n);
    this.sync();
  }
  private sync(): void {
    const lo = this.full.matches ? KEY_LO : c0Of(this.oct),
      hi = this.full.matches ? KEY_HI : lo + 24;
    /* C1 は左から 3 つ目の白鍵 */
    this.box.style.setProperty('--wo', String(2 + 7 * (this.oct - 1)));
    for (const b of this.keys) {
      const n = noteOf(b);
      b.setAttribute('aria-pressed', String(n === this.note));
      b.hidden = n < lo || n > hi;
    }
    setText('#kb-rng', `${noteName(lo)}–${noteName(hi)}`);
    setText('#kb-note', noteName(this.note));
    $<HTMLButtonElement>('#octDn').disabled = this.oct <= OCT.min;
    $<HTMLButtonElement>('#octUp').disabled = this.oct >= OCT.max;
  }
  /** 押している鍵だけを光らせる */
  light(pressing: (n: number) => boolean): void {
    for (const b of this.keys) b.classList.toggle('on', pressing(noteOf(b)));
  }

  private press(id: number, n: number, mouse: boolean): void {
    this.downs.set(id, n);
    this.on.down(n, mouse);
  }
  private lift(id: number): void {
    const n = this.downs.get(id);
    if (n === undefined) return;
    this.downs.delete(id);
    this.on.up(n);
  }
  private listen(): void {
    const { box, downs } = this,
      keyIn = (t: EventTarget | null) => (t as Element | null)?.closest<HTMLButtonElement>('#kb .kk') ?? null;
    box.addEventListener('pointerdown', (e) => {
      const b = keyIn(e.target);
      if (!b || e.button) return;
      b.releasePointerCapture(e.pointerId);
      this.press(e.pointerId, noteOf(b), e.pointerType === 'mouse');
    });
    /* 押したまま隣の鍵へ滑らせると、その鍵へ移る */
    addEventListener('pointermove', (e) => {
      const n = downs.get(e.pointerId);
      if (n === undefined) return;
      const b = keyIn(document.elementFromPoint(e.clientX, e.clientY));
      if (!b || noteOf(b) === n) return;
      this.lift(e.pointerId);
      this.press(e.pointerId, noteOf(b), e.pointerType === 'mouse');
    });
    for (const t of ['pointerup', 'pointercancel'] as const) addEventListener(t, (e) => this.lift(e.pointerId));
    box.addEventListener('contextmenu', (e) => e.preventDefault());
    box.addEventListener('keydown', (e) => {
      const b = keyIn(e.target);
      if (!b || !isPress(e)) return;
      e.preventDefault();
      if (!e.repeat) this.press(KEYED, noteOf(b), true);
    });
    /* 押したまま Tab で外へ移っても離せるように、window で受ける */
    addEventListener('keyup', (e) => {
      if (isPress(e)) this.lift(KEYED);
    });
    addEventListener('blur', () => {
      for (const id of [...downs.keys()]) this.lift(id);
    });
  }
}
