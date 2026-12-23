/**
 * timer555 の計算の固定。model（非安定の式と波形の SVG パス）・sim（指数関数で進める時間発展と測定）・
 * circuits（応用回路 9 種の環境・式の時間・各所の電圧と電流）・schematic（回路図の SVG と電流の枝）・board/segments（枝を線分に分ける）・
 * flow（粒の速さ pxPerSec だけ）。FlowView は DOM を書き換えるクラスなので対象外。client・params も対象外
 */
import { type Branch, type Seg, segments } from '../../../src/tools/timer555/board/segments';
import {
  CIR,
  CIRCUITS,
  type CirId,
  type Live,
  ldr,
  R3,
  RL,
  RPU,
  RVR,
  rstV,
  type Vals,
  VF,
} from '../../../src/tools/timer555/circuits';
import { pxPerSec } from '../../../src/tools/timer555/flow';
import { type In, solve, steady, wave } from '../../../src/tools/timer555/model';
import { drawCircuit, type Pt, SHAPE_KEYS } from '../../../src/tools/timer555/schematic';
import { Sim } from '../../../src/tools/timer555/sim';
import { type Scenes, str } from '../support';

/** 入力の素の値（回路ごとの既定で上書きする） */
const BASE: Vals = { r1: 10e3, r2: 10e3, c1: 100e-9, vcc: 5, pos: 50, cv: 3.3, lux: 10, vin: 2.5 };
const valsOf = (id: CirId, over: Partial<Vals> = {}): Vals => ({ ...BASE, ...CIR[id].def, ...over });
const ON: Live = { power: true, trig: false, rst: false };
const IDS = CIRCUITS.map((c) => c.id);

/** 時間を進めた Sim の要約 */
const simOut = (s: Sim) => ({
  t: s.t,
  vc: s.vc,
  q: s.q,
  onT: s.onT,
  first: s.first,
  edges: s.edges.length,
  lastEdges: s.edges.slice(-4).flat(),
  hist: s.hist.length,
  histHead: s.hist.slice(0, 3).flat(),
  histTail: s.hist.slice(-3).flat(),
  measure: s.measure(),
});

/** 回路の環境で、frames 回 simDt ずつ run で進める。途中で live を変える関数を渡せる */
function drive(
  id: CirId,
  v: Vals,
  frames: number,
  simDt: number,
  span: number,
  live: (i: number) => Live = () => ON,
): Sim {
  const s = new Sim();
  for (let i = 0; i < frames; i++) s.run(simDt, span, CIR[id].env(v, live(i)));
  return s;
}

/** SVG パス 'M... L...' の座標の数と、折れ線の頂点の数・y の最小と最大 */
const pathOut = (d: string) => {
  const ys = [...d.matchAll(/[ML]-?[\d.]+ (-?[\d.]+)/g)].map((m) => Number(m[1]));
  return {
    d: str(d),
    cmds: (d.match(/[MLHV]/g) ?? []).length,
    ymin: ys.length ? Math.min(...ys) : null,
    ymax: ys.length ? Math.max(...ys) : null,
  };
};
const waveOut = (w: ReturnType<typeof steady>) => ({
  td: w.td,
  vd: w.vd,
  y1: w.y1,
  y2: w.y2,
  ch1: pathOut(w.ch1),
  ch2: pathOut(w.ch2),
});

/** 線分の分割の要約 */
const segOut = (bs: Branch[]) => {
  const ss: Seg[] = segments(bs);
  return {
    n: ss.length,
    total: ss.reduce((s, q) => s + q.len, 0),
    shared: ss.filter((q) => q.of.length > 1).length,
    reversed: ss.filter((q) => q.of.some(([, d]) => d < 0)).length,
    list: ss.slice(0, 5).map((q) => [...q.a, ...q.b, q.len, q.of.length]),
  };
};

const scenes: Scenes = {};

