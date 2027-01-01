/** 「飛び方の比較」の表示。打ち上げた条件を残し、選んでいる条件と並べる */
import { $, $$, setText } from '@lib/ui/dom';
import { COLS, col, map, type Run, side } from './compare';
import type { Setup } from './flight';
import { EXT, type Pics } from './land';
import { nameOf } from './params';
import type { Flight } from './track';

const km = (v: number): string => `${(v / 1e3).toFixed(1)} km`;

export class Runs {
  private readonly runs: Run[] = [];
  private readonly now = $('#srk-now');
  /** 地図に敷く衛星画像 */
  pics: Pics | null = null;

  /**
   * @param use 残した条件を選んだときに呼ぶ
   * @param redraw 条件を消した後に呼ぶ
   */
  constructor(
    private readonly use: (s: Setup) => void,
    private readonly redraw: () => void,
  ) {}

  /** 打ち上げた条件を残す。同じ条件は 1 本にまとめ、いっぱいになったら古いものから消す */
  keep(f: Flight): void {
    const { runs } = this,
      name = nameOf(f.set);
    if (runs.some((r) => r.name === name)) return;
    if (runs.length === COLS.length) runs.shift();
    runs.push({ f, name, n: COLS.findIndex((_, i) => !runs.some((r) => r.n === i)) });
  }

  /** f は選んでいる条件の飛行 */
  draw(f: Flight): void {
    const name = nameOf(f.set),
      /* 打ち上げていれば、その記録と同じ色と番号で出す */
      cur = this.runs.find((r) => r.name === name) ?? { f, name, n: -1 },
      rest = this.runs.filter((r) => r !== cur),
      { pics } = this;
    this.list(cur);
    $('#srk-none').hidden = this.runs.length > 0;
    this.choice(cur);
    side($('#srk-side'), rest, cur);
    if (pics)
      map(
        $('#srk-map'),
        rest,
        cur,
        pics.col.map((i, l) => ({ e: EXT[l] / 1e3, i })),
      );
  }

  /** 残した条件の一覧を作り直す。キーで押したボタンも作り直すので、同じ位置のボタンへフォーカスを戻す */
  private list(cur: Run): void {
    const ul = $('#srk-runs'),
      at = $$('button', ul).indexOf(document.activeElement as HTMLElement);
    ul.replaceChildren(...this.runs.map((r) => this.row(r, r === cur)));
    if (at < 0) return;
    /* 最後の行を消したときは、1 つ上の行の同じボタンへ移す */
    const bs = $$('button', ul);
    (bs[at] ?? bs[at - 2] ?? $('#srk-fly')).focus({ preventScroll: true });
  }

  /** 残した条件の 1 行 */
  private row(r: Run, on: boolean): HTMLLIElement {
    const li = document.createElement('li'),
      pick = document.createElement('button'),
      del = document.createElement('button');
    pick.type = del.type = 'button';
    pick.className = 'srk-pick';
    pick.title = 'この条件を選択';
    pick.setAttribute('aria-pressed', String(on));
    pick.style.setProperty('--c', col(r));
    pick.innerHTML = '<i></i><b></b><span><small>最高高度</small></span><span><small>着地点まで</small></span>';
    const [top, far] = $$('span', pick);
    setText($('i', pick), String(r.n + 1));
    setText($('b', pick), r.name);
    top.append(km(r.f.top));
    far.append(km(r.f.range));
    pick.addEventListener('click', () => this.use(r.f.set));
    del.className = 'srk-del';
    del.textContent = '×';
    del.title = '削除';
    del.setAttribute('aria-label', `${r.name}を削除`);
    del.addEventListener('click', () => {
      this.runs.splice(this.runs.indexOf(r), 1);
      this.redraw();
    });
    li.append(pick, del);
    return li;
  }

  /** 選んでいる条件。図の線と同じ見た目の印を付ける */
  private choice(cur: Run): void {
    const { now } = this,
      own = cur.n < 0;
    now.classList.toggle('srk-own', own);
    now.style.setProperty('--c', col(cur));
    setText($('i', now), own ? '' : String(cur.n + 1));
    setText('#srk-n-kind', own ? '選択中の条件（打ち上げ前の予測）' : '選択中の条件');
    setText('#srk-n-name', cur.name);
    setText('#srk-n-top', cur.f.stuck ? '推力が足りず、離陸できません。' : `最高高度 ${km(cur.f.top)}`);
  }
}
