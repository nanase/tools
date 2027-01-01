import { beforeEach, describe, expect, it } from 'vitest';
import { ARC, type Net } from '../src/lib/circuit/net';
import { type Band, demoBand, flows, insideBand, spans } from '../src/tools/diode/bands';
import { back, best, DEMOS, demoOf, gain, HEARD, restart, S, STATIONS, SWING, tuned } from '../src/tools/diode/demos';
import {
  ampText,
  CV_MIN,
  current,
  depletion,
  farad,
  forwardV,
  KINDS,
  type Kind,
  kindOf,
  LUX,
  series,
  voltText,
} from '../src/tools/diode/device';
import { Micro } from '../src/tools/diode/micro';
import { DEMO_ITEMS, KIND_ITEMS, START } from '../src/tools/diode/params';

const [pn, sb, zd, ph, vc] = ['pn', 'sb', 'zd', 'ph', 'vc'].map(kindOf);

describe('電圧と電流', () => {
  it('データシートの表の値に合う', () => {
    /* 1N4007 は 1 A で 1.1 V 以下、1N5819 は 1 A で 0.6 V 以下 */
    expect(forwardV(pn, 1)).toBeGreaterThan(0.8);
    expect(forwardV(pn, 1)).toBeLessThan(1.1);
    expect(forwardV(sb, 1)).toBeLessThan(0.6);
    /* 1N4733A は 49 mA で 5.1 V */
    expect(current(zd, -5.1)).toBeCloseTo(-0.049, 3);
    /* BPW21R は 1 lx で 9 nA、50 mA で 1.0 V */
    expect(current(ph, -5, 1000)).toBeCloseTo(-9e-6, 7);
    expect(forwardV(ph, 0.05)).toBeCloseTo(1, 1);
  });
  it.each(KINDS.map((k) => [k.name, k] as const))('%s: 電圧を上げると電流は増え続ける', (_, k) => {
    let last = -Infinity;
    for (let v = -10; v <= 2.5; v += 0.01) {
      const i = current(k, v);
      expect(i).toBeGreaterThanOrEqual(last);
      last = i;
    }
    expect(current(k, 0)).toBe(0);
  });
  it.each(KINDS.map((k) => [k.name, k] as const))('%s: 電流から求めた電圧は、元の電圧に戻る', (_, k) => {
    for (const v of [0.1, 0.3, 0.6, 0.9]) expect(forwardV(k, current(k, v))).toBeCloseTo(v, 6);
  });
  it('ショットキーは整流用より低い電圧で流れ、漏れる電流は大きい', () => {
    expect(forwardV(sb, 0.05)).toBeLessThan(forwardV(pn, 0.05) - 0.3);
    expect(-current(sb, -5)).toBeGreaterThan(-current(pn, -5) * 100);
  });
  it('抵抗とつないだときの電圧は、ダイオードと抵抗で分け合う', () => {
    for (const k of KINDS)
      for (const e of [-10, -6, -1, 0.4, 3, 10]) {
        const { v, i } = series(k, e, 100);
        expect(v + i * 100).toBeCloseTo(e, 6);
        expect(current(k, v)).toBeCloseTo(i, 5);
      }
    expect(series(pn, 0, 100)).toEqual({ v: 0, i: 0 });
  });
  it('電源がなくても、光が当たると順方向の電圧が出る', () => {
    /* BPW21R の開放電圧は 1 klx で 450 mV */
    const { v, i } = series(ph, 0, 1e9, 1000);
    expect(v).toBeCloseTo(0.45, 1);
    expect(Math.abs(i)).toBeLessThan(LUX * 1000);
  });
});

describe('空乏層と静電容量', () => {
  it.each(KINDS.map((k) => [k.name, k] as const))('%s: 逆方向の電圧で広がり、順方向で狭くなる', (_, k) => {
    expect(depletion(k, -8)).toBeGreaterThan(depletion(k, -3));
    expect(depletion(k, -3)).toBeGreaterThan(depletion(k, 0));
    expect(depletion(k, 0)).toBeGreaterThan(depletion(k, 0.5));
  });
  it('静電容量は電圧を上げるほど小さく、推定の範囲とのつなぎ目で跳ばない', () => {
    let last = Infinity;
    for (let v = 0; v <= 10; v += 0.05) {
      expect(farad(v)).toBeLessThanOrEqual(last);
      last = farad(v);
    }
    expect(farad(CV_MIN + 1e-6)).toBeCloseTo(farad(CV_MIN), 3);
    expect(farad(3)).toBeCloseTo(29, 6);
  });
  it('可変容量ダイオードの空乏層は、静電容量に反比例する', () => {
    expect(depletion(vc, -5) * farad(5)).toBeCloseTo(depletion(vc, -10) * farad(10), 9);
  });
});

