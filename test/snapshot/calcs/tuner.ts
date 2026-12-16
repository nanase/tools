/**
 * tuner の計算の固定。mpm（NSDF・部分音の位相詰め・音高の検出）、notes（音番号と周波数・音名・弦の選び方・楽器の表）、
 * tracker（窓の長さ・音高の候補・高域通過・出だし・追跡・1€ フィルタ）、view（メータの目盛りと針・ストロボの縞と復調）。
 * 信号は決まった式で作った正弦波と倍音、種つきの雑音。標本化周波数は 8 kHz。
 * 対象外は params・client（入力欄と画面）
 */
import { mulberry32 } from '../../../src/lib/num/rng';
import { mpm, nsdf, partial } from '../../../src/tools/tuner/mpm';
import {
  centsOf,
  hzOf,
  INSTRUMENTS,
  instrumentOf,
  midiOf,
  type NameOpts,
  type Naming,
  nearestNote,
  nearestString,
  noteLabel,
  noteText,
} from '../../../src/tools/tuner/notes';
import {
  type Est,
  estimate,
  HighPass,
  mpmWin,
  OneEuro,
  Onset,
  refWin,
  Tracker,
  type TrackOpts,
} from '../../../src/tools/tuner/tracker';
import {
  bandHz,
  bandPeriod,
  bandY,
  blur,
  meterTicks,
  meterX,
  needleX,
  STROBE_TAU,
  Strobe,
  stripes,
  zoneSpan,
} from '../../../src/tools/tuner/view';
import { type Scenes, str } from '../support';

const FS = 8000;
const row = (...v: (number | string | boolean | null)[]) =>
  v.map((x) => (typeof x === 'number' ? Number(x.toPrecision(7)) : String(x))).join(' ');

/** f [Hz] の基音と倍音（振幅 amps）の和。ph は位相 */
const tone = (f: number, n: number, amps: readonly number[] = [1], ph = 0, fs = FS): Float64Array => {
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++)
    for (let h = 0; h < amps.length; h++) x[i] += amps[h] * Math.sin((2 * Math.PI * f * (h + 1) * i) / fs + ph + h);
  return x;
};
const noise = (n: number, seed: number, a = 0.3): Float64Array => {
  const r = mulberry32(seed);
  return Float64Array.from({ length: n }, () => (r() - 0.5) * 2 * a);
};
const OPT = { fs: FS, fmin: 60, fmax: 1500 };
const pitchRow = (p: { f: number; clarity: number } | null) => (p ? row(p.f, p.clarity) : 'null');

const scenes: Scenes = {};

/* mpm */
scenes['mpm/nsdf'] = () => {
  const out = new Float64Array(200);
  nsdf(tone(220, 1024), 199, out);
  const zero = new Float64Array(50).fill(7);
  nsdf(new Float64Array(512), 49, zero);
  const small = new Float64Array(12);
  nsdf(Float64Array.of(1, -1, 1, -1, 1, -1, 1, -1), 11, small);
  const nz = new Float64Array(100);
  nsdf(noise(600, 3), 99, nz);
  return { sine: out, silent: zero, alt: Array.from(small), noise: nz, peak: [out[0], out[36], out[72], out[18]] };
};
scenes['mpm/部分音'] = () => {
  const x = tone(220, 2048, [1, 0.5, 0.25]);
  const detuned = tone(223, 2048, [1, 0.5, 0.25]);
  return {
    exact: [1, 2, 3, 4].map((h) => partial(x, 220, h, FS)),
    detuned: [1, 2, 3].map((h) => partial(detuned, 220, h, FS)),
    low: partial(tone(110, 2048, [1]), 220, 1, FS),
    silent: partial(new Float64Array(1024), 220, 1, FS),
    short: partial(tone(220, 64), 220, 1, FS),
  };
};
scenes['mpm/音高'] = () => {
  const out: Record<string, string> = {};
  for (const f of [65.4, 82.4, 110, 196, 329.6, 440, 987.8]) out[`正弦 ${f}`] = pitchRow(mpm(tone(f, 2048), OPT));
  out['倍音あり 110'] = pitchRow(mpm(tone(110, 2048, [1, 0.8, 0.6, 0.4]), OPT));
  out['基音が弱い 110'] = pitchRow(mpm(tone(110, 2048, [0.1, 1, 0.5]), OPT));
  out['基音が弱い k 0.5'] = pitchRow(mpm(tone(110, 2048, [0.1, 1, 0.5]), { ...OPT, k: 0.5 }));
  out.雑音 = pitchRow(mpm(noise(2048, 1), OPT));
  out.無音 = pitchRow(mpm(new Float64Array(2048), OPT));
  out.雑音まじり = pitchRow(
    mpm(
      tone(196, 2048).map((v, i) => v + noise(2048, 2, 0.2)[i]),
      OPT,
    ),
  );
  out.範囲の外 = pitchRow(mpm(tone(30, 2048), OPT));
  out.範囲が逆 = pitchRow(mpm(tone(220, 2048), { fs: FS, fmin: 800, fmax: 100 }));
  out.短い窓 = pitchRow(mpm(tone(220, 64), OPT));
  out.直流まじり = pitchRow(
    mpm(
      tone(220, 2048).map((v) => v + 3),
      OPT,
    ),
  );
  return out;
};