/* model */
scenes['model/solve'] = () => ({
  base: solve({ r1: 10e3, r2: 10e3, c1: 100e-9, vcc: 5 }),
  tiny: solve({ r1: 100, r2: 100, c1: 1e-12, vcc: 1 }),
  big: solve({ r1: 1e6, r2: 1e6, c1: 1e-3, vcc: 18 }),
  r1Big: solve({ r1: 1e6, r2: 100, c1: 1e-7, vcc: 5 }),
  r2Big: solve({ r1: 100, r2: 1e6, c1: 1e-7, vcc: 5 }),
  /* R2 が 0 なら tL が 0 で、周波数は有限・デューティ比は 100 % */
  r2Zero: solve({ r1: 1e3, r2: 0, c1: 1e-7, vcc: 5 }),
});
scenes['model/wave と steady'] = () => {
  const run = (i: In) => waveOut(wave(i, solve(i)));
  return {
    base: run({ r1: 10e3, r2: 10e3, c1: 100e-9, vcc: 5 }),
    longHigh: run({ r1: 100e3, r2: 4.7e3, c1: 100e-9, vcc: 9 }),
    slow: run({ r1: 4.7e3, r2: 68e3, c1: 10e-6, vcc: 9 }),
    fast: run({ r1: 470, r2: 470, c1: 1e-9, vcc: 3.3 }),
  };
};
scenes['model/steady の窓と電圧'] = () => {
  const p = { vcc: 5, U: 10 / 3, tH: 1.4e-3, tL: 0.7e-3, tau1: 2e-3, tau2: 1e-3 };
  return {
    base: waveOut(steady(p)),
    gy: waveOut(steady(p, { gy: 120 })),
    vdiv: waveOut(steady(p, { vdiv: 3 })),
    low: waveOut(steady({ ...p, vcc: 1.8, U: 1.2 })),
    /* しきい値を電源電圧より下げた VCO の波形 */
    vco: waveOut(steady({ ...p, U: 2.2, tH: 1e-3, tL: 1.2e-3 })),
  };
};

/* sim */
scenes['sim/osc 非安定'] = () => {
  const v = valsOf('astable');
  return simOut(drive('astable', v, 30, 1e-3, 8e-3));
};
scenes['sim/osc 測定'] = () => {
  const v = valsOf('astable');
  const s = drive('astable', v, 60, 1e-3, 8e-3),
    m = s.measure(),
    t = CIR.astable.timing(v);
  return { measure: m, timing: t, ratioH: (m.tH ?? 0) / (t.tH ?? 1), ratioL: (m.tL ?? 0) / (t.tL ?? 1) };
};
scenes['sim/run 刻み方'] = () => {
  const v = valsOf('astable'),
    e = CIR.astable.env(v, ON);
  const out = (simDt: number, span: number) => {
    const s = new Sim();
    s.run(simDt, span, e);
    return { t: s.t, hist: s.hist.length, vc: s.vc, edges: s.edges.length };
  };
  return {
    fine: out(1e-3, 1e-3),
    coarse: out(1e-3, 10),
    zero: out(0, 1e-3),
    huge: out(1, 1e-6),
    trim: (() => {
      const s = new Sim();
      for (let i = 0; i < 40; i++) s.run(1e-3, 4e-3, e);
      return { hist: s.hist.length, first: s.hist[0], last: s.hist[s.hist.length - 1], t: s.t };
    })(),
  };
};
scenes['sim/advance 直接'] = () => {
  const v = valsOf('astable'),
    e = CIR.astable.env(v, ON),
    s = new Sim();
  const steps: number[][] = [];
  for (const dt of [0, 1e-4, 5e-4, 1e-3, 3e-3, -1e-3, 1e-12, 0.5]) {
    s.advance(dt, e);
    steps.push([dt, s.t, s.vc, s.q, s.edges.length]);
  }
  return { steps, hist: s.hist.length };
};
scenes['sim/電源'] = () => {
  const v = valsOf('astable');
  const s = drive('astable', v, 30, 1e-3, 8e-3);
  /* 電源を切ると C1 が抜け、出力は L になる */
  const off = CIR.astable.env(v, { ...ON, power: false });
  s.run(20e-3, 8e-3, off);
  const cut = simOut(s);
  s.powerOn();
  const re = simOut(s);
  for (let i = 0; i < 20; i++) s.run(1e-3, 8e-3, CIR.astable.env(v, ON));
  return { cut, re, again: simOut(s), firstIsLong: (s.first ?? 0) > (CIR.astable.timing(v).tH ?? 0) };
};
scenes['sim/edges の上限'] = () => {
  const v = valsOf('astable', { c1: 1e-9 }),
    s = drive('astable', v, 200, 1e-3, 1e-3);
  return { edges: s.edges.length, first: s.edges[0], last: s.edges[s.edges.length - 1], t: s.t, measure: s.measure() };
};
scenes['sim/mono 単安定'] = () => {
  const v = valsOf('mono', { r1: 100e3, c1: 1e-6 }),
    press = (i: number): Live => ({ power: true, trig: i >= 5 && i < 8, rst: false });
  const s = drive('mono', v, 60, 5e-3, 0.4, press);
  return { ...simOut(s), timing: CIR.mono.timing(v) };
};
scenes['sim/mono 押し続ける'] = () => {
  const v = valsOf('mono', { r1: 10e3, c1: 1e-6 });
  const s = drive('mono', v, 40, 2e-3, 0.1, (i) => ({ power: true, trig: i >= 3, rst: false }));
  return { ...simOut(s), tp: CIR.mono.timing(v).tp };
};
scenes['sim/latch 双安定'] = () => {
  const v = valsOf('bistable');
  const seq: Live[] = [
    { power: true, trig: false, rst: false },
    { power: true, trig: true, rst: false },
    { power: true, trig: false, rst: false },
    { power: true, trig: false, rst: true },
    { power: true, trig: false, rst: false },
    { power: true, trig: true, rst: true },
    { power: false, trig: true, rst: false },
  ];
  const s = new Sim(),
    log: number[][] = [];
  for (const live of seq) {
    s.run(1e-2, 0.1, CIR.bistable.env(v, live));
    log.push([s.q, s.t, s.edges.length, s.hist[s.hist.length - 1][1], s.hist[s.hist.length - 1][2]]);
  }
  return { log, ...simOut(s) };
};
scenes['sim/schmitt'] = () => {
  const s = new Sim(),
    log: number[][] = [];
  for (const vin of [2.5, 0.5, 1.0, 1.8, 3.0, 3.4, 3.0, 2.0, 1.5, 1.6, 0.2, 7]) {
    s.run(1e-2, 0.2, CIR.schmitt.env(valsOf('schmitt', { vin }), ON));
    log.push([vin, s.q, s.hist[s.hist.length - 1][1], s.edges.length]);
  }
  return { log, edges: s.edges };
};
scenes['sim/reset'] = () => {
  const v = valsOf('dark', { lux: 0.5, c1: 1e-7 }),
    s = drive('dark', v, 30, 5e-3, 0.1);
  const bright = drive('dark', valsOf('dark', { lux: 100, c1: 1e-7 }), 30, 5e-3, 0.1);
  return { dark: simOut(s), bright: simOut(bright), rstDark: rstV(v), rstBright: rstV(valsOf('dark', { lux: 100 })) };
};
scenes['sim/measure 空'] = () => {
  const s = new Sim();
  const e = CIR.astable.env(valsOf('astable'), ON);
  const empty = s.measure();
  s.run(1e-4, 1e-3, e);
  return { empty, early: s.measure(), first: s.first, edges: s.edges.length };
};

