/** 舞台: 扉を選ぶ → 司会者がはずれを開ける → 変えるかを決める。自動では、無作為に選んだ勝負をくり返す */
import { random } from '@lib/num/rng';
import { Choice } from '@lib/ui/choice';
import { $, setText } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { Toggle } from '@lib/ui/toggle';
import { Doors } from './doors';
import { type Game, outcome, play, quick, spoiled } from './game';
import type { Lab } from './lab';
import * as lines from './lines';
import { percent } from './rule';

/** 扉を開けるまでの間と、開け終えるまでの長さの上限 [ms] */
const PAUSE = 500,
  NO_SWAP_PAUSE = 900,
  GAP = 420,
  ALL_OPEN = 1100;
/** 自動で 1 秒に見せる勝負の数。最速では、見せない勝負も 1 コマごとにまとめて数える */
const PACE = { slow: 1.2, fast: 8, max: 8 } as const,
  BATCH = 400;
type Pace = keyof typeof PACE;

/** counted は、結果を 1 つ数えるたびに呼ぶ */
export function mountStage(lab: Lab, counted: () => void): void {
  const doors = new Doors($('#mh-doors'), (i) => {
      if (phase === 'pick') void begin(i);
      else if (phase === 'ask') decide(i);
    }),
    says = $('#mh-says'),
    bSwap = $<HTMLButtonElement>('#mh-do-swap'),
    bStay = $<HTMLButtonElement>('#mh-do-stay'),
    bNext = $<HTMLButtonElement>('#mh-next'),
    /** 自分で選んだ回数と、そのうち当たった回数 */
    mine = { swap: [0, 0], stay: [0, 0] };
  let phase: 'pick' | 'opening' | 'ask' | 'done' = 'pick',
    game: Game | null = null,
    /** 勝負の番号。待つ間に次の勝負へ移ったことを見分ける */
    turn = 0,
    due = 0;

  /** せりふを出す。後ろの文が短いときは、文の切れ目で改行する */
  const say = (t: string): void => setText(says, t.replace(/。(?=.{1,15}$)/, '。\n')),
    offer = (ask: boolean, next: boolean): void => {
      bSwap.hidden = bStay.hidden = !ask;
      bNext.hidden = !next;
    },
    wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, RM.matches ? 0 : ms)),
    count = (x: Parameters<Lab['add']>[0]): void => {
      lab.add(x);
      counted();
    };

  function reset(): void {
    turn++;
    game = null;
    phase = 'pick';
    doors.close();
    offer(false, false);
    say(lines.askPick(lab.rule));
  }
  /** すべての扉を開ける。keep の扉だけを明るく残す */
  function reveal(g: Game, keep: readonly number[]): void {
    g.cars.forEach((car, i) => {
      doors.open(i, car);
      if (!keep.includes(i)) {
        if (!car) doors.mark(i, 'dim');
      } else if (car) doors.mark(i, g.offer && spoiled(g) ? 'bad' : 'win');
    });
    doors.allow(() => false);
  }
  function finish(text: string): void {
    phase = 'done';
    say(text);
    offer(false, true);
    lab.show();
  }

  async function begin(i: number): Promise<void> {
    const g = play(lab.rule, random, i),
      my = turn;
    game = g;
    phase = 'opening';
    doors.mark(i, 'first');
    doors.allow(() => false);
    if (!g.offer) {
      say(lines.NO_OFFER);
      await wait(NO_SWAP_PAUSE);
      if (my !== turn) return;
      reveal(g, [i]);
      count('no');
      finish(lines.noOffer(g.cars[i]));
      return;
    }
    say(lines.OPENING);
    await wait(PAUSE);
    for (const d of g.opened) {
      if (my !== turn) return;
      doors.open(d, g.cars[d]);
      await wait(Math.min(GAP, ALL_OPEN / g.opened.length));
    }
    if (my !== turn) return;
    if (spoiled(g)) {
      reveal(g, g.opened);
      count('open');
      finish(lines.openedCar(lab.rule));
      return;
    }
    phase = 'ask';
    const left = g.cars.flatMap((_, i) => (i === g.first || g.opened.includes(i) ? [] : [i]));
    say(lines.askSwap(g.opened, left));
    doors.allow((j) => !doors.isOpen(j));
    setText(bSwap, left.length > 1 ? 'おまかせ' : '変える');
    offer(true, false);
  }
  /** 扉 j に決める */
  function decide(j: number): void {
    const g = game;
    if (!g || phase !== 'ask') return;
    const k = j === g.first ? 'stay' : 'swap';
    mine[k][0]++;
    if (g.cars[j]) mine[k][1]++;
    if (k === 'swap') doors.mark(j, 'to');
    reveal(g, [j]);
    count(outcome(g, k === 'swap' ? j : g.other));
    finish(lines.result(g, j));
  }
  bSwap.addEventListener('click', () => game && decide(game.other));
  bStay.addEventListener('click', () => game && decide(game.first));
  bNext.addEventListener('click', reset);

  /* ---------- 自動 ---------- */
  /** 1 回分を、終わりの形で見せる */
  function flash(): void {
    reset();
    const g = play(lab.rule, random);
    phase = 'done';
    doors.mark(g.first, 'first');
    if (!g.offer) reveal(g, [g.first]);
    else if (spoiled(g)) reveal(g, g.opened);
    else {
      doors.mark(g.other, 'to');
      reveal(g, [g.first, g.other]);
    }
    say(lines.auto(g));
    count(outcome(g));
  }
  const pace = new Choice<Pace>($('#mh-pace'));
  const loop = frameLoop(
    (dt) => {
      if (!auto.on) return false;
      due += dt * PACE[pace.value];
      const max = pace.value === 'max',
        now = due >= 1;
      if (now) {
        due = 0;
        flash();
      }
      if (max) for (let i = 0; i < BATCH; i++) count(quick(lab.odds, lab.rule, random));
      if (now || max) lab.show();
      return true;
    },
    { maxDt: 0.1, noNegative: true },
  );
  const auto = new Toggle($('#mh-auto'), {
    onChange(on) {
      $('#mh-doors').classList.toggle('mh-quick', on);
      /* 続けて変わる文は読み上げない */
      says.setAttribute('aria-live', on ? 'off' : 'polite');
      due = 1;
      if (on) loop.resume();
      else reset();
    },
  });

  /* ---------- 条件が変わったとき ---------- */
  lab.onRenew(() => {
    mine.swap = [0, 0];
    mine.stay = [0, 0];
    if (doors.count !== lab.rule.n) doors.build(lab.rule.n);
    reset();
    const host = $('#mh-host-name');
    setText(host, lab.preset?.host ?? '自分で決めた条件');
    host.classList.toggle('mh-std', lab.preset?.id === 'std');
    setText('#mh-tip', lab.preset?.tip ?? '自分で決めた条件');
  });
  lab.onCount(() => {
    const t = lab.tally;
    for (const k of ['swap', 'stay'] as const) {
      const [n, win] = mine[k];
      setText(`#mh-mine-${k}`, n ? `${n} 回中 ${win} 回当たり` : '0 回');
      setText(`#mh-board-${k}`, percent(t[k] / t.n));
    }
    setText('#mh-board-n', t.n.toLocaleString('en-US'));
  });
}
