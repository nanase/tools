import { describe, expect, it } from 'vitest';
import { diffRec, group } from '../../scripts/style-diff';
import type { StyleRec } from '../../scripts/style-page';
import { scanRules, unusedReport } from '../../scripts/style-usage';

const PROPS = ['color', 'margin'];

/** 要素 [親, タグ, 順, 目印, x, y, 幅, 高さ, 値の組] を並べた記録 */
function rec(els: (string | number)[][], sigs: string[][], pseudo: (string | number)[][] = []): StyleRec {
  return { doc: [1280, 900], els, pseudo, sigs };
}
const base = () =>
  rec(
    [
      [-1, 'html', 1, 'html', 0, 0, 1280, 900, 0],
      [0, 'body', 1, 'body', 0, 0, 1280, 900, 0],
      [1, 'p', 1, 'p.a', 8, 8, 100, 20, 1],
    ],
    [
      ['rgb(0, 0, 0)', '0px'],
      ['rgb(255, 0, 0)', '4px'],
    ],
  );

describe('diffRec', () => {
  it('同じ記録は差がない', () => {
    expect(diffRec(PROPS, base(), base())).toEqual([]);
  });

  it('クラス名の付け替えは差にならない', () => {
    const b = base();
    (b.els[2] as (string | number)[])[3] = 'p.renamed';
    expect(diffRec(PROPS, base(), b)).toEqual([]);
  });

  it('値の組の番号が違っても、値が同じなら差にならない', () => {
    const b = rec(
      [
        [-1, 'html', 1, 'html', 0, 0, 1280, 900, 0],
        [0, 'body', 1, 'body', 0, 0, 1280, 900, 0],
        [1, 'p', 1, 'p.a', 8, 8, 100, 20, 2],
      ],
      [['rgb(0, 0, 0)', '0px'], ['unused'], ['rgb(255, 0, 0)', '4px']],
    );
    expect(diffRec(PROPS, base(), b)).toEqual([]);
  });

  it('プロパティの値が変わった要素を、プロパティ名と前後の値で示す', () => {
    const b = base();
    b.sigs[1] = ['rgb(0, 0, 255)', '4px'];
    const out = diffRec(PROPS, base(), b);
    expect(out.map((c) => c.key)).toEqual(['color: rgb(255, 0, 0) → rgb(0, 0, 255)']);
    expect(out[0]?.where).toContain('p.a');
  });

  it('矩形・文書の大きさ・要素の増減を見つける', () => {
    const b = base();
    (b.els[2] as (string | number)[])[6] = 101;
    b.doc = [1280, 1000];
    b.els.push([1, 'span', 2, 'span', 0, 0, 0, 0, 0]);
    const keys = diffRec(PROPS, base(), b).map((c) => c.key);
    expect(keys).toContain('位置か大きさが変わった');
    expect(keys).toContain('文書の大きさ 1280x900 → 1280x1000');
    expect(keys).toContain('要素が増えた');
    expect(diffRec(PROPS, b, base()).map((c) => c.key)).toContain('要素が無くなった');
  });

  it('::before・::after は要素の道筋と名前で突き合わせる', () => {
    const a = base();
    a.pseudo = [[2, '::before', 1]];
    const b = base();
    b.pseudo = [[2, '::before', 0]];
    const out = diffRec(PROPS, a, b);
    expect(out.map((c) => c.key)).toEqual(['color: rgb(255, 0, 0) → rgb(0, 0, 0)', 'margin: 4px → 0px']);
    expect(out[0]?.where).toContain('::before');
  });
});

describe('group', () => {
  it('同じ変化を数え、多い順に並べて、例を 2 つまで残す', () => {
    const g = group([
      { key: 'a', where: '1' },
      { key: 'b', where: '2' },
      { key: 'b', where: '3' },
      { key: 'b', where: '4' },
    ]);
    expect(g).toEqual([
      { key: 'b', n: 3, samples: ['2', '3'] },
      { key: 'a', n: 1, samples: ['1'] },
    ]);
  });
});

describe('scanRules', () => {
  it('スタイルの規則だけを数え、@media の中は数え、@keyframes の中は数えない', () => {
    const css =
      '/* {x} */.a{b:c}@media (min-width:1px){.d{e:f}}@keyframes k{from{g:h}to{g:i}}@font-face{font-family:x}.s{content:"}{"}';
    const r = scanRules(css).map((x) => css.slice(x.start, x.end));
    expect(r).toEqual(['.a{b:c}', '.d{e:f}', '.s{content:"}{"}']);
  });
});

describe('unusedReport', () => {
  const text =
    '.a{color:red}.dead{color:red}@media (max-width:600px){.gone-x{margin:0}}.btn:hover{color:blue}.dyn-1{color:red}.k-hdr{color:red}.alive a,.dead2 b{margin:0}';
  const at = (s: string) => text.indexOf(s);
  const u = {
    sheets: new Map([
      [
        '/tools/_astro/page.AbCd1234.css',
        {
          text,
          used: new Set([at('.a{')]),
        },
      ],
    ]),
  };
  const files = [
    { path: 'src/pages/x.astro', text: '<p class="a btn dyn-1 alive">' },
    { path: 'src/tools/x/client.ts', text: ['el.className = `k-', '$', '{kind}`;'].join('') },
    { path: 'src/tools/x/style.css', text: '.dead{color:red}' },
  ];

  it('使われなかった規則を、名前がソースにあるか・状態の規則かで分ける', () => {
    const r = unusedReport(u, files);
    expect(r.count).toBe(6);
    const [, absent = '', dynamic = '', present = '', state = ''] = r.text.split(/^## /m);
    expect(absent).toContain('.dead');
    expect(absent).toContain('[ソースに .dead なし]');
    expect(absent).toContain('@media (max-width:600px)');
    expect(absent).toContain('.gone-x');
    expect(dynamic).toContain('.k-hdr');
    expect(absent).not.toContain('.k-hdr');
    expect(present).toContain('.dyn-1');
    /* 「,」で並べたセレクタは、片方に名前がソースにあれば、ソースにない規則とみなさない */
    expect(present).toContain('.alive a,.dead2 b');
    expect(absent).not.toContain('.dead2');
    expect(state).toContain('.btn:hover');
  });

  it('dist のハッシュを消し、ソースの CSS の場所を添える', () => {
    const r = unusedReport(u, files);
    expect(r.text).toContain('_astro/page.[ハッシュ].css');
    expect(r.text).toContain('← src/tools/x/style.css');
  });
});
