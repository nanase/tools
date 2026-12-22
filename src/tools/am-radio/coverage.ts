/**
 * 景色の距離の目盛りと、届く範囲の数（受信する人がその位置にいたら、A 局の地上波・空間波がどれだけ強いか）。
 * 描かずに数だけを返す。DOM に依存しない
 */
import { cFreq, groundOf, gWave, MAX_KM, type Setup } from './setup';
import { skyWave } from './sky-wave';

/** 目盛りの折れ目 [km]。ln(1 + d/10) で、近くを広く、遠くを詰める */
const LOG_KM = 10;
const LOG_SPAN = Math.log(1 + MAX_KM / LOG_KM);

const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));

/** 距離 [km] と横の位置 [px] の変換。x0・x1 は 0 km と MAX_KM の位置 */
export interface DistScale {
  x0: number;
  x1: number;
  /** 位置 [km] → 横の位置 [px] */
  X(d: number): number;
  /** 横の位置 [px] → 位置 [km] */
  Dof(x: number): number;
}

/** x0 [px] を 0 km、x1 [px] を MAX_KM にする、ln(1 + d/10) の目盛りを返す */
export function distScale(x0: number, x1: number): DistScale {
  return {
    x0,
    x1,
    X: (d) => x0 + ((x1 - x0) * Math.log(1 + clamp(d, 0, MAX_KM) / LOG_KM)) / LOG_SPAN,
    Dof: (x) => LOG_KM * (Math.exp(clamp((x - x0) / (x1 - x0), 0, 1) * LOG_SPAN) - 1),
  };
}

/** 届く範囲の数 */
export interface Coverage {
  /** 横 step [px] ごとの、A 局の地上波・空間波 [dBµV/m]（x0 から） */
  g: Float32Array<ArrayBuffer>;
  s: Float32Array<ArrayBuffer>;
  step: number;
  /** 局から受信する人までの地上波 [横の位置 px, dBµV/m]。A・B・C 局 */
  gwA: [number, number][];
  gwB: [number, number][];
  gwC: [number, number][];
}

/** 届く範囲の横の刻み [px] */
const COVER_STEP = 3;
/** 局から人までの地上波の横の刻み [px] */
const TRACE_STEP = 4;

/**
 * 局（位置 ps [km]、電力 pkW、周波数 fk）から受信する人までの地上波を、横 4 px ごとに返す（局から離れるほど弱い。区間は景色と同じ）。
 * 最後の点は必ず受信する人の位置で、その強さは数値の地上波（linkArgs と同じ区間と、1 km より近づけない距離）と同じ
 */
export function groundTrace(st: Setup, sc: DistScale, ps: number, pkW: number, fk: number): [number, number][] {
  const pts: [number, number][] = [],
    xs = sc.X(ps),
    xe = sc.X(st.pl),
    dir = xe >= xs ? 1 : -1,
    at = (p: number): number => gWave(fk, groundOf(st, ps, p), Math.max(1, Math.abs(p - ps)), pkW);
  for (let x = xs; dir > 0 ? x < xe : x > xe; x += dir * TRACE_STEP) pts.push([x, at(sc.Dof(x))]);
  pts.push([xe, at(st.pl)]);
  return pts;
}

/** 届く範囲の数を返す。受信する人がその位置にいたら、A 局の地上波・空間波がどれだけ強いか（FM の聞こえる範囲と同じ読み方） */
export function coverage(st: Setup, sc: DistScale): Coverage {
  const n = Math.ceil((sc.x1 - sc.x0) / COVER_STEP) + 1,
    g = new Float32Array(n),
    s = new Float32Array(n),
    base = { jst: st.hour, month: st.month };
  for (let i = 0; i < n; i++) {
    const p = sc.Dof(sc.x0 + i * COVER_STEP),
      d = Math.max(1, Math.abs(p - st.pa));
    g[i] = gWave(st.f, groundOf(st, st.pa, p), d, st.pkW);
    s[i] = skyWave(st.f, d, { ...base, pkW: st.pkW }).E;
  }
  return {
    g,
    s,
    step: COVER_STEP,
    gwA: groundTrace(st, sc, st.pa, st.pkW, st.f),
    gwB: groundTrace(st, sc, st.b.p, st.b.pkW, st.f),
    gwC: groundTrace(st, sc, st.c.p, st.c.pkW, cFreq(st)),
  };
}

/** 電界強度 E [dBµV/m] を描く濃さ（0〜1）にして返す。雑音 nEff と同じで 0、40 dB 上で 1 */
export const strengthOf = (E: number, nEff: number): number => clamp((E - nEff) / 40, 0, 1);
