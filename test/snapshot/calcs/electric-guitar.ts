/**
 * electric-guitar の計算の固定。filters（双一次変換・IIR・RBJ・遅延線・状態変数フィルタ・非線形と ADAA）・fx（ペダル 12 種の処理と式）・
 * pedals（機材の定義）・phrases（フレーズ・音色・進行）・strings（弦のモード合成）・rig（ピックアップ・アンプ・キャビネットの並び）・proc（画面とのやりとり）。
 * 標本化周波数は 4000〜16000 Hz、信号は数百〜千数百標本。弾く弦・フレーズ・設定は決まった組み合わせ。
 * 対象外: client.ts・view.ts（画面と描画）、params.ts（入力の定義）、audio.ts・worklet.ts（Web Audio のつなぎ）
 */
import { createHash } from 'node:crypto';
import {
  type BiqType,
  bilinear,
  clamp,
  Delay,
  IIR,
  NL,
  type NlKind,
  OnePole,
  type Poly,
  rbj,
  Shaper,
  Svf,
  smag,
  TAU,
  zmag,
} from '../../../src/tools/electric-guitar/filters';
import {
  COMP_RATIO,
  compThr,
  driveCurve,
  driveGain,
  type Fx,
  makeFx,
  modHz,
  type PedalVals,
  revT60,
  WAH_Q,
  wahHz,
} from '../../../src/tools/electric-guitar/fx';
import {
  defaults,
  FIXED,
  KIND_LIST,
  KINDS,
  type Kind,
  GROUPS as PEDAL_GROUPS,
} from '../../../src/tools/electric-guitar/pedals';
import {
  type Hands,
  GROUPS as PHRASE_GROUPS,
  PHRASES,
  PRESETS,
  phraseOf,
  presetOf,
  presetRack,
  Seq,
} from '../../../src/tools/electric-guitar/phrases';
import { type Msg, Proc, type Snap, TAP_N } from '../../../src/tools/electric-guitar/proc';
import {
  AMPS,
  type AmpType,
  CABS,
  type CabType,
  COILS,
  cabFilters,
  cloneRack,
  DEFAULT_RACK,
  FB_K,
  MAX_PEDALS,
  MIC_LP,
  PU_POS,
  PU_SEL,
  pedalStage,
  pickupPoly,
  type Rack,
  Rig,
  stagesOf,
  toneStackPoly,
} from '../../../src/tools/electric-guitar/rig';
import {
  damp,
  FRETS,
  makeVoice,
  PITCH_STEP,
  PLUCK_M,
  retune,
  SCALE,
  type Sense,
  stepPitch,
  stepVoice,
  swing,
  TUNING,
  type Voice,
} from '../../../src/tools/electric-guitar/strings';
import { fingerprint, type Scenes } from '../support';

const sha = (v: unknown): string => createHash('sha1').update(JSON.stringify(v)).digest('hex').slice(0, 10);
const impulse = (n: number): number[] => Array.from({ length: n }, (_, i) => (i === 0 ? 1 : 0));
/** 周波数 f の正弦波（振幅 a） */
const sine = (n: number, f: number, fs: number, a = 1): number[] =>
  Array.from({ length: n }, (_, i) => a * Math.sin((TAU * f * i) / fs));
/** 決まった式の入力: 正弦波 2 つの和に減衰する包絡と、先頭のクリックを足したもの */
const burst = (n: number, fs: number, a = 0.5): number[] =>
  Array.from({ length: n }, (_, i) => {
    const env = Math.exp(-i / (n * 0.4));
    return (i === 0 ? 0.8 : 0) + a * env * (Math.sin((TAU * 220 * i) / fs) + 0.4 * Math.sin((TAU * 1330 * i) / fs));
  });

const BIQ: BiqType[] = ['lp', 'hp', 'bp', 'pk', 'hs'];
const NLS: NlKind[] = ['soft', 'hard', 'tube', 'fuzz'];

