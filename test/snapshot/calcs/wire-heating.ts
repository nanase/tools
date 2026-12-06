/**
 * wire-heating の計算の固定。wire（材料・熱伝達・表皮効果・断面と放熱・経路）・sim（線に沿った 1 次元の過渡計算）・
 * plume（線のまわりの空気）・board（基板の銅箔の 2 次元の発熱）。
 * 線は数 mm〜数 m の代表の太さと電流で、通電・パルス・溶断・交流・風・被覆・経路を通す。
 * 基板は 120×72 の格子が重いので、時計の代わりに数えるだけの時計を渡して数十歩だけ進める。
 * client・fig（Canvas 描画）・how・params・worker は対象外
 */
import { BD, type BoardIn, boardMask, boardSim, type Pattern, T_CAP } from '../../../src/tools/wire-heating/board';
import { airField, linePlume, pointPlume, type Src } from '../../../src/tools/wire-heating/plume';
import { pathPlumes, type WireSim, wireSim } from '../../../src/tools/wire-heating/sim';
import {
  acFactor,
  air,
  besselC,
  currentFor,
  geomOf,
  hCyl,
  K0,
  lossTable,
  MAT,
  type MatId,
  PVC,
  pathOf,
  rhoAt,
  roundJ,
  SIG,
  SURF,
  type SurfId,
  skinDepth,
  steadyInf,
  type WireIn,
} from '../../../src/tools/wire-heating/wire';
import type { Scenes } from '../support';

/** 代表の線: 直径 1.6 mm の銅線 1 m・光沢・両端は気温に固定・30 A の連続 */
const WIRE: WireIn = {
  mat: 'cu',
  shape: 'round',
  d: 1.6e-3,
  w: 0,
  t: 0,
  len: 1,
  surf: 'bright',
  ends: 'sink',
  I: 30,
  f: 0,
  mode: 'cont',
  tp: 0,
  Ta: 20,
  wind: 0,
};
const wire = (o: Partial<WireIn>): WireIn => ({ ...WIRE, ...o });

/** 計算結果の要約: 記録の枚数・時刻の列・各時刻の最高温度と熱の内訳の列・数枚の温度の分布・出来事 */
function digest(s: WireSim) {
  const n = s.frames.length,
    top = s.frames.map((f) => Math.max(...f)),
    pick = [0.3, 1].map((u) => s.frames[Math.min(n - 1, Math.floor(u * n))]);
  return {
    N: s.N,
    len: s.len,
    n,
    tau: s.tau,
    times: s.times,
    top,
    gen: s.bal.map((b) => b.gen),
    conv: s.bal.map((b) => b.conv),
    rad: s.bal.map((b) => b.rad),
    pick,
    tMelt: s.tMelt,
    cut: s.cut,
    tOff: s.tOff,
    Tss: s.Tss,
    I30: s.I30,
    Imelt: s.Imelt,
    ac20: s.ac20,
    delta: s.delta,
    R: [s.R(s.frames[0]), s.R(pick[1])],
    A: s.g.A,
    Deq: s.g.Deq,
  };
}

/** 結果をさらに縮めた要約: 最高温度の列・時定数・定常の温度・溶断・抵抗 */
const brief = (s: WireSim) => {
  const d = digest(s);
  return {
    n: d.n,
    top: d.top,
    tau: d.tau,
    Tss: d.Tss,
    tMelt: d.tMelt,
    tOff: d.tOff,
    ac20: d.ac20,
    R: d.R,
    last: d.pick[1],
  };
};

const MATS = Object.keys(MAT) as MatId[];
const SURFS = Object.keys(SURF) as SurfId[];

