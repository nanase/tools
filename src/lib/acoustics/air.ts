/** 空気の定数と、空気の粘性による弦の損失（DOM に依存しない）。ギター・ピアノ・オルガン・ヴァイオリンで使う */

/** 空気の密度 [kg/m³]・粘性率 [Pa·s]・音速 [m/s] */
export const AIR = { rho: 1.2, eta: 1.8e-5, c: 343 } as const;

/** 空気の粘性による損失係数（Valette）。外径 d [m]・線密度 mu [kg/m]・周波数 f [Hz] */
export const etaAir = (d: number, mu: number, f: number): number =>
  (AIR.eta + d * Math.sqrt(Math.PI * AIR.eta * AIR.rho * f)) / (mu * f);
