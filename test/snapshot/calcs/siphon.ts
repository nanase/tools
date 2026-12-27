/**
 * siphon の計算の固定。model（物性の式・容器の水位と体積の表・Siphon の時間発展と操作）・scenes（例の寸法と条件・曲がりの丸め）・
 * sim（例をモデルにして進める・条件の変更と作り直し）。例 7 つを既定の値で時間を進めた状態と、値を変えたときの変化を見る。
 * fig（描画）・params（入力の定義）・how（しくみのパネルの図）は対象外
 */
import {
  type Cond,
  chord,
  friction,
  G,
  levelAt,
  makeVessel,
  type Pt,
  pAtm,
  pVap,
  rhoWater,
  Siphon,
  type VesselDef,
  volAt,
} from '../../../src/tools/siphon/model';
import { fillet, GROUPS, SCENES, sceneOf } from '../../../src/tools/siphon/scenes';
import { DEFAULTS, makeSim, rebuild, retune, run, start, type Vals } from '../../../src/tools/siphon/sim';
import { r9, type Scenes } from '../support';

/** 値を 1 行の文字にする（数は丸める）。配列は空白で区切る */
const f = (v: unknown): string =>
  typeof v === 'number'
    ? String(r9(v))
    : Array.isArray(v)
      ? v.map(f).join(' ')
      : typeof v === 'boolean'
        ? String(Number(v))
        : String(v);
/** モデルの今の状態を 1 行にする */
const snap = (S: Siphon): string =>
  Object.entries({
    t: S.t,
    h1: S.h1,
    h2: S.dst ? S.h2 : 'なし',
    v1: S.v1,
    v2: S.v2,
    phi: S.phi,
    v: S.v,
    q: S.q,
    qin: S.qin,
    qmax: S.qmax,
    out: S.out,
    spill: [S.spill1, S.spill2],
    '壊れ・蒸気・頭打ち・あふれ・満ちた': [S.broken, S.vapor, S.choke, S.over, S.full],
    ev: S.ev.map((e) => `${e.k}@${r9(e.t)}`).join(','),
    bursts: S.bursts.map((b) => `[${f([b.t0, b.t1, b.tp, b.peak, b.vol])}]`).join(''),
    period: S.period() ?? 'なし',
    hist: S.hist.length,
    crest: S.crestP(),
    'K Kup f': [S.K, S.Kup, S.f],
  })
    .map(([k, v]) => `${k}=${f(v)}`)
    .join(' ');
/** 名前つきの値を 1 行にする */
const line = (o: object): string =>
  Object.entries(o)
    .map(([k, v]) => `${k}=${f(v)}`)
    .join(' ');
/** 容器の形を数の並びにする */
const ves = (v: VesselDef | null) =>
  v && { D: v.D, top: v.top ?? 'なし', poly: flat(v.poly), holes: (v.holes ?? []).map(flat) };
/** 点の列を数の並びにする */
const flat = (p: readonly Pt[]): number[] => p.flat();

const scenes: Scenes = {};

/* model: 物性と式 */
scenes['model/物性'] = () => ({
  G,
  pAtm: [0, 1000, 3776, 8849].map(pAtm),
  pVap: [0, 20, 60, 100].map(pVap),
  rhoWater: [0, 4, 20, 60, 100].map(rhoWater),
  friction: [
    [0, 0.01, 1e-6],
    [0.001, 0.01, 1e-6],
    [0.1, 0.01, 1e-6],
    [1, 0.01, 1e-6],
    [3, 0.016, 1e-6],
    [-3, 0.016, 2e-6],
  ].map(([v, d, nu]) => friction(v, d, nu)),
});
const poly: Pt[] = [
  [0, 0],
  [1, 0],
  [1, 2],
  [0.5, 2],
  [0.5, 1],
  [0, 1],
];
scenes['model/chord 折れた多角形'] = () => [-0.1, 0, 0.5, 0.99, 1, 1.5, 1.99, 2, 2.5].map((z) => chord(poly, z));
scenes['model/容器の表'] = () => {
  const V = makeVessel({ poly, D: 0.3 }),
    H = makeVessel({
      poly,
      D: 0.3,
      top: 1.6,
      holes: [
        [
          [0.1, 0.1],
          [0.3, 0.1],
          [0.3, 0.9],
          [0.1, 0.9],
        ],
      ],
    });
  const q = (X: typeof V) => ({
    z0: X.z0,
    z1: X.z1,
    cap: X.cap,
    tz: X.tz,
    tv: X.tv,
    volAt: [-1, 0, 0.3, 0.77, 1, 1.5, 3].map((z) => volAt(X, z)),
    levelAt: [-1, 0, X.cap * 0.1, X.cap * 0.5, X.cap * 0.9, X.cap, X.cap * 2].map((v) => levelAt(X, v)),
  });
  return { 通常: q(V), 穴と上限: q(H) };
};

