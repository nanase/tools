/**
 * jjy-decoder の計算の固定。dsp（直交検波・搬送波の推定・ファイルの包絡線）・decoder（パルス幅の分類・1 分の符号の読み取り・同期と復号）・
 * proc（ライブ入力の 1 ブロックの処理）・synth（テスト信号と WAV）・flags（フラグの枠）・math（式の MathML）。
 * 音は 2 kHz で作った 3 分ほどの信号で、乱数は種付き。params・worker・worklet・client は対象外
 */
import { mulberry32 } from '../../../src/lib/num/rng';
import { DEFAULTS, encode, type Options, Signal } from '../../../src/tools/jjy/code';
import { jst } from '../../../src/tools/jjy/time';
import {
  classify,
  Decoder,
  decodeAll,
  evalFrame,
  half,
  hm,
  hms,
  nn,
  PLL,
  type Res,
  SLACK,
  type Sym,
  todOf,
} from '../../../src/tools/jjy-decoder/decoder';
import { analyzeFile, Env, peakF } from '../../../src/tools/jjy-decoder/dsp';
import { FLAGS, yNote } from '../../../src/tools/jjy-decoder/flags';
import { EQG, EQS, substHtml } from '../../../src/tools/jjy-decoder/math';
import {
  type EnvMsg,
  type ProcOut,
  procInit,
  procMsg,
  procStep,
  RAW_N,
  type RawMsg,
} from '../../../src/tools/jjy-decoder/proc';
import { synth, TEST_A, TEST_F, testWav, wav } from '../../../src/tools/jjy-decoder/synth';
import { type Scenes, str } from '../support';

const scenes: Scenes = {};

const opt = (o: Partial<Options> = {}): Options => ({ ...DEFAULTS, ...o });
/** 2026-12-06（日）JST の h:mi:s の UTC ミリ秒 */
const at = (h: number, mi: number, s = 0): number => Date.UTC(2026, 11, 6, h - 9, mi, s);

/** テスト信号の音 */
function audio(o: Options, fs: number, sec: number, t0: number, f = TEST_F, noise = 0, amp = TEST_A): Float32Array {
  const x = new Float32Array(fs * sec),
    sig = new Signal(o),
    st = { g: null as number | null, i: 0 },
    step = fs;
  for (let i = 0; i < sec; i++) synth(sig, x.subarray(i * step, (i + 1) * step), fs, t0 + i * 1000, st, f, amp);
  if (noise) {
    const r = mulberry32(9);
    for (let i = 0; i < x.length; i++) x[i] += (r() - 0.5) * noise;
  }
  return x;
}

/** Res を読める形にまとめる（パリティ・値・フラグ） */
const res = (r: Res | null) =>
  r && {
    ...r,
    epoch: Number.isNaN(r.epoch) ? r.epoch : new Date(r.epoch).toISOString(),
  };