describe('表記', () => {
  it('電流は大きさに合う単位にする', () => {
    expect([0, 1e-9, 5e-7, 9e-6, 0.0008, 0.0523, -0.049, 1.5].map(ampText)).toEqual([
      '0 mA',
      'ほぼ 0',
      '0.5 µA',
      '9.0 µA',
      '0.80 mA',
      '52.3 mA',
      '−49.0 mA',
      '1.50 A',
    ]);
  });
  it('丸めて 0 になる負の電圧に − を付けない', () => {
    expect([-0.01, -6, 0.723].map((v) => voltText(v))).toEqual(['0.0 V', '−6.0 V', '0.7 V']);
  });
});

/** 回路例 id を sec 秒だけ計算する。each に途中の状態を渡す */
function run(id: string, sec: number, each: (n: Net) => void = () => {}): Net {
  const d = demoOf(id),
    n = d.net();
  for (let i = 0; i < Math.round(sec / d.dt); i++) {
    n.step(d.dt);
    each(n);
  }
  return n;
}
const range = (id: string, sec: number, f: (n: Net) => number, from = 0): [number, number] => {
  let lo = Infinity,
    hi = -Infinity;
  run(id, sec, (n) => {
    if (n.t < from) return;
    lo = Math.min(lo, f(n));
    hi = Math.max(hi, f(n));
  });
  return [lo, hi];
};
const bulb = (n: Net) => n.x[2] - n.x[3];

describe('回路例', () => {
  beforeEach(() => restart('pn'));
  it('ブリッジは交流のどちら向きの電流も、電球の同じ向きへ流す', () => {
    const [lo, hi] = range('br', 0.04, bulb);
    expect(lo).toBeGreaterThan(-0.05);
    /* ダイオード 2 個分だけ、電源の山の 12 V より低い */
    expect(hi).toBeGreaterThan(10);
    expect(hi).toBeLessThan(11);
  });
  it('コンデンサをつなぐと、電球の電圧の谷が浅くなる', () => {
    S.cap = true;
    const [lo] = range('br', 0.1, bulb, 0.06);
    expect(lo).toBeGreaterThan(6);
  });
  it('電池を逆につなぐと、ダイオードがあるときだけ機器を守れる', () => {
    restart('sb');
    S.pole = 'rev';
    expect(run('guard', 0.5).x[2]).toBeCloseTo(0, 1);
    S.has = false;
    expect(run('guard', 0.5).x[2]).toBeLessThan(-5.5);
  });
  it('コイルのサージは、ダイオードがあれば電源の電圧より少し高いだけで済む', () => {
    const cut = (has: boolean): number => {
      restart('pn');
      S.has = has;
      const d = demoOf('fly'),
        n = d.net();
      let top = 0;
      for (let i = 0; i < 0.06 / d.dt; i++) {
        if (n.t > 0.03) S.sw = false;
        n.step(d.dt);
        top = Math.max(top, Math.abs(n.v(2)));
      }
      return top;
    };
    expect(cut(true)).toBeLessThan(14);
    expect(cut(false)).toBeGreaterThan(ARC * 0.95);
    expect(cut(false)).toBeLessThan(ARC * 1.1);
  });
  it('入力が揺れても、ツェナーダイオードの電圧はほとんど変わらない', () => {
    restart('zd');
    const [lo, hi] = range('zener', 6, (n) => n.x[2], 0.1);
    /* 入力は 5 V の幅で揺れる */
    expect(hi - lo).toBeLessThan(0.6);
    expect((hi + lo) / 2).toBeCloseTo(5, 0);
  });
  it('信号の大きさは、順方向の電圧で抑えられる', () => {
    const [lo, hi] = range('clip', 0.04, (n) => n.x[2]);
    expect(hi).toBeLessThan(0.8);
    expect(lo).toBeCloseTo(-hi, 2);
    S.amp = 0.3;
    expect(range('clip', 0.04, (n) => n.x[2])[1]).toBeCloseTo(0.3, 1);
  });
  it('測った電圧は、明るさに比例する', () => {
    restart('ph');
    S.lux = 1000;
    const a = run('light', 0.5).x[2];
    S.lux = 500;
    expect(run('light', 0.5).x[2]).toBeCloseTo(a / 2, 1);
    expect(a).toBeCloseTo(0.9, 1);
  });
});

