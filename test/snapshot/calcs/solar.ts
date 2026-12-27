/**
 * solar の計算の固定。model（7 惑星のモデル・日心位置・地心距離と視直径・夜空での見え方・最接近）と steps（しくみの文）。
 * 時刻は 2000 年・2020 年・2026 年の日付。地心から見るので、高度・方位・明るさは NaN になる（モデルに明るさがない）ため取り出さない。
 * 対象外は vsop（項の表）・client・style（画面）。木星・土星のモデルは別ツールで固定する
 */
import { centuriesUT } from '../../../src/lib/astro/time';
import {
  ALL_NIGHT,
  diamAt,
  distance,
  HIDE,
  helio,
  IDS,
  type Id,
  look,
  MAX_DIAM,
  MAX_WIDTH,
  MODELS,
  NAME,
  nextClosest,
  ORBIT,
  PERIOD,
  RING_OUT,
  SYNODIC,
} from '../../../src/tools/solar/model';
import { STEPS } from '../../../src/tools/solar/steps';
import type { Scenes } from '../support';

const row = (...v: (number | string)[]) =>
  v.map((x) => (typeof x === 'number' ? Number(x.toPrecision(7)) : x)).join(' ');
const JDS = { J2000: 2451545, 火星の衝: 2459136.5, 今: 2461015.625 };
const ALL: (Id | 'ea')[] = ['me', 've', 'ea', 'ma', 'ju', 'sa', 'ur', 'ne'];

const scenes: Scenes = {};

scenes['model/定数'] = () => ({ IDS, NAME, MAX_DIAM, RING_OUT, MAX_WIDTH, PERIOD, SYNODIC, ORBIT, HIDE, ALL_NIGHT });
scenes['model/惑星の模型'] = () =>
  Object.fromEntries(
    IDS.map((id) => {
      const m = MODELS[id];
      return [
        id,
        {
          re: m.re,
          rp: m.rp,
          nMoons: m.nMoons,
          pole: [0, 1, -3].map((T) => m.pole(T)),
          w: [0, 10, 36525].map((d) => m.w(d)),
        },
      ];
    }),
  );
scenes['model/世紀'] = () => Object.fromEntries(Object.entries(JDS).map(([k, jd]) => [k, centuriesUT(jd)]));
scenes['model/日心位置'] = () =>
  Object.fromEntries(
    Object.entries(JDS).map(([k, jd]) => [k, Object.fromEntries(ALL.map((id) => [id, helio(id, jd)]))]),
  );
scenes['model/地心距離と視直径'] = () => ({
  distance: Object.fromEntries(
    Object.entries(JDS).map(([k, jd]) => [k, IDS.map((id) => row(id, distance(id, jd), diamAt(id, distance(id, jd))))]),
  ),
  diamAt: IDS.map((id) => [0.5, 1, 5, 30].map((d) => diamAt(id, d))),
});
scenes['model/見え方'] = () =>
  Object.fromEntries(
    Object.entries(JDS).map(([k, jd]) => [
      k,
      IDS.map((id) => {
        const L = look(id, jd),
          s = L.st;
        return row(
          id,
          L.delta,
          L.diam,
          L.illum,
          L.elong,
          L.sky,
          s.phase,
          s.subObs.lonW,
          s.subObs.lat,
          s.subSun.lonW,
          s.subSun.lat,
          s.paAxis,
        );
      }),
    ]),
  );
scenes['model/離角の境'] = () => {
  const skies: Record<string, number> = {};
  for (let d = 0; d < 800; d += 40) {
    const s = look('ve', 2461015.625 + d).sky;
    skies[s] = (skies[s] ?? 0) + 1;
  }
  const seq = Array.from({ length: 20 }, (_, i) => look('ve', 2461015.625 + i * 40).sky).join(',');
  return { skies, seq, mars: Array.from({ length: 12 }, (_, i) => look('ma', 2459136.5 + i * 60).sky).join(',') };
};
scenes['model/最接近'] = () =>
  Object.fromEntries(
    IDS.map((id) => {
      const t = nextClosest(id, 2461015.625);
      return [id, row(t - 2461015.625, distance(id, t))];
    }),
  );
scenes['steps/しくみの文'] = () => STEPS;

export default scenes;
