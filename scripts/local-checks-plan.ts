/**
 * local-checks の崩れの検査を、ページの組に分けて順に流す。組が終わるたびに記録するので、途中で止めても続きから流せる。
 * 使い方と決まりは DEVELOPMENT.md の「ローカルの検査の記録」
 *
 * - 組の時間は、ページごとの所要時間の記録（scripts/lib/page-times.ts）から見積もる
 * - 遅いページから組に入れる。1 組の目安は CHUNK_MS で、それより遅いページがあれば、そのページの時間に合わせる。
 *   遅いページの隣では同時に開く残りの枠でほかのページを調べるので、最後に 1 ページだけを待つ時間が短い
 */
import { type PageTimes, slowestFirst } from './lib/page-times';

/** 1 組の時間の目安 [ms]。短いほど、止めたときに実行し直す分が減る */
export const CHUNK_MS = 20 * 60_000;
/** 所要時間の記録のないページ（新しいページなど）の、1 組の幅と配色あたりの時間 [ms]。多くのページより長めに見る */
export const UNKNOWN_MS = 60_000;
/** 制限時間に収まるかを見るときに、見積もりに掛ける余裕。ほかの作業が重なると、同じページでも 1 割ほど延びる */
export const MARGIN = 1.2;

/** 1 回の bun run layout で調べる内容（scripts/local-checks-record.ts の layoutJobs） */
export interface Job {
  pages: string[];
  widths: string[];
  states: string[] | null;
}
export interface Chunk extends Job {
  /** 時間の見積もり [ms] */
  ms: number;
}

/** 並べた順に、par 個の枠の空いた所から流したときに、すべて終わるまでの時間 */
export function makespan(costs: readonly number[], par: number): number {
  const slots = Array.from({ length: Math.max(1, par) }, () => 0);
  for (const c of costs) slots[slots.indexOf(Math.min(...slots))] += c;
  return Math.max(...slots);
}

/**
 * 検査を組に分け、長い組から並べる。どのページも、ちょうど 1 つの組に入る。
 * - 見積もりは、scripts/layout.ts が実際に開く順（slowestFirst。記録のないページが先）で計算する
 * - 状態を絞った検査（メニューだけなど）も、全部の状態を調べたときの時間で見積もるので、実際より長めになる
 * - 1 ページは分けないので、幅の数が多いと、遅いページの組は CHUNK_MS より長くなる
 */
export function planChunks(jobs: readonly Job[], times: PageTimes, par: number, target = CHUNK_MS): Chunk[] {
  const out: Chunk[] = [];
  for (const job of jobs) {
    const cost = (p: string) => (Object.hasOwn(times, p) ? (times[p] as number) : UNKNOWN_MS) * job.widths.length;
    const span = (pages: string[]) => makespan(slowestFirst(pages, times).map(cost), par);
    let left = [...job.pages].sort((a, b) => cost(b) - cost(a));
    while (left.length) {
      const limit = Math.max(target, cost(left[0]));
      const pages: string[] = [];
      const rest: string[] = [];
      for (const p of left) (span([...pages, p]) <= limit ? pages : rest).push(p);
      out.push({ ...job, pages, ms: span(pages) });
      left = rest;
    }
  }
  return out.sort((a, b) => b.ms - a.ms);
}

/** 組が、待ち時間なしで制限時間に収まる見込みになる、いちばん短い制限時間 [分]。依存のインストールとビルドに 1 分を見る */
export const minutesFor = (c: Chunk): number => Math.ceil((c.ms * MARGIN) / 60_000) + 1;

export interface RunOpts {
  /** 始めてから経った時間 [ms] */
  elapsed: () => number;
  /** 制限時間 [ms]。無ければ null */
  limit: number | null;
  /** 前の組を流した後、次の組を流す前に呼ぶ。ほかの重い処理へ順番を譲る。待つので、時間が過ぎる */
  yieldTurn?: () => void;
  /** 組を流す。崩れがあれば戻らない（例外か、プロセスの終了） */
  run: (c: Chunk) => void | Promise<void>;
  /** 作業ツリーとコミットが、始めたときから変わっていないことを確かめる。変わっていれば戻らない */
  check: () => void;
  /** 組を記録する */
  save: (c: Chunk) => void;
}

/**
 * 組を順に流し、終わった組だけを記録する。記録の直前に、毎回 check を通す。
 * 制限時間に収まらない見込みの組は飛ばし、後の短い組を先に流す。譲っている間に収まらなくなった組も飛ばす。戻り値は流さなかった組
 */
export async function runChunks(chunks: readonly Chunk[], o: RunOpts): Promise<Chunk[]> {
  const left: Chunk[] = [];
  const fits = (c: Chunk) => o.limit === null || o.elapsed() + c.ms * MARGIN <= o.limit;
  let ran = false;
  for (const c of chunks) {
    if (fits(c) && ran) {
      o.yieldTurn?.();
      ran = false;
    }
    if (!fits(c)) {
      left.push(c);
      continue;
    }
    await o.run(c);
    ran = true;
    o.check();
    o.save(c);
  }
  return left;
}
