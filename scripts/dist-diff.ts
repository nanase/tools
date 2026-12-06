/**
 * ビルドした HTML を前後で比べる。リファクタリングで出力が変わっていないことの確かめに使う。
 *
 *   bun run dist-diff save <保存先>          dist の HTML を保存先へ写す（main でビルドしたあとに打つ）
 *   bun run dist-diff <前> [後]              前と後を比べる。後を省くと dist
 *   bun run dist-diff <前> [後] --lines 80   差分を 1 枚あたり 80 行まで出す（既定 40）
 *
 * 前・後は、dist か save で写した保存先。HTML だけを見る（JS・CSS・画像は比べない）。
 * _astro/ のファイル名のハッシュは、現れた順の番号に直してから比べる（scripts/dist-normalize.ts）。
 * 終了コードは、差がなければ 0、あれば 1、使い方の誤りは 2。
 */
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { foldForDiff, normalizeHtml } from './dist-normalize';

const DIST = fileURLToPath(new URL('../dist', import.meta.url));

function usage(msg?: string): never {
  if (msg) console.error(msg);
  console.error('使い方:\n  bun run dist-diff save <保存先>\n  bun run dist-diff <前> [後=dist] [--lines N]');
  process.exit(2);
}

/** dir がフォルダでなければ使い方の誤りとして止める（想定外の例外が終了コード 1 になるのを避ける） */
function needDir(label: string, dir: string): void {
  if (!statSync(dir).isDirectory()) usage(`${label}がフォルダではありません: ${dir}`);
}

/** root の下の .html の相対パス（/ 区切り・並べ替え済み） */
function listHtml(root: string): string[] {
  const out: string[] = [];
  const walk = (rel: string) => {
    for (const e of readdirSync(join(root, rel), { withFileTypes: true })) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(r);
      else if (e.name.endsWith('.html')) out.push(r);
    }
  };
  walk('');
  return out.sort();
}

function save(dest: string) {
  const files = listHtml(DIST);
  if (files.length === 0) usage('dist に HTML がありません。先に bun run build を打ってください');
  if (existsSync(dest)) {
    needDir('保存先', dest);
    if (readdirSync(dest).length > 0) usage(`保存先が空ではありません: ${dest}`);
  }
  for (const f of files) {
    const to = join(dest, f);
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(join(DIST, f), to);
  }
  console.log(`HTML ${files.length} 枚を ${dest} へ写しました`);
}

/** 整形した 2 つの文章の差分（git diff --no-index）の本体部分。@@ から先 */
function diffBody(tmp: string, a: string, b: string): string[] {
  const fa = foldForDiff(a),
    fb = foldForDiff(b);
  if (fa === fb) return ['(タグの間の空白だけの差)'];
  /* 末尾の改行がないと git が「No newline at end of file」を足す */
  writeFileSync(
    join(tmp, 'a'),
    `${fa}
`,
  );
  writeFileSync(
    join(tmp, 'b'),
    `${fb}
`,
  );
  const r = spawnSync('git', ['diff', '--no-index', '--no-ext-diff', '--no-color', '-U1', 'a', 'b'], {
    cwd: tmp,
    encoding: 'utf8',
    maxBuffer: 1 << 28,
  });
  if (r.error) return [`(git で差分を出せません: ${r.error.message})`];
  if (r.status !== 0 && r.status !== 1)
    return [`(git が失敗しました: 終了コード ${r.status} ${(r.stderr ?? '').trim()})`];
  const lines = (r.stdout ?? '').split(/\r?\n/);
  const at = lines.findIndex((l) => l.startsWith('@@'));
  return at < 0 ? lines : lines.slice(at).filter((l) => l !== '');
}

function compare(before: string, after: string, maxLines: number): number {
  for (const [name, dir] of [
    ['前', before],
    ['後', after],
  ] as const) {
    if (!existsSync(dir)) usage(`${name}のフォルダがありません: ${dir}`);
    needDir(name, dir);
  }
  const fb = new Set(listHtml(before)),
    fa = new Set(listHtml(after));
  if (fb.size === 0 || fa.size === 0) usage('HTML が見つかりません');
  const all = [...new Set([...fb, ...fa])].sort(),
    tmp = mkdtempSync(join(tmpdir(), 'dist-diff-'));
  let same = 0,
    changed = 0;
  try {
    for (const f of all) {
      if (!fa.has(f)) {
        console.log(`── 削除 ${f}`);
        changed++;
      } else if (!fb.has(f)) {
        console.log(`── 追加 ${f}`);
        changed++;
      } else {
        const a = normalizeHtml(readFileSync(join(before, f), 'utf8')),
          b = normalizeHtml(readFileSync(join(after, f), 'utf8'));
        if (a === b) {
          same++;
          continue;
        }
        changed++;
        const body = diffBody(tmp, a, b);
        console.log(`── 差分 ${f}`);
        for (const l of body.slice(0, maxLines)) console.log(l.length > 400 ? `${l.slice(0, 400)} …` : l);
        if (body.length > maxLines) console.log(`… 残り ${body.length - maxLines} 行（--lines で増やせます）`);
      }
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  console.log(`\n全 ${all.length} 枚: 一致 ${same}、差分 ${changed}`);
  return changed === 0 ? 0 : 1;
}

const args = process.argv.slice(2);
let maxLines = 40;
const li = args.indexOf('--lines');
if (li >= 0) {
  maxLines = Number(args[li + 1]);
  if (!Number.isInteger(maxLines) || maxLines < 1) usage('--lines には 1 以上の整数を渡してください');
  args.splice(li, 2);
}
if (args[0] === 'save') {
  if (args.length !== 2) usage();
  save(resolve(args[1] as string));
} else {
  if (args.length < 1 || args.length > 2) usage();
  process.exit(compare(resolve(args[0] as string), args[1] ? resolve(args[1]) : DIST, maxLines));
}
