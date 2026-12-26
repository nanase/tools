/** 定数。物理定数の値は CODATA 2022（https://physics.nist.gov/cuu/Constants/）。定義で決まる値は exact */
interface Const {
  k: string;
  /** 式の中の記号（HTML） */
  h: string;
  /** 文字での名前。貼り付けとコピーに使う */
  s: string;
  nm: string;
  /** 値と単位。π と e は計算で求める */
  v?: string;
  u?: string;
  /** 定義で決まっていて、誤差がない */
  exact?: true;
}
/** 数学の斜体の文字にする */
export const italic = (s: string): string =>
  [...s]
    .map((c) => {
      const n = c.charCodeAt(0);
      if (c === 'h') return 'ℎ';
      if (n > 64 && n < 91) return String.fromCodePoint(0x1d434 + n - 65);
      if (n > 96 && n < 123) return String.fromCodePoint(0x1d44e + n - 97);
      if (n > 0x3b0 && n < 0x3ca) return String.fromCodePoint(0x1d6fc + n - 0x3b1);
      return c;
    })
    .join('');
const i = (s: string, sub = ''): string => italic(s) + (sub && `<sub>${sub}</sub>`);
export const CONSTS: readonly Const[] = [
  { k: 'pi', h: i('π'), s: 'π', nm: '円周率' },
  { k: 'e', h: i('e'), s: 'e', nm: 'ネイピア数' },
  { k: 'c', h: i('c'), s: 'c_light', nm: '真空中の光の速さ', v: '299792458', u: 'm/s', exact: true },
  { k: 'g', h: i('g'), s: 'g_n', nm: '標準重力加速度', v: '9.80665', u: 'm/s²', exact: true },
  { k: 'G', h: i('G'), s: 'G_const', nm: '万有引力定数', v: '6.67430e-11', u: 'm³/(kg·s²)' },
  { k: 'h', h: i('h'), s: 'h_planck', nm: 'プランク定数', v: '6.62607015e-34', u: 'J·s', exact: true },
  { k: 'qe', h: i('q', 'e'), s: 'q_e', nm: '電気素量', v: '1.602176634e-19', u: 'C', exact: true },
  { k: 'kB', h: i('k', 'B'), s: 'k_B', nm: 'ボルツマン定数', v: '1.380649e-23', u: 'J/K', exact: true },
  { k: 'NA', h: i('N', 'A'), s: 'N_A', nm: 'アボガドロ定数', v: '6.02214076e23', u: '1/mol', exact: true },
  { k: 'R', h: i('R'), s: 'R_gas', nm: '気体定数', u: 'J/(mol·K)', v: '8.31446261815324', exact: true },
  { k: 'eps0', h: i('ε', '0'), s: 'eps_0', nm: '真空の誘電率', v: '8.8541878188e-12', u: 'F/m' },
  { k: 'mu0', h: i('μ', '0'), s: 'mu_0', nm: '真空の透磁率', v: '1.25663706127e-6', u: 'N/A²' },
  { k: 'me', h: i('m', 'e'), s: 'm_e', nm: '電子の質量', v: '9.1093837139e-31', u: 'kg' },
  { k: 'mp', h: i('m', 'p'), s: 'm_p', nm: '陽子の質量', v: '1.67262192595e-27', u: 'kg' },
  { k: 'atm', h: i('p', '0'), s: 'atm', nm: '標準気圧', v: '101325', u: 'Pa', exact: true },
];
export const constOf = (k: string): Const | undefined => CONSTS.find((c) => c.k === k);
