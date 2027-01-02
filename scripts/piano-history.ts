/**
 * 「ピアノの音の改良記録」（/piano/versions/）の音の部品を、当時のコミットのソースから作り直す。
 *
 *   bun run data:piano-history           # 全バージョン
 *   bun run data:piano-history v6        # バージョンを選ぶ
 *   bun run data:piano-history --check   # 書き込まずに、public/piano-history/ と 1 バイトも違わないかを調べる
 *
 * 1 つのバージョンは、ほかのファイルに頼らない 3 本の JS になる（worklet.js・synth.js・host.js）。
 * ソースは git archive で一時フォルダに取り出す。圧縮した JS の形は Bun のバージョンで変わるので、mise の bun で動かす
 */
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { failUsage, takeFlag } from './lib/cli';

/** バージョン → 当時のコミットと、主スレッド側の窓口（scripts/piano-history/） */
const SOURCES: Record<string, { commit: string; host: 'host-1' | 'host-2' }> = {
  v1: { commit: '5f57f5ab', host: 'host-1' },
  v2: { commit: 'eea35728', host: 'host-1' },
  v3: { commit: '326ef5f5', host: 'host-1' },
  v4: { commit: 'a8734565', host: 'host-1' },
  v5: { commit: 'bb97d5be', host: 'host-2' },
  v6: { commit: 'fad4764f', host: 'host-2' },
};

type Loaded = { contents: string; loader: 'ts' };
/** Bun.build のうち、ここで使う分の型 */
interface Plugin {
  name: string;
  setup(b: {
    onResolve(o: { filter: RegExp }, fn: (a: { path: string }) => { path: string; namespace: string }): void;
    onLoad(o: { filter: RegExp; namespace?: string }, fn: (a: { path: string }) => Loaded): void;
  }): void;
}
declare const Bun: {
  build(o: {
    entrypoints: string[];
    plugins: Plugin[];
    minify: boolean;
    target: 'browser';
    format: 'esm';
  }): Promise<{ success: boolean; logs: unknown[]; outputs: { text(): Promise<string> }[] }>;
};

const ROOT = fileURLToPath(new URL('..', import.meta.url)),
  OUT = join(ROOT, 'public/piano-history');
const usage = (msg: string): never => failUsage('使い方: bun run data:piano-history [--check] [バージョン…]', msg);
const args = process.argv.slice(2),
  check = takeFlag(args, '--check');
for (const a of args) if (!Object.hasOwn(SOURCES, a)) usage(`${a} というバージョンはありません`);

function run(cmd: string, argv: string[], cwd: string, input?: Buffer): Buffer {
  const r = spawnSync(cmd, argv, { cwd, input, maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`${cmd} ${argv[0]} が失敗しました: ${r.stderr}`);
  return r.stdout;
}

/** 当時のソースでのファイルの場所。フォルダの分け方はバージョンで違う */
function sourceOf(dir: string, name: string): string | undefined {
  const at = (...ps: string[]) => ps.map((p) => join(dir, 'src', p)).find((p) => existsSync(p));
  if (name === 'reverb') return at('lib/audio/reverb.ts', 'lib/reverb.ts');
  if (['params', 'score', 'velocity'].includes(name)) return at(`tools/piano/${name}.ts`);
  return at(`lib/acoustics/piano/${name}.ts`, `tools/piano/${name}.ts`);
}

/** 当時のワークレットを、このページで動く形に直す。届く指示が同じなら音は変わらない */
function patchWorklet(text: string, id: string): string {
  /* ワークレットの名前は、1 つの AudioContext で 1 度しか登録できない */
  const t = text.replaceAll("'piano-model'", `'piano-${id}'`);
  if (!t.includes("m.type === 'board'")) return t;
  /* v1〜v4 は、響板の指示が届く前に process が動くと止まる。届くまでは無音で待つ */
  const u = t
    .replace('this.e.setBoard(m.d)', '((this as any).bd = true, this.e.setBoard(m.d))')
    .replace('if (!out.length) return true;', 'if (!out.length || !(this as any).bd) return true;');
  if (u.split('as any).bd').length !== 3) throw new Error(`${id} のワークレットの形が違います`);
  return u;
}

/** 窓口の @v/<名前> を当時のソースに向け、音に要らない曲のデータと、当時なかったファイルを空にする */
const fromSource = (dir: string, id: string): Plugin => ({
  name: 'piano-history',
  setup(b) {
    b.onResolve({ filter: /^@v\// }, (a) => {
      const path = sourceOf(dir, a.path.slice(3));
      return path ? { path, namespace: 'file' } : { path: 'none', namespace: 'empty' };
    });
    b.onResolve({ filter: /\/scores\/(?!types)/ }, () => ({ path: 'none', namespace: 'empty' }));
    b.onLoad({ filter: /.*/, namespace: 'empty' }, () => ({ contents: 'export {}', loader: 'ts' }));
    b.onLoad({ filter: /piano\/worklet\.ts$/ }, (a) => ({
      contents: patchWorklet(readFileSync(a.path, 'utf8'), id),
      loader: 'ts',
    }));
  },
});

async function build(id: string, dir: string): Promise<Map<string, string>> {
  const files = new Map<string, string>(),
    entries = [
      ['worklet', sourceOf(dir, 'worklet')],
      ['synth', sourceOf(dir, 'synth')],
      ['host', join(ROOT, `scripts/piano-history/${SOURCES[id].host}.ts`)],
    ] as const;
  for (const [name, entry] of entries) {
    if (!entry) throw new Error(`${id} の ${name} のソースがありません`);
    const r = await Bun.build({
      entrypoints: [entry],
      plugins: [fromSource(dir, id)],
      minify: true,
      target: 'browser',
      format: 'esm',
    });
    if (!r.success) throw new Error(r.logs.join('\n'));
    files.set(`${id}/${name}.js`, await r.outputs[0].text());
  }
  return files;
}

let differ = 0;
for (const id of args.length ? args : Object.keys(SOURCES)) {
  /* macOS の tmpdir() はシンボリックリンクを含む。そのまま渡すと、同じソースが 2 つのモジュールとして入る */
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `piano-history-${id}-`)));
  try {
    run('tar', ['-x', '-C', dir], ROOT, run('git', ['archive', SOURCES[id].commit, 'src', 'tsconfig.json'], ROOT));
    symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'), 'junction');
    for (const [f, text] of await build(id, dir)) {
      const path = join(OUT, f),
        same = existsSync(path) && readFileSync(path, 'utf8') === text;
      if (!same) differ++;
      if (!check && !same) {
        mkdirSync(join(OUT, id), { recursive: true });
        writeFileSync(path, text);
      }
      console.log(`${f}  ${(text.length / 1000).toFixed(1)} kB  ${same ? '同じ' : check ? '違う' : '書き込み'}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
if (check && differ) process.exit(1);
