/** 「この条件での勝率」の値とグラフ。Rates.astro が出した要素を書き換える */
import { $, setText } from '@lib/ui/dom';
import { onThemeChange } from '@lib/ui/theme';
import type { Lab } from './lab';
import { better, exact, percent } from './rule';
import { Trail } from './trail';

const count = (x: number): string => x.toLocaleString('en-US');

/** 返した take を、結果を 1 つ数えるたびに呼ぶ */
export function mountRates(lab: Lab): { take: () => void } {
  const trail = new Trail(),
    cv = $<HTMLCanvasElement>('#mh-trail');
  const draw = (): void => trail.draw(cv, lab.odds);
  lab.onRenew(() => {
    trail.clear();
    const o = lab.odds;
    for (const k of ['swap', 'stay'] as const) {
      const mark = $(`#mh-mark-${k}`);
      mark.hidden = !Number.isFinite(o[k]);
      mark.style.left = `${(o[k] || 0) * 100}%`;
      setText(`#mh-exact-${k}`, exact(o[k]));
    }
    setText(
      '#mh-base',
      lab.rule.lose ? '司会者が当たりを開けた回も負けとして計算' : '選び直す機会があった回だけで計算',
    );
    setText('#mh-adv', better(o));
  });
  lab.onCount(() => {
    const t = lab.tally;
    for (const k of ['swap', 'stay'] as const) {
      $(`#mh-bar-${k}`).style.width = `${t.n ? (t[k] / t.n) * 100 : 0}%`;
      setText(`#mh-rate-${k}`, percent(t[k] / t.n));
    }
    setText('#mh-n', count(t.n));
    setText('#mh-no', count(t.no));
    setText('#mh-open', count(t.open));
    draw();
  });
  $('#mh-clear').addEventListener('click', () => lab.clear());
  new ResizeObserver(draw).observe(cv);
  onThemeChange(draw);
  return { take: () => trail.take(lab.tally) };
}
