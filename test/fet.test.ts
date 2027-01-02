/** FET: 特性・回路の計算・モータの回転数・場面・入力欄の対応 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { samples } from '../src/lib/audio/cycle-sound';
import { parse } from '../src/lib/num/parse';
import { accept, formatter, resolve, valueList } from '../src/lib/ui/param-core';
import type { ParamDef } from '../src/lib/ui/param-def';
import { gradient, MODES, spans } from '../src/tools/fet/bands';
import { Circuit, LAP } from '../src/tools/fet/circuit';
import { DEMOS, type DemoId, demoOf, insideNet, pwmNet, S, VCC } from '../src/tools/fet/demos';
import { HOW } from '../src/tools/fet/how';
import { Inside, solveAt } from '../src/tools/fet/inside';
import { drain, ids, KIND, type Kind, modeOf, over, type Pol } from '../src/tools/fet/mos';
import { loadAt, rpmOf } from '../src/tools/fet/motor';
import type { Net } from '../src/tools/fet/net';
import { Opened, REALS } from '../src/tools/fet/opened';
import { DEMO_ITEMS, KIND_ITEMS, P, REAL_ITEMS } from '../src/tools/fet/params';

const START = { ...S },
  POLS: readonly Pol[] = ['n', 'p'];
beforeEach(() => {
  Object.assign(S, START);
});
/** want から rate の割合より離れていないか */
const near = (v: number, want: number, rate = 0.01): void => expect(Math.abs(v / want - 1)).toBeLessThan(rate);

describe('FET の特性', () => {
  /** ドレイン電流が i [A] のときのオン抵抗 [Ω] */
  const rOn = (kind: Kind, vgs: number, i: number): number => {
    let [a, b] = [0, 10];
    for (let k = 0; k < 50; k++) {
      const v = (a + b) / 2;
      if (drain(KIND[kind], vgs, v) < i) a = v;
      else b = v;
    }
    return a / i;
  };
  it.each([
    ['n', 10, 0.5, 1.22],
    ['n', 4.5, 0.075, 1.85],
    ['pw', 5, 1, 0.028],
    ['pw', 4, 1, 0.039],
  ] as const)('%s のゲート電圧 %d V・%d A のオン抵抗は、データシートの値に近い', (kind, vgs, i, want) => {
    near(rOn(kind, vgs, i), want, 0.02);
  });
  it('n チャネルのしきい値電圧（1 mA が流れる電圧）は、データシートの 2.1 V に近い', () => {
    let [a, b] = [0, 5];
    for (let k = 0; k < 50; k++) {
      const v = (a + b) / 2;
      if (drain(KIND.n, v, v) < 1e-3) a = v;
      else b = v;
    }
    expect(a).toBeCloseTo(2.09, 2);
  });
  it('ゲート電圧を上げるほど、ドレイン電流が増える', () => {
    for (const f of Object.values(KIND)) {
      let last = -1;
      for (let v = 0; v <= 5; v += 0.1) {
        const i = drain(f, v, 3);
        /* しきい値よりずっと低い電圧では、桁落ちで 0 になる */
        if (v > f.vt - 0.5) expect(i).toBeGreaterThan(last);
        last = i;
      }
    }
  });
  it('ドレインとソースを入れ替えると、電流の向きだけが変わる', () => {
    expect(ids(KIND.n, 3, -0.4)).toBeCloseTo(-ids(KIND.n, 3.4, 0.4), 12);
  });
  it('領域は、電流と、しきい値を超えた分の電圧で決まる', () => {
    expect(modeOf(KIND.n, 1, 6, 1e-5)).toBe('off');
    expect(modeOf(KIND.n, 3, 0.5, 0.05)).toBe('lin');
    expect(modeOf(KIND.n, 3, 2, 0.05)).toBe('sat');
  });
});