/* model: Siphon の操作 */
const U: Pt[] = [
  [0.1, 0.05],
  [0.1, 0.5],
  [0.3, 0.6],
  [0.5, 0.2],
  [0.5, -0.1],
];
const cond = (o: Partial<Cond> = {}): Cond => ({
  d: 0.01,
  qin: 0,
  alt: 0,
  T: 20,
  ent: 1,
  qfilm: 4e-6,
  drain: 1.5,
  kb: 1,
  ...o,
});
const box = (x0: number, z0: number, x1: number, z1: number): Pt[] => [
  [x0, z0],
  [x1, z0],
  [x1, z1],
  [x0, z1],
];
const mk = (c: Cond = cond(), h1 = 0.4, h2?: number, burstQ = 0) =>
  new Siphon(
    { poly: box(0, 0, 0.3, 0.8), D: 0.3 },
    { poly: box(0.4, -0.3, 0.7, 0.2), D: 0.3 },
    U,
    c,
    { h1, h2 },
    burstQ,
  );
scenes['model/Siphon 構築の寸法'] = () => {
  const S = mk();
  return {
    s: S.s,
    L: S.L,
    ic: S.ic,
    zIn: S.zIn,
    zOut: S.zOut,
    zC: S.zC,
    a: S.a,
    Vt: S.Vt,
    rho: S.rho,
    nu: S.nu,
    patm: S.patm,
    pv: S.pv,
    lift: S.lift,
    outRef: S.outRef,
    状態: snap(S),
  };
};
scenes['model/Siphon 呼び水から流れ・止まるまで'] = () => {
  const S = mk(cond({ drain: 1 })),
    out: Record<string, unknown> = {};
  S.prime();
  S.advance(0.5, 0.005, 0.05, 10);
  out['0.5 s'] = snap(S);
  S.advance(5, 0.005, 0.05, 10);
  out['5.5 s'] = snap(S);
  S.advance(30, 0.005, 0.5, 10);
  out['35.5 s'] = snap(S);
  out.profile = S.profile();
  return out;
};
scenes['model/Siphon 呼び水なしと水位が入口より下'] = () => {
  const a = mk(),
    b = mk(cond(), 0.03);
  b.prime();
  a.advance(5, 0.01, 0.1, 10);
  b.advance(5, 0.01, 0.1, 10);
  return { 呼び水なし: snap(a), 入口の上: snap(b) };
};
scenes['model/Siphon breakAir で止める'] = () => {
  const S = mk(cond({ drain: 2 }));
  S.breakAir();
  const none = snap(S);
  S.prime();
  S.advance(2, 0.005, 0.1, 10);
  S.breakAir();
  S.advance(4, 0.005, 0.1, 10);
  return { 空のとき: none, 止めたあと: snap(S) };
};
scenes['model/Siphon 蒸気圧で止まる高さ'] = () => {
  const out: Record<string, unknown> = {};
  for (const [name, c] of [
    ['海面 20 ℃', cond()],
    ['高地', cond({ alt: 8000 })],
    ['熱い水', cond({ T: 90 })],
    ['頂上が高すぎる', cond()],
  ] as const) {
    const S = new Siphon(
      { poly: box(0, 0, 0.3, 12), D: 0.3 },
      null,
      [
        [0.1, 0.1],
        [0.1, 11],
        [0.3, 11],
        [0.3, -2],
      ],
      c,
      { h1: name === '頂上が高すぎる' ? 0.5 : 10.5 },
    );
    S.prime();
    S.advance(8, 0.01, 0.2, 20);
    out[name] = snap(S);
  }
  return out;
};
scenes['model/Siphon 受け側があふれる'] = () => {
  const S = new Siphon(
    { poly: box(0, 0, 0.5, 1), D: 1 },
    { poly: box(1, -0.3, 1.1, 0.0), D: 0.1 },
    U,
    cond({ d: 0.02 }),
    { h1: 0.9, h2: -0.2 },
  );
  S.prime();
  S.advance(15, 0.005, 0.5, 30);
  return snap(S);
};
scenes['model/Siphon 流入あふれと湧き出しの区切り'] = () => {
  const S = new Siphon(
    { poly: box(0, 0, 0.3, 0.6), D: 0.3 },
    null,
    U,
    cond({ qin: 5e-4, drain: 1 }),
    { h1: 0.55, phi: 0 },
    1e-4,
  );
  S.advance(120, 0.05, 1, 200);
  return snap(S);
};
scenes['model/Siphon 水洗の流入'] = () => {
  const S = new Siphon(
    { poly: box(0, 0, 0.3, 1), D: 0.05 },
    null,
    U,
    cond({ qin: 1e-5, flushQ: 4e-3, flushDur: 2, refillQ: 5e-4, refillDur: 3 }),
    { h1: 0.2 },
  );
  const q: number[] = [];
  S.flush();
  for (let i = 0; i < 30; i++) {
    S.advance(0.5, 0.01, 0.5, 20);
    q.push(S.qin);
  }
  S.flush();
  return { qin: q, 状態: snap(S) };
};
scenes['model/Siphon 湧き出しをくり返す'] = () => {
  const S = new Siphon(
    { poly: box(0, 0, 1, 1), D: 1 },
    null,
    [
      [0.2, 0.05],
      [0.2, 0.7],
      [0.5, 0.8],
      [0.5, -0.2],
    ],
    cond({ d: 0.04, qin: 1e-3, ent: 0.5, qfilm: 1e-4, drain: 20, kb: 1 }),
    { h1: 0.05 },
    1e-3,
  );
  const n: number[] = [];
  for (let k = 0; k < 40; k++) {
    S.advance(60, 0.05, 5, 120);
    n.push(S.bursts.length);
  }
  return { 区切りの数: n, 状態: snap(S) };
};