/* circuits */
scenes['circuits/定数'] = () => ({
  VF,
  RL,
  RPU,
  RVR,
  R3,
  ldr: [0.1, 1, 10, 100, 1000].map(ldr),
  rst: [0.1, 1, 10, 100, 1000].map((lux) => rstV(valsOf('dark', { lux }))),
  list: CIRCUITS.map((c) => [c.id, c.name, c.kind, c.keys.join(','), c.use.join('/'), c.ch2]),
  def: CIRCUITS.map((c) => c.def),
  same: IDS.every((id) => CIR[id].id === id),
});
for (const id of IDS) {
  scenes[`circuits/${id} 環境と式`] = () => {
    const v = valsOf(id),
      c = CIR[id];
    return {
      env: c.env(v, ON),
      timing: c.timing(v),
      bigC: c.timing(valsOf(id, { c1: 1e-5, r1: 47e3 })),
    };
  };
}
scenes['circuits/式の特殊な値'] = () => ({
  /* しきい値が電源電圧以上なら式が空になる（vco で cv ≧ vcc は min で VCC に切られる） */
  vcoClamp: CIR.vco.timing(valsOf('vco', { cv: 9 })),
  vcoLow: CIR.vco.timing(valsOf('vco', { cv: 1 })),
  vcoEnv: CIR.vco.env(valsOf('vco', { cv: 9 }), ON).U,
  lowVcc: CIRCUITS.map((c) => c.timing(valsOf(c.id, { vcc: 1.8 }))),
  envOff: CIR.mono.env(valsOf('mono'), { power: false, trig: true, rst: true }),
  pwm: [0, 10, 50, 90, 100].map((pos) => CIR.pwm.timing(valsOf('pwm', { pos }))),
  diode: CIR.diode.timing(valsOf('diode')),
  mono: [1e3, 1e5].map((r1) => CIR.mono.timing(valsOf('mono', { r1 }))),
});
/** 状態を作る: 回路を run で進め、その瞬間の state を返す */
const stateOf = (id: CirId, over: Partial<Vals>, frames: number, live: (i: number) => Live) => {
  const v = valsOf(id, over),
    s = drive(id, v, frames, 1e-3, 8e-3, live);
  return { q: s.q, vc: s.vc, ...CIR[id].state(v, s, live(frames - 1)) };
};
for (const id of IDS) {
  scenes[`circuits/${id} 状態`] = () => {
    const press = (i: number): Live => ({ power: true, trig: i % 20 < 4, rst: false });
    return {
      run: stateOf(id, {}, 17, id === 'mono' || id === 'bistable' ? press : () => ON),
      off: stateOf(id, {}, 25, (i) => ({ power: i < 20, trig: false, rst: false })),
      resetHeld: stateOf(id, {}, 10, () => ({ power: true, trig: true, rst: true })),
    };
  };
}
scenes['circuits/状態 つまみ'] = () => ({
  pwm: [0, 100].map((pos) => stateOf('pwm', { pos }, 23, () => ON)),
  vco: [1, 8].map((cv) => stateOf('vco', { cv }, 23, () => ON)),
  schmitt: [0, 4].map((vin) => stateOf('schmitt', { vin }, 12, () => ON)),
  dark: [0.5, 1000].map((lux) => stateOf('dark', { lux, c1: 1e-7 }, 23, () => ON)),
});

