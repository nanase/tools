/**
 * tide の計算の固定。model（月と太陽の位置・平衡潮・港の潮位・潮回り・満潮と干潮・旧暦の日・赤道を一周する海の浅水波）。
 * 日時は 2026 年の固定の瞬間（新月・満月の前後と、月の距離が違う日）。
 * fig.ts・client.ts・how.ts（描画と画面）は対象外
 */
import {
  ageNoon,
  angles,
  DAY,
  eqTideAt,
  extrema,
  HOUR,
  jstMidnight,
  K_MOON,
  K_SUN,
  lunarDay,
  makeRing,
  nextShio,
  PORT_LON,
  portTide,
  pullRatio,
  quarters,
  type Ring,
  ringEta,
  type Shio,
  shioAt,
  shioOf,
  sky,
  stepRing,
} from '../../../src/tools/tide/model';
import { cleaned } from '../calc-util';
import type { Scenes } from '../support';

/** 見る瞬間（UTC）: 2026 年の新月・上弦・満月の前後と、年のはじめ・終わり */
const MS = [
  Date.UTC(2026, 0, 1, 0, 0),
  Date.UTC(2026, 1, 17, 12, 1),
  Date.UTC(2026, 5, 21, 3, 0),
  Date.UTC(2026, 7, 28, 4, 18),
  Date.UTC(2026, 11, 31, 23, 59),
];

/** 小さい海を数十回進めた様子（粒の一部と波の要約） */
function ring(n: number, steps: number, forces: [number, number][], damp: number): { R: Ring; eta: number[] } {
  const R = makeRing(n);
  for (let i = 0; i < steps; i++) stepRing(R, 0.05, forces, damp);
  return { R, eta: [0, 0.5, 1, 2, Math.PI, 4, 5, 6.2] };
}

const scenes: Scenes = {
  'model/sky': () =>
    MS.map((ms) => {
      const s = sky(ms);
      return { ms, moon: s.moon, sun: s.sun, gst: s.gst, dra: s.dra };
    }),
  'model/eqTideAt 月と太陽': () =>
    MS.map((ms) => {
      const s = sky(ms);
      return {
        ms,
        ms3: [0, 45, -60, 90].map((lat) => (['m', 's', 'ms'] as const).map((w) => eqTideAt(s, lat, 135, w))),
        lon: [-180, 0, 90, 180].map((lon) => eqTideAt(s, 20, lon)),
      };
    }),
  'model/portTide pullRatio angles': () =>
    MS.map((ms) => ({
      ms,
      port: portTide(ms),
      pull: pullRatio(sky(ms)),
      ang: angles(sky(ms)),
      angWest: angles(sky(ms), -45),
    })),
  'model/定数': () => ({ HOUR, DAY, PORT_LON, K_MOON, K_SUN }),

  'model/jstMidnight ageNoon': () => MS.map((ms) => ({ ms, mid: jstMidnight(ms), age: ageNoon(ms) })),
  'model/jstMidnight 日付の境目': () =>
    [Date.UTC(2026, 2, 31, 14, 59, 59), Date.UTC(2026, 2, 31, 15, 0, 0), Date.UTC(2026, 2, 31, 15, 0, 1)].map((ms) =>
      jstMidnight(ms),
    ),
  'model/lunarDay': () => {
    const d0 = Date.UTC(2026, 0, 1, 3);
    return Array.from({ length: 35 }, (_, i) => lunarDay(d0 + i * DAY));
  },
  'model/shioOf': () => [-5, 0, 1, 7, 10, 11, 15, 22, 25, 26, 29, 30, 31, 99].map((d) => ({ d, shio: shioOf(d) })),
  'model/shioAt': () => {
    const d0 = Date.UTC(2026, 0, 1, 3);
    return Array.from({ length: 31 }, (_, i) => shioAt(d0 + i * DAY));
  },
  'model/nextShio': () => {
    const d0 = Date.UTC(2026, 3, 1, 3);
    return (['大潮', '中潮', '小潮', '長潮', '若潮'] as Shio[]).map((w) => ({ w, at: nextShio(w, d0) }));
  },
  'model/quarters': () => quarters(Date.UTC(2026, 0, 1), Date.UTC(2026, 2, 1)),

  'model/extrema 港': () => {
    const t0 = Date.UTC(2026, 5, 20, 15),
      e = extrema(portTide, t0, t0 + 2 * DAY);
    return { n: e.length, e };
  },
  'model/extrema 関数': () => [
    extrema((ms) => Math.sin(ms / HOUR), 0, 24 * HOUR, 30 * 60000),
    extrema(() => 1, 0, 6 * HOUR),
    extrema((ms) => ms, 0, 6 * HOUR),
  ],

  'model/Ring 初期': () => {
    const R = makeRing(24);
    return { n: R.n, eta: R.eta, u: R.u, tr: R.tr.slice(0, 5), trN: R.tr.length, eta0: ringEta(R, 1) };
  },
  'model/Ring 月だけ': () => {
    const { R, eta } = ring(120, 60, [[1, Math.PI]], 0.05);
    return { eta: R.eta, u: R.u, tr: R.tr.slice(0, 12), sample: eta.map((t) => ringEta(R, t)) };
  },
  'model/Ring 月と太陽 抵抗なし': () => {
    const { R, eta } = ring(
      96,
      80,
      [
        [0.7, 0.4],
        [0.3, 2],
      ],
      0,
    );
    return { eta: R.eta, u: R.u, sample: eta.map((t) => ringEta(R, t)) };
  },
  'model/Ring 力なし': () => {
    const R = makeRing(48);
    R.eta[10] = 1;
    for (let i = 0; i < 40; i++) stepRing(R, 0.05, [], 0.1);
    return { eta: R.eta, u: R.u, tr: R.tr.slice(0, 6) };
  },
  'model/ringEta 角度': () => {
    const R = makeRing(16);
    for (let i = 0; i < 16; i++) R.eta[i] = Math.sin((i * Math.PI) / 8);
    return [0, 0.1, 1, Math.PI, 2 * Math.PI, 7, -1, -2 * Math.PI].map((t) => ringEta(R, t));
  },
};

/* 理論上 0 の誤差（sin π の 1e-16 など）は、固定する前に 0 へ寄せる */
cleaned(scenes, ['model/Ring 月だけ', 'model/Ring 月と太陽 抵抗なし', 'model/Ring 力なし']);

export default scenes;
