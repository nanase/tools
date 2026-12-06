/**
 * svg-theme-checker の計算の固定。code（XML と CSS の色分け・行番号・字下げ）・policy（無害化の方針: 要素と属性の検査・CSS と参照の検査・報告）・
 * samples（例の SVG 9 本）・view（テーマの再現・大きさ・表示の位置と倍率）。
 * 木をたどる sanitize・preview・client（DOM）は対象外。例の SVG は長さとハッシュで固定し、色分けは全部の例に通す
 */
import {
  gutterHtml,
  hl,
  hlCss,
  hlHtml,
  indentEdit,
  lineCount,
  newlineEdit,
} from '../../../src/tools/svg-theme-checker/code';
import {
  AT,
  bump,
  checkAttr,
  checkEl,
  cssScan,
  cssType,
  DANGER,
  EL,
  NSNS,
  newReport,
  parseErr,
  type Report,
  refIssue,
  reportText,
  SMIL,
  SVGNS,
  squash,
  XHTML,
  XLNS,
  XMLNS,
} from '../../../src/tools/svg-theme-checker/policy';
import { SAMPLE_GROUPS, SAMPLES } from '../../../src/tools/svg-theme-checker/samples';
import {
  actualView,
  fitView,
  len,
  n4,
  sizeOf,
  themeCss,
  themeMq,
  zoomText,
  zoomView,
} from '../../../src/tools/svg-theme-checker/view';
import { type Scenes, str } from '../support';

const scenes: Scenes = {};
const rep = (r: Report) => ({ d: [...r.d], o: [...r.o] });

/* samples */
scenes['samples/例の一覧'] = () => ({
  SAMPLE_GROUPS,
  例: SAMPLES.map((s) => ({ id: s.id, name: s.name, group: s.group, 本体: str(s.svg), 行数: lineCount(s.svg) })),
});

/* code */
scenes['code/hl 例の全部'] = () => Object.fromEntries(SAMPLES.map((s) => [s.id, str(hl(s.svg))]));
const XML: [string, string][] = [
  ['空', ''],
  ['単純な要素', '<svg width="10" height="20"><rect x="1" y="2"/></svg>'],
  ['コメントと処理命令', '<?xml version="1.0"?><!-- a --><!DOCTYPE svg><svg/>'],
  ['CDATA', '<style><![CDATA[ .a { fill: red; } ]]></style><text>a<![CDATA[<b>]]></text>'],
  [
    'style の中の CSS',
    '<style>@media (prefers-color-scheme: dark) { :root { --a: #fff; } /* c */ .b { fill: var(--a) } }</style>',
  ],
  ['閉じていない', '<svg a="1" b=\'2\' c=3 <g'],
  ['閉じていない属性値', '<svg a="1'],
  ['コメントが閉じない', '<svg><!-- x'],
  ['記号だけ', '< > & "'],
  ['大文字の style', '<STYLE>a{b:c}</STYLE>'],
];
scenes['code/hl 場合別'] = () => Object.fromEntries(XML.map(([n, s]) => [n, hl(s)]));
scenes['code/hl 長すぎる'] = () => {
  const long = `<svg>${'<g/>'.repeat(75001)}</svg>`;
  return { 長さ: long.length, 本体: str(hl(long)) };
};
scenes['code/hlCss'] = () => ({
  通常: hlCss('a, b > c { fill: #fff; stroke: url(#a) } @media (x) { y { z: 1 } }'),
  コメントと文字列: hlCss('a { content: "{;}" /* { } */ ; b: c }'),
  CDATA: hlCss('<![CDATA[ a { b: c } ]]>'),
  閉じない: hlCss('a { b: "c'),
  空: hlCss(''),
});
scenes['code/hlHtml と行'] = () => ({
  末尾の改行: [hlHtml('<a/>\n'), hlHtml('<a/>'), hlHtml('')],
  lineCount: ['', 'a', 'a\n', 'a\nb\n\nc'].map(lineCount),
  gutter: [gutterHtml(3), gutterHtml(5, 2), gutterHtml(0), gutterHtml(2, 9)],
});
scenes['code/字下げ'] = () => {
  const v = 'a\n  b\n\tc\nd\n';
  return {
    tab: [
      [0, 0],
      [1, 1],
      [0, 3],
      [2, 8],
      [0, v.length],
    ].map(([a, b]) => indentEdit(v, a, b, false)),
    shiftTab: [
      [0, 0],
      [4, 4],
      [0, 3],
      [2, 8],
      [0, v.length],
    ].map(([a, b]) => indentEdit(v, a, b, true)),
    末尾改行の選択: indentEdit('a\nb\n', 0, 4, false),
    enter: [
      [1, 1],
      [4, 4],
      [7, 7],
      [3, 5],
    ].map(([a, b]) => newlineEdit(v, a, b)),
  };
};

