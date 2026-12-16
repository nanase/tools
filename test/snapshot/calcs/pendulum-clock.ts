/**
 * pendulum-clock の計算の固定。esc（脱進機の形・歯と爪の接触・振り子の力学）・model（部品の位置・時打ちの仕掛け・定常の表・時計の全体）・
 * room（箱と部屋の応答）・sfx（音の割り当てと効果音の合成）。力学は 8 万分の 1 秒刻みで重いので、短い時間だけ進める。
 * 効果音は 8 kHz の低い標本化周波数で作って要約する。fig・params・tables（表の定数は model の TABLES から通る）・
 * client は描画か定数で対象外。sfx-tick・sfx-strike は sfx 経由で通す
 */
import {
  BANK,
  DEG,
  D as ESC_D,
  ESC_DT,
  R as ESC_R,
  ESCJ,
  type EscEvent,
  EscSim,
  type EscType,
  HIT_WIN,
  makeEsc,
  NT,
  PEND,
  PITCH,
  TAU,
  TEETH,
  TOOTH_H,
  TYPES,
  toothPts,
} from '../../../src/tools/pendulum-clock/esc';
import {
  ADV_PER_SEC,
  Clock,
  countAt,
  detClear,
  GEO,
  gongAt,
  HAM,
  hamAngle,
  hPinsAt,
  isSaved,
  liftAt,
  liftPhi,
  lockArmDist,
  lockByLift,
  lockByRim,
  makeTable,
  min12Of,
  PHI_UNLOCK,
  RATIO,
  rateOf,
  rimAt,
  SEQ,
  SK,
  SLOT,
  SPRING,
  SRATIO,
  springF,
  TABLES,
  W,
  warnDelta,
  wPinAt,
} from '../../../src/tools/pendulum-clock/model';
import { caseIR, LISTEN_M, PC_ROOMS, roomIR } from '../../../src/tools/pendulum-clock/room';
import {
  cue,
  gongModes,
  makeSfx,
  PLATE,
  plateModes,
  SFX_PRELOAD,
  type SfxKind,
  whirOf,
} from '../../../src/tools/pendulum-clock/sfx';
import { RAW } from '../../../src/tools/pendulum-clock/tables';
import { cleaned } from '../calc-util';
import { type Scenes, strTol } from '../support';

const TYPES_: EscType[] = ['recoil', 'graham', 'brocot'];
const JST_NOON = Date.UTC(2026, 11, 6, 3, 0, 0);

/** 点の列をまとめて文字にする（形の全部の値のハッシュと、先頭・末尾） */
const poly = (pts: readonly (readonly number[])[]) => ({
  n: pts.length,
  all: strTol(JSON.stringify(pts.map((p) => p.map((v) => Math.round(v * 1e6) / 1e6)))),
});

/** 当たりの出来事を短い文字にする */
const evStr = (e: EscEvent): string => {
  const o = e as unknown as Record<string, number | string>;
  return Object.keys(o)
    .sort()
    .map((k) => `${k}=${typeof o[k] === 'number' ? Number((o[k] as number).toPrecision(5)) : o[k]}`)
    .join(' ');
};

/** 数の組を短い 1 行の文字にする */
const row = (...v: (number | string)[]) =>
  v.map((x) => (typeof x === 'number' ? Number(x.toPrecision(5)) : x)).join(' ');

const scenes: Scenes = {};

/* esc */
scenes['esc/定数と型'] = () => ({
  TAU,
  DEG,
  ESC_R,
  NT,
  PITCH,
  TOOTH_H,
  ESC_D,
  TYPES,
  PEND,
  BANK,
  ESCJ,
  ESC_DT,
  HIT_WIN,
});
scenes['esc/歯の形'] = () => Object.fromEntries(TYPES_.map((t) => [t, TEETH[t]]));
scenes['esc/makeEsc'] = () =>
  Object.fromEntries(
    TYPES_.map((t) => {
      const e = makeEsc(t);
      return [
        t,
        {
          phi0: e.phi0,
          same: makeEsc(t) === e,
          pal: e.pal.map((p) => ({ box: p.box, area: p.area, ...poly(p.pts) })),
          show: e.show.map(poly),
          body: e.body && poly(e.body),
          pin: e.pin,
        },
      ];
    }),
  );
scenes['esc/toothPts'] = () =>
  Object.fromEntries(TYPES_.map((t) => [t, [0, -7].map((k) => toothPts(t, makeEsc(t).phi0, k, 0.1))]));