/** ペダルの設定の例（種類の既定値に、変えた値を足す） */
const SETTINGS: Record<Kind, PedalVals[]> = {
  comp: [{ sus: 1, level: 0.2 }],
  wah: [{}, { mode: 'manual', pedal: 1 }],
  od: [{ gain: 1, tone: 0, level: 1 }],
  ds: [{ gain: 1, tone: 1 }],
  fuzz: [{ gain: 0.2, tone: 0.2 }],
  chorus: [{ rate: 1, depth: 1, mix: 1 }],
  phaser: [{ rate: 0.8, depth: 1, mix: 0.9 }],
  flanger: [{ rate: 0.5, depth: 1, mix: 1 }],
  trem: [{ rate: 1, depth: 1 }],
  dly: [{ time: 0.1, fb: 0.6, mix: 0.7 }],
  spring: [{ decay: 1, mix: 1 }],
  room: [{ decay: 0.2, mix: 0.8 }],
};

/** ペダルへ n 標本を通し、左・右の出力を返す */
function runFx(
  k: Kind,
  fs: number,
  v: PedalVals,
  x: readonly number[],
  r?: readonly number[],
): { l: number[]; r: number[] | string } {
  const f: Fx = makeFx(k, fs),
    o = new Float64Array(2),
    l: number[] = [],
    rr: number[] = [];
  f.set({ ...defaults(KINDS[k]), ...v });
  for (let i = 0; i < x.length; i++) {
    f.run(x[i], r ? r[i] : x[i], o);
    l.push(o[0]);
    rr.push(o[1]);
  }
  /* 左右が同じ（モノラルのペダル）なら左だけ返す */
  return { l, r: l.every((v, i) => v === rr[i]) ? 'l と同じ' : rr };
}

const SENSES: Sense[] = [
  { x: PU_POS.bridge, w: COILS.single.w, gap: 0 },
  { x: PU_POS.neck, w: COILS.hum.w, gap: COILS.hum.gap },
];

/** 弦の声を n 標本進めた、2 つのピックアップの出力 */
function runVoice(
  v: Voice,
  fs: number,
  n: number,
  force = 0,
): { u0: number[]; v0: number[]; u1: number[]; v1: number[] } {
  const o = new Float64Array(4),
    out = { u0: [] as number[], v0: [] as number[], u1: [] as number[], v1: [] as number[] };
  for (let i = 0; i < n; i++) {
    if (i % PITCH_STEP === 0) stepPitch(v, fs);
    stepVoice(v, force, o);
    out.u0.push(o[0]);
    out.v0.push(o[1]);
    out.u1.push(o[2]);
    out.v1.push(o[3]);
  }
  return out;
}

/** 声の状態を取り出す（モードの配列は、要るものだけを要約にし、残りは全体のハッシュにする） */
const voiceInfo = (v: Voice) => ({
  si: v.si,
  fret: v.fret,
  n: v.n,
  f0: v.f0,
  Lf: v.Lf,
  ratio: v.ratio,
  bend: v.bend,
  bendTo: v.bendTo,
  vib: v.vib,
  dead: v.dead,
  re: v.n > 0 ? [v.re[0], v.re[v.n >> 1], v.re[v.n - 1]] : [],
  rest: fingerprint(JSON.stringify([v.e, v.w, v.wu0, v.wu1, v.wv0, v.wv1, v.wb].map((a) => Array.from(a)))),
  swing: swing(v),
});

/** 弦・フレット・弾き方の組 */
const PLUCKS: [string, number, number, Parameters<typeof makeVoice>[3]][] = [
  ['6 弦 開放', 5, 0, {}],
  ['1 弦 12 フレット 強め 駒寄り', 0, 12, { amp: 1.5, pos: 0.03 }],
  ['3 弦 5 フレット ミュート', 2, 5, { mute: true }],
  ['4 弦 カッティング', 3, 0, { ghost: true }],
  ['5 弦 3 フレット 調弦を下げ 広いピック', 4, 3, { tune: -2, hw: 0.004 }],
  ['1 弦 24 フレット 位置が端', 0, 24, { pos: 1 }],
];