/* decoder: 分類と符号の読み取り */
scenes['decoder/classify'] = () => ({
  定数: { SLACK, PLL },
  幅: [0, 50, 99, 100, 200, 349, 350, 500, 649, 650, 800, 949, 950, 1000].map((w) => [w, classify(w)]),
});
const MINUTES: [string, number, Options][] = [
  ['通常 12:04', at(12, 4), opt()],
  [
    '夏時間と閏秒の予告',
    at(23, 59),
    opt({ summerTime: true, summerTimeNotice: true, leapSecondNotice: true, leapSecondType: false }),
  ],
  ['コールサイン 12:15', at(12, 15), opt()],
  ['コールサインと停波の予告', at(12, 45), opt({ stopAfter: 3, stopType: true, stopDuration: 2 })],
  ['年末の通算日', Date.UTC(2024, 11, 30, 15, 59), opt()],
  ['年始 0:00', Date.UTC(2026, 0, 1, 0, 0) - 9 * 3600e3, opt({ callSign: 'disable' })],
];
for (const [name, ms, o] of MINUTES) {
  scenes[`decoder/evalFrame ${name}`] = () => {
    const c = encode(jst(ms), o);
    return { 符号: c.join(''), res: res(evalFrame(c, null)) };
  };
}
scenes['decoder/evalFrame 誤りと欠け'] = () => {
  const c0: (Sym | null)[] = encode(jst(at(12, 4)), opt());
  const withAt = (f: (c: (Sym | null)[]) => void): (Sym | null)[] => {
    const c = c0.slice();
    f(c);
    return c;
  };
  const cases: [string, (Sym | null)[]][] = [
    ['分のビットを反転', withAt((c) => (c[2] = c[2] === '1' ? '0' : '1'))],
    ['PA2 を反転', withAt((c) => (c[37] = c[37] === '1' ? '0' : '1'))],
    ['読めない 1 秒', withAt((c) => (c[5] = '?'))],
    ['未受信 15〜30 秒', withAt((c) => c.fill(null, 15, 30))],
    ['マーカが違う', withAt((c) => (c[19] = '1'))],
    ['曜日が違う', withAt((c) => (c[50] = c[50] === '1' ? '0' : '1'))],
    ['全部未受信', Array(60).fill(null)],
    ['40〜48 秒が全部読めない', withAt((c) => c.fill('?', 40, 49))],
    ['全部 0', Array(60).fill('0')],
  ];
  return Object.fromEntries(cases.map(([n, c]) => [n, res(evalFrame(c, null))]));
};
scenes['decoder/evalFrame 年の引き継ぎ'] = () => {
  const prev = evalFrame(encode(jst(at(12, 4)), opt()), null);
  const cs = encode(jst(at(12, 15)), opt());
  const lateDoy = evalFrame(encode(jst(Date.UTC(2026, 0, 1, 0, 15) - 9 * 3600e3), opt({ callSign: 'force' })), prev);
  return {
    引き継ぎ: res(evalFrame(cs, prev)),
    通算日が戻る: res(lateDoy),
    前なし: res(evalFrame(cs, null)),
    nn: [0, 1, -1, NaN, undefined].map(nn),
  };
};

/* decoder: 時刻の表記 */
scenes['decoder/時刻の表記'] = () => ({
  hm: [
    hm(null),
    hm(undefined),
    hm(evalFrame(encode(jst(at(9, 5)), opt()), null)),
    hm(evalFrame(Array(60).fill(null), null)),
  ],
  todOf: [0, at(0, 0), at(12, 30, 15), -1e3].map(todOf),
  half: [0, 3600e3, 43200e3, -43200e3, 50000e3, -50000e3, 864e5 + 5].map(half),
  hms: [0, 59999, 3600e3, 86399e3, 86400e3, -1000].map(hms),
});

/* dsp */
scenes['dsp/Env 直交検波'] = () => {
  const out: Record<string, unknown> = {};
  for (const [f, fs] of [
    [440, 2000],
    [40, 2000],
    [1500, 8000],
    [1e9, 8000],
    [0, 8000],
  ]) {
    const e = new Env(fs, f),
      x = Float32Array.from({ length: fs }, (_, i) => 0.5 * Math.sin((2 * Math.PI * (f || 1) * i) / fs)),
      a = new Float32Array(1100),
      p = new Float32Array(1100),
      m = e.run(x, a, 0, p);
    out[`f=${f} fs=${fs}`] = { f: e.f, N: e.N, lag: e.lag, m, 振幅: a.subarray(0, m), 電力: p.subarray(0, m) };
  }
  return out;
};
scenes['dsp/Env 周波数を変える'] = () => {
  const e = new Env(8000, 1000),
    x = Float32Array.from({ length: 800 }, (_, i) => Math.sin((2 * Math.PI * 440 * i) / 8000)),
    a = new Float32Array(400),
    p = new Float32Array(400),
    m1 = e.run(x, a, 0, p),
    f1 = e.f;
  e.setF(440);
  const m2 = e.run(x, a, m1, p);
  return { f1, f2: e.f, N: e.N, m1, m2, 振幅: a.subarray(0, m2) };
};
scenes['dsp/peakF 周波数の推定'] = () => {
  const mk = (f: number, fs: number, n: number, noise = 0) => {
    const r = mulberry32(3);
    return Float32Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * f * i) / fs) + (r() - 0.5) * noise);
  };
  const out: Record<string, unknown> = {};
  for (const [f, fs, n, nz] of [
    [440, 8000, 8192, 0],
    [1234.5, 8000, 16384, 0.5],
    [100, 2000, 4096, 0],
    [22000, 48000, 32768, 0],
  ] as const)
    out[`${f}Hz fs${fs} n${n}`] = peakF(mk(f, fs, n, nz), fs, 32768);
  out.短すぎる = peakF(new Float32Array(1000), 8000, 32768);
  out.音なし = peakF(new Float32Array(4096), 8000, 4096);
  return out;
};
scenes['dsp/analyzeFile'] = () => {
  const x = audio(opt(), 2000, 60, at(12, 3, 0), 440, 0.05),
    a = analyzeFile(x, 2000, 0),
    m = analyzeFile(x, 2000, 440),
    s = analyzeFile(new Float32Array(500), 2000, 0);
  const sum = (r: typeof a) => r && { f: r.f, auto: r.auto, lag: r.lag, lvl: r.lvl, env: r.env, pw: r.pw };
  return { 自動: sum(a), 手動: sum(m), 短すぎる: s };
};

