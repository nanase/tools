import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(new URL(`../../src/${p}`, import.meta.url), 'utf8');
const site = read('styles/site.css');

/** @container (<条件>){<本体>} の本体。入れ子の {} を数えて切り出す */
function containerBody(css: string, cond: string): string | null {
  const head = css.indexOf(`@container (${cond}){`);
  if (head < 0) return null;
  let i = css.indexOf('{', head),
    depth = 0;
  const from = i + 1;
  for (; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) return css.slice(from, i);
  }
  return null;
}

describe('選択肢の行（.prow.segr）の狭い枠', () => {
  /* 値の欄は 186px（--fw 150 + --uw 28 + 8）より狭くならず、記号・項目名・↺ と並べると表の枠（.ptab）が 324px 未満で収まらない。
     画面の幅 320px では、ページが 355px へ横にあふれていた */
  const body = containerBody(site, 'max-width:323.98px');
  it('枠が 324px 未満のときだけ、区切りボタンを項目名の下の段へ置く', () => {
    expect(body).not.toBeNull();
    expect(body).toMatch(
      /\.prow\.segr\{grid-template-columns:var\(--sw\) minmax\(0,1fr\) 24px;grid-template-areas:"sym name rst" "\. val val" "\. sub sub"/,
    );
  });
  it('段が増えても、行の間と下の余白を取る', () => {
    expect(body).toMatch(/row-gap:4px/);
    expect(body).toMatch(/padding-bottom:8px/);
  });
  it('ボタンが 3 つ以下の行だけ、入りきらない選択肢をボタンの中で折り返す', () => {
    /* 4 つ以上の行は今までどおり折り返さない（「適応」「試験図」が 1 字ずつ縦に折れる） */
    expect(body).toMatch(
      /\.prow\.segr \.c-val \.seg:not\(:has\(button:nth-child\(4\)\)\) button\{white-space:normal;line-height:1\.15\}/,
    );
  });
  it('並べる指定の後に書く（同じ重みなので、後のものが勝つ）', () => {
    const wide = site.indexOf('.prow.segr{grid-template-columns:var(--sw) minmax(4.5em,1fr)');
    const narrow = site.indexOf('@container (max-width:323.98px){');
    expect(wide).toBeGreaterThan(-1);
    expect(narrow).toBeGreaterThan(wide);
  });
});

describe('選択肢の長い行（.prow.segr.long）', () => {
  /* 値の欄は枠の幅から約 144px しか取れず、画面の幅 412px（枠 350px）では長い選択肢の並びの文字が切れていた */
  const body = containerBody(site, 'max-width:439.98px');
  it('枠が 440px 未満のときは、long の行だけ区切りボタンを項目名の下の段へ置く', () => {
    expect(body).not.toBeNull();
    expect(body).toMatch(
      /\.prow\.segr\.long\{grid-template-columns:var\(--sw\) minmax\(0,1fr\) 24px;grid-template-areas:"sym name rst" "\. val val" "\. sub sub";row-gap:4px;padding-bottom:8px\}/,
    );
    /* long の付かない行は、324px 未満の規則のまま */
    expect(body).not.toMatch(/\.prow\.segr\{/);
  });
  it('並べる指定の後に書く', () => {
    const wide = site.indexOf('.prow.segr{grid-template-columns:var(--sw) minmax(4.5em,1fr)');
    const long = site.indexOf('@container (max-width:439.98px){');
    expect(long).toBeGreaterThan(wide);
  });
  it('ChoiceRow は long を渡した行に long のクラスを付ける', () => {
    expect(read('components/ChoiceRow.astro')).toMatch(
      /class:list=\{\['prow', 'chr', chips \|\| wide \? 'wide' : 'segr', \{ long \}, cls\]\}/,
    );
  });
});
