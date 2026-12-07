/**
 * ページが読み込むファイルをたどり、音を出す API（AudioContext など）を使うページを探す。
 * scripts/audio-golden.ts の uncovered が、場面のないページを出すために使う
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const AUDIO = /\b(AudioContext|webkitAudioContext|AudioWorkletNode|createMediaElementSource)\b|\bnew Audio\(/;
/** import の別名（tsconfig.json の paths） */
const ALIAS: [string, string][] = [
  ['@lib/', 'src/lib/'],
  ['@components/', 'src/components/'],
];

const file = (p: string) => existsSync(p) && statSync(p).isFile();

function resolveImport(from: string, spec: string): string | null {
  let base: string;
  const al = ALIAS.find(([a]) => spec.startsWith(a));
  if (al) base = join(ROOT, al[1], spec.slice(al[0].length));
  else if (spec.startsWith('.')) base = resolve(dirname(from), spec);
  else return null;
  base = base.split('?')[0] as string;
  return [base, `${base}.ts`, `${base}.astro`, `${base}.js`, join(base, 'index.ts')].find(file) ?? null;
}

/** 読み込むファイルの集まり（.astro・.ts・.js だけたどる） */
function closure(entry: string): Set<string> {
  const seen = new Set<string>(),
    queue = [entry];
  for (let f = queue.pop(); f; f = queue.pop()) {
    if (seen.has(f)) continue;
    seen.add(f);
    if (!/\.(ts|astro|js)$/.test(f)) continue;
    for (const m of readFileSync(f, 'utf8').matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
      const r = resolveImport(f, m[1] as string);
      if (r) queue.push(r);
    }
  }
  return seen;
}

/**
 * 音を出す API を使うファイルを読み込むのに、場面のないページ。場面のあるページは、場面の名前か scene.page で決まる。
 * [ページ, 音の API を使うファイル（リポジトリの直下からの相対パス）] の並び
 */
export function uncovered(sceneNames: string[], pageOf: (scene: string) => string): [string, string[]][] {
  const covered = new Set(sceneNames.map(pageOf)),
    out: [string, string[]][] = [];
  for (const f of readdirSync(join(ROOT, 'src/pages')).sort()) {
    if (!f.endsWith('.astro')) continue;
    const page = f.slice(0, -6);
    if (covered.has(page)) continue;
    const hits = [...closure(join(ROOT, 'src/pages', f))]
      .filter((x) => /\.(ts|js)$/.test(x) && AUDIO.test(readFileSync(x, 'utf8')))
      .map((x) => relative(ROOT, x).split(sep).join('/'));
    if (hits.length) out.push([page, hits]);
  }
  return out;
}
