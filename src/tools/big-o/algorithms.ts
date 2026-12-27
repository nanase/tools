/**
 * 「アルゴリズムの例」の一覧。珍しいオーダーを持つものを選んだ。
 * 式は出典の表記に合わせ、o(1) や多項式の因子を省いたものもある。出典と変えたところは refs.ts にある
 */
import { alpha, div, type E, fact, log, logb, lstar, mul, N, num, pow, same, sqrt } from './expr';

interface Algo {
  /** 保存に使うので変えない */
  k: string;
  nm: string;
  /** 何を解くか */
  d: string;
  /** n が表すもの */
  n: string;
  /** 式が表すもの。最悪の計算時間なら書かない */
  c?: string;
  make: () => E;
}
const ln = (x: E): E => logb(num(Math.E), x);
const third = (k: number): E => div(num(k), num(3));

/** 分類ごとの一覧 */
export const ALGOS: readonly { nm: string; a: readonly Algo[] }[] = [
  {
    nm: '掛け算と行列',
    a: [
      { k: 'karatsuba', nm: 'カラツバ法', d: '大きな整数の掛け算', n: '桁数', make: () => pow(N(), log(num(3))) },
      { k: 'toom3', nm: 'Toom-3 法', d: '大きな整数の掛け算', n: '桁数', make: () => pow(N(), logb(num(3), num(5))) },
      {
        k: 'ss',
        nm: 'ショーンハーゲ・ストラッセン法',
        d: '大きな整数の掛け算',
        n: '桁数',
        make: () => mul(N(), log(N()), log(log(N()))),
      },
      {
        k: 'harvey',
        nm: 'Harvey–van der Hoeven 法',
        d: '大きな整数の掛け算（2018 年版）',
        n: '桁数',
        make: () => mul(N(), log(N()), pow(num(4), lstar(N()))),
      },
      {
        k: 'strassen',
        nm: 'シュトラッセンのアルゴリズム',
        d: '行列の掛け算',
        n: '行の数',
        make: () => pow(N(), log(num(7))),
      },
      {
        k: 'laser',
        nm: 'レーザー法（2024 年）',
        d: '指数が最も小さい行列の掛け算',
        n: '行の数',
        make: () => pow(N(), num(2.371339)),
      },
      {
        k: 'chain',
        nm: '連鎖行列積の全探索',
        d: '行列を掛ける順番の最適化',
        n: '行列の数',
        make: () => div(pow(num(4), N()), pow(N(), num(1.5))),
      },
    ],
  },
  {
    nm: '並べ替えと探索',
    a: [
      {
        k: 'interp',
        nm: '補間探索',
        d: '均等に分布した値の探索',
        n: '要素の数',
        c: '平均の計算時間',
        make: () => log(log(N())),
      },
      {
        k: 'hanthorup',
        nm: 'Han–Thorup の整数ソート',
        d: '整数の並べ替え',
        n: '要素の数',
        c: '計算時間の期待値',
        make: () => mul(N(), sqrt(log(log(N())))),
      },
      {
        k: 'shell',
        nm: 'シェルソート',
        d: '間隔にセジウィックの数列を使う並べ替え',
        n: '要素の数',
        make: () => pow(N(), third(4)),
      },
      {
        k: 'bitonic',
        nm: 'バイトニックソート',
        d: '並列に進める並べ替え',
        n: '要素の数',
        c: '並列処理の段数',
        make: () => pow(log(N()), num(2)),
      },
      {
        k: 'stooge',
        nm: 'ストゥージソート',
        d: 'わざと遅くした並べ替え',
        n: '要素の数',
        make: () => pow(N(), logb(num(1.5), num(3))),
      },
      {
        k: 'slow',
        nm: 'スローソート',
        d: 'わざと遅くした並べ替え',
        n: '要素の数',
        make: () => pow(N(), div(log(N()), num(2))),
      },
      {
        k: 'bogo',
        nm: 'ボゴソート',
        d: '並ぶまで混ぜ直す並べ替え',
        n: '要素の数',
        c: '平均の計算時間',
        make: () => mul(N(), fact(N())),
      },
    ],
  },
  {
    nm: 'グラフと図形',
    a: [
      {
        k: 'colevishkin',
        nm: 'コール・ヴィシュキンの彩色',
        d: '環状に並ぶ頂点の隣どうしが違う色になる塗り分け',
        n: '頂点の数',
        c: '通信の回数',
        make: () => lstar(N()),
      },
      {
        k: 'unionfind',
        nm: 'Union-Find',
        d: 'グループの合併と所属の判定を n 回',
        n: '要素の数',
        c: '合計の計算時間',
        make: () => mul(N(), alpha(N())),
      },
      {
        k: 'seidel',
        nm: 'ザイデルの三角形分割',
        d: '多角形の三角形への分割',
        n: '頂点の数',
        c: '計算時間の期待値',
        make: () => mul(N(), lstar(N())),
      },
      {
        k: 'williams',
        nm: 'ウィリアムズの全点対最短路',
        d: 'すべての 2 点間の最短経路',
        n: '頂点の数',
        c: '乱数を使う解法の計算時間',
        make: () => div(pow(N(), num(3)), pow(num(2), sqrt(log(N())))),
      },
      {
        k: 'babai',
        nm: 'バーバイのグラフ同型判定',
        d: '2 つのグラフが同じ形かの判定',
        n: '頂点の数',
        make: () => pow(num(2), pow(log(N()), num(3))),
      },
      {
        k: 'mis',
        nm: '最大独立集合の厳密解法',
        d: '隣り合わない頂点の最大の組',
        n: '頂点の数',
        make: () => pow(num(1.1996), N()),
      },
    ],
  },
  {
    nm: '素数と素因数分解',
    a: [
      {
        k: 'sieve',
        nm: 'エラトステネスのふるい',
        d: 'n 以下の素数の列挙',
        n: '調べる範囲の上限',
        make: () => mul(N(), log(log(N()))),
      },
      {
        k: 'primepi',
        nm: 'Deléglise–Rivat 法',
        d: 'n 以下の素数の個数',
        n: '調べる範囲の上限',
        make: () => div(pow(N(), third(2)), pow(log(N()), num(2))),
      },
      {
        k: 'aks',
        nm: 'AKS 素数判定法の改良版',
        d: '素数かどうかの判定',
        n: '判定する数',
        make: () => pow(log(N()), num(6)),
      },
      {
        k: 'rho',
        nm: 'ポラードの ρ 法',
        d: '素因数分解',
        n: '分解する数',
        c: '証明されていない見積もり',
        make: () => pow(N(), div(num(1), num(4))),
      },
      {
        k: 'gnfs',
        nm: '一般数体ふるい法',
        d: '大きな数の素因数分解',
        n: '分解する数',
        c: '証明されていない見積もり',
        make: () => pow(num(Math.E), mul(num(1.923), pow(ln(N()), third(1)), pow(ln(ln(N())), third(2)))),
      },
    ],
  },
  {
    nm: '組み合わせと論理',
    a: [
      {
        k: 'fib',
        nm: '再帰だけで求めるフィボナッチ数',
        d: 'n 番目のフィボナッチ数',
        n: '項の番号',
        make: () => pow(num(1.618), N()),
      },
      {
        k: 'schoening',
        nm: 'シェーニングのアルゴリズム',
        d: '論理式を真にする値の組の探索（3-SAT）',
        n: '変数の数',
        c: '乱数を使う解法の計算時間',
        make: () => pow(div(num(4), num(3)), N()),
      },
      {
        k: 'mitm',
        nm: '半分全列挙',
        d: '和が目標の値になる組の探索',
        n: '数の個数',
        make: () => pow(num(2), div(N(), num(2))),
      },
      {
        k: 'heldkarp',
        nm: 'ヘルド・カープ法',
        d: '巡回セールスマン問題',
        n: '都市の数',
        make: () => mul(pow(N(), num(2)), pow(num(2), N())),
      },
      {
        k: 'presburger',
        nm: 'プレスバーガー算術の判定',
        d: '足し算だけを使う論理式の真偽',
        n: '式の長さ',
        c: '計算時間の下限',
        make: () => pow(num(2), pow(num(2), N())),
      },
    ],
  },
  {
    nm: '量子計算',
    a: [
      {
        k: 'grover',
        nm: 'グローバーのアルゴリズム',
        d: '整列していないデータの探索',
        n: '候補の数',
        c: '問い合わせの回数',
        make: () => sqrt(N()),
      },
      {
        k: 'ambainis',
        nm: 'アンバイニスのアルゴリズム',
        d: '同じ値の組の探索',
        n: '要素の数',
        c: '問い合わせの回数',
        make: () => pow(N(), third(2)),
      },
    ],
  },
];

const byKey = new Map(ALGOS.flatMap((g) => g.a).map((a) => [a.k, a]));
export const isAlgo = (k: string): boolean => byKey.has(k);
/** 一覧の k から足した式が、まだ書き換えられていなければその項目 */
export function algoOf(k: string | undefined, e: E): Algo | undefined {
  const a = k === undefined ? undefined : byKey.get(k);
  return a && same(a.make(), e) ? a : undefined;
}
