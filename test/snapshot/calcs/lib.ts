/**
 * lib の計算の固定: air・astro（時刻・座標・章動・出没・探索・太陽・長期の極）・big-o・brdf・colorcode・date-picker-core・eseries・format・
 * imgfmt/crc32・logo・midi（メッセージの解釈と曲線）・midi-file・parse・planet（暦・現象・図・衛星表・見え方）・
 * planet/page（書式・衝・衛星の状態・夜）・reverb・smf・tempo。
 * 場面の名前は <モジュール>/<何を見るか>。
 * 対象外: cards（図柄の描画）・dom・gesture・gl-program・pause・repeat・reset・scope・store・transport（DOM と状態）・
 * param-core・param-def（入力の定義の固定が見る）・planet/render（WebGL）・
 * planet/page の all-moons・band・clock・main-view・orbit-top・season・wiggle（DOM と描画）
 */
import { readFileSync } from 'node:fs';
import { observerXYZ } from '../../../src/lib/astro/earth';
import { deg360, eclToEqu, gast, nutation, posAngle, precNut, rev } from '../../../src/lib/astro/frame';
import { ltpPole } from '../../../src/lib/astro/ltp';
import { altAz, eastward, refraction, riseTransitSet, site } from '../../../src/lib/astro/observer';
import { bisect, golden } from '../../../src/lib/astro/solve';
import { earthHelio, sunEcl } from '../../../src/lib/astro/sun';
import { calToJd, dateOfJd, deltaT, deltaTEM, deltaTSigma, jdOfDate, jdToCal } from '../../../src/lib/astro/time';
import { angle, cross, dot, len, mul, sub, unit, type Vec3 } from '../../../src/lib/astro/vec';
import {
  AirFilter,
  absorption,
  airPole,
  airPoleDb,
  exactMid,
  relax,
  soundSpeed,
  vapour,
} from '../../../src/lib/audio/air';
import { acoustics, Reverb, ROOMS, reverbSpec, roomOf, shelf } from '../../../src/lib/audio/reverb';
import {
  dGGX,
  f0FromNk,
  fDielectric,
  fSchlick,
  g1Smith,
  g2Smith,
  glass,
  lambdaSmith,
  light,
  lum,
  METAL_NK,
  metal,
  norm3,
  pdfVndfRefl,
  sampleCos,
  sampleVndf,
  surface,
  surfEval,
  surfF0,
  surfPdf,
  surfPSpec,
} from '../../../src/lib/gfx/brdf';
import { crc32, crc32Update } from '../../../src/lib/imgfmt/crc32';
import { logMap, parseMidi, pedalOn, touchOf } from '../../../src/lib/music/midi';
import {
  fitRatio,
  fold,
  meterOf,
  octaveShift,
  partsOf,
  pickSingle,
  shiftLabel,
} from '../../../src/lib/music/midi-file';
import { barStarts, parseSmf } from '../../../src/lib/music/smf';
import { TempoMap } from '../../../src/lib/music/tempo';
import {
  BAND_GRADIENTS,
  COLOR_KEYS,
  COLORS,
  cssOf,
  DIGIT_KEYS,
  decode,
  encode,
  MULT_KEYS,
  multKey,
  TC_KEYS,
  TOL_KEYS,
} from '../../../src/lib/num/colorcode';
import {
  eList,
  inSeries,
  linList,
  nearIdx,
  nextOf,
  pow2List,
  prevOf,
  SERIES,
  same,
} from '../../../src/lib/num/eseries';
import { fmt, fmtR, minus, mqty, parts, plain, ro } from '../../../src/lib/num/format';
import { parse, type Unit } from '../../../src/lib/num/parse';
import { mulberry32 } from '../../../src/lib/num/rng';
import { wavePath } from '../../../src/lib/page/logo';
import { GM_JUP, INNER, innerPos, JUPITER_MODEL, MOONS } from '../../../src/lib/planet/bodies/jupiter/model';
import { cmFromNodeOfDate, Ephem, graphic, planetState, subPoint, toBody } from '../../../src/lib/planet/ephem';
import {
  findMutual,
  findPhen,
  limb,
  overlap,
  pairFlux,
  planetShadow,
  skyOffset,
  sunHidden,
  toEarth,
} from '../../../src/lib/planet/events';
import {
  bandAxisY,
  bandRowY,
  lightCurve,
  orbitTop,
  season,
  seasonXY,
  timeBand,
  wiggle,
  wiggleTime,
} from '../../../src/lib/planet/figs';
import { type MoonTable, tableEnd, tablePos } from '../../../src/lib/planet/moons';
import { dms, minus as minusAll, wrap, wrap180 } from '../../../src/lib/planet/page/format';
import { opposition } from '../../../src/lib/planet/page/keys';
import { moonLooks, moonState } from '../../../src/lib/planet/page/moon-state';
import { Nights, visibleAt } from '../../../src/lib/planet/page/night';
import {
  basis,
  edgeDir,
  facing,
  planetUniforms,
  screenAngle,
  screenOf,
  shadowPoint,
} from '../../../src/lib/planet/view';
import { bigO } from '../../../src/lib/ui/big-o';
import {
  addMonths,
  type DateTime,
  dateTimeToJd,
  lastDay,
  monthCells,
  secOfDay,
  setField,
  stepField,
  toDateTime,
} from '../../../src/lib/ui/date-picker-core';
import { smfBytes } from '../../smf-bytes';
import type { Scenes } from '../support';

