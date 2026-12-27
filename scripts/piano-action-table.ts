/**
 * ピアノのアクションの整調の表（ほかの値が標準のときに、打鍵がうまくいくか）を作り直す。
 * 動きのモデル（model.ts・sim.ts）か、整調の値の並び（params.ts の REGS）を変えたら実行する（20 秒ほど）。
 * 使い方: bun run data:piano-action-table [整調の名前 …]。名前を渡さなければ全部を調べて judge-table.ts へ書く。
 * 渡せば、その行だけを標準出力へ出す。
 *
 * 連打できるかどうかの境目の近くでは、Math 関数の末尾の桁で答えが変わる。Bun（JavaScriptCore）と
 * Chrome（V8）では桁が違うので、使う人の多い Chrome に合わせて V8 で計算する。
 * このため Bun ではまとめるだけにし、行ごとに Node を起こして同時に調べる
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { judge, type Trouble } from '../src/tools/piano-action/judge';
import { REG0 } from '../src/tools/piano-action/model';
import { REGS, type RegKey, toReg } from '../src/tools/piano-action/params';

const CODE: Record<Trouble, string> = { '': '-', block: 'b', miss: 'm', hit2: '2', fail: 'f', shaky: 's' };
const row = (d: (typeof REGS)[number]) => {
  const v0 = Object.fromEntries(REGS.map((x) => [x.k, x.v])) as Record<RegKey, number>;
  const cells = (typeof d.list === 'function' ? d.list() : (d.list ?? [])).map((x) => {
    const v = judge(toReg({ ...v0, [d.k]: x }));
    return `${x}:${v.map((t) => CODE[t]).join('')}`;
  });
  return `  ${d.k}: '${cells.join(' ')}',`;
};
if (
  JSON.stringify(toReg(Object.fromEntries(REGS.map((d) => [d.k, d.v])) as Record<RegKey, number>)) !==
  JSON.stringify(REG0)
)
  throw new Error('params.ts の標準の値が model.ts の REG0 と違う');

/** Node で 1 行を調べる */
const rowInNode = (js: string, k: string) =>
  new Promise<string>((ok, ng) => {
    let out = '';
    const p = spawn('node', [js, k], { stdio: ['ignore', 'pipe', 'inherit'] });
    p.stdout.on('data', (b: Buffer) => {
      out += b.toString('utf8');
    });
    p.on('error', ng);
    p.on('close', (code) => (code ? ng(new Error(`${k} の計算が止まった`)) : ok(out.trimEnd())));
  });

const only = process.argv.slice(2);
if (!process.versions.bun) for (const d of REGS.filter((x) => only.includes(x.k))) console.log(row(d));
else {
  const dir = mkdtempSync(join(tmpdir(), 'piano-action-table-')),
    js = join(dir, 'table.mjs');
  const b = spawnSync(process.execPath, ['build', fileURLToPath(import.meta.url), '--target=node', `--outfile=${js}`], {
    encoding: 'utf8',
  });
  if (b.status) throw new Error(b.stderr);
  const rows = (
    await Promise.all(REGS.filter((d) => !only.length || only.includes(d.k)).map((d) => rowInNode(js, d.k)))
  ).join('\n');
  rmSync(dir, { recursive: true });
  if (!only.length) write(rows);
  console.log(rows);
}

function write(rows: string): void {
  const file = new URL('../src/tools/piano-action/judge-table.ts', import.meta.url);
  writeFileSync(
    file,
    `/**
 * 整調の値ごとに、打鍵がうまくいくか（ほかの値は標準）。bun run data:piano-action-table で作る。手で書き換えない。
 * 「値:強く・弱く・連打」の順で、- は正常、b はブロッキング、m は空振り、2 は 2 度打ち、f は連打できない、s は押し直す間によっては連打できない
 */
import type { Trouble, Verdict } from './judge';
import type { RegKey } from './params';

const RAW: Record<RegKey, string> = {
${rows}
};
const MEAN: Record<string, Trouble> = { '-': '', b: 'block', m: 'miss', 2: 'hit2', f: 'fail', s: 'shaky' };
const read = (s: string): [number, Verdict][] =>
  s.split(' ').map((c) => {
    const [x, v] = c.split(':');
    return [Number(x), [MEAN[v[0]], MEAN[v[1]], MEAN[v[2]]]];
  });
export const TABLE = Object.fromEntries(Object.entries(RAW).map(([k, s]) => [k, read(s)])) as Record<
  RegKey,
  [number, Verdict][]
>;
`,
  );
}
