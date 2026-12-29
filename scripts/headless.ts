/**
 * スクリプトから動かすヘッドレスのブラウザ（Edge か Chrome）。layout-shift.ts・loudness.ts から使う。
 * ブラウザが取り残されて worktree を消せなくなるのを防ぐため、次の 3 つを守る。
 * - 作業フォルダはプロファイルの一時フォルダにする。取り残されても worktree をつかまない
 * - 正常に終わったとき・例外で落ちたとき・Ctrl+C で止めたときのどれでも、プロセスツリーごと止めてプロファイルを消す
 * - 最初の起動の前に、前の回の取り残しを scripts/reap.ps1（Windows）か scripts/lib/reap.ts（macOS）で止める
 * スクリプトを外から強制終了されたときだけは止められないが、そのブラウザも次の回か bun run reap で止まる
 */
import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { reapUnix } from './lib/reap';
import { sleep, sleepSync } from './lib/sleep';

const WIN = process.platform === 'win32';
const MAC = process.platform === 'darwin';

/** 使うブラウザ。環境変数 BROWSER が先 */
export function browserBin(): string {
  const bin = [
    process.env.BROWSER,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/microsoft-edge',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ]
    .filter((p): p is string => !!p)
    .find((p) => existsSync(p));
  if (!bin) throw new Error('ブラウザが見つかりません。環境変数 BROWSER で Edge か Chrome を指してください');
  return bin;
}

/** Chrome の実行ファイル。見つからなければ null */
export function chromeBin(): string | null {
  return (
    [
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
      'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/usr/bin/google-chrome',
    ].find((p) => existsSync(p)) ?? null
  );
}

/** 取り残されたヘッドレスブラウザを止める（Windows と macOS だけ。Linux は CI で動くので、親が終わればブラウザも終わるものとして何もしない） */
export function reap(): void {
  if (MAC) {
    try {
      reapUnix();
    } catch {
      /* 片付けに失敗しても、ブラウザの起動は続ける */
    }
    return;
  }
  if (!WIN) return;
  const ps1 = fileURLToPath(new URL('reap.ps1', import.meta.url));
  spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps1], { stdio: 'ignore' });
}

/**
 * ブラウザをプロセスツリーごと止める。Windows の Edge は起動役のプロセスがすぐ終わり、本体は別の PID で動くので、
 * spawn の PID では止まらない。プロファイルのフォルダをコマンドラインに持つ本体を探して止める
 */
function killBrowser(p: ChildProcess, prof: string): void {
  if (WIN) spawnSync('powershell.exe', killArgs(prof), { stdio: 'ignore' });
  else if (p.exitCode === null) p.kill('SIGKILL');
}

/** killBrowser と同じことを、ほかの処理を止めずに行う */
async function killBrowserAsync(p: ChildProcess, prof: string): Promise<void> {
  if (!WIN) return killBrowser(p, prof);
  const ps = spawn('powershell.exe', killArgs(prof), { stdio: 'ignore' });
  await new Promise<void>((ok) => {
    ps.once('exit', () => ok());
    ps.once('error', () => ok());
  });
}

const killArgs = (prof: string): string[] => [
  '-NoProfile',
  '-Command',
  `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine.Contains('${prof.replaceAll("'", "''")}') -and $_.CommandLine -notmatch '--type=' } | ForEach-Object { taskkill.exe /PID $_.ProcessId /T /F | Out-Null }`,
];

/** プロファイルを消すのを試す回数と間隔 [ms]。止めた直後はファイルがまだつかまれていることがあるので、少し待ちながら消す */
const RM_TRIES = 20;
const RM_WAIT = 150;

/** dir を消す。消せたかを返す */
function removeDir(dir: string): boolean {
  for (let i = 0; i < RM_TRIES; i++) {
    try {
      rmSync(dir, { recursive: true, force: true });
      return true;
    } catch {
      sleepSync(RM_WAIT);
    }
  }
  return false;
}

async function removeDirAsync(dir: string): Promise<boolean> {
  for (let i = 0; i < RM_TRIES; i++) {
    try {
      await rm(dir, { recursive: true, force: true });
      return true;
    } catch {
      await sleep(RM_WAIT);
    }
  }
  return false;
}

/** ブラウザが CDP のポートを開くのを待つ上限と、見に行く間隔 [ms] */
const OPEN_WAIT = 20_000;
const OPEN_POLL = 20;

/** ブラウザがプロファイルに書く DevToolsActivePort（1 行目がポート、2 行目がブラウザ全体の接続先）を読む。書き終わっていなければ null */
export function parseActivePort(text: string): { port: number; path: string } | null {
  const m = /^(\d+)\r?\n(\/devtools\/browser\/[\w-]{36})\s*$/.exec(text);
  return m ? { port: Number(m[1]), path: m[2] as string } : null;
}

