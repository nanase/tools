/** 閉そくと信号の計算: 信号の並び、最短の発車間隔、列車どうしの間隔、遅れの広がり */
import { describe, expect, it } from 'vitest';
import { minHeadway } from '../src/tools/train-signal/headway';
import { tagText } from '../src/tools/train-signal/labels';
import { brake, chain, IDLE, kmh, LIMIT, MARGIN, VMAX } from '../src/tools/train-signal/line';
import { HALT, Model, T0, T1 } from '../src/tools/train-signal/model';
import { makeNet, type SceneId } from '../src/tools/train-signal/net';
import { SCENES } from '../src/tools/train-signal/scenes';
import { LATE, type Mode, type Setup, simulate, stateAt } from '../src/tools/train-signal/sim';

const setup = (o: Partial<Setup> = {}): Setup => ({
  mode: 'fixed',
  headway: 135,
  dwell: 40,
  blocks: 3,
  slack: 5,
  ...o,
});
const model = (id: SceneId, o: Partial<Setup> = {}, sec = 120): Model => {
  const s = SCENES.find((q) => q.v === id);
  if (!s) throw new Error(id);
  return new Model(setup({ headway: s.headway, ...o }), id, sec);
};
/** 停車駅ごとの、予定の発車からの遅れ [s] */
const late = (m: Model, k: number): number[] => m.run.tracks[k].dep.map((d, i) => d - m.planDep(k, i));
const late0 = (m: Model): number[] => m.run.tracks.map((_, k) => Math.max(0, ...late(m, k).slice(0, 4)));

describe('信号の並び', () => {
  it('80 km/h から止まる距離が、空走とブレーキの距離の和になる', () => {
    expect(brake(VMAX)).toBeCloseTo(80 ** 2 / (2 * 2.5 * 3.6), 6);
    expect(VMAX * IDLE + brake(VMAX)).toBeCloseTo(422, 0);
  });
  it('どの長さの区間でも、停止信号の手前で止まれるように並ぶ', () => {
    for (const len of [195, 210, 230, 300, 420, 560, 1100]) {
      const at = Array.from({ length: 12 }, (_, i) => i * len),
        shown = chain(at)[11];
      expect(shown[0], `${len} m`).toBe(0);
      expect(shown[shown.length - 1], `${len} m`).toBe(4);
      for (let k = 1; k < shown.length; k++) {
        expect(shown[k], `${len} m の ${k} つ手前`).toBeGreaterThan(shown[k - 1]);
        /* 信号の速度で入り、次の信号の速度まで落とせる */
        const need = LIMIT[shown[k]] * IDLE + brake(LIMIT[shown[k]], LIMIT[shown[k - 1]]) + (k === 1 ? MARGIN : 0);
        expect(need, `${len} m の ${k} つ手前`).toBeLessThanOrEqual(len);
      }
    }
  });
  it('区間が短いほど、停止と進行の間の段階が増える', () => {
    const steps = (len: number): number => chain(Array.from({ length: 12 }, (_, i) => i * len))[11].length;
    expect([steps(560), steps(300), steps(210)]).toEqual([3, 4, 4]);
  });
});

describe('最短の発車間隔', () => {
  const min = (o: Partial<Setup>): number => model('rush', o).min;

  it('区間を短くするほど縮み、移動閉そくがいちばん短い', () => {
    const fixed = [1, 2, 3, 4].map((blocks) => min({ blocks }));
    for (let i = 1; i < 4; i++) expect(fixed[i]).toBeLessThan(fixed[i - 1]);
    expect(min({ mode: 'moving' })).toBeLessThan(fixed[3]);
    /* 解説に書いた値 */
    expect(fixed.map(Math.ceil)).toEqual([167, 144, 128, 123]);
    expect(Math.ceil(min({ mode: 'moving' }))).toBe(104);
  });
  it('停車時間を延ばすと、その分だけ延びる', () => {
    expect(min({ dwell: 60 }) - min({ dwell: 40 })).toBeCloseTo(20, 0);
  });
  it.each<[Mode, number]>([
    ['fixed', 1],
    ['fixed', 3],
    ['moving', 3],
  ])('%s・%d 区間で、最短より長ければ遅れず、短ければ後の列車ほど遅れる', (mode, blocks) => {
    const net = makeNet('rush', blocks),
      s = setup({ mode, blocks }),
      free = simulate(net, s, [{ start: 0, legs: ['a'], way: 0 }], 1500, { plan: true, bare: true }).tracks[0],
      base = minHeadway(net.legs.a, free, mode),
      drift = (h: number): number => {
        const list = Array.from({ length: 10 }, (_, k) => ({ start: k * h, legs: ['a'], way: 0 as const })),
          r = simulate(net, s, list, 10 * h + 1500, { plan: true, bare: true }),
          dep = (k: number): number => r.tracks[k].dep[3] - free.dep[3];
        return dep(9) - dep(0) - 9 * h;
      };
    expect(drift(Math.ceil(base) + 3)).toBeLessThan(2);
    expect(drift(Math.floor(base) - 25)).toBeGreaterThan(20);
  });
});

