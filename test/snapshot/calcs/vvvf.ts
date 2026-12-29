/**
 * vvvf の計算の固定。cars（車種の表・諸元と、基本波の周波数からモード・キャリア・変調率を引く関数）・
 * drive（自動・手動・緊急停止で速度を決める運転のモデル）・echo（反響のインパルス応答）・
 * brake の純関数（電気ブレーキの割合 elecShare・鳴きの大きさ squealLevel・鳴き始める速度 squealFrom）・inverter の純関数（三角波 tri・打音の距離による減り railLevel）・record（走行の記録と自動運転の予定）を通す。長い配列は要約とハッシュで固定する。
 * 対象外: Inverter（音を作るクラス）・audio・worklet・fig・params・story・client
 */

import { elecShare, squealFrom, squealLevel } from '../../../src/tools/vvvf/brake';
import {
  axleOffsets,
  CARS,
  type Car,
  type CarId,
  f1Of,
  gateOn,
  hzPerKmh,
  type Mode,
  modeOf,
  POLES,
  pick,
  type Run,
  seatAt,
  V_MAX,
  WHEEL,
} from '../../../src/tools/vvvf/cars';
import { coastDecel, Drive, NOTCH_STEP, V_TOP } from '../../../src/tools/vvvf/drive';
import { ECHO, MOTOR_MIX, makeIr, makeMotorIr } from '../../../src/tools/vvvf/echo';
import { railLevel, tri } from '../../../src/tools/vvvf/inverter';
import { type Pt, planFrom, planFromStop } from '../../../src/tools/vvvf/record';
import { roundNums, type Scenes, strTol } from '../support';

const scenes: Scenes = {};
const IDS = Object.keys(CARS) as CarId[];
/** 数を 7 桁で文字にする */
const r7 = (v: number): string => String(Number(v.toPrecision(7)));
const run = (x: Partial<Run> = {}): Run => ({ v: 0, a: 0, power: false, brake: false, ...x });
/** 表の行を 1 行の文字にする。S は同期（倍率 n）、A は非同期（キャリアの周波数の始めと終わり） */
const row = (m: Mode): string =>
  m.sync ? `${m.f} S${m.n} ${m.m0}-${m.m1}` : `${m.f} A${m.fc0}-${m.fc1} ${m.m0}-${m.m1}`;

/* cars */
scenes['cars/諸元'] = () => ({
  WHEEL,
  POLES,
  V_MAX,
  車種: IDS.map((id) => {
    const c = CARS[id];
    return {
      id: c.id,
      name: c.name,
      sub: c.sub,
      gear: c.gear,
      a0: c.a0,
      b0: c.b0,
      vEnd: c.vEnd,
      len: c.len,
      bogie: c.bogie,
      cars: c.cars,
      加速の行: c.acc.length,
      ブレーキの行: c.brk.length,
    };
  }),
});
scenes['cars/表'] = () =>
  Object.fromEntries(
    IDS.map((id) => [
      id,
      { 加速: strTol(CARS[id].acc.map(row).join('|')), ブレーキ: strTol(CARS[id].brk.map(row).join('|')) },
    ]),
  );
scenes['cars/表の並びと範囲'] = () =>
  Object.fromEntries(
    IDS.map((id) => {
      const c = CARS[id],
        chk = (t: readonly Mode[]) => ({
          昇順: t.every((m, i) => i === 0 || m.f > t[i - 1].f),
          先頭: t[0].f,
          最後は一パルス: ((l) => l.sync && l.n === 1)(t[t.length - 1]),
          変調率の最大: Math.max(...t.flatMap((m) => [m.m0, m.m1])),
        });
      return [id, { 加速: chk(c.acc), ブレーキ: chk(c.brk) }];
    }),
  );
scenes['cars/hzPerKmh'] = () => Object.fromEntries(IDS.map((id) => [id, hzPerKmh(CARS[id])]));
scenes['cars/axleOffsets と seatAt'] = () =>
  Object.fromEntries(
    IDS.map((id) => {
      const c = CARS[id],
        a = axleOffsets(c);
      return [id, { 数: a.length, 軸: a, 中央: seatAt(c, false), 連結部寄り: seatAt(c, true) }];
    }),
  );
