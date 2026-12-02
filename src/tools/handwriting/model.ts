/**
 * 手書き文字認識の計算部。描いた絵を 16×16 に縮め、平均（テンプレートマッチング）・重み（多クラスのパーセプトロン）・
 * 近傍（k 近傍法）の 3 方式で学習と認識をする。3 方式は同じ学習データ（Learner）を共有する
 */

/** 縮めた絵の一辺のマス数 */
export const N = 16;
/** 縮めた絵のマス数 */
export const D = N * N;
/** 縮めた絵の中で、文字の外接矩形の長い辺を収めるマス数（MNIST の 20/28 に近い） */
export const BOX = 12;
/** 近傍の数 */
export const K = 5;
/** パーセプトロンが正解でも学習し直す得点差（これ未満なら僅差として直す） */
export const MARGIN = 1;

export type Vec = Float32Array;
export type Method = 'mean' | 'weight' | 'knn';
export interface Sample {
  l: string;
  v: Vec;
}
export interface Score {
  l: string;
  s: number;
}
export interface Near {
  s: Sample;
  d: number;
}

/**
 * 濃さの格子（0〜1、w × h）を 16×16 に縮める。墨の外接矩形の長い辺を BOX マスに合わせて中央に置き、
 * 元の画素を 4 つのマスへ双線形に配って面積で平均する。いちばん濃いマスを 1 に近づける（ペンの太さの差をならす）。
 * 墨がなければ null
 */
export function normalize(a: ArrayLike<number>, w: number, h: number, th = 0.1): Vec | null {
  let x0 = w,
    y0 = h,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (a[y * w + x] > th) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return null;
  const s = BOX / Math.max(x1 - x0 + 1, y1 - y0 + 1),
    cx = (x0 + x1 + 1) / 2,
    cy = (y0 + y1 + 1) / 2,
    o = new Float32Array(D),
    area = s * s;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const q = a[y * w + x];
      if (q <= 0) continue;
      /* 画素の中心が落ちる位置（マスの中心を整数に合わせる） */
      const u = (x + 0.5 - cx) * s + N / 2 - 0.5,
        v = (y + 0.5 - cy) * s + N / 2 - 0.5,
        i = Math.floor(u),
        j = Math.floor(v),
        fu = u - i,
        fv = v - j;
      const put = (ii: number, jj: number, k: number): void => {
        if (ii >= 0 && ii < N && jj >= 0 && jj < N) o[jj * N + ii] += q * area * k;
      };
      put(i, j, (1 - fu) * (1 - fv));
      put(i + 1, j, fu * (1 - fv));
      put(i, j + 1, (1 - fu) * fv);
      put(i + 1, j + 1, fu * fv);
    }
  let m = 0;
  for (let i = 0; i < D; i++) if (o[i] > m) m = o[i];
  if (m > 0) for (let i = 0; i < D; i++) o[i] = Math.min(1, (o[i] / m) * 1.15);
  return o;
}

/** 長さ 1 にした写し（0 ベクトルはそのまま） */
export function unit(v: ArrayLike<number>): Vec {
  let s = 0;
  for (let i = 0; i < v.length; i++) s += v[i] * v[i];
  s = Math.sqrt(s) || 1;
  const o = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) o[i] = v[i] / s;
  return o;
}
export function dot(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}
export function dist(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const q = a[i] - b[i];
    s += q * q;
  }
  return Math.sqrt(s);
}
function add(a: Vec, b: ArrayLike<number>, k = 1): void {
  for (let i = 0; i < a.length; i++) a[i] += b[i] * k;
}

