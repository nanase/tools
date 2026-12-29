/**
 * リポジトリで共有するロック（scripts/lib/repo-lock.ts）を、来た順に取る。scripts/lib/heavy-lock.ts が使う。
 * - 待ち手は <ロック>.queue/ に「来た時刻-PID」の順番待ちファイルを置き、古いものから順に取る
 * - 同時に 1 つしか取らないことは、ロックの側で守る。順番待ちファイルは順番を決めるだけ
 * - 順番待ちファイルを置かずに tryLock で取る相手（以前のバージョンの local-checks）は、順番を守らない
 * - 終わったプロセスの順番待ちファイルは、次に見た待ち手が削除する
 * - 待ち手は見に来るたびに自分の順番待ちファイルの時刻を更新する。しばらく更新のないもの（止まっている待ち手・PID が使い回されたもの）は飛ばす。
 *   飛ばしたファイルも残すので、動き出した待ち手は元の順番に戻る
 *
 * repo-lock.ts は崩れの検査の道具（scripts/layout.ts）も読むので、変えると全ページの検査が要る。そのため別のファイルに置く
 */
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { alive, holder, tryLock } from './repo-lock';

/** この時間、更新のない順番待ちファイルは飛ばす [ms]。待ち手が見に来る間隔（scripts/lib/heavy-lock.ts の POLL_MS）より十分に長くする */
const STALE_MS = 60_000;

/** 順番待ちの様子 */
export interface Waiting {
  /** いまの持ち主の PID。空いていれば null */
  holder: number | null;
  /** 自分より先に待っているものの数 */
  ahead: number;
}

/** 来た順にロックを取る。取れたら null、取れなければ順番待ちの様子。初めて呼んだときに列に並び、取れるまで呼び直す */
export function tryLockInOrder(
  dir: string,
  pid: number,
  isAlive: (pid: number) => boolean = alive,
  now: () => number = Date.now,
): Waiting | null {
  const queue = `${dir}.queue`;
  mkdirSync(queue, { recursive: true });
  /** 順番待ちファイルが最近更新されたか。ほかの待ち手が消したファイルは、更新がないとみなす */
  const fresh = (name: string): boolean =>
    now() - (statSync(`${queue}/${name}`, { throwIfNoEntry: false })?.mtimeMs ?? Number.NEGATIVE_INFINITY) < STALE_MS;
  const read = () =>
    readdirSync(queue)
      .map((name) => ({ name, m: /^(\d+)-(\d+)$/.exec(name) }))
      .flatMap(({ name, m }) => (m ? [{ name, at: Number(m[1]), pid: Number(m[2]) }] : []))
      .filter((t) => {
        if (t.pid === pid) return true;
        if (isAlive(t.pid)) return fresh(t.name);
        rmSync(`${queue}/${t.name}`, { force: true });
        return false;
      })
      .sort((a, b) => a.at - b.at || a.pid - b.pid);
  const at = now();
  const mine = `${queue}/${read().find((t) => t.pid === pid)?.name ?? `${at}-${pid}`}`;
  writeFileSync(mine, '');
  utimesSync(mine, at / 1000, at / 1000);
  const tickets = read();
  const ahead = tickets.findIndex((t) => t.pid === pid);
  if (ahead > 0) {
    const h = holder(dir);
    return { holder: h && isAlive(h) ? h : null, ahead };
  }
  const other = tryLock(dir, pid, isAlive);
  if (other !== null) return { holder: other, ahead: 0 };
  for (const t of tickets) if (t.pid === pid) rmSync(`${queue}/${t.name}`, { force: true });
  return null;
}

/** 待っている pid の順番待ちファイルを、列の先頭へ移す。いまの持ち主が外した後、次に取れるようになる */
export function toFront(dir: string, pid: number): void {
  const queue = `${dir}.queue`;
  if (!existsSync(queue)) return;
  for (const name of readdirSync(queue))
    if (name.endsWith(`-${pid}`)) renameSync(`${queue}/${name}`, `${queue}/0-${pid}`);
}
