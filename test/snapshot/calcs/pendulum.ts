/**
 * pendulum の計算の固定。linalg（行列の積・逆行列・固有値・極配置・リカッチ方程式・LQR）・model（台車型倒立振子の運動方程式・
 * RK4・撃力・レールの端・線形化）・control（PID・極配置・LQR の設計と、振り上げから安定化までのシミュレーション）・
 * plot（波形の縦軸・折れ線・s 平面）を通す。シミュレーションは種付きの雑音で 1〜3 秒ぶんだけ進める。
 * 対象外: fig・params・client・描画
 */
import {
  BAND_TH,
  BAND_X,
  type Ctrl,
  DiffFilter,
  design,
  fallAngle,
  H,
  pairOf,
  REC_DT,
  REC_N,
  rng,
  type Sense,
  Sim,
  SWING_E0,
  THREF_MAX,
  ZETA_F,
} from '../../../src/tools/pendulum/control';
import {
  acker,
  add,
  type C,
  care,
  careResidual,
  copy,
  ctrb,
  eig,
  eye,
  inv,
  invDet,
  lqr,
  type Mat,
  mul,
  mulv,
  norm1,
  polyFromRoots,
  scale,
  tr,
  zeros,
} from '../../../src/tools/pendulum/linalg';
import {
  deriv,
  driveOf,
  energy,
  forceOf,
  G,
  impulse,
  linearize,
  openPoles,
  type Plant,
  pendEnergy,
  REST,
  railStop,
  rk4,
  rodLen,
  VS,
} from '../../../src/tools/pendulum/model';
import { maxAbs, PH, ROWS, rollPath, splane, vdiv, WH } from '../../../src/tools/pendulum/plot';
import { roundNums, type Scenes, str } from '../support';

const scenes: Scenes = {};

/** 教材の装置に近い台車型の倒立振子（DC モータ駆動）。場面ごとに新しく作る */
const plant = (o: Partial<Plant> = {}): Plant => ({
  M: 0.94,
  m: 0.23,
  l: 0.3302,
  J: 7.8838e-3,
  bc: 5.4,
  fc: 0,
  bp: 0.0024,
  rail: 0.814,
  drive: 'motor',
  umax: 10,
  kt: 0.00767,
  rm: 2.6,
  kg: 3.71,
  rp: 0.00635,
  jm: 3.9e-7,
  ...o,
});
const ctrl = (o: Partial<Ctrl> = {}): Ctrl => ({
  kind: 'lqr',
  swing: false,
  q: [100, 100, 1, 1],
  r: 1,
  w1: 5,
  z1: 0.8,
  w2: 12,
  z2: 0.8,
  kpa: 40,
  kia: 0,
  kda: 3,
  kpx: 1.5,
  kix: 0,
  kdx: 1,
  ke: 20,
  amax: 12,
  thsw: 0.3,
  th0: 0.08,
  ...o,
});
const sense = (o: Partial<Sense> = {}): Sense => ({
  ts: 1e-3,
  cpr: 4096,
  xres: 5e-5,
  fv: 40,
  nth: 0,
  nx: 0,
  ...o,
});
/** 丸め誤差や重根の割れで 1e-4 に届かない値は 0 にする */
const calm = (v: number): number => (Math.abs(v) < 1e-4 ? 0 : v);
const cs = (z: C[]): string[] =>
  z.map((c) => `${calm(c.re).toPrecision(5)}${c.im < 0 ? '' : '+'}${calm(c.im).toPrecision(5)}j`);

