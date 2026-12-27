/** 間欠泉の計算: 沸点の式、縦穴のモデルの噴出、「もしも」、地図の値、噴き上がる条件の一覧、文言 */
import { describe, expect, it } from 'vitest';
import { measure } from '../scripts/lib/geyser-regime';
import { CASE_IDS, CASES, type CaseId, clockWords, conditionsOf, gapWords, SPOTS } from '../src/tools/geyser/cases';
import { checksOf } from '../src/tools/geyser/checklist';
import { NECK } from '../src/tools/geyser/conduit';
import { type EruptionRecord, Geyser, HEAD, USUAL } from '../src/tools/geyser/model';
import { onsetWords } from '../src/tools/geyser/onset';
import { CELLS, HEAT, INFLOW, KINDS } from '../src/tools/geyser/range';
import { regimeOf } from '../src/tools/geyser/regimes';
import regimes from '../src/tools/geyser/regimes.json';
import { Session } from '../src/tools/geyser/session';
import { jet, latentHeat, psat, steamDensity, tsat, waterDensity } from '../src/tools/geyser/steam';

const open = (id: CaseId): Session => {
  const s = new Session(conditionsOf(id), !!CASES[id].offMap);
  while (!s.ready) s.work(50);
  return s;
};
const samples = new Map<CaseId, EruptionRecord | null>();
const sample = (id: CaseId): EruptionRecord => {
  if (!samples.has(id)) samples.set(id, open(id).sample);
  const e = samples.get(id);
  if (!e) throw new Error(`${id} が噴かない`);
  return e;
};

describe('水と蒸気の性質', () => {
  it('飽和の温度と圧力が IAPWS R7-97 の検算値に合う', () => {
    expect(tsat(0.1e6) + 273.15).toBeCloseTo(372.755919, 5);
    expect(tsat(1e6) + 273.15).toBeCloseTo(453.035632, 5);
    expect(psat(300 - 273.15) / 1e6).toBeCloseTo(0.353658941e-2, 10);
    expect(psat(500 - 273.15) / 1e6).toBeCloseTo(2.63889776, 7);
  });
  it('標高 2,245 m の地表の沸点は約 93 °C、標高 0 m では 100 °C', () => {
    expect(tsat(USUAL.patm)).toBeCloseTo(92.5, 0);
    expect(tsat(101325)).toBeCloseTo(100, 1);
  });
  it('100 °C の水と蒸気の値が蒸気表に近い', () => {
    for (const [t, rho] of [
      [80, 971.8],
      [100, 958.4],
      [120, 943.1],
    ])
      expect(Math.abs(waterDensity(t) - rho)).toBeLessThan(1.5);
    expect(steamDensity(101325, 100)).toBeCloseTo(0.598, 2);
    expect(latentHeat(100) / 1e6).toBeCloseTo(2.257, 1);
  });
  it('狭い所を通る量は、外の圧力を下げてもある所で頭打ちになる', () => {
    const at = (pb: number): number => jet(2e5, 118, 0.01, pb).flux;
    expect(at(1.99e5)).toBeLessThan(at(1.8e5));
    expect(at(0.5e5)).toBeCloseTo(at(0.3e5), 6);
    expect(jet(2e5, 118, 0.01, 0.8e5).speed).toBeGreaterThan(jet(2e5, 118, 0.01, 1.2e5).speed);
  });
});

