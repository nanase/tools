/**
 * 小型ロケットの飛行の計算。Worker の中でも動く。x は東、y は上、z は南で、長さは m、時間は s。
 * 剛体の向き・横へ流される動き・自転に、標準大気・高さで変わる風・パラシュートを加えて解き、0.05 秒ごとの記録を作る。
 * 記録から任意の時刻の値を読むのは track.ts
 */
import { Air, BASE, G0, RE, RG, windAt } from './atmosphere';
import { add, clamp, cross, dot, len, mix, mul, norm, smooth, spin, sub, type V3 } from './vec';

/** 推進薬の種類。al 標準の固体 / low 煙の少ない固体 / hyb ハイブリッド / liq 液体 */
export type Kind = 'al' | 'low' | 'hyb' | 'liq';

export interface Setup {
  kind: Kind;
  /** 推進薬の量 [kg] */
  fuel: number;
  /** 推進薬を除いた重さ [kg] */
  dry: number;
  /** 燃焼時間 [s] */
  burn: number;
  /** 発射角（水平から）[°] */
  elev: number;
  /** 地上の風の速さ [m/s]。正は追い風、負は向かい風 */
  wind: number;
  /** 地上の気温 [℃] */
  temp: number;
  chute: boolean;
}
export const STD: Setup = { kind: 'al', fuel: 60, dry: 60, burn: 25, elev: 85, wind: 3, temp: 25, chute: true };
/** 打ち上げる向き（北から東まわり）[rad]。平らな湖の底が 49 km 先まで続く南西 */
export const HEAD = (220 * Math.PI) / 180;
export const DOWN: V3 = [Math.sin(HEAD), 0, -Math.cos(HEAD)];
/** 機体の直径・全長と、発射台の長さ [m] */
export const DIA = 0.2,
  LEN = 4.3,
  RAIL = 9,
  /** 発射台の上での、機体の下の端の高さ [m] */
  FOOT_Y = 0.75,
  /** 先端の部分を切り離す所（下の端からの長さ）[m] */
  CUT = 3.05;
/**
 * ドローグシュートとメインパラシュートを開く高さ [m]。ドローグシュートは発射台から、メインパラシュートは真下の地面から測る。
 * ドローグシュートは REXUS の気圧スイッチ（15,000 ft）に合わせた
 */
const DROGUE = 4600,
  MAIN = 1000;
const SIZE: [number, number] = [DIA, LEN];
/**
 * 種類ごとの比推力（真空）[s] と、推力の移り変わり（x は燃焼時間に対する割合。平均は fly() で 1 にそろえる）。
 * al は Aftershock II の全力積 229,212 N·s と推進薬 200 lb から。burn は種類を選んだときの燃焼時間 [s]
 */