/* scenes */
scenes['scenes/fillet 丸め'] = () => {
  const p: Pt[] = [
    [0, 0],
    [0, 1],
    [1, 1],
    [1, 0],
    [2, 0],
  ];
  return {
    数値: fillet(p, 0.3, 4),
    配列: fillet(p, [0, 0.2, 0.5, 0, 0], 3),
    ゼロ: fillet(p, 0),
    直線: fillet(
      [
        [0, 0],
        [1, 0],
        [2, 0],
      ],
      0.5,
    ),
    折り返し: fillet(
      [
        [0, 0],
        [1, 0],
        [0, 0.0001],
      ],
      0.5,
      2,
    ),
  };
};
scenes['scenes/グループと一覧'] = () => ({
  GROUPS,
  scenes: SCENES.map((s) =>
    line({
      id: s.id,
      group: s.group,
      name: s.name,
      note: s.note,
      rows: s.rows,
      acts: s.acts,
      autoPrime: s.autoPrime ?? null,
      flushEvery: s.flushEvery ?? null,
      dt: s.dt,
      every: s.every,
      win: s.win,
      speeds: s.speeds,
      speed: s.speed,
      view: s.view,
      qUnit: s.qUnit,
      burstQ: s.burstQ ?? null,
      warm: s.warm ?? null,
    }),
  ),
  既定の外: sceneOf('nothing').id,
});
for (const sc of SCENES) {
  scenes[`scenes/${sc.id} の寸法と条件`] = () => ({
    src: ves(sc.src(DEFAULTS)),
    dst: ves(sc.dst(DEFAULTS)),
    tube: flat(sc.tube(DEFAULTS)),
    cond: line(sc.cond(DEFAULTS)),
    init: line(sc.init(DEFAULTS)),
  });
}
scenes['scenes/行を変えたときの形'] = () => {
  const out: Record<string, unknown> = {};
  const alt = {
    ...DEFAULTS,
    kst: 60,
    kd: 16,
    atip: 5,
    ad: 8,
    cq: 20,
    cc: 3.5,
    tv: 13,
    kq: 5,
    pq: 3,
    ht: 14,
    alt: 8800,
    tc: 90,
  };
  for (const sc of SCENES)
    out[sc.id] = {
      tube: flat(sc.tube(alt)),
      cond: line(sc.cond(alt)),
      init: line(sc.init(alt)),
    };
  return out;
};

/* sim */
scenes['sim/DEFAULTS'] = () => DEFAULTS;
scenes['sim/makeSim 全部の例'] = () => Object.fromEntries(SCENES.map((sc) => [sc.id, snap(makeSim(sc))]));
const RUN: Record<string, number[]> = {
  kerosene: [1, 4, 10],
  aquarium: [1, 5, 30],
  cup: [10, 40, 120],
  toilet: [3, 10, 40],
  kusama: [3600, 21600],
  periodic: [900, 7200],
  height: [1, 5, 15],
};
for (const sc of SCENES) {
  scenes[`sim/${sc.id} 開いてから進める`] = () => {
    const S = start(sc.id),
      out: Record<string, unknown> = { 開いた直後: snap(S) };
    let t = 0;
    for (const T of RUN[sc.id]) {
      run(S, sc, T - t);
      t = T;
      out[`+${T} s`] = snap(S);
    }
    return out;
  };
}
scenes['sim/start 流入なし'] = () => ({
  cup: snap(start('cup', DEFAULTS, false)),
  kusama: snap(start('kusama', DEFAULTS, false)),
});
scenes['sim/retune と rebuild'] = () => {
  const sc = sceneOf('height'),
    v: Vals = { ...DEFAULTS, ht: 8 },
    S = start('height', v);
  S.prime();
  run(S, sc, 3);
  const before = snap(S);
  const v2: Vals = { ...v, alt: 3800, tc: 60 };
  retune(S, sc, v2);
  run(S, sc, 2);
  const tuned = snap(S);
  const R = rebuild(S, sc, { ...v2, ht: 4 });
  const afterBuild = snap(R);
  run(R, sc, 3);
  const cup = sceneOf('cup'),
    C = start('cup'),
    C0 = rebuild(C, cup, { ...DEFAULTS, cc: 3.5 }, false);
  run(C0, cup, 5);
  return {
    前: before,
    条件を変えて: tuned,
    作り直し直後: afterBuild,
    作り直して進めた: snap(R),
    流入なしの作り直し: snap(C0),
  };
};

export default scenes;
