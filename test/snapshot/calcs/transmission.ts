/**
 * transmission の計算の固定。model（駆動系のモデル・自動運転・場面の記録・全開トルクの表）と sfx（ペダルとギアの音の波形）。
 * モデルは刻み 0.5 ms で数秒ぶん進め、場面の記録（record）は 2 ms ごとの写しの全部ではなく、列の要約と数枚の写しで固定する。
 * 音の波形は標本化周波数を 8 kHz に下げて作る。
 * client・fig（Canvas 描画）は対象外
 */
import {
  Driver,
  DT,
  FC,
  FM,
  gearRatio,
  groove,
  Model,
  POS,
  REC_DT,
  RPM,
  record,
  SCENES,
  type SceneId,
  type Snap,
  SPEC,
  tfull,
} from '../../../src/tools/transmission/model';
import { makeSfx, type SfxKind } from '../../../src/tools/transmission/sfx';
import type { Scenes } from '../support';

/** 写しの主な値を決まった順の数の並びにする */
const flat = (f: Snap): number[] => [
  f.t,
  f.rpm,
  f.drpm,
  f.mrpm,
  f.v,
  f.th,
  f.gear,
  f.wait,
  f.Te,
  f.Tcf,
  f.Tow,
  f.Tmp,
  f.ang.e,
  f.ang.m,
  f.ang.c,
  f.ang.ch,
];
/** 写しの列 */
const col = (frames: Snap[], pick: (f: Snap) => number): Float64Array => Float64Array.from(frames, pick);

/** モデルの状態の要約: 主な値の並び（flat の順）・今のギア・待ち・ロック・フォークの位置 */
const state = (m: Model) => ({
  f: flat(m.snap()),
  gear: m.gear,
  wait: m.wait,
  blocked: m.blocked,
  fm: m.fm,
  fc: m.fc,
  selGear: m.selGear(),
});

const scenes: Scenes = {
  'model/定数と表': () => ({
    RPM,
    DT,
    REC_DT,
    SPEC,
    FM,
    FC,
    POS,
    ratios: [1, 2, 3, 4].map(gearRatio),
    sceneNames: Object.entries(SCENES).map(([k, s]) => [k, s.name, s.dur, s.init, s.stages.length]),
  }),
  'model/tfull': () => [-100, 0, 500, 1000, 2500, 4750, 5000, 6250, 8500, 9000, 12000].map((r) => ({ r, T: tfull(r) })),
  'model/groove': () =>
    [-1, 0, 0.2, 0.25, 0.4, 0.5, 0.75, 0.8, 1, 1.5, 2.3, 3.6, 4, 4.5, 5, 6].map((th) => ({
      th,
      m: groove(FM, th),
      c: groove(FC, th),
    })),

  'model/Model 発進': () => {
    const m = new Model({ base: 1 }),
      at: unknown[] = [];
    m.run(0.5);
    for (let i = 0; i < 6; i++) {
      m.thr = 0.4;
      m.run(0.4);
      at.push(state(m));
    }
    return { at, rpm: m.rpm };
  },
  'model/Model アイドリング': () => {
    const m = new Model();
    m.run(1);
    return state(m);
  },
  'model/Model シフトアップ': () => {
    const m = new Model({ base: 1, v: 18 / 3.6, we: 4300 / RPM, wd: 4300 / RPM }),
      at: unknown[] = [];
    m.thr = 0.6;
    m.run(0.15);
    at.push(state(m));
    m.thr = 0;
    m.press(1);
    for (let i = 0; i < 4; i++) {
      m.run(0.08);
      at.push(state(m));
    }
    m.release();
    for (let i = 0; i < 4; i++) {
      m.run(0.1);
      at.push(state(m));
    }
    m.thr = 0.6;
    m.run(0.4);
    at.push(state(m));
    return at;
  },
  'model/Model 逆向きの操作は無視': () => {
    const m = new Model({ base: 2, v: 10 / 3.6, we: 3000 / RPM, wd: 3000 / RPM });
    m.press(1);
    m.run(0.2);
    const a = m.pedDir;
    m.press(-1);
    m.run(0.05);
    return { a, b: m.pedDir, s: state(m) };
  },
  'model/Model 走行中の 4 速と N はロック': () => {
    const up = new Model({ base: 4, v: 20 / 3.6, we: 1700 / RPM, wd: 1700 / RPM }),
      down = new Model({ base: 0, v: 20 / 3.6, we: 1700 / RPM, wd: 1700 / RPM }),
      still = new Model({ base: 4, v: 0 });
    up.press(1);
    down.press(-1);
    still.press(1);
    const out: unknown[] = [];
    for (const m of [up, down, still]) {
      m.run(0.3);
      const held = m.snap();
      m.release();
      m.run(0.3);
      out.push({ held, after: state(m) });
    }
    return out;
  },
  'model/Model エンジンブレーキとブレーキ': () => {
    const m = new Model({ base: 1, v: 14 / 3.6, we: 3000 / RPM, wd: 3000 / RPM });
    m.brake = 0.12;
    m.run(1.5);
    const s1 = state(m);
    m.brake = 0.8;
    m.run(2);
    return { s1, s2: state(m), v: m.v };
  },
  'model/Model 回転の上限': () => {
    const m = new Model({ base: 0, we: 8400 / RPM, wd: 8400 / RPM });
    m.thr = 1;
    m.run(0.3);
    return { s: state(m), over: m.rpm };
  },
  'model/Model reset': () => {
    const m = new Model({ base: 3, v: 8, t: 5 });
    m.run(0.2);
    const before = state(m);
    m.reset();
    return { before, after: state(m), t: m.t };
  },

  'model/Driver 自動運転': () => {
    const m = new Model(),
      d = new Driver(m),
      at: unknown[] = [];
    for (let n = 1; n <= 20000; n++) {
      d.step(DT);
      m.step(DT);
      if (n % 2500 === 0) at.push({ n, ...state(m), thr: m.thr, brake: m.brake });
    }
    d.reset();
    return { at, thr: m.thr };
  },

  'model/record 全場面': () =>
    Object.fromEntries(
      (Object.keys(SCENES) as SceneId[]).map((key) => {
        const r = record(key),
          n = r.frames.length;
        return [
          key,
          {
            name: r.name,
            n,
            dur: r.dur,
            bounds: r.bounds,
            stages: r.stages.map((x) => `${x.n}: ${x.d}`),
            stageOf: col(r.frames, (f) => f.stage ?? -1),
            rpm: col(r.frames, (f) => f.rpm),
            mrpm: col(r.frames, (f) => f.mrpm),
            v: col(r.frames, (f) => f.v),
            Tcf: col(r.frames, (f) => f.Tcf),
            Tmp: col(r.frames, (f) => f.Tmp),
            th: col(r.frames, (f) => f.th),
            gear: col(r.frames, (f) => f.gear),
            samples: [0, 0.4, 1].map((u) => flat(r.frames[Math.min(n - 1, Math.floor(u * n))])),
          },
        ];
      }),
    ),

  /* sfx */
  'sfx/makeSfx': () =>
    Object.fromEntries((['press', 'release', 'gear'] as SfxKind[]).map((k) => [k, makeSfx(k, 8000)])),
  'sfx/makeSfx 標本化周波数': () => ({
    press12k: makeSfx('press', 12000),
    gear16k: makeSfx('gear', 16000),
    gear3k: makeSfx('gear', 3000),
  }),
};

export default scenes;
