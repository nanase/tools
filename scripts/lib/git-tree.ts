/** git の 1 つの版のファイルを、範囲の計算（scripts/local-checks-scope.ts の Tree）の形で読む */
import { spawnSync } from 'node:child_process';
import type { Tree } from '../local-checks-scope';

export function git(cwd: string, args: string[]): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} が失敗しました: ${r.stderr.trim()}`);
  return r.stdout;
}

/** 中を読むファイル。範囲の計算が読むのは、これに当たるものだけ */
const READ =
  /\.(ts|mts|js|mjs|astro|css)$|^package\.json$|^tsconfig\.json$|^src\/.*\.(json|svg|html)$|^public\/.*\.json$/;

/** rev の版のファイル。文字のファイルは、はじめに cat-file でまとめて読む */
export function gitTree(cwd: string, rev: string): Tree {
  const oids = new Map<string, string>();
  for (const e of git(cwd, ['ls-tree', '-r', '-z', '--full-tree', rev]).split('\0')) {
    const m = /^\d+ blob ([0-9a-f]+)\t([\s\S]+)$/.exec(e);
    if (m) oids.set(m[2], m[1]);
  }
  const want = [...new Set([...oids].filter(([p]) => READ.test(p)).map(([, o]) => o))];
  const r = spawnSync('git', ['cat-file', '--batch'], { cwd, input: `${want.join('\n')}\n`, maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`git cat-file が失敗しました: ${r.stderr.toString().trim()}`);
  const out = r.stdout as Buffer;
  const texts = new Map<string, string>();
  let at = 0;
  while (at < out.length) {
    const nl = out.indexOf(10, at);
    const [oid, , size] = out.subarray(at, nl).toString().split(' ');
    const n = Number(size);
    texts.set(oid, out.subarray(nl + 1, nl + 1 + n).toString('utf8'));
    at = nl + 1 + n + 1;
  }
  const paths = [...oids.keys()];
  return {
    oid: (p) => oids.get(p),
    read: (p) => {
      const o = oids.get(p);
      const t = o === undefined ? undefined : texts.get(o);
      if (t === undefined) throw new Error(`${rev} の ${p} を読めません`);
      return t;
    },
    paths: () => paths,
  };
}