describe('放送局の選択', () => {
  beforeEach(() => restart('vc'));
  it('電圧を上げると、選ぶ周波数が高くなる', () => {
    let last = 0;
    for (let v = 1.5; v <= 10; v += 0.1) {
      expect(tuned(v)).toBeGreaterThan(last);
      last = tuned(v);
    }
  });
  it('どの放送局も、入力できる範囲の電圧で選べる', () => {
    for (const [k, s] of STATIONS.entries()) {
      let top = 0;
      for (let v = 1.5; v <= 10; v += 0.1) if (best(tuned(v)).k === k) top = Math.max(top, best(tuned(v)).g);
      expect(top).toBeGreaterThan(0.95);
      expect(gain(s, s)).toBe(1);
    }
  });
  it('局と局の中間では、どの局も受信できない', () => {
    for (const f of [82.2, 88.2]) expect(best(f).g).toBeLessThan(HEARD);
  });
  it('可変容量ダイオードには、選局の電圧がそのまま掛かる', () => {
    S.vt = 6;
    expect(back(run('tune', 0.2))).toBeCloseTo(6, 1);
    S.dirs[0] = -1;
    expect(back(run('tune', 0.2))).toBe(0);
  });
});

it('メニューの項目は、種類と回路例のすべてに対応する', () => {
  expect(KIND_ITEMS.map((x) => x.v)).toEqual(KINDS.map((k) => k.id));
  expect(DEMO_ITEMS.map((x) => x.v)).toEqual(DEMOS.map((d) => d.id));
  expect(Object.keys(START).sort()).toEqual(KINDS.map((k) => k.id).sort());
});

describe('入力欄の色', () => {
  const list = Array.from({ length: 151 }, (_, i) => i / 10);
  /** 入力の電圧の欄で、流れる範囲の始まり */
  const from = (): number => {
    const { on } = demoBand('vin', 0.1) as Band;
    return list.find(on) ?? Infinity;
  };
  beforeEach(() => restart('zd'));
  it('入力の電圧の欄は、図の回路で電流の粒が動く範囲と一致する', () => {
    for (const wave of [true, false])
      for (const load of [true, false]) {
        Object.assign(S, { wave, load });
        for (const [dv, want] of [
          [0.3, true],
          [-0.3, false],
        ] as const) {
          S.vin = from() + dv;
          let moved = false;
          run('zener', 3, (n) => {
            moved ||= flows(n.i[0], 0.1);
          });
          expect(moved).toBe(want);
        }
      }
  });
  it('入力が変わる間は、流れる範囲が変動の幅だけ広がる', () => {
    const a = from();
    S.wave = false;
    expect(from() - a).toBeCloseTo(SWING, 6);
  });
  it('範囲は並びの端から端までを、すき間なく分ける', () => {
    const ss = spans(list, insideBand(zd, 120, 0).on);
    expect(ss[0][0]).toBe(0);
    expect(ss.at(-1)?.[1]).toBe(list.length - 1);
    for (let i = 1; i < ss.length; i++) {
      expect(ss[i][0]).toBe(ss[i - 1][1] + 1);
      expect(ss[i][2]).not.toBe(ss[i - 1][2]);
    }
  });
});

describe('接合の拡大図', () => {
  /** v [V] を sec 秒かけたときの、接合面から見た n 型の電子の最も近い距離 [px] */
  const near = (kind: Kind, v: number, i: number, sec: number): number => {
    const m = new Micro(kind, 1000, 210, { r: 9, gap: 41, speed: 74, px: 15 }, v);
    for (let t = 0; t < sec; t += 1 / 30) m.step(1 / 30, v, i);
    return Math.min(...m.at('n'));
  };
  it.each(KINDS.map((k) => [k.name, k] as const))('%s: 逆方向のまま置いても、粒が空乏層から離れ続けない', (_, k) => {
    const { v, i } = series(k, -10, 120);
    expect(near(k, v, i, 120)).toBeLessThan(near(k, v, i, 5) + 40);
  });
});