const scenes: Scenes = {
  /* wire: 物性・熱伝達 */
  'wire/定数と表': () => ({ SIG, K0, MAT, SURF, PVC }),
  'wire/rhoAt': () => MATS.map((id) => ({ id, r: [-300, 0, 20, 100, 800, 3000].map((T) => rhoAt(MAT[id], T)) })),
  'wire/air': () => [250, 293.15, 400, 700, 1200].map((T) => ({ T, a: air(T) })),
  'wire/hCyl': () =>
    [1e-4, 1e-3, 5e-3, 3e-2].map((D) => ({
      D,
      still: [0, 1, 30, 100, 600].map((dT) => hCyl(D, 20 + dT, 20, 0)),
      wind: [0, 1, 30, 100, 600].map((dT) => hCyl(D, 20 + dT, 20, 5)),
      strong: hCyl(D, 120, 20, 40),
    })),

  /* wire: 表皮効果 */
  'wire/besselC': () =>
    [0, 1, 2].map((n) =>
      [
        [0, 0],
        [0.3, -0.3],
        [1, -1],
        [4, -4],
        [10, -10],
        [3, 0],
      ].map(([r, i]) => besselC(n, r, i)),
    ),
  'wire/skinDepth': () => [0, 50, 1e3, 1e5, 1e7].map((f) => ({ f, d: MATS.map((id) => skinDepth(MAT[id].rho, f)) })),
  'wire/acFactor 丸線': () =>
    [0.2e-3, 1.6e-3, 6e-3, 30e-3].map((d) => ({
      d,
      r: [0, 50, 1e3, 1e4, 1e5, 1e6, 1e8].map((f) => acFactor({ shape: 'round', d }, MAT.cu.rho, f)),
    })),
  'wire/acFactor 角線': () =>
    [
      [10e-3, 1e-3],
      [30e-3, 3e-3],
      [2e-3, 2e-3],
    ].map(([w, t]) => ({
      w,
      t,
      r: [0, 50, 1e3, 1e4, 1e5, 1e6, 1e8].map((f) => acFactor({ shape: 'rect', w, t }, MAT.cu.rho, f)),
    })),
  'wire/roundJ': () => {
    const a = 3e-3;
    return [1e-6, 1e-3, 1e-2, 1e-1].map((dl) => ({ dl, J: [0, 0.2, 0.5, 0.8, 1].map((u) => roundJ(a, dl, u * a)) }));
  },

  /* wire: 断面と放熱 */
  'wire/geomOf': () => ({
    round: SURFS.map((surf) => geomOf(wire({ surf }))),
    rect: SURFS.map((surf) => geomOf(wire({ shape: 'rect', w: 10e-3, t: 1e-3, surf }))),
  }),
  'wire/lossTable': () =>
    (
      [
        ['光沢の銅線', wire({})],
        ['被覆の銅線', wire({ surf: 'pvc' })],
        ['酸化のニクロム', wire({ mat: 'nc', surf: 'oxid', d: 0.5e-3 })],
        ['風の中の角線', wire({ shape: 'rect', w: 10e-3, t: 1e-3, wind: 3, Ta: 35 })],
      ] as [string, WireIn][]
    ).map(([n, o]) => {
      const L = lossTable(geomOf(o), o),
        Ts = [o.Ta, o.Ta + 1, 50, 100, 300, 800, 1500, 3000];
      return {
        n,
        q: Ts.map((T) => L.q(T)),
        qc: Ts.map((T) => L.qc(T)),
        qr: Ts.map((T) => L.qr(T)),
        ts: Ts.map((T) => L.ts(T)),
        dq: Ts.map((T) => L.dq(T)),
      };
    }),
  'wire/steadyInf currentFor': () =>
    MATS.map((id) => {
      const o = wire({ mat: id, d: 1e-3, surf: 'oxid' }),
        g = geomOf(o),
        L = lossTable(g, o);
      return {
        id,
        Tss: [1, 10, 30, 100, 1e4].map((I) => steadyInf(o, g, L, I)),
        I: [o.Ta + 30, 100, 300, MAT[id].mp].map((T) => currentFor(o, g, L, T)),
      };
    }),

  /* wire: 経路 */
  'wire/pathOf': () => {
    const ctrl: [number, number][] = [
      [0, 0],
      [0.1, 0.05],
      [0.2, 0],
      [0.3, 0.12],
      [0.1, 0.2],
    ];
    const p = pathOf(ctrl, 12);
    return {
      p,
      two: pathOf(
        [
          [0, 0],
          [1, 0],
        ],
        5,
      ),
      fine: pathOf(ctrl, 80).pts.flat(),
    };
  },

  /* sim: 線 */
  'sim/銅線 連続 自動': () => digest(wireSim(wire({ I: 12, d: 2e-3 }))),
  'sim/銅線 連続 観察時間を決める': () => digest(wireSim(wire({ I: 40, span: 60 }))),
  'sim/銅線 融点を超える（溶断）': () => digest(wireSim(wire({ I: 60, d: 0.5e-3, span: 20 }))),
  'sim/パルス（ヒューズ）': () => digest(wireSim(wire({ I: 80, d: 0.4e-3, mode: 'pulse', tp: 0.5, span: 10 }))),
  'sim/パルス 自動': () => digest(wireSim(wire({ I: 40, d: 1e-3, mode: 'pulse', tp: 2, len: 0.3 }))),
  'sim/材料ごと': () =>
    Object.fromEntries(
      MATS.map((id) => {
        const s = wireSim(wire({ mat: id, d: 1e-3, I: 15, surf: 'oxid', span: 30, len: 0.5 }));
        return [id, { top: s.frames.map((f) => Math.max(...f)), tau: s.tau, Tss: s.Tss, I30: s.I30, Imelt: s.Imelt }];
      }),
    ),
  'sim/被覆と風': () => ({
    pvc: brief(wireSim(wire({ surf: 'pvc', I: 25, span: 120 }))),
    wind: brief(wireSim(wire({ I: 25, wind: 5, span: 120 }))),
    free: brief(wireSim(wire({ I: 25, ends: 'free', len: 0.2, span: 120 }))),
  }),
  'sim/角線と交流': () => ({
    rect: brief(wireSim(wire({ shape: 'rect', w: 10e-3, t: 1e-3, I: 100, span: 300 }))),
    ac: brief(wireSim(wire({ d: 6e-3, I: 100, f: 1e5, span: 300 }))),
    dc: brief(wireSim(wire({ d: 6e-3, I: 100, f: 0, span: 300 }))),
  }),
  'sim/経路': () => {
    const path = pathOf(
        [
          [0, 0],
          [0.04, 0.02],
          [0.08, 0],
          [0.12, 0.03],
          [0.08, 0.06],
          [0.03, 0.05],
        ],
        24,
      ),
      s = wireSim(wire({ I: 25, d: 1e-3, path, span: 20, surf: 'oxid' }));
    return { s: digest(s), len: s.len, cut: s.cut };
  },
  'sim/pathPlumes': () => {
    const path = pathOf(
        [
          [0, 0],
          [0.05, 0],
          [0.05, 0.05],
        ],
        8,
      ),
      o = wire({ d: 1e-3 }),
      L = lossTable(geomOf(o), o),
      T = Float64Array.from({ length: 8 }, (_, i) => 20 + i * 15),
      pl = pathPlumes(path, L, path.len / 8, 20, T);
    return pl.map((p) => ({ x: p.x, y: p.y, dTs: p.dTs, f: p.f(0.002, 0.01) }));
  },

  /* plume */
  'plume/linePlume': () => {
    const at = (Qp: number, dTs: number, v: number, R: number | { w: number; h: number }) => {
      const p = linePlume(Qp, dTs, 20, v, R);
      return [
        [0, -1e-3],
        [0, 0],
        [0, 2e-3],
        [0, 2e-2],
        [0, 0.1],
        [3e-3, 0.02],
        [-3e-3, 0.02],
        [0.02, 0.05],
      ].map(([x, y]) => p.at(x, y));
    };
    return {
      round: at(5, 60, 0, 0.8e-3),
      wind: at(5, 60, 2, 0.8e-3),
      rect: at(20, 80, 0, { w: 10e-3, h: 1e-3 }),
      cold: linePlume(0, 0, 20).at(0, 0.01),
      noRise: linePlume(5, -3, 20).at(0, 0.01),
      hot: at(50, 300, 0.5, 0.5e-3),
    };
  },
  'plume/pointPlume': () => {
    const f = pointPlume(0.5, 60, 20),
      g = pointPlume(0.02, 5, 35);
    return {
      f: [
        [0, -1e-3],
        [0, 0],
        [0, 0.01],
        [0.005, 0.01],
        [0, 0.1],
      ].map(([dx, h]) => f(dx, h)),
      g: [
        [0, 0.01],
        [0.01, 0.05],
      ].map(([dx, h]) => g(dx, h)),
      none: [pointPlume(0, 5, 20)(0, 0.01), pointPlume(1, 0, 20)(0, 0.01)],
    };
  },
  'plume/airField': () => {
    const pl: Src[] = [0, 1, 2, 3, 4, 5].map((i) => ({
      x: i * 0.01,
      y: 0,
      dTs: 20 + 10 * i,
      f: pointPlume(0.2 + 0.1 * i, 20 + 10 * i, 20),
    }));
    return {
      none: airField([], 0, 0),
      above: airField(pl, 0.02, -0.02),
      far: airField(pl, 0.3, -0.5),
      below: airField(pl, 0.02, 0.01),
      skip: [0, 2, 5].map((s) => airField(pl, s * 0.01, -0.01, s)),
    };
  },

  /* board */
  'board/定数': () => ({ BD, T_CAP }),
  'board/boardMask': () =>
    (['line', 'neck', 'corner', 'meander'] as Pattern[]).map((kind) => {
      const { cu, fix } = boardMask(kind, 1.5);
      return {
        kind,
        cu,
        fix,
        count: cu.reduce((a, b) => a + b, 0),
        wide: boardMask(kind, 3).cu.reduce((a, b) => a + b, 0),
      };
    }),
  'board/boardSim': () => {
    const base: BoardIn = {
        kind: 'line',
        w: 1,
        tcu: 35e-6,
        tb: 1.6e-3,
        Ta: 20,
        I: 6,
        f: 0,
        mode: 'cont',
        tp: 0,
        span: 30,
      },
      run = (o: BoardIn, steps: number) => {
        const s = boardSim(o);
        let k = 0;
        /* 時計は呼ばれた回数を返す。1 歩ごとに 1 進むので、予算が歩数になる */
        const done = s.step(steps, () => k++);
        const last = s.frames[s.frames.length - 1];
        return {
          done,
          t: s.t,
          n: s.times.length,
          times: s.times,
          R: s.R,
          maxT: s.maxT,
          gen: s.bal.map((b) => b.gen),
          last,
          tOpen: s.tOpen,
          tOff: s.tOff,
          dl: s.dl,
          tEff: s.tEff,
          nCu: s.idx.length,
          sq: Math.max(...s.sq),
          cut: s.cutAt.filter((x) => Number.isFinite(x)).length,
        };
      };
    return {
      line: run(base, 3),
      neck: run({ ...base, kind: 'neck', I: 8 }, 4),
      corner: run({ ...base, kind: 'corner', w: 0.5 }, 2),
      meander: run({ ...base, kind: 'meander', w: 0.5, I: 3 }, 2),
      pulse: run({ ...base, I: 25, f: 1e6, mode: 'pulse', tp: 0.03, span: 4 }, 5),
    };
  },
  'board/boardSim 溶断': () => {
    const s = boardSim({
      kind: 'neck',
      w: 0.3,
      tcu: 35e-6,
      tb: 1.6e-3,
      Ta: 20,
      I: 120,
      f: 0,
      mode: 'cont',
      tp: 0,
      span: 6,
    });
    let k = 0;
    const done = s.step(14, () => k++);
    return {
      done,
      t: s.t,
      tOpen: s.tOpen,
      tOff: s.tOff,
      cut: s.cutAt.filter((x) => Number.isFinite(x)).length,
      maxT: s.maxT,
      times: s.times,
      Ion: s.Ion,
    };
  },
};

export default scenes;