describe('中を見る', () => {
  const cases: [Pol, number, number, number, string][] = [
    ['n', 2, 0.072e-3, 5.996, 'off'],
    ['n', 2.5, 42.73e-3, 3.423, 'sat'],
    ['n', 3, 93.51e-3, 0.362, 'lin'],
    ['n', 5, 96.78e-3, 0.164, 'lin'],
    ['p', 3, 0.0001e-3, 6, 'off'],
    ['p', 3.8, 36.98e-3, 3.77, 'sat'],
    ['p', 5, 91.55e-3, 0.479, 'lin'],
  ];
  it.each(cases)('%s チャネル・%d V の電流と領域', (ch, vg, id, vds, mode) => {
    S.ch = ch;
    const now = solveAt(vg);
    expect(now.mode).toBe(mode);
    expect(Math.abs(now.id - id)).toBeLessThan(1e-3 * id + 1e-6);
    expect(now.vds).toBeCloseTo(vds, 2);
  });
  it.each([
    ['n', 2.05, 2.7],
    ['p', 3.25, 4.15],
  ] as const)('%s チャネルの飽和領域は %d〜%d V', (ch, from, to) => {
    S.ch = ch;
    const q = new Inside(),
      list = valueList(P.vg, 12),
      ss = spans(list, (v) => q.at(v).mode);
    expect(ss.map((s) => s.mode)).toEqual(['off', 'sat', 'lin']);
    expect(ss[1].from).toBeCloseTo(from, 9);
    expect(ss[1].to).toBeCloseTo(to, 9);
    expect(ss[0].from).toBe(0);
    expect(ss[2].to).toBe(5);
    expect(gradient(list, ss)).toMatch(
      /^linear-gradient\(90deg,var\(--fet-off\) 0% .*var\(--fet-lin\) [\d.]+% 100%\)$/,
    );
  });
  it('p チャネルでは、電圧と電流の向きがすべて逆になる', () => {
    for (const ch of POLS) {
      S.ch = ch;
      S.vg = 4;
      const n = insideNet();
      n.step(1);
      n.step(1);
      const s = ch === 'n' ? 1 : -1;
      for (const v of [n.x[1], n.x[2], n.x[3], n.x[4], -n.i[3]]) expect(Math.sign(v)).toBe(s);
    }
  });
  it('領域を表す文は、図の数値と同じ計算になる', () => {
    const q = new Inside();
    q.place(1000);
    q.settle();
    expect(q.state.text).toBe('ドレイン電流は主にゲート電圧で決まる');
    expect(q.built?.texts()).toMatchObject({ ig: '0 mA', id: '42.7 mA' });
    S.vg = 5;
    q.settle();
    expect(q.state.text).toBe('オン抵抗は 1.7 Ω');
  });
  it('計算しても、入力した電源電圧は変わらない', () => {
    solveAt(3);
    expect(S.vg).toBe(START.vg);
  });
});