/* linalg */
scenes['linalg/行列の基本'] = () => {
  const A: Mat = [
    [1, 2, 3],
    [4, 5, 6],
  ];
  const B: Mat = [
    [1, 0],
    [0, 2],
    [3, 1],
  ];
  return {
    zeros: [zeros(2), zeros(2, 3)],
    eye: eye(3),
    copy: ((c) => {
      c[0][0] = 99;
      return [c, A];
    })(copy(A)),
    tr: tr(A),
    add: [add(A, A), add(A, A, -2)],
    scale: scale(A, -0.5),
    mul: mul(A, B),
    mulv: mulv(A, [1, -1, 2]),
    norm1: [norm1(A), norm1(eye(4))],
  };
};
scenes['linalg/invDet と inv'] = () => {
  const A: Mat = [
    [4, 7, 2],
    [3, 6, 1],
    [2, 5, 3],
  ];
  const r = invDet(A);
  return {
    通常: r,
    積: r ? mul(A, r.inv) : null,
    入れ替えが要る: invDet([
      [0, 1],
      [1, 0],
    ]),
    特異: invDet([
      [1, 2],
      [2, 4],
    ]),
    零: inv([[0]]),
    一行: inv([[4]]),
    小さな尺度: inv([
      [1e-9, 0],
      [0, 2e-9],
    ]),
  };
};
scenes['linalg/eig'] = () => ({
  対角: cs(
    eig([
      [3, 0, 0],
      [0, -1, 0],
      [0, 0, 2],
    ]) ?? [],
  ),
  対称: cs(
    eig([
      [2, 1],
      [1, 2],
    ]) ?? [],
  ),
  回転: cs(
    eig([
      [0, -1],
      [1, 0],
    ]) ?? [],
  ),
  三角: cs(
    eig([
      [1, 5, 7],
      [0, 2, 3],
      [0, 0, 4],
    ]) ?? [],
  ),
  重根: cs(
    eig([
      [2, 1],
      [0, 2],
    ]) ?? [],
  ),
  四次の複素: cs(
    eig([
      [0, 1, 0, 0],
      [-4, 0, 0, 0],
      [0, 0, 0, 1],
      [0, 0, -9, -0.2],
    ]) ?? [],
  ),
  空: eig([]),
  NaN: eig([
    [1, Number.NaN],
    [0, 1],
  ]),
  一個: cs(eig([[5]]) ?? []),
  倒立振子: cs(eig(linearize(plant()).A) ?? []),
  釣り合わせが要る: cs(
    eig([
      [1, 1e4, 0],
      [1e-4, 2, 1e4],
      [0, 1e-4, 3],
    ]) ?? [],
  ),
});
scenes['linalg/polyFromRoots と ctrb'] = () => ({
  実根: polyFromRoots([
    { re: -1, im: 0 },
    { re: -2, im: 0 },
    { re: -3, im: 0 },
  ]),
  共役: polyFromRoots([
    { re: -1, im: 2 },
    { re: -1, im: -2 },
  ]),
  なし: polyFromRoots([]),
  ctrb: ctrb(
    [
      [0, 1],
      [-2, -3],
    ],
    [0, 1],
  ),
  ctrb4: ctrb(linearize(plant()).A, linearize(plant()).B),
});
scenes['linalg/acker'] = () => {
  const { A, B } = linearize(plant());
  const poles = [...pairOf(5, 0.8), ...pairOf(12, 1.2)];
  const K = acker(A, B, poles);
  const cl = K ? eig(A.map((row, i) => row.map((v, j) => v - B[i] * K[j]))) : null;
  return {
    K,
    閉ループ: cl && cs(cl),
    不可制御: acker(
      [
        [1, 0],
        [0, 2],
      ],
      [1, 0],
      [
        { re: -1, im: 0 },
        { re: -2, im: 0 },
      ],
    ),
    二次: acker(
      [
        [0, 1],
        [0, 0],
      ],
      [0, 1],
      [
        { re: -2, im: 1 },
        { re: -2, im: -1 },
      ],
    ),
  };
};
scenes['linalg/care と lqr'] = () => {
  const { A, B } = linearize(plant());
  const Bm = B.map((v) => [v]),
    Q = zeros(4).map((r, i) => r.map((_, j) => (i === j ? [100, 100, 1, 1][i] : 0))),
    R = [[1]];
  const P = care(A, Bm, Q, R);
  const res = P ? careResidual(A, Bm, Q, R, P) : null;
  const l = lqr(A, B, [100, 100, 1, 1], 1);
  return {
    P,
    残差の大きさ: res && norm1(res) < 1e-6 * norm1(Q),
    lqr: l,
    閉ループ: l && cs(eig(A.map((row, i) => row.map((v, j) => v - B[i] * l.K[j]))) ?? []),
    重み違い: lqr(A, B, [1, 1, 1, 1], 0.01)?.K,
    スカラー: care([[1]], [[1]], [[1]], [[1]]),
    特異な重み: care([[1]], [[1]], [[1]], [[0]]),
    不可制御で不安定: lqr(
      [
        [1, 0],
        [0, 1],
      ],
      [0, 0],
      [1, 1],
      1,
    ),
  };
};

