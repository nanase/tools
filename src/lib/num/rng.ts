/**
 * 乱数の入口。種付きの乱数は算法ごとに名前を付けて集め、種が同じなら出力の並びも昔の実装と同じになる
 * （test/lib/rng*.test.ts が、まとめる前の実装と 10^6 個で突き合わせる）。
 * 種のない乱数は random() を通す。テストやヘッドレスの検査では setRandomSource() で固定できる。
 *
 * 名前が似ていても出力が違う算法は別の名前にしてある。係数の組から選ぶこと
 */

const U32 = 4294967296;

/* ---------- 種のない乱数 ---------- */

/**
 * 差し替えられる Math.random。[0, 1)。
 * 内側のループから呼ばれても遅くならないよう、関数で包まず束縛そのものを差し替える（ES モジュールの生きた束縛）。
 * 呼ぶ側は、取り込んだ名前をそのまま呼ぶか渡す。値を別の変数に保存すると、差し替えが届かなくなる
 */
export let random: () => number = Math.random;

/** random の元を差し替える。null で Math.random へ戻す */
export function setRandomSource(f: (() => number) | null): void {
  random = f ?? Math.random;
}

/* ---------- mulberry32 ---------- */

/** mulberry32。種は 32 bit に丸める。[0, 1) */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / U32;
  };
}

/* ---------- xorshift ---------- */

/** xorshift32（シフト 13・17・5）の 1 手。状態は符号付き 32 bit で返る。種が 0 だと 0 のまま */
export const xorshift32Step = (s: number): number => {
  s ^= s << 13;
  s ^= s >>> 17;
  s ^= s << 5;
  return s;
};

/** xorshift32。種が 0 なら 1 にする。[0, 1) */
export function xorshift32(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = xorshift32Step(s) >>> 0;
    return s / U32;
  };
}

/** xorshift128（Marsaglia 2003）。種を splitmix32 で 4 語に広げる。一様分布は uni()、正規分布は gauss()（Box–Muller、2 つ目を取っておく） */
export class Xorshift128 {
  private x: number;
  private y: number;
  private z: number;
  private w: number;
  /** Box–Muller の 2 つ目の値 */
  private spare = Number.NaN;

  constructor(seed: number) {
    /* 種を splitmix32 で 4 語に広げる（すべて 0 にはならない） */
    let s = seed >>> 0;
    const next = () => {
      s = (s + 0x9e3779b9) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 16), 0x21f0aaad);
      t = Math.imul(t ^ (t >>> 15), 0x735a2d97);
      return (t ^ (t >>> 15)) >>> 0;
    };
    this.x = next();
    this.y = next();
    this.z = next();
    this.w = next() | 1;
  }

  /** 32 ビットの整数（0〜2³²−1） */
  u32(): number {
    const t = this.x ^ (this.x << 11);
    this.x = this.y;
    this.y = this.z;
    this.z = this.w;
    this.w = (this.w ^ (this.w >>> 19) ^ (t ^ (t >>> 8))) >>> 0;
    return this.w;
  }

  /** [0, 1) の一様分布 */
  uni(): number {
    return this.u32() / U32;
  }

  /** 標準正規分布（平均 0、分散 1） */
  gauss(): number {
    if (!Number.isNaN(this.spare)) {
      const v = this.spare;
      this.spare = Number.NaN;
      return v;
    }
    /* u1 は (0, 1)。log(0) を避ける */
    const u1 = (this.u32() + 0.5) / U32,
      u2 = this.uni(),
      r = Math.sqrt(-2 * Math.log(u1)),
      th = 2 * Math.PI * u2;
    this.spare = r * Math.sin(th);
    return r * Math.cos(th);
  }
}

/**
 * xorshift128 の定数初期化版（xorshift128+ の 32 bit 版）。状態の 3 語は定数で、シードは 1 語目にだけ入る。
 * 16 回空回しする。Xorshift128 とは種の広げ方も出力も違う
 */
export class Xorshift128Const {
  private a: number;
  private b: number;
  private c: number;
  private d: number;
  constructor(seed = 1) {
    this.a = seed | 0 || 1;
    this.b = 0x9e3779b9;
    this.c = 0x243f6a88;
    this.d = 0xb7e15162;
    for (let i = 0; i < 16; i++) this.next();
  }
  /** [0, 1) */
  next(): number {
    let t = this.d;
    const s = this.a;
    this.d = this.c;
    this.c = this.b;
    this.b = s;
    t ^= t << 11;
    t ^= t >>> 8;
    this.a = t ^ s ^ (s >>> 19);
    return (this.a >>> 0) / U32;
  }
  /** 標準正規分布 */
  gauss(): number {
    const u = 1 - this.next();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * this.next());
  }
}

/* ---------- 線形合同法 ---------- */

/** Numerical Recipes の線形合同法（1664525・1013904223）の 1 手。状態は符号なし 32 bit */
export const lcgNrStep = (s: number): number => (s * 1664525 + 1013904223) >>> 0;

/** Numerical Recipes の線形合同法。種は 32 bit に丸める。[0, 1) */
export function lcgNr(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = lcgNrStep(s);
    return s / U32;
  };
}

/**
 * 1103515245・12345 の線形合同法の 1 手（符号なし 32 bit で止める版）。
 * 積が 2^53 を超えると倍精度の丸めが入る。出力の並びを変えないよう、その丸めごと残してある。
 * lcgAnsiC31Step とは出力が違う
 */
export const lcgAnsiC32Step = (x: number): number => (x * 1103515245 + 12345) >>> 0;

/**
 * 1103515245・12345 の線形合同法の 1 手（下位 31 bit で止める版）。
 * 積が 2^53 を超えたときの丸めごと残してある。lcgAnsiC32Step とは出力が違う
 */
export const lcgAnsiC31Step = (s: number): number => (s * 1103515245 + 12345) & 0x7fffffff;

/* ---------- Park–Miller ---------- */

/** Park–Miller（minstd、16807・2³¹−1）の 1 手。状態は 1 〜 2³¹−2 */
export const parkMillerStep = (s: number): number => (s * 16807) % 2147483647;

/** Park–Miller。種は 1 〜 2³¹−2 の整数。[0, 1)（状態を 2³¹−1 で割る） */
export function parkMiller(seed: number): () => number {
  let s = seed;
  return () => {
    s = parkMillerStep(s);
    return s / 2147483647;
  };
}

/* ---------- 正規分布（Box–Muller の片側）。r は [0, 1) の一様乱数 ---------- */

/** 1 − r() を対数に入れる。r() が 0 でも log(0) にならない */
export const gaussOneMinus = (r: () => number): number =>
  Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

/** r() に 1e-12 を足して対数に入れる */
export const gaussEps12 = (r: () => number): number =>
  Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r());

/** r() に 1e-300 を足して対数に入れる */
export const gaussEps300 = (r: () => number): number =>
  Math.sqrt(-2 * Math.log(r() + 1e-300)) * Math.cos(2 * Math.PI * r());

/** r() が 0 のあいだは引き直して、対数に入れる */
export function gaussRetry(r: () => number): number {
  let u = 0;
  while (u === 0) u = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
}
