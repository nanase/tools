/** 衝突の計算の材料の定数（Tillotson の状態方程式・強度・熱）: 岩・砂・氷・鉄・水など */

import type { ImpactorKey, TargetKey } from './model';

interface Mat {
  rho0: number;
  A: number;
  B: number;
  a: number;
  b: number;
  E0: number;
  Eiv: number;
  Ecv: number;
  alpha: number;
  beta: number;
  /** 傷のない岩の粘着力 [Pa] */
  Y0: number;
  mui: number;
  Ylim: number;
  /** 砕けた岩の粘着力 [Pa] */
  Yd0: number;
  mud: number;
  /** 融点 [K] */
  Tm: number;
  cv: number;
  /** 引張の限界 [Pa] */
  Pmin: number;
}

/** Tillotson の定数は Melosh 1989 と Benz & Asphaug 1999、強度は Collins ほか 2004 の形。砂は岩の定数を弱くしたもの */
export const MATS: Record<TargetKey | ImpactorKey, Mat> = {
  rock: {
    rho0: 2680,
    A: 18e9,
    B: 18e9,
    a: 0.5,
    b: 1.3,
    E0: 16e6,
    Eiv: 3.5e6,
    Ecv: 18e6,
    alpha: 5,
    beta: 5,
    Y0: 10e6,
    mui: 2,
    Ylim: 2.5e9,
    Yd0: 1e4,
    mud: 0.6,
    Tm: 1673,
    cv: 1000,
    Pmin: 100e6,
  },
  sand: {
    rho0: 1750,
    A: 2.67e9,
    B: 2.67e9,
    a: 0.5,
    b: 1.3,
    E0: 16e6,
    Eiv: 3.5e6,
    Ecv: 18e6,
    alpha: 5,
    beta: 5,
    Y0: 1e4,
    mui: 0.6,
    Ylim: 1e9,
    Yd0: 1e4,
    mud: 0.6,
    Tm: 1673,
    cv: 1000,
    Pmin: 1e4,
  },
  water: {
    rho0: 998,
    A: 2.18e9,
    B: 13.25e9,
    a: 0.7,
    b: 0.15,
    E0: 7e6,
    Eiv: 0.419e6,
    Ecv: 2.69e6,
    alpha: 10,
    beta: 5,
    Y0: 0,
    mui: 0,
    Ylim: 0,
    Yd0: 0,
    mud: 0,
    Tm: 1,
    cv: 4186,
    Pmin: 0,
  },
  stone: {
    rho0: 2700,
    A: 26.7e9,
    B: 26.7e9,
    a: 0.5,
    b: 1.5,
    E0: 487e6,
    Eiv: 4.72e6,
    Ecv: 18.2e6,
    alpha: 5,
    beta: 5,
    Y0: 10e6,
    mui: 1.2,
    Ylim: 3.5e9,
    Yd0: 1e4,
    mud: 0.6,
    Tm: 1373,
    cv: 1000,
    Pmin: 100e6,
  },
  iron: {
    rho0: 7800,
    A: 128e9,
    B: 105e9,
    a: 0.5,
    b: 1.5,
    E0: 9.5e6,
    Eiv: 2.4e6,
    Ecv: 8.67e6,
    alpha: 5,
    beta: 5,
    Y0: 100e6,
    mui: 1,
    Ylim: 1e9,
    Yd0: 1e6,
    mud: 0.6,
    Tm: 1811,
    cv: 450,
    Pmin: 500e6,
  },
  ice: {
    rho0: 917,
    A: 9.47e9,
    B: 9.47e9,
    a: 0.3,
    b: 0.1,
    E0: 10e6,
    Eiv: 0.773e6,
    Ecv: 3.04e6,
    alpha: 10,
    beta: 5,
    Y0: 1e6,
    mui: 0.7,
    Ylim: 100e6,
    Yd0: 1e4,
    mud: 0.5,
    Tm: 273,
    cv: 2100,
    Pmin: 2e6,
  },
};