/* model */
scenes['model/driveOf と forceOf'] = () => {
  const d = driveOf(plant());
  return {
    motor: d,
    force: driveOf(plant({ drive: 'force' })),
    力: [forceOf(d, 5, 0), forceOf(d, 0, 0.5), forceOf(d, -5, -0.5)],
    定数: { G, VS, REST },
  };
};
scenes['model/deriv'] = () => {
  const p = plant({ fc: 0.4 }),
    d = driveOf(p),
    out = [0, 0, 0, 0];
  const o: Record<string, number[]> = {};
  for (const [k, s, u] of [
    ['直立', [0, 0, 0, 0], 0],
    ['傾き', [0, 0.1, 0, 0], 0],
    ['傾きと入力', [0.2, -0.3, 0.5, 1.2], 4],
    ['真下', [0, Math.PI, 0, 0], 0],
    ['遅い台車', [0, 0.05, 1e-5, 0], 0],
    ['高速', [0, 1, -2, 8], -10],
  ] as [string, number[], number][]) {
    deriv(p, d, s, u, out);
    o[k] = out.map(calm);
  }
  return o;
};
scenes['model/rk4'] = () => {
  const p = plant(),
    d = driveOf(p);
  const run = (s: number[], u: number, n: number, h: number) => {
    for (let i = 0; i < n; i++) rk4(p, d, s, u, h);
    return s;
  };
  return {
    直立から倒れる: run([0, 0.01, 0, 0], 0, 400, 2.5e-3),
    入力で動く: run([0, 0, 0, 0], 5, 200, 2.5e-3),
    振り子: run([0, Math.PI - 0.5, 0, 0], 0, 400, 2.5e-3),
    刻み違い: [run([0, 0.05, 0, 0], 0, 100, 1e-2), run([0, 0.05, 0, 0], 0, 1000, 1e-3)],
    エネルギー: ((s) => {
      const e0 = energy(plant({ bc: 0, bp: 0 }), driveOf(plant({ bc: 0, bp: 0 })), s);
      const q = plant({ bc: 0, bp: 0 }),
        dq = driveOf(q);
      for (let i = 0; i < 400; i++) rk4(q, dq, s, 0, 1e-3);
      return { e0, e1: energy(q, dq, s) };
    })([0, 1, 0, 0]),
  };
};
scenes['model/impulse'] = () => {
  const p = plant(),
    d = driveOf(p);
  const run = (th: number, P: number, r: number | null) => {
    const s = [0, th, 0, 0];
    impulse(p, d, s, P, r);
    return s;
  };
  return {
    台車: run(0, 1, null),
    先端: run(0, 0.5, 0.3),
    傾いた先端: run(0.4, 0.5, 0.3),
    逆向き: run(0, -1, 0.2),
    ゼロ: run(0.1, 0, 0.2),
  };
};
scenes['model/railStop'] = () => {
  const p = plant();
  const run = (s: number[]) => {
    const hit = railStop(p, s);
    return { hit, s };
  };
  return {
    範囲内: run([0.2, 0, 1, 0]),
    右の端: run([0.5, 0.1, 2, 0]),
    左の端: run([-0.5, -0.1, -2, 1]),
    戻る向き: run([0.5, 0, -1, 0]),
    止まっている: run([0.5, 0, 0, 0]),
    ちょうど端: run([0.407, 0, 1, 0]),
  };
};
scenes['model/エネルギーと線形化'] = () => {
  const p = plant(),
    d = driveOf(p);
  return {
    energy: [
      [0, 0, 0, 0],
      [0, Math.PI, 0, 0],
      [0, 0.3, 0.5, 1],
      [0.1, Math.PI, -1, 3],
    ].map((s) => energy(p, d, s)),
    pendEnergy: [
      [0, 0],
      [Math.PI, 0],
      [0.3, 2],
      [Math.PI, 5],
    ].map(([th, w]) => pendEnergy(p, th, w)),
    linearize: linearize(p),
    force駆動: linearize(plant({ drive: 'force' })),
    開ループの極: cs(openPoles(p)),
    rodLen: [rodLen(p), rodLen(plant({ J: 0 })), rodLen(plant({ m: 0 }))],
    慣性ゼロ: cs(openPoles(plant({ J: 0 }))),
  };
};