/* notes */
scenes['notes/音番号と周波数'] = () => ({
  midi: [27.5, 55, 261.6256, 440, 442, 880, 8372, 1].map((f) => midiOf(f, 440)),
  midi442: [440, 442, 261.6256].map((f) => midiOf(f, 442)),
  hz: [0, 21, 60, 69, 81, 108, 127].map((n) => hzOf(n, 440)),
  hzDev: [0, 5, -5, 50, -50].map((c) => hzOf(69, 440, c)),
  hz415: hzOf(69, 415),
  cents: [
    [440, 440],
    [466.1638, 440],
    [415.3047, 440],
    [442, 440],
    [880, 440],
    [220, 440],
  ].map(([f, r]) => centsOf(f, r)),
});
scenes['notes/最も近い音と弦'] = () => ({
  note: [
    [60.1, null],
    [60.6, 60],
    [60.7, 60],
    [60.65, 60],
    [60.66, 60],
    [60.6, null],
    [-0.4, null],
    [61.5, 60],
    [59.5, 60],
  ].map(([n, p]) => nearestNote(n as number, p as number | null)),
  noteHyst: [0, 0.5, 1].map((h) => nearestNote(60.7, 60, h)),
  string: [
    [40, 0],
    [42.4, 0],
    [42.6, 0],
    [42.6, 1],
    [47.5, 2],
    [64, 5],
    [70, 5],
    [30, 3],
    [50, -1],
    [50, 9],
  ].map(([n, prev]) => nearestString(n, [40, 45, 50, 55, 59, 64], prev)),
  stringHyst: [0, 0.3, 1].map((h) => nearestString(48, [40, 45, 50], 1, h)),
  ukulele: [60, 66, 69, 64.4].map((n) => nearestString(n, [67, 60, 64, 69], -1)),
});
scenes['notes/音名'] = () => {
  const out: Record<string, string[]> = {};
  const names: Naming[] = ['en', 'de', 'do', 'ja'];
  for (const nm of names)
    for (const flat of [false, true])
      for (const c3 of [false, true]) {
        const o: NameOpts = { nm, flat, c3 };
        out[`${nm}${flat ? ' ♭' : ' ♯'}${c3 ? ' C3' : ''}`] = [0, 21, 60, 61, 69, 70, 71, 108, 127, -1].map((n) =>
          noteText(n, o),
        );
      }
  return {
    out,
    label: [60, 69].map((n) => noteLabel(n, { nm: 'ja', flat: false, c3: false })),
    labelEn: noteLabel(61, { nm: 'en', flat: true, c3: true }),
    labelLow: [
      noteLabel(-30, { nm: 'ja', flat: false, c3: false }),
      noteLabel(200, { nm: 'ja', flat: false, c3: false }),
    ],
  };
};
scenes['notes/楽器と調弦'] = () => ({
  list: INSTRUMENTS.map((i) =>
    row(i.v, i.name, i.numbered, i.tunings.map((t) => `${t.v}:${t.notes.join(',')}`).join(' | ')),
  ),
  found: ['guitar', 'banjo', 'contrabass', 'piano', ''].map((v) => instrumentOf(v)?.name ?? null),
});

