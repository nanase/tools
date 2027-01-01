/** トランジスタ: 特性・回路の計算・場面・入力欄の対応 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parse } from '../src/lib/num/parse';
import { accept, formatter, resolve, valueList } from '../src/lib/ui/param-core';
import type { ParamDef } from '../src/lib/ui/param-def';
import { gradient, MODES, spans } from '../src/tools/transistor/bands';
import { bjt, modeOf, type Pol, RC } from '../src/tools/transistor/bjt';
import { Circuit, LAP } from '../src/tools/transistor/circuit';
import { DEMOS, type DemoId, demoOf, insideNet, S } from '../src/tools/transistor/demos';
import { HOW } from '../src/tools/transistor/how';
import { Inside, solveAt } from '../src/tools/transistor/inside';
import type { Net } from '../src/tools/transistor/net';
import { DEMO_ITEMS, KIND_ITEMS, P } from '../src/tools/transistor/params';
import { Sound, samples } from '../src/tools/transistor/sound';

const START = { ...S },
  POLS: readonly Pol[] = ['npn', 'pnp'];
beforeEach(() => {
  Object.assign(S, START);
});

/** コレクタ電流が ic [A] になる所の、ベース電流 [A]。vce は外から見た電圧 [V] */
function at(pol: Pol, ic: number, vce: number): number {
  let [lo, hi] = [0.3, 1.2];
  for (let k = 0; k < 60; k++) {
    const v = (lo + hi) / 2;
    if (bjt(pol, v, v - vce + ic * RC[pol]).ic < ic) lo = v;
    else hi = v;
  }
  return bjt(pol, lo, lo - vce + ic * RC[pol]).ib;
}
/** ベース電流 ib・コレクタ電流 ic [A] のときの、コレクタ・エミッタ間電圧 [V] */
function saturation(pol: Pol, ic: number, ib: number): number {
  let [lo, hi] = [0, 5];
  for (let k = 0; k < 60; k++) {
    const v = (lo + hi) / 2;
    if (at(pol, ic, v) > ib) lo = v;
    else hi = v;
  }
  return lo;
}

describe('トランジスタの特性', () => {
  it.each([
    ['npn', [35, 50, 75, 100, 40], [Infinity, Infinity, Infinity, 300, Infinity], [126, 165, 195, 162, 98]],
    ['pnp', [75, 100, 100, 100, 50], [Infinity, Infinity, Infinity, 300, Infinity], [214, 236, 243, 220, 174]],
  ] as const)('%s 型の電流増幅率は、データシートの範囲に入る', (pol, min, max, want) => {
    for (const [k, ic] of [1e-4, 1e-3, 1e-2, 0.15, 0.5].entries()) {
      const h = ic / at(pol, ic, 10);
      expect(h).toBeGreaterThan(min[k]);
      expect(h).toBeLessThan(max[k]);
      expect(Math.abs(h / want[k] - 1)).toBeLessThan(0.02);
    }
  });
  it.each([
    ['npn', 0.3, 1, 0.19, 0.55],
    ['pnp', 0.4, 1.6, 0.15, 0.41],
  ] as const)('%s 型の飽和電圧は、データシートの上限より低い', (pol, a, b, wa, wb) => {
    const [va, vb] = [saturation(pol, 0.15, 0.015), saturation(pol, 0.5, 0.05)];
    expect(va).toBeLessThan(a);
    expect(vb).toBeLessThan(b);
    expect(va).toBeCloseTo(wa, 1);
    expect(vb).toBeCloseTo(wb, 1);
  });
  it('ベースが厚いほど、コレクタ電流と電流増幅率が小さい', () => {
    for (const pol of POLS) {
      const [a, b, c] = [1, 5, 20].map((w) => bjt(pol, 0.7, -3, w));
      expect(a.ic).toBeGreaterThan(b.ic);
      expect(b.ic).toBeGreaterThan(c.ic);
      expect(a.ic / a.ib).toBeGreaterThan(b.ic / b.ib);
      expect(b.ic / b.ib).toBeGreaterThan(c.ic / c.ib);
    }
  });
  it('状態は、コレクタ電流と、ベース・コレクタ間の電圧で決まる', () => {
    expect(modeOf(1e-4, -5)).toBe('off');
    expect(modeOf(1e-2, -1)).toBe('act');
    expect(modeOf(1e-2, 0.5)).toBe('sat');
  });
});

