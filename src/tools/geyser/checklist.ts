/** 噴き上がる 3 つの条件の一覧。進み具合を示し、そろわない条件ではどれが欠けるかを示す */
import { clamp } from '@lib/num/clamp';
import { $, $$, setText } from '@lib/ui/dom';
import { HEAD } from './model';
import { ONSET_S, onsetTitle, SECOND } from './onset';
import type { Kind } from './range';
import type { Session } from './session';

/** done: 済み、now: 進行中、fail: 満たせない、off: まだ・関係しない、'': 待ち */
type State = 'done' | 'now' | 'fail' | 'off' | '';
export interface Item {
  state: State;
  note: string;
}
export interface Checks {
  title: string;
  items: readonly [Item, Item, Item];
  /** 温まり具合（0〜1） */
  warm: number;
  /** 噴き始める瞬間で止めている間の、場面の進み具合（0〜1）。止めていなければ null */
  stopped: number | null;
}
const item = (state: State, note = ''): Item => ({ state, note });

/** 重しが溜まったとみなす水面の深さ [m] */
const LOADED = HEAD + 0.5;
/** 周期的に噴かない条件で、欠けるもの */
const LACK: Readonly<Record<Kind | 'solid', Checks['items']>> = {
  pool: [item('done'), item('fail', '熱が足りない'), item('off')],
  geyser: [item('done'), item('fail', '熱が足りない'), item('off')],
  steam: [item('fail', '沸いてなくなる'), item('off'), item('off')],
  spouter: [item('fail', '溜まる前に飛ぶ'), item('off'), item('off')],
  solid: [item('done'), item('done'), item('fail', 'しぶきが上がらない')],
};

export function checksOf(s: Session): Checks {
  const { g, onset, need } = s;
  if (!s.erupts) {
    const lack = s.kind ?? 'solid';
    return {
      title: 'この条件では 3 つがそろわない',
      items: LACK[lack],
      warm: lack === 'solid' ? 1 : 0,
      stopped: null,
    };
  }
  if (onset !== null || g.erupting) {
    const low = onset !== null && onset < SECOND;
    return {
      title: onset !== null ? onsetTitle(onset) : '3 つがそろって噴き上がる',
      items: [item('done'), item('done'), low ? item('now', '線より下へ') : item('done')],
      warm: 1,
      stopped: onset === null ? null : onset / ONSET_S,
    };
  }
  const loaded = g.level < LOADED || g.firstSplashAt > 0,
    warm = loaded ? clamp(need.ready, 0, 1) : 0,
    hot = loaded && need.ready >= 1;
  return {
    title: '噴き上がる条件',
    items: [
      loaded ? item('done') : item('now', `あと ${Math.max(0.1, g.level - LOADED).toFixed(1)} m`),
      hot ? item('done') : loaded ? item('now', `${Math.floor(warm * 100)} %`) : item('off'),
      loaded ? item(hot ? 'now' : '', s.miss) : item('off'),
    ],
    warm,
    stopped: null,
  };
}

const MARK: Partial<Record<State, string>> = { done: '✓', fail: '×' };

export class Checklist {
  private shown = '';
  private readonly rows: { row: HTMLElement; mark: HTMLElement; note: HTMLElement }[];
  private readonly bar: HTMLElement;

  constructor(private readonly root: HTMLElement) {
    this.rows = $$('li', root).map((row) => ({ row, mark: $('i', row), note: $('em', row) }));
    this.bar = $('.gy-warm u', root);
  }

  draw(s: Session): void {
    const c = checksOf(s);
    this.bar.style.width = `${(c.warm * 100).toFixed(1)}%`;
    this.root.style.setProperty('--gy-pass', `${((c.stopped ?? 0) * 100).toFixed(1)}%`);
    const key = JSON.stringify([c.title, c.items]);
    if (key === this.shown) return;
    this.shown = key;
    setText($('h3', this.root), c.title);
    this.root.classList.toggle('gy-stop', c.stopped !== null);
    this.rows.forEach(({ row, mark, note }, i) => {
      const { state, note: text } = c.items[i];
      row.dataset.s = state;
      setText(mark, MARK[state] ?? String(i + 1));
      setText(note, text);
    });
  }
}
