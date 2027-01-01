/**
 * 対称な行列の一般化固有値問題 K x = λ M x（M は正定値）を解く（DOM に依存しない）。M のコレスキー分解で
 * ふつうの固有値問題に直し、ハウスホルダー変換で三重対角にして QL 法で解く（EISPACK の tred2・tql2 の手順）
 */

/** 固有値を小さい順に、固有ベクトルを列に持つ行列（xᵀ M x = 1）で返す。K・M は書き換える */
export function eigen(K: Float64Array, M: Float64Array, n: number): { val: Float64Array; vec: Float64Array } {
  const L = M;
  for (let j = 0; j < n; j++)
    for (let i = j; i < n; i++) {
      let s = L[i * n + j];
      for (let k = 0; k < j; k++) s -= L[i * n + k] * L[j * n + k];
      L[i * n + j] = i === j ? Math.sqrt(s) : s / L[j * n + j];
    }
  /* A = L⁻¹ K L⁻ᵀ */
  const V = K;
  for (let c = 0; c < n; c++)
    for (let i = 0; i < n; i++) {
      let s = V[i * n + c];
      for (let k = 0; k < i; k++) s -= L[i * n + k] * V[k * n + c];
      V[i * n + c] = s / L[i * n + i];
    }
  for (let r = 0; r < n; r++)
    for (let i = 0; i < n; i++) {
      let s = V[r * n + i];
      for (let k = 0; k < i; k++) s -= L[i * n + k] * V[r * n + k];
      V[r * n + i] = s / L[i * n + i];
    }
  const d = new Float64Array(n),
    e = new Float64Array(n);
  tridiagonal(V, d, e, n);
  ql(V, d, e, n);
  /* x = L⁻ᵀ z */
  const order = Array.from(d, (_, i) => i).sort((a, b) => d[a] - d[b]),
    vec = new Float64Array(n * n);
  order.forEach((c, o) => {
    for (let i = n - 1; i >= 0; i--) {
      let s = V[i * n + c];
      for (let k = i + 1; k < n; k++) s -= L[k * n + i] * vec[k * n + o];
      vec[i * n + o] = s / L[i * n + i];
    }
  });
  return { val: Float64Array.from(order, (c) => d[c]), vec };
}

/** 対称行列 V を三重対角にする（d は対角、e は副対角。V は変換の行列になる） */
function tridiagonal(V: Float64Array, d: Float64Array, e: Float64Array, n: number): void {
  for (let j = 0; j < n; j++) d[j] = V[(n - 1) * n + j];
  for (let i = n - 1; i > 0; i--) {
    let scale = 0,
      h = 0;
    for (let k = 0; k < i; k++) scale += Math.abs(d[k]);
    if (scale === 0) {
      e[i] = d[i - 1];
      for (let j = 0; j < i; j++) {
        d[j] = V[(i - 1) * n + j];
        V[i * n + j] = V[j * n + i] = 0;
      }
    } else {
      for (let k = 0; k < i; k++) {
        d[k] /= scale;
        h += d[k] * d[k];
      }
      const f = d[i - 1],
        g = f > 0 ? -Math.sqrt(h) : Math.sqrt(h);
      e[i] = scale * g;
      h -= f * g;
      d[i - 1] = f - g;
      e.fill(0, 0, i);
      for (let j = 0; j < i; j++) {
        const x = d[j];
        V[j * n + i] = x;
        let y = e[j] + V[j * n + j] * x;
        for (let k = j + 1; k < i; k++) {
          y += V[k * n + j] * d[k];
          e[k] += V[k * n + j] * x;
        }
        e[j] = y;
      }
      let s = 0;
      for (let j = 0; j < i; j++) {
        e[j] /= h;
        s += e[j] * d[j];
      }
      const hh = s / (h + h);
      for (let j = 0; j < i; j++) e[j] -= hh * d[j];
      for (let j = 0; j < i; j++) {
        const x = d[j],
          y = e[j];
        for (let k = j; k < i; k++) V[k * n + j] -= x * e[k] + y * d[k];
        d[j] = V[(i - 1) * n + j];
        V[i * n + j] = 0;
      }
    }
    d[i] = h;
  }
  for (let i = 0; i < n - 1; i++) {
    V[(n - 1) * n + i] = V[i * n + i];
    V[i * n + i] = 1;
    const h = d[i + 1];
    if (h !== 0) {
      for (let k = 0; k <= i; k++) d[k] = V[k * n + i + 1] / h;
      for (let j = 0; j <= i; j++) {
        let g = 0;
        for (let k = 0; k <= i; k++) g += V[k * n + i + 1] * V[k * n + j];
        for (let k = 0; k <= i; k++) V[k * n + j] -= g * d[k];
      }
    }
    for (let k = 0; k <= i; k++) V[k * n + i + 1] = 0;
  }
  for (let j = 0; j < n; j++) {
    d[j] = V[(n - 1) * n + j];
    V[(n - 1) * n + j] = 0;
  }
  V[n * n - 1] = 1;
  e[0] = 0;
}

/** 三重対角の行列を QL 法で対角にする */
function ql(V: Float64Array, d: Float64Array, e: Float64Array, n: number): void {
  e.copyWithin(0, 1);
  e[n - 1] = 0;
  let f = 0,
    tst = 0;
  for (let l = 0; l < n; l++) {
    tst = Math.max(tst, Math.abs(d[l]) + Math.abs(e[l]));
    let m = l;
    while (m < n - 1 && Math.abs(e[m]) > Number.EPSILON * tst) m++;
    if (m > l)
      do {
        let g = d[l],
          p = (d[l + 1] - g) / (2 * e[l]),
          r = p < 0 ? -Math.hypot(p, 1) : Math.hypot(p, 1);
        d[l] = e[l] / (p + r);
        d[l + 1] = e[l] * (p + r);
        const dl1 = d[l + 1],
          h = g - d[l];
        for (let i = l + 2; i < n; i++) d[i] -= h;
        f += h;
        p = d[m];
        let c = 1,
          c2 = 1,
          c3 = 1,
          s = 0,
          s2 = 0;
        const el1 = e[l + 1];
        for (let i = m - 1; i >= l; i--) {
          c3 = c2;
          c2 = c;
          s2 = s;
          g = c * e[i];
          const hh = c * p;
          r = Math.hypot(p, e[i]);
          e[i + 1] = s * r;
          s = e[i] / r;
          c = p / r;
          p = c * d[i] - s * g;
          d[i + 1] = hh + s * (c * g + s * d[i]);
          for (let k = 0; k < n; k++) {
            const x = V[k * n + i + 1];
            V[k * n + i + 1] = s * V[k * n + i] + c * x;
            V[k * n + i] = c * V[k * n + i] - s * x;
          }
        }
        p = (-s * s2 * c3 * el1 * e[l]) / dl1;
        e[l] = s * p;
        d[l] = c * p;
      } while (Math.abs(e[l]) > Number.EPSILON * tst);
    d[l] += f;
    e[l] = 0;
  }
}
