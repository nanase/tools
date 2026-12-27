/**
 * saturn の計算の固定。model（自転軸・自転角・明るさ・環の傾き・内側の衛星・モデルを通した見え方）・rings（環の表の引き方と明るさ）・
 * season（環の面の通過・最も開く時・衛星の影と通過の探索）・figs（北から見た軌道と環の傾きのグラフの SVG）・
 * phoebe（フェーベの状態の表）。meeus46（衛星の位置）と日心位置の表は model を通して呼ばれる。
 * 環の表は決まった式で作った 4000 点の合成値。探索は刻みを粗くして区間を短くする。
 * 対象外: params（選択肢の定数）・client・描画
 */

import {
  GM_SAT,
  INNER,
  innerPos,
  MOONS,
  moonMag,
  pole,
  RE,
  RP,
  ringTilt,
  SATURN_MODEL,
  saturnMag,
  w3,
} from '../../../src/lib/planet/bodies/saturn/model';
import { R0, R1, RING_N, ringLight, ringSurge, ringTau, tauOf } from '../../../src/lib/planet/bodies/saturn/rings';
import { Ephem, planetState, slowAt } from '../../../src/lib/planet/ephem';
import { logR, type OrbitSatOpt, orbitSat, TILT, tiltChart, tiltYear } from '../../../src/tools/saturn/figs';
import { PHOEBE } from '../../../src/tools/saturn/phoebe';
import { crossings, findPasses, type TiltPoint, tiltAt, widest } from '../../../src/tools/saturn/season';
import { roundNums, type Scenes, str } from '../support';

const scenes: Scenes = {};
const JD = 2461206.5;

/* model */
scenes['model/定数と衛星の表'] = () => ({ RE, RP, GM_SAT, MOONS, INNER });
scenes['model/pole と w3'] = () => ({
  pole: [-1, 0, 0.26, 1].map(pole),
  w3: [-9000, 0, 100.5, 9500].map(w3),
});
scenes['model/saturnMag'] = () => ({
  環が開く: [saturnMag(9.5, 8.6, 1.5, 20, 21), saturnMag(9.5, 8.6, 1.5, -20, -21)],
  逆側: saturnMag(9.5, 8.6, 1.5, 10, -10),
  真横: saturnMag(9.5, 8.6, 1.5, 0, 0),
  位相角: [0, 3, 6].map((a) => saturnMag(9.5, 8.6, a, 15, 15)),
  moonMag: [0, 5, 7].map((k) => [moonMag(k, 9.5, 8.6), moonMag(k, 9, 10)]),
});
scenes['model/innerPos'] = () => INNER.map((_, k) => [innerPos(k, 2451545), innerPos(k, JD)]);
scenes['model/模型の関数'] = () => ({
  nMoons: SATURN_MODEL.nMoons,
  mag: [
    [9.5, 8.6, 1.5, 20, 21],
    [9.5, 8.6, 1.5, 0, 0],
    [9.5, 8.6],
  ].map(([r, d, a, b, bs]) => SATURN_MODEL.mag(r, d, a ?? 0, b, bs)),
  moon: [0, 1, 2, 3, 4, 5, 6, 7].map((k) => SATURN_MODEL.moon(k, JD)),
  w: SATURN_MODEL.w(JD - 2451545),
});
scenes['model/ringTilt と planetState'] = () => {
  const out: Record<string, unknown> = {};
  for (const jd of [2451545, 2457000, JD, JD + 3000]) {
    const s = slowAt(SATURN_MODEL, jd),
      st = planetState(SATURN_MODEL, jd, null);
    out[`jd ${jd}`] = {
      tilt: ringTilt(s),
      delta: st.delta,
      diam: st.diam,
      phase: st.phase,
      illum: st.illum,
      mag: st.mag,
      subObs: st.subObs,
      subSun: st.subSun,
      paAxis: st.paAxis,
      moons: st.geo.moons,
    };
  }
  return out;
};
scenes['phoebe/表'] = () => ({ t0: PHOEBE.t0, dt: PHOEBE.dt, n: PHOEBE.n, s: PHOEBE.s });

