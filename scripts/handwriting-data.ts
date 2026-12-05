/**
 * 手書き文字認識のページの初期データを作る。
 *
 *   bun scripts/handwriting-data.ts [置き場]
 *
 * 置き場（リポジトリの外のディレクトリ。省略すると OS の一時ディレクトリの nanase-tools-handwriting）に元のファイルがなければ
 * ダウンロードする。zip の展開に unzip（なければ tar）、.Z の展開に gzip を使う。出典と許諾は src/tools/handwriting/SOURCES.md。
 *
 * - UCI の Optical Recognition of Handwritten Digits の 32×32 の元の画像（optdigits-orig.tra）から、数字ごとに PER 件を
 *   ファイル内で等間隔に選ぶ（同じ人の字に偏らないように）
 * - ページと同じ normalize で 16×16 に縮め、4 ビットに詰めて src/tools/handwriting/data.ts に書く
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encode, normalize } from '../src/tools/handwriting/model';

const ZIP = 'https://archive.ics.uci.edu/static/public/80/optical+recognition+of+handwritten+digits.zip';
const PER = 30;

const dir = process.argv[2] ?? join(tmpdir(), 'nanase-tools-handwriting');
mkdirSync(dir, { recursive: true });

const zip = join(dir, 'optdigits.zip');
if (!existsSync(zip)) {
  const r = await fetch(ZIP, { headers: { 'User-Agent': 'nanase-tools-data/1.0' } });
  if (!r.ok) throw new Error(`${ZIP}: ${r.status}`);
  writeFileSync(zip, Buffer.from(await r.arrayBuffer()));
}
const z = join(dir, 'optdigits-orig.tra.Z');
if (!existsSync(z)) {
  try {
    execFileSync('unzip', ['-o', zip, 'optdigits-orig.tra.Z', '-d', dir], { stdio: 'ignore' });
  } catch {
    execFileSync('tar', ['--force-local', '-xf', zip, '-C', dir, 'optdigits-orig.tra.Z']);
  }
}
const text = execFileSync('gzip', ['-dc', z], { maxBuffer: 1 << 26 }).toString('latin1');

/* 32 行の 0/1 のあとに数字だけの行が続く */
const lines = text.split(/\r?\n/),
  all: { d: number; a: Float32Array }[] = [];
for (let i = 0; i + 32 < lines.length; i++) {
  if (!/^[01]{32}$/.test(lines[i])) continue;
  const rows = lines.slice(i, i + 32);
  if (!rows.every((r) => /^[01]{32}$/.test(r)) || !/^\s*\d\s*$/.test(lines[i + 32])) continue;
  const a = new Float32Array(32 * 32);
  rows.forEach((r, y) => {
    for (let x = 0; x < 32; x++) a[y * 32 + x] = r[x] === '1' ? 1 : 0;
  });
  all.push({ d: Number(lines[i + 32].trim()), a });
  i += 32;
}
const by = Array.from({ length: 10 }, (_, d) => all.filter((s) => s.d === d));
if (by.some((s) => s.length < PER)) throw new Error(`数字ごとの件数が足りない: ${by.map((s) => s.length).join(',')}`);

const vs: Float32Array[] = [];
let labels = '';
for (let k = 0; k < PER; k++)
  for (let d = 0; d < 10; d++) {
    const src = by[d][Math.floor(((k + 0.5) * by[d].length) / PER)];
    const v = normalize(src.a, 32, 32);
    if (!v) throw new Error('空の画像');
    vs.push(v);
    labels += d;
  }

const out = fileURLToPath(new URL('../src/tools/handwriting/data.ts', import.meta.url));
writeFileSync(
  out,
  `/**
 * 初期データ: UCI の Optical Recognition of Handwritten Digits（E. Alpaydin, C. Kaynak, 1998, CC BY 4.0）の
 * 32×32 の画像から数字ごとに ${PER} 件を選び、16×16 に縮めた（scripts/handwriting-data.ts が作る。手で直さない）
 */
export const PRESET_LABELS = '${labels}';
export const PRESET = '${encode(vs)}';
`,
);
console.log(`${all.length} 件から ${vs.length} 件を ${out} に書いた`);