/* tracker */
scenes['tracker/窓の長さ'] = () => ({
  mpmWin: [
    [8000, 80],
    [8000, 400],
    [44100, 40],
    [44100, 400],
    [48000, 27.5],
    [16000, 1000],
  ].map(([fs, f]) => mpmWin(fs, f)),
  refWin: [
    [8000, 82],
    [8000, 440],
    [44100, 82],
    [44100, 1000],
    [48000, 27.5],
  ].map(([fs, f]) => refWin(fs, f)),
});
const EOPT = { fs: FS, fmin: 70, fmax: 1200, maxW: 16384 };
const estRow = (e: Est | null) =>
  e
    ? row(
        e.f,
        e.clarity,
        e.ready,
        e.w ?? '-',
        e.ps ? e.ps.map((p) => `${p.f.toFixed(3)}/${p.a.toFixed(3)}`).join(',') : '-',
      )
    : 'null';
scenes['tracker/音高の候補'] = () => {
  const out: Record<string, string> = {};
  for (const f of [82.4, 110, 196, 329.6, 659.3])
    out[`正弦 ${f}`] = estRow(estimate(tone(f, 8192, [1, 0.5, 0.3]), 8192, EOPT));
  out['基音が弱い 110'] = estRow(estimate(tone(110, 8192, [0.15, 1, 0.5]), 8192, EOPT));
  out['基音が弱い 110 追っている'] = estRow(estimate(tone(110, 8192, [0.15, 1, 0.5]), 8192, EOPT, 0, 110));
  out['奇数倍あり 110'] = estRow(
    estimate(
      tone(220, 8192, [1, 0.3]).map((v, i) => v + 0.5 * Math.sin((2 * Math.PI * 110 * i) / FS)),
      8192,
      EOPT,
    ),
  );
  out['詰められない 窓'] = estRow(estimate(tone(82.4, 8192, [1, 0.5]), 8192, { ...EOPT, maxW: 1024 }));
  out.出だしから短い = estRow(estimate(tone(110, 8192, [1, 0.5]), 8192, EOPT, 6000));
  out['出だしから短い 高い'] = estRow(estimate(tone(440, 8192, [1, 0.5]), 8192, EOPT, 5900));
  out.出だしの後が足りない = estRow(estimate(tone(110, 8192), 8192, EOPT, 8000));
  out.無音 = estRow(estimate(new Float64Array(8192), 8192, EOPT));
  out.雑音 = estRow(estimate(noise(8192, 4), 8192, EOPT));
  out.途中まで = estRow(estimate(tone(196, 8192, [1, 0.4]), 5000, EOPT));
  out['k 小さい'] = estRow(estimate(tone(196, 8192, [0.3, 1]), 8192, { ...EOPT, k: 0.7 }));
  return out;
};
scenes['tracker/高域通過'] = () => {
  const x = tone(220, 2000).map((v) => v + 5);
  const hp = new HighPass(FS);
  hp.process(x);
  const y = tone(220, 600).map((v) => v + 2);
  const h2 = new HighPass(FS, 100);
  h2.process(y, 100, 300);
  const z = new Float32Array(300).fill(1);
  new HighPass(FS, 50).process(z);
  return {
    tail: [x.slice(-3), x.slice(1000, 1003)].map((a) => Array.from(a)),
    mean: [x.slice(1000).reduce((a, b) => a + b, 0) / 1000],
    part: [Array.from(y.slice(98, 102)), Array.from(y.slice(398, 402))],
    step: [z[0], z[1], z[10], z[100], z[299]],
    sha: str(
      Array.from(x)
        .map((v) => v.toFixed(5))
        .join(','),
    ),
  };
};
scenes['tracker/出だし'] = () => {
  const o = new Onset(FS);
  const log: string[] = [];
  const x = new Float64Array(FS);
  x.set(tone(220, 4000, [0.5]), 3000);
  for (let i = 0; i < 8; i++) {
    o.push(x, i * 1000, 1000);
    log.push(row(o.since, o.ago));
  }
  const q = new Onset(FS, 0.01, 0);
  q.push(tone(220, 800, [0.05]));
  const r = new Onset(FS, 1e-6, 0.01);
  r.push(noise(2000, 5, 0.001));
  r.push(noise(2000, 6, 0.2));
  r.push(x, 2000, 0);
  return { log, loud: [q.since, q.ago], quiet: [r.since, r.ago] };
};
const TOPT = (o: Partial<TrackOpts> = {}): TrackOpts => ({
  a4: 440,
  strs: null,
  fix: -1,
  dev: null,
  minClarity: 0.8,
  ...o,
});
const est = (f: number, clarity = 0.95, o: Partial<Est> = {}): Est => ({ f, clarity, ps: null, ready: true, ...o });
const withPs = (f: number, amps: number[]): Est =>
  est(f, 0.95, { ps: amps.map((a, i) => ({ f: f * (i + 1) * 1.0005, a })) });