scenes['cars/axleOffsets 両数を変える'] = () => {
  const c = CARS.hanshin5500;
  return [1, 2, 3, 4].map((n) => axleOffsets({ ...c, cars: n }));
};
scenes['cars/f1Of'] = () => {
  const c = CARS.tokyu5000;
  return {
    止まっている: [f1Of(c, run()), f1Of(c, run({ power: true, slip: 2.6 })), f1Of(c, run({ brake: true, a: -3.5 }))],
    加速: [10, 40, 80].map((v) => f1Of(c, run({ v, a: 3, power: true, slip: 2 }))),
    すべりなし: f1Of(c, run({ v: 40, a: 3, power: true })),
    惰行: [10, 40, 80].map((v) => f1Of(c, run({ v, a: -0.2 }))),
    ブレーキ: [5, 40, 80].map((v) => f1Of(c, run({ v, a: -3.5, brake: true }))),
    ブレーキの弱め: f1Of(c, run({ v: 3, a: -0.1, brake: true })),
    ブレーキで負になる: f1Of(c, run({ v: 0.1, a: -3.5, brake: true })),
    倍率: [0.5, 1, 1.004].map((s) => f1Of(c, run({ v: 40, power: true, slip: 1 }), s)),
    車種ごと: IDS.map((id) => f1Of(CARS[id], run({ v: 60, a: 1, power: true, slip: 1.5 }))),
  };
};
scenes['cars/gateOn'] = () =>
  Object.fromEntries(
    IDS.map((id) => {
      const c = CARS[id];
      return [
        id,
        {
          加速: gateOn(c, run({ power: true })),
          惰行: gateOn(c, run({ v: 50 })),
          ブレーキ: [0, c.vEnd - 0.01, c.vEnd, c.vEnd + 0.01, 60].map((v) => gateOn(c, run({ v, brake: true }))),
        },
      ];
    }),
  );
scenes['cars/pick 全車種'] = () =>
  Object.fromEntries(
    IDS.map((id) => {
      const out: Record<string, unknown> = {};
      for (const [k, t] of [
        ['加速', CARS[id].acc],
        ['ブレーキ', CARS[id].brk],
      ] as const) {
        const fs = Array.from({ length: 81 }, (_, i) => i);
        out[k] = strTol(
          fs
            .map((f) => {
              const p = pick(t, f);
              return `${f}:${r7(p.fc)}/${r7(p.m)}/${p.s.sync ? p.s.n : 0}`;
            })
            .join(' '),
        );
      }
      return [id, out];
    }),
  );
scenes['cars/pick 境目'] = () => {
  const t = CARS.tokyu9000.acc,
    kk = CARS.keikyu.acc;
  const at = (tab: readonly Mode[], f: number) => {
    const p = pick(tab, f);
    return `${f}: ${row(p.s)} -> m ${p.m} fc ${p.fc}`;
  };
  return {
    東急9000: [-5, 0, 5.999, 6, 6.001, 16, 48.5, 51, 52, 1000].map((f) => at(t, f)),
    京急: [0, 0.1, 0.212, 0.2121, 2.4, 2.561, 3, 23.99, 24, 80, 81].map((f) => at(kk, f)),
    一行だけ: (() => {
      const one: readonly Mode[] = [{ f: 0, sync: true, n: 1, m0: 2, m1: 2 }];
      return [0, 10].map((f) => at(one, f));
    })(),
  };
};
scenes['cars/modeOf'] = () =>
  Object.fromEntries(
    IDS.map((id) => {
      const c = CARS[id];
      return [
        id,
        [
          run(),
          run({ v: 5, a: 3, power: true, slip: 2 }),
          run({ v: 30, a: 2, power: true, slip: 2.6 }),
          run({ v: 60, a: 1, power: true, slip: 2.6 }),
          run({ v: 80, a: 0.3, power: true, slip: 2.6 }),
          run({ v: 50, a: -0.2 }),
          run({ v: 70, a: -3, brake: true }),
          run({ v: 20, a: -3, brake: true }),
          run({ v: 2, a: -1, brake: true }),
        ].map((r) => {
          const m = modeOf(c, r);
          return `${r7(m.f1)} ${r7(m.fc)} ${r7(m.m)} ${m.sync ? `S${m.n}` : 'A'} ${m.on ? 'on' : 'off'}${m.one ? ' one' : ''}`;
        }),
      ];
    }),
  );

