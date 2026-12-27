/**
 * jupiter の計算の固定。grs（大赤斑の経度の表・補間・模様の地図の選び方）・model（自転軸・自転角・明るさ・内側の衛星・
 * 木星のモデルを通した見え方）。モデルの中のガリレオ衛星（galilean）と日心位置の表（vsop）は、model を通して呼ばれる。
 * 対象外: params（選択肢の定数）・client・描画
 */
import { vsop } from '../../../src/lib/astro/vsop';
import {
  GRS_LAST,
  GRS_LAST_JD,
  GRS_RATE,
  GRS_TABLE,
  grsL2,
  MAPS,
  nearestMap,
} from '../../../src/lib/planet/bodies/jupiter/grs';
import {
  GM_JUP,
  INNER,
  innerPos,
  JUPITER_MODEL,
  MOONS,
  moonMag,
  pole,
  RE,
  RP,
  w1,
  w2,
  w3,
} from '../../../src/lib/planet/bodies/jupiter/model';
import { JUPITER } from '../../../src/lib/planet/bodies/jupiter/vsop';
import { planetState } from '../../../src/lib/planet/ephem';
import type { Scenes } from '../support';

const scenes: Scenes = {};
/** 2026-06-15 0 時（UT）前後の日付 */
const JD = 2461206.5;

/* grs */
scenes['grs/表と定数'] = () => ({ GRS_TABLE, GRS_LAST, GRS_LAST_JD, GRS_RATE });
scenes['grs/grsL2'] = () =>
  Object.fromEntries(
    [
      ['表より前', 2450000],
      ['最初の点', 2457041.5],
      ['表の間', 2458000.5],
      ['表の間 2', 2460000.5],
      ['最後の点', GRS_LAST_JD],
      ['表より後 1 年', GRS_LAST_JD + 365],
      ['表より後 10 年', GRS_LAST_JD + 3650],
    ].map(([n, jd]) => [n, grsL2(jd as number)]),
  );
scenes['grs/地図'] = () => ({
  MAPS,
  nearest: [2457000, MAPS[3].jd + 2, MAPS[10].jd + 100, 2470000, MAPS[5].jd].map((jd) => nearestMap(jd).file),
});

/* model */
scenes['model/定数'] = () => ({ RE, RP, GM_JUP, MOONS, INNER });
scenes['model/pole と自転角'] = () => ({
  pole: [-1, 0, 0.26, 1].map(pole),
  w3: [-9000, 0, 100.5, 9500].map(w3),
  w1: [-9000, 0, 100.5, 9500].map(w1),
  w2: [-9000, 0, 100.5, 9500].map(w2),
});
scenes['model/moonMag と innerPos'] = () => ({
  moonMag: [0, 1, 2, 3].map((k) => [moonMag(k, 5.2, 4.2, 0), moonMag(k, 5.2, 4.8, 8)]),
  innerPos: INNER.map((_, k) => [innerPos(k, 2451545), innerPos(k, JD)]),
});
scenes['model/模型の関数'] = () => ({
  nMoons: JUPITER_MODEL.nMoons,
  mag: [
    [5.2, 4.2, 0],
    [5.2, 6, 11],
  ].map(([r, d, a]) => JUPITER_MODEL.mag(r, d, a, 0, 0)),
  moon: [0, 1, 2, 3].map((k) => JUPITER_MODEL.moon(k, JD)),
  moon_2000: JUPITER_MODEL.moon(2, 2451545),
  w: JUPITER_MODEL.w(JD - 2451545),
});
scenes['model/vsop'] = () => ({
  L: [-0.1, 0, 0.0262].map((t) => ['L0', 'L1', 'L2'].map((c) => vsop(JUPITER, c, t))),
  B: [-0.1, 0.0262].map((t) => ['B0', 'B1', 'B2'].map((c) => vsop(JUPITER, c, t))),
  R: [-0.1, 0.0262].map((t) => ['R0', 'R1', 'R2'].map((c) => vsop(JUPITER, c, t))),
});
scenes['model/planetState'] = () => {
  const out: Record<string, unknown> = {};
  for (const jd of [2451545, JD, JD + 200]) {
    const s = planetState(JUPITER_MODEL, jd, null);
    out[`jd ${jd}`] = {
      delta: s.delta,
      diam: s.diam,
      phase: s.phase,
      illum: s.illum,
      mag: s.mag,
      subObs: s.subObs,
      subSun: s.subSun,
      paAxis: s.paAxis,
      moons: s.geo.moons,
      elong: s.geo.elong,
      r: s.geo.r,
    };
  }
  return out;
};
export default scenes;
