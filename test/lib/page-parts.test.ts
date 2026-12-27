import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/* セグメントボタンの群・表示値の行・パラメータ表の行・ファイルの行は、部品（components/Seg・ReadBar・Row・FilePick）で作る。design/components.md */
const SRC = new URL('../../src/', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, SRC), 'utf8');
const walk = (dir: string, ext: RegExp): string[] =>
  readdirSync(new URL(dir, SRC), { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? walk(`${dir}${d.name}/`, ext) : ext.test(d.name) ? [`${dir}${d.name}`] : [],
  );
const astro = ['pages/', 'tools/', 'components/'].flatMap((d) => walk(d, /\.astro$/));

/** div・span の開きタグ（属性の {式} の中の > は飛ばす） */
const OPEN = /<(div|span)\b(?:[^>{]|\{[^}]*\})*>/g;

/** タグが name のクラスを持つか（class="…" の語、class:list={[…]} の '…' の中の語） */
function hasClass(tag: string, name: string): boolean {
  const word = new RegExp(`(^|\\s)${name}(\\s|$)`);
  const plain = tag.match(/\bclass="([^"]*)"/)?.[1];
  const list = [...(tag.match(/\bclass:list=\{([^}]*)\}/)?.[1] ?? '').matchAll(/'([^']*)'/g)].map((m) => m[1]);
  return [plain, ...list].some((c) => c !== undefined && word.test(c));
}

/** name のクラスを持つ div・span の開きタグを「ファイル: タグの先頭」で返す（skip のファイルは見ない） */
const withClass = (name: string, skip: readonly string[]) =>
  astro
    .filter((f) => !skip.includes(f))
    .flatMap((f) =>
      [...read(f).matchAll(OPEN)].filter((m) => hasClass(m[0], name)).map((m) => `${f}: ${m[0].slice(0, 80)}`),
    );

/** start の開きタグから、対応する閉じタグまで。自分で閉じるタグ（<div … />）はそのタグだけ */
function block(src: string, start: number, tag: string): string {
  const re = new RegExp(`<${tag}\\b(?:[^>{]|\\{[^}]*\\})*>|</${tag}>`, 'g');
  re.lastIndex = start;
  let depth = 0;
  for (let m = re.exec(src); m; m = re.exec(src)) {
    if (m[0].endsWith('/>')) {
      if (depth === 0) return m[0];
      continue;
    }
    depth += m[0].startsWith('</') ? -1 : 1;
    if (depth === 0) return src.slice(start, m.index + m[0].length);
  }
  return src.slice(start);
}

/**
 * Seg で作らない群（ファイル#id。id が無いか式なら ファイル#class）。ボタンの中にマークや図を描く群（向きの「が上」、
 * 波形の図、色のマーク、鍵盤の数、リズムマシンの「自動のフィルなし」）は、表示を文字で渡す Seg に合わないので手で書く。
 * gif・image-corruption の .seg は、選択肢の群とファイルのボタンを 1 つの枠に並べる
 */
const OWN_SEG = [
  'pages/moon.astro#p-or',
  'pages/jupiter.astro#p-or',
  'pages/saturn.astro#p-or',
  'pages/fft.astro#ff-part',
  'pages/clustering.astro#cl-br',
  'pages/organ.astro#p-cd',
  'pages/piano.astro#p-sg',
  'pages/regex.astro#rx-view',
  'tools/fm-synth/Operators.astro#seg op-w',
  'pages/gif.astro#seg gf-srcb',
  'pages/image-corruption.astro#seg ic-srcb',
  'pages/rhythm-machine.astro#rm-every',
];

describe('ページの部品', () => {
  it('選択肢の群（button[data-v] を持つ .seg）は Seg で作る', () => {
    const found = astro
      .filter((f) => f !== 'components/Seg.astro')
      .flatMap((f) => {
        const src = read(f);
        return [...src.matchAll(OPEN)]
          .filter((m) => hasClass(m[0], 'seg') && block(src, m.index, m[1]).includes('data-v='))
          .map((m) => `${f}#${(m[0].match(/\bid="([^"]*)"/) ?? m[0].match(/\bclass="([^"]*)"/))?.[1] ?? m[0]}`);
      });
    expect(found.filter((k) => !OWN_SEG.includes(k))).toEqual([]);
    /* 部品へ替えた群を一覧に残さない */
    expect(OWN_SEG.filter((k) => !found.includes(k))).toEqual([]);
  });

  it('表示値の行は ReadBar で作る', () => {
    expect(withClass('rdbar', ['components/ReadBar.astro'])).toEqual([]);
  });

  it('パラメータ表の行の外枠（記号と項目名）は Row・ChoiceRow・ParamRow で作る', () => {
    /* ExcludeRow は項目名に式と文字を混ぜ、入力欄を自分で持つ数値の行なので手で書く */
    const own = [
      'components/Row.astro',
      'components/ChoiceRow.astro',
      'components/ParamRow.astro',
      'tools/passive-combination/ExcludeRow.astro',
    ];
    expect(withClass('c-sym', own)).toEqual([]);
  });

  it('「ファイル」の行は FilePick で作る', () => {
    /* jjy-decoder は「受信」の行の中で、マイクとファイルのボタンを入れ替えて出すので手で書く */
    const own = ['components/FilePick.astro', 'pages/jjy-decoder.astro'];
    const bad = astro
      .filter((f) => !own.includes(f))
      .filter((f) => /id="p-file"|ファイルを選択<\/button>\s*<\/div>\s*<input type="file"/.test(read(f)));
    expect(bad).toEqual([]);
  });
});
