/**
 * 季節の図（#sea）のイベントのマークを、押すかキーで選ぶ
 */
import { $ } from '../../ui/dom';

/** マーク（.pn-ev）を押したら、その番号（data-i）で pick を呼ぶ。Enter と空白でも押せる */
export function bindSeason(pick: (i: number) => void): void {
  const sea = $('#sea');
  sea.addEventListener('click', (e) => {
    const g = (e.target as Element).closest<SVGGElement>('.pn-ev');
    if (!g) return;
    pick(Number(g.dataset.i));
  });
  sea.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const g = (e.target as Element).closest<SVGGElement>('.pn-ev');
    if (!g) return;
    e.preventDefault();
    (g as unknown as HTMLElement).dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}