scenes['esc/EscSim 初めの状態'] = () =>
  Object.fromEntries(
    TYPES_.map((t) => {
      const s = new EscSim(t);
      const s2 = new EscSim(t, { L: 0.3, A: 2, adv: 0, T: 1e-4 });
      return [t, { th: s.th, adv: s.adv, T: s.T, L: s.L, th2: s2.th, adv2: s2.adv, T2: s2.T, L2: s2.L }];
    }),
  );
scenes['esc/EscSim 0.1 秒'] = () =>
  Object.fromEntries(
    TYPES_.map((t) => {
      const s = new EscSim(t);
      for (let i = 0; i < Math.round(0.1 / ESC_DT); i++) s.step(ESC_DT);
      return [t, { th: s.th, om: s.om, adv: s.adv, w: s.w, t: s.t, Fn: s.Fn, cp: s.cp, events: s.events.map(evStr) }];
    }),
  );
scenes['esc/EscSim 台の加速度とつかむ'] = () => {
  const s = new EscSim('graham', { A: 2 });
  const log: unknown[] = [];
  s.ag = 3;
  for (let i = 0; i < 600; i++) s.step(ESC_DT);
  log.push({ th: s.th, om: s.om, adv: s.adv });
  s.ag = 0;
  s.grab = 0.1;
  for (let i = 0; i < 600; i++) s.step(ESC_DT);
  log.push({ th: s.th, om: s.om, adv: s.adv });
  s.grab = 0.3;
  for (let i = 0; i < 600; i++) s.step(ESC_DT);
  log.push({ th: s.th, om: s.om, adv: s.adv, events: s.events.map(evStr) });
  return log;
};

/* model: 部品と定数 */
scenes['model/部品の位置'] = () => ({ W, GEO, RATIO, SRATIO, ADV_PER_SEC, SPRING });
scenes['model/ゼンマイと数取り車'] = () => ({
  spring: [-1, 0, 0.1, 0.5, 1, 4, 8.4, 20].map(springF),
  SEQ,
  SLOT,
  count: [0, 29, 30, 59, 60, 90, 359, 360, 719, 720].map(countAt),
});
scenes['model/時打ちの仕掛け'] = () => ({ SK, PHI_UNLOCK, HAM });
scenes['model/持ち上げレバー'] = () => {
  const mins = [0, 10, 25, 26, 27, 28, 29, 29.5, 29.99, 30, 30.01, 45];
  return {
    liftPhi: mins.map(liftPhi),
    liftAt: [0, 0.01, 0.05, 0.1].map(liftAt),
    lockByLift: [0, 0.001, 0.005, 0.01, 0.02, 0.05, 0.2, 1].map(lockByLift),
    detClear: [0, 0.01, 0.05, 0.1, 0.3].map(detClear),
    arm: [lockArmDist([0, 0], 0), lockArmDist(GEO.lock, 0.05), lockArmDist(SK.G, 0.1)],
    warn: [0, 0.001, 0.005, 0.01, 0.05, 1].map(warnDelta),
  };
};
scenes['model/数取り車とハンマー'] = () => ({
  rim: [0, 0.3, 1, 1.5, 3, 30, 59.9, 90, 91.5].map(rimAt),
  lockByRim: [0, 1, 1.5, 29.5, 30, 89.5].map(lockByRim),
  wPin: [0, 0.25, 0.5, 1].map(wPinAt),
  hPins: [0, 0.3, 0.75].map(hPinsAt),
  ham: [0, 0.1, 0.3, 0.5, 0.7, 0.74, 0.76, 0.9, 1.25].map(hamAngle),
  gong: [0, 0.25, 0.5, 1].map(gongAt),
});
scenes['model/定常の表'] = () => ({
  raw: Object.fromEntries(
    Object.entries(RAW).map(([k, v]) => [
      k,
      { T: v.T, n: v.rows.length, head: v.rows.slice(0, 2), tail: v.rows.slice(-1) },
    ]),
  ),
  tables: Object.fromEntries(
    TYPES_.map((t) => {
      const T = TABLES[t],
        fs = [0.3, 0.5, 0.7, 0.85, 1];
      return [
        t,
        {
          T: T.T,
          fStop: T.fStop,
          Aon: T.Aon,
          P07: T.P07,
          A: fs.map((f) => T.A(f)),
          P: fs.map((f) => T.P(f)),
          rate: fs.map((f) => rateOf(t, f)),
        },
      ];
    }),
  ),
  make: (() => {
    const T = makeTable({
      T: 1,
      rows: [
        { f: 0.9, A: 5, P: 1.1 },
        { f: 0.5, A: 3, P: 1.0 },
      ],
    });
    return { rows: T.rows, fStop: T.fStop, P07: T.P07, A: [0, 0.5, 0.7, 1.2].map((f) => T.A(f)) };
  })(),
});
scenes['model/min12Of'] = () => [0, JST_NOON, JST_NOON + 59000, Date.UTC(2026, 11, 6, 15, 0, 0), -1e9].map(min12Of);

