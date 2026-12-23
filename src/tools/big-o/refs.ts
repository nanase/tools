/**
 * 動作原理と式の出典。書誌は Crossref と arXiv の登録情報で確かめた（2026-12-23）。
 * ALGO_REFS のキーは algorithms.ts の k。ページの HTML を作るときだけ読む
 */
import type { RefItem } from '@lib/page/cite';
import { mi, mn, mo, parFixed, row, supRow } from '@lib/page/mathml';

const doi = (d: string): string => `https://doi.org/${d}`;
const arxiv = (d: string): string => `https://arxiv.org/abs/${d}`;

export const BASE_REFS: readonly RefItem[] = [
  {
    for: 'O 記法の定義',
    src: 'D. E. Knuth, Big Omicron and Big Omega and Big Theta, ACM SIGACT News 8(2), 18–24, 1976',
    url: doi('10.1145/1008328.1008329'),
  },
  {
    for: '階乗の近似',
    src: 'NIST Digital Library of Mathematical Functions, § 5.11 Asymptotic Expansions',
    url: 'https://dlmf.nist.gov/5.11',
  },
];

const INTEGER = {
  src: 'D. Harvey, J. van der Hoeven, Integer Multiplication in Time O(n log n), Annals of Mathematics 193(2), 563–617, 2021',
  url: doi('10.4007/annals.2021.193.2.4'),
};
export const ALGO_REFS: Readonly<Record<string, readonly Omit<RefItem, 'for'>[]>> = {
  karatsuba: [INTEGER],
  toom3: [INTEGER],
  ss: [
    {
      src: 'A. Schönhage, V. Strassen, Schnelle Multiplikation großer Zahlen, Computing 7, 281–292, 1971',
      url: doi('10.1007/BF02242355'),
    },
  ],
  harvey: [
    {
      src: 'D. Harvey, J. van der Hoeven, Faster Integer Multiplication Using Short Lattice Vectors, arXiv:1802.07932, 2018',
      url: arxiv('1802.07932'),
    },
  ],
  strassen: [
    {
      src: 'V. Strassen, Gaussian Elimination Is Not Optimal, Numerische Mathematik 13, 354–356, 1969',
      url: doi('10.1007/BF02165411'),
    },
  ],
  laser: [
    {
      src: 'J. Alman, R. Duan, V. Vassilevska Williams, Y. Xu, Z. Xu, R. Zhou, More Asymmetry Yields Faster Matrix Multiplication, Proc. ACM-SIAM SODA, 2005–2039, 2025（arXiv:2404.16349、2024 年に公開）',
      url: doi('10.1137/1.9781611978322.63'),
    },
  ],
  chain: [
    {
      src: 'T. C. Hu, M. T. Shing, Computation of Matrix Chain Products. Part I, SIAM J. Comput. 11(2), 362–373, 1982',
      url: doi('10.1137/0211028'),
    },
  ],
  interp: [
    {
      src: 'Y. Perl, A. Itai, H. Avni, Interpolation Search—A Log Log N Search, Commun. ACM 21(7), 550–553, 1978',
      url: doi('10.1145/359545.359557'),
    },
  ],
  hanthorup: [
    {
      src: 'Y. Han, M. Thorup, Integer Sorting in O(n√(log log n)) Expected Time and Linear Space, Proc. 43rd IEEE FOCS, 135–144, 2002',
      url: doi('10.1109/SFCS.2002.1181890'),
    },
  ],
  shell: [
    {
      src: 'R. Sedgewick, A New Upper Bound for Shellsort, J. Algorithms 7(2), 159–173, 1986',
      url: doi('10.1016/0196-6774(86)90001-5'),
    },
  ],
  bitonic: [
    {
      src: 'K. E. Batcher, Sorting Networks and Their Applications, Proc. AFIPS Spring Joint Computer Conf., 307–314, 1968',
      url: doi('10.1145/1468075.1468121'),
    },
  ],
  stooge: [
    {
      src: 'NIST Dictionary of Algorithms and Data Structures, stooge sort',
      url: 'https://xlinux.nist.gov/dads/HTML/stoogesort.html',
    },
  ],
  slow: [
    {
      src: 'A. Broder, J. Stolfi, Pessimal Algorithms and Simplexity Analysis, ACM SIGACT News 16(3), 49–53, 1984',
      url: doi('10.1145/990534.990536'),
    },
  ],
  bogo: [
    {
      src: 'H. Gruber, M. Holzer, O. Ruepp, Sorting the Slow Way: An Analysis of Perversely Awful Randomized Sorting Algorithms, Fun with Algorithms, 183–197, 2007',
      url: doi('10.1007/978-3-540-72914-3_17'),
    },
  ],
  colevishkin: [
    {
      src: 'R. Cole, U. Vishkin, Deterministic Coin Tossing with Applications to Optimal Parallel List Ranking, Information and Control 70(1), 32–53, 1986',
      url: doi('10.1016/S0019-9958(86)80023-7'),
    },
  ],
  unionfind: [
    {
      src: 'R. E. Tarjan, Efficiency of a Good But Not Linear Set Union Algorithm, J. ACM 22(2), 215–225, 1975',
      url: doi('10.1145/321879.321884'),
    },
  ],
  seidel: [
    {
      src: 'R. Seidel, A Simple and Fast Incremental Randomized Algorithm for Computing Trapezoidal Decompositions and for Triangulating Polygons, Computational Geometry 1(1), 51–64, 1991',
      url: doi('10.1016/0925-7721(91)90012-4'),
    },
  ],
  williams: [
    {
      src: 'R. Williams, Faster All-Pairs Shortest Paths via Circuit Complexity, arXiv:1312.6680, 2013',
      url: arxiv('1312.6680'),
    },
  ],
  babai: [
    {
      src: 'L. Babai, Graph Isomorphism in Quasipolynomial Time, arXiv:1512.03547, 2015',
      url: arxiv('1512.03547'),
    },
    {
      src: 'H. A. Helfgott, J. Bajpai, D. Dona, Graph Isomorphisms in Quasi-Polynomial Time, arXiv:1710.04574, 2017',
      url: arxiv('1710.04574'),
    },
  ],
  mis: [
    {
      src: 'M. Xiao, H. Nagamochi, Exact Algorithms for Maximum Independent Set, arXiv:1312.6260, 2013',
      url: arxiv('1312.6260'),
    },
  ],
  sieve: [
    {
      src: 'P. Pritchard, Linear Prime-Number Sieves: A Family Tree, Science of Computer Programming 9(1), 17–35, 1987',
      url: doi('10.1016/0167-6423(87)90024-4'),
    },
  ],
  primepi: [
    {
      src: 'M. Deléglise, J. Rivat, Computing π(x): The Meissel, Lehmer, Lagarias, Miller, Odlyzko Method, Mathematics of Computation 65(213), 235–245, 1996',
      url: doi('10.1090/S0025-5718-96-00674-6'),
    },
  ],
  aks: [
    {
      src: 'H. W. Lenstra Jr., C. Pomerance, Primality Testing with Gaussian Periods, J. Eur. Math. Soc. 21(4), 1229–1269, 2019',
      url: doi('10.4171/JEMS/861'),
    },
  ],
  rho: [
    {
      src: 'J. M. Pollard, A Monte Carlo Method for Factorization, BIT 15(3), 331–334, 1975',
      url: doi('10.1007/BF01933667'),
    },
  ],
  gnfs: [
    {
      src: 'J. P. Buhler, H. W. Lenstra Jr., C. Pomerance, Factoring Integers with the Number Field Sieve, Lecture Notes in Mathematics 1554, 50–94, 1993',
      url: doi('10.1007/BFb0091539'),
    },
  ],
  fib: [
    {
      src: 'U. Vazirani, CS170 Lecture Notes 1, UC Berkeley, 2004',
      url: 'https://people.eecs.berkeley.edu/~vazirani/sp04/notes/lecture1.pdf',
    },
  ],
  schoening: [
    {
      src: 'U. Schöning, A Probabilistic Algorithm for k-SAT and Constraint Satisfaction Problems, Proc. 40th IEEE FOCS, 410–414, 1999',
      url: doi('10.1109/SFFCS.1999.814612'),
    },
  ],
  mitm: [
    {
      src: 'E. Horowitz, S. Sahni, Computing Partitions with Applications to the Knapsack Problem, J. ACM 21(2), 277–292, 1974',
      url: doi('10.1145/321812.321823'),
    },
  ],
  heldkarp: [
    {
      src: 'M. Held, R. M. Karp, A Dynamic Programming Approach to Sequencing Problems, J. SIAM 10(1), 196–210, 1962',
      url: doi('10.1137/0110015'),
    },
  ],
  presburger: [
    {
      src: 'M. J. Fischer, M. O. Rabin, Super-Exponential Complexity of Presburger Arithmetic, Quantifier Elimination and Cylindrical Algebraic Decomposition, 122–135, 1998（初出 1974）',
      url: doi('10.1007/978-3-7091-9459-1_5'),
    },
  ],
  grover: [
    {
      src: 'L. K. Grover, A Fast Quantum Mechanical Algorithm for Database Search, arXiv:quant-ph/9605043, 1996',
      url: arxiv('quant-ph/9605043'),
    },
  ],
  ambainis: [
    {
      src: 'A. Ambainis, Quantum Walk Algorithm for Element Distinctness, arXiv:quant-ph/0311001, 2003',
      url: arxiv('quant-ph/0311001'),
    },
  ],
};

