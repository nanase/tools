/**
 * 標本化と再生のフィルタ（DOM に依存しない）。入力は F [Hz] の浮動小数の列で、1 周でつながるものとして扱う（端は繰り返す）。
 * PCM と ADPCM のページが使う
 */

export type Rc = 'smooth' | 'stair';

const sinc = (v: number) => (Math.abs(v) < 1e-9 ? 1 : Math.sin(Math.PI * v) / (Math.PI * v));

/* ---------- 窓付き sinc の表（u はサンプルの間隔を 1 とする距離。ハン窓で ±Z サンプル） ---------- */
const Z = 12,
  TB = 4096;
/** 入力のローパスの −6 dB の点（標本化周波数に対する比。ナイキスト周波数の手前で落とす） */
export const AA_CUT = 0.46;
const tabA = new Float64Array(TB + 2),
  tabR = new Float64Array(TB + 2);
for (let i = 0; i <= TB + 1; i++) {
  const u = (i / TB) * Z,
    w = u >= Z ? 0 : 0.5 + 0.5 * Math.cos((Math.PI * u) / Z),
    c = 2 * AA_CUT;
  tabA[i] = sinc(c * u) * c * w;
  tabR[i] = sinc(u) * w;
}

/** 標本化。aa で入力のローパスを通す（fs ≥ F では通さず、線形補間で読む） */
export function sample(x: ArrayLike<number>, F: number, fs: number, aa: boolean): Float64Array {
  const N = x.length,
    Nf = Math.max(1, Math.round((N * fs) / F)),
    s = new Float64Array(Nf),
    r = N / Nf;
  if (!aa || fs >= F) {
    for (let n = 0; n < Nf; n++) {
      const c = n * r,
        j = Math.floor(c),
        a = c - j;
      s[n] = x[j % N] * (1 - a) + x[(j + 1) % N] * a;
    }
    return s;
  }
  const hw = Z * r,
    sc = TB / (r * Z),
    g = 1 / r;
  for (let n = 0; n < Nf; n++) {
    const c = n * r,
      j0 = Math.ceil(c - hw),
      j1 = Math.floor(c + hw);
    let v = 0;
    for (let j = j0; j <= j1; j++) {
      const jj = j < 0 ? j + N : j >= N ? j - N : j;
      v += x[jj] * tabA[(Math.abs(j - c) * sc) | 0];
    }
    s[n] = v * g;
  }
  return s;
}

/** 再生（サンプルから F の列へ）。stair は階段のまま、smooth は窓付き sinc で補間する。fs ≥ F は間引くだけ */
export function restore(y: ArrayLike<number>, F: number, fs: number, N: number, rc: Rc): Float32Array {
  const o = new Float32Array(N),
    Nf = y.length,
    q = Nf / N;
  if (fs >= F || rc === 'stair') {
    for (let i = 0; i < N; i++) o[i] = y[Math.floor(i * q) % Nf];
    return o;
  }
  const sc = TB / Z;
  for (let i = 0; i < N; i++) {
    const c = i * q,
      n0 = Math.ceil(c - Z),
      n1 = Math.floor(c + Z);
    let v = 0;
    for (let n = n0; n <= n1; n++) {
      const nn = n < 0 ? n + Nf : n >= Nf ? n - Nf : n;
      v += y[nn] * tabR[(Math.abs(n - c) * sc) | 0];
    }
    o[i] = v;
  }
  return o;
}