/* model: Clock */
/** 時計の状態の主な値。events はたまった出来事の数 */
const core = (c: Clock) => {
  const n = c.snap();
  return row(
    n.adv,
    n.th,
    n.A,
    n.nT,
    n.nS,
    n.s,
    n.sst,
    n.sw,
    n.hamT,
    n.lift,
    n.clockMs - JST_NOON,
    n.blows,
    n.next,
    String(n.stopped),
    c.events.length,
  );
};
scenes['model/Clock 初めの状態'] = () =>
  Object.fromEntries(
    TYPES_.map((t) => {
      const c = new Clock(t, JST_NOON);
      return [t, { snap: c.snap(), next: c.nextCount() }];
    }),
  );
scenes['model/Clock 表で進める'] = () =>
  Object.fromEntries(
    TYPES_.map((t) => {
      const c = new Clock(t, JST_NOON);
      c.setMode('avg');
      const log: string[] = [];
      for (const [dt, k] of [
        [1, 1],
        [60, 60],
        [0.5, 86400],
      ] as const) {
        c.advance(dt, k);
        log.push(core(c));
      }
      return [t, log];
    }),
  );
scenes['model/Clock 時打ち'] = () => {
  const c = new Clock('recoil', JST_NOON);
  c.setMode('avg');
  c.toBeforeStrike(20);
  const log: string[] = [core(c)];
  const kinds: string[] = [];
  for (let i = 0; i < 60; i++) {
    c.advance(1, 1);
    for (const e of c.events) kinds.push(e.k);
    c.events.length = 0;
    if (i % 15 === 14) log.push(core(c));
  }
  return { log, kinds: kinds.join(','), total: c.strikeTotal(), next: c.nextCount() };
};
scenes['model/Clock 時刻の操作'] = () => {
  const c = new Clock('graham', JST_NOON);
  c.setMode('avg');
  const log: Record<string, unknown> = {};
  c.turnHands(90);
  log.turn = [c.clockMs(), c.min12(), c.s];
  c.setNow(JST_NOON + 3600000);
  log.setNow = [c.clockMs(), c.min12(), c.s, c.sst];
  c.toBeforeStrike(5);
  log.before = [c.clockMs() - JST_NOON, c.min12(), c.s];
  c.setWind('T', 3);
  c.setWind('S', 99);
  log.wind = [c.nT, c.nS, c.fT(), c.fS()];
  c.windT = true;
  c.windS = true;
  c.setWind('T', 8.3);
  c.advance(1, 1);
  c.advance(1, 1);
  log.windEvents = c.events.map((e) => e.k);
  c.catchUp(3600);
  log.catchUp = core(c);
  return log;
};
scenes['model/Clock 止まる'] = () => {
  const c = new Clock('brocot', JST_NOON);
  c.setMode('avg');
  c.setWind('T', 0.05);
  const log: string[] = [];
  for (let i = 0; i < 4; i++) {
    c.advance(30, 20);
    log.push(row(c.nT, c.A.toExponential(4), String(c.stopped), c.adv));
  }
  c.setWind('T', 8);
  c.push();
  c.advance(10, 1);
  log.push(row(c.A, String(c.stopped)));
  return log;
};
scenes['model/Clock 実際の速さ'] = () => {
  const c = new Clock('recoil', JST_NOON);
  const log: string[] = [];
  for (let i = 0; i < 3; i++) {
    c.advance(0.1, 1);
    log.push(core(c));
  }
  const ev = c.events.slice(0, 6).map((e) => `${e.k} ${evStr(e as unknown as EscEvent)}`);
  return { log, n: c.events.length, ev, grabbed: c.grabbed };
};
scenes['model/Clock つかむと揺れ'] = () => {
  const c = new Clock('graham', JST_NOON);
  const out: Record<string, unknown> = {};
  c.grab(0.05);
  out.grab = [c.grabbed, c.live?.grab];
  c.advance(0.1, 1);
  out.held = [c.live?.th, c.stopped];
  c.grab(null);
  out.release = c.grabbed;
  c.shake('push', 2);
  c.advance(0.15, 1);
  out.push = [c.gx, c.live?.ag, !!c.gq];
  c.shake('quake', 3, 11);
  c.advance(0.1, 1);
  out.quake = [c.gx, c.gv, !!c.gq?.quake, c.live?.ag];
  c.setMode('avg');
  c.grab(0.1);
  out.avg = [c.grabbed];
  return out;
};
scenes['model/Clock 保存と読み込み'] = () => {
  const c = new Clock('recoil', JST_NOON);
  c.setMode('avg');
  c.advance(30, 100);
  const s = c.save();
  const d = Clock.load(s, s.wall + 3600 * 1000);
  const e = Clock.load({ ...s, sst: 'run' }, s.wall);
  return {
    saved: s,
    isSaved: [s, { ...s, v: 2 }, { ...s, type: 'zz' }, { ...s, adv: Number.NaN }, null, 'a', {}].map(isSaved),
    loaded: core(d),
    noGap: core(e),
    running: e.save().sst,
  };
};