/* control */
scenes['control/pairOf と定数'] = () => ({
  pairOf: [
    [5, 0.5],
    [5, 1],
    [5, 2],
    [5, 0],
    [0, 0.7],
  ].map(([w, z]) => pairOf(w, z)),
  定数: { H, REC_DT, REC_N, BAND_TH, BAND_X, THREF_MAX, ZETA_F, SWING_E0 },
  fallAngle: [ctrl({ thsw: 0.2 }), ctrl({ thsw: 0.8 })].map(fallAngle),
});
scenes['control/design'] = () => {
  const p = plant(),
    o: Record<string, unknown> = {};
  const show = (d: ReturnType<typeof design>) => ({ K: d.K, Kz: d.Kz, 閉: cs(d.cl), 開: cs(d.ol), err: d.err });
  o.lqr = show(design(p, ctrl()));
  o.lqr重み違い = show(design(p, ctrl({ q: [1000, 10, 1, 0.1], r: 0.1 })));
  o.place = show(design(p, ctrl({ kind: 'place' })));
  o.place重根 = show(design(p, ctrl({ kind: 'place', z1: 1, z2: 1.5 })));
  o.pid = show(design(p, ctrl({ kind: 'pid' })));
  o.pid積分あり = show(design(p, ctrl({ kind: 'pid', kia: 20, kix: 0.5 })));
  o.pid角度の積分のみ = show(design(p, ctrl({ kind: 'pid', kia: 20 })));
  o.pid位置の積分のみ = show(design(p, ctrl({ kind: 'pid', kix: 0.5 })));
  const dead = plant({ kt: 0 });
  o.不可制御place = show(design(dead, ctrl({ kind: 'place' })));
  o.不可制御lqr = show(design(dead, ctrl({ kind: 'lqr' })));
  o.force駆動 = show(design(plant({ drive: 'force' }), ctrl()));
  return o;
};
scenes['control/rng'] = () => {
  const a = rng(1),
    b = rng(1),
    c = rng(2);
  return {
    u: Array.from({ length: 5 }, () => a.u()),
    n: Array.from({ length: 5 }, () => b.n()),
    別の種: Array.from({ length: 5 }, () => c.n()),
  };
};
scenes['control/DiffFilter'] = () => {
  const f = new DiffFilter(20, 1e-3);
  f.reset(0);
  const ramp = Array.from({ length: 300 }, (_, i) => f.step(0.5 * i * 1e-3));
  const g = new DiffFilter(1000, 1e-3);
  g.reset(2);
  const step = Array.from({ length: 40 }, (_, i) => g.step(i < 10 ? 2 : 3));
  const h = new DiffFilter(5, 1e-2);
  h.reset(1);
  const sine = Array.from({ length: 200 }, (_, i) => h.step(Math.sin(i * 0.1)));
  return { 一定の速さ: ramp, 階段: step, 遮断が高すぎる: step.slice(8, 20), 正弦波: sine };
};

const simState = (s: Sim) => ({
  t: s.t,
  n: s.n,
  mode: s.mode,
  s: s.s,
  u: s.u,
  cmd: s.cmd,
  F: s.F,
  mx: s.mx,
  mth: calm(s.mth),
  vx: s.vx,
  vth: s.vth,
  hit: s.hit,
  ev: s.ev,
  settle: s.settle,
  fmax: s.fmax,
  umaxSeen: s.umaxSeen,
  xmax: s.xmax,
  swingFrom: s.swingFrom,
  tUp: s.tUp,
  ds: { K: s.ds.K, Kz: s.ds.Kz, err: s.ds.err },
  rec: { i: s.rec.i, len: s.rec.len, th: s.rec.th, x: s.rec.x, f: s.rec.f, u: s.rec.u },
});
for (const kind of ['lqr', 'place', 'pid'] as const)
  scenes[`control/Sim 安定化 ${kind}`] = () => {
    const s = new Sim(plant(), ctrl({ kind, th0: 0.1 }), sense());
    s.advance(1.5);
    return simState(s);
  };
