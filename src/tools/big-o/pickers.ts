/** 式を足すボタン: よく見かける式・アルゴリズムの例・新しい式。並べてある式のボタンを押すと外す */
import { $, $$, setText } from '@lib/ui/dom';
import { ALGOS, algoOf } from './algorithms';
import { type E, hole, same } from './expr';
import { fitMath } from './fit';
import { PRESETS } from './parts';
import { addItem, type Item, MAX, onChange, removeItem, S } from './state';

interface Pick {
  k: string;
  make: () => E;
  at: () => Item | undefined;
  algo?: string;
}
function mountPicks(root: HTMLElement, list: readonly Pick[]): void {
  const btns = $$<HTMLButtonElement>('[data-k]', root),
    picks = btns.map((b) => list.find((p) => p.k === b.dataset.k) as Pick);
  btns.forEach((b, i) => {
    b.addEventListener('click', () => {
      const p = picks[i],
        it = p.at();
      if (it) removeItem(it.id);
      else addItem(p.make(), p.algo);
    });
  });
  const sync = (): void => {
    btns.forEach((b, i) => {
      const it = picks[i].at();
      b.setAttribute('aria-pressed', String(!!it));
      b.style.setProperty('--c', it ? `var(--bo-s${it.c})` : 'transparent');
      /* 最後の 1 つは外せない */
      b.disabled = it ? S.items.length < 2 : S.items.length >= MAX;
    });
  };
  onChange(sync);
  sync();
}

export function mountPickers(): void {
  mountPicks(
    $('#bo-pre'),
    PRESETS.map((p) => {
      const e = p.make();
      return { k: p.k, make: p.make, at: () => S.items.find((i) => same(i.e, e)) };
    }),
  );
  const lib = $('#bo-lib');
  mountPicks(
    lib,
    ALGOS.flatMap((g) => g.a).map((a) => ({
      k: a.k,
      make: a.make,
      algo: a.k,
      at: () => S.items.find((i) => i.algo === a.k && algoOf(a.k, i.e)),
    })),
  );
  const shrink = (): void => fitMath(lib, '.bo-am');
  shrink();
  addEventListener('resize', shrink);
  document.fonts.ready.then(shrink, shrink);

  const add = $<HTMLButtonElement>('#bo-new'),
    cnts = $$('.bo-cnt'),
    sync = (): void => {
      add.disabled = S.items.length >= MAX;
      for (const c of cnts) setText(c, `${S.items.length} / ${MAX} 件`);
    };
  add.addEventListener('click', () => addItem(hole()));
  onChange(sync);
  sync();
}
