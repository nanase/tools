/**
 * 白金触媒カイロと使い捨てカイロの簡略な熱の計算（DOM に依存しない）。
 * 触媒と本体を 2 つの熱容量とし、発熱と放熱の差で温度を進める。反応の速さと熱の逃げやすさは、
 * 触媒の動作温度・本体の温度・持続時間の公表値に合わせた目安で、根拠は Theory.astro の「このツールで決めたこと」にある
 */
import { clamp } from '@lib/num/clamp';

const R = 8.314;
/** 空気の酸素の割合（体積） */
export const AIR = 0.2095;
/** 気体 1 mol の体積 [L]（25 ℃） */
const VM = 24.47;
/** ベンジン 1 mL の燃焼熱 [kJ]（ヘプタンの低位） */
const FUEL_KJ = 30.48;
/** 酸素 1 mol あたりの熱 [kJ]。ヘプタンの燃焼と、鉄のさび */
const O2_KJ = 406;
const IRON_O2_KJ = 549;
/** ベンジンの満量と、給油 1 回の量 [mL] */
export const FULL = 25;
export const CUP = 12.5;
/** 触媒と本体の熱容量 [J/K] */
const C_CAT = 2;
const C_BODY = 250;
/** あぶる炎の温度 [℃] と、触媒への熱の伝わりやすさ [W/K] */
const FLAME_T = 800;
const FLAME_G = 0.25;
/** 反応中とみなす発熱 [W] */
const ON_Q = 1.2;
/** 使い捨てカイロが発熱中とみなす発熱 [W] */
const IRON_ON_Q = 0.6;
/** 反応が安定しているときの発熱の目安 [W]。図の粒の数の基準 */
export const FULL_Q = 8.8;

export type Place = 'pocket' | 'room' | 'snow';
export interface PlaceDef {
  name: string;
  /** 周りの温度 [℃] */
  Ta: number;
  /** 本体から周りへの熱の逃げやすさ [W/K] */
  Gb: number;
  /** 触媒から本体への熱の逃げやすさ [W/K] */
  Gc: number;
}
export const PLACES: Record<Place, PlaceDef> = {
  pocket: { name: 'ポケット', Ta: 30, Gb: 0.293, Gc: 0.03 },
  room: { name: '室内', Ta: 20, Gb: 0.293, Gc: 0.03 },
  snow: { name: '雪の上', Ta: -5, Gb: 0.85, Gc: 0.046 },
};

/** 密閉した袋。V は中の空気 [L]、o2 は残りの酸素 [mol] */
export interface Bag {
  V: number;
  o2: number;
}
const newBag = (V: number): Bag => ({ V, o2: (V / VM) * AIR });
/** 閉じたときの酸素のうち、残っている割合 */
export const bagLeft = (bag: Bag): number => bag.o2 / newBag(bag.V).o2;
/** カイロに届く空気の酸素の割合 */
const oxygen = (bag: Bag | null): number => (bag ? bag.o2 / (bag.V / VM) : AIR);

/** ヘプタンの蒸気圧（アントワン式）の相対値 */
const vapour = (T: number): number => {
  const K = T + 273.15,
    [a, b, c] = K < 297 ? [4.81803, 1635.409, -27.338] : [4.02832, 1268.636, -56.199];
  return 10 ** (a - b / (K + c));
};
const VAPOUR_60 = vapour(60);

/**
 * 触媒の温度 T での発熱 [W]。反応・酸素の供給・ベンジンの供給の 3 つで決まり、遅いものほど強く影響する。
 * Tb は本体の温度、x は酸素の割合、fuel はベンジンの残り [mL]
 */
export function heatGen(T: number, Tb: number, x: number, fuel: number): number {
  if (fuel <= 0 || x <= 0) return 0;
  const react = 7.4 * Math.exp((-70000 / R) * (1 / (T + 273.15) - 1 / 403.15)),
    air = (13 * x) / AIR,
    vap = 27 * Math.sqrt(vapour(Math.max(-30, Tb)) / VAPOUR_60) * Math.min(1, fuel / 0.02);
  return 1 / (1 / react + 1 / air + 1 / vap);
}
/** 触媒の温度 T での放熱 [W] */
export const heatLoss = (T: number, Tb: number, place: Place): number => PLACES[place].Gc * (T - Tb);

export class Warmer {
  /** 経過時間 [s] */
  t = 0;
  /** 触媒と本体の温度 [℃] */
  T: number;
  Tb: number;
  fuel = FULL;
  bag: Bag | null = null;
  /** 今の発熱 [W] */
  q = 0;

  constructor(
    public place: Place = 'room',
    T = PLACES[place].Ta,
    Tb = T,
  ) {
    this.T = T;
    this.Tb = Tb;
  }