/* drive */
/** 運転を dt ごとに進め、every 回に 1 回だけ記録する。stop になったら終わる */
const sim = (car: Car, setup: (d: Drive) => void, secs: number, dt = 0.05, every = 10, stopEnds = true) => {
  const d = new Drive(car),
    v: number[] = [],
    a: number[] = [],
    slip: number[] = [],
    notch: number[] = [];
  setup(d);
  let maxA = 0,
    maxV = 0,
    t = 0,
    first = -1,
    off = -1;
  for (let i = 0; i * dt < secs; i++) {
    d.tick(dt);
    t += dt;
    maxA = Math.max(maxA, d.a);
    maxV = Math.max(maxV, d.v);
    if (first < 0 && d.power) first = t;
    if (first >= 0 && off < 0 && !d.power) off = t;
    if (i % every === 0) {
      v.push(d.v);
      a.push(d.a);
      slip.push(d.slip);
      notch.push(d.notch);
    }
    if (stopEnds && d.kind === 'stop') break;
  }
  return {
    v,
    a,
    slip,
    notch,
    終わり: {
      v: d.v,
      a: d.a,
      kind: d.kind,
      notch: d.notch,
      lever: d.lever,
      power: d.power,
      brake: d.brake,
      slip: d.slip,
    },
    最大: { a: maxA, v: maxV },
    秒: t,
    加速の始め: first,
    加速の終わり: off,
  };
};
scenes['drive/定数'] = () => ({
  V_TOP,
  NOTCH_STEP,
  V_MAX,
  惰行の減速度: [0, 20, 40, 80, 110].map(coastDecel),
});
scenes['drive/auto 東急5000'] = () => sim(CARS.tokyu5000, (d) => d.auto(), 200);
scenes['drive/auto 京急'] = () => sim(CARS.keikyu, (d) => d.auto(), 200, 0.05, 20);
scenes['drive/auto 全車種の要点'] = () =>
  Object.fromEntries(
    IDS.map((id) => {
      const r = sim(CARS[id], (d) => d.auto(), 300, 0.1, 50);
      return [id, { 秒: r.秒, 最大: r.最大, 加速の終わり: r.加速の終わり, 終わり: r.終わり.kind }];
    }),
  );
scenes['drive/auto 途中から'] = () => ({
  速い: sim(
    CARS.e233,
    (d) => {
      d.v = 82;
      d.auto();
    },
    100,
    0.1,
    20,
  ),
  遅い: sim(
    CARS.e233,
    (d) => {
      d.v = 30;
      d.a = 1;
      d.auto();
    },
    100,
    0.1,
    20,
  ),
});
scenes['drive/hand 加速から惰行とブレーキ'] = () => {
  const d = new Drive(CARS.tokyu9000),
    log: unknown[] = [];
  const steps: [string, () => void, number][] = [
    ['加速', () => d.hand(3), 12],
    ['惰行', () => d.hand(0), 4],
    ['弱い加速', () => d.hand(1), 5],
    ['ブレーキ', () => d.hand(-2), 5],
    ['強いブレーキ', () => d.hand(-3), 100],
  ];
  for (const [name, f, secs] of steps) {
    f();
    let n = 0;
    for (let t = 0; t < secs; t += 0.05) {
      d.tick(0.05);
      n++;
      if (d.kind === 'stop') break;
    }
    log.push({ name, v: d.v, a: d.a, notch: d.notch, kind: d.kind, slip: d.slip, power: d.power, brake: d.brake, n });
  }
  return log;
};
scenes['drive/hand 最高速度'] = () => sim(CARS.keikyu, (d) => d.hand(3), 400, 0.1, 40, false);
scenes['drive/hand 加速から急にブレーキ'] = () =>
  sim(
    CARS.hankyu8300,
    (d) => {
      d.hand(3);
      for (let i = 0; i < 400; i++) d.tick(0.05);
      d.hand(-3);
    },
    60,
    0.05,
    10,
  );
scenes['drive/halt と境目'] = () => {
  const d = new Drive(CARS.e233);
  d.hand(3);
  for (let i = 0; i < 200; i++) d.tick(0.05);
  const before = { v: d.v, a: d.a, notch: d.notch, power: d.power };
  d.halt();
  const after = { v: d.v, a: d.a, notch: d.notch, power: d.power, kind: d.kind, slip: d.slip };
  d.tick(1);
  const stop = new Drive(CARS.e233);
  stop.hand(0);
  const idle = new Drive(CARS.e233);
  idle.tick(5);
  const autoFast = new Drive(CARS.e233);
  autoFast.v = V_TOP + 5;
  autoFast.auto();
  autoFast.tick(0.1);
  return {
    before,
    after,
    止まったまま: { v: d.v, kind: d.kind },
    止まっている手動: stop.kind,
    何もしない: [idle.v, idle.kind],
    速いまま自動: [autoFast.lever, autoFast.kind],
  };
};
scenes['drive/刻みの違い'] = () => {
  const mk = (dt: number) => {
    const d = new Drive(CARS.nagoya6000);
    d.auto();
    for (let t = 0; t < 20; t += dt) d.tick(dt);
    return [d.v, d.a, d.slip, d.notch];
  };
  return { '0.01': mk(0.01), '0.05': mk(0.05), '0.2': mk(0.2), '1': mk(1) };
};

