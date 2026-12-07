/**
 * moon の計算の固定。meeus（月の黄経・黄緯・距離）・ephem（観測地から見た月・月齢・月相・近地点・出没・月食）・view（向き・明るさ・地名の投影）・render（影の減光表）。
 * 時刻は 2026 年の固定の JD。観測地は東京・シドニー・トロムソ・地心（null）。
 * render の MoonRenderer（WebGL）・shader・client は対象外（描画のみで DOM と GPU が要る）
 */
import {
  ageAt,
  apsides,
  eclipseContacts,
  type MoonState,
  moonState,
  phaseTimes,
  riseSet,
  shadowAt,
} from '../../../src/lib/astro/moon';
import { moonEcl } from '../../../src/lib/astro/moon-series';
import { malV, POS_U } from '../../../src/tools/moon/render';
import {
  akimov,
  akimovMax,
  akimovMean,
  type Bright,
  basis,
  earthshine,
  eclipseGain,
  moonUniforms,
  type Orient,
  phaseLaw,
  project,
  screenAngle,
  sunAltAt,
  toBody,
  unproject,
} from '../../../src/tools/moon/view';
import { cleaned } from '../calc-util';
import type { Scenes } from '../support';

const jdOf = (y: number, mo: number, d: number, h = 0, mi = 0): number =>
  Date.UTC(y, mo - 1, d, h, mi) / 86400000 + 2440587.5;

const TOKYO = { lat: 35.6895, lon: 139.6917, h: 40 };
const SYDNEY = { lat: -33.87, lon: 151.21, h: 0 };
const TROMSO = { lat: 69.65, lon: 18.96, h: 0 };
/** 見る瞬間: 新月・上弦・満月・皆既月食の最大・下弦の頃 */
const JDS: [string, number][] = [
  ['新月 2026-02-17', jdOf(2026, 2, 17, 12, 1)],
  ['上弦 2026-03-25', jdOf(2026, 3, 25, 19, 17)],
  ['皆既月食 2026-03-03', jdOf(2026, 3, 3, 11, 33)],
  ['下弦 2026-07-07', jdOf(2026, 7, 7, 9, 29)],
];
const OBS = [
  ['東京', TOKYO],
  ['シドニー', SYDNEY],
  ['トロムソ', TROMSO],
  ['地心', null],
] as const;
const MODES: Orient[] = ['zenith', 'moon', 'sky'];
const BRIGHT: Bright[] = ['eye', 'camera', 'phys'];

/** 画面に出す値だけを取り出す（ベクトルは丸めて見る） */
const stateOf = (jd: number, o: typeof TOKYO | null): MoonState => moonState(jd, o);

/** JD は 9 桁の丸めで分の桁が落ちるので、基準からの日数にして返す */
const BASE = 2461000;
const rel = (jd: number | null): number | null => (jd === null ? null : jd - BASE);

/** 月食の接点は JD を基準からの日数にして返す */
const contacts = (jd: number) => {
  const c = eclipseContacts(jd);
  return {
    ...c,
    p1: rel(c.p1),
    u1: rel(c.u1),
    u2: rel(c.u2),
    max: rel(c.max),
    u3: rel(c.u3),
    u4: rel(c.u4),
    p4: rel(c.p4),
  };
};