/* rings */
/** 決まった式で作った環の表（4 バイトずつ: 色と透過の割合 a）。カッシーニの間隙に当たる所は薄い */
const table = (): Uint8Array => {
  const t = new Uint8Array(RING_N * 4);
  for (let i = 0; i < RING_N; i++) {
    const x = i / RING_N;
    t[i * 4] = 200 - 60 * x;
    t[i * 4 + 1] = 180 - 40 * x;
    t[i * 4 + 2] = 150;
    t[i * 4 + 3] = x < 0.1 ? 20 : x > 0.5 && x < 0.55 ? 10 : Math.round(120 + 100 * Math.sin(i / 37) ** 2);
  }
  return t;
};
scenes['rings/定数と tauOf'] = () => ({ R0, R1, RING_N, tauOf: [0, 0.1, 0.5, 0.9, 0.998, 1, 2].map(tauOf) });
scenes['rings/ringTau'] = () => {
  const t = table();
  return [R0 - 1, R0, 80000, 90000, 100000, 117500, 130000, R1 - 1, R1, 200000].map((r) => ringTau(t, r));
};
scenes['rings/ringLight'] = () => {
  const out: Record<string, unknown> = {};
  for (const tau of [0.05, 0.5, 2]) {
    out[`tau ${tau}`] = {
      照らされた面: [
        ringLight(tau, 0.3, 0.3, true, 1),
        ringLight(tau, 0.8, 0.2, true, 6),
        ringLight(tau, 0.01, 0.9, true, 3),
      ],
      裏: [ringLight(tau, 0.3, 0.3, false, 1), ringLight(tau, 0.8, 0.2, false, 6), ringLight(tau, 0.2, 0.8, false, 3)],
      ゼロの高さ: [ringLight(tau, 0, 0, true, 1), ringLight(tau, 0, 0, false, 1)],
    };
  }
  out.surge = [0, 0.5, 3, 6, 10].map(ringSurge);
  return out;
};

/* season */
scenes['season/tiltAt'] = () => [2451545, 2457000, JD, JD + 3000].map(tiltAt);
const tiltPts = (): TiltPoint[] => {
  const out: TiltPoint[] = [];
  for (let jd = 2460676.5; jd <= 2466500; jd += 90) out.push(tiltAt(jd));
  return out;
};
scenes['season/crossings と widest'] = () => {
  const pts = tiltPts(),
    cr = crossings(pts);
  /* 太陽の通過が 2 回入る長い列で、環が最も開く時を探す */
  const longPts: TiltPoint[] = [];
  for (let jd = 2460676.5; jd <= 2470500; jd += 200) longPts.push(tiltAt(jd));
  const longCr = crossings(longPts);
  return {
    n: pts.length,
    pts: pts.slice(0, 5),
    crossings: cr,
    長い列の通過: longCr,
    widest: widest(longPts, longCr),
    通過が少ない: widest(pts, cr),
  };
};
scenes['season/findPasses'] = () => {
  const e = new Ephem(SATURN_MODEL);
  return {
    タイタン: findPasses(e, 5, 2460745.5, 2460775.5, 1 / 4),
    テティス: findPasses(e, 2, 2461206.5, 2461210.5, 1 / 4),
    なし: findPasses(e, 7, 2461206.5, 2461207.5, 1 / 2),
  };
};

/* figs */
scenes['figs/logR'] = () => [0, 1, 2, 10, 215, 400].map(logR);
scenes['figs/orbitSat'] = () => {
  const moons: [number, number][] = [
    [3.1, -0.4],
    [-4.2, 1.1],
    [5.5, 2.3],
    [-6.9, -3.0],
    [9.5, 1],
    [-20, 4],
    [21, -3],
    [60, 90],
    [0, 3.5],
  ];
  const o: OrbitSatOpt = {
    moons,
    names: ['ミマス', 'エンケラドゥス', 'テティス', 'ディオネ', 'レア', 'タイタン', '', 'イアペトゥス', ''],
    orbits: [3.1, 3.9, 4.9, 6.3, 8.8, 20.3, 24.6, 59],
    dashed: [7],
    sun: [0.6, -0.8],
    ring: [1.24, 2.27],
  };
  return {
    図: str(roundNums(orbitSat(o))),
    太陽が逆: str(roundNums(orbitSat({ ...o, sun: [-1, 0] }))),
    衛星なし: str(roundNums(orbitSat({ ...o, moons: [], names: [] }))),
  };
};
scenes['figs/tiltChart'] = () => {
  const pts: [number, number, number][] = Array.from({ length: 41 }, (_, i) => {
    const y = 2020 + i * 0.5;
    return [y, 27 * Math.sin(((y - 2025.2) / 29.5) * 2 * Math.PI), 26 * Math.sin(((y - 2025.4) / 29.5) * 2 * Math.PI)];
  });
  const o = { y0: 2020, y1: 2040, pts, every: 5, marks: [2025.2, 2038.9, 2050] };
  return {
    TILT,
    図: str(roundNums(tiltChart(o))),
    範囲を狭める: str(roundNums(tiltChart({ ...o, y0: 2022, y1: 2030, every: 2 }))),
    tiltYear: [0, 300, 600].map((x) => tiltYear(o, x)),
  };
};
export default scenes;
