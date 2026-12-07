/**
 * colorcode の計算の固定。model（帯の役割・値と色帯の相互変換・帯の数の切り替え・E 系列の判定）・view（色帯の図と表の文字列）。
 * 色帯は 4・5・6 本帯と、範囲の端・丸めの要る値・表せない値。
 * client.ts・params.ts（入力の定義）は対象外
 */
import { COLORS, type ColorKey } from '../../../src/lib/num/colorcode';
import {
  BAND_COUNTS,
  type Bands,
  type Code,
  devTxt,
  digitsOf,
  E_ROWS,
  eRows,
  fitBands,
  fromValue,
  HI,
  INIT,
  isCode,
  keyOf,
  LO,
  meaning,
  mulTxt,
  ohmsOf,
  optsOf,
  pct,
  pick,
  type Role,
  roleLong,
  roleName,
  rolesOf,
  seriesOf,
  short,
  tolOf,
  tolSig,
  withBands,
} from '../../../src/tools/colorcode/model';
import {
  bandButtons,
  bandsSvg,
  ccChip,
  colorSeq,
  eRowsHtml,
  figFrame,
  figLabel,
  overlaySvg,
  substHtml,
  sw,
} from '../../../src/tools/colorcode/view';
import type { Scenes } from '../support';

/** 見る色帯: 4 本帯（帯なしの許容差を含む）・5 本帯・6 本帯 */
const CODES: Record<string, Code> = {
  '4 本帯 初期': { ...INIT, d: [...INIT.d] },
  '4 本帯 帯なし': { n: 4, d: [1, 0], m: 3, tol: 'no', tc: 'br' },
  '5 本帯': { n: 5, d: [2, 2, 1], m: 0, tol: 'br', tc: 'br' },
  '6 本帯': { n: 6, d: [9, 1, 0], m: -2, tol: 'r', tc: 'b' },
};
const copy = (c: Code): Code => ({ ...c, d: [...c.d] });
/** 色帯を 1 行の文字にする（帯の数・数字・乗数・許容差・温度係数） */
const cs = (c: Code): string => `${c.n}本 ${c.d.join('')}e${c.m} ${c.tol} ${c.tc}`;
const ALL_ROLES: Role[] = ['d0', 'd1', 'd2', 'm', 't', 'tc'];