/* synth */
scenes['synth/音と WAV'] = () => {
  const x = new Float32Array(2000),
    st = { g: null as number | null, i: 0 },
    sig = new Signal(opt());
  synth(sig, x, 8000, at(12, 4, 59), st, 440, 0.5);
  const y = new Float32Array(2000);
  synth(sig, y, 8000, at(12, 4, 59) + 250, st, 440, 0.5);
  const w = wav(Float32Array.from([0, 0.5, -0.5, 1, -1, 2, -2, 0.25]), 8000);
  return {
    最初: x,
    続き: y,
    状態: st,
    wav: Array.from(new Uint8Array(w)),
    testWav: new Uint8Array(testWav(new Signal(opt()), at(12, 4, 58), 3)),
  };
};

/* decoder: 同期と復号 */
const decodeOf = (o: Options, sec: number, t0: number, f = TEST_F, noise = 0, amp = TEST_A, fs = 2000) => {
  const x = audio(o, fs, sec, t0, f, noise, amp),
    fe = analyzeFile(x, fs, 0);
  if (!fe) return null;
  const d = decodeAll(fe.env, fe.pw);
  return { fe, d };
};
const summary = (r: ReturnType<typeof decodeOf>) =>
  r && {
    f: r.fe.f,
    lag: r.fe.lag,
    lvl: r.fe.lvl,
    state: r.d.state,
    n: r.d.n,
    hi: r.d.hi,
    lo: r.d.lo,
    th: r.d.th,
    sig: r.d.sig,
    ver: r.d.ver,
    reg: r.d.reg,
    s: r.d.s,
    t0: r.d.t0,
    パルス数: r.d.pulses.length,
    品質: r.d.quality(),
    lvlNow: r.d.lvl(),
    分: r.d.frames.map((f) => ({
      t0: f.t0,
      done: f.done,
      符号: f.c.map((c) => c ?? '.').join(''),
      幅: f.w,
      ずれ: f.S,
      np: f.np,
      q: f.q,
      時刻: hm(f.res),
      res: res(f.res),
    })),
    直近の年: res(r.d.lastY()),
  };
scenes['decoder/Decoder 通常の信号'] = () => summary(decodeOf(opt(), 75, at(12, 3, 50)));
scenes['decoder/Decoder コールサインの分'] = () =>
  summary(decodeOf(opt({ callSign: 'force', stopAfter: 2, stopDuration: 1 }), 75, at(12, 14, 50)));