describe('縦穴の模型', () => {
  it('ふだんの条件では、オールドフェイスフルの実測に近い周期で噴く', () => {
    const e = sample('usual');
    expect(e.gap / 60).toBeGreaterThan(90);
    expect(e.gap / 60).toBeLessThan(112);
    expect(e.length / 60).toBeGreaterThan(1.5);
    expect(e.length / 60).toBeLessThan(5.5);
    expect(e.height).toBeGreaterThan(32);
    expect(e.height).toBeLessThan(55);
    expect(e.out / 960).toBeGreaterThan(24);
    expect(e.out / 960).toBeLessThan(31);
  });
  it('噴く前の水面は狭い所を少し越えて止まり、底の水は 100 °C を大きく超える', () => {
    const s = open('usual'),
      { start } = s;
    expect(start).not.toBeNull();
    expect(start?.levelBefore).toBeGreaterThanOrEqual(HEAD - 0.1);
    expect(start?.levelBefore).toBeLessThan(NECK);
    expect(start?.temp[0]).toBeGreaterThan(112);
    expect(start?.temp[0]).toBeLessThan(122);
  });
  it('噴き始める瞬間には、水面が噴き上がる線まで下がり、沸点も下がっている', () => {
    const s = open('usual'),
      e = s.start;
    if (!e) throw new Error('噴いていない');
    expect(e.need.ready).toBeGreaterThanOrEqual(1);
    expect(e.level).toBeGreaterThanOrEqual(e.need.level - 0.02);
    expect(e.level).toBeGreaterThan(e.levelBefore);
    for (let k = 0; k < e.boil.length; k++) {
      expect(e.boil[k]).toBeLessThanOrEqual(e.boilBefore[k]);
      expect(e.boilBare[k]).toBeLessThanOrEqual(e.boil[k]);
    }
  });
  it('噴き上がる線を求めても、縦穴の中の状態を変えない', () => {
    const { g } = open('usual'),
      before = JSON.stringify([g.level, [...g.temp], [...g.boil], [...g.fill]]);
    g.need();
    expect(JSON.stringify([g.level, [...g.temp], [...g.boil], [...g.fill]])).toBe(before);
  });
  it('格子の数を変えても、間隔と長さがほぼ変わらない', () => {
    const of = (steps: number): EruptionRecord => {
      const g = new Geyser(USUAL, { steps, warm: 96 });
      while (g.eruptions.length < 2 || g.erupting) g.step(g.erupting ? 1 : 5);
      return g.eruptions[1];
    };
    const base = sample('usual');
    for (const n of [22, 44]) {
      const e = of(n);
      expect(Math.abs(e.gap / base.gap - 1), `格子 ${n}`).toBeLessThan(0.15);
      expect(Math.abs(e.length / base.length - 1), `格子 ${n}`).toBeLessThan(0.15);
    }
  });
  it('どの条件でも、始まった直後に終わる噴出が混じらない', () => {
    for (const id of ['usual', 'hot', 'sea'] as const) {
      const { g } = open(id);
      while (g.eruptions.length < 6 || g.erupting) g.step(g.erupting ? 1 : 5);
      for (const e of g.eruptions) expect(e.out / 960, id).toBeGreaterThan(20);
    }
  });
  it('底に熱がなければ噴かず、水面は止まる', () => {
    const g = new Geyser({ ...USUAL, heat: 0 });
    for (let t = 0; t < 8 * 3600; t += 10) g.step(10);
    expect(g.eruptions).toHaveLength(0);
    expect(g.level).toBeCloseTo(HEAD, 0);
  });
});

describe('「もしも」', () => {
  const usual = sample('usual');
  it('狭い所を広げると、短く低い噴出になる', () => {
    const e = sample('wide');
    expect(e.length).toBeLessThan(usual.length / 3);
    expect(e.height).toBeLessThan(usual.height);
  });
  it('水を半分にするか冷たくすると、間隔が 1.5 倍以上に延びる', () => {
    for (const id of ['half', 'cold'] as const) expect(sample(id).gap).toBeGreaterThan(usual.gap * 1.5);
  });
  it('熱を 2 倍にすると間隔が縮み、標高を下げると延びる', () => {
    expect(sample('hot').gap).toBeLessThan(usual.gap);
    expect(sample('sea').gap).toBeGreaterThan(usual.gap);
  });
  it('横の空洞をなくすと噴かず、一覧でしぶきが欠けていると示す', () => {
    const s = open('solid');
    expect(s.erupts).toBe(false);
    expect(checksOf(s).items.map((i) => i.state)).toEqual(['done', 'done', 'fail']);
  });
  it('地図の区分が当てはまらないのは、水と熱の量のほかを変える項目だけ', () => {
    for (const id of CASE_IDS) {
      const { change, offMap } = CASES[id],
        only = Object.keys(change).every((k) => k === 'inflow' || k === 'heat');
      expect(!offMap, id).toBe(only);
    }
  });
});