/* echo */
scenes['echo/定数'] = () => ({ ECHO, MOTOR_MIX });
scenes['echo/makeIr'] = () => {
  const out: Record<string, unknown> = {};
  for (const k of ['ground', 'tunnel'] as const)
    for (const stereo of [true, false]) {
      const [l, r] = makeIr(k, 8000, stereo);
      out[`${k} ${stereo ? 'ステレオ' : 'モノ'}`] = {
        L: l,
        R: r,
        同じ配列: l === r,
        エネルギー: [energy(l), energy(r)],
      };
    }
  return out;
};
const energy = (x: Float32Array): number => x.reduce((a, v) => a + v * v, 0);
scenes['echo/makeIr 標本化周波数'] = () => {
  const out: Record<string, unknown> = {};
  for (const fs of [1000, 4000, 22050]) {
    const [l] = makeIr('tunnel', fs, false);
    out[`${fs}`] = { 長さ: l.length, エネルギー: energy(l), 先頭: Array.from(l.slice(0, 4)) };
  }
  const [s] = makeIr('ground', 100, false);
  out.粗い = { 長さ: s.length, エネルギー: energy(s) };
  return out;
};
scenes['echo/makeMotorIr'] = () => {
  const [l, r] = makeMotorIr(8000, true),
    [m, n] = makeMotorIr(8000, false);
  return {
    L: l,
    R: r,
    左右は別: l.some((v, i) => v !== r[i]),
    モノ: m,
    同じ配列: m === n,
    同じ左: l.every((v, i) => v === m[i]),
    長さ: [l.length, makeMotorIr(1000, false)[0].length],
  };
};
scenes['echo/繰り返しても同じ'] = () => {
  const [a] = makeIr('ground', 2000, true),
    [b] = makeIr('ground', 2000, true);
  return { 同じ: a.every((v, i) => v === b[i]) };
};

/* brake の純関数 */
scenes['brake/電気ブレーキの割合と鳴きの大きさ'] = () =>
  Object.fromEntries(
    IDS.map((id) => {
      const c = CARS[id];
      return [
        id,
        [0, 0.1, 1, 3, 5.5, 7, 9, 11, 12].map((v) => [
          v,
          elecShare(c, v),
          squealLevel(c, v, 1),
          squealLevel(c, v, 1 / 3),
        ]),
      ];
    }),
  );
scenes['brake/鳴き始める速度'] = () => [0, 1 / 3, 2 / 3, 1].map((f) => [f, squealFrom(f)]);

/* inverter の純関数 */
scenes['inverter/tri'] = () => ({
  一周期: Array.from({ length: 17 }, (_, i) => tri(i / 16)),
  負と大きい値: [-2.75, -1.25, -0.5, -0.25, 1.25, 7.5, 1000.125].map(tri),
  端: [0, 0.25, 0.5, 0.75, 1].map(tri),
});
scenes['inverter/railLevel'] = () => ({
  距離: [-1, 0, 0.5, 1, 2, 5, 10, 20, 50, 100, 200].map((d) => [d, railLevel(d)]),
  車軸の位置: roundNums(
    JSON.stringify(axleOffsets(CARS.tokyu5000).map((x) => railLevel(Math.abs(x - seatAt(CARS.tokyu5000, true))))),
  ),
});

/** 予定を、モードの変わる所と終わりの列だけにする */
const turns = (p: Pt[]): unknown[] =>
  p.flatMap((q, i) => (!i || p[i - 1].m !== q.m || i === p.length - 1 ? [[i, q.m, r7(q.v), r7(q.fc)]] : []));
scenes['record/予定'] = () => ({
  発車から: Object.fromEntries(IDS.map((id) => [id, turns(planFromStop(CARS[id]))])),
  加速の途中から: turns(
    planFrom(
      CARS.e233,
      { v: 40, a: 2, power: true, brake: false, slip: 2, kind: 'auto', lever: 3, notch: 3 },
      0,
      false,
    ),
  ),
  惰行で押した直後: turns(
    planFrom(
      CARS.e233,
      { v: 40, a: -0.1, power: false, brake: false, slip: 0, kind: 'auto', lever: 0, notch: 0 },
      9,
      true,
    ),
  ),
});

export default scenes;