/** 設定の変え方 */
function racks(): Record<string, Rack> {
  const out: Record<string, Rack> = { 既定: cloneRack(DEFAULT_RACK) };
  for (const p of PRESETS)
    if (['clean', 'crunch', 'heavy', 'feedback', 'space'].includes(p.v)) out[`プリセット ${p.v}`] = presetRack(p.v);
  return out;
}

/** Rig を決まった手順で弾き、n 標本の出力を返す */
function runRig(
  R: Rack,
  fs: number,
  n: number,
): { l: number[]; r: number[]; tap: number[]; stages: string[]; voices: number } {
  const g = new Rig(fs),
    o = new Float64Array(2),
    l: number[] = [],
    r: number[] = [];
  g.setRack(R);
  g.pickPos = 0.08;
  [
    [5, 0],
    [4, 2],
    [3, 2],
    [2, 0],
    [1, 0],
    [0, 0],
  ].forEach(([si, fr], k) => {
    g.pluck(si, fr, { amp: 0.8 - 0.05 * k });
  });
  for (let i = 0; i < n; i++) {
    g.sample(o);
    l.push(o[0]);
    r.push(o[1]);
  }
  return { l, r, tap: Array.from(g.tap), stages: g.stages, voices: g.voices.length };
}

const scenes: Scenes = {
  /* filters */
  'filters/clamp TAU': () => ({
    TAU,
    clamp: [-3, 0, 0.5, 1, 9].map((v) => clamp(v, 0, 1)),
  }),
  'filters/bilinear': () => ({
    lp1: bilinear({ b: [1], a: [1, 1 / (TAU * 1000)] }, 16000),
    lp2: bilinear({ b: [1], a: [1, 0.0003, 1e-7] }, 16000),
    s3: bilinear({ b: [0, 1, 1e-3], a: [1, 2e-3, 3e-6, 1e-9] }, 8000),
    zeroDen: bilinear({ b: [1, 0, 0], a: [1, 0, 0] }, 4000),
  }),
  'filters/rbj 係数': () =>
    Object.fromEntries(
      BIQ.map((t) => [
        t,
        [
          [100, 0.7, 6],
          [3, 0.5, 3],
          [20000, 1, 12],
        ].map(([f, Q, db]) => rbj(t, f, Q, 16000, db)),
      ]),
    ),
  'filters/IIR rbj のインパルス応答': () =>
    Object.fromEntries(
      BIQ.map((t) => {
        const f = new IIR().set(rbj(t, 800, 1.2, 16000, 6));
        return [t, impulse(48).map((x) => f.run(x))];
      }),
    ),
  'filters/IIR 3 次 reset': () => {
    const f = new IIR(3).set(bilinear({ b: [1], a: [1, 0.002, 2e-6, 1e-9] }, 16000)),
      first = impulse(32).map((x) => f.run(x));
    f.reset();
    const second = impulse(32).map((x) => f.run(x));
    return { first, same: first.every((v, i) => v === second[i]), initial: new IIR().run(0.5) };
  },
  'filters/OnePole': () => {
    const f = new OnePole().lp(1000, 16000),
      step = Array.from({ length: 40 }, () => f.run(1)),
      g = new OnePole().lp(50, 16000);
    return { step, slow: Array.from({ length: 12 }, () => g.run(1)) };
  },
  'filters/zmag smag': () => {
    const p = rbj('lp', 1000, Math.SQRT1_2, 16000),
      s: Poly = { b: [1], a: [1, 1 / (TAU * 1000)] };
    return {
      z: [0, 100, 1000, 3000, 7999].map((f) => zmag(p, f, 16000)),
      s: [0, 100, 1000, 3000, 20000].map((f) => smag(s, f)),
      s3: [10, 100, 1000].map((f) => smag({ b: [0, 1e-3, 1e-6, 1e-9], a: [1, 2e-3, 3e-6, 1e-9] }, f)),
    };
  },
  'filters/Delay': () => {
    const d = new Delay(10),
      out: number[][] = [];
    for (let i = 1; i <= 14; i++) {
      d.push(i);
      out.push([0, 1, 2.5, 7].map((t) => d.read(t)));
    }
    const small = new Delay(0);
    small.push(5);
    small.push(6);
    const r = [small.read(0), small.read(0.5), small.read(1)];
    d.clear();
    return { out, small: r, cleared: d.read(1.5) };
  },
  'filters/Svf': () => {
    const f = new Svf(),
      o: number[][] = [];
    for (const [fr, Q] of [
      [500, 0.7],
      [2000, 5],
    ] as const) {
      for (const x of impulse(24)) {
        f.run(x, fr, Q, 16000);
        o.push([f.lp, f.bp]);
      }
    }
    const g = new Svf(),
      sweep: number[] = [];
    for (let i = 0; i < 200; i++) {
      g.run(Math.sin(i / 3), 200 + 30 * i, 2, 16000);
      sweep.push(g.lp + g.bp);
    }
    return { o, sweep };
  },
  'filters/NL': () =>
    Object.fromEntries(
      NLS.map((k) => [k, [-3, -1.5, -1, -0.3, 0, 0.3, 1, 1.5, 3].map((x) => [NL[k].f(x), NL[k].F(x)])]),
    ),
  'filters/NL 大きな値': () => Object.fromEntries(NLS.map((k) => [k, [-800, 800].map((x) => NL[k].F(x))])),
  'filters/Shaper': () =>
    Object.fromEntries(
      NLS.map((k) => {
        const s = new Shaper(k),
          y = sine(200, 440, 16000, 2.5).map((x) => s.run(x)),
          t = new Shaper(k),
          flat = Array.from({ length: 6 }, () => t.run(0.6));
        return [k, { y, flat }];
      }),
    ),

  /* fx */
  'fx/式': () => ({
    gain: (['od', 'ds', 'fuzz'] as const).map((k) => [0, 0.5, 1].map((g) => driveGain(k, g))),
    curve: (['od', 'ds', 'fuzz'] as const).map((k) => [-1, -0.2, 0, 0.1, 0.5, 2].map((x) => driveCurve(k, 0.6, x))),
    thr: [0, 0.5, 1].map(compThr),
    ratio: COMP_RATIO,
    mod: [0, 0.5, 1].map(modHz),
    wah: [0, 0.5, 1].map(wahHz),
    q: WAH_Q,
    rev: [0, 0.5, 1].map((d) => [revT60('spring', d), revT60('room', d)]),
  }),
  ...Object.fromEntries(
    (Object.keys(SETTINGS) as Kind[]).map((k) => [
      `fx/${k}`,
      () => {
        const fs = 4000,
          x = burst(900, fs);
        return SETTINGS[k].map((v) => runFx(k, fs, v, x));
      },
    ]),
  ),
  'fx/左右が違う入力': () => {
    const fs = 4000,
      l = burst(400, fs),
      r = burst(400, fs, 0.1).map((v) => -v);
    return Object.fromEntries((['comp', 'dly', 'room'] as Kind[]).map((k) => [k, runFx(k, fs, {}, l, r)]));
  },
  'fx/clear のあと': () => {
    const fs = 4000,
      x = burst(600, fs, 0.9);
    return Object.fromEntries(
      (['comp', 'dly', 'room'] as Kind[]).map((k) => {
        const f = makeFx(k, fs),
          o = new Float64Array(2),
          run = (): number[] =>
            x.map((v) => {
              f.run(v, v, o);
              return o[0];
            });
        f.set(defaults(KINDS[k]));
        const a = run();
        f.clear();
        const b = run();
        return [k, { same: a.every((v, i) => v === b[i]), again: b }];
      }),
    );
  },

  /* pedals */
  'pedals/定義': () => ({
    list: KIND_LIST,
    groups: PEDAL_GROUPS,
    kinds: Object.fromEntries(
      Object.entries(KINDS).map(([k, d]) => [k, [d.name, d.short, d.g, d.knobs.length, d.picks?.length ?? 0, sha(d)]]),
    ),
    fixed: Object.fromEntries(
      Object.entries(FIXED).map(([k, d]) => [k, [d.name, d.short, d.g, d.knobs.length, d.picks?.length ?? 0, sha(d)]]),
    ),
  }),
  'pedals/defaults': () => ({
    kinds: Object.fromEntries(KIND_LIST.map((k) => [k, defaults(KINDS[k])])),
    fixed: Object.fromEntries((['pu', 'amp', 'cab'] as const).map((k) => [k, defaults(FIXED[k])])),
  }),

  /* strings */
  'strings/定数': () => ({ TUNING, SCALE, FRETS, PLUCK_M, PITCH_STEP }),
  'strings/makeVoice': () =>
    Object.fromEntries(PLUCKS.map(([name, si, fr, o]) => [name, voiceInfo(makeVoice(16000, si, fr, o, SENSES))])),
  'strings/makeVoice ピックアップなし 1 つだけ': () => {
    const info = (v: Voice) => [
      v.n,
      v.f0,
      fingerprint(JSON.stringify([v.wu0, v.wu1, v.wv0, v.wv1].map((a) => Array.from(a)))),
    ];
    return {
      none: info(makeVoice(16000, 0, 0, {}, [])),
      one: info(makeVoice(16000, 0, 0, {}, SENSES.slice(0, 1))),
    };
  },
  'strings/stepVoice': () =>
    Object.fromEntries(
      [PLUCKS[0], PLUCKS[3]].map(([name, si, fr, o]) => {
        const r = runVoice(makeVoice(16000, si, fr, o, SENSES), 16000, 400);
        return [name, { u0: r.u0, v1: r.v1 }];
      }),
    ),
  'strings/stepVoice 力を加える': () => ({
    none: runVoice(makeVoice(16000, 4, 0, {}, SENSES), 16000, 300).u0,
    force: runVoice(makeVoice(16000, 4, 0, {}, SENSES), 16000, 300, 1e-6).u0,
  }),
  'strings/retune damp swing': () => {
    const v = makeVoice(16000, 3, 2, {}, SENSES),
      s0 = swing(v);
    retune(v, 2 ** (3 / 12));
    const r1 = { ratio: v.ratio, c: v.c.slice(0, 6), s: v.s.slice(0, 6) };
    damp(v, 16000, 100);
    return { s0, r1, e: v.e.slice(0, 6), swingAfter: swing(v), c: v.c.slice(0, 6) };
  },
  'strings/stepPitch チョーキングとビブラート': () => {
    const fs = 16000,
      v = makeVoice(fs, 1, 7, { vib: 0.3 }, SENSES),
      trace: number[][] = [];
    v.bendTo = 2;
    v.bendRate = 2 / (0.05 * fs);
    for (let i = 0; i < 40; i++) {
      for (let k = 0; k < 20; k++) stepPitch(v, fs);
      trace.push([v.bend, v.ratio, v.vibPh]);
    }
    const w = makeVoice(fs, 1, 7, { bend: -1 }, SENSES);
    return { trace, start: [w.bend, w.bendTo, w.ratio] };
  },

  /* rig */
  'rig/ピックアップの伝達関数': () => ({
    single: [1, 10].map((m) => [0, 1].map((t) => pickupPoly('single', m, t))),
    hum: [1, 10].map((m) => [0, 1].map((t) => pickupPoly('hum', m, t))),
    sel: PU_SEL,
    pos: PU_POS,
    coils: COILS,
  }),
  'rig/toneStackPoly': () =>
    [
      [0.5, 0.5, 0.5],
      [1, 0, 0],
      [0, 1, 1],
      [0.6, 0.4, 0.55],
    ].map(([t, m, l]) => toneStackPoly(t, m, l)),
  'rig/cabFilters': () => [cabFilters('1x12', 'center', 16000), cabFilters('4x12', 'edge', 16000)],
  'rig/表': () => ({ AMPS, CABS, MIC_LP, MAX_PEDALS, FB_K, DEFAULT_RACK }),
  'rig/段の並び': () => {
    const R = presetRack('space');
    return { stages: stagesOf(R), def: stagesOf(DEFAULT_RACK), ids: [...R.pre, ...R.post].map(pedalStage) };
  },
  'rig/cloneRack': () => {
    const a = presetRack('lead'),
      b = cloneRack(a);
    b.pre.push({ id: 9, k: 'od', on: false, v: {} });
    return { same: a === b, aPre: a.pre.length, bPre: b.pre.length, eq: sha(cloneRack(a)) === sha(a) };
  },
  ...Object.fromEntries(
    Object.keys(racks()).map((name) => [
      `rig/sample ${name}`,
      () => {
        const o = runRig(racks()[name], 16000, 300);
        return { l: o.l, r: o.r, tap: o.tap, stages: o.stages, voices: o.voices };
      },
    ]),
  ),
  'rig/アンプとキャビの種類': () => {
    const out: Record<string, unknown> = {},
      combos: [AmpType, CabType][] = [
        ['clean', 'off'],
        ['clean', '1x12'],
        ['crunch', '1x12'],
        ['high', '4x12'],
      ];
    for (const [a, c] of combos) {
      const R = cloneRack(DEFAULT_RACK);
      R.amp.type = a;
      R.amp.gain = 0.8;
      R.cab.type = c;
      R.cab.fb = c === 'off' ? 0 : 0.5;
      out[`${a} ${c}`] = runRig(R, 16000, 240).l;
    }
    return out;
  },
  'rig/ペダルを通す スルーと入れ替え': () => {
    const R = presetRack('funk');
    R.pre[1].on = false;
    const through = runRig(R, 16000, 240);
    R.pre.reverse();
    const swapped = runRig(R, 16000, 240);
    const none = cloneRack(DEFAULT_RACK);
    none.post = [];
    return {
      through: through.l,
      swapped: swapped.l,
      tap: [through.tap, swapped.tap],
      none: runRig(none, 16000, 240).l,
    };
  },
  'rig/pluck stopString live bendString vibString wheel': () => {
    const fs = 16000,
      g = new Rig(fs),
      o = new Float64Array(2),
      log: unknown[] = [];
    g.pluck(0, 3, { amp: 1 });
    g.pluck(0, 5, { amp: 1, ghost: true });
    g.pluck(1, 0);
    log.push({ voices: g.voices.map((v) => [v.si, v.fret, v.dead]), plucked: [...g.plucked] });
    g.bendString(1, 2, 0.01);
    g.vibString(1, 0.4);
    g.bendString(5, 1, 1);
    for (let i = 0; i < 400; i++) g.sample(o);
    const v = g.live(1);
    log.push({
      bend: v?.bend,
      bendTo: v?.bendTo,
      vib: v?.vib,
      vibHz: v?.vibHz,
      rate: v?.bendRate,
      none: g.live(5) === undefined,
    });
    g.wheel(1.5, 0.2);
    for (let i = 0; i < 400; i++) g.sample(o);
    log.push({ wheel: [g.wheelBend, g.wheelVib], voices: g.voices.map((x) => [x.si, x.dead, x.bendTo, x.vib]) });
    g.stopString(1, 200);
    log.push(g.voices.map((x) => [x.si, x.dead]));
    g.clear();
    log.push({ cleared: g.voices.length });
    for (let i = 0; i < 4; i++) g.pluck(i, 0);
    for (let i = 0; i < 30; i++) g.pluck(i % 6, i % 12);
    log.push({ cap: g.voices.length, plucked: g.plucked.length });
    return log;
  },
  'rig/update 設定を替える': () => {
    const g = new Rig(8000),
      R = presetRack('funk'),
      st0 = [...g.stages];
    g.setRack(R);
    const st1 = [...g.stages],
      tap1 = g.tap.length;
    R.pre.pop();
    R.post.push({ id: 7, k: 'trem', on: true, v: { rate: 0.5, depth: 0.5 } });
    g.setRack(R);
    return { st0, st1, tap1, st2: [...g.stages], tap2: g.tap.length, fx: g.R.post.map((p) => p.k) };
  },

  /* phrases */
  'phrases/PHRASES': () => ({
    groups: PHRASE_GROUPS,
    list: PHRASES.map((p) => [p.v, p.name, p.g, p.bpm, p.bars, p.ev.length, sha(p.ev)]),
    of: ['chords', 'lead', 'nothing', ''].map((v) => phraseOf(v).v),
  }),
  'phrases/最初の出来事': () => Object.fromEntries(['chords', 'harm'].map((v) => [v, phraseOf(v).ev.slice(0, 4)])),
  'phrases/PRESETS': () => ({
    list: PRESETS.map((p) => [p.v, p.name, p.phrase, p.pre.length, p.post.length, sha(p)]),
    of: ['clean', 'heavy', 'nothing'].map((v) => presetOf(v).v),
  }),
  'phrases/presetRack': () => ({
    all: Object.fromEntries(PRESETS.map((p) => [p.v, sha(presetRack(p.v))])),
    funk: presetRack('funk'),
    unknown: presetRack('nothing').pu,
  }),
  'phrases/Seq 全フレーズを 1 周': () => {
    const out: Record<string, unknown> = {};
    for (const p of PHRASES) {
      const log: string[] = [],
        h = recorder(log),
        s = new Seq(h),
        spb = 60 / p.bpm;
      s.start(p.v, p.bpm, 0);
      for (let t = 0; t < p.bars * 4 * 4; t++) s.step((spb / 4) * 1);
      out[p.v] = { n: log.length, beat: s.beat, log: fingerprint(log.join('\n')) };
    }
    return out;
  },
  'phrases/Seq 移調 テンポ 止める': () => {
    const res: Record<string, unknown> = {};
    for (const [name, key, bpm] of [
      ['上げる', 3, 100],
      ['下げる', -4, 100],
      ['速い', 0, 240],
    ] as const) {
      const log: string[] = [],
        s = new Seq(recorder(log));
      s.key = key;
      s.start('lead', bpm, 0);
      for (let i = 0; i < 30; i++) s.step(0.1);
      res[name] = { n: log.length, log: log.slice(0, 8) };
    }
    const log: string[] = [],
      s = new Seq(recorder(log));
    s.step(1);
    s.start('chords', 96, 4);
    s.step(0.2);
    const before = log.length;
    s.stop();
    s.step(5);
    res.stop = { before, after: log.length, ph: s.ph, beat: s.beat };
    const log2: string[] = [],
      t = new Seq(recorder(log2));
    t.start('bend', 84, 0);
    for (let i = 0; i < 80; i++) t.step(0.05);
    res.bend = log2.filter((x) => !x.startsWith('pluck')).slice(0, 10);
    return res;
  },

  /* proc */
  'proc/rack と pluck と listen': () => {
    const sent: Snap[] = [],
      p = new Proc(16000, (s) => sent.push(s)),
      L = new Float32Array(512),
      R = new Float32Array(512),
      out: Record<string, unknown> = {};
    p.msg({ t: 'rack', R: presetRack('crunch') });
    p.msg({ t: 'pick', x: 0.05 });
    p.msg({ t: 'pluck', si: 5, fret: 0, amp: 1 });
    p.msg({ t: 'pluck', si: 3, fret: 2, amp: 0.8 });
    for (let b = 0; b < 4; b++) p.run(L, R);
    out.mix = { L: L.slice(), R: R.slice(), stages: p.rig.stages };
    p.msg({ t: 'listen', k: 'amp' });
    p.run(L, R);
    out.amp = { L: L.slice(), R: R.slice() };
    p.msg({ t: 'listen', k: 'zzz' });
    p.run(L, R);
    out.unknown = { L: L.slice(), R: R.slice() };
    out.sent = [sent.length, sent.map((x) => x.beat)];
    return out;
  },
  'proc/音色の切り替え': () => {
    const sent: Snap[] = [],
      p = new Proc(16000, (s) => sent.push(s)),
      L = new Float32Array(256),
      R = new Float32Array(256),
      gains: number[] = [];
    p.msg({ t: 'pluck', si: 5, fret: 0, amp: 1 });
    p.run(L, R);
    p.msg({ t: 'rack', R: presetRack('heavy'), swap: true });
    for (let b = 0; b < 6; b++) {
      p.run(L, R);
      gains.push(L[L.length - 1], L[100]);
    }
    return { gains, stages: p.rig.stages, voices: p.rig.voices.length, last: L.slice(), n: sent.length };
  },
  'proc/フレーズの進行と操作': () => {
    const sent: Snap[] = [],
      p = new Proc(16000, (s) => sent.push(s)),
      L = new Float32Array(1024),
      R = new Float32Array(1024),
      msgs: Msg[] = [
        { t: 'rack', R: presetRack('clean') },
        { t: 'bpm', bpm: 140 },
        { t: 'key', k: 2 },
        { t: 'play', v: 'arp', bpm: 120, beat: 0 },
      ];
    for (const m of msgs) p.msg(m);
    const beats: number[] = [];
    for (let b = 0; b < 5; b++) {
      p.run(L, R);
      beats.push(p.seq.beat);
    }
    p.msg({ t: 'wheel', bend: 1, vib: 0.2 });
    p.msg({ t: 'mute', si: 5 });
    p.run(L, R);
    p.msg({ t: 'mute', si: -1 });
    p.run(L, R);
    p.msg({ t: 'pause' });
    p.run(L, R);
    return {
      beats,
      L: L.slice(),
      R: R.slice(),
      seq: [p.seq.bpm, p.seq.key, p.seq.ph],
      wheel: [p.rig.wheelBend, p.rig.wheelVib],
      voices: p.rig.voices.length,
      sent: [sent.length, ...sent.slice(-1).map(describeSnap)],
    };
  },
  'proc/snap': () => {
    const p = new Proc(16000, () => undefined),
      L = new Float32Array(128),
      R = new Float32Array(128);
    p.msg({ t: 'rack', R: presetRack('lead') });
    p.msg({ t: 'pluck', si: 2, fret: 7, amp: 1 });
    p.msg({ t: 'pluck', si: 0, fret: 3, amp: 1 });
    for (let i = 0; i < 20; i++) p.run(L, R);
    const s = p.snap(),
      again = p.snap();
    return { TAP_N, snap: describeSnap(s), again: describeSnap(again), strings: s.str };
  },
};

/** 弦への操作を文字にして記録する */
function recorder(log: string[]): Hands {
  return {
    pluck: (si, fret, o) =>
      log.push(
        `pluck ${si} ${fret} ${[o.amp.toFixed(3), o.mute ? 'mute' : '', o.ghost ? 'ghost' : '', o.harm ?? '', o.tune ?? ''].join(' ')}`,
      ),
    stopString: (si, sg) => log.push(`stop ${si} ${sg ?? ''}`),
    bendString: (si, semi, sec) => log.push(`bend ${si} ${semi} ${sec.toFixed(4)}`),
    vibString: (si, depth) => log.push(`vib ${si} ${depth}`),
  };
}

/** 画面へ送る写しの要約: 段の名前と出力の波形（段ごとの波形は全体のハッシュ）、弦の様子、拍、弾いた弦 */
function describeSnap(s: Snap): unknown {
  return {
    stages: Object.keys(s.taps),
    out: s.taps.out,
    taps: fingerprint(JSON.stringify(Object.values(s.taps).map((a) => Array.from(a)))),
    str: s.str,
    beat: s.beat,
    plucks: s.plucks,
  };
}

export default scenes;
