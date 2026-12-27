/**
 * レイアウト崩れの検査（scripts/layout.ts）の、ページごとの所要時間の記録。次に実行するとき、遅いページから先に開くのに使う。
 * 同時に開く数で並べるので、遅いページが後に回ると、それだけが最後まで残って全体が延びる
 *
 * - 記録は git の共通のフォルダ（worktree で共有）の layout-times.json に置く
 * - 時間は 1 組（幅と配色）あたりの ms。組の数が違う回の時間とも比べられるようにする
 * - 書き足すときは、ほかの worktree の実行の書き足しを消さないよう、ロックを取ってから読み直す
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { release, tryLock } from './repo-lock';
import { sleepSync } from './sleep';

/** ページ → 1 組あたりの ms */
export type PageTimes = Record<string, number>;

const VERSION = 1;

/** 記録を読む。無い・読めない・形が違うときは空 */
export function readTimes(path: string): PageTimes {
  if (!existsSync(path)) return {};
  try {
    const j = JSON.parse(readFileSync(path, 'utf8')) as { v?: unknown; ms?: unknown };
    if (j.v !== VERSION || typeof j.ms !== 'object' || j.ms === null || Array.isArray(j.ms)) return {};
    return Object.fromEntries(
      Object.entries(j.ms).filter((e): e is [string, number] => Number.isFinite(e[1]) && e[1] >= 0),
    );
  } catch {
    return {};
  }
}

/** 記録を書く。読んでいる途中の別の実行が壊れたファイルを見ないよう、別名に書いてから置き換える */
export function writeTimes(path: string, times: PageTimes): void {
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify({ v: VERSION, ms: times })}\n`);
  renameSync(tmp, path);
}

/** ロックが取れるのを待つ上限 [ms] */
const LOCK_WAIT_MS = 5000;

/**
 * 記録にページの時間を書き足す。ロック（<記録>.lock）を取ってから読み直し、add を重ねて書く。
 * ロックが取れなければ書かずに false を返す（記録は並べ方にしか使わないので、検査は止めない）
 */
export function addTimes(path: string, add: PageTimes, waitMs = LOCK_WAIT_MS): boolean {
  const lock = `${path}.lock`;
  const until = Date.now() + waitMs;
  while (tryLock(lock, process.pid) !== null) {
    if (Date.now() > until) return false;
    sleepSync(100);
  }
  try {
    writeTimes(path, { ...readTimes(path), ...add });
    return true;
  } finally {
    release(lock, process.pid);
  }
}

/**
 * 遅いページから並べる。記録の無いページ（新しいページなど）は遅いかもしれないので先に置き、元の順を保つ。
 * 記録のあるページは時間の長い順で、同じなら元の順
 */
export function slowestFirst(pages: readonly string[], times: PageTimes): string[] {
  const unknown = pages.filter((p) => !Object.hasOwn(times, p));
  const known = pages
    .map((p, i) => [p, i] as const)
    .filter(([p]) => Object.hasOwn(times, p))
    .sort((a, b) => (times[b[0]] as number) - (times[a[0]] as number) || a[1] - b[1])
    .map(([p]) => p);
  return [...unknown, ...known];
}
