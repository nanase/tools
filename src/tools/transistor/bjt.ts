/** バイポーラトランジスタの電流の計算（ガンメル・プーンのモデル）。値の出典は SOURCES.md */
export type Pol = 'npn' | 'pnp';
interface Model {
  is: number;
  bf: number;
  br: number;
  vaf: number;
  ne: number;
  ise: number;
  ikf: number;
}
const MODELS: Record<Pol, Model> = {
  /* PN2222A */
  npn: { is: 14.34e-15, bf: 255.9, br: 6.092, vaf: 74.03, ne: 1.307, ise: 14.34e-15, ikf: 0.2847 },
  /* PN2907A */
  pnp: { is: 650.6e-18, bf: 231.7, br: 3.563, vaf: 115.7, ne: 1.829, ise: 54.81e-15, ikf: 1.079 },
};
/** 約 27 ℃ の熱電圧 [V] */
export const VT = 0.025852;
/** コレクタの直列の抵抗 [Ω] */
export const RC: Record<Pol, number> = { npn: 1, pnp: 0.715 };
/** 標準の厚さのベースと、キャリアが再結合するまでに進む距離の比 W/L。実際の値の資料がないため仮定した */
const WL = 0.03;
/** 大きな電圧で桁あふれしないように、途中から直線で延ばした指数関数 */
const exp = (x: number): number => (x > 60 ? Math.exp(60) * (x - 59) : Math.exp(x));

export interface Flow {
  /** コレクタとベースに流れ込む電流 [A] */
  ic: number;
  ib: number;
  /** エミッタ側・コレクタ側からベースを通り抜ける電流 [A] */
  fwd: number;
  rev: number;
}
/**
 * 電圧は npn 型の向きにそろえて渡す（pnp 型では符号を逆にする）。w はベースの厚さで、標準の何倍か。
 * 厚さ W のベースを通り抜ける電流は 1/sinh(W/L) に比例し、途中で再結合する分は cosh(W/L) − 1 に比例する
 */
export function bjt(pol: Pol, vbe: number, vbc: number, w = 1): Flow {
  const m = MODELS[pol],
    e = m.is * (exp(vbe / VT) - 1),
    c = m.is * (exp(vbc / VT) - 1),
    q1 = 1 / Math.max(0.05, 1 - vbc / m.vaf),
    qb = (q1 * (1 + Math.sqrt(1 + (4 * Math.max(0, e)) / m.ikf))) / 2,
    thin = Math.sinh(WL) / Math.sinh(w * WL),
    fwd = (e / qb) * thin,
    rev = (c / qb) * thin,
    lost = Math.cosh(w * WL) - Math.cosh(WL),
    ib = e / m.bf + m.ise * (exp(vbe / (m.ne * VT)) - 1) + c / m.br + (fwd + rev) * lost;
  return { ic: fwd - rev - c / m.br, ib, fwd, rev };
}

/** トランジスタの状態: 遮断・活性・飽和 */
export type Mode = 'off' | 'act' | 'sat';
/** コレクタ電流 ic [A] が least に満たなければ遮断とする。vbc は npn 型の向きの、ベースとコレクタの内側の間の電圧 */
export const modeOf = (ic: number, vbc: number, least = 2e-4): Mode => (ic < least ? 'off' : vbc > 0 ? 'sat' : 'act');