export const KINDS: Record<Kind, { isp: number; burn: number; shape: (x: number) => number }> = {
  al: { isp: 257.7, burn: 25, shape: (x) => 1.22 - 0.44 * x },
  low: { isp: 239, burn: 20, shape: (x) => 1.06 - 0.12 * x },
  /* タンクの圧力が下がるにつれて弱まり、終わりに気体だけの弱い燃焼が残る（HEROS 3 は 15 秒と約 10 秒） */
  hyb: { isp: 236, burn: 25, shape: (x) => (1.3 - 0.5 * x) * (1 - 0.72 * smooth(0.6, 0.7, x)) },
  liq: { isp: 249, burn: 30, shape: () => 1 },
};
/** ノズルの出口の面積 [m²] を平均の推力 [N] で割った値。燃焼室 5 MPa・膨張比 8 の見積もり */
const AE = 1e-6;
/** 検算のときだけ変える値。size は直径と全長、vac は空気なし */
export interface Check {
  size?: [number, number];
  vac?: boolean;
  dt?: number;
}
/** 機体の軸の向きの抗力係数。燃えている間は底の抵抗が減る */
const CDT = [
  [0, 0.34],
  [0.7, 0.35],
  [0.9, 0.42],
  [1.05, 0.62],
  [1.2, 0.6],
  [1.5, 0.52],
  [2, 0.43],
  [3, 0.32],
  [4, 0.26],
  [6, 0.2],
  [9, 0.18],
];
const cd = (M: number, on: boolean): number => {
  let i = 1;
  while (i < CDT.length - 1 && M > CDT[i][0]) i++;
  const [a, b] = [CDT[i - 1], CDT[i]],
    c = a[1] + (b[1] - a[1]) * clamp((M - a[0]) / (b[0] - a[0]), 0, 1);
  return on ? c * (M > 1 ? 0.8 : 0.87) : c;
};
export type Mark = { k: 'burn' | 'top' | 'sep' | 'dro' | 'main' | 'land'; t: number };
/** 飛行の計算の結果。Worker から渡せるように、値と配列だけにする */
export interface FlightData {
  set: Setup;
  /** 推力が重さに負けて、発射台を離れなかった */
  stuck: boolean;
  /** 地面に着く時刻と、横倒しで止まって映像が終わる時刻 [s] */
  land: number;
  end: number;
  /** 着いた所の地面の高さ [m]（発射台が 0） */
  floor: number;
  /** 着いた所の地面の位置と、そこでの真上の向き。遠いほど、発射地点の真上から傾く */
  spot: V3;
  up: V3;
  /** 海に落ちた */
  sea: boolean;
  /** メインパラシュートが開き切ってから着いた。推力が弱いと、開く前に着くことがある */
  soft: boolean;
  marks: Mark[];
  top: number;
  topT: number;
  vmax: number;
  mach: number;
  qmax: number;
  tsmax: number;
  gmax: number;
  /** 着いた所までの水平の距離 [m] と、着いたときの速さ [m/s] */
  range: number;
  hit: number;
  /** 記録。1 行は KEYS 個の値で、並びは COL */
  rec: Float64Array<ArrayBuffer>;
}
/** 記録の間隔 [s] */
export const OUT = 0.05;
/** 記録の 1 行の値の数 */
export const KEYS = 31;
/** 記録の 1 行の並び。ベクトルは先頭の位置 */
export const COL = {
  t: 0,
  pos: 1,
  vel: 4,
  ax: 7,
  roll: 10,
  thrust: 11,
  mass: 12,
  air: 13,
  mach: 14,
  q: 15,
  Ta: 16,
  Ts: 17,
  p: 18,
  g: 19,
  sep: 20,
  dro: 21,
  main: 22,
  path: 23,
  rest: 24,
  nx: 25,
  /** 真下の地面の高さ */
  under: 28,
  payD: 29,
  payM: 30,
} as const;
/** その場所での真上の向き */
export const zenith = (p: V3): V3 => norm([p[0], p[1] + RE, p[2]]);
/** 発射地点から測った高さ h と真下の地面の高さ gr から、高度を求める。30 km から 5 km にかけて、基準を真下の地面へ移す */
export const above = (h: number, gr: number): number => h - gr * (1 - smooth(5e3, 30e3, h));
/** 発射地点から測った海面の高さ [m]。標高の画像の刻み（1/8 m）の分だけ余裕を取る */
const SEA = -BASE + 0.6;
/** 傘とひもを引き出す時間と、傘がふくらむ時間 [s]（ドローグシュート・メインパラシュート） */
export const OPEN = { payD: 1.1, dro: 1.5, payM: 1.7, main: 3 };
/** 推力の移り変わり。立ち上がりは 0.15 秒、終わりは 0.4 秒で弱まる */
const shape = (k: Kind, t: number, burn: number): number =>
  KINDS[k].shape(t / burn) * smooth(0, 0.15, t) * smooth(burn, burn - 0.4, t);
