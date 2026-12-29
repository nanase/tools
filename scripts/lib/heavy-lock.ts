/**
 * 重い処理（型チェック・全件のテスト・ブラウザの検査）を、同じリポジトリのすべての worktree で 1 つずつ動かすロック。
 * scripts/heavy.ts と scripts/local-checks.ts が使う。
 *
 * - ロックは git の共通のフォルダの local-checks.lock。前からある local-checks のロックと同じもので、来た順に取る（scripts/lib/repo-queue.ts）
 * - 取ったプロセスは、環境変数で自分の PID を子へ伝える。子は、その PID が今も持ち主なら、取り直さずに進む
 * - 持ち主が強制終了されたら、次に待っているものが引き取る。本体（holdFor で伝えた子）がまだ動いていれば、終わるまで待つ
 * - CI と git のない場所では何もしない
 *
 * ここを崩れの検査の道具（scripts/layout.ts・scripts/node.ts）から読まない。読むと、変えるたびに全ページの検査が要る
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { alive, holder, release } from './repo-lock';
import { toFront, tryLockInOrder } from './repo-queue';
import { sleepSync } from './sleep';

/** 持ち主の PID を子へ伝える環境変数 */
export const HEAVY_ENV = 'TOOLS_HEAVY_LOCK';
/** ロックを見に行く間隔 [ms] */
const POLL_MS = 2_000;
/** 相手と順番が変わらないときに、待っていることを出し直す間隔 [ms] */
const TELL_MS = 5 * 60_000;
/** この作業ツリーの名前（待っている相手に見せる） */
const TREE = basename(fileURLToPath(new URL('../..', import.meta.url)));

/** git の共通のフォルダにある name。CI と git のない場所では null */
export function sharedPath(name: string): string | null {
  if (process.env.CI) return null;
  const cwd = fileURLToPath(new URL('../..', import.meta.url));
  const r = spawnSync('git', ['rev-parse', '--git-common-dir'], { cwd, encoding: 'utf8' });
  return r.status === 0 ? resolve(cwd, r.stdout.trim(), name) : null;
}

/** 重い処理のロックの場所。環境変数 TOOLS_HEAVY_DIR はテスト用 */
export const heavyDir = (): string | null => process.env.TOOLS_HEAVY_DIR ?? sharedPath('local-checks.lock');

/** 親がロックを持っているか。親が放した後に残った環境変数は信じない */
export function inherited(dir: string): boolean {
  const pid = Number(process.env[HEAVY_ENV]);
  return pid > 0 && alive(pid) && holder(dir) === pid;
}

/** 持ち主がロックの中に書く、待っている相手に見せる中身 */
interface Info {
  what: string;
  tree: string;
  /** 本体のプロセス。持ち主だけが強制終了されても、これが動いている間は引き取らせない */
  child?: number;
}
function readInfo(dir: string): Info | null {
  try {
    return JSON.parse(readFileSync(`${dir}/info.json`, 'utf8')) as Info;
  } catch {
    /* 書いていない・書いている途中・外したところ */
    return null;
  }
}

/** 持ち主の説明。中身を書かない相手（前からある local-checks）は PID と経過時間だけになる */
export function describeHolder(dir: string, pid: number, now = Date.now()): string {
  const parts = [`PID ${pid}`];
  const info = readInfo(dir);
  if (info) parts.unshift(info.tree);
  const at = statSync(`${dir}/pid`, { throwIfNoEntry: false })?.mtimeMs;
  if (at !== undefined) parts.push(`${Math.max(0, Math.round((now - at) / 60_000))} 分経過`);
  return `${info?.what ?? ''}（${parts.join('・')}）`;
}

/**
 * 排他用のフォルダ（<ロック>.mutex）が残って進めないときに、直し方を添える。このフォルダがあるのは、ふつうは数ミリ秒だけ。
 * 作った直後に強制終了されると残る。自動では消さない（止まっているだけの持ち主がいると、2 つが同時に取るため）
 */
