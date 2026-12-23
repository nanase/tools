/** 配電の方式と、中性線が切れたとき・漏電したときの電圧と電流 */
import { add, type Phasor, polar, scale, sum, ZERO } from './phasor';

export type SystemKey = 'jp' | 'v' | 'us' | 'eu';
/** 活線（大地との間に電圧がある線） */
export type Hot = 'L1' | 'L2' | 'L3';
export type Wire = Hot | 'N';

export interface System {
  /** 周波数 [Hz] */
  hz: number;
  /** ふつうのコンセントの電圧 [V] */
  nominal: number;
  /** 活線どうしの間の電圧 [V] */
  line: number;
  /** 中性線から見た活線の電圧 */
  hot: Readonly<Partial<Record<Hot, Phasor>>>;
  /** 線を並べる順（図の上から） */
  wires: readonly Wire[];
  /** 家電のアースを大地へつなぐ方式（TT）か。違えば中性線へつなぐ方式（TN） */
  toGround: boolean;
}

export const SYSTEMS: Readonly<Record<SystemKey, System>> = {
  jp: {
    hz: 50,
    nominal: 100,
    line: 200,
    hot: { L1: polar(100, 0), L2: polar(100, 180) },
    wires: ['L1', 'N', 'L2'],
    toGround: true,
  },
  v: {
    hz: 50,
    nominal: 100,
    line: 200,
    hot: { L1: polar(100, 0), L2: polar(100, 180), L3: polar(100 * Math.sqrt(3), 90) },
    wires: ['L1', 'N', 'L2', 'L3'],
    toGround: true,
  },
  us: {
    hz: 60,
    nominal: 120,
    line: 240,
    hot: { L1: polar(120, 0), L2: polar(120, 180) },
    wires: ['L1', 'N', 'L2'],
    toGround: false,
  },
  eu: {
    hz: 50,
    nominal: 230,
    line: 400,
    hot: { L1: polar(230, 0), L2: polar(230, -120), L3: polar(230, 120) },
    wires: ['L1', 'L2', 'L3', 'N'],
    toGround: false,
  },
};

/** 変圧器の中性点から見た線の電圧 */
export const voltageOf = (s: System, w: Wire): Phasor => (w === 'N' ? ZERO : (s.hot[w] ?? ZERO));

/** 中性線につながる家電。watts は定格の電圧での消費電力で、切っていれば 0 [W] */
export interface Load {
  hot: Hot;
  watts: number;
}
/** 家電をすべて切っても割り算ができるように足す、ごく小さい漏れ [S] */
const TINY = 1e-7;
/**
 * 中性線が切れたときの、家の中性線の電圧。家電の抵抗を一定とみなすと、活線の電圧を各家電の
 * 電流の流れやすさ（抵抗の逆数）で重みづけした平均になる（ミルマンの定理）
 */
export function floatingNeutral(s: System, loads: readonly Load[]): Phasor {
  const g = loads.map((l) => l.watts / s.nominal ** 2 + TINY),
    total = g.reduce((a, b) => a + b, 0);
  return scale(sum(loads.map((l, i) => scale(voltageOf(s, l.hot), g[i]))), 1 / total);
}

/** 人の体の抵抗 [Ω] */
const BODY = 1000;
/** 乾いた床の、足もとから大地までの抵抗 [Ω]。ぬれた床では 0 とみなす */
const DRY_FLOOR = 100_000;
/** 大地へつなぐ方式の、変圧器の接地と家の接地の抵抗 [Ω] */
const GROUND = { source: 20, house: 50 };
/** 中性線へつなぐ方式の、帰りの電線とアースの線の抵抗 [Ω] */
const RETURN = { source: 0.2, house: 0.4 };
/** 漏電した所までの電線の抵抗 [Ω] */
const LINE = 0.3;
/** どこにもつながっていない外箱と大地の間の抵抗 [Ω] */
const OPEN = 1e9;
/** 漏電遮断器が切れる電流 [A] */
const ELB_TRIP = 0.03;

export interface Leak {
  /** 外箱と大地の間の電圧 [V] */
  volts: number;
  /** 人の体を通る電流 [A] */
  body: number;
  /** 漏れる電流 [A] */
  amps: number;
  /** 漏れた電流が変圧器の接地の抵抗を流れて、中性線と大地の間に出る電圧 [V] */
  sourceVolts: number;
  /** 切れるブレーカ（漏電遮断器か、ふつうのブレーカ） */
  trip: '' | 'elb' | 'mcb';
}
export interface LeakConditions {
  /** 外箱にアースの線があるか */
  earth: boolean;
  /** 漏電遮断器があるか */
  elb: boolean;
  /** 人が外箱に触れているか */
  touch: boolean;
  /** 人の足もとの床がぬれているか */
  wet: boolean;
}
/** 活線が外箱に触れたときの漏電。遮断器が切れる前の値を返す */
export function leakOf(s: System, { earth, elb, touch, wet }: LeakConditions): Leak {
  const r = s.toGround ? GROUND : RETURN,
    person = BODY + (wet ? 0 : DRY_FLOOR),
    g = (earth ? 1 / r.house : 0) + (touch ? 1 / person : 0),
    down = g ? 1 / g : OPEN,
    amps = s.nominal / (LINE + down + r.source),
    /* 中性線へつなぐ方式では、電流が大地を通らず、変圧器の側は大地と同じ電圧のまま */
    sourceVolts = s.toGround ? amps * r.source : 0,
    volts = amps * (down + (s.toGround ? 0 : r.source));
  return {
    volts,
    body: touch ? volts / person : 0,
    amps,
    sourceVolts,
    trip: !s.toGround && earth ? 'mcb' : elb && amps > ELB_TRIP ? 'elb' : '',
  };
}
/** 漏れた電流が接地の抵抗を流れるために、大地から見た電源全体の電圧がずれる分。hot は漏れた活線 */
export const leakShift = (s: System, hot: Hot, lk: Leak): Phasor =>
  scale(voltageOf(s, hot), -lk.sourceVolts / s.nominal);

/** 三相のモータの 1 相に流れる電流。3 本に同じ大きさで、3 分の 1 周期ずつずれて流れる */
export function motorCurrent(s: System, hot: Hot, watts: number): Phasor {
  const hots = Object.values(s.hot),
    mid = scale(sum(hots), 1 / hots.length);
  return scale(add(voltageOf(s, hot), scale(mid, -1)), watts / s.line ** 2);
}

/** 電圧が高すぎる・低すぎる。定格の ±15 % を境目にする */
export type Grade = 'ok' | 'over' | 'under';
export const gradeOf = (v: number, nominal: number): Grade =>
  v > nominal * 1.15 ? 'over' : v < nominal * 0.85 ? 'under' : 'ok';