const D = Math.PI / 180;
const V = (a: number, b: number, c: number): Vec3 => [a, b, c];
const TOKYO = { lat: 35.6895, lon: 139.6917, h: 0 };
/** 見る日時（UT） */
const JDS = [
  calToJd(2000, 1, 1.5),
  calToJd(2026, 6, 21.25),
  calToJd(2026, 12, 4.8194),
  calToJd(1900, 3, 1),
  calToJd(2200, 9, 9),
];

const SMF = smfBytes(1, 480, [
  [
    [0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20],
    [0, 0xff, 0x58, 4, 3, 2, 24, 8],
    [960, 0xff, 0x51, 3, 0x03, 0xd0, 0x90],
  ],
  [
    [0, 0xc1, 40],
    [0, 0x91, 60, 100],
    [480, 60, 0],
    [0, 0x91, 64, 90],
    [240, 0xb1, 64, 127],
    [0, 0xe1, 0, 0x60],
    [240, 64, 0],
    [0, 0x92, 36, 80],
    [960, 36, 0],
  ],
  [
    [0, 0xff, 0x03, 4, 0x4c, 0x65, 0x61, 0x64],
    [0, 0x99, 38, 110],
    [120, 38, 0],
  ],
]);

/** 単位ごとの入力。共通の書き方に、その単位に付く書き方を足す */
const PARSE_COMMON = [
  '4.7k',
  '4k7',
  '4R7',
  '0.1u',
  '100n',
  '1e3',
  '1meg',
  '１２３',
  'abc',
  '',
  '-3',
  '12.5.3',
  '1_000',
  ' 2.2 M ',
];
const PARSE_UNITS: [Unit, string[]][] = [
  ['', []],
  ['Ω', ['4.7 kΩ', '2.2MΩ', '10ohm']],
  ['F', ['2.2µF', '100nF', '4u7F']],
  ['H', ['10mH', '1.5uH']],
  ['V', ['3V3', '5v0', '12V', '−3.3V']],
  ['A', ['500mA', '2A']],
  ['W', ['0.25W', '1/4W']],
  ['Hz', ['1.5kHz', '440 hz', '20Hz']],
  ['s', ['10ms', '1.5s', '2µs']],
  ['dB', ['−6dB', '3 dB', '-12.5dB']],
  ['%', ['50%', '12.5 %']],
  ['m', ['10m', '3.4 m', '2cm']],
  ['mm', ['0.5mm', '8mil', '2mils', '1.6 mm']],
  ['µm', ['35µm', '35um', '18 μm']],
  ['kg', ['0.23kg', '230g']],
  ['N·s/m', ['5.4 N·s/m', '5.4Ns/m', '5.4 N⋅s/m']],
  ['m/s²', ['9.8 m/s²', '9.8m/s^2', '9.8 m/s2']],
  ['rad/s', ['100 rad/s', '10 rad/(s)']],
  ['rpm', ['3000rpm', '1.5k rpm']],
  ['km/h', ['60km/h', '60 km/h']],
  ['°', ['45°', '−90°']],
  ['°C', ['25°C', '−10 °C']],
  ['K', ['300K']],
  ['ms', ['20ms', '0.5 ms']],
  ['nm', ['550nm', '0.55µm']],
  ['lx', ['100lx']],
  ['bit', ['16bit', '24 bit']],
];

