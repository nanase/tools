/**
 * 対称な三重対角行列の固有値と固有ベクトル（QL 法）。d は対角、e は隣の成分で、d に固有値が残る。
 * z は単位行列を渡すと、固有ベクトルが行ごとに並ぶ（n×n）
 */
export function tql(d: Float64Array, e: Float64Array, z: Float64Array, n: number): void {
  e[n - 1] = 0;
  for (let l = 0; l < n; l++) {
    for (let it = 0; it < 60; it++) {
      let m = l;
      for (; m < n - 1; m++) if (Math.abs(e[m]) <= 1e-15 * (Math.abs(d[m]) + Math.abs(d[m + 1]))) break;
      if (m === l) break;
      let g = (d[l + 1] - d[l]) / (2 * e[l]),
        r = Math.hypot(g, 1);
      g = d[m] - d[l] + e[l] / (g + (g >= 0 ? r : -r));
      let s = 1,
        c = 1,
        p = 0,
        i = m - 1;
      for (; i >= l; i--) {
        let f = s * e[i];
        const b = c * e[i];
        r = Math.hypot(f, g);
        e[i + 1] = r;
        if (r === 0) {
          d[i + 1] -= p;
          e[m] = 0;
          break;
        }
        s = f / r;
        c = g / r;
        g = d[i + 1] - p;
        r = (d[i] - g) * s + 2 * c * b;
        p = s * r;
        d[i + 1] = g + p;
        g = c * r - b;
        for (let k = 0; k < n; k++) {
          const x = i * n + k,
            y = x + n;
          f = z[y];
          z[y] = s * z[x] + c * f;
          z[x] = c * z[x] - s * f;
        }
      }
      if (r === 0 && i >= l) continue;
      d[l] -= p;
      e[l] = g;
      e[m] = 0;
    }
  }
}