  /** 触媒に届く空気の酸素の割合 */
  get x(): number {
    return oxygen(this.bag);
  }
  /** 反応中か。袋から出した直後にも正しく出るよう、前の刻みの q でなく今の状態から求める */
  get on(): boolean {
    return heatGen(this.T, this.Tb, this.x, this.fuel) > ON_Q;
  }
  putIn(V: number): void {
    this.bag ??= newBag(V);
  }
  takeOut(): void {
    this.bag = null;
  }
  refuel(): void {
    this.fuel = Math.min(FULL, this.fuel + CUP);
  }

  /** dt 秒進める。flame は触媒に炎を当てている間 */
  step(dt: number, flame = false): this {
    const e = PLACES[this.place];
    for (let left = dt; left > 1e-9; ) {
      const h = Math.min(left, flame ? 0.1 : 1);
      left -= h;
      let q = heatGen(this.T, this.Tb, this.x, this.fuel);
      if (this.bag) {
        q = Math.min(q, (this.bag.o2 * O2_KJ * 1000) / h);
        this.bag.o2 = Math.max(0, this.bag.o2 - (q * h) / 1000 / O2_KJ);
      }
      this.fuel = Math.max(0, this.fuel - (q * h) / 1000 / FUEL_KJ);
      this.q = q;
      const loss = heatLoss(this.T, this.Tb, this.place);
      this.T += ((q - loss + (flame ? FLAME_G * (FLAME_T - this.T) : 0)) * h) / C_CAT;
      this.Tb += ((loss - e.Gb * (this.Tb - e.Ta)) * h) / C_BODY;
      this.t += h;
    }
    return this;
  }

  clone(): Warmer {
    const w = new Warmer(this.place, this.T, this.Tb);
    w.t = this.t;
    w.fuel = this.fuel;
    w.q = this.q;
    w.bag = this.bag && { ...this.bag };
    return w;
  }

  /** 今すぐ袋から出して place に置いたら、あぶらずに反応が続くか（15 分先まで進めて確かめる） */
  revives(place: Place = this.place): boolean {
    const w = this.clone();
    w.bag = null;
    w.place = place;
    for (let i = 0; i < 900; i++) {
      w.step(1);
      if (w.q < 0.05) return false;
    }
    return w.q > 2.5;
  }
}

/** 使い捨てカイロの発熱 [W]。鉄は常温でもさびるので、越える温度がない */
export const ironGen = (T: number, x: number, left: number): number =>
  ((2.6 * x) / AIR) * clamp(0.7 + (0.3 * (T - 10)) / 40, 0.25, 1.15) * Math.min(1, left * 4);
/** 使い捨てカイロの放熱 [W] */
export const ironLoss = (T: number, place: Place): number =>
  0.12 * (place === 'snow' ? 2.6 : 1) * (T - PLACES[place].Ta);

export class Iron {
  T: number;
  bag: Bag | null = null;
  q = 0;
  /** さびていない鉄の割合 */
  left = 1;

  constructor(public place: Place = 'room') {
    this.T = PLACES[place].Ta;
  }
  get x(): number {
    return oxygen(this.bag);
  }
  get on(): boolean {
    return ironGen(this.T, this.x, this.left) > IRON_ON_Q;
  }
  /** 鉄がほとんどさびて、空気があっても発熱しないか */
  get spent(): boolean {
    return ironGen(this.T, AIR, this.left) <= IRON_ON_Q;
  }
  putIn(V: number): void {
    this.bag ??= newBag(V);
  }
  takeOut(): void {
    this.bag = null;
  }
  step(dt: number): this {
    for (let left = dt; left > 1e-9; ) {
      const h = Math.min(left, 1);
      left -= h;
      let q = ironGen(this.T, this.x, this.left);
      this.left = Math.max(0, this.left - (q * h) / 125e3);
      if (this.bag) {
        q = Math.min(q, (this.bag.o2 * IRON_O2_KJ * 1000) / h);
        this.bag.o2 = Math.max(0, this.bag.o2 - (q * h) / 1000 / IRON_O2_KJ);
      }
      this.q = q;
      this.T += ((q - ironLoss(this.T, this.place)) * h) / 110;
    }
    return this;
  }
}

/** 発熱と放熱が等しくなる温度。stable は、少しずれても戻る温度（落ち着く温度） */
export interface Balance {
  T: number;
  stable: boolean;
}
/** 温度の並び ts での発熱 g と放熱 l から、2 つの線の交わる温度を求める */
export function balances(ts: readonly number[], g: readonly number[], l: readonly number[]): Balance[] {
  const out: Balance[] = [];
  for (let i = 0; i + 1 < ts.length; i++) {
    const a = g[i] - l[i],
      b = g[i + 1] - l[i + 1];
    if (a > 0 !== b > 0) out.push({ T: ts[i] + ((ts[i + 1] - ts[i]) * a) / (a - b), stable: a > 0 });
  }
  return out;
}