describe('列車どうしの間隔', () => {
  const cases = SCENES.flatMap(({ v, wide }) =>
    (['fixed', 'moving'] as const).flatMap((mode) =>
      (wide ? [270, 400] : [120, 200]).map((headway, i): [SceneId, Mode, number, number] => [
        v,
        mode,
        headway,
        i ? 1 : 4,
      ]),
    ),
  );
  it.each(cases)('%s・%s・間隔 %d 秒・%d 区間で、列車が重ならず、行き詰まらない', (id, mode, headway, blocks) => {
    const { run } = model(id, { mode, headway, blocks, dwell: 20, slack: 0 }, 300),
      bad: string[] = [];
    for (let t = 0; t <= T1; t += 5) {
      const at = new Map<number, [number, number]>(),
        ways = new Map<number, number>();
      run.tracks.forEach((_, k) => {
        const s = stateAt(run, k, t);
        if (!s) return;
        const lo = Math.min(s.head, s.tail),
          hi = Math.max(s.head, s.tail);
        for (const r of new Set(s.leg.secs.flat())) {
          const q = run.net.res[r];
          if (Math.min(hi, q.hi) - Math.max(lo, q.lo) <= 0.5) continue;
          const o = at.get(r);
          if (o && (mode === 'fixed' || Math.min(o[1], hi) > Math.max(o[0], lo) + 0.5)) bad.push(`${t} 秒 ${q.id}`);
          at.set(r, [lo, hi]);
          if (q.group < 0) continue;
          if ((ways.get(q.group) ?? s.leg.dir) !== s.leg.dir) bad.push(`${t} 秒 単線 ${q.group}`);
          ways.set(q.group, s.leg.dir);
        }
      });
    }
    expect(bad).toEqual([]);
    for (const tr of run.tracks) {
      let still = 0,
        worst = 0;
      for (const v of tr.v) {
        still = v ? 0 : still + 1;
        worst = Math.max(worst, still);
      }
      expect(worst).toBeLessThan(900);
    }
  });
});

describe('遅れの広がり', () => {
  it('どの例も、発車を遅らせなければ初めの条件で遅れない', () => {
    for (const { v } of SCENES) {
      const m = model(v);
      m.clear();
      expect(m.tight, v).toBe(false);
      expect(m.summary().late, v).toEqual([0, 0]);
      expect(m.summary().halts, v).toBe(0);
    }
  });
  it('選んだ列車の発車が、指定した秒数だけ遅れる', () => {
    for (const { v } of SCENES)
      for (const sec of [30, 120]) {
        const m = model(v, {}, sec),
          { train, stop } = m.holds[0];
        /* 計算の刻みと、進路を取るまでの分だけ余る */
        expect(late(m, train)[stop] - sec, `${v} ${sec} 秒`).toBeGreaterThanOrEqual(-1);
        expect(late(m, train)[stop] - sec, `${v} ${sec} 秒`).toBeLessThan(4);
      }
  });
  it('後の列車ほど遅れが小さく、発車間隔に余裕があるほど少ない本数で収まる', () => {
    const count = (headway: number): number => {
      const m = model('rush', { headway }),
        d = late0(m).slice(m.holds[0].train);
      for (let k = 1; k < d.length; k++) expect(d[k]).toBeLessThanOrEqual(d[k - 1]);
      return d.filter((x) => x > LATE).length;
    };
    const n = [135, 150, 180].map(count);
    expect(n[0]).toBeGreaterThan(n[1]);
    expect(n[1]).toBeGreaterThan(n[2]);
  });
  it('続く列車の遅れは、解説の式のとおり 1 本ごとに同じだけ減る', () => {
    for (const [headway, step] of [
      [135, 35],
      [180, 80],
    ]) {
      const m = model('rush', { headway }),
        { train, stop } = m.holds[0],
        d = [0, 1, 2].map((k) => late(m, train + k)[stop]);
      for (let k = 1; k < 3; k++) expect(Math.abs(d[k] - Math.max(0, d[k - 1] - step))).toBeLessThan(5);
    }
  });
  it('停車時間の余裕があると、遅れた列車が駅ごとに取り戻す', () => {
    const m = model('rush', { slack: 15 }),
      { train } = m.holds[0],
      d = late(m, train);
    expect(d[2]).toBeCloseTo(d[1] - 15, 0);
    expect(d[3]).toBeCloseTo(d[2] - 15, 0);
  });
  it('複線では反対の向きへ広がらず、単線と折り返しでは広がる', () => {
    expect(model('double').summary().late[1]).toBe(0);
    expect(model('single').summary().late[1]).toBeGreaterThan(0);
    expect(model('turn').summary().late[1]).toBeGreaterThan(0);
  });
  it('移動閉そくでは、遅れる本数が固定閉そくより増えない', () => {
    for (const { v } of SCENES) {
      const sum = (mode: Mode): number =>
        model(v, { mode })
          .summary()
          .late.reduce((a, b) => a + b);
      expect(sum('moving'), v).toBeLessThanOrEqual(sum('fixed'));
    }
  });
  it('発車間隔が最短を割ると、遅らせなくても遅れると知らせる', () => {
    const m = model('rush');
    m.set({ headway: 100 });
    m.clear();
    expect(m.tight).toBe(true);
    expect(m.summary().late[0]).toBeGreaterThan(5);
  });
  it('注意は、発車を遅らせなくても遅れるときだけ出す', () => {
    /* 途中で減速しても遅れないなら出さない */
    expect(model('rush', { headway: 110 }).tight).toBe(false);
    expect(model('rush').tight).toBe(false);
    expect(model('turn').tight).toBe(false);
    /* 停車が長くて途中で詰まる */
    expect(model('turn', { dwell: 90 }).tight).toBe(true);
  });
  it('駅間で停止した回数に、線路の外での停止を入れない', () => {
    const m = model('rush', { headway: 90 }),
      all = m.run.tracks.flatMap((tr) => tr.halts.filter(([a, b]) => a < T1 && b > T0 && b - a >= HALT));
    expect(m.summary().halts).toBe(all.filter(([, , p]) => p >= 0).length);
    expect(m.summary().halts).toBeLessThan(all.length);
  });
});

