/**
 * 一辺が 2 の累乗の正方形の絵の、2 次元の DFT と DCT（DCT-II）。どちらも正規直交で、逆変換も同じ倍率になる。
 * 実部と虚部に別々の絵を入れると、DCT は 2 枚を一度に変換できる。
 * 縦の変換は行どうしの足し引きにまとめる。列を 1 本ずつ読むと、離れた番地を飛び飛びに読んで遅くなる
 */

export type Kind = 'dft' | 'dct';
type F32 = Float32Array;

interface Plan {
  /** ビット反転の並べ替え */
  rev: Uint16Array;
  /** 回転因子 */
  cos: Float64Array;
  sin: Float64Array;
  /** DCT を FFT から求めるときの、4 分の 1 画素のずれの回転 */
  dc: Float64Array;
  ds: Float64Array;
  /** 1 行の作業場所 */
  a: Float64Array;
  b: Float64Array;
  /** 1 枚の作業場所 */
  A: F32;
  B: F32;
}
const plans = new Map<number, Plan>();

function plan(n: number): Plan {
  const have = plans.get(n);
  if (have) return have;
  const bits = Math.log2(n),
    rev = new Uint16Array(n);
  if (!Number.isInteger(bits) || n < 2) throw new Error(`一辺が 2 の累乗でない: ${n}`);
  for (let i = 0; i < n; i++) {
    let r = 0;
    for (let k = 0; k < bits; k++) if (i & (1 << k)) r |= 1 << (bits - 1 - k);
    rev[i] = r;
  }
  const table = (m: number, f: (k: number) => number): Float64Array => Float64Array.from({ length: m }, (_, k) => f(k));
  const p: Plan = {
    rev,
    cos: table(n / 2, (k) => Math.cos((2 * Math.PI * k) / n)),
    sin: table(n / 2, (k) => Math.sin((2 * Math.PI * k) / n)),
    dc: table(n, (k) => Math.cos((Math.PI * k) / (2 * n))),
    ds: table(n, (k) => Math.sin((Math.PI * k) / (2 * n))),
    a: new Float64Array(n),
    b: new Float64Array(n),
    A: new Float32Array(n * n),
    B: new Float32Array(n * n),
  };
  plans.set(n, p);
  return p;
}

/** 1 行の複素 FFT（倍率なし）。sign は指数の符号で、-1 が順変換 */
function rowFft(re: Float64Array, im: Float64Array, n: number, sign: number, p: Plan): void {
  const { rev, cos, sin } = p;
  for (let i = 0; i < n; i++) {
    const j = rev[i];
    if (j <= i) continue;
    let t = re[i];
    re[i] = re[j];
    re[j] = t;
    t = im[i];
    im[i] = im[j];
    im[j] = t;
  }
  for (let len = 1; len < n; len <<= 1) {
    const step = n / (2 * len);
    for (let k = 0; k < len; k++) {
      const c = cos[k * step],
        s = sign * sin[k * step];
      for (let i = k; i < n; i += 2 * len) {
        const q = i + len,
          x = re[q] * c - im[q] * s,
          y = re[q] * s + im[q] * c;
        re[q] = re[i] - x;
        im[q] = im[i] - y;
        re[i] += x;
        im[i] += y;
      }
    }
  }
}

/** 縦の複素 FFT（倍率なし）。行を単位に足し引きする */
function colFft(re: F32, im: F32, n: number, sign: number, p: Plan): void {
  const { rev, cos, sin } = p,
    keep = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const j = rev[i];
    if (j <= i) continue;
    for (const q of [re, im]) {
      keep.set(q.subarray(i * n, i * n + n));
      q.copyWithin(i * n, j * n, j * n + n);
      q.set(keep, j * n);
    }
  }
  for (let len = 1; len < n; len <<= 1) {
    const step = n / (2 * len);
    for (let i = 0; i < n; i += 2 * len)
      for (let k = 0; k < len; k++) {
        const c = cos[k * step],
          s = sign * sin[k * step],
          end = (i + k + 1) * n;
        for (let u = (i + k) * n, q = u + len * n; u < end; u++, q++) {
          const x = re[q] * c - im[q] * s,
            y = re[q] * s + im[q] * c;
          re[q] = re[u] - x;
          im[q] = im[u] - y;
          re[u] += x;
          im[u] += y;
        }
      }
  }
}

function scale(re: F32, im: F32, g: number): void {
  for (let i = 0; i < re.length; i++) {
    re[i] *= g;
    im[i] *= g;
  }
}

/** 縦と横の複素 FFT を、その場で行う。on のフラグがない行は 0 だけなので、横の変換を飛ばす */
function dft(n: number, re: F32, im: F32, sign: number, on?: Uint8Array): void {
  const p = plan(n),
    { a, b } = p,
    g = 1 / Math.sqrt(n);
  for (let y = 0; y < n; y++) {
    if (on && !on[y]) continue;
    const o = y * n;
    for (let i = 0; i < n; i++) {
      a[i] = re[o + i];
      b[i] = im[o + i];
    }
    rowFft(a, b, n, sign, p);
    for (let i = 0; i < n; i++) {
      re[o + i] = a[i] * g;
      im[o + i] = b[i] * g;
    }
  }
  colFft(re, im, n, sign, p);
  scale(re, im, g);
}