/** 回路例を sec 秒進める。n を渡すと、続きから進める */
function run(id: DemoId, sec: number, n: Net = demoOf(id).net()): Net {
  const { dt } = demoOf(id);
  for (let k = 0; k < sec / dt; k++) n.step(dt);
  return n;
}
describe('回路例', () => {
  it('どの回路でも、節点に入る電流の和は 0 になる', () => {
    for (const d of DEMOS) {
      const n = run(d.id, 20 * d.dt);
      /* 後ろの節点は、FET のソースの直列の抵抗の内側で、計算の中だけで使う */
      const nodes = n.x.length - 1 - n.els.filter((e) => e.t === 'm').length;
      for (let k = 1; k <= nodes; k++) {
        let sum = 0;
        for (const [j, e] of n.els.entries()) {
          if (e.t === 'm') {
            const s = e.kind === 'p' ? -1 : 1,
              { id, bd } = n.m[j];
            if (e.d === k) sum -= s * (id - bd);
            if (e.s === k) sum += s * (id - bd);
          } else {
            if (e.a === k) sum -= n.i[j];
            if (e.b === k) sum += n.i[j];
          }
        }
        expect(Math.abs(sum)).toBeLessThan(2e-6);
      }
    }
  });
  it('どの回路でも、操作の範囲のすべてで計算が収まる', () => {
    /** 場面を開いた直後と、操作を変えた直後の刻み */
    const go = (id: DemoId, n: Net, steps: number): void => {
      for (let k = 0; k < steps; k++) expect(n.step(demoOf(id).dt)).toBe(true);
    };
    for (const pol of POLS) {
      S.pol = pol;
      const n = demoOf('sw').net();
      for (const sw of [true, false, true]) {
        S.sw = sw;
        go('sw', n, 10);
      }
    }
    const inv = demoOf('inv').net();
    for (let k = 0; k <= 240; k++) {
      /* 端から端へ跳ぶ変化も含める */
      S.vi = k % 2 ? k / 40 : 6 - k / 40;
      go('inv', inv, 2);
    }
    const pwm = demoOf('pwm').net();
    for (let k = 0; k <= 20; k++) {
      S.duty = (k % 2 ? k : 20 - k) / 20;
      go('pwm', pwm, 110);
    }
    const touch = demoOf('touch').net();
    for (const pad of ['up', 'none', 'down', 'up', 'down'] as const) {
      S.pad = pad;
      go('touch', touch, 60);
    }
    for (const right of [true, false]) {
      S.right = right;
      go('rev', demoOf('rev').net(), 20);
    }
    for (const amp of [0, 0.05, 0.1]) {
      S.amp = amp;
      go('amp', demoOf('amp').net(), 200);
    }
  });
  it.each([
    ['n', 97.1e-3, 0.146],
    ['p', 93e-3, 0.391],
  ] as const)('%s チャネルのスイッチは、電球の電流をオン・オフする', (pol, id, v) => {
    S.pol = pol;
    const n = run('sw', 0.2);
    near(n.m[0].id, id);
    near(pol === 'n' ? n.x[3] : n.x[1] - n.x[3], v);
    S.sw = false;
    expect(Math.abs(run('sw', 0.2).m[0].id)).toBeLessThan(1e-6);
  });
  it('CMOS インバータは、入力と反対の電圧を出力する', () => {
    for (const [vi, out] of [
      [0, 5.974],
      [2.3, 5.71],
      [2.5, 0.067],
      [3, 0],
    ]) {
      S.vi = vi;
      expect(run('inv', 0.2).x[3]).toBeCloseTo(out, 2);
    }
  });
  it('CMOS インバータは、入力が中間の電圧のときに両方の FET に電流が流れる', () => {
    S.vi = 2.3;
    const n = run('inv', 0.2);
    near(n.m[0].id, 20.8e-3);
    near(n.m[1].id, 15.2e-3);
    near(n.i[5], 5.6e-3, 0.02);
    for (const vi of [0, VCC]) {
      S.vi = vi;
      const m = run('inv', 0.2).m;
      expect(Math.min(m[0].id, m[1].id)).toBeLessThan(1e-8);
    }
  });
  it('タッチスイッチは、指を離しても状態を保つ', () => {
    const d = demoOf('touch'),
      n = d.net(),
      led = (): number => n.i[6];
    run('touch', 0.5, n);
    expect(led()).toBeLessThan(1e-6);
    /** LED の電流が 1 mA を超える（下回る）までの時間 [s] */
    const until = (on: boolean): number => {
      const from = n.t;
      while (led() > 1e-3 !== on && n.t - from < 2) n.step(d.dt);
      return n.t - from;
    };
    S.pad = 'up';
    expect(until(true)).toBeCloseTo(0.05, 1);
    run('touch', 1, n);
    near(led(), 12.2e-3);
    S.pad = 'none';
    run('touch', 60, n);
    expect(n.x[2]).toBeCloseTo(6, 2);
    near(led(), 12.2e-3);
    S.pad = 'down';
    expect(until(false)).toBeCloseTo(0.12, 1);
  });
  it('逆接続保護は、電池の向きが正しいときだけ機器に電圧をかける', () => {
    const n = run('rev', 0.2);
    expect(n.x[2]).toBeCloseTo(5.79, 2);
    near(n.i[2], 48.3e-3);
    expect(n.x[1] - n.x[2]).toBeCloseTo(0.195, 3);
    S.right = false;
    const m = run('rev', 0.2);
    expect(Math.abs(m.x[2])).toBeLessThan(1e-3);
    expect(Math.abs(m.i[2])).toBeLessThan(1e-5);
  });
});

/**
 * デューティ比 duty で、回路の 1 周期の平均の電流と、ファンを回すのに要る電流がつり合う回転数 [r/min]。
 * motor.ts の RPM は、これを 0〜1 の 0.01 ごとに求めて四捨五入した表
 */
function balance(duty: number): number {
  S.duty = duty;
  const mean = (w: number): number => {
    const n = pwmNet(() => w);
    for (let k = 0; k < 1000; k++) n.step(1e-5);
    let sum = 0;
    for (let k = 0; k < 100; k++) {
      n.step(1e-5);
      sum += n.i[5] / 100;
    }
    return sum;
  };
  let [a, b] = [0, 12300];
  for (let k = 0; k < 15; k++) {
    const w = (a + b) / 2;
    if (mean(w) > loadAt(w)) a = w;
    else b = w;
  }
  return a;
}
describe('モータの速度制御', () => {
  it.each([
    [0.1, 0],
    [0.25, 1615],
    [0.5, 4968],
    [0.75, 6718],
    [0.9, 8215],
    [1, 9217],
  ])('デューティ比 %d の回転数は、回路の平均の電流とつり合う', (duty, want) => {
    expect(Math.abs(balance(duty) - want)).toBeLessThan(2);
    expect(Math.abs(rpmOf(duty) - want)).toBeLessThan(2);
  });
  it('場面の途中でデューティ比を変えても、回路の電流とファンの回転数がつり合う', () => {
    S.duty = 0.9;
    const n = run('pwm', 0.01);
    S.duty = 0.5;
    run('pwm', 0.02, n);
    let sum = 0;
    for (let k = 0; k < 100; k++) {
      n.step(1e-5);
      sum += n.i[5] / 100;
    }
    near(sum, loadAt(rpmOf(0.5)));
  });
  it('デューティ比を上げるほど速く回る', () => {
    for (let k = 1; k <= 100; k++) expect(rpmOf(k / 100)).toBeGreaterThanOrEqual(rpmOf((k - 1) / 100));
  });
});