const scenes: Scenes = {
  /* model: 帯の役割と表記 */
  'model/rolesOf roleName roleLong': () =>
    BAND_COUNTS.map((n) => ({ n, roles: rolesOf(n), names: rolesOf(n).map((r) => [roleName(r), roleLong(r)]) })),
  'model/keyOf meaning optsOf': () =>
    Object.fromEntries(
      Object.entries(CODES).map(([name, c]) => [
        name,
        {
          keys: rolesOf(c.n).map((r) => keyOf(c, r)),
          meaning: rolesOf(c.n).map((r) => [0, 1, 2].map((l) => meaning(r, keyOf(c, r), l as 0 | 1 | 2))),
          opts: rolesOf(c.n).map((r) => optsOf(r, c.n)),
        },
      ]),
    ),
  'model/表記 short pct mulTxt tolSig': () => ({
    short: [0.01, 0.47, 4.7, 4700, 1e6, 2.2e9, 999e9].map(short),
    pct: [0.05, 0.1, 1, 2, 5, 20].map(pct),
    mul: [-3, -2, -1, 0, 1, 3, 6, 9].map(mulTxt),
    tolSig: [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 20].map(tolSig),
  }),
  'model/ohmsOf tolOf digitsOf': () =>
    Object.fromEntries(
      Object.entries(CODES).map(([name, c]) => [name, { ohms: ohmsOf(c), tol: tolOf(c), digits: digitsOf(c) }]),
    ),

  /* model: 保存した値の判定と、色の選び直し */
  'model/isCode': () => {
    const good = copy(CODES['6 本帯']);
    return [
      isCode(good),
      isCode(null),
      isCode('x'),
      isCode({ ...good, n: 7 }),
      isCode({ ...good, d: [0, 1, 2] }),
      isCode({ ...good, d: [1, 1] }),
      isCode({ ...good, m: 11 }),
      isCode({ ...good, tol: 'no' }),
      isCode({ ...copy(CODES['4 本帯 帯なし']) }),
      isCode({ ...good, tc: 'gd' }),
    ];
  },
  'model/pick': () => {
    const base = copy(CODES['6 本帯']),
      keys: [Role, ColorKey][] = [
        ['d0', 'r'],
        ['d1', 'k'],
        ['d2', 'w'],
        ['m', 'sv'],
        ['m', 'k'],
        ['t', 'gd'],
        ['tc', 'o'],
      ];
    return { base: cs(base), picked: keys.map(([r, k]) => `${r}=${k}: ${cs(pick(base, r, k))}`) };
  },

  /* model: 値から色帯・帯の数の切り替え */
  'model/fitBands': () =>
    Object.fromEntries(
      ([4, 5, 6] as Bands[]).map((n) => [
        `${n} 本帯`,
        [4.7, 4700, 4.75, 0.47, 0.475, 0.1, 0.12, 0.123, 100, 123, 99.9e9].map((v) => {
          const f = fitBands(v, n);
          return `${v} -> ${f.n}本 ${f.d.join('')}e${f.m} v=${f.v}`;
        }),
      ]),
    ),
  'model/fromValue': () =>
    Object.fromEntries(
      Object.entries(CODES).map(([name, c]) => [
        name,
        [4700, 4750, 4753, 0.47, 0.473, 0.0123, 0.005, 1e12, 999e9, 1000, 12345].map((v) => {
          const a = fromValue(v, copy(c));
          return `${v} -> ${cs(a.code)} er=${a.er} ${a.note}`;
        }),
      ]),
    ),
  'model/範囲': () => ({
    LO,
    HI,
    BAND_COUNTS,
    from: [fromValue(0, copy(INIT)), fromValue(-5, copy(INIT)), fromValue(HI, copy(INIT))],
  }),
  'model/withBands': () =>
    Object.fromEntries(
      Object.entries(CODES).map(([name, c]) => [
        name,
        BAND_COUNTS.map((n) => {
          const w = withBands(copy(c), n);
          return 'error' in w ? `${n}本: ${w.error}` : `${n}本: ${cs(w.code)} ${w.note}`;
        }),
      ]),
    ),
  'model/withBands 表せない': () => {
    const tiny: Code = { n: 4, d: [1, 2], m: -3, tol: 'gd', tc: 'br' };
    return { five: withBands(tiny, 5), six: withBands(tiny, 6), four: withBands(tiny, 4) };
  },

  /* model: E 系列 */
  'model/E_ROWS seriesOf': () => ({
    rows: E_ROWS,
    series: [1, 2.2, 4.7, 4.75, 10, 100, 1.5e3, 1.05, 1.07, 3.01, 4.99, 1234].map((r) => ({ r, s: seriesOf(r) })),
  }),
  'model/eRows devTxt': () => ({
    hit: eRows(4700),
    miss: eRows(4750),
    edgeLow: eRows(0.01),
    edgeHigh: eRows(999e9),
    dev: [4700, 4300, 5100, 0.9].map((x) => devTxt(x, 4700)),
  }),

  /* view: 図と表の文字列 */
  'view/sw ccChip': () => ({
    sw: (['k', 'br', 'gd', 'no'] as ColorKey[]).map(sw),
    chip: ALL_ROLES.map((r) =>
      optsOf(r, 6)
        .slice(0, 2)
        .map((k, i) => ccChip(r, k, i === 0, i === 1 ? '使えない' : '')),
    ),
    names: Object.keys(COLORS).length,
  }),
  'view/bandsSvg figLabel': () =>
    Object.fromEntries(Object.entries(CODES).map(([name, c]) => [name, { bands: bandsSvg(c), label: figLabel(c) }])),
  'view/figFrame': () => figFrame(),
  'view/overlaySvg bandButtons colorSeq': () =>
    Object.fromEntries(
      Object.entries(CODES).map(([name, c]) => [
        name,
        {
          overlay: overlaySvg(c, 'm'),
          buttons: bandButtons(c, 'm'),
          seq: colorSeq(c),
        },
      ]),
    ),
  'view/eRowsHtml substHtml': () => ({
    hit: eRowsHtml(eRows(4700), 4700),
    miss: eRowsHtml(eRows(4750), 4750),
    subst: [CODES['4 本帯 初期'], CODES['6 本帯']].map(substHtml),
  }),
};

export default scenes;