const rd = (r: ReturnType<Tracker['push']>) => (r ? row(r.tgt, r.si, r.f, r.ft, r.cents, r.clarity, r.h) : 'null');
scenes['tracker/追跡 クロマチック'] = () => {
  const t = new Tracker(TOPT());
  const log: string[] = [];
  const seq = [440, 441, 440.5, 442, 441, 440, 439, 438, 440, 440, 0];
  for (const f of seq) {
    log.push(
      f ? `${rd(t.push(est(f)))} | ${t.active} ${t.hint()?.toFixed(3) ?? '-'}` : `${rd(t.push(null))} | ${t.active}`,
    );
  }
  for (let i = 0; i < 9; i++) t.push(null);
  log.push(`切れた ${t.active} ${t.hint()?.toFixed(3) ?? '-'}`);
  return log;
};
scenes['tracker/追跡 弦'] = () => {
  const strs = [40, 45, 50, 55, 59, 64];
  const out: Record<string, string[]> = {};
  const run = (name: string, o: Partial<TrackOpts>, fs: number[]) => {
    const t = new Tracker(TOPT({ strs, ...o }));
    out[name] = fs.map((f) => rd(t.push(est(f))));
  };
  const seq = [82.4, 82.4, 82.4, 83, 84, 100, 110, 110, 110, 111];
  run('自動', {}, seq);
  run('固定 2', { fix: 2 }, seq);
  run('固定 範囲外', { fix: 9 }, seq);
  run('音律', { dev: [0, 14, 4, -16, -14, -2, 12, 2, -14, 0, -2, -12] }, seq);
  run('基準ピッチ 415', { a4: 415 }, seq);
  return out;
};
scenes['tracker/追跡 明瞭度と部分音'] = () => {
  const out: Record<string, string[]> = {};
  const t1 = new Tracker(TOPT());
  out.明瞭度が低い = [0.5, 0.95, 0.95, 0.95, 0.4, 0.95, 0.95, 0.95].map((c) => rd(t1.push(est(220, c))));
  const t2 = new Tracker(TOPT());
  out.未準備 = [false, false, true, true, true, true].map((ready) => rd(t2.push(est(220, 0.95, { ready }))));
  const t3 = new Tracker(TOPT());
  out.部分音 = [
    [1, 0.5, 0.3],
    [1, 0.5, 0.3],
    [1, 0.5, 0.3],
    [1, 0.5, 0.3],
    [0.05, 0.5, 0.3],
    [1, 0.5, 0.3],
  ].map((a) => rd(t3.push(withPs(220, a))));
  const t4 = new Tracker(TOPT());
  out.基音が弱い = [
    [0.05, 1, 0.5],
    [0.05, 1, 0.5],
    [0.05, 1, 0.5],
    [0.05, 1, 0.5],
  ].map((a) => rd(t4.push(withPs(110, a))));
  const t5 = new Tracker(TOPT());
  out.オクターブの跳び = [220, 220, 220, 440, 440, 110, 220, 330, 220].map((f) => rd(t5.push(est(f))));
  const t6 = new Tracker(TOPT());
  for (const f of [220, 220, 220, 220]) t6.push(est(f));
  t6.reset();
  const kept = t6.hint();
  t6.reset(true);
  out.忘れる = [String(kept), String(t6.hint()), String(t6.active), rd(t6.push(est(233)))];
  return out;
};
scenes['tracker/1€ フィルタ'] = () => {
  const f = new OneEuro(1, 0.05, 1);
  const log: number[] = [];
  for (const v of [0, 0, 0, 10, 10, 10, 10, 10, 0, 0]) log.push(f.step(v, 0.016));
  const g = new OneEuro(0.5, 5);
  const fast: number[] = [];
  for (let i = 0; i < 10; i++) fast.push(g.step(i * 5, 0.016));
  const h = new OneEuro(1);
  h.reset(7);
  return { log, fast, start: new OneEuro(1).step(3, 0.016), dt0: [h.step(9, 0), h.step(9, -1), h.step(9, 0.016)] };
};

