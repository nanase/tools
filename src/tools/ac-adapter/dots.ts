/** 電流の粒: 図の時点の電流から、進みと濃さを決める */
import type { V3 } from './matrix';
import { hf, type Run } from './model';
import { PATHS } from './paths';
import { type Dot, raw } from './stage';
import { sample } from './waves';
import { LOW } from './words';

/** 100 V 側と 5 V 側の色。図の配線の色とそろえ、テーマで変えない */
export const SIDE = { hot: '#ffb84a', cold: '#66d6f2' } as const;
export const HOT = raw(SIDE.hot),
  COLD = raw(SIDE.cold),
  SIGNAL = raw('#8be88f');

/** 名前の表示に要る状態 */
export interface LabelState {
  stage: number;
  vac: number;
  /** 平滑コンデンサがある */
  cap: boolean;
}
/** 図の今の時点。u はコンセントの、h はスイッチの 1 周期の中の位置（0〜1） */
export interface Moment {
  u: number;
  h: number;
}
export interface FilmState extends LabelState {
  /** 自動調整が入っている */
  fb: boolean;
  /** 機器が使う電流 [A] */
  load: number;
  run: Run;
}
/** 粒の速さ [mm/s]。電流 i が大きいほど速いが、弱い電流でも動きが見えるよう差を縮める。full は最も大きい電流 */
const speed = (i: number, full: number): number => (i > 0.005 ? 5 + 34 * Math.sqrt(i / full) : 0);
/** 今の時点の、コンセントの電圧・整流ダイオードの電流・トランスの電圧と電流 */
export const nowOf = (r: Run, { u, h }: Moment) => ({
  ac: sample(r.ac, u),
  bridge: sample(r.ibr, u),
  coil: hf(h, sample(r.bus, u), r.ton, r.outAvg),
});

/** 粒の進み [mm]。電流の道ごとに持つ */
export class Flow {
  /** コンセントがプラスのとき・マイナスのときに整流ダイオードを通る電流 */
  plus = 0;
  minus = 0;
  /** トランスの 100 V 側と 5 V 側・機器・信号 */
  primary = 0;
  secondary = 0;
  out = 0;
  signal = 0;
  step(dt: number, { run, load }: FilmState, m: Moment): void {
    const { ac, bridge, coil } = nowOf(run, m);
    if (ac > 0) this.plus += speed(bridge, 1) * dt;
    else this.minus += speed(bridge, 1) * dt;
    this.primary += speed(coil.ip, 0.9) * dt;
    this.secondary += speed(coil.is, 12) * dt;
    this.out += (3 + 9 * Math.sqrt((load * Math.min(1, run.outAvg / 5)) / 2.4)) * dt;
    this.signal += 12 * dt;
  }
}
export function dotsOf(s: FilmState, m: Moment, f: Flow): Dot[] {
  const o: Dot[] = [],
    { ac, bridge, coil } = nowOf(s.run, m),
    charging = bridge > 0.01,
    primary = coil.ip > 0.01 ? 1 : 0.12,
    put = (names: string, at: number, color: V3, alpha = 1, size?: number): void => {
      for (const n of names.split(' ')) PATHS[n].dots(o, at, color, alpha, size);
    };
  put('L N', f.plus - f.minus, HOT, charging ? 1 : 0.35);
  if (charging) {
    if (ac > 0) put('P1 P2', f.plus, HOT);
    else put('N1 N2', f.minus, HOT);
    /* 平滑コンデンサがなければ、整流した電流はスイッチがオンの間だけ流れる */
    if (s.cap) put('C1 C2 C3', f.plus + f.minus, HOT);
    else put('C1 C2', f.plus + f.minus, HOT, primary);
  } else if (s.cap) put('C4', f.primary, HOT, primary);
  put('H1 H2', f.primary, HOT, primary);
  if (coil.is > 0.05) put('S1 S2', f.secondary, COLD);
  put('O1 O2', f.out, COLD);
  /* 出力が 5 V に届かない間は、定電圧ダイオードもフォトカプラも電流を通さない */
  if (s.fb && sample(s.run.out, m.u) > LOW) put('F1 F2 F3 F4', f.signal, SIGNAL, 1, 1.2);
  if (coil.on) put('G1', f.signal * 3, SIGNAL, 1, 1.2);
  return o;
}
