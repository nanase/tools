/** 2 つの電球の寸法。線の太さと長さは、製品や資料の電力と光束に合うように計算で求めた（SOURCES.md） */

export type Kind = 'home' | 'mini';
export const KINDS: readonly Kind[] = ['home', 'mini'];

export interface Lamp {
  /** 標準の電圧と、選べる最大の電圧 [V] */
  volts: number;
  max: number;
  /** 線の太さと、伸ばした長さ [m] */
  d: number;
  len: number;
  /** 巻いたことで隠れない面の割合 */
  f: number;
  /** ガスに奪われる熱の係数。線 1 m あたり g·(T^1.7 − T0^1.7) [W]。アルゴンを入れたときの値 */
  g: number;
  /** ガラスと口金に吸われる割合 */
  glass: number;
  /** 製品に封入ガスが入っているか */
  filled: boolean;
  /** 標準の電圧と封入ガスで落ち着いた温度 [K] と明るさ [lm] の目安。図の明るさの基準に使う */
  usual: { T: number; lm: number };
}
export const LAMPS: Record<Kind, Lamp> = {
  home: {
    volts: 100,
    max: 110,
    d: 51e-6,
    len: 0.4564,
    f: 0.6,
    g: 2.292e-5,
    glass: 0.053,
    filled: true,
    usual: { T: 2772, lm: 857 },
  },
  mini: {
    volts: 2.5,
    max: 3,
    d: 35.86e-6,
    len: 0.014067,
    f: 0.7,
    g: 5.6e-5,
    glass: 0.055,
    filled: false,
    usual: { T: 2646, lm: 6.3 },
  },
};