/**
 * DCT-II は、偶数番のサンプルを前から、奇数番のサンプルを後ろから並べた列の FFT に、番号ごとの回転を掛けて求まる。
 * 虚部に入れた 2 枚目の絵は、番号 k と n − k の値の和と差から分ける
 */
function dctForward(n: number, re: F32, im: F32): void {
  const p = plan(n),
    { a, b, dc, ds, A, B } = p,
    h = n / 2,
    g = 1 / Math.sqrt(n),
    gain = (k: number): number => g * (k ? Math.SQRT1_2 : 0.5);
  for (let y = 0; y < n; y++) {
    const o = y * n;
    for (let i = 0; i < h; i++) {
      a[i] = re[o + 2 * i];
      b[i] = im[o + 2 * i];
      a[n - 1 - i] = re[o + 2 * i + 1];
      b[n - 1 - i] = im[o + 2 * i + 1];
    }
    rowFft(a, b, n, -1, p);
    for (let k = 0; k < n; k++) {
      const j = (n - k) % n,
        c = gain(k) * dc[k],
        s = gain(k) * ds[k];
      re[o + k] = a[k] * c + b[k] * s + a[j] * c - b[j] * s;
      im[o + k] = b[k] * c - a[k] * s + b[j] * c + a[j] * s;
    }
  }
  for (let i = 0; i < h; i++) {
    const even = 2 * i * n,
      odd = even + n,
      last = (n - 1 - i) * n;
    A.set(re.subarray(even, odd), i * n);
    B.set(im.subarray(even, odd), i * n);
    A.set(re.subarray(odd, odd + n), last);
    B.set(im.subarray(odd, odd + n), last);
  }
  colFft(A, B, n, -1, p);
  for (let k = 0; k < n; k++) {
    const c = gain(k) * dc[k],
      s = gain(k) * ds[k];
    for (let x = 0, u = k * n, v = ((n - k) % n) * n; x < n; x++, u++, v++) {
      re[u] = A[u] * c + B[u] * s + A[v] * c - B[v] * s;
      im[u] = B[u] * c - A[u] * s + B[v] * c + A[v] * s;
    }
  }
}

function dctBackward(n: number, re: F32, im: F32, on?: Uint8Array): void {
  const p = plan(n),
    { a, b, dc, ds, A, B } = p,
    h = n / 2,
    g = 1 / Math.sqrt(n);
  for (let y = 0; y < n; y++) {
    if (on && !on[y]) continue;
    const o = y * n;
    for (let k = 0; k < n; k++) {
      const q = g * (k ? Math.SQRT1_2 : 1),
        z = k ? g * Math.SQRT1_2 : 0,
        j = k ? n - k : 0,
        x = re[o + k] * q + im[o + j] * z,
        y1 = im[o + k] * q - re[o + j] * z;
      a[k] = x * dc[k] - y1 * ds[k];
      b[k] = x * ds[k] + y1 * dc[k];
    }
    rowFft(a, b, n, 1, p);
    for (let i = 0; i < h; i++) {
      re[o + 2 * i] = a[i];
      im[o + 2 * i] = b[i];
      re[o + 2 * i + 1] = a[n - 1 - i];
      im[o + 2 * i + 1] = b[n - 1 - i];
    }
  }
  for (let k = 0; k < n; k++) {
    const q = g * (k ? Math.SQRT1_2 : 1),
      z = k ? g * Math.SQRT1_2 : 0;
    for (let x = 0, u = k * n, v = ((n - k) % n) * n; x < n; x++, u++, v++) {
      const r = re[u] * q + im[v] * z,
        s = im[u] * q - re[v] * z;
      A[u] = r * dc[k] - s * ds[k];
      B[u] = r * ds[k] + s * dc[k];
    }
  }
  colFft(A, B, n, 1, p);
  for (let i = 0; i < h; i++) {
    const last = (n - 1 - i) * n;
    re.set(A.subarray(i * n, i * n + n), 2 * i * n);
    im.set(B.subarray(i * n, i * n + n), 2 * i * n);
    re.set(A.subarray(last, last + n), (2 * i + 1) * n);
    im.set(B.subarray(last, last + n), (2 * i + 1) * n);
  }
}

/** その場で変換する。re と im は n × n の絵を左上から横に並べたもの */
export function forward(kind: Kind, n: number, re: F32, im: F32): void {
  if (kind === 'dft') dft(n, re, im, -1);
  else dctForward(n, re, im);
}

/** その場で元に戻す。on を渡すと、0 だけの行（フラグが 0）の計算を飛ばす */
export function backward(kind: Kind, n: number, re: F32, im: F32, on?: Uint8Array): void {
  if (kind === 'dft') dft(n, re, im, 1, on);
  else dctBackward(n, re, im, on);
}