const moonTable = (): MoonTable =>
  JSON.parse(readFileSync(new URL('../../../public/jupiter/moons.json', import.meta.url), 'utf8'));
const M = JUPITER_MODEL;
const eph = (): Ephem => new Ephem(M);
const T0 = calToJd(2026, 12, 4.5);

const scenes: Scenes = {
  /* ---------- air ---------- */
  'air/音速・水蒸気・緩和・吸収': () => ({
    c: [-10, 0, 20, 35].map(soundSpeed),
    vap: [
      { t: 20, rh: 50 },
      { t: 0, rh: 100 },
      { t: 35, rh: 10 },
    ].map(vapour),
    relax: [
      { t: 20, rh: 50 },
      { t: 5, rh: 80 },
    ].map(relax),
    abs: [125, 1000, 4000, 16000].map((f) => [absorption(f), absorption(f, { t: 5, rh: 90 })]),
    mid: [100, 1000, 1250, 3150, 12500].map(exactMid),
  }),
  'air/airPole airPoleDb': () =>
    [0, 10, 100, 1000].map((r) => ({ r, p: airPole(r, 48000), db: airPoleDb(airPole(r, 48000), 8000, 48000) })),
  'air/AirFilter': () => {
    const f = new AirFilter(),
      out: number[] = [];
    f.p = 0.4;
    for (let i = 0; i < 40; i++) {
      if (i === 20) f.p = 0.7;
      out.push(f.step(i % 8 === 0 ? 1 : 0));
    }
    const a = out.slice();
    f.reset();
    return { a, after: f.step(1) };
  },

  /* ---------- astro ---------- */
  'astro/time': () => ({
    cal: JDS.map((jd) => ({
      jd,
      cal: jdToCal(jd),
      back: calToJd(jdToCal(jd).year, jdToCal(jd).month, jdToCal(jd).day),
    })),
    date: JDS.map((jd) => dateOfJd(jd).toISOString()),
    jd: [new Date(Date.UTC(2026, 11, 6, 3)), new Date(0)].map(jdOfDate),
    dt: [-500, 0, 1700, 1900, 1950, 2000, 2026, 2100, 2500].map((y) => [deltaTEM(y), deltaTSigma(y)]),
    deltaT: JDS.map(deltaT),
  }),
  'astro/vec': () => {
    const a = V(1, 2, 3),
      b = V(-4, 0.5, 2);
    return {
      dot: dot(a, b),
      cross: cross(a, b),
      sub: sub(a, b),
      len: len(a),
      unit: [unit(a), unit(V(0, 0, 0))],
      angle: angle(a, b),
      mul: mul([0, 1, 0, -1, 0, 0, 0, 0, 1], a),
    };
  },
  'astro/frame': () =>
    JDS.map((jd) => {
      const t = (jd - 2451545) / 36525,
        n = nutation(t);
      return {
        t,
        n,
        gast: gast(jd, n),
        equ: eclToEqu({ lon: 1.2, lat: 0.1, dist: 1.5e8 }, n),
        prec: precNut(t, n),
        angles: [rev(-1), rev(7), deg360(-1), deg360(7)],
      };
    }),
  'astro/frame posAngle': () => [posAngle(V(1, 0, 0), V(0, 0, 1)), posAngle(unit(V(1, 1, 0.2)), V(0, 0, 1))],
  'astro/earth': () => ({
    xyz: [observerXYZ(0, 0), observerXYZ(35.7 * D, 0, 100), observerXYZ(-89 * D, 1, 3000)],
  }),
  'astro/ltp': () => [-4000, 0, 2000, 2026, 6000].map(ltpPole),
  'astro/sun': () =>
    JDS.map((jd) => ({ h: earthHelio((jd - 2451545) / 36525 / 10), e: sunEcl((jd - 2451545) / 36525) })),
  'astro/observer': () => {
    const jd = JDS[2],
      n = nutation((jd - 2451545) / 36525),
      st = site(jd, n, TOKYO),
      u = unit(V(0.3, -0.5, 0.8));
    return {
      st,
      altAz: altAz(u, st.zenith),
      east: eastward(u, st.zenith),
      refr: [-2, -0.5, 0, 5, 30, 89].map(refraction),
      rts: riseTransitSet(jd - 0.5, (t) => [
        Math.sin((t - jd + 0.2) * 2 * Math.PI) - 0.1,
        Math.cos((t - jd + 0.2) * 2 * Math.PI),
      ]),
      none: riseTransitSet(jd, () => [-1, -1]),
    };
  },
  'astro/solve': () => ({
    bis: [bisect((x) => x * x - 2, 0, 2), bisect((x) => x - 0.3, 0, 1, 10)],
    gold: [golden((x) => (x - 1.3) ** 2, 0, 4), golden((x) => Math.cos(x), 0, 6.28, 20)],
  }),

  /* ---------- big-o・colorcode・eseries・format・parse・logo・crc32 ---------- */
  'big-o/bigO': () => ['O(n log n)', 'O(n²)*', 'n の 2 乗', 'O(1)', 'Θ(log n)', ''].map(bigO),
  'colorcode/表': () => ({
    COLOR_KEYS,
    DIGIT_KEYS,
    MULT_KEYS,
    TOL_KEYS,
    TC_KEYS,
    css: COLOR_KEYS.map(cssOf),
    COLORS,
    mult: [-3, -2, 0, 3, 9, 11].map((m) => multKey(m) ?? null),
    BAND_GRADIENTS,
  }),
  'colorcode/encode decode': () => ({
    enc: [
      [4700, 2],
      [4700, 3],
      [0.1, 2],
      [1e9, 3],
      [12345, 3],
      [0, 2],
      [-5, 2],
      [22, 2],
    ].map(([v, n]) => [v, n, encode(v, n)]),
    dec: [
      [[4, 7], 2],
      [[1, 0, 0], 1],
      [[2, 2], -2],
    ].map(([d, m]) => decode(d as number[], m as number)),
  }),
  'eseries/表と検索': () => ({
    lists: SERIES.map((n) => eList(n, 1, 1000)),
    in: [
      [12, 4.7],
      [12, 4.8],
      [24, 5.1],
      [96, 4.99],
      [1, 100],
    ].map(([n, v]) => inSeries(n as 12, v)),
    lin: linList(0, 1, 0.25),
    pow: pow2List(0, 8),
    same: [same(1, 1 + 1e-12), same(1, 1.1)],
    near: [nearIdx([1, 2, 4, 8], 3, true), nearIdx([1, 2, 4, 8], 3, false), nearIdx([1, 2, 4, 8], 100, true)],
    nextprev: [nextOf([1, 2, 4], 2), nextOf([1, 2, 4], 4), prevOf([1, 2, 4], 2), prevOf([1, 2, 4], 1)],
  }),
  'format/表記': () => ({
    parts: [
      [4700, 'Ω'],
      [0.00047, 'F'],
      [1e-12, 'F'],
      [123456789, 'Hz'],
      [0, 'V'],
      [-2.5e-3, 'A'],
    ].map(([v, u]) => parts(v as number, u as string)),
    keep: parts(1.5, 'V', 4, true),
    fmt: [1234.5678, 0.0001234, -42, 1e7].map((v) => [
      fmt(v, 'Ω'),
      fmt(v, 'F', 2),
      fmtR(v, 'Hz'),
      ro(v, 'W', 3),
      plain(v),
      mqty(v, 'm', true),
    ]),
    minus: ['-3', '3-4'].map(minus),
  }),
  'parse/読み取り': () =>
    Object.fromEntries(
      PARSE_UNITS.map(([u, extra]) => [
        u || 'なし',
        [...(u === '' || u === 'Ω' ? PARSE_COMMON : PARSE_COMMON.slice(0, 2).concat(['abc', '-3'])), ...extra].map(
          (t) => `${t} → ${parse(t, u)} / ${parse(t, u, true)}`,
        ),
      ]),
    ),
  'logo/wavePath': () => [0.5, 1, 2].map(wavePath),
  'imgfmt/crc32': () => {
    const b = Uint8Array.from({ length: 200 }, (_, i) => (i * 7 + 3) & 255);
    return {
      all: crc32(b),
      part: crc32(b, 10, 50),
      upd: crc32Update(0xffffffff, b, 0, 20),
      empty: crc32(new Uint8Array(0)),
    };
  },

  /* ---------- date-picker-core ---------- */
  'date-picker-core/日時の操作': () => {
    const v: DateTime = { year: 2026, month: 12, day: 6, hour: 12, minute: 30, second: 0 };
    return {
      last: [
        [2026, 2],
        [2024, 2],
        [1900, 2],
        [2000, 2],
        [2026, 12],
      ].map(([y, m]) => lastDay(y, m)),
      add: [-12, -1, 1, 3, 14].map((n) => addMonths({ ...v, day: 31 }, n)),
      set: (['year', 'month', 'day', 'hour', 'minute'] as const).map((k) => [setField(v, k, 0), setField(v, k, 99)]),
      step: (['year', 'month', 'day', 'hour', 'minute'] as const).map((k) => [
        stepField(v, k, 1),
        stepField(v, k, -400),
      ]),
      cells: monthCells(2026, 12).map((c) => c),
      sec: [0, 12.5, 23.999].map(secOfDay),
      dt: toDateTime({ year: 2026, month: 12, day: 6, hour: 13.25 }),
      jd: [dateTimeToJd(v, 9), dateTimeToJd(v, 0)],
    };
  },

  /* ---------- brdf ---------- */
  'brdf/材質': () => ({
    s: surface([0.8, 0.2, 0.1], { rough: 0.3 }),
    m: [metal([0.9, 0.8, 0.5], 0.2), glass(), glass(1.8, [0.9, 1, 0.9]), light([2, 2, 1.8])],
    f0: [f0FromNk(1.5, 0), f0FromNk(0.2, 3.5)],
    nk: METAL_NK,
  }),
  'brdf/式': () => {
    const n = [0.1, 0.5, 0.9, 1];
    return {
      lum: lum([0.2, 0.5, 0.9]),
      norm: norm3([3, 4, 12]),
      fs: n.map((c) => fSchlick([0.04, 0.04, 0.04], c)),
      fd: n.map((c) => fDielectric(c, 1.5)),
      d: n.map((x) => dGGX(0.3, x)),
      l: n.map((c) => lambdaSmith(0.3, c)),
      g1: n.map((c) => g1Smith(0.3, c)),
      g2: [g2Smith(0.3, 0.5, 0.7), g2Smith(0.9, 0.1, 0.2)],
    };
  },
  'brdf/標本化と評価': () => {
    const Vv: [number, number, number] = [0.3, 0.2, 0.93],
      rng = mulberry32(5);
    const s = { base: [0.8, 0.3, 0.2] as [number, number, number], metal: 0.5, a: 0.16, spec: 0.5 };
    const L = sampleVndf(Vv, 0.4, rng(), rng());
    return {
      vndf: [sampleVndf(Vv, 0.4, 0.2, 0.7), sampleVndf(Vv, 0.1, 0.9, 0.1)],
      pdf: pdfVndfRefl(Vv, norm3([0.1, 0.1, 1]), 0.4),
      cos: [sampleCos(0.1, 0.1), sampleCos(0.8, 0.3)],
      surf: {
        f0: surfF0(s),
        pspec: [0.2, 0.9].map((c) => surfPSpec(s, c)),
        ev: surfEval(s, Vv, L),
        pdf: surfPdf(s, Vv, L),
        flat: [surfPSpec({ ...s, metal: 0, spec: 0 }, 0.5), surfEval({ ...s, metal: 0 }, Vv, [-0.3, 0.1, 0.95])],
      },
    };
  },

  /* ---------- midi ---------- */
  'midi/メッセージの解釈': () => ({
    msgs: [
      [0x90, 60, 100],
      [0x90, 60, 0],
      [0x80, 60, 64],
      [0xb0, 64, 127],
      [0xb0, 120, 0],
      [0xb0, 123, 0],
      [0xe0, 0, 0x40],
      [0xe3, 0x7f, 0x7f],
      [0xe0, 0, 0],
      [0xc2, 5],
      [0xa0, 1, 2],
      [0x91],
      [],
    ].map((m) => parseMidi(m)),
    pedal: [0, 63, 64, 127].map(pedalOn),
    touch: (['light', 'std', 'heavy'] as const).map((t) => [1, 32, 64, 127, 0, 200].map((v) => touchOf(v, t))),
    log: [0, 0.5, 1].map((x) => logMap(x, 0.5, 8)),
  }),

  /* ---------- smf・midi-file・tempo ---------- */
  'smf/parseSmf barStarts': () => {
    const s = parseSmf(SMF);
    return {
      s,
      bars: [
        barStarts([], 10),
        barStarts([{ b: 0, len: 3 }], 10),
        barStarts(
          [
            { b: 2, len: 4 },
            { b: 6, len: 2 },
          ],
          12,
        ),
        barStarts(
          [
            { b: 0, len: 4 },
            { b: 6, len: 3 },
          ],
          14,
        ),
      ],
      err: (() => {
        try {
          parseSmf(new Uint8Array([1, 2, 3]));
          return null;
        } catch (e) {
          return (e as Error).constructor.name;
        }
      })(),
    };
  },
  'midi-file/パートと移し方': () => {
    const s = parseSmf(SMF),
      p = partsOf(s),
      single = pickSingle(p, 36, 90);
    return {
      parts: p,
      single,
      shift: octaveShift(p.map((x) => ({ notes: x.notes, lo: 36, hi: 84 }))),
      fit: p.map((x) => fitRatio(x.notes, 48, 72)),
      fold: [
        [20, 36, 84],
        [60, 36, 84],
        [100, 36, 84],
        [30, 60, 62],
      ].map(([n, lo, hi]) => fold(n, lo, hi)),
      label: [-24, -12, 0, 7, 12, 36].map(shiftLabel),
      meter: [meterOf([0, 4, 8, 12]), meterOf([0, 3, 6, 10, 14]), meterOf([0])],
    };
  },
  'tempo/TempoMap': () => {
    const t = new TempoMap([
        [0, 1],
        [4, 2],
        [8, 0.5],
        [8.5, 1],
      ]),
      u = new TempoMap([]);
    return {
      tau: [-1, 0, 2, 4, 6, 8, 8.25, 20].map((b) => t.tau(b)),
      beat: [0, 2, 4, 5, 7, 20].map((x) => t.beat(x)),
      round: [0.3, 3.7, 9.9].map((b) => t.beat(t.tau(b))),
      flat: [u.tau(3), u.beat(3)],
      first: new TempoMap([
        [-2, 2],
        [1, 1],
      ]).tau(3),
    };
  },

  /* ---------- reverb ---------- */
  'reverb/部屋の値': () => ({
    rooms: ROOMS.map((r) => ({ v: r.v, ac: r.v === 'off' ? null : acoustics(r) })),
    of: ['hall', 'x'].map((v) => roomOf(v).v),
    specs: ROOMS.map((r) => [1, 5, 20].map((d) => reverbSpec(r, d))),
    shelf: [shelf(1, 0.5, 0.1, 1.5), shelf(1, 1, 0.1, 1.5), shelf(0.9, 0.2, 0.05, 2)],
  }),
  'reverb/Reverb': () => {
    const out: Record<string, unknown> = {};
    for (const v of ['studio', 'church']) {
      const r = new Reverb(24000),
        n = 4000,
        L = new Float64Array(n),
        R = new Float64Array(n),
        rng = mulberry32(3);
      r.set(reverbSpec(roomOf(v), 5));
      for (let i = 0; i < 200; i++) L[i] = R[i] = i < 2 ? 1 : (rng() - 0.5) * 0.1;
      r.process(L, R, 0, 2000);
      r.process(L, R, 2000, 2000);
      out[v] = { L, R };
    }
    const off = new Reverb(24000),
      x = new Float64Array([1, 2, 3]);
    off.set(reverbSpec(roomOf('off'), 5));
    off.process(x, x, 0, 3);
    out.off = x;
    return out;
  },

  /* ---------- planet ---------- */
  'planet/ephem planetState': () =>
    ['2015-02-06T12:00Z', '2026-12-04T19:40Z', '2045-05-05T05:00Z'].map((ts) => {
      const jd = jdOfDate(new Date(ts)),
        st = planetState(M, jd, null),
        local = planetState(M, jd, TOKYO);
      return {
        ts,
        P: st.P,
        diam: st.diam,
        mag: st.mag,
        phase: st.phase,
        illum: st.illum,
        subObs: st.subObs,
        subSun: st.subSun,
        pa: st.paAxis,
        local: { alt: local.alt, az: local.az, q: local.q, P: local.P },
        graphic: graphic(M, st.subObs.lat),
        cm: cmFromNodeOfDate(st.geo, 100, st.geo.moons[0]),
        sub: subPoint(st.geo, unit(st.P)),
        body: toBody(st.geo, V(1, 2, 3)),
        moons: st.geo.moons,
      };
    }),
  'planet/Ephem 補間': () => {
    const e = eph();
    return [T0, T0 + 0.01, T0 + 3.3].map((jd) => {
      const g = e.at(jd);
      return { jd, r: g.r, P: g.P, moons: g.moons, s: g.s, slow: e.slow(jd).r };
    });
  },
  'planet/events 現象': () => {
    const e = eph(),
      ph = findPhen(e, T0, T0 + 1);
    const g = e.at(T0);
    return {
      ph,
      earth: toEarth(g),
      limb: limb(g, M.re, M.rp, g.moons[0], unit(g.P)),
      overlap: [
        [1, 1, 3],
        [2, 1, 0],
        [1, 1, 1],
        [1, 2, 1.5],
        [0.5, 3, 2.6],
      ].map(([a, b, c]) => overlap(a, b, c)),
      hidden: sunHidden(1, 0.9, 0.5),
      shadow: planetShadow(g, M.re, M.rp, 1),
      sky: g.moons.map((v) => skyOffset(g, v, M.re)),
    };
  },
  'planet/events 相互食': () => {
    const e = eph(),
      radii = MOONS.map((m) => m.r),
      flux = MOONS.map((m) => 10 ** (-0.4 * m.v10)),
      ev = findMutual(e, radii, flux, calToJd(2026, 12, 6), calToJd(2026, 12, 14)),
      g = e.at(calToJd(2026, 12, 7.2));
    return { ev, pair: [pairFlux(g, radii, flux, 'occ', 1, 2), pairFlux(g, radii, flux, 'ecl', 0, 1)] };
  },
  'planet/figs 図': () => {
    const e = eph(),
      t0 = T0,
      ph = findPhen(e, t0, t0 + 0.5);
    return {
      band: timeBand({
        anchor: t0,
        t0,
        t1: t0 + 0.4,
        rows: ['a', 'b', 'c', 'd'],
        phen: ph,
        grs: [{ a: t0 - 0.1, t: t0 + 0.1, b: t0 + 0.2 }],
        dark: [[t0, t0 + 0.05]],
        twi: [],
        ticks: [{ t: t0, label: '0:00' }],
      }),
      y: [bandRowY(0), bandRowY(3), bandAxisY(4)],
      wiggle: wiggle({
        t0,
        t1: t0 + 3,
        xMax: 28,
        series: [0, 1, 2, 3].map((k) =>
          [0, 1, 2].map((i) => {
            const g = e.at(t0 + i);
            return [t0 + i, skyOffset(g, g.moons[k], M.re)[0], false] as [number, number, boolean];
          }),
        ),
        days: [{ t: t0 + 1, label: '12/5' }],
        marks: [],
      }),
      wt: wiggleTime({ t0, t1: t0 + 3 }, 100),
      top: orbitTop({
        moons: [
          [5, 1],
          [0, 9],
          [-14, 2],
          [20, -18],
        ],
        names: ['a', 'b', 'c', 'd'],
        orbits: [5.9, 9.4, 15, 26.3],
        sun: [0.2, 0.98],
      }),
      season: season({
        d0: t0,
        d1: t0 + 60,
        h0: 18,
        h1: 30,
        tz: 9,
        events: [{ t: t0 + 1.2, kind: 'occ', a: 1, depth: 0.2 }],
        vis: [{ d: t0, a: 20, b: 29 }],
        ticks: [],
        today: t0 + 1,
        sel: 0,
      }),
      xy: seasonXY({ d0: t0, d1: t0 + 60, h0: 18, h1: 30, tz: 9 }, t0 + 5.25),
      curve: lightCurve(
        [
          [0, 1],
          [1, 0.8],
          [2, 1],
        ],
        { t0: 'a', t1: 'b', lo: '' },
      ),
    };
  },
  'planet/moons 衛星表': () => {
    const tab = moonTable(),
      T = 2460668.5;
    return {
      end: tableEnd(tab),
      n: tab.moons.length,
      pos: [0, 5, 40].map((k) => tablePos(tab, k, T, GM_JUP)),
      out: [tablePos(tab, 0, tab.t0 - 1, GM_JUP), tablePos(tab, 0, tableEnd(tab) + 1, GM_JUP)],
      inner: [0, 1, 2, 3].map((k) => [INNER[k][0], innerPos(k, T)]),
    };
  },
  'planet/page 書式': () => ({
    dms: [0, 59.6, 125.2, 3599.7].map(dms),
    wrap: [-30, 0, 360, 725].map(wrap),
    wrap180: [-190, -180, 0, 180, 190].map(wrap180),
    minus: minusAll('-1.5 · -2'),
  }),
  'planet/page 衝・衛星の状態・夜': () => {
    const e = new Ephem(M);
    const g = e.at(T0 + 0.32);
    const made: number[] = [];
    let jd = T0;
    const n = new Nights({
      jd: () => jd,
      nightStart: (t) => Math.floor(t),
      key: () => 'a',
      onNew: (n0) => made.push(n0),
    });
    const first = n.get();
    jd = T0 + 1;
    n.get();
    return {
      opposition: [T0, T0 + 400].map((t) => opposition(e, t)),
      state: [0, 1, 2, 3].map((k) => moonState(M, g, k)),
      looks: moonLooks(M, MOONS, g),
      visible: [T0, T0 + 0.25, T0 + 0.5].map((t) => visibleAt(e, t, TOKYO)),
      nights: { first, made },
    };
  },
  'planet/view 見え方': () => {
    const st = planetState(M, T0, TOKYO),
      look = [
        { r: 1821, rgb: [1, 0.9, 0.5] as Vec3, lit: 0.8 },
        { r: 1560, rgb: [0.8, 0.8, 0.8] as Vec3, lit: 0.2 },
        { r: 2634, rgb: [0.5, 0.5, 0.5] as Vec3, lit: 1 },
        { r: 2410, rgb: [0.3, 0.3, 0.3] as Vec3, lit: 0.5 },
      ];
    return {
      basis: (['zenith', 'planet', 'sky'] as const).map((m) => basis(st, m)),
      uni: planetUniforms(M, st, 'planet', look, { shift: 0.1, minn: [0, 0, 0], gain: 1.2, shadows: true }),
      screen: (['zenith', 'planet', 'sky'] as const).map((m) => screenOf(M, st, m, V(2e5, 1e5, -3e5))),
      angle: (['zenith', 'planet', 'sky'] as const).map((m) => screenAngle(st, m, V(2e5, 1e5, -3e5))),
      shadow: [0, 1, 2, 3].map((k) => shadowPoint(M, st, k)),
      facing: [V(0, 0, 1), V(0, 0, -1)].map((v) => facing(st, v)),
      edge: [
        [-5, 10, 300],
        [400, 10, 300],
        [100, 10, 300],
      ].map(([x, y, w]) => edgeDir(x, y, w)),
    };
  },
};

export default scenes;