/** 機体の表面温度の変わる速さ [K/s]。先端から 0.5 m の、厚さ 3 mm のアルミの板とみなす。乱流の熱伝達（Eckert の参照温度） */
function heating(Ts: number, T: number, p: number, v: number, M: number): number {
  const Tr = T * (1 + 0.178 * M * M),
    Tf = T * (0.5 + 0.039 * M * M) + 0.5 * Ts,
    rf = p / RG / Math.max(100, Tf),
    mu = (1.458e-6 * Tf ** 1.5) / (Tf + 110.4),
    Re = (rf * v * 0.5) / mu,
    hc = Re > 10 ? 0.0296 * Re ** -0.2 * rf * v * 1005 * 1.25 : 0;
  return (hc * (Tr - Ts) + 0.8 * 5.67e-8 * (230 ** 4 - Ts ** 4) + 0.3 * 500) / (2700 * 900 * 0.003);
}
/** 地面の高さ [m]（発射台が 0）。x は東、z は南 */
export type Ground = (x: number, z: number) => number;
export function fly(set: Setup, ground: Ground = () => 0, chk: Check = {}): FlightData {
  const [DIA, LEN] = chk.size ?? SIZE,
    DT = chk.dt ?? 0.008,
    S = (Math.PI * DIA * DIA) / 4,
    air = new Air(set.temp + 273.15 - (288.15 - 0.0065 * BASE)),
    el = (set.elev * Math.PI) / 180,
    m0 = set.fuel + set.dry,
    Fv = (KINDS[set.kind].isp * G0 * set.fuel) / set.burn,
    Ae = AE * Fv,
    rec: number[] = [],
    marks: Mark[] = [];
  let pos: V3 = [0, 0, 0],
    vel: V3 = [0, 0, 0],
    ax: V3 = norm([DOWN[0] * Math.cos(el), Math.sin(el), DOWN[2] * Math.cos(el)]),
    w: V3 = [0, 0, 0],
    roll = 0,
    pr = 0,
    Ts = set.temp + 273.15,
    t = 0,
    sep = 0,
    sepT = 0,
    payD = 0,
    payM = 0,
    dro = 0,
    main = 0,
    path = 0,
    next = 0,
    apex = false,
    left = false,
    out = false,
    small = false,
    open = false,
    stuck = false,
    floor = 0,
    top = 0,
    peak = 0,
    topT = 0,
    /** いちばん高い所から下がり始めた時刻 */
    fall = -1,
    vmax = 0,
    mach = 0,
    qmax = 0,
    tsmax = 0,
    gmax = 0,
    hit = 0,
    burned = 0;
  /* 燃え終わりで推進薬を使い切るように平均を 1 にする */
  let sum = 0;
  for (let i = 0; i < 1000; i++) sum += shape(set.kind, ((i + 0.5) / 1000) * set.burn, set.burn);
  const fit = 1000 / sum,
    rail = ax,
    /* 離れた後にゆっくり回る軸 */
    slow = norm(add([DOWN[2], 0, -DOWN[0]], DOWN, 0.35)),
    I0 = set.fuel / set.burn;
  let nx = norm(cross([DOWN[2], 0, -DOWN[0]], ax));
  /** 機体の向きが変わった分だけ、横の向きも運ぶ */
  const carry = () => (nx = norm(add(nx, ax, -dot(nx, ax))));
  const put = (F: number, m: number, v: number, M: number, q: number, Ta: number, p: number, g: number, rest = 0) =>
    rec.push(
      t,
      ...pos,
      ...vel,
      ...ax,
      roll,
      F,
      m,
      v,
      M,
      q,
      Ta,
      Ts,
      p,
      g,
      sep,
      dro,
      main,
      path,
      rest,
      ...nx,
      under,
      payD,
      payM,
    );
  let last = { T: 288, p: 1e5 },
    under = 0;
  for (;;) {
    const on = t < set.burn && burned < set.fuel,
      h = pos[1] + (pos[0] ** 2 + pos[2] ** 2) / (2 * RE),
      a = chk.vac ? { ...air.at(h + BASE), p: 0, r: 0 } : air.at(h + BASE),
      sh = on ? shape(set.kind, t, set.burn) * fit : 0,
      F = Math.max(0, Fv * sh - a.p * Ae * Math.min(1, sh * 2)),
      m = m0 - burned,
      W = mul(DOWN, set.wind * windAt(h - under)),
      u: V3 = [vel[0] - W[0], vel[1], vel[2] - W[2]],
      v = len(u),
      M = v / a.a,
      q = 0.5 * a.r * v * v,
      g = G0 * (RE / (RE + h + BASE)) ** 2,
      onRail = len(pos) < RAIL && !left;
    if (!onRail) left = true;
    burned = Math.min(set.fuel, burned + I0 * sh * DT);
    const loose = sepT > 0;
    if (loose) sep = Math.min(1, sep + DT / 1.6);
    if (small) payD = Math.min(1, payD + DT / OPEN.payD);
    if (payD >= 1) dro = Math.min(1, dro + DT / OPEN.dro);
    if (open) payM = Math.min(1, payM + DT / OPEN.payM);
    if (payM >= 1) main = Math.min(1, main + DT / OPEN.main);
    let f: V3 = mul(ax, F),
      /* 機体の重さを 1 としたときの、ひもの張力 */
      pull = 0;
    if (v > 1e-3) {
      const uh = mul(u, 1 / v),
        c = clamp(dot(ax, uh), -1, 1),
        cr = Math.sqrt(1 - c * c),
        /* 軸に直角な向き（機体が受ける力の向き） */
        side = mul(add(uh, ax, -c), -1),
        long = Math.abs(c);
      if (loose) {
        /* 切り離した後は横向きに落ち、胴の側面で空気を受ける。ドローグシュートが開くと、つり下がって縦になる */
        const canopy = 0.86 * dro ** 2 + 32 * main ** 2,
          A = 0.34 + (DIA * LEN * 0.65 * (1 + 0.6 * smooth(0.7, 1.3, M)) - 0.34) * cr * (1 - dro) + canopy;
        /* メインパラシュートを引き出している間は、ドローグシュートの力がそちらにかかる */
        pull = (q * canopy * (open && payM < 1 ? 0.12 : 1)) / (m * g);
        f = add(f, uh, -q * A);
      } else {
        f = add(f, ax, -q * S * cd(M, on) * c * long);
        const cna = 11 + (M > 1 ? 4 / M : M * 2),
          cn = cna * Math.min(cr, 0.5) * long + (1.1 * DIA * LEN * 0.8 * cr * cr) / S;
        const n = len(side);
        if (n > 1e-9) f = add(f, side, (q * S * cn) / n);
      }
      if (!onRail && !loose) {
        const It = (m * LEN * LEN) / 13,
          Ix = (m * DIA * DIA) / 8,
          arm = DIA * (1.6 + 1.2 * Math.min(1, t / set.burn)),
          k = q * S * (13 * long + 3) * arm;
        /* 気流へ機首を向ける向きのモーメント（回る軸は ax × uh） */
        const mo = add(mul(cross(ax, uh), k), w, -(a.r * v * S * 14 * LEN * LEN * 0.18 + 0.15));
        const gy = mul(cross(w, ax), -Ix * pr);
        w = add(w, add(mo, gy), DT / It);
        /* 尾翼の傾きで、速さに比例した自転へ近づく */
        const pt = 0.0042 * v;
        pr += (pt - pr) * (1 - Math.exp((-DT * a.r * v) / 260));
      }
    }
    if (loose && payD < 1) {
      /* 尾翼の側だけになって安定が崩れる。空気が濃くなると横向きのまま、水平に回りながら落ちる */
      const uh = v > 0.1 ? mul(u, 1 / v) : ([0, -1, 0] as V3),
        th = smooth(4, 160, q);
      ax = spin(ax, slow, 0.3 * (1 - th) * sep * DT);
      const flat = norm(add(ax, uh, -dot(ax, uh) + 0.16 * Math.sin(t * 1.9)));
      ax = norm(mix(ax, flat, 1 - Math.exp(-DT * 0.9 * th)));
      ax = norm(spin(ax, uh, 1.1 * th * DT));
      pr += (0.3 - pr) * DT * 0.5;
      /* ひもが張る瞬間まで続いていた水平の回転を、次の揺れに引き継ぐ */
      w = mul(uh, 1.1 * th);
    } else if (loose) {
      /* 張ったひもが上の端を引く。張力が強いほど速く起き上がり、行き過ぎて揺れてから落ち着く */
      const uh = v > 0.1 ? mul(u, -1 / v) : ([0, 1, 0] as V3),
        n = 1.75 * Math.sqrt(Math.min(1.3, pull)),
        tilt = add(ax, uh, -dot(ax, uh));
      w = add(w, cross(ax, uh), n * n * DT);
      /* ひもがゆるむと、横から空気を受けて傾く */
      if (open && payM < 1) w = add(w, cross(ax, norm(add(tilt, slow, 0.05))), 0.42 * DT);
      w = mul(w, 1 - (2 * 0.17 * n + 0.06) * DT);
      w = add(w, ax, -dot(w, ax));
      ax = norm(add(ax, cross(w, ax), DT));
      pr += ((main > 0.5 ? 0.35 : 0.9) - pr) * DT * 0.12;
    } else if (!onRail) {
      w = add(w, ax, -dot(w, ax));
      ax = norm(add(ax, cross(w, ax), DT));
    }
    let acc = mul(f, 1 / m);
    const feel = len(acc) / G0;
    acc = add(acc, [-pos[0] / RE, 1, -pos[2] / RE], -g);
    if (onRail) {
      /* 推力が足りないと、途中まで上がっても滑り下りる */
      const s = dot(acc, rail);
      acc = mul(rail, dot(pos, rail) > 0 ? s : Math.max(0, s));
    }
    vel = add(vel, acc, DT);
    pos = add(pos, vel, DT);
    path += len(vel) * DT;
    if (onRail) {
      ax = rail;
      if (dot(pos, rail) < 0) {
        pos = [0, 0, 0];
        vel = [0, 0, 0];
      }
    }
    carry();
    roll += pr * DT;
    Ts += heating(Ts, a.T, a.p, v, M) * DT;
    if (t >= next - 1e-9) {
      put(F, m, v, M, q, a.T, a.p, t > 0.02 ? feel : 1);
      next += OUT;
    }
    if (h > peak) {
      peak = h;
      top = above(h, under);
      topT = t;
    }
    vmax = Math.max(vmax, len(vel));
    if (!apex) {
      mach = Math.max(mach, M);
      qmax = Math.max(qmax, q);
    }
    tsmax = Math.max(tsmax, Ts);
    gmax = Math.max(gmax, feel);
    t += DT;
    if (!Number.isFinite(pos[1])) throw new Error(`飛行の計算が発散しました（${t.toFixed(3)} 秒）`);
    if (!out && t >= set.burn) {
      out = true;
      marks.push({ k: 'burn', t });
    }
    const down = left && dot(vel, zenith(pos)) < 0;
    if (down && fall < topT) fall = t;
    if (down && t > set.burn * 0.5) apex = true;
    last = { T: a.T, p: a.p };
    if (out && !apex && len(pos) < 0.5) {
      stuck = true;
      break;
    }
    /* 最高点と燃焼終了の遅いほうから 2 秒後に、先端の部分を切り離す。空気が薄いうちはパラシュートを開かない */
    if (set.chute && apex && out && !sepT && t > Math.max(topT, set.burn) + 2) {
      sepT = t;
      marks.push({ k: 'sep', t });
    }
    const gr = ground(pos[0], pos[2]);
    under = gr;
    if (loose && !small && t > sepT + 3 && above(h, gr) + FOOT_Y < DROGUE) {
      small = true;
      marks.push({ k: 'dro', t });
    }
    if (dro > 0.99 && !open && h - gr < MAIN) {
      open = true;
      marks.push({ k: 'main', t });
    }
    /* 機体のいちばん低い所が地面に触れる */
    const low =
      pos[1] +
      (pos[0] ** 2 + pos[2] ** 2) / (2 * RE) +
      FOOT_Y +
      Math.min(0, dot(ax, zenith(pos)) * (loose ? CUT : LEN));
    if (((apex || down) && low - gr <= 0.06) || t > 3000) {
      /* 推力が弱いと、燃えている間に倒れて落ちる */
      if (!out) marks.push({ k: 'burn', t });
      hit = len(vel);
      /* 速く落ちると 1 刻みで数 m 進む。めり込んだ分を戻す */
      pos = add(pos, [0, 1, 0], Math.max(0, gr - low));
      /* 高さは打ち上げ点の水平面から測る。遠いほど、地球の丸みの分だけ低くなる */
      floor = gr - (pos[0] ** 2 + pos[2] ** 2) / (2 * RE);
      break;
    }
  }
  const land = t,
    spot: V3 = [pos[0], floor, pos[2]],
    up = zenith(spot),
    sea = !stuck && under < SEA,
    range = Math.hypot(pos[0], pos[2]),
    split = sepT > 0,
    soft = main >= 1;
  /* ---------- 着地の後: 横倒しになって止まる ---------- */
  if (stuck) {
    vel = [0, 0, 0];
    for (; t < land + 3; t += OUT) put(0, set.dry, 0, 0, 0, last.T, last.p, 1);
  } else {
    /* 推力が弱いと、最高点を過ぎてから燃え終わる */
    marks.push({ k: 'top', t: fall }, { k: 'land', t });
    marks.sort((a, b) => a.t - b.t);
    const L = split ? CUT : LEN,
      along = vel[0] * DOWN[0] + vel[2] * DOWN[2],
      sg = Math.abs(along) > 0.05 ? Math.sign(along) : Math.sign(ax[0] * DOWN[0] + ax[2] * DOWN[2]) || 1,
      dir = norm(add(mul(DOWN, sg), up, -sg * dot(DOWN, up))),
      /* 横倒しの向き。地面では下の 2 枚の尾翼と上の端が触れ、海では重い下の端が少し沈んで浮く */
      flat = Math.PI / 2 + (sea ? -0.06 : 0.05),
      FIN = sea ? -0.12 : 0.24,
      fast = !soft;
    let ph = fast ? flat : clamp(Math.acos(clamp(dot(ax, up), -1, 1)), 0.04, 0.6),
      om = clamp((1.5 * Math.abs(along)) / L, 0.12, 1.1),
      slip = fast ? 0 : Math.abs(along);
    const lean = ax,
      stay = t + (fast ? 11 : 8),
      /* 砂ぼこりに隠れている間に、横倒しの位置へ移す */
      hide = land + 0.12,
      from = fast ? add(pos, dir, -L / 2) : pos;
    vel = [0, 0, 0];
    let spinup = pr;
    while (t < stay) {
      if (!fast || t >= hide) {
        om += ((1.5 * G0) / L) * Math.sin(Math.min(ph, Math.PI / 2)) * DT;
        ph += om * DT;
        if (ph > flat) {
          ph = flat;
          om = om > 0.25 ? -om * 0.16 : 0;
        }
        slip *= Math.exp(-DT * 5);
        pos = fast ? from : add(pos, dir, slip * DT);
        /* 今の高さと、横倒しの姿勢に合う高さ（着いた所の地面から、その場の真上へ測る） */
        const at = dot(sub(pos, spot), up),
          to = 0.02 - FOOT_Y * up[1] + (FIN - 0.02) * smooth(0, 1.3, ph),
          tip = add(mul(dir, Math.sin(ph)), up, Math.cos(ph)),
          k = fast ? 1 : smooth(0, 0.5, t - land);
        pos = add(pos, up, (to - at) * (fast ? 1 : 1 - Math.exp(-DT * 12)));
        ax = norm(mix(lean, tip, k));
        carry();
        /* 胴を転がして、カメラのある面を水平に向ける */
        const x = spin(nx, ax, -roll),
          w0 = norm(cross(up, ax)),
          w1 = dot(w0, x) < 0 ? mul(w0, -1) : w0,
          e = Math.atan2(dot(cross(x, w1), ax), dot(x, w1));
        roll -= e * (fast ? 1 : (1 - Math.exp(-DT * 5)) * smooth(0.3, 1.2, ph));
        spinup *= Math.exp(-DT * 6);
        if (!fast) roll += spinup * DT;
      }
      Ts += (last.T - Ts) * DT * 0.004;
      t += DT;
      if (t >= next - 1e-9) {
        put(0, set.dry, 0, 0, 0, last.T, last.p, 1, t - land);
        next += OUT;
      }
    }
  }
  return {
    set,
    stuck,
    land,
    end: t,
    floor,
    spot,
    up,
    sea,
    soft,
    marks,
    top,
    topT,
    vmax,
    mach,
    qmax,
    tsmax,
    gmax,
    range,
    hit,
    rec: Float64Array.from(rec),
  };
}
