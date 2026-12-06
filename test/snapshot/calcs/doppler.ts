/**
 * doppler の計算の固定。kin（放射時刻・マッハ数・すれ違い）・prop（音源の位置の記録・解の探索・可変遅延線の伝搬）・sources（音源の波形表・サイレン・警笛・正弦波・回転数）。
 * 伝搬は fs 8000 Hz で 1 秒足らずを刻みごとに進め、出力を連結して固定する。
 * 対象外: audio・worklet（音の出力）、params（別の固定）、sources の Engine クラス（EngineSim の音を作る。エンジンの回転数の式 engineRpm は通す）
 */
import {
  ampFactor,
  DOPPLER_EPS,
  emissions,
  machAngle,
  type Pass,
  passAt,
  passLimits,
  ratioHeadOn,
  vec,
} from '../../../src/tools/doppler/kin';
import {
  findRoots,
  MIP_N,
  PROP0,
  Propagator,
  type PropSet,
  type Root,
  TICK,
  Track,
} from '../../../src/tools/doppler/prop';
import {
  engineRpm,
  HORN,
  Horn,
  makeSource,
  paOf,
  SIREN,
  Siren,
  SOURCES,
  sourceOf,
  Tone,
  waveTable,
} from '../../../src/tools/doppler/sources';
import type { Scenes } from '../support';

const scenes: Scenes = {};
const C = 343.2;

/* kin */
scenes['kin/emissions 亜音速'] = () => ({
  向かってくる: emissions(vec(0, 0), vec(30, 0), vec(100, 0), vec(0, 0), C),
  遠ざかる: emissions(vec(0, 0), vec(-30, 0), vec(100, 0), vec(0, 0), C),
  横: emissions(vec(0, 0), vec(30, 0), vec(0, 50), vec(0, 0), C),
  聞き手も動く: emissions(vec(0, 0, 1), vec(20, 5, 0), vec(80, 10, 1.5), vec(-10, 0, 0), C),
});
scenes['kin/emissions 超音速と音速ちょうど'] = () => ({
  超音速の前方: emissions(vec(0, 0), vec(600, 0), vec(300, 20), vec(0, 0), C),
  超音速で遠ざかる: emissions(vec(0, 0), vec(600, 0), vec(-300, 20), vec(0, 0), C),
  音速ちょうどで近づく: emissions(vec(0, 0), vec(C, 0), vec(100, 0), vec(0, 0), C),
  音速ちょうどで遠ざかる: emissions(vec(0, 0), vec(C, 0), vec(-100, 0), vec(0, 0), C),
  同じ位置: emissions(vec(1, 1), vec(10, 0), vec(1, 1), vec(0, 0), C),
});
scenes['kin/machAngle と ratioHeadOn'] = () => ({
  machAngle: [0.5, 1, 1.5, 2, 5].map(machAngle),
  ratioHeadOn: [0, 0.1, 0.5, 0.9].map(ratioHeadOn),
});
scenes['kin/ampFactor'] = () => ({
  通常: [ampFactor(10, 0), ampFactor(10, 0.5), ampFactor(10, -0.5), ampFactor(0.1, 0)],
  コーン付近: [ampFactor(10, 1), ampFactor(10, 0.95), ampFactor(10, 1.05), ampFactor(10, 2)],
  引数: [ampFactor(10, 0, 5, 2), ampFactor(1, 0, 1, 4), ampFactor(10, 0.5, 1, 1, 0.8)],
  DOPPLER_EPS,
});
scenes['kin/passAt'] = () => {
  const p: Pass = { v: 25, d: 10, c: C, hs: 1, hl: 1.5 };
  return Object.fromEntries([-2, -0.5, 0, 0.5, 2].map((t) => [`t=${t}`, passAt(p, t)]));
};
scenes['kin/passAt 聞き手が動く・超音速'] = () => ({
  聞き手が動く: passAt({ v: 20, d: 8, c: C, u: 5 }, 1),
  超音速: [-0.2, 0, 0.2, 0.6].map((t) => passAt({ v: 500, d: 20, c: C }, t)),
});
scenes['kin/passLimits'] = () => [10, 30, 100].map((v) => passLimits({ v, d: 10, c: C }));

/* prop: Track と findRoots */
scenes['prop/Track'] = () => {
  const t = new Track(8);
  for (let i = 0; i < 12; i++) t.push(i * 2, i % 3, i === 6);
  return {
    head: t.head,
    oldest: t.oldest,
    vmax: t.vmax,
    x: [4, 8, 11].map((k) => t.xAt(k)),
    y: [4, 8, 11].map((k) => t.yAt(k)),
    seg: [4, 5, 6, 7, 11].map((k) => t.segAt(k)),
    at: [t.at(8), t.at(8.25), t.at(10.5), t.at(11.5)],
  };
};
scenes['prop/Track 256 刻みで vmax を測り直す'] = () => {
  const t = new Track(16);
  t.push(0, 0);
  t.push(500, 0);
  for (let i = 2; i < 300; i++) t.push(500 + i, 0);
  return { head: t.head, vmax: t.vmax };
};
const track = (n: number, vx: number, x0 = 0, jumpAt = -1): Track => {
  const t = new Track(n);
  for (let i = 0; i < n; i++) t.push(x0 + vx * i, 0, i === jumpAt);
  return t;
};
scenes['prop/findRoots'] = () => {
  const out: Root[] = [];
  const cT = (C * TICK) / 8000;
  return {
    亜音速: findRoots(track(100, 0.5), 99, 40, 3, 0.5, cT, out).map((r) => ({ ...r })),
    超音速: findRoots(track(100, 3), 99, 330, 5, 0, cT, []).map((r) => ({ ...r })),
    瞬間移動をまたぐ: findRoots(track(100, 0.5, 0, 50), 99, 40, 3, 0, cT, []).map((r) => ({ ...r })),
    解なし: findRoots(track(20, 0.5), 19, 5000, 0, 0, cT, []).length,
    'out の長さ': out.length,
  };
};

