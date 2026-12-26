/**
 * 案の画面を組み立て、1 つの HTML にまとめる。
 *
 *   bun build.ts <リポジトリの写し> <1|2> [--full]
 *
 * 写しは使い捨てのものを渡す。案のファイルを重ね、ほかのページを消してからビルドするためである。
 * 写しでは先に `bun install` を済ませておく。録音の切り出しに ffmpeg を使う。
 * --full を付けると、録音の 4 つを 4 秒ずつ全部入れる（付けなければ朗読とピアノの 2 秒だけ）。
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const HERE = resolve(import.meta.dir, '..'),
  [to = '', round = ''] = process.argv.slice(2).filter((a) => !a.startsWith('--')),
  full = process.argv.includes('--full'),
  R = resolve(to),
  read = (p: string) => readFileSync(p, 'utf8');
if (!to || !/^[12]$/.test(round) || !existsSync(join(R, 'src/data/tools.ts'))) throw new Error('使い方: bun build.ts <リポジトリの写し> <1|2> [--full]');
if (realpathSync(R) === realpathSync(resolve(HERE, '../../..'))) throw new Error('この作業ツリーではなく、使い捨ての写しを渡してください');

const T = join(R, 'src/tools/flac'),
  notes = JSON.parse(read(join(HERE, `src-${round}/notes.json`))) as {
    title: string;
    cards: { d: string; s: string }[];
    pages: { k: string; label: string; about: string; look: string[] }[];
  };

/* 1. 案のファイルを重ねる */
rmSync(T, { recursive: true, force: true });
rmSync(join(R, 'src/pages'), { recursive: true, force: true });
mkdirSync(join(T, 'clips'), { recursive: true });
mkdirSync(join(R, 'src/pages'), { recursive: true });
for (const dir of ['src', `src-${round}`])
  for (const f of readdirSync(join(HERE, dir))) {
    if (f === 'build.ts' || f === 'shell.html' || f === 'notes.json') continue;
    cpSync(join(HERE, dir, f), f.startsWith('fl-') ? join(R, 'src/pages', f) : join(T, f));
  }
for (const k of 'abc') cpSync(join(HERE, `card/fc${k}-${round}.ts`), join(R, `src/lib/cards/arts/fc${k}.ts`));
writeFileSync(join(T, 'card-names.json'), JSON.stringify(notes.cards.map((c) => c.s)));

/* 2. 一覧とカードの図柄に、案の行を足す。2 回目に動かしたときは前の行を外す */
const patch = (p: string, f: (s: string) => string) => {
  const s = read(join(R, p)).replace(/\/\* flac:start \*\/[\s\S]*?\/\* flac:end \*\/\n/g, ''),
    t = f(s);
  if (s === t) throw new Error(`${p} に書き足す場所が見つかりません`);
  writeFileSync(join(R, p), t);
};
const mark = (s: string) => `/* flac:start */\n${s}/* flac:end */\n`;
patch('src/data/tools.ts', (s) =>
  s.replace('] as const satisfies readonly ToolDef[];', (m) =>
    mark(notes.cards.map((c, i) => `  { id: 'fl-${'abc'[i]}', c: '音声形式', t: 'FLAC', d: '${c.d}', ic: 'fc${'abc'[i]}', r: ['pcm', 'adpcm', 'mp3', 'png'], k: 'flac' },\n`).join('')) + m,
  ),
);
patch('src/data/card-art.ts', (s) =>
  s
    .replace(/import \* as bat from[^\n]*\n/, (m) => m + mark([...'abc'].map((k) => `import * as fc${k} from '@lib/cards/arts/fc${k}';\n`).join('')))
    .replace('  bat,\n', (m) => m + mark('  fca,\n  fcb,\n  fcc,\n')),
);

/* 3. 録音を切り出し、案の圧縮で小さくする */
const { encode } = (await import(join(T, 'codec.ts'))) as typeof import('./codec');
const CLIPS = [
  ['voice', 6, 1],
  ['piano', 0.3, 2],
  ['jazz', 96, 2],
  ['techno', 60, 2],
] as const;
for (const [name, at, ch] of CLIPS) {
  if (!full && (name === 'jazz' || name === 'techno')) continue;
  const p = Bun.spawnSync(['ffmpeg', '-v', 'error', '-ss', String(at), '-t', full ? '4' : '2', '-i', join(R, `public/fm-radio/${name}.m4a`), '-ac', String(ch), '-ar', '44100', '-f', 's16le', '-']);
  if (p.exitCode) throw new Error(p.stderr.toString());
  const a = new Int16Array(new Uint8Array(p.stdout).buffer),
    x = Array.from({ length: ch }, (_, c) => Int32Array.from({ length: a.length / ch }, (_, i) => a[i * ch + c])),
    b = encode(x, { fs: 44100, block: 4096, method: { kind: 'auto' }, pair: true }).bytes;
  writeFileSync(join(T, 'clips', `${name}.ts`), `export default \`${Buffer.from(b).toString('base64')}\`;\n`);
}
if (!full) {
  const p = join(T, 'sounds.ts'),
    s = read(p),
    t = s.replace(/^.*(?:'jazz'|'techno'|jazz: \(\)|techno: \(\)).*\n/gm, '');
  if (s.split('\n').length - t.split('\n').length !== 4) throw new Error('sounds.ts から録音 2 つの行を外せません');
  writeFileSync(p, t);
}

/* 4. ビルドする */
rmSync(join(R, 'dist'), { recursive: true, force: true });
const b = Bun.spawnSync(['bun', 'run', 'build'], { cwd: R, stdout: 'inherit', stderr: 'inherit' });
if (b.exitCode) throw new Error('ビルドに失敗しました');

