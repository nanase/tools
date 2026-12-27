import { describe, expect, it } from 'vitest';
import { cssBlock, readSrc } from '../helpers/css';

const site = readSrc('styles/site.css');

describe('数値の行（.prow.num）を狭いパネルに置いたとき', () => {
  /* 値の欄 150px・単位・↺ と並べると、枠（.ptab など）が 328px 未満では項目名の欄が 68px を切り、
     画面の幅 320px では 0px、360px では 38px になって 1 字ずつ縦に折れていた */
  const body = cssBlock(site, '@container (max-width:327.98px)');
  it('パネルが 328px 未満のときだけ、項目名を上の段へ置き、値の欄と単位をその下の段へ置く', () => {
    expect(body).not.toBeNull();
    expect(body).toMatch(
      /\.prow\.num\{grid-template-columns:var\(--sw\) minmax\(0,1fr\) var\(--uw\) 24px;grid-template-areas:"sym name name rst" "\. val unit unit" "\. sub sub sub"/,
    );
  });
  it('段が増えても、行の間を取る', () => {
    expect(body).toMatch(/row-gap:4px/);
  });
  it('欄だけにした FM 音源のセル（328px より狭い）は、段の間を足さない', () => {
    expect(readSrc('tools/fm-synth/style.css')).toMatch(/:is\(\.op-c,\.op-e\) \.prow\{[^}]*row-gap:normal/);
  });
});
