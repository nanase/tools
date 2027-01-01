/** 飛行の記録から、任意の時刻の状態を読む。映像と計器の見せ方に関わる計算（つり下がった機体の揺れ・ベイパーコーン）も持つ */
import { RE } from './atmosphere';
import { above, COL, CUT, type FlightData, FOOT_Y, KEYS, OUT, type Setup, zenith } from './flight';
import { add, clamp, dot, norm, smooth, type V3 } from './vec';

export interface State {
  t: number;
  pos: V3;
  vel: V3;
  /** 機首の向き */
  ax: V3;
  /** 自転の角 [rad]（積算） */
  roll: number;
  /** 推力 [N] */
  thrust: number;
  mass: number;
  /** 空気に対する速さ [m/s] */
  air: number;
  mach: number;
  /** 動圧 [Pa] */
  q: number;
  /** 気温・機体の表面温度 [K]、気圧 [Pa] */
  Ta: number;
  Ts: number;
  p: number;
  /** 機体が感じる加速度 [G] */
  g: number;
  /** 先端の部分の離れ具合 */
  sep: number;
  /** パラシュートの傘のふくらみ具合（ドローグシュート・メインパラシュート） */
  dro: number;
  main: number;
  /** 傘とひもの引き出し具合（同じ順）。1 でひもが張り、傘がふくらみ始める */
  payD: number;
  payM: number;
  /** 残っている推進薬 [kg] */
  fuel: number;
  /** 飛んだ道のりの長さ [m] */
  path: number;
  /** 着地してからの時間 [s]。飛行中は 0 */
  rest: number;
  /** 自転を除いた、機体の横の向き */
  nx: V3;
  /** 高度 [m]。地球の丸みを除いて発射地点の高さから測り、低い所では真下の地面から測る */
  alt: number;
  /** 見た目の揺れを加える前の位置。カメラはこちらを追う */
  calm?: V3;
}
/** 飛行の計算の結果に、時刻から状態を読む関数を付けたもの */
export interface Flight extends FlightData {
  at(t: number): State;
}
export function readable(d: FlightData): Flight {
  const R = d.rec,
    n = R.length / KEYS;
  return {
    ...d,
    at(x) {
      const y = clamp(x / OUT, 0, n - 1.0001),
        i = Math.floor(y),
        f = y - i,
        g = (k: number) => R[i * KEYS + k] * (1 - f) + R[(i + 1) * KEYS + k] * f,
        /* 位置は速さも使って滑らかにつなぐ（秒速 1 km を超えても折れ目が出ない） */
        P = (k: number) => {
          const a = R[i * KEYS + k],
            b = R[(i + 1) * KEYS + k],
            va = R[i * KEYS + k + 3] * OUT,
            vb = R[(i + 1) * KEYS + k + 3] * OUT,
            f2 = f * f,
            f3 = f2 * f;
          /* 着地をまたぐ所は、行き過ぎないように直線でつなぐ */
          if (R[i * KEYS + COL.rest] !== R[(i + 1) * KEYS + COL.rest] && R[i * KEYS + COL.rest] === 0)
            return a + (b - a) * f;
          return a * (2 * f3 - 3 * f2 + 1) + va * (f3 - 2 * f2 + f) + b * (3 * f2 - 2 * f3) + vb * (f3 - f2);
        };
      const pos: V3 = [P(COL.pos), P(COL.pos + 1), P(COL.pos + 2)],
        gr = g(COL.under);
      return {
        t: x,
        pos,
        alt:
          x >= d.land && !d.stuck
            ? 0
            : Math.max(0, above(pos[1] + (pos[0] ** 2 + pos[2] ** 2) / (2 * RE), gr) + (x > d.topT ? FOOT_Y : 0)),
        vel: [g(COL.vel), g(COL.vel + 1), g(COL.vel + 2)],
        ax: norm([g(COL.ax), g(COL.ax + 1), g(COL.ax + 2)]),
        roll: g(COL.roll),
        thrust: g(COL.thrust),
        mass: g(COL.mass),
        air: g(COL.air),
        mach: g(COL.mach),
        q: g(COL.q),
        Ta: g(COL.Ta),
        Ts: g(COL.Ts),
        p: g(COL.p),
        g: g(COL.g),
        sep: g(COL.sep),
        dro: g(COL.dro),
        main: g(COL.main),
        fuel: Math.max(0, g(COL.mass) - d.set.dry),
        path: g(COL.path),
        rest: Math.max(0, x - d.land) * (d.stuck ? 0 : 1),
        nx: norm([g(COL.nx), g(COL.nx + 1), g(COL.nx + 2)]),
        payD: g(COL.payD),
        payM: g(COL.payM),
      };
    },
  };
}

/** つり下がった機体の揺れ。見た目だけの動きで、飛行の計算には入れない。w は揺れの時計 [s] */
export const dangle = (s: State, w: number, f: Flight): State => {
  if (f.sea && s.rest > 0) {
    /* 水に浮いている間は、波でゆっくり上下する */
    const b = smooth(0.5, 3, s.rest);
    return {
      ...s,
      pos: add(s.pos, f.up, b * (0.04 * Math.sin(w * 1.7) + 0.02 * Math.sin(w * 2.9))),
      ax: norm(add(s.ax, f.up, b * 0.03 * Math.sin(w * 1.45 + 1))),
    };
  }
  const a = 0.16 * Math.max(smooth(0, 200, s.q), 0.7 * s.dro) * smooth(0, 1, s.dro) * smooth(0, 5, f.land - s.t);
  if (a <= 0 && !s.dro) return s;
  const ax = norm(
      add(
        add(s.ax, [1, 0, 0], a * Math.sin(w * 1.31) * (0.7 + 0.3 * Math.sin(w * 0.23))),
        [0, 0, 1],
        a * Math.sin(w * 1.07 + 1),
      ),
    ),
    /* ひもでつられた上の端を支点にして、下の端が振れる */
    k = CUT * smooth(0, 1, s.dro) * smooth(0, 5, f.land - s.t);
  return {
    ...s,
    calm: s.pos,
    pos: add(add(s.pos, zenith(s.pos), k), ax, -k),
    ax,
    nx: norm(add(s.nx, ax, -dot(s.nx, ax))),
  };
};

/** 積雲の底の高さ [m]（発射台から）。地上の空気が 20 ℃ 冷えると露点に届くとして、125 m/℃ で求めた */
export const CLOUD = 2500;
const DRY = 20,
  es = (T: number) => 611.2 * Math.exp((17.62 * (T - 273.15)) / (T - 30.03));
/**
 * ベイパーコーンの濃さ（0〜1）。音速の前後で、機体の肩の空気が局所的にマッハ 1.35 まで速まって冷えたとき、
 * 露点を下回った分の水の量から決める。雲の底より上は空気が乾いているので出ない
 */
export function vapor(s: State, set: Setup): number {
  if (s.vel[1] < 0 || s.rest > 0 || s.mach < 0.88 || s.mach > 1.12) return 0;
  const r = (1 + 0.2 * s.mach ** 2) / (1 + 0.2 * 1.35 ** 2),
    T = s.Ta * r,
    /* 混ざった空気の層では、水蒸気の割合は高さによらない */
    e = (es(set.temp + 273.15 - DRY) * s.p) / 87900,
    wet = ((e * r ** 3.5 - es(T)) / (461.5 * T)) * 1000;
  return (
    smooth(0.91, 0.96, s.mach) *
    (1 - smooth(1.0, 1.07, s.mach)) *
    smooth(0.05, 1.6, wet) *
    (1 - smooth(CLOUD, CLOUD + 1500, s.pos[1]))
  );
}
