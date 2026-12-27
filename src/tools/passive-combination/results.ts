/**
 * 本数ごとの探索の状態と候補（DOM に依存しない）。
 * 新しい探索の最初の候補が届くまで前の結果を残し、届いたら 1 回で入れ替える。
 * 候補は探したときの種類・目標（run）と組で持つので、前の結果に新しい目標や単位は当てはまらない
 */
import { type Cand, cand } from './model';
import { type N, NS, type Ty } from './params';
import type { Found } from './search';
import type { FromWorker } from './worker';

export type St = 'wait' | 'run' | 'none' | 'reach' | 'all' | 'abort' | 'err';
/** 探索を始めたときの種類と目標 */
export interface Run {
  ty: Ty;
  t: number;
}
export interface Res {
  /** 今の探索の状態と進み具合 */
  st: St;
  p: number;
  /** 出している候補と、それを探した条件。前の探索の候補のこともある */
  list: Cand[];
  sel: number;
  /** sel を利用者が選んだ。選んでいなければ、いつも一番良い候補（先頭）を出す */
  picked: boolean;
  run: Run;
  /** 候補が前の探索のものになった時刻 [ms]。今の探索のものなら null */
  old: number | null;
}
export type Results = Record<N, Res>;

/** 前の結果を出したままこの時間が過ぎたら、古い結果だと知らせる [ms] */
export const LATE = 400;

const active = (r: Res): boolean => r.st === 'wait' || r.st === 'run';
export const busy = (rs: Results): boolean => NS.some((n) => active(rs[n]));
/** 前の結果を出していて、まだ知らせるほど時間がたっていない */
export const settling = (r: Res, now: number): boolean => r.old !== null && now - r.old < LATE;
export const late = (r: Res, now: number): boolean => r.old !== null && !settling(r, now);

/** 新しい探索を始める。使える値がなければ（ok が false）、前の結果を残さない */
export function begin(prev: Results | null, run: Run, ok: boolean, now: number): Results {
  const one = (r: Res | undefined): Res =>
    ok && r?.list.length
      ? { ...r, st: 'wait', p: 0, old: r.old ?? now }
      : { st: ok ? 'wait' : 'none', p: 0, list: [], sel: 0, picked: false, run, old: null };
  return Object.fromEntries(NS.map((n) => [n, one(prev?.[n])])) as Results;
}

/** 途中で終える。まだ候補が届いていない本数には、前の結果を残さない */
export function halt(rs: Results, st: 'abort' | 'err', run: Run): void {
  for (const n of NS) {
    const r = rs[n];
    if (!active(r)) continue;
    r.st = st;
    if (r.old !== null) Object.assign(r, { list: [], sel: 0, picked: false, run, old: null });
  }
}

/** 同じ探索の候補の位置。探索は相対差 1e-12 まで別の候補として並べるので、許容差を付けずに値で比べる */
const at = (list: readonly Cand[], v: number): number => list.findIndex((c) => c.v === v);

/** 利用者が候補を選ぶ。画面に描いてから一覧が替わっていることがあるので、番号ではなく値で探し、なければ選択を変えない */
export function choose(r: Res, c: Cand): void {
  const i = at(r.list, c.v);
  if (i < 0) return;
  r.sel = i;
  r.picked = true;
}

/** 候補を差し替える。利用者が今の探索の候補を選んでいれば、同じ値の候補を選び直す。なければ先頭に戻す */
function setList(r: Res, list: Found[], run: Run): void {
  const keep = r.old === null && r.picked ? r.list[r.sel]?.v : undefined;
  r.list = list.map((f) => cand(f, run.ty, run.t));
  r.run = run;
  r.old = null;
  const i = keep === undefined ? -1 : at(r.list, keep);
  r.picked = i >= 0;
  r.sel = Math.max(0, i);
}

/** Worker からのメッセージを反映する */
export function apply(rs: Results, d: FromWorker, run: Run): void {
  if (d.k === 'x') {
    halt(rs, 'err', run);
    return;
  }
  const r = rs[d.n as N];
  if (d.k === 's') {
    r.st = 'run';
    r.p = 0;
  } else if (d.k === 'p') {
    r.p = d.p;
    if (d.list) setList(r, d.list, run);
  } else {
    r.st = d.r;
    r.p = 1;
    setList(r, d.list, run);
  }
}