describe('条件の変更', () => {
  it('条件を変えて戻すと、同じ結果になる', () => {
    const m = model('single'),
      before = JSON.stringify(m.summary());
    m.set({ dwell: 60 });
    m.set({ dwell: 40, mode: 'moving' });
    m.set({ mode: 'fixed' });
    expect(JSON.stringify(m.summary())).toBe(before);
  });
  it('発車の遅延を押し直すと消え、秒数を変えるとすべてに効く', () => {
    const m = model('rush'),
      { train, stop } = m.holds[0];
    m.hold(train + 2, 1, 60);
    m.setSec(90);
    expect(m.holds.map((h) => h.sec)).toEqual([90, 90]);
    m.hold(train, stop, 0);
    expect(m.extra(train, stop)).toBe(0);
    expect(m.holds).toHaveLength(1);
  });
  it('発車間隔を広げて移る先が重なったら、発車の遅延を 1 つにまとめる', () => {
    const m = model('rush', { headway: 90 }),
      { train, stop } = m.holds[0];
    m.hold(train + 1, stop, 120);
    expect(m.holds).toHaveLength(2);
    m.set({ headway: 300 });
    expect(m.holds).toHaveLength(1);
    expect(m.picked).toBe(m.holds[0].train);
  });
  it('条件を変えると、印も発車の遅延と同じ列車へ移る', () => {
    const m = model('rush'),
      { train, stop } = m.holds[0];
    expect(m.picked).toBe(-1);
    m.hold(train + 3, stop, 120);
    m.set({ headway: 300 });
    expect(m.picked).not.toBe(train + 3);
    expect(m.extra(m.picked, stop)).toBe(120);
    m.clear();
    expect(m.picked).toBe(-1);
  });
});

describe('列車の札', () => {
  it('これから発車を遅らせる列車と、遅れている列車を分ける', () => {
    const m = model('rush'),
      { train, stop, sec } = m.holds[0],
      at = (t: number, wait: number) => {
        m.t = t;
        const s = stateAt(m.run, train, t);
        return s && tagText(m, train, s, wait);
      },
      dep = m.run.tracks[train].dep[stop];
    expect(at(dep - 60, sec)).toMatchObject({ kind: 'wait', note: ' km/h　発車を 120 秒遅延' });
    expect(at(dep + 60, 0)).toMatchObject({ kind: 'late' });
    expect(at(dep + 60, 0)?.note).toMatch(/秒遅れ$/);
  });
  it('予定どおりに駅で止まっている列車には付けない', () => {
    const m = model('rush'),
      k = m.holds[0].train - 1;
    m.t = m.run.tracks[k].arr[1] + 10;
    expect(m.t).toBeGreaterThan(T0 - 200);
    const s = stateAt(m.run, k, m.t);
    expect(s && tagText(m, k, s, 0)).toBeNull();
  });
  it('速さは km/h の整数で出す', () => {
    const m = model('rush'),
      k = m.holds[0].train;
    m.t = m.run.tracks[k].t0 + 5;
    const s = stateAt(m.run, k, m.t);
    expect(s && tagText(m, k, s, 0)?.speed).toBe(String(Math.round((s?.v ?? 0) / kmh(1))));
  });
});