/* 5. 1 つの HTML にまとめる。スクリプトは画面ごと、Worker と CSS は全体で 1 つずつ持つ */
const A = join(R, 'dist/_astro'),
  tmp = mkdtempSync(join(tmpdir(), 'flac-')),
  WORKER = /new Worker\(new URL\([`"']([^`"']+)[`"'],[^)]*\),\{type:[`"']module[`"']\}\)/g,
  used = new Set<string>(),
  arts = new Set([...read(join(R, 'dist/fl-k/index.html')).matchAll(/data-art="([\w-]+)"/g)].map((m) => m[1]));
for (const f of readdirSync(A))
  if (f.endsWith('.js'))
    writeFileSync(
      join(tmp, f),
      read(join(A, f))
        .replace(WORKER, (_, u: string) => {
          const n = u.split('/').at(-1) as string;
          used.add(n);
          return `flacWorker("${n}")`;
        })
        /* 先読みの一覧。1 つにまとめた後は要らない */
        .replace(/m\.f=\[[^\]]*\]/, 'm.f=[]')
        .replace(/__vite__mapDeps\(\[[^\]]*\]\)/g, '[]')
        /* カードの画面に出さない図柄は入れない */
        .replace(/import\(([`"'])\.\/([\w-]+)\.[\w-]+\.js\1\)/g, (m, _, n: string) => (existsSync(join(R, `src/lib/cards/arts/${n}.ts`)) && !arts.has(n) ? 'Promise.resolve({})' : m)),
    );
/* Worker は通常の形式にする。モジュール形式は、ファイルを直接開いた画面で動かない */
const bundle = async (f: string, format: 'esm' | 'iife' = 'esm'): Promise<string> => {
  const r = await Bun.build({ entrypoints: [join(tmp, f)], format, minify: { whitespace: true, syntax: true }, target: 'browser' });
  if (!r.success) throw new Error(String(r.logs));
  return r.outputs[0].text();
};
/** 使う書体だけを埋め込み、残りの @font-face は外す */
const css = (f: string): string =>
  read(join(A, f)).replace(/@font-face\s*\{[^}]*\}/g, (m) => {
    const n = m.match(/([\w-]+-latin-[57]00-normal[\w.-]*\.woff2)/)?.[1];
    return n ? m.replace(/url\([^)]*\)/, `url(data:font/woff2;base64,${readFileSync(join(A, n)).toString('base64')})`) : '';
  });
const HIDE =
  '.rel,.rail nav [aria-controls],.rail .menu,.foot,main>section.rel,[aria-labelledby="hd-rel"],#ls-save{display:none!important}.brand{pointer-events:none}';
const sheets: string[][] = [],
  pages: { k: string; label: string; about: string; look: string[]; html: string; css: string; js: string }[] = [];
for (const p of notes.pages) {
  let h = read(join(R, `dist/fl-${p.k}/index.html`));
  sheets.push([...h.matchAll(/<link rel="stylesheet" href="[^"]*\/([^"/]+\.css)"[^>]*>/g)].map((m) => m[1]));
  let js = '';
  for (const m of h.matchAll(/<script type="module" src="[^"]*\/([^"/]+\.js)"[^>]*><\/script>/g))
    if (p.k === 'k' || !/ToolCard|card-motion/.test(m[1])) js += `${await bundle(m[1])}\n`;
  h = h
    .replace(/<script type="module"[^>]*src=[^>]*><\/script>/g, '')
    .replace(/<link rel="(?:canonical|icon|apple-touch-icon|sitemap|manifest|preload|modulepreload|stylesheet)"[^>]*>/g, '')
    .replace(/<meta (?:property="og:|name="twitter:)[^>]*>/g, '')
    /* ツール一覧のメニューの項目 */
    .replace(/<a [^>]*data-ic="[\s\S]*?<\/a>/g, '')
    .replace(/(<a [^>]*?)href="[^"]*"/g, '$1role="link"')
    .replace('</head>', () => `<!--flac:head--><style>${HIDE}</style></head>`)
    .replace('</body>', '<!--flac:body--></body>');
  pages.push({ ...p, html: h, css: '', js });
}
const common = sheets[0].filter((f) => sheets.every((s) => s.includes(f)));
pages.forEach((p, i) => {
  p.css = sheets[i].filter((f) => !common.includes(f)).map(css).join('\n');
});
const workers: Record<string, string> = {};
for (const n of used) if (pages.some((p) => p.js.includes(n))) workers[n] = await bundle(n, 'iife');
rmSync(tmp, { recursive: true, force: true });

const data = JSON.stringify({ note: full ? '' : 'この HTML に入れた録音は、朗読とピアノの 2 秒だけです。', css: common.map(css).join('\n'), workers, pages }).replaceAll('<', '\\u003c'),
  out = read(join(HERE, 'src/shell.html')).replace('@TITLE@', notes.title).replace('@DATA@', () => data),
  bad = out.match(/\/Users\/[^"\s]{0,40}|\/home\/[^"\s]{0,40}|claude\.ai\/[^"\s]{0,40}/);
if (bad) throw new Error(`残してはいけない文字があります: ${bad[0]}`);
mkdirSync(join(HERE, 'mock'), { recursive: true });
writeFileSync(join(HERE, `mock/flac-design-${round}.html`), out);
console.log(`mock/flac-design-${round}.html ${(out.length / 1024).toFixed(0)} KB・Worker ${Object.keys(workers).join(' ')}`);