/* policy */
scenes['policy/定数'] = () => ({
  名前空間: { SVGNS, XLNS, XMLNS, NSNS, XHTML },
  EL: [...EL].sort(),
  DANGER: [...DANGER].sort(),
  SMIL: [...SMIL].sort(),
  AT: [...AT].sort().join(' '),
});
scenes['policy/squash と bump と newReport'] = () => {
  const r = newReport();
  bump(r.d, 'a');
  bump(r.d, 'a');
  bump(r.o, 'b');
  return { squash: ['j a\tv\na\u0001s\u007fcript:', ' # ', '\u3000x'].map(squash), rep: rep(r), 空: rep(newReport()) };
};
scenes['policy/cssScan'] = () => {
  const cases = [
    'fill: red; stroke: #fff',
    '@import url(http://x/a.css);',
    '@IMPORT "a.css"',
    'fill: url(#grad)',
    'fill: url( "#a" )',
    'fill: url(http://example.com/a.png)',
    'fill: url( javascript:alert(1) )',
    'background: image-set("a.png" 1x)',
    'a: expression(alert(1))',
    '-moz-binding: url(x)',
    'behavior : url(x)',
    'b: j\\61 vascript:x',
    'c: u\\72l(http://x)',
    '/* url(http://x) */ fill: red',
    'content: "\\110000"',
    'width: calc(1px + 2px); x: element(#a); y: cross-fade(a, b)',
    '',
  ];
  return cases.map((c) => ({ c, ...cssScan(c) }));
};
scenes['policy/refIssue'] = () =>
  [
    ['#a', 'use'],
    [' # a ', 'use'],
    ['http://x/a.svg', 'use'],
    ['javascript:alert(1)', 'a'],
    ['java\nscript:alert(1)', 'a'],
    ['data:text/html;base64,AAAA', 'a'],
    ['data:image/png;base64,AAAA', 'image'],
    ['data:image/png;base64,AAAA', 'feImage'],
    ['data:image/png;base64,AAAA', 'use'],
    ['data:image/svg+xml;base64,AAAA', 'image'],
    ['data:image/gif;base64,AA$AA', 'image'],
    ['', 'use'],
    ['a.png', 'image'],
  ].map(([v, ln]) => [v, ln, refIssue(v, ln)]);
scenes['policy/checkAttr'] = () => {
  const r = newReport();
  const a = (ns: string | null, local: string, value: string, name = local) => ({ ns, local, name, value });
  const cases: [string, ReturnType<typeof a>, string][] = [
    ['属性 fill', a(null, 'fill', 'red'), 'rect'],
    ['onclick', a(null, 'onclick', 'x()'), 'rect'],
    ['ONLOAD', a(null, 'ONLOAD', 'x()'), 'svg'],
    ['xmlns', a(null, 'xmlns', SVGNS), 'svg'],
    ['xmlns:xlink', a(NSNS, 'xlink', XLNS, 'xmlns:xlink'), 'svg'],
    ['xlink:href 内部', a(XLNS, 'href', '#a', 'xlink:href'), 'use'],
    ['xlink:href 外部', a(XLNS, 'href', 'http://x', 'xlink:href'), 'use'],
    ['href javascript', a(null, 'href', 'javascript:x', 'href'), 'a'],
    ['href data 画像', a(null, 'href', 'data:image/png;base64,AA', 'href'), 'image'],
    ['xml:space', a(XMLNS, 'space', 'preserve', 'xml:space'), 'text'],
    ['xml:lang', a(XMLNS, 'lang', 'ja', 'xml:lang'), 'text'],
    ['xml:base', a(XMLNS, 'base', 'http://x', 'xml:base'), 'svg'],
    ['許可リスト外', a(null, 'data-x', '1'), 'rect'],
    ['名前空間つき', a('urn:x', 'fill', 'red', 'x:fill'), 'rect'],
    ['style 外部参照', a(null, 'style', 'fill: url(http://x); stroke: red'), 'rect'],
    ['fill 外部参照', a(null, 'fill', 'url(http://x)'), 'rect'],
    ['値の javascript', a(null, 'stroke', 'javascript:x'), 'rect'],
    ['値の url(#a)', a(null, 'fill', 'url(#a)'), 'rect'],
  ];
  return {
    結果: cases.map(([n, x, ln]) => [n, checkAttr(x, ln, r)]),
    報告: rep(r),
    報告文: reportText(r),
  };
};
scenes['policy/checkEl'] = () => {
  const r = newReport();
  const cases: [string | null, string, string, string | null][] = [
    [SVGNS, 'rect', 'rect', null],
    [SVGNS, 'a', 'a', null],
    [SVGNS, 'script', 'script', null],
    [SVGNS, 'foreignObject', 'foreignObject', null],
    [SVGNS, 'metadata', 'metadata', null],
    [SVGNS, 'animate', 'animate', 'fill'],
    [SVGNS, 'animate', 'animate', 'href'],
    [SVGNS, 'set', 'set', ' xlink:href '],
    [SVGNS, 'set', 'set', 'onbegin'],
    [SVGNS, 'animateTransform', 'animateTransform', 'transform'],
    [XHTML, 'div', 'xhtml:div', null],
    ['urn:x', 'foo', 'x:foo', null],
    [null, 'bar', 'bar', null],
  ];
  return {
    結果: cases.map(([ns, ln, nn, an]) => [ln, an, checkEl(ns, ln, nn, an, r)]),
    報告: rep(r),
    報告文: reportText(r),
  };
};
scenes['policy/報告文と cssType と parseErr'] = () => {
  const r = newReport();
  for (let i = 0; i < 6; i++) bump(r.o, `<x${i}>`);
  bump(r.o, '<x0>');
  const r2 = newReport();
  bump(r2.o, 'a 属性');
  const r3 = newReport();
  bump(r3.d, '<script>');
  bump(r3.d, '<script>');
  bump(r3.d, 'onclick 属性');
  return {
    報告文: [reportText(newReport()), reportText(r), reportText(r2), reportText(r3)],
    cssType: [null, '', 'text/css', ' TEXT/CSS ', 'text/javascript', 'text/css; charset=utf-8'].map(cssType),
    parseErr: [
      'This page contains the following errors:\nerror on line 3 at column 7: Opening and ending tag mismatch\nBelow is a rendering',
      'XML Parsing Error: not well-formed\nLocation: x\nLine Number 2, Column 5:',
      'Unexpected end\nmore',
      '',
    ].map(parseErr),
  };
};

