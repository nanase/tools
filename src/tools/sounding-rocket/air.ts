/** 散乱の計算に使う大気（RGB 3 色）。長さは m。分子の係数は波長ごとの値（空の色のページの計算）を色に直したもの、ちりは砂漠の澄んだ空の値まで減らした */
export const RE = 6371e3;
export const TOP = 100e3;
export const HR = 8500;
export const HM = 1500;
export const BR = [5.98e-6, 11.76e-6, 28.04e-6];
export const BMS = 2.6e-6;
export const BMX = 2.9e-6;
export const BO = [2.62e-6, 1.65e-6, 0.02e-6];
export const TW = 128;
export const TH = 48;
export const MW = 32;
export const MH = 24;
const RT = RE + TOP;
const H = Math.sqrt(RT * RT - RE * RE);
const G = 0.76;

const ext = (h: number): [number, number, number] => {
  const r = Math.exp(-h / HR),
    m = BMX * Math.exp(-h / HM),
    o = Math.max(0, 1 - Math.abs(h - 25e3) / 15e3);
  return [0, 1, 2].map((i) => BR[i] * r + m + BO[i] * o) as [number, number, number];
};
const hit = (r: number, mu: number, R: number): number => {
  const d = r * r * (mu * mu - 1) + R * R;
  return d < 0 ? -1 : -r * mu + (R === RE ? -1 : 1) * Math.sqrt(d);
};
/** 大気の上端までの透過率。横は太陽などの向き、縦は高さ */
export function transTable(): Float32Array {
  const t = new Float32Array(TW * TH * 4),
    n = 60;
  for (let j = 0; j < TH; j++) {
    const rho = (j / (TH - 1)) * H,
      r = Math.sqrt(rho * rho + RE * RE),
      a = RT - r;
    for (let i = 0; i < TW; i++) {
      const D = a + (rho + H - a) * (i / (TW - 1)),
        mu = D > 0 ? (H * H - rho * rho - D * D) / (2 * r * D) : 1,
        s = [0, 0, 0];
      for (let k = 0; k < n; k++) {
        const x = ((k + 0.5) / n) * D,
          e = ext(Math.max(0, Math.sqrt(r * r + x * x + 2 * r * mu * x) - RE));
        for (let c = 0; c < 3; c++) s[c] += (e[c] * D) / n;
      }
      const q = (j * TW + i) * 4;
      for (let c = 0; c < 3; c++) t[q + c] = Math.exp(-s[c]);
      t[q + 3] = 1;
    }
  }
  return t;
}
function trans(t: Float32Array, r: number, mu: number): [number, number, number] {
  if (mu < 0 && r * r * (mu * mu - 1) + RE * RE > 0) return [0, 0, 0];
  const rho = Math.sqrt(Math.max(0, r * r - RE * RE)),
    d = hit(r, mu, RT),
    a = RT - r,
    x = Math.min(1, Math.max(0, (d - a) / (rho + H - a))) * (TW - 1),
    y = Math.min(1, rho / H) * (TH - 1),
    i = Math.min(TW - 2, Math.floor(x)),
    j = Math.min(TH - 2, Math.floor(y)),
    f = x - i,
    g = y - j;
  return [0, 1, 2].map((c) => {
    const v = (u: number, w: number) => t[(w * TW + u) * 4 + c];
    return (v(i, j) * (1 - f) + v(i + 1, j) * f) * (1 - g) + (v(i, j + 1) * (1 - f) + v(i + 1, j + 1) * f) * g;
  }) as [number, number, number];
}
/** 2 回目より後の散乱（向きによらない光とみなす。Hillaire 2020 の式 5〜10）。横は太陽の高さ、縦は高さの平方根 */
export function multiTable(t: Float32Array, albedo: readonly number[]): Float32Array {
  const out = new Float32Array(MW * MH * 4),
    N = 48,
    n = 20;
  for (let j = 0; j < MH; j++)
    for (let i = 0; i < MW; i++) {
      const h = Math.max(1, TOP * (j / (MH - 1)) ** 2),
        r = RE + h,
        ms = (i / (MW - 1)) * 2 - 1,
        L = [0, 0, 0],
        F = [0, 0, 0],
        ss = Math.sqrt(1 - ms * ms);
      for (let q = 0; q < N; q++) {
        const z = 1 - (2 * q + 1) / N,
          s = Math.sqrt(1 - z * z),
          p = q * 2.399963,
          nu = s * Math.cos(p) * ss + z * ms,
          g = z < 0 ? hit(r, z, RE) : -1,
          D = g > 0 ? g : hit(r, z, RT),
          T = [1, 1, 1];
        let s0 = 0;
        for (let k = 0; k < n; k++) {
          const s1 = D * ((k + 1) / n) ** 2,
            ds = s1 - s0,
            x = (s0 + s1) / 2,
            rr = Math.sqrt(r * r + x * x + 2 * r * z * x),
            hh = Math.max(0, rr - RE),
            e = ext(hh),
            tr = trans(t, rr, (r * ms + x * nu) / rr);
          s0 = s1;
          for (let c = 0; c < 3; c++) {
            const sc = BR[c] * Math.exp(-hh / HR) + BMS * Math.exp(-hh / HM),
              a = Math.exp(-e[c] * ds),
              f = e[c] > 0 ? (1 - a) / e[c] : ds;
            L[c] += (T[c] * sc * f * tr[c]) / (4 * Math.PI) / N;
            F[c] += (T[c] * sc * f) / N;
            T[c] *= a;
          }
        }
        if (g > 0) {
          const mu = (r * ms + D * nu) / RE;
          if (mu > 0) {
            const tr = trans(t, RE + 1, mu);
            for (let c = 0; c < 3; c++) L[c] += (((T[c] * albedo[c]) / Math.PI) * mu * tr[c]) / N;
          }
        }
      }
      for (let c = 0; c < 3; c++) out[(j * MW + i) * 4 + c] = L[c] / (1 - F[c]);
    }
  return out;
}
/** 地面が空から受ける光（上の半球の積分の見積もり） */
export function skyLight(t: Float32Array, m: Float32Array, sun: number): [number, number, number] {
  const i = Math.round(((sun + 1) / 2) * (MW - 1));
  const T = trans(t, RE + 1, sun);
  /* 上の半球から届く分。1 回散乱した光は、真上の減光の半分が下へ来るとみなす */
  return [0, 1, 2].map((c) => Math.max(0, sun) * (1 - T[c]) * 0.42 + Math.PI * m[i * 4 + c]) as [
    number,
    number,
    number,
  ];
}
export const PHASE_G = G;
