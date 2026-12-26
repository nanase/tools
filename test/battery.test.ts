import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mulberry32, setRandomSource } from '../src/lib/num/rng';
import { CELLS, cellOf, lerp } from '../src/tools/battery/cells';
import { Micro, type XY } from '../src/tools/battery/micro';
import { between, curve, FREEZE, inner, type Load, ROOM, Run, round125, span, steady } from '../src/tools/battery/run';

const load = (id: string, o: Partial<Load> = {}): Load => ({
  cell: cellOf(id),
  ohm: 3.3,
  temp: ROOM,
  charge: false,
  ...o,
});
/** 画面の時間で s 秒進める */
function play(r: Run, s: number, hz = 60): void {
  for (let k = 0; k < s * hz; k++) r.tick(1 / hz);
}

describe('電池の値の表', () => {
  it('横の値が小さい順に並ぶ', () => {
    for (const c of CELLS)
      for (const t of [c.e, c.r, c.rt, c.q, c.qt])
        for (let i = 1; i < t.length; i++) expect(t[i][0]).toBeGreaterThan(t[i - 1][0]);
  });
  it('内部抵抗の割合を足すと 1 になる', () => {
    for (const c of CELLS) expect(c.slow.reduce((a, [k]) => a + k, c.quick)).toBeCloseTo(1, 9);
  });
  it('表の外は端の値になる', () => {
    expect(
      lerp(
        [
          [1, 5],
          [3, 9],
        ],
        0,
      ),
    ).toBe(5);
    expect(
      lerp(
        [
          [1, 5],
          [3, 9],
        ],
        2,
      ),
    ).toBe(7);
    expect(lerp([[1, 5]], 8)).toBe(5);
  });
});

describe('つないだまま落ち着いたとき', () => {
  it('端子の電圧は、起電力から内部抵抗の分を引いた値になる', () => {
    for (const c of CELLS)
      for (const d of [0, 0.5, 0.95]) {
        const l = load(c.id);
        const s = steady(l, d);
        expect(s.v).toBeCloseTo(s.e - s.i * inner(l, d), 9);
        expect(s.v).toBeLessThan(s.e);
      }
  });
  it('寒いと内部抵抗が増え、電圧が下がる', () => {
    for (const c of CELLS.filter((k) => k.cold))
      expect(steady(load(c.id, { temp: FREEZE }), 0.3).v).toBeLessThan(steady(load(c.id), 0.3).v);
  });
  it('充電では、端子の電圧が起電力より高い', () => {
    for (const c of CELLS.filter((k) => k.charge)) {
      const s = steady(load(c.id, { charge: true }), 0.5);
      expect(s.v).toBeGreaterThan(s.e);
      expect(s.i).toBeGreaterThan(0);
    }
  });
});

describe('時間を進める', () => {
  it('どの電池も、画面の 60〜200 秒で使い切る', () => {
    for (const c of CELLS) {
      const r = new Run(load(c.id));
      let s = 0;
      for (; s < 300 && !r.spent; s += 1 / 20) r.tick(1 / 20);
      expect(s, c.name).toBeGreaterThan(55);
      expect(s, c.name).toBeLessThan(200);
      play(r, 20, 20);
      expect(r.still, c.name).toBe(true);
      expect(r.i, c.name).toBeLessThan(0.01);
    }
  });
  it('アルカリ乾電池の電圧と電流は、使うほど下がる', () => {
    const r = new Run(load('alk'));
    let last = r.v;
    while (!r.spent) {
      play(r, 5);
      expect(r.v).toBeLessThan(last);
      last = r.v;
    }
    expect(r.t).toBeGreaterThan(3 * 3600);
    expect(r.t).toBeLessThan(5 * 3600);
  });
  it('コマの刻みが違っても、同じように進む', () => {
    const at = [30, 60, 120].map((hz) => {
      const r = new Run(load('alk'));
      play(r, 40, hz);
      return r.d;
    });
    expect(Math.max(...at) - Math.min(...at)).toBeLessThan(0.005);
  });
  it('切ると電流が 0 になり、電圧は起電力まで遅れて戻る', () => {
    const r = new Run(load('alk'));
    r.jump(0.6);
    const before = r.v;
    r.flip(false);
    expect(r.i).toBe(0);
    expect(r.v).toBeGreaterThan(before);
    expect(r.v).toBeLessThan(r.e - 0.01);
    play(r, 15);
    expect(r.v).toBeCloseTo(r.e, 2);
    expect(r.still).toBe(true);
  });
  it('入れた直後は、冷えたフィラメントに大きな電流が流れ、30〜40 ミリ秒ほどで落ち着く', () => {
    const r = new Run(load('alk'));
    const calm = r.i;
    r.flip(false);
    play(r, 15);
    r.flip(true);
    expect(r.i).toBeGreaterThan(calm * 5);
    r.pass(0.05);
    expect(r.i).toBeLessThan(calm * 1.15);
    expect(r.i).toBeGreaterThan(calm);
  });
  it('ボルタ電池は、使い始めの約 1 V から数分で約 0.3 V に下がる', () => {
    const r = new Run(load('vol'));
    expect(r.e).toBeGreaterThan(0.95);
    while (r.t < 300) r.tick(1 / 60);
    expect(r.v).toBeGreaterThan(0.2);
    expect(r.v).toBeLessThan(0.35);
  });
  it('充電すると残りが増え、上限の電圧を超えずに満充電で止まる', () => {
    for (const c of CELLS.filter((k) => k.charge)) {
      const r = new Run(load(c.id, { charge: true }));
      const from = r.d;
      play(r, 10);
      expect(r.d).toBeLessThan(from);
      for (let s = 0; s < 300 && !r.still; s += 1 / 20) {
        r.tick(1 / 20);
        expect(r.v).toBeLessThanOrEqual((c.charge?.[1] ?? 0) + 1e-6);
      }
      expect(r.full, c.name).toBe(true);
      expect(r.i).toBe(0);
    }
  });
  it('残りの量を動かすと、経過した時間も合う', () => {
    const l = load('alk');
    const r = new Run(l);
    r.jump(0.5);
    expect(r.t).toBeCloseTo(between(l, 0, 0.5), 6);
    expect(curve(l).at(-1)?.v).toBeCloseTo(steady(l, 1).v, 9);
  });
});