const scenes: Scenes = {
  'meeus/moonEcl 世紀ごと': () =>
    [-1, -0.25, 0, 0.1, 0.2661, 0.5, 1].map((t) => {
      const e = moonEcl(t);
      return { t, ...e };
    }),
  'meeus/moonEcl Meeus 47.a': () => moonEcl((2448724.5 - 2451545) / 36525),

  'ephem/moonState 観測地 × 時刻': () =>
    JDS.filter((_, i) => i !== 2).map(([n, jd]) => ({
      n,
      obs: Object.fromEntries(
        OBS.map(([on, o]) => {
          const { jd: _j, jdTT, ...st } = stateOf(jd, o);
          return [on, { ...st, dtSec: (jdTT - jd) * 86400 }];
        }),
      ),
    })),
  'ephem/ageAt': () => JDS.map(([n, jd]) => ({ n, age: ageAt(jd), next: ageAt(jd + 3.7) })),
  'ephem/phaseTimes 2 か月': () =>
    phaseTimes(jdOf(2026, 2, 1), jdOf(2026, 4, 1)).map((p) => ({ t: rel(p.jd), q: p.q })),
  'ephem/phaseTimes 空の範囲': () => phaseTimes(jdOf(2026, 2, 1), jdOf(2026, 2, 1)),
  'ephem/apsides 3 か月': () => apsides(jdOf(2026, 1, 1), jdOf(2026, 4, 1)).map((a) => ({ ...a, jd: rel(a.jd) })),
  'ephem/riseSet 地点ごと': () => {
    /* 地方時の 0 時の JD。東京は UTC+9 */
    const day = jdOf(2026, 6, 1) - 9 / 24;
    return [
      ['東京', TOKYO, day],
      ['東京 翌日', TOKYO, day + 1],
      ['シドニー', SYDNEY, jdOf(2026, 6, 1) - 10 / 24],
      ['トロムソ 夏（月が沈まない日の候補）', TROMSO, jdOf(2026, 6, 20) - 2 / 24],
      ['トロムソ 冬', TROMSO, jdOf(2026, 12, 20) - 1 / 24],
    ]
      .map(([n, o, jd]) => ({ n, r: riseSet(jd as number, o as typeof TOKYO) }))
      .map(({ n, r }) => ({
        n,
        rise: rel(r.rise),
        transit: rel(r.transit),
        set: rel(r.set),
        transitAlt: r.transitAlt,
      }));
  },
  'ephem/shadowAt': () => JDS.map(([n, jd]) => ({ n, s: shadowAt(jd) })),
  'ephem/eclipseContacts 皆既月食': () => contacts(jdOf(2026, 3, 3, 11, 33)),
  'ephem/eclipseContacts 部分月食': () => contacts(jdOf(2026, 8, 28, 4, 13)),
  'ephem/eclipseContacts 食のない満月': () => contacts(jdOf(2026, 4, 2, 2, 12)),

  'view/basis toBody screenAngle': () =>
    MODES.map((m) =>
      JDS.map(([n, jd]) => {
        const st = stateOf(jd, TOKYO);
        return {
          m,
          n,
          basis: basis(st, m),
          body: toBody(st, st.zenith),
          zen: screenAngle(st, m, st.zenith),
          pole: screenAngle(st, m, st.pole),
          north: screenAngle(st, m, st.mz),
        };
      }),
    ),
  'view/akimov 位相角と緯度経度': () =>
    [0, 0.5, 1.5, 2.5, 3.1].map((a) => ({
      a,
      max: akimovMax(a),
      mean: akimovMean(a),
      grid: [-1, -0.5, 0, 0.5, 1].map((b) => [-1.5, -0.5, 0, a / 2, 1.2, 1.6].map((g) => akimov(a, b, g))),
    })),
  'view/phaseLaw earthshine': () =>
    [0, 10, 45, 90, 135, 170, 179].map((p) => ({ p, law: phaseLaw(p), es: earthshine(p) })),
  'view/eclipseGain': () => {
    const base = { axis: [1, 0, 0] as [number, number, number], Ru: 0.7, Rp: 1.25, sdMoon: 0.26 };
    return [0, 0.3, 0.6, 0.9, 1.2, 3].flatMap((x) =>
      BRIGHT.map((b) => ({ x, b, g: eclipseGain({ ...base, x, y: 0 }, b) })),
    );
  },
  'view/moonUniforms 明るさと向き': () => {
    const out: unknown[] = [];
    for (const [n, jd] of [JDS[0], JDS[1]])
      for (const m of MODES)
        for (const b of BRIGHT) out.push({ n, m, b, u: moonUniforms(stateOf(jd, TOKYO), m, b, null) });
    return out;
  },
  'view/moonUniforms 月食': () => {
    const jd = jdOf(2026, 3, 3, 11, 33);
    const st = stateOf(jd, TOKYO);
    return BRIGHT.map((b) => ({ b, u: moonUniforms(st, 'zenith', b, shadowAt(jd), 0.8) }));
  },
  'view/moonUniforms 満月ちかく': () => {
    const jd = jdOf(2026, 4, 2, 2, 12);
    return MODES.map((m) => ({ m, u: moonUniforms(stateOf(jd, null), m, 'eye', null) }));
  },
  'view/project unproject sunAltAt': () => {
    const st = stateOf(jdOf(2026, 3, 25, 19, 17), TOKYO);
    return {
      project: [
        [0, 0],
        [40, 20],
        [-30, -60],
        [10, 85],
        [0, 120],
        [0, 180],
      ].map(([la, lo]) => ({ la, lo, p: project(st, 'zenith', la, lo), q: project(st, 'moon', la, lo) })),
      unproject: [
        [0, 0],
        [0.5, 0.3],
        [-0.7, 0.2],
        [0.99, 0],
        [1, 0],
        [1.2, 0.5],
      ].map(([x, y]) => ({ x, y, p: unproject(st, 'zenith', x, y), q: unproject(st, 'sky', x, y) })),
      sunAlt: [
        [0, 0],
        [0, 90],
        [0, -90],
        [60, 10],
        [-45, 170],
      ].map(([la, lo]) => ({ la, lo, a: sunAltAt(st, la, lo) })),
    };
  },

  'render/malV 影の位置': () =>
    [0, 0.2, 0.5, 0.7, 0.9, 1.0, 1.25, 1.3].map((th) => ({ th, v: malV(th, 0.7, 1.25), pos: POS_U })),
};

/* 理論上 0 の誤差（sin π の 1e-16 など）は、固定する前に 0 へ寄せる */
cleaned(scenes, ['view/akimov 位相角と緯度経度']);

export default scenes;