function readActivePort(prof: string): { port: number; path: string } | null {
  try {
    return parseActivePort(readFileSync(join(prof, 'DevToolsActivePort'), 'utf8'));
  } catch {
    return null;
  }
}

export interface Headless {
  /** CDP のポート。ブラウザがポートを開くまで同期で待つので、並行してほかの処理をする道具は endpoint を使う */
  readonly port: number;
  /** ブラウザ全体の CDP の接続先（ws://…）。ブラウザがポートを開くまで待つ。開かずに終わったら例外にする */
  endpoint(): Promise<string>;
  /** 止めてプロファイルを消す（何度呼んでもよい） */
  close(): void;
  /** close と同じことを、ほかの処理を止めずに行う */
  stop(): Promise<void>;
}

/** 動いているブラウザの止め方。このプロセスが終わるときに全部止める */
const live = new Set<() => void>();

/** プロセスの終わりに止める処理を、最初の起動のときに 1 回だけ仕掛ける。起動のたびに仕掛けると、開いた数だけ溜まる */
let guarded = false;
function guardExit(): void {
  if (guarded) return;
  guarded = true;
  const closeAll = () => {
    for (const close of [...live]) close();
  };
  /* 例外で落ちても exit は来る。Ctrl+C などのシグナルは exit を経ないので、止めてから終える */
  process.on('exit', closeAll);
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
    process.on(sig, () => {
      closeAll();
      process.exit(130);
    });
}

/** 取り残しの片付けは、最初の起動の前だけに行う。起動に失敗したときは、呼び出し側が reap() を呼んでからやり直す */
let reaped = false;

/**
 * ヘッドレスのブラウザを起動する。プロファイルは一時フォルダの nanase-tools-<name>-o<このスクリプトの PID>-…。
 * PID を名前に入れるのは、scripts/reap.ps1 が使い手の終わったブラウザを見分けるため。bin を省くと browserBin() で探す。
 * CDP のポートはブラウザに空きを選ばせる（こちらで決めると、ほかのブラウザのポートと重なることがある）
 */
export function launchHeadless(name: string, args: string[] = [], bin = browserBin()): Headless {
  if (!reaped) reap();
  reaped = true;
  guardExit();
  const prof = mkdtempSync(join(tmpdir(), `nanase-tools-${name}-o${process.pid}-`)),
    proc = spawn(
      bin,
      [
        '--headless=new',
        '--remote-debugging-port=0',
        `--user-data-dir=${prof}`,
        '--no-first-run',
        '--mute-audio',
        ...args,
        'about:blank',
      ],
      { stdio: 'ignore', cwd: prof },
    );
  /** 起動できなかった理由（実行ファイルが動かせないなど） */
  let failure: Error | undefined;
  const ended = new Promise<void>((ok) => {
    proc.once('exit', () => ok());
    proc.once('error', (e) => {
      failure = e;
      ok();
    });
  });
  /* プロファイルを消せるまでは live に残す。消せなかったときと、stop の途中でこのプロセスが終わるときは、終わるときの close がもう一度試す */
  let closed = false;
  const done = (removed: boolean): void => {
    if (!removed) return;
    closed = true;
    live.delete(close);
  };
  const close = (): void => {
    if (closed) return;
    killBrowser(proc, prof);
    done(removeDir(prof));
  };
  live.add(close);
  const stop = async (): Promise<void> => {
    if (closed) return;
    await killBrowserAsync(proc, prof);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<void>((ok) => {
      timer = setTimeout(ok, RM_TRIES * RM_WAIT);
    });
    await Promise.race([ended, limit]).finally(() => clearTimeout(timer));
    done(await removeDirAsync(prof));
  };
  const late = () => new Error(`ブラウザが ${OPEN_WAIT / 1000} 秒たっても CDP のポートを開きません`);
  let port: number | undefined;
  return {
    get port() {
      /* 同期で待つ間は終わったときのイベントが届かないので、動かせなかったことは PID がないことで見分ける */
      if (proc.pid === undefined) throw new Error(`ブラウザ（${bin}）を起動できません`);
      for (const until = Date.now() + OPEN_WAIT; port === undefined; sleepSync(OPEN_POLL)) {
        port = readActivePort(prof)?.port;
        if (port === undefined && Date.now() > until) throw late();
      }
      return port;
    },
    async endpoint() {
      for (const until = Date.now() + OPEN_WAIT; Date.now() < until; await sleep(OPEN_POLL)) {
        const a = readActivePort(prof);
        if (a) return `ws://127.0.0.1:${a.port}${a.path}`;
        if (failure) throw failure;
        /* Windows の Edge は起動役のプロセスがすぐ終わるので、終わったことでは判断しない */
        if (!WIN && (proc.exitCode !== null || proc.signalCode !== null))
          throw new Error(`ブラウザが起動の途中で終わりました（${proc.exitCode ?? proc.signalCode}）`);
      }
      throw late();
    },
    close,
    stop,
  };
}
