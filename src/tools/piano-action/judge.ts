/**
 * 整調の組ごとに、打鍵がうまくいくかを調べる。「強く」「弱く」「強く・連打」の 3 つの打鍵を計算し、
 * ブロッキング・空振り・2 度打ち・連打できない、のどれが起きるかを見る。整調の欄の色と、欄の上の文に使う。
 * 境目の近くでは、押し直すまでの間が 1 ms 違うだけで連打の成否が入れ替わる。1 通りだけで決めると色が飛び飛びになるので、
 * 間を前後に 1 ms ずらした計算でも失敗しなければ正常とする
 */
import type { Reg } from './model';
import { REP, type Run, repeatAfter, simulate } from './sim';
import { events, NAME, stages } from './stages';

/** 打鍵 1 つの困りごと（空なら正常）。fail は連打できない、shaky は押し直す間によっては連打できない */
export type Trouble = '' | 'block' | 'miss' | 'hit2' | 'fail' | 'shaky';
/** 「強く」「弱く」「強く・連打」の順 */
export type Verdict = readonly [forte: Trouble, piano: Trouble, rep: Trouble];

/** 1 回目の打鍵の困りごと */
function first(R: Run): Trouble {
  const E = events(R),
    s = E.strikes[0];
  if (!s || s.t > (E.repress ?? Number.POSITIVE_INFINITY)) return 'miss';
  const ids = new Set(stages(R, E).map((x) => x.id));
  return ids.has('block') ? 'block' : ids.has('hit2') ? 'hit2' : '';
}
/** 押し直す間のずれ [s] */
const SHIFT = [-0.001, 0.001] as const;
/** 押し直したときの困りごと */
function again(R: Run): Trouble {
  const ok = (r: Run) => stages(r).some((s) => s.id === 'rep');
  if (!ok(R)) return 'fail';
  return SHIFT.every((d) => ok(repeatAfter(R, REP.gap + d))) ? '' : 'shaky';
}
/** 「強く・連打」は押し直すまで「強く」と同じ力なので、「強く」は連打の計算から読む */
export function judge(reg: Reg): Verdict {
  const R = simulate('rep', reg),
    forte = first(R);
  return [forte, first(simulate('piano', reg)), forte || again(R)];
}

/** 0: どの打鍵でも正常、1: 一部の打鍵で失敗する、2: どの打鍵でも失敗する */
export function levelOf(v: Verdict): 0 | 1 | 2 {
  const n = v.filter(Boolean).length;
  return n === 0 ? 0 : n === v.length ? 2 : 1;
}
const TOUCH = ['「強く」', '「弱く」', '「強く・連打」'] as const;
/** 起きることを 1 文で */
export function verdictText(v: Verdict): string {
  const by = new Map<Trouble, string[]>();
  v.forEach((b, i) => {
    if (b) by.set(b, [...(by.get(b) ?? []), TOUCH[i]]);
  });
  if (!by.size) return 'どの打鍵でも正常に動く';
  return [...by]
    .map(([b, t]) => {
      if (b === 'fail') return NAME.fail;
      if (b === 'shaky') return '連打できないことがある';
      const nm = NAME[b as Exclude<Trouble, '' | 'shaky'>];
      /* 「で 2 度打ち」のように、数字の前は空ける */
      return `${t.length === TOUCH.length ? 'どの打鍵でも' : `${t.join('と')}で`}${/^\d/.test(nm) ? ' ' : ''}${nm}`;
    })
    .join('、');
}
