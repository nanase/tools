/**
 * 取り残されたプロセスを止める（macOS・Linux）。scripts/reap.ps1（Windows）と同じものを止める。
 * - ヘッドレスの Edge・Chrome・Chromium のうち、プロファイルが一時フォルダの中にあり、使い手が終わっているもの
 *   - scripts/headless.ts のプロファイルは名前に起動したスクリプトの PID（-o<PID>-）を持つので、その PID が終わっていれば止める
 *   - ほかのプロファイルは、起動から minAgeMinutes 分を過ぎていれば止める
 * - worktree を渡したときは、コマンドラインにその worktree のパスを含む node・bun・deno。子孫ごと止める。自分と自分の親は除く
 * あわせて、起動したスクリプトが終わっているプロファイルのフォルダ（nanase-tools-<名前>-o<PID>-…）を消す。
 * 名前に PID のない nanase-tools-*（データを作るスクリプトの置き場 scripts/lib/cache.ts など）は、使い回すものなので消さない
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { sleepSync } from './sleep';

export interface Proc {
  pid: number;
  ppid: number;
  /** 起動からの経過 [分] */
  ageMin: number;
  command: string;
}

export interface ReapOpts {
  /** この worktree のパスを含む node・bun・deno も止める。省くと止めない */
  worktree?: string;
  minAgeMinutes?: number;
  /** 止めずに一覧だけ返す */
  dryRun?: boolean;
}

/** ps の etime（[[dd-]hh:]mm:ss）を分にする。読めなければ 0 */
export function parseEtime(s: string): number {
  const m = /^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)$/.exec(s);
  if (!m) return 0;
  const [d, h, mi, se] = [m[1], m[2], m[3], m[4]].map((x) => Number(x ?? 0)) as [number, number, number, number];
  return d * 1440 + h * 60 + mi + se / 60;
}

/** ps -A -ww -o pid=,ppid=,etime=,command= の出力を読む */
export function parsePs(out: string): Proc[] {
  const procs: Proc[] = [];
  for (const line of out.split(/\r?\n/)) {
    const m = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(line);
    if (m)
      procs.push({
        pid: Number(m[1]),
        ppid: Number(m[2]),
        ageMin: parseEtime(m[3] as string),
        command: m[4] as string,
      });
  }
  return procs;
}

/** 実行ファイルのパス（コマンドラインの最初の「 --」の手前。Google Chrome のように空白を含む名前がある） */
function exePath(command: string): string {
  const i = command.indexOf(' --');
  return i < 0 ? command : command.slice(0, i);
}

const BROWSERS = new Set([
  'google chrome',
  'microsoft edge',
  'chromium',
  'chrome',
  'google-chrome',
  'msedge',
  'microsoft-edge',
  'chrome-headless-shell',
]);

/** ブラウザの本体のプロセスか（--type= の付く子は含めない） */
function isBrowserMain(p: Proc): boolean {
  return BROWSERS.has(basename(exePath(p.command)).toLowerCase()) && !p.command.includes(' --type=');
}

const RUNTIME = /^(?:.*\/)?(node|bun|deno)(?:\s|$)/;
/** node・bun・deno なら、その名前（パスに空白があってもよい） */
function runtimeName(p: Proc): string | undefined {
  return RUNTIME.exec(p.command)?.[1];
}

/** パスの実体（なければそのまま絶対パスにしたもの） */
function real(p: string): string {
  try {
    return realpathSync(p);
  } catch {
    return resolve(p);
  }
}

const OWNED = /^nanase-tools-.+-o(\d+)-/;
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** pid から親へたどった PID（自分を含む） */
function selfAndAncestors(byPid: ReadonlyMap<number, Proc>, pid: number): Set<number> {
  const keep = new Set<number>();
  for (let p = byPid.get(pid); p && !keep.has(p.pid); p = byPid.get(p.ppid)) keep.add(p.pid);
  return keep;
}

/** pid とその子孫を、子から先に止める */
function killTree(procs: readonly Proc[], pid: number): void {
  const kids = new Map<number, number[]>();
  for (const p of procs) kids.set(p.ppid, [...(kids.get(p.ppid) ?? []), p.pid]);
  const order: number[] = [];
  const walk = (id: number) => {
    for (const k of kids.get(id) ?? []) if (!order.includes(k)) walk(k);
    order.push(id);
  };
  walk(pid);
  for (const id of order)
    try {
      process.kill(id, 'SIGKILL');
    } catch {
      /* すでに終わっている・権限がない */
    }
}

