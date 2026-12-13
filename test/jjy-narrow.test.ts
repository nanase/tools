import { describe, expect, it } from 'vitest';
import { cssBlock, readSrc } from './helpers/css';

/* 共通の site.css の選択肢の行（.prow.segr）が 324px 未満で使う組み方と同じ */
const STACKED_ROW =
  /grid-template-columns:var\(--sw\) minmax\(0,1fr\) 24px;grid-template-areas:"sym name rst" "\. val val" "\. sub sub";row-gap:4px;padding-bottom:8px/;
const WRAPPED_BUTTONS = /\.seg:not\(:has\(button:nth-child\(4\)\)\) button\{white-space:normal;line-height:1\.15\}/;

describe('選択肢の行（.prow.segr.opt）は記号の列が広い分、348px 未満で段を分ける', () => {
  /* 記号の列 2.9rem + 項目名 + 値 186px + ↺ で 348px 必要。共通の 324px 未満では足りず、画面の幅 390px で行が 20px はみ出す */
  const css = readSrc('tools/jjy/style.css');
  const narrow = cssBlock(css, '@container (max-width:347.98px)');
  it('枠が 348px 未満のとき、区切りボタンを項目名の下の段へ置く', () => {
    expect(narrow).not.toBeNull();
    expect(narrow).toMatch(STACKED_ROW);
    expect(narrow).toMatch(/\.prow\.segr\.opt\{/);
  });
  it('ボタンが 3 つ以下の行だけ、ボタンの中で折り返す', () => {
    expect(narrow).toMatch(WRAPPED_BUTTONS);
  });
  it('記号の列の幅を決める指定（.prow.opt の --sw）の後に書く', () => {
    expect(css.indexOf('@container (max-width:347.98px)')).toBeGreaterThan(css.indexOf('.prow.opt{--sw:3.3rem}'));
  });
});
