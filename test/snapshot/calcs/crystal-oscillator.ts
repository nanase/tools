/**
 * crystal-oscillator の計算の固定。crystals（水晶・発振子の定数表）・model（発振の条件・起動・各点の電圧と電流）・
 * schematic（回路図の SVG 文字列と電流の通り道）。client・fig・params（描画と状態）は対象外
 */
import { CRYSTALS, XT } from '../../../src/tools/crystal-oscillator/crystals';
import {
  A0,
  admittance,
  amp,
  CS,
  INV,
  inverterAt,
  loadCap,
  MARGIN_OK,
  probe,
  STATE_NAME,
  solve,
  TAU,
  VDD,
  zOut,
} from '../../../src/tools/crystal-oscillator/model';
import {
  BADGE_W,
  drawSchematic,
  PROBE_NAME,
  PROBES,
  runsOf,
  YB,
} from '../../../src/tools/crystal-oscillator/schematic';
import { type Scenes, str } from '../support';

const pF = 1e-12;
/** 各点の値のうち、最大の 1e-9 倍より小さいものを 0 にする（sin(π) 由来の丸め誤差を固定の対象から外す） */
const tidy = <T extends object>(o: T): T => {
  const m = Math.max(...Object.values(o).map((v) => Math.abs(Number(v))));
  return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.abs(Number(v)) < m * 1e-9 ? 0 : v])) as T;
};

const scenes: Scenes = {};

/* crystals */
scenes['crystals/CRYSTALS 全部'] = () => CRYSTALS;
scenes['crystals/XT 引き当て'] = () => Object.keys(XT).map((k) => [k, XT[k].id === k]);

/* model: 定数と部品 */
scenes['model/定数'] = () => ({ TAU, CS, VDD, INV, A0, MARGIN_OK, STATE_NAME });
scenes['model/inverterAt'] = () => [0, 100, 1e3, 1e6].map((rd) => inverterAt(rd));
scenes['model/loadCap'] = () => [
  loadCap({ c1: 22 * pF, c2: 22 * pF, rd: 0, rf: 1e6 }),
  loadCap({ c1: 5 * pF, c2: 100 * pF, rd: 0, rf: 1e6 }),
  loadCap({ c1: 0, c2: 0, rd: 0, rf: 1e6 }),
];

/* model: 解 */
scenes['model/solve 既定の部品 全部'] = () => Object.fromEntries(CRYSTALS.map((x) => [x.id, solve(x, x.def)]));
scenes['model/solve C1・C2 を変える'] = () => {
  const x = XT.m8;
  return Object.fromEntries(
    [1, 10, 22, 56, 150, 470].map((c) => [`${c}pF`, solve(x, { ...x.def, c1: c * pF, c2: c * pF })]),
  );
};
scenes['model/solve C1 と C2 の比'] = () => {
  const x = XT.m8;
  return {
    c1小: solve(x, { ...x.def, c1: 10 * pF, c2: 100 * pF }),
    c2小: solve(x, { ...x.def, c1: 100 * pF, c2: 10 * pF }),
  };
};
scenes['model/solve Rd を変える'] = () => {
  const x = XT.m16;
  return Object.fromEntries([0, 100, 680, 3.3e3, 100e3].map((rd) => [`${rd}Ω`, solve(x, { ...x.def, rd })]));
};
scenes['model/solve Rf を変える'] = () => {
  const x = XT.m4;
  return Object.fromEntries([1e3, 1e5, 1e6, 1e8].map((rf) => [`${rf}Ω`, solve(x, { ...x.def, rf })]));
};
scenes['model/solve 状態 4 通り'] = () => {
  /* 発振しない・余裕が少ない・安定・過励振 を作り分ける */
  const k = XT.k32,
    m = XT.m16;
  return {
    発振しない: solve(k, { ...k.def, c1: 470 * pF, c2: 470 * pF, rd: 100e3 }).st,
    既定_32k: solve(k, k.def).st,
    既定_16M: solve(m, m.def).st,
    Rd0: solve(m, { ...m.def, rd: 0 }).st,
  };
};

/* model: インピーダンス・起動・各点・アドミタンス */
scenes['model/zOut 周波数を振る'] = () => {
  const x = XT.m8,
    f = solve(x, x.def).f;
  return [0.5, 0.9, 1, 1.1, 2].map((k) => zOut(TAU * f * k, x, x.def));
};
scenes['model/amp 起動と停止'] = () => {
  const r = solve(XT.m8, XT.m8.def),
    ts = r.ts;
  return {
    起動: [0, 0.25, 0.5, 0.75, 1, 1.5, 3].map((k) => amp(r, ts * k)),
    停止: [0, 0.5, 1, 3].map((k) => amp(r, ts * 4 + r.tau * k, ts * 4)),
    負の時刻: amp(r, -1),
    電源を切る前: amp(r, ts, ts * 2),
  };
};
scenes['model/amp 発振しない'] = () => {
  const k = XT.k32,
    r = solve(k, { ...k.def, c1: 470 * pF, c2: 470 * pF, rd: 100e3 });
  return { st: r.st, a: [0, 1, 10].map((t) => amp(r, t)) };
};
scenes['model/probe 電源オン'] = () => {
  const x = XT.m8,
    r = solve(x, x.def);
  return [0, Math.PI / 2, Math.PI, 1.5 * Math.PI].map((ph) => tidy(probe(r, x.def, r.vIn, ph, true)));
};
scenes['model/probe 起動の初め・電源オフ'] = () => {
  const x = XT.m8,
    r = solve(x, x.def);
  return { 小さい振れ: tidy(probe(r, x.def, 1e-3, 1, true)), オフ: tidy(probe(r, x.def, r.vIn, 1, false)) };
};
scenes['model/admittance'] = () => {
  const x = XT.m8,
    r = solve(x, x.def);
  return [-2e3, -200, 0, 200, 2e3, 2e4].map((df) => admittance(x, r.lm, r.fs, df));
};

/* schematic */
scenes['schematic/定数'] = () => ({ PROBES, PROBE_NAME, BADGE_W });
scenes['schematic/drawSchematic'] = () => str(drawSchematic());
scenes['schematic/runsOf 電流の通り道'] = () => {
  const x = XT.m8,
    r = solve(x, x.def),
    p = probe(r, x.def, r.vIn, 1, true);
  return runsOf([
    [270, YB],
    [180, YB],
  ]).map((s) => ({ pts: s.pts, i: s.i(p) }));
};

export default scenes;