/* view */
scenes['view/テーマの再現'] = () => ({
  themeMq: [
    '(prefers-color-scheme: dark)',
    '(prefers-color-scheme:light)',
    '( prefers-color-scheme )',
    '(min-width: 100px) and (prefers-color-scheme: dark)',
    'screen',
  ].flatMap((p) => [themeMq(p, 'light'), themeMq(p, 'dark')]),
  themeCss: SAMPLES.map((s) => {
    const css = [...s.svg.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
    return { id: s.id, light: str(themeCss(css, 'light')), dark: str(themeCss(css, 'dark')) };
  }),
  color_scheme: [
    themeCss(':root{color-scheme: light dark}', 'dark'),
    themeCss(':root{color-scheme: light dark}', 'light'),
    themeCss(':root{color-scheme: light}', 'dark'),
    themeCss('a{x-color-scheme: light dark}', 'dark'),
  ],
});
scenes['view/大きさ'] = () => ({
  len: [
    '10',
    '10px',
    '1in',
    '2.54cm',
    '25.4mm',
    '12pt',
    '1pc',
    '.5',
    '1e2',
    '50%',
    '',
    null,
    'abc',
    '+5',
    '-5',
    ' 7 px ',
  ].map(len),
  sizeOf: [
    [null, null, null],
    ['0 0 100 50', null, null],
    ['0 0 100 50', '200', null],
    ['0 0 100 50', null, '10'],
    ['0 0 100 50', '40', '40'],
    ['0 0 100 50', '50%', '20mm'],
    ['0,0,10,40', null, null],
    ['0 0 0 10', null, null],
    [null, '120', '80'],
    [null, '120', null],
    ['0 0 100', null, null],
  ].map(([vb, w, h]) => sizeOf(vb, w, h)),
  n4: [0, 1, 1234.5678, 0.00012345678, 100000.5, -3.1405, 3e10].map(n4),
});
scenes['view/表示の位置と倍率'] = () => ({
  fit: [
    [100, 50, 400, 300],
    [800, 400, 400, 300],
    [400, 300, 400, 300],
    [100, 900, 400, 300],
  ].map(([W, H, w, h]) => fitView(W, H, w, h)),
  actual: actualView(100, 50, 400, 300),
  zoom: [
    zoomView({ x: 10, y: 20, s: 1 }, 100, 100, 2),
    zoomView({ x: 10, y: 20, s: 1 }, 0, 0, 0.5),
    zoomView({ x: 0, y: 0, s: 40 }, 50, 50, 10),
    zoomView({ x: 0, y: 0, s: 0.03 }, 50, 50, 0.1),
  ],
  zoomText: [0.02, 0.0333, 0.5, 0.999, 1, 1.5, 12.34, 64].map(zoomText),
});

export default scenes;