/** 決まった種から作る乱数（0〜1） */
export function rng(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 取り消し用の写し */
export interface Snapshot {
  labels: string[];
  sum: Map<string, Vec>;
  n: Map<string, number>;
  W: Map<string, Vec>;
  S: Sample[];
  dirty: boolean;
}

/** 3 方式が共有する学習データ。teach で 3 方式とも学習する */
export class Learner {
  labels: string[] = [];
  /** 平均: 文字ごとの和と件数 */
  sum = new Map<string, Vec>();
  n = new Map<string, number>();
  /** 重み: 文字ごとの重み */
  W = new Map<string, Vec>();
  /** 近傍: 覚えた絵 */
  S: Sample[] = [];
  /** 初期データから変わったか */
  dirty = false;

  /** 学習データを空にする。文字の並びは残す */
  clear(labels = this.labels): void {
    this.labels = [...labels];
    this.sum.clear();
    this.n.clear();
    this.W.clear();
    this.S = [];
    for (const l of this.labels) this.init(l);
  }
  private init(l: string): void {
    this.sum.set(l, new Float32Array(D));
    this.n.set(l, 0);
    this.W.set(l, new Float32Array(D));
  }
  /** 文字を足す。すでにあれば false */
  addLabel(l: string): boolean {
    if (!l || this.labels.includes(l)) return false;
    this.labels.push(l);
    this.init(l);
    return true;
  }
  /**
   * 初期データを読み込む。重みは決まった順で epochs 周だけ学習させる（開くたびに同じ重みになる）
   */
  load(labels: string | readonly string[], samples: readonly Sample[], epochs = 8): void {
    this.clear([...labels]);
    for (const s of samples) {
      add(this.sum.get(s.l) as Vec, s.v);
      this.n.set(s.l, (this.n.get(s.l) ?? 0) + 1);
    }
    const r = rng(5),
      idx = samples.map((_, i) => i);
    for (let ep = 0; ep < epochs; ep++) {
      for (let i = idx.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [idx[i], idx[j]] = [idx[j], idx[i]];
      }
      for (const i of idx) this.perceptron(samples[i].v, samples[i].l);
    }
    this.S = samples.map((s) => ({ l: s.l, v: s.v }));
    this.dirty = false;
  }
  /**
   * パーセプトロンの 1 歩。正解の得点がほかの最高点より MARGIN 以上高くなければ、正解の重みに入力を足し、
   * 最高点の文字の重みから引く。直したら true
   */
  perceptron(x: Vec, l: string): boolean {
    let best: string | null = null,
      bs = -Infinity;
    for (const m of this.labels) {
      if (m === l) continue;
      const s = dot(this.W.get(m) as Vec, x);
      if (s > bs) {
        bs = s;
        best = m;
      }
    }
    if (best !== null && dot(this.W.get(l) as Vec, x) - bs >= MARGIN) return false;
    add(this.W.get(l) as Vec, x, 1);
    if (best !== null) add(this.W.get(best) as Vec, x, -1);
    return true;
  }
  /** 描いた絵（長さ 1）を文字 l として 3 方式に学習させる */
  teach(x: Vec, l: string): void {
    this.addLabel(l);
    add(this.sum.get(l) as Vec, x);
    this.n.set(l, (this.n.get(l) ?? 0) + 1);
    this.perceptron(x, l);
    this.S.push({ l, v: x });
    this.dirty = true;
  }
  /** 文字 l の平均（件数 0 なら null） */
  mean(l: string): Vec | null {
    const n = this.n.get(l) ?? 0;
    if (!n) return null;
    const o = new Float32Array(D),
      s = this.sum.get(l) as Vec;
    for (let i = 0; i < D; i++) o[i] = s[i] / n;
    return o;
  }
  /** 近い K 件（近い順） */
  near(x: Vec, k = K): Near[] {
    return this.S.map((s) => ({ s, d: dist(s.v, x) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, k);
  }
  /**
   * 方式ごとの候補（高い順）。平均は類似度（余弦）、重みは得点、近傍は票（同じ票なら近いほうが上）。
   * 答えを出せないとき（平均の件数がない・重みがすべて 0・学習データが空）は空
   */
  scores(m: Method, x: Vec | null): Score[] {
    if (!x) return [];
    let sc: Score[] = [];
    if (m === 'mean')
      sc = this.labels
        .filter((l) => (this.n.get(l) ?? 0) > 0)
        .map((l) => ({ l, s: dot(x, unit(this.sum.get(l) as Vec)) }));
    else if (m === 'weight') {
      if (this.labels.every((l) => (this.W.get(l) as Vec).every((w) => w === 0))) return [];
      sc = this.labels.map((l) => ({ l, s: dot(this.W.get(l) as Vec, x) }));
    } else {
      const v = new Map<string, number>(),
        first = new Map<string, number>();
      this.near(x).forEach((o, i) => {
        v.set(o.s.l, (v.get(o.s.l) ?? 0) + 1);
        if (!first.has(o.s.l)) first.set(o.s.l, i);
      });
      return [...v]
        .map(([l, s]) => ({ l, s }))
        .sort((a, b) => b.s - a.s || (first.get(a.l) as number) - (first.get(b.l) as number));
    }
    return sc.sort((a, b) => b.s - a.s);
  }
  snapshot(): Snapshot {
    const cp = (m: Map<string, Vec>) => new Map([...m].map(([k, v]) => [k, v.slice()]));
    return {
      labels: [...this.labels],
      sum: cp(this.sum),
      n: new Map(this.n),
      W: cp(this.W),
      S: [...this.S],
      dirty: this.dirty,
    };
  }
  restore(s: Snapshot): void {
    this.labels = s.labels;
    this.sum = s.sum;
    this.n = s.n;
    this.W = s.W;
    this.S = s.S;
    this.dirty = s.dirty;
  }
}

/** 散布図の座標: 平均・主成分 2 つ・各点の座標 */
export interface Pca {
  mu: Vec;
  axes: [Vec, Vec];
  P: [number, number][];
}
/** 主成分 2 つをべき乗法で求める（点が 3 件未満なら null） */
export function pca2(vs: readonly Vec[], iters = 40): Pca | null {
  const n = vs.length;
  if (n < 3) return null;
  const mu = new Float32Array(D);
  for (const v of vs) add(mu, v, 1 / n);
  const C = vs.map((v) => {
    const o = new Float32Array(D);
    for (let i = 0; i < D; i++) o[i] = v[i] - mu[i];
    return o;
  });
  const axes: Vec[] = [],
    r = rng(3);
  for (let a = 0; a < 2; a++) {
    let v = unit(Float32Array.from({ length: D }, () => r() - 0.5));
    for (let it = 0; it < iters; it++) {
      const o = new Float32Array(D);
      for (const c of C) add(o, c, dot(c, v));
      for (const u of axes) add(o, u, -dot(o, u));
      v = unit(o);
    }
    axes.push(v);
  }
  return { mu, axes: [axes[0], axes[1]], P: C.map((c) => [dot(c, axes[0]), dot(c, axes[1])]) };
}
/** 主成分の平面に置いた座標 */
export function project(p: Pca, x: Vec): [number, number] {
  let a = 0,
    b = 0;
  for (let i = 0; i < D; i++) {
    const c = x[i] - p.mu[i];
    a += c * p.axes[0][i];
    b += c * p.axes[1][i];
  }
  return [a, b];
}

/** 初期データ（4 ビットの濃さを 2 マスで 1 バイトに詰めた base64）を読む */
export function decode(b64: string, labels: string): Sample[] {
  const bin = atob(b64),
    out: Sample[] = [],
    per = D / 2;
  for (let k = 0; k * per < bin.length; k++) {
    const v = new Float32Array(D);
    for (let i = 0; i < per; i++) {
      const c = bin.charCodeAt(k * per + i);
      v[2 * i] = (c >> 4) / 15;
      v[2 * i + 1] = (c & 15) / 15;
    }
    out.push({ l: labels[k], v: unit(v) });
  }
  return out;
}
/** decode の逆（データを作るスクリプトとテストで使う） */
export function encode(vs: readonly ArrayLike<number>[]): string {
  const bytes: number[] = [];
  for (const v of vs)
    for (let i = 0; i < D; i += 2) {
      const q = (x: number) => Math.max(0, Math.min(15, Math.round(x * 15)));
      bytes.push((q(v[i]) << 4) | q(v[i + 1]));
    }
  return btoa(String.fromCharCode(...bytes));
}