describe('中を見る', () => {
  const cases: [Pol, number, number, number, number, string][] = [
    ['npn', 1, 0.6, 1.3e-6, 0.166e-3, 'off'],
    ['npn', 1, 0.7, 14.7e-6, 2.5e-3, 'act'],
    ['npn', 1, 1.4, 0.295e-3, 51.6e-3, 'act'],
    ['npn', 1, 2, 0.56e-3, 88.1e-3, 'sat'],
    ['npn', 1, 5, 1.92e-3, 96.6e-3, 'sat'],
    ['pnp', 1, 0.6, 0.05e-6, 0.008e-3, 'off'],
    ['pnp', 1, 0.7, 1.6e-6, 0.343e-3, 'act'],
    ['pnp', 1, 1.4, 0.259e-3, 57.2e-3, 'act'],
    ['pnp', 1, 2, 0.525e-3, 95.8e-3, 'sat'],
    ['pnp', 1, 5, 1.89e-3, 97e-3, 'sat'],
    ['npn', 20, 1.4, 1.03e-3 / 3.4, 1.03e-3, 'act'],
    ['pnp', 20, 1.4, 0.98e-3 / 3.6, 0.98e-3, 'act'],
  ];
  it.each(cases)('%s 型・厚さ %d 倍・%d V の電流と状態', (pol, w, vb, ib, ic, mode) => {
    Object.assign(S, { pol, w });
    const now = solveAt(vb);
    expect(now.mode).toBe(mode);
    /* 1 µA 未満と、最後の桁の丸めの分を許す */
    expect(Math.abs(now.ib - ib)).toBeLessThan(0.03 * ib + 1e-8);
    expect(Math.abs(now.ic - ic)).toBeLessThan(0.02 * ic + 1e-6);
  });
  it('pnp 型では、電圧と電流の向きがすべて逆になる', () => {
    for (const pol of POLS) {
      S.pol = pol;
      const n = insideNet();
      n.step(1);
      n.step(1);
      const s = pol === 'npn' ? 1 : -1;
      for (const v of [n.x[1], n.x[2], n.x[3], n.x[4], n.i[1] * -1, n.i[3] * -1]) expect(Math.sign(v)).toBe(s);
    }
  });
  it('電源電圧を上げるほど、ベース電流もコレクタ電流も増える', () => {
    for (const pol of POLS)
      for (const w of [1, 20]) {
        Object.assign(S, { pol, w });
        let [ib, ic] = [-1, -1];
        for (let v = 0.4; v <= 5; v += 0.1) {
          const q = solveAt(v);
          expect(q.ib).toBeGreaterThan(ib);
          expect(q.ic).toBeGreaterThan(ic);
          [ib, ic] = [q.ib, q.ic];
        }
      }
  });
  it('状態を表す文は、図の数値と同じ計算になる', () => {
    const q = new Inside();
    q.place(1000);
    q.settle();
    expect(q.state.text).toBe('コレクタ電流はベース電流の 175 倍');
    expect(q.built?.texts()).toMatchObject({ ib: '0.29 mA', ic: '51.6 mA' });
  });
  it('計算しても、入力した電源電圧は変わらない', () => {
    solveAt(3);
    expect(S.vb).toBe(START.vb);
  });
});

/** 回路例を sec 秒進める */
function run(id: DemoId, sec: number, each: (n: Net) => void = () => {}): Net {
  const d = demoOf(id),
    n = d.net();
  for (let k = 0; k < sec / d.dt; k++) {
    n.step(d.dt);
    each(n);
  }
  return n;
}
/** i 番目の節点の電圧が、level を上向きに横切る間隔 [s] */
function period(cap: number, sec: number): number {
  S.cap = cap;
  const ups: number[] = [];
  let last = 0;
  run('blink', sec, (n) => {
    if (last < 1.5 && n.x[2] >= 1.5) ups.push(n.t);
    last = n.x[2];
  });
  return (ups.at(-1) as number) - (ups.at(-2) as number);
}
const near = (v: number, want: number, rate = 0.02): void => expect(Math.abs(v / want - 1)).toBeLessThan(rate);