describe('表示', () => {
  it('経過した時間の書き方', () => {
    expect([0.04, 3.21, 12.9, 60, 3600, 5400, 50 * 3600].map(span)).toEqual([
      '0.04 秒',
      '3.2 秒',
      '12 秒',
      '1 分',
      '1 時間',
      '1 時間 30 分',
      '2 日 2 時間',
    ]);
  });
  it('倍率は 1・2・5 の並びに丸める', () => {
    expect([0.06, 1, 1.6, 4, 8, 126, 480].map(round125)).toEqual([0.05, 1, 2, 5, 10, 100, 500]);
  });
});

const lane: XY[] = [
  [125, 280],
  [125, 140],
  [875, 140],
  [875, 280],
];
const micro = (id: (typeof CELLS)[number]['id'], w = 1000): Micro =>
  new Micro(id, { w, top: 276, bottom: 576, edge: w / 4, many: 1.4 }, lane);
/** 1 秒に rate 個の電子を送りながら 90 秒進め、送れなかった回数を返す */
function refused(m: Micro, charge: boolean, rate: number): number {
  m.charge = charge;
  if (charge) m.use(0.63);
  m.rate = rate;
  const most = m.ions.length * 1.8 + 12;
  const send = vi.spyOn(m, 'send');
  const steps = 2700;
  for (let k = 0; k < steps; k++) {
    m.follow(charge ? 0.63 * (1 - k / steps) : (0.9 * k) / steps, 1 / 30);
    m.step(1 / 30);
    expect(m.ions.length, m.id).toBeLessThan(most);
    /* 負の側へ離れると、イオンを止めても電子がなかなか止まらない */
    expect(m.bias, m.id).toBeGreaterThan(-30);
  }
  const sent = send.mock.results.map((r) => r.value);
  expect(sent.length, m.id).toBeGreaterThan(42 * rate);
  return sent.filter((ok) => !ok).length;
}
/* 粒は乱数で揺れるので、種を決めて毎回同じ動きにし、いくつかの種で確かめる */
describe.each([1, 2, 3])('粒の図（種 %i）', (seed) => {
  beforeEach(() => setRandomSource(mulberry32(seed)));
  afterEach(() => setRandomSource(null));
  const changed = (m: Micro): number => m.neg.filter((s) => s.s === 1).length / m.neg.length;

  it('スマホの幅で、コマの刻みが細かくても電子が流れる', () => {
    for (const c of CELLS)
      for (const hz of [30, 120]) {
        const m = micro(c.id, 480);
        m.rate = 0.3;
        let most = 0;
        for (let k = 0; k < 12 * hz; k++) {
          m.step(1 / hz);
          most = Math.max(most, m.els.length);
        }
        expect(most, `${c.name} ${hz} Hz`).toBeGreaterThan(0);
      }
  });
  it('イオンを止めると、電子も止まる', () => {
    for (const c of CELLS) {
      const m = micro(c.id);
      m.pass = false;
      for (let k = 0; k < 30 * 60; k++) m.step(1 / 30);
      expect(m.els.length, c.name).toBe(0);
      expect(m.bias, c.name).toBeGreaterThanOrEqual(4);
    }
  });
  it.each([false, true])('使い切る手前まで、電流に合う数の電子が流れ続ける（充電 %s）', (charge) => {
    for (const c of CELLS.filter((k) => !charge || k.charge))
      expect(refused(micro(c.id), charge, 2 / 1.5), c.name).toBe(0);
  });
  it('送っている途中は idle にならない', () => {
    const m = micro('alk');
    m.hand = true;
    expect(m.idle).toBe(true);
    m.send();
    expect(m.els.length).toBe(0);
    expect(m.idle).toBe(false);
    for (let k = 0; k < 20 * 30; k++) m.step(1 / 30);
    expect(m.idle).toBe(true);
  });
  it('変わった粒の割合が、使った割合についていく', () => {
    for (const c of CELLS) {
      const m = micro(c.id);
      m.rate = 1.35;
      for (let k = 0; k < 40 * 30; k++) {
        m.follow(k / (40 * 30), 1 / 30);
        m.step(1 / 30);
        if (k % 150 === 149) expect(Math.abs(changed(m) - k / (40 * 30)), c.name).toBeLessThan(0.2);
      }
    }
  });
});

describe('電流を運ぶイオンが足りなくなりやすい電池', () => {
  afterEach(() => setRandomSource(null));
  /* イオンを足す側と消す側を選ばずにいたとき、電子が止まった種 */
  it.each([
    ['dan', 2 / 1.5, [29, 62, 105, 118, 160]],
    ['dan', 1.6, [5, 15]],
    ['pb', 2.3, [92, 125, 149, 189]],
  ] as const)('%s に 1 秒 %d 個の電子を送っても途切れない', (id, rate, seeds) => {
    for (const seed of seeds) {
      setRandomSource(mulberry32(seed));
      expect(refused(micro(id), false, rate), `種 ${seed}`).toBe(0);
    }
  });
});