/* room */
scenes['room/部屋'] = () => ({
  PC_ROOMS,
  LISTEN_M,
  off: roomIR(8000, 'off'),
  none: roomIR(8000, 'zz'),
  living: roomIR(8000, 'living'),
  hall: roomIR(8000, 'hall'),
});
scenes['room/箱の応答'] = () => ({ ir8: caseIR(8000), ir12: caseIR(12000) });

/* sfx */
scenes['sfx/表'] = () => ({
  preload: SFX_PRELOAD.join(' '),
  plate: PLATE.map((m) => row(m.m, m.n, m.f, m.Q)),
  plate2: plateModes(0.1, 0.08, 0.003, 1e11, 8500, 0.34, 100, 4000, 6).map((m) => row(m.m, m.n, m.f, m.Q)),
  whir: [-1, 0, 0.05, 0.1, 0.5, 1, 3].map(whirOf),
});
scenes['sfx/gongModes'] = () => {
  const g = gongModes();
  return {
    n: g.length,
    sha: strTol(JSON.stringify(g.map((m) => [m.f, m.amp, m.decay]))),
    first: g.slice(0, 4),
    last: g[g.length - 1],
  };
};
const EVENTS = [
  { k: 'hit', side: 0, J: 2e-5, d: 0.0005, v: 40, x: 8, y: 10, nx: 0.6, ny: 0.8 },
  { k: 'hit', side: 1, J: 1e-6, d: 0.0003, v: 5, x: -8, y: 10, nx: -0.6, ny: 0.8 },
  { k: 'hit', side: 0, J: 1e-9, d: 0.0003, v: 1, x: 8, y: 10, nx: 1, ny: 0 },
  { k: 'free', side: 0, F: 0.01, vt: 3 },
  { k: 'free', side: 1, F: 1e-5, vt: 3 },
  { k: 'free', side: 1 },
  { k: 'bank', v: 0.3 },
  { k: 'tick', side: 0, v: 5 },
  { k: 'click', w: 'T' },
  { k: 'click', w: 'S' },
  { k: 'gong', f: 0.2, n: 1 },
  { k: 'gong', f: 1, n: 2 },
  { k: 'warn' },
  { k: 'lock' },
  { k: 'unlock' },
  { k: 'full', w: 'T' },
] as const;
scenes['sfx/cue'] = () =>
  Object.fromEntries(
    TYPES_.map((t) => [
      t,
      EVENTS.map((e) => {
        const f = (x: ReturnType<typeof cue>) => x.map((c) => row(c.dt ?? 0, c.gain, c.kind)).join(' / ') || '-';
        return `${e.k}: ${f(cue(e, t, true))} | ${f(cue(e, t, false))}`;
      }),
    ]),
  );
scenes['sfx/makeSfx'] = () => {
  const kinds: SfxKind[] = ['tickL', 'h-recoil-0-0', 'h-graham-1-1', 'r-brocot-0', 'bank', 'clickT', 'lock', 'gong'];
  return Object.fromEntries(kinds.map((k) => [k, makeSfx(k, k === 'gong' ? 4000 : 8000)]));
};

/* 理論上 0 の誤差（sin π の 1e-16 など）は、固定する前に 0 へ寄せる */
cleaned(scenes, ['model/Clock 止まる', 'model/Clock つかむと揺れ']);

export default scenes;