interface Target {
  pid: number;
  kind: string;
  /** 使っているプロファイル。ブラウザだけ */
  dir: string;
}

/** 使い手の終わったヘッドレスブラウザと、使っているプロファイル */
function staleBrowsers(table: readonly Proc[], tmp: string, minAge: number): { targets: Target[]; inUse: Set<string> } {
  const byPid = new Map(table.map((p) => [p.pid, p]));
  const targets: Target[] = [];
  const inUse = new Set<string>();
  for (const p of table) {
    if (!isBrowserMain(p) || !p.command.includes(' --headless')) continue;
    const dir = /--user-data-dir=(.+?)(?= --|$)/.exec(p.command)?.[1];
    if (!dir) continue;
    const full = real(dir);
    if (!`${full}/`.startsWith(`${tmp}/`)) continue;
    inUse.add(full);
    const owner = OWNED.exec(basename(full))?.[1];
    const stale = owner !== undefined ? !byPid.has(Number(owner)) : p.ageMin >= minAge;
    if (stale) targets.push({ pid: p.pid, kind: 'ヘッドレスブラウザ', dir: full });
  }
  return { targets, inUse };
}

/** コマンドラインに worktree のパスを含む node・bun・deno（自分と親は除く） */
function worktreeRuntimes(table: readonly Proc[], worktree: string): Target[] {
  const keep = selfAndAncestors(new Map(table.map((p) => [p.pid, p])), process.pid);
  const pats = [...new Set([resolve(worktree), real(worktree)])].map((w) => new RegExp(`${escapeRe(w)}(?:[/"\\s]|$)`));
  return table
    .filter((p) => runtimeName(p) && !keep.has(p.pid) && pats.some((re) => re.test(p.command)))
    .map((p) => ({ pid: p.pid, kind: runtimeName(p) as string, dir: '' }));
}

/** プロセスが生きているか（権限がなくて調べられないものは生きているとみなす） */
function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** 起動したスクリプトが終わっていて、ブラウザも使っていないプロファイルのフォルダを消す。出力する行を返す */
function sweepProfiles(tmp: string, inUse: ReadonlySet<string>, dryRun: boolean): string[] {
  const lines: string[] = [];
  let swept = 0;
  if (existsSync(tmp))
    for (const name of readdirSync(tmp)) {
      const owner = OWNED.exec(name)?.[1];
      if (owner === undefined) continue;
      const path = join(tmp, name);
      try {
        /* 一覧を取った後に始まったスクリプトのものを消さないよう、生きているかは消す直前に確かめる */
        if (!statSync(path).isDirectory() || inUse.has(real(path)) || alive(Number(owner))) continue;
        if (dryRun) {
          lines.push(`消す対象: ${name}`);
          continue;
        }
        rmSync(path, { recursive: true, force: true });
        if (!existsSync(path)) swept++;
      } catch {
        /* 消えた・権限がない */
      }
    }
  if (swept) lines.push(`消したプロファイル: ${swept} 個`);
  return lines;
}

/** 止める・消すものを探して片付ける。出力する行を返す。procs と tmp は試験で差し込む */
export function reapUnix(opts: ReapOpts = {}, procs?: Proc[], tmp = real(tmpdir())): string[] {
  const minAge = opts.minAgeMinutes ?? 60;
  const table =
    procs ??
    parsePs(spawnSync('ps', ['-A', '-ww', '-o', 'pid=,ppid=,etime=,command='], { encoding: 'utf8' }).stdout ?? '');
  const { targets, inUse } = staleBrowsers(table, tmp, minAge);
  if (opts.worktree) targets.push(...worktreeRuntimes(table, opts.worktree));

  const out: string[] = [];
  for (const t of targets) {
    if (opts.dryRun) {
      out.push(`止める対象: ${t.kind} ${t.pid}`);
      continue;
    }
    killTree(table, t.pid);
    out.push(`止めた: ${t.kind} ${t.pid}`);
    if (t.dir) inUse.delete(t.dir);
  }
  if (targets.length && !opts.dryRun) sleepSync(500);
  out.push(...sweepProfiles(tmp, inUse, !!opts.dryRun));
  if (!out.length) out.push('止めるプロセスはありません');
  return out;
}