const n = mi('n'),
  gap = '<mspace width="0.17em"/>',
  log = (x: string): string => row(mi('log', true), gap, x),
  m = (x: string): string => `<math>${x}</math>`,
  frac = (a: number, b: number): string => row(mn(a), mo('/'), mn(b));
/** 出典の式から変えたところ（HTML） */
export const CHANGES: readonly (readonly [k: string, s: string])[] = [
  ['laser', '出典は、指数が 2.371339 より小さいことの証明。2026 年の改訂版では 2.371177 になった'],
  ['chain', `調べる順番の数（カタラン数）を、${m(n)} が大きいときの近似式で書いた`],
  [
    'bitonic',
    `段数 ${m(row(parFixed(log(n)), parFixed(row(log(n), mo('+'), mn(1))), mo('/'), mn(2)))} から、定数倍と小さい項を除いた`,
  ],
  ['stooge', `全体の ${m(frac(2, 3))} の並べ替えを 3 回くり返すことから、指数を求めた`],
  ['unionfind', `操作の回数と要素の数を、どちらも ${m(n)} とした`],
  ['williams', '2 の指数にある定数倍を 1 とした'],
  ['babai', '2 の指数にある定数倍を 1 とした'],
  ['mis', '多項式の因子を省いた'],
  ['aks', `${m(log(log(n)))} の多項式の因子を省いた`],
  ['rho', `最も小さい素因数を ${m(`<msqrt>${n}</msqrt>`)} とみなした見積もり`],
  [
    'gnfs',
    `指数の係数 ${m(row(supRow(row(parFixed(frac(64, 9))), frac(1, 3)), mo('+'), mi('o', true), parFixed(mn(1))))} を 1.923 とした`,
  ],
  ['fib', '黄金比 1.61803… を約 1.618 とした'],
  ['schoening', '多項式の因子を省いた'],
  [
    'presburger',
    `出典が示すのは下限で、本来は O でなく Ω で書く。2 の肩にある指数 ${m(row(mi('c'), n))} の ${m(mi('c'))} を 1 とした`,
  ],
];