/* prop: Propagator */
/** 正弦波を音源にして、位置の関数 pos(i)・聞き手 (lx, ly) で ticks 刻み進め、聞き手の音を連結する */
function run(
  set: PropSet,
  ticks: number,
  pos: (i: number) => [number, number, boolean],
  lx: number,
  ly: number,
  fs = 8000,
  seconds = 0.5,
) {
  const p = new Propagator(fs, seconds, set),
    out = new Float32Array(ticks * TICK),
    src = new Float32Array(TICK),
    buf = new Float32Array(TICK),
    counts: number[] = [];
  for (let i = 0; i < ticks; i++) {
    for (let j = 0; j < TICK; j++) src[j] = Math.sin((2 * Math.PI * 600 * (i * TICK + j)) / fs);
    const [sx, sy, jump] = pos(i);
    p.advance(src, sx, sy, jump, lx, ly, buf);
    out.set(buf, i * TICK);
    counts.push(p.count);
  }
  return { out, counts, main: p.main, count: p.count, head: p.track.head };
}
scenes['prop/Propagator 亜音速の通過'] = () => {
  const r = run(PROP0, 60, (i) => [-40 + i * 1.2, 0, false], 0, 10);
  return { out: r.out, counts: r.counts.slice(0, 60), main: r.main, head: r.head };
};
scenes['prop/Propagator 地面の反射なし・吸収なし'] = () => {
  const r = run({ ...PROP0, ground: 0, absorb: false }, 40, (i) => [-20 + i, 0, false], 0, 10);
  return { out: r.out, main: r.main, count: r.count };
};
scenes['prop/Propagator 超音速'] = () => {
  const r = run({ ...PROP0, ground: 0.5 }, 60, (i) => [-60 + i * 4, 0, false], 0, 8);
  return { out: r.out, counts: r.counts, main: r.main };
};
scenes['prop/Propagator 瞬間移動'] = () => {
  const r = run(PROP0, 50, (i) => [(i % 25) * 1.5, 0, i % 25 === 0], 10, 5);
  return { out: r.out, counts: r.counts, main: r.main };
};
scenes['prop/Propagator 設定の変更'] = () => {
  const still = (): [number, number, boolean] => [0, 0, false];
  const warm = run({ ...PROP0, air: { t: 30, rh: 20 } }, 40, still, 60, 0),
    cold = run({ ...PROP0, air: { t: -10, rh: 80 } }, 40, still, 60, 0),
    off = run({ ...PROP0, absorb: false }, 40, still, 60, 0);
  const p = new Propagator(8000, 0.25);
  p.setAir({ ...PROP0, air: { t: -10, rh: 80 } });
  return { warm: warm.out, cold: cold.out, 吸収なし: off.out, set: p.set, MIP_N };
};

/* sources */
scenes['sources/一覧'] = () => ({
  SOURCES,
  sourceOf: [sourceOf('horn'), sourceOf('なし')],
  paOf: [0, 60, 105, 120].map(paOf),
  SIREN,
  HORN,
});
scenes['sources/waveTable'] = () => ({
  基本: waveTable(500, 8000, (n) => (n === 1 ? 1 : 0), 1),
  倍音: waveTable(400, 16000, (n) => 1 / n),
  余裕大: waveTable(300, 8000, (n) => 1 / n, 4),
  倍音なし: waveTable(5000, 8000, (n) => 1 / n, 4),
});
const take = (s: { step(): number }, n: number) => Float32Array.from({ length: n }, () => s.step());
scenes['sources/Siren'] = () => {
  const s = new Siren(8000);
  const a = take(s, 6000),
    f0a = s.f0();
  const b = take(s, 6000);
  return { 前半: a, 後半: b, f0: [f0a, s.f0()], '深さ 0': take(new Siren(8000, 0), 200), spec: s.spec };
};
scenes['sources/Horn と Tone'] = () => {
  const h = new Horn(8000),
    t = new Tone(8000, 440);
  const ha = take(h, 1000),
    ta = take(t, 1000);
  t.f = 880;
  return { horn: ha, hornF0: h.f0(), tone: ta, tone880: take(t, 1000), toneF0: t.f0() };
};
scenes['sources/makeSource'] = () => {
  const out: Record<string, unknown> = {};
  for (const id of ['siren', 'horn', 'tone'] as const) {
    const s = makeSource(id, 8000);
    s.speed(20);
    out[id] = { spec: s.spec.v, f0: s.f0(), x: take(s, 300) };
  }
  return out;
};
scenes['sources/engineRpm'] = () =>
  Object.fromEntries([0, 1, 3, 6, 10, 15, 20, 30, 40, 60, -15].map((v) => [`${v} m/s`, engineRpm(v)]));
export default scenes;