/* view */
scenes['view/メータ'] = () => ({
  x: [
    [-13.7, 50],
    [15.6, 20],
  ].map(([c, s]) => meterX(c, s)),
  ticks: [50, 20].map((s) => meterTicks(s)),
  zone: [
    [3, 50],
    [10, 50],
    [1, 20],
    [100, 20],
  ].map(([t, s]) => zoneSpan(t, s)),
  needle: [
    [0, 50],
    [10, 50],
    [-25, 50],
    [49, 50],
    [-80, 50],
    [5, 20],
    [30, 20],
  ].map(([c, s]) => needleX(c, s)),
});
scenes['view/ストロボの縞'] = () => ({
  band: [0, 1, 2, 3].map((o) => row(bandY(o), bandPeriod(o))),
  stripes: [
    [0, 0],
    [0, 0.5],
    [1, 0.25],
    [2, -0.25],
    [3, 1.75],
  ].map(([o, ph]) => stripes(o, ph)),
  hz: [0, 9, 11].flatMap((p) => [0, 3].map((o) => bandHz(p, o, 440, null))),
  hzDev: [0, 4, 9].map((p) => bandHz(p, 1, 440, [0, 14, 4, -16, -14, -2, 12, 2, -14, 0, -2, -12])),
  hz415: bandHz(9, 1, 415, null),
  blur: [0, 1, 1.5, 3, 7.5, 9, -3].map(blur),
  tau: STROBE_TAU,
});
const topBands = (s: Strobe, n = 3) =>
  Array.from(s.c, (c, i) => ({ c, i, ph: s.ph[i] }))
    .sort((a, b) => b.c - a.c || a.i - b.i)
    .slice(0, n)
    .map((b) => row(b.i, b.c, b.ph));
scenes['view/ストロボの復調'] = () => {
  const out: Record<string, unknown> = {};
  const run = (name: string, f: number, seconds: number, spd: 'hz' | 'cent' = 'hz', amps = [1]) => {
    const s = new Strobe();
    s.tune(440, null, spd);
    const x = tone(f, FS * seconds, amps);
    const log: string[][] = [];
    for (let k = 0; k < 4; k++) {
      s.feed(x, (k * x.length) / 4, ((k + 1) * x.length) / 4, (k * x.length) / 4, FS);
      s.frame(0.016);
      log.push(topBands(s, 2));
    }
    out[name] = log;
  };
  run('A3 ちょうど', 220, 0.4);
  run('A3 少し高い', 221, 0.4);
  run('A3 少し高い セント', 221, 0.4, 'cent');
  run('A3 倍音あり', 220, 0.4, 'hz', [1, 0.5, 0.25]);
  run('C4', 261.63, 0.4);
  run('静か', 220, 0.4, 'hz', [0.00005]);
  return out;
};
scenes['view/ストロボの停止と音律'] = () => {
  const s = new Strobe();
  const dev = [0, 14, 4, -16, -14, -2, 12, 2, -14, 0, -2, -12];
  s.tune(440, dev, 'hz');
  const x = tone(bandHz(4, 1, 440, dev), 3200);
  s.feed(x, 0, 3200, 0, FS);
  s.frame(0.016);
  const on = topBands(s, 2);
  s.frame(0.5);
  const later = topBands(s, 2);
  s.feed(x, 0, 0, 3200, FS);
  s.frame(0);
  const empty = topBands(s, 1);
  s.feed(x, 0, 3200, 3200, FS);
  s.reset();
  s.frame(0.016);
  const reset = topBands(s, 1);
  return { on, later, empty, reset, sum: Array.from(s.c).reduce((a, b) => a + b, 0) };
};

export default scenes;