describe('熱と水の地図', () => {
  it('格子点の値が、いまの模型を動かした結果と合う', () => {
    for (const [row, col] of [
      [6, 9],
      [12, 1],
      [0, 12],
      [9, 11],
    ]) {
      const [kind, gap] = measure(INFLOW.value(col / (CELLS - 1)), HEAT.value(row / (CELLS - 1))),
        [k, g] = regimes[row * CELLS + col];
      expect(KINDS[kind], `行 ${row}・列 ${col}`).toBe(KINDS[k]);
      expect(Math.abs(gap - g)).toBeLessThanOrEqual(g * 0.02);
    }
  });
  it('例の 4 つの点は、それぞれの名前の区分に入る', () => {
    for (const s of SPOTS) expect(regimeOf(s.inflow, s.heat).kind).toBe(s.v);
  });
  it('ふだんの条件の間隔は、模型の値に近い', () => {
    expect(Math.abs(regimeOf(USUAL.inflow, USUAL.heat).gap - sample('usual').gap / 60)).toBeLessThan(10);
  });
});

describe('噴き上がる条件の一覧', () => {
  it('溜まる・温まる・しぶきの順に済み、噴き始める瞬間に 3 つがそろう', () => {
    const s = open('usual'),
      seen: string[] = [];
    s.play(0.016, true, false);
    for (let i = 0; i < 60 * 240 && s.onset === null; i++) {
      s.play(1 / 60, true, false);
      if (s.onset !== null) break;
      const k = checksOf(s)
        .items.map((x) => x.state || '-')
        .join();
      if (seen.at(-1) !== k) seen.push(k);
    }
    expect(s.onset).toBe(0);
    expect(seen.at(-1)).toBe('done,done,now');
    s.onset = 9;
    expect(checksOf(s)).toMatchObject({ title: '一斉に沸いて噴き上がる', warm: 1 });
    expect(checksOf(s).items.every((x) => x.state === 'done')).toBe(true);
  });
  it('「次の噴出へ」で噴き始める瞬間へ進み、止まっている間に押すと噴き上がる', () => {
    const s = open('usual'),
      n = s.g.eruptions.length;
    s.skip();
    expect(s.onset).toBe(0);
    expect(s.g.eruptions).toHaveLength(n + 1);
    s.skip();
    expect(s.onset).toBeNull();
    expect(s.g.erupting).toBe(true);
    expect(s.g.eruptions).toHaveLength(n + 1);
    s.skip();
    expect(s.onset).toBe(0);
    expect(s.g.eruptions).toHaveLength(n + 2);
    expect(s.last).toBe(s.g.eruptions[n]);
  });
  it('噴き始める瞬間の説明は、水温の上から下へ移る沸点を引く', () => {
    const s = open('usual'),
      e = s.start;
    if (!e) throw new Error('噴いていない');
    const [, before, boil, water] =
      /沸点が ([\d.]+) °C から ([\d.]+) °C に下がる。水は ([\d.]+) °C/.exec(onsetWords(s.g, e, 4)) ?? [];
    expect(Number(before)).toBeGreaterThan(Number(boil));
    expect(Number(water)).toBeGreaterThan(Number(boil));
  });
});

describe('文言', () => {
  it('間隔と経過', () => {
    expect([98.3, 179, 200, 660].map(gapWords)).toEqual(['98 分', '179 分', '3.3 時間', '11 時間']);
    expect(clockWords(3 * 3600 + 5 * 60 + 9.9)).toBe('3:05:09');
  });
});
