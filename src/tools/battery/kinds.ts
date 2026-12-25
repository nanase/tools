/** 電池の種類ごとに、極と電解質の図へ描く粒と、反応で出入りするイオン */
import type { CellId } from './cells';

export type Sp = 'OH' | 'K' | 'Zn' | 'Cl' | 'Li' | 'PF' | 'H' | 'HSO' | 'SO' | 'Cu';
interface Ion {
  name: string;
  /** 電荷 */
  q: number;
  r: number;
  c: string;
  /** 電流の主な運び役 */
  main: boolean;
}
const SIDE = '#6f7f88';
export const IONS: Record<Sp, Ion> = {
  OH: { name: 'OH⁻', q: -1, r: 13, c: '#e8b93a', main: true },
  K: { name: 'K⁺', q: 1, r: 12, c: SIDE, main: false },
  Zn: { name: 'Zn²⁺', q: 2, r: 13, c: '#f0c84a', main: true },
  Cl: { name: 'Cl⁻', q: -1, r: 13, c: SIDE, main: false },
  Li: { name: 'Li⁺', q: 1, r: 10.5, c: '#f0c84a', main: true },
  PF: { name: 'PF₆⁻', q: -1, r: 15, c: SIDE, main: false },
  H: { name: 'H⁺', q: 1, r: 9.5, c: '#f0c84a', main: true },
  HSO: { name: 'HSO₄⁻', q: -1, r: 16, c: '#c9973a', main: true },
  SO: { name: 'SO₄²⁻', q: -2, r: 16, c: '#c9973a', main: true },
  Cu: { name: 'Cu²⁺', q: 2, r: 13, c: '#e08a4a', main: true },
};
/** イオンと、その数 */
export type Few = readonly (readonly [Sp, number])[];
export interface Side {
  look: 'ball' | 'oxide' | 'layerC' | 'layerO' | 'hydride' | 'nickel';
  /** 放電で変わる前と後の、名前と色。名前がなければ粒もない */
  a: readonly [string, string];
  b: readonly [string, string];
  /** 電子 2 個で変わる数 */
  per: number;
  /** 放電のときに電解質から取り込むイオンと、出すイオン */
  eat: Few;
  put: Few;
  /** 変わると極から抜ける */
  gone?: boolean;
  /** 表面へ新しく積もる */
  grow?: boolean;
  /** 泡が出る */
  gas?: boolean;
  /**
   * 極の中を散らばっていく粒の名前と、それが入っているのは変わる前（0）か後（1）か。
   * なければ、奥にある物質が反応する所へ順に出てくるように描く
   */
  roam?: readonly ['H' | 'Li⁺', 0 | 1];
  /** 極の地の色 */
  bg: string;
}
export interface Kind {
  pool: Few;
  neg: Side;
  pos: Side;
  /** 電解質の色と、仕切りの名前 */
  water: string;
  wall: string;
  /** 亜鉛イオンと水酸化物イオンが溶けにくい粒になる */
  meet?: boolean;
  /** 使われたイオンを、図の外の溶液から補う */
  refill?: Sp;
  /** 仕切りの左右で溶液が違う */
  two?: boolean;
}
const ZN = ['Zn', '#9fb0bd'] as const;
const CU = ['Cu', '#c8794a'] as const;
const NONE = ['', ''] as const;
const ZINC: Side = { look: 'ball', a: ZN, b: NONE, per: 1, eat: [], put: [['Zn', 1]], gone: true, bg: '#2b3a45' };
const MNO2: Side = {
  look: 'oxide',
  a: ['MnO₂', '#6b5a72'],
  b: ['MnOOH', '#b0714e'],
  per: 2,
  eat: [],
  put: [['OH', 2]],
  roam: ['H', 1],
  bg: '#231f28',
};
export const KINDS: Record<CellId, Kind> = {
  alk: {
    pool: [
      ['OH', 16],
      ['K', 14],
    ],
    water: '#10313a',
    wall: 'セパレータ',
    neg: { look: 'ball', a: ZN, b: ['ZnO', '#e9e6da'], per: 1, eat: [['OH', 2]], put: [], bg: '#2b3a45' },
    pos: MNO2,
  },
  cz: {
    pool: [
      ['Zn', 6],
      ['Cl', 14],
      ['OH', 2],
    ],
    water: '#10313a',
    wall: 'セパレータ',
    meet: true,
    neg: ZINC,
    pos: MNO2,
  },
  li: {
    pool: [
      ['Li', 20],
      ['PF', 19],
    ],
    water: '#2a2c3c',
    wall: 'セパレータ',
    neg: {
      look: 'layerC',
      a: ['Li', '#f0c84a'],
      b: NONE,
      per: 2,
      eat: [],
      put: [['Li', 2]],
      roam: ['Li⁺', 0],
      bg: '#17191c',
    },
    pos: {
      look: 'layerO',
      a: NONE,
      b: ['Li', '#f0c84a'],
      per: 2,
      eat: [['Li', 2]],
      put: [],
      roam: ['Li⁺', 1],
      bg: '#1b2536',
    },
  },
  mh: {
    pool: [
      ['OH', 16],
      ['K', 14],
    ],
    water: '#10313a',
    wall: 'セパレータ',
    neg: {
      look: 'hydride',
      a: ['M', '#8d97a8'],
      b: ['M', '#8d97a8'],
      per: 2,
      eat: [['OH', 2]],
      put: [],
      roam: ['H', 0],
      bg: '#2a2f3a',
    },
    pos: {
      look: 'nickel',
      a: ['NiOOH', '#4d5560'],
      b: ['Ni(OH)₂', '#5fae7c'],
      per: 2,
      eat: [],
      put: [['OH', 2]],
      roam: ['H', 1],
      bg: '#1c2622',
    },
  },
  pb: {
    pool: [
      ['H', 20],
      ['HSO', 18],
    ],
    water: '#17303a',
    wall: 'セパレータ',
    neg: {
      look: 'ball',
      a: ['Pb', '#8a93a0'],
      b: ['PbSO₄', '#e4e6e6'],
      per: 1,
      eat: [['HSO', 1]],
      put: [['H', 1]],
      bg: '#2c323b',
    },
    pos: {
      look: 'oxide',
      a: ['PbO₂', '#7a4636'],
      b: ['PbSO₄', '#e4e6e6'],
      per: 1,
      eat: [
        ['HSO', 1],
        ['H', 3],
      ],
      put: [],
      bg: '#2a1d1a',
    },
  },
  dan: {
    pool: [
      ['Zn', 7],
      ['SO', 16],
      ['Cu', 11],
    ],
    water: '#12343f',
    wall: '素焼きの板',
    refill: 'Cu',
    two: true,
    neg: ZINC,
    pos: { look: 'ball', a: CU, b: CU, per: 1, eat: [['Cu', 1]], put: [], grow: true, bg: '#3f2a20' },
  },
  vol: {
    pool: [
      ['H', 20],
      ['SO', 10],
    ],
    water: '#17303a',
    wall: '',
    refill: 'H',
    neg: ZINC,
    pos: { look: 'ball', a: CU, b: CU, per: 1, eat: [['H', 2]], put: [], gas: true, bg: '#3f2a20' },
  },
};