scenes['control/Sim 雑音と量子化'] = () => {
  const s = new Sim(
    plant(),
    ctrl({ th0: 0.05 }),
    sense({ ts: 5e-3, cpr: 600, xres: 1e-3, fv: 25, nth: 0.002, nx: 5e-4 }),
  );
  s.advance(1.5);
  return simState(s);
};
scenes['control/Sim 振り上げ'] = () => {
  const s = new Sim(plant(), ctrl({ swing: true }), sense());
  const log: unknown[] = [];
  for (let k = 0; k < 6; k++) {
    s.advance(0.5);
    log.push([s.t, s.mode, s.s[0], s.s[1], s.s[3], s.u, s.ev.k]);
  }
  return { 経過: log, 最後: simState(s) };
};
scenes['control/Sim 端数の持ち越し'] = () => {
  const s = new Sim(plant(), ctrl({ th0: 0.1 }), sense());
  for (let i = 0; i < 40; i++) s.advance(1.3e-4);
  const t = new Sim(plant(), ctrl({ th0: 0.1 }), sense());
  t.advance(40 * 1.3e-4);
  return { 細切れ: [s.n, s.t, s.s], まとめて: [t.n, t.t, t.s] };
};
scenes['control/Sim 押す'] = () => {
  const s = new Sim(plant(), ctrl({ th0: 0 }), sense());
  s.advance(0.5);
  s.push(0.4, 0.3);
  const 直後 = { ev: s.ev, s: s.s.slice() };
  s.advance(1);
  s.push(-0.6, null);
  s.advance(1);
  return { 直後, 最後: simState(s) };
};
scenes['control/Sim 倒れる'] = () => {
  const s = new Sim(plant(), ctrl({ kind: 'pid', kpa: 1, kda: 0, th0: 0.3, swing: false }), sense());
  s.advance(2);
  return simState(s);
};
scenes['control/Sim レールの端'] = () => {
  const s = new Sim(plant({ rail: 0.2 }), ctrl({ kind: 'pid', kpa: 60, kpx: -3, th0: 0.12 }), sense());
  const hits: number[] = [];
  for (let k = 0; k < 40; k++) {
    s.advance(0.05);
    if (s.hit) hits.push(s.t);
  }
  return { hits: hits.length, 最初: hits[0], 状態: simState(s) };
};
scenes['control/Sim 設定の変更'] = () => {
  const s = new Sim(plant(), ctrl({ th0: 0.1 }), sense());
  s.advance(0.3);
  s.setCtrl(ctrl({ kind: 'place', th0: 0.1 }));
  s.advance(0.3);
  const a = { mode: s.mode, K: s.ds.K };
  s.setPlant(plant({ m: 0.4 }));
  s.advance(0.3);
  s.setSense(sense({ ts: 2e-3, fv: 30 }));
  s.advance(0.3);
  s.setCtrl(ctrl({ swing: true }));
  s.reset();
  s.advance(0.5);
  return { a, 最後: simState(s) };
};
scenes['control/Sim 整定'] = () => {
  const s = new Sim(plant(), ctrl({ th0: 0.01 }), sense());
  s.advance(3);
  return { settle: s.settle, ev: s.ev, mode: s.mode, 状態: s.s };
};

/* plot */
scenes['plot/vdiv'] = () => ({
  定数: { ROWS, WH, PH },
  基本: [0, 0.5, 1, 2.9, 3, 7, 40].map((m) => vdiv(m, 0.1)),
  下限: vdiv(0.001, 0.5),
  縮める: [vdiv(1, 0.1, 1), vdiv(0.5, 0.1, 1), vdiv(2.4, 0.1, 5), vdiv(0.8, 0.1, 5), vdiv(10, 0.1, 1)],
});
scenes['plot/maxAbs'] = () => {
  const buf = Float32Array.from({ length: 10 }, (_, i) => (i - 4) * 0.5);
  return [maxAbs(buf, 0, 10), maxAbs(buf, 7, 5), maxAbs(buf, 0, 0), maxAbs(buf, 2, 3, 57.3)];
};
scenes['plot/rollPath'] = () => {
  const buf = Float32Array.from({ length: 50 }, (_, i) => Math.sin(i / 5) * 2);
  const w = Float32Array.from({ length: 30 }, (_, i) => ((i * 0.5 + 3) % (2 * Math.PI)) - Math.PI);
  return {
    波: str(rollPath(buf, 0, 50, 1, 1)),
    途中から: str(rollPath(buf, 20, 25, 1, 0.5)),
    はみ出し: str(rollPath(buf, 0, 50, 10, 1)),
    角度の折り返し: str(rollPath(w, 0, 30, 1, 1, 3)),
    折り返しなし: str(rollPath(w, 0, 30, 1, 1)),
    空: rollPath(buf, 0, 0, 1, 1),
    一個: rollPath(buf, 0, 1, 1, 1),
  };
};
scenes['plot/splane'] = () => {
  const f = (v: number) => v.toPrecision(3);
  const p = plant();
  const ol = openPoles(p),
    cl = design(p, ctrl()).cl;
  const small = splane([{ re: -1, im: 0 }], [{ re: -2, im: 1 }], f);
  const o = splane(ol, cl, f);
  const wide = splane(
    [
      { re: 500, im: 0 },
      { re: -40, im: 0 },
    ],
    [{ re: -1, im: 90 }],
    f,
  );
  const none = splane([], [], f);
  const nan = splane([{ re: Number.NaN, im: 0 }], [{ re: -3, im: 0 }], f);
  const pr = (s: ReturnType<typeof splane>) => ({
    d: s.d,
    x0: s.x0,
    out: s.out,
    ol: str(s.ol),
    cl: str(s.cl),
    axes: str(roundNums(s.axes)),
  });
  return { 振子: pr(o), 小さな極: pr(small), 広い範囲: pr(wide), 空: pr(none), 非数: pr(nan) };
};

export default scenes;