describe('回路例', () => {
  it('どの回路でも、節点に入る電流の和は 0 になる', () => {
    for (const d of DEMOS) {
      const n = run(d.id, 20 * d.dt);
      for (let k = 1; k < n.x.length; k++) {
        let sum = 0;
        for (const [j, e] of n.els.entries()) {
          if (e.t === 'q') {
            const s = e.pol() === 'npn' ? 1 : -1,
              { ic, ib } = n.q[j];
            if (e.c === k) sum -= s * ic;
            if (e.b === k) sum -= s * ib;
            /* エミッタの電流は、ベース電流とコレクタ電流の和 */
            if (e.e === k) sum += s * (ic + ib);
          } else {
            if (e.a === k) sum -= n.i[j];
            if (e.b === k) sum += n.i[j];
          }
        }
        expect(Math.abs(sum)).toBeLessThan(2e-6);
      }
    }
  });
  it.each([
    ['npn', 5.19e-3, 97.1e-3],
    ['pnp', 5.12e-3, 97.4e-3],
  ] as const)('%s 型のスイッチは、小さなベース電流で電球の電流をオン・オフする', (pol, ib, ic) => {
    S.pol = pol;
    const { q } = run('sw', 0.2);
    near(q[0].ib, ib);
    near(q[0].ic, ic);
    S.sw = false;
    expect(Math.abs(run('sw', 0.2).q[0].ic)).toBeLessThan(1e-6);
  });
  it('周囲が暗いほど、LED の電流が大きい', () => {
    for (const [lux, i] of [
      [0, 13.9e-3],
      [5, 10.3e-3],
      [20, 4.35e-3],
      [30, 1.69e-3],
    ]) {
      S.lux = lux;
      near(run('dark', 0.2).q[0].ic, i);
    }
    S.lux = 50;
    expect(run('dark', 0.2).q[0].ic).toBeLessThan(3e-5);
  });
  it('2 個つなぐと、指を流れる電流が同じくらいでも LED の電流が 10 倍以上になる', () => {
    const led = (): [number, number] => {
      const n = run('touch', 0.2);
      return [n.q[0].ib, n.i[n.i.length - 1]];
    };
    const [a, two] = led();
    S.two = false;
    const [b, one] = led();
    near(a, 4.28e-6);
    near(two, 10.1e-3);
    near(b, 4.88e-6);
    near(one, 0.73e-3);
    S.touch = false;
    expect(led()[1]).toBeLessThan(2e-5);
  });
  it('コンデンサの容量が大きいほど、点滅の周期が長い', () => {
    near(period(4.7e-6, 1), 0.23, 0.04);
    near(period(22e-6, 4), 1.06, 0.03);
    near(period(100e-6, 16), 4.82, 0.03);
  });
  it('左右の LED は交互に点く', () => {
    let both = 0;
    run('blink', 3, (n) => {
      if (n.t > 1 && n.i[4] > 4e-3 && n.i[6] > 4e-3) both++;
    });
    /* 切り替わる瞬間だけは重なる */
    expect(both).toBeLessThan(20);
  });
});

describe('音声信号の増幅', () => {
  /** 1 周期の、入力と出力の電圧 */
  const loop = (set: Partial<typeof S>): Circuit => {
    Object.assign(S, set);
    const q = new Circuit();
    q.use(demoOf('amp'));
    q.settle();
    return q;
  };
  const swing = (v: readonly number[]): number => Math.max(...v) - Math.min(...v);
  it('初めの設定では、約 39 倍に増幅する', () => {
    const { loop: l } = loop({});
    expect(l.in).toHaveLength(LAP);
    near(swing(l.out) / swing(l.in), 39, 0.03);
  });
  it.each(P.rb.list)('バイアス抵抗が %d Ω でも、同じ波が繰り返す', (rb) => {
    const q = loop({ rb }),
      { in: a, out: b } = q.loop;
    /* 100 kΩ では、入力信号がなくてもベース電流が多すぎて飽和し、増幅できない */
    if (rb > 1e5) expect(swing(b) / swing(a)).toBeGreaterThan(9);
    else expect(q.net.x[5]).toBeLessThan(0.15);
    /* 入力が上がると出力は下がる */
    const r = a.reduce((s, v, k) => s + v * b[k], 0);
    expect(r).toBeLessThan(0);
    /* 次の周期も同じ波になる */
    const next = Array.from({ length: LAP }, () => {
      q.net.step(q.demo.dt);
      return q.net.x[6];
    });
    expect(Math.abs(swing(next) - swing(b))).toBeLessThan(0.03 * swing(b));
    /* イヤホンに直流は流れない */
    expect(Math.abs(b.reduce((s, v) => s + v, 0) / LAP)).toBeLessThan(0.05 * swing(b) + 0.01);
  });
  it('入力がなければ、出力も変わらない', () => {
    expect(swing(loop({ amp: 0 }).loop.out)).toBeLessThan(1e-3);
  });
  it('音は 1 周期の波で、平均を 0 にそろえる', () => {
    const s = samples(loop({}).loop.out);
    expect(Math.abs(s.reduce((a, b) => a + b, 0) / s.length)).toBeLessThan(0.01);
    expect(Math.max(...s.map(Math.abs))).toBeGreaterThan(0.1);
    expect([...samples([2, 2, 2])].every((v) => Math.abs(v) < 1e-9)).toBe(true);
  });
});