describe('音声信号の増幅', () => {
  const swing = (v: readonly number[]): number => Math.max(...v) - Math.min(...v);
  const loop = (amp: number): Circuit => {
    S.amp = amp;
    const q = new Circuit();
    q.use(demoOf('amp'));
    q.settle();
    return q;
  };
  it('30 mV では約 46 倍、50 mV では約 40 倍に増幅する', () => {
    for (const [amp, want] of [
      [0.03, 46],
      [0.05, 40],
    ]) {
      const { in: a, out: b } = loop(amp).loop;
      expect(a).toHaveLength(LAP);
      near(swing(b) / swing(a), want, 0.03);
      /* 入力が上がると出力は下がる */
      expect(a.reduce((s, v, k) => s + v * b[k], 0)).toBeLessThan(0);
    }
  });
  it('30 mV の出力は −1.44〜1.30 V', () => {
    const { out } = loop(0.03).loop;
    near(Math.min(...out), -1.44, 0.02);
    near(Math.max(...out), 1.3, 0.02);
  });
  it('落ち着いた後は、同じ波が繰り返す', () => {
    const q = loop(0.03),
      next = Array.from({ length: LAP }, () => {
        q.net.step(q.demo.dt);
        return q.net.x[5];
      });
    near(swing(next), swing(q.loop.out), 0.02);
  });
  it('入力がなければ、出力も変わらない', () => {
    expect(swing(loop(0).loop.out)).toBeLessThan(1e-3);
  });
  it('音は 1 周期の波で、平均を 0 にそろえる', () => {
    const s = samples(loop(0.03).loop.out);
    expect(Math.abs(s.reduce((a, b) => a + b, 0) / s.length)).toBeLessThan(0.01);
    expect(Math.max(...s.map(Math.abs))).toBeGreaterThan(0.1);
  });
});

describe('種類と構造', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it.each(REALS)('$name は、分解と組み立てを 2 秒以内に終える', (kind) => {
    const q = new Opened(),
      moved = vi.fn();
    q.kind = kind;
    q.onMove = moved;
    q.place(1000);
    expect(q.t).toBe(1);
    q.to = 0;
    for (let k = 0; k < 60; k++) q.step(1 / 30);
    expect(q.t).toBe(0);
    q.to = 1;
    for (let k = 0; k < 60; k++) q.step(1 / 30);
    expect(q.t).toBe(1);
    expect(moved.mock.calls.length).toBeGreaterThan(40);
  });
});

it('メニューの項目は、型・回路例・種類のすべてに対応する', () => {
  expect(KIND_ITEMS.map((x) => x.v)).toEqual(POLS);
  expect(DEMO_ITEMS.map((x) => x.v)).toEqual(DEMOS.map((d) => d.id));
  expect(REAL_ITEMS.map((x) => x.v)).toEqual(REALS.map((r) => r.id));
});

/** 欄に text を入力して確定した値。受け付けなければ null */
const typed = (d: ParamDef, text: string): number | null => {
  const v = parse(text, d.unit, d.sign === 'any');
  return v !== null && accept(d, v) ? resolve(d, valueList(d, 12), formatter(d), v).w : null;
};
describe('入力欄', () => {
  it.each(Object.values(P) as ParamDef[])('$name は、範囲の両端と初めの値を入力できる', (d) => {
    for (const v of [d.min, d.max, d.v]) {
      expect(typed(d, formatter(d).input(v))).toBeCloseTo(v, 9);
      expect(typed(d, String(v))).toBeCloseTo(v, 9);
    }
  });
  it('m を付けて入力できる', () => {
    expect(typed(P.amp, '30m')).toBeCloseTo(0.03, 9);
    expect(typed(P.vg, '2500m')).toBeCloseTo(2.5, 9);
  });
});

it('しくみの図の曲線は、ページの n チャネルと同じ計算で、境目がグラフの中に収まる', () => {
  const fig = HOW[3].fig as string,
    ys = [...(/class="fet-hg" d="([^"]+)"/.exec(fig)?.[1] ?? '').matchAll(/[ML][\d.]+ ([\d.]+)/g)].map((m) => +m[1]);
  expect(ys.length).toBeGreaterThan(30);
  expect(Math.min(...ys)).toBeGreaterThan(11);
  /* ゲート電圧 3 V では、しきい値を超えた分が 1 V 近くになる */
  expect(over(KIND.n, 3)).toBeCloseTo(0.966, 3);
  expect(Object.values(MODES)).toEqual(['遮断領域', '飽和領域', '線形領域']);
});
