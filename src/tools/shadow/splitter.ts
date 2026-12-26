/** 理想の影と並べる境目。線をドラッグするか、左右の矢印キーで動かす */
import { $ } from '@lib/ui/dom';
import { Toggle } from '@lib/ui/toggle';

export interface Splitter {
  /** 境目の位置（0〜1）。並べていなければ 1 */
  readonly at: number;
}
export function splitter(change: () => void): Splitter {
  const line = $('#shd-line'),
    left = $('#shd-tl'),
    right = $('#shd-tr'),
    box = line.parentElement as HTMLElement;
  let x = 0.5,
    drag = false;
  const put = (): void => {
    line.style.left = `${x * 100}%`;
    left.style.right = `calc(${(1 - x) * 100}% + 14px)`;
    right.style.left = `calc(${x * 100}% + 14px)`;
    line.hidden = !tg.on;
    left.hidden = !tg.on || x < 0.22;
    right.hidden = !tg.on || x > 0.78;
    line.setAttribute('aria-valuenow', String(Math.round(x * 100)));
  };
  const move = (v: number): void => {
    x = Math.max(0.03, Math.min(0.97, v));
    put();
    change();
  };
  const tg = new Toggle($('#shd-cmp'), {
    key: 'cmp',
    onChange() {
      put();
      change();
    },
  });
  line.addEventListener('pointerdown', (e) => {
    drag = true;
    line.setPointerCapture(e.pointerId);
  });
  line.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const r = box.getBoundingClientRect();
    move((e.clientX - r.left) / r.width);
  });
  for (const k of ['pointerup', 'pointercancel'] as const)
    line.addEventListener(k, () => {
      drag = false;
    });
  line.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: -0.03, ArrowRight: 0.03 }[e.key];
    if (!d) return;
    e.preventDefault();
    move(x + d);
  });
  if (tg.on) put();
  return {
    get at() {
      return tg.on ? x : 1;
    },
  };
}