/* schematic */
scenes['schematic/SHAPE_KEYS'] = () => SHAPE_KEYS;
for (const id of IDS) {
  scenes[`schematic/${id} 図`] = () => {
    const d = drawCircuit(id, valsOf(id));
    return {
      svg: str(d.svg),
      len: d.svg.length,
      ids: [...d.svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]),
      nets: [...new Set([...d.svg.matchAll(/data-n="([^"]+)"/g)].map((m) => m[1]))].sort(),
      btns: [...d.svg.matchAll(/data-btn="([^"]+)"/g)].map((m) => m[1]),
      branches: d.branches.map((b) => [b.k, b.p.length, b.p.reduce((s, l) => s + l.length, 0)]),
      pot: d.pot ?? null,
      segs: segOut(d.branches),
    };
  };
}
scenes['schematic/つまみで変わる図'] = () => {
  const dig = (id: CirId, over: Partial<Vals>) => {
    const d = drawCircuit(id, valsOf(id, over));
    return { svg: str(d.svg), pot: d.pot ?? null, branches: d.branches.length };
  };
  return {
    pwm: [0, 50, 100].map((pos) => dig('pwm', { pos })),
    vco: [0.5, 3.3, 9].map((cv) => dig('vco', { cv })),
    vcoVcc: dig('vco', { vcc: 9 }),
    schmitt: [0, 2.5, 5, 9].map((vin) => dig('schmitt', { vin })),
    /* つまみに関係のない値を変えても図は変わらない */
    plain: drawCircuit('astable', valsOf('astable', { r1: 1e3 })).svg === drawCircuit('astable', valsOf('astable')).svg,
  };
};
scenes['schematic/segments'] = () => {
  const p = (...a: number[]): Pt[] => {
    const o: Pt[] = [];
    for (let i = 0; i + 1 < a.length; i += 2) o.push([a[i], a[i + 1]]);
    return o;
  };
  return {
    empty: segOut([]),
    single: segOut([{ k: 'a', p: [p(0, 0, 10, 0)] }]),
    /* 別の枝の頂点が線の途中にあれば、そこで切る。逆向きの枝は向き -1 で同じ線分に付く */
    crossing: segOut([
      { k: 'a', p: [p(0, 0, 10, 0)] },
      { k: 'b', p: [p(5, 0, 5, 5)] },
      { k: 'c', p: [p(10, 0, 0, 0)] },
    ]),
    zeroLength: segOut([{ k: 'a', p: [p(1, 1, 1, 1, 4, 1)] }]),
    diagonal: segOut([
      { k: 'a', p: [p(0, 0, 4, 4)] },
      { k: 'b', p: [p(2, 2, 2, 6)] },
    ]),
    split: segOut([{ k: 'a', p: [p(0, 0, 4, 0), p(8, 0, 12, 0)] }]),
  };
};

/* flow */
scenes['flow/pxPerSec'] = () => ({
  i: [0, 1e-7, 9.9e-7, 1e-6, 1e-5, 1e-4, 1e-3, 5e-3, 0.02, 0.2, 2].map(pxPerSec),
  sign: pxPerSec(-0.02) === pxPerSec(0.02),
  min: pxPerSec(1e-6),
  nan: Number.isNaN(pxPerSec(Number.NaN)),
});

export default scenes;
