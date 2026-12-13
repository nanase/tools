import { describe, expect, it } from 'vitest';
import { cssBlock, readSrc } from './helpers/css';

/* 共通の site.css の選択肢の行（.prow.segr）が 324px 未満で使う組み方と同じ */
const STACKED_ROW =
  /grid-template-columns:var\(--sw\) minmax\(0,1fr\) 24px;grid-template-areas:"sym name rst" "\. val val" "\. sub sub";row-gap:4px;padding-bottom:8px/;
const WRAPPED_BUTTONS = /\.seg:not\(:has\(button:nth-child\(4\)\)\) button\{white-space:normal;line-height:1\.15\}/;

describe('弦の枠（.a-str）の行は単位の列を広げた分、狭い枠で段を分ける', () => {
  /* 単位の列を 2.6rem にした分、選択肢の行は 337px 必要。画面の幅 390px で「調律」「基準の高さ」が 9px はみ出す。
     数値の行は 268px 必要で、画面の幅 320px で 10px はみ出す */
  const css = readSrc('tools/piano/style.css');
  const narrow = cssBlock(css, '@container (max-width:336.98px)');
  it('枠が 337px 未満のとき、選択肢の行の区切りボタンを項目名の下の段へ置く', () => {
    expect(narrow).not.toBeNull();
    expect(narrow).toMatch(STACKED_ROW);
    expect(narrow).toMatch(/\.a-str \.prow\.segr\{/);
  });
  it('ボタンが 3 つ以下の行だけ、ボタンの中で折り返す', () => {
    expect(narrow).toMatch(WRAPPED_BUTTONS);
  });
  it('枠が 268px 未満のとき、数値の行の値の欄を 10px 狭める', () => {
    expect(cssBlock(css, '@container (max-width:267.98px)')).toMatch(/\.a-str \.prow\{--fw:140px\}/);
  });
  it('単位の列を決める指定（.a-str .prow の --uw）の後に書く', () => {
    expect(css.indexOf('@container (max-width:336.98px)')).toBeGreaterThan(css.indexOf('.a-str .prow{--uw:2.6rem}'));
  });
});