function withHint<T>(dir: string, f: () => T): T {
  try {
    return f();
  } catch (e) {
    const at = statSync(`${dir}.mutex`, { throwIfNoEntry: false })?.mtimeMs;
    if (at === undefined) throw e;
    const sec = Math.round((Date.now() - at) / 1000);
    throw new Error(
      `ロックの排他用のフォルダが ${sec} 秒前から残っています。途中で強制終了されたものと見られます。次のコマンドで消してから、もう一度実行してください:\n  rmdir '${dir}.mutex'`,
      { cause: e },
    );
  }
}

export interface WaitOpts {
  /** 動かすもの。待っている相手に見せる */
  what: string;
  /** 待っていることを出すときの始まり */
  label?: string;
  /** この時間 [ms] を過ぎても取れなければ、列の先頭へ移る（次に空いたときに取れる） */
  frontAfter?: number;
  pollMs?: number;
}

/** 来た順に dir のロックを取る。取れるまで待ち、待っている相手を標準エラーへ出す。このプロセスが終わるときに外す */
export function takeInOrder(dir: string, o: WaitOpts): void {
  const start = Date.now();
  let told = '',
    toldAt = 0,
    front = false;
  const isAlive = (pid: number) => {
    if (alive(pid)) return true;
    const child = holder(dir) === pid ? readInfo(dir)?.child : undefined;
    return child !== undefined && alive(child);
  };
  for (;;) {
    const w = withHint(dir, () => tryLockInOrder(dir, process.pid, isAlive));
    if (w === null) break;
    if (!front && o.frontAfter !== undefined && Date.now() - start >= o.frontAfter) {
      toFront(dir, process.pid);
      front = true;
    }
    const key = `${w.holder}/${w.ahead}`;
    if (key !== told || Date.now() - toldAt >= TELL_MS) {
      const who = w.holder === null ? 'なし' : describeHolder(dir, w.holder);
      console.error(`${o.label ?? '重い処理の順番を待ちます'}。実行中: ${who}、先に待っているもの: ${w.ahead} 件`);
      told = key;
      toldAt = Date.now();
    }
    sleepSync(o.pollMs ?? POLL_MS);
  }
  writeInfo(dir, { what: o.what, tree: TREE });
  held.add(dir);
  if (!guarded) process.on('exit', () => [...held].forEach(drop));
  guarded = true;
}

const writeInfo = (dir: string, info: Info) => writeFileSync(`${dir}/info.json`, JSON.stringify(info));

/** このプロセスが持っている重い処理のロックに、本体のプロセスを書く */
export function holdFor(child: number): void {
  const dir = heavyDir();
  const info = dir !== null && holder(dir) === process.pid ? readInfo(dir) : null;
  if (dir !== null && info) writeInfo(dir, { ...info, child });
}

/** このプロセスが持っているロック */
const held = new Set<string>();
let guarded = false;

/** ロックを外す */
export function drop(dir: string): void {
  release(dir, process.pid);
  held.delete(dir);
}

/** 重い処理のロックを取り、子へ伝える。親が持っていれば取らない。取ったときは外す関数を返し、取らなかったときは null */
export function takeHeavy(o: WaitOpts): (() => void) | null {
  const dir = heavyDir();
  if (dir === null || inherited(dir)) return null;
  takeInOrder(dir, o);
  process.env[HEAVY_ENV] = String(process.pid);
  return () => {
    delete process.env[HEAVY_ENV];
    drop(dir);
  };
}

/** 引数の確かめだけを頼む環境変数。scripts/heavy.ts が、ロックを待つ前に誤りを見つけるために使う */
export const ARGS_ENV = 'TOOLS_ARGS_ONLY';
/** 引数の確かめだけを頼まれていれば、ここで終わる。各スクリプトが引数を確かめ終えたところで呼ぶ */
export function endIfArgsOnly(): void {
  if (process.env[ARGS_ENV]) process.exit(0);
}