scenes['decoder/Decoder 雑音と小さい音'] = () => ({
  雑音: summary(decodeOf(opt({ summerTime: true }), 75, at(21, 44, 50), 600, 0.4, 0.5, 4000)),
  小さい音: summary(decodeOf(opt(), 75, at(6, 29, 50), 440, 0.0002, 0.02)),
});
scenes['decoder/Decoder 信号なし'] = () => {
  const d = new Decoder(10),
    r = mulberry32(5);
  for (let i = 0; i < 3000; i++) d.push(0.0001 * r(), 1e-8);
  d.end();
  return {
    state: d.state,
    sig: d.sig,
    hi: d.hi,
    th: d.th,
    n: d.n,
    frames: d.frames.length,
    lvl: d.lvl(),
    空: new Decoder(8).lvl(),
    空の品質: new Decoder(8).quality(),
  };
};
scenes['decoder/Decoder 途中で信号が消える'] = () => {
  const fs = 2000,
    x = audio(opt(), fs, 100, at(12, 3, 50)),
    fe = analyzeFile(x, fs, 440);
  if (!fe) return null;
  const d = new Decoder(12),
    seen: string[] = [],
    frames: number[] = [];
  d.onFrame = (f) => frames.push(f.t0);
  for (let i = 0; i < fe.env.length; i++) {
    /* 30 秒から 15 秒だけ消す */
    const dead = i >= 30000 && i < 45000;
    d.push(dead ? 0 : fe.env[i], dead ? 0 : fe.pw[i]);
    if (i % 10000 === 0) seen.push(`${i}:${d.state}/${d.reg}/${d.s}`);
  }
  return { 経過: seen, onFrame: frames, 最終: d.state, フレーム数: d.frames.length };
};

/* proc */
scenes['proc/ライブ入力の処理'] = () => {
  const fs = 8000,
    x = audio(opt(), fs, 6, at(12, 4, 54)),
    st = procInit(),
    posts: ProcOut[] = [];
  const isRaw = (p: ProcOut): p is RawMsg => 'raw' in p;
  const log: unknown[] = [];
  const blocks = x.length / 128;
  for (let b = 0; b < blocks; b++) {
    if (b === 20) procMsg(st, fs, { f: 440 });
    if (b === 200) procMsg(st, fs, { f: 440.5 });
    if (b === 300) procMsg(st, fs, {});
    procStep(st, x.subarray(b * 128, (b + 1) * 128), fs, (b * 128) / fs, (p) => posts.push(p));
    if (b % 100 === 0) log.push({ b, ri: st.ri, skip: st.skip, m: st.m, k: st.k, c0: st.c0, f: st.e?.f ?? null });
  }
  const envs = posts.filter((p): p is EnvMsg => !isRaw(p)),
    raws = posts.filter(isRaw),
    cat = (k: 'a' | 'p') => Float32Array.from(envs.flatMap((e) => Array.from(e[k])));
  return {
    RAW_N,
    経過: log,
    env投稿: {
      回数: envs.length,
      k0: envs.map((e) => e.k0),
      長さ: envs.map((e) => e.a.length),
      c0: envs[0]?.c0,
      lag: envs[0]?.lag,
      a: cat('a'),
      p: cat('p'),
    },
    raw投稿: raws.map((r) => ({ fs: r.fs, raw: r.raw })),
  };
};

/* flags */
scenes['flags/フラグの枠'] = () => {
  const cases: [string, Res][] = MINUTES.map(([n, ms, o]) => [n, evalFrame(encode(jst(ms), o), null)]);
  const bad = evalFrame(
    (() => {
      const c: (Sym | null)[] = encode(jst(at(12, 4)), opt());
      c[2] = '?';
      c[37] = c[37] === '1' ? '0' : '1';
      c[19] = '1';
      return c;
    })(),
    null,
  );
  cases.push(['誤りあり', bad], ['全部未受信', evalFrame(Array(60).fill(null), null)]);
  return Object.fromEntries(
    cases.map(([n, r]) => [n, { 枠: FLAGS.map(([b, k, f]) => [b, k, ...f(r)]), 年: yNote(r) }]),
  );
};

/* math */
scenes['math/一般の式'] = () => ({
  EQG: Object.fromEntries(Object.entries(EQG).map(([k, v]) => [k, str(v)])),
  EQS: str(EQS),
});
scenes['math/符号を代入した式'] = () => {
  const out: Record<string, unknown> = {};
  for (const [name, ms, o] of MINUTES.slice(0, 3)) {
    const c = encode(jst(ms), o),
      r = evalFrame(c, null);
    out[name] = str(substHtml(c, r));
  }
  const c: (Sym | null)[] = encode(jst(at(12, 4)), opt());
  c[2] = '?';
  c.fill(null, 30, 40);
  out['読めない・未受信'] = str(substHtml(c, evalFrame(c, null)));
  return out;
};

export default scenes;