it('メニューの項目は、型と回路例のすべてに対応する', () => {
  expect(KIND_ITEMS.map((x) => x.v)).toEqual(POLS);
  expect(DEMO_ITEMS.map((x) => x.v)).toEqual(DEMOS.map((d) => d.id));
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
  it('m・k・M・u を付けて入力できる', () => {
    expect(typed(P.amp, '30m')).toBeCloseTo(0.03, 9);
    expect(typed(P.rb, '2.2M')).toBe(2.2e6);
    expect(typed(P.cap, '47u')).toBeCloseTo(47e-6, 12);
  });
  it('電源電圧の欄の色は、遮断・活性・飽和の順に、すき間なく並ぶ', () => {
    for (const pol of POLS) {
      S.pol = pol;
      const q = new Inside(),
        list = valueList(P.vb, 12),
        ss = spans(list, (v) => q.at(v).mode);
      expect(ss.map((s) => s.mode)).toEqual(['off', 'act', 'sat']);
      expect(ss[0].from).toBe(0);
      expect(ss[2].to).toBe(5);
      expect(gradient(list, ss)).toMatch(
        /^linear-gradient\(90deg,var\(--tst-off\) 0% .*var\(--tst-sat\) [\d.]+% 100%\)$/,
      );
    }
  });
});

it('しくみの図の 0.3 mA のときのコレクタ電流は、ページの計算と合う', () => {
  const fig = HOW[4].fig as string,
    mA = Number(/>(\d+)<\/text>/.exec(fig)?.[1]);
  /* 「中を見る」の 1.4 V では、ベース電流 0.295 mA・コレクタ電流 51.6 mA */
  expect(mA).toBeGreaterThan(50);
  expect(mA).toBeLessThan(54);
  expect(Object.values(MODES)).toEqual(['遮断', '活性', '飽和']);
});

describe('音の装置', () => {
  /** 最小限の AudioContext。resume は go の結果を返す */
  function install(go: () => Promise<void>): void {
    const param = {
        value: 0,
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        cancelScheduledValues: vi.fn(),
      },
      node = (): unknown =>
        new Proxy(
          { connect: (x: unknown) => x, disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() } as Record<string, unknown>,
          {
            get: (t, k: string) => (k in t ? t[k] : param),
            set: () => true,
          },
        );
    vi.stubGlobal(
      'AudioContext',
      class {
        state = 'suspended';
        currentTime = 0;
        sampleRate = 48000;
        destination = node();
        resume = go;
        suspend = (): Promise<void> => Promise.resolve();
        addEventListener = vi.fn();
        createGain = node;
        createBufferSource = node;
        createConstantSource = node;
        createDynamicsCompressor = node;
        createBuffer = (): unknown => ({ copyToChannel: vi.fn(), getChannelData: () => new Float32Array(8) });
      },
    );
    vi.stubGlobal('document', { addEventListener: vi.fn(), removeEventListener: vi.fn(), hidden: false });
    vi.stubGlobal('window', globalThis);
  }
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it('再開を断られたら知らせ、止めた後なら知らせない', async () => {
    install(() => Promise.reject(new Error('NotAllowedError')));
    const a = new Sound(),
      b = new Sound();
    a.onFail = vi.fn();
    b.onFail = vi.fn();
    expect(a.start([0, 1, 0, -1])).toBe(true);
    b.start([0, 1, 0, -1]);
    b.stop();
    await Promise.resolve();
    await Promise.resolve();
    expect(a.onFail).toHaveBeenCalledOnce();
    expect(b.onFail).not.toHaveBeenCalled();
  });
  it('再開できれば知らせない', async () => {
    install(() => Promise.resolve());
    const a = new Sound();
    a.onFail = vi.fn();
    expect(a.start([0, 1, 0, -1])).toBe(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(a.onFail).not.toHaveBeenCalled();
    expect(a.on).toBe(true);
  });
});
