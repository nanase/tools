import { afterEach, describe, expect, test } from 'vitest';
import { mulberry32, setRandomSource } from '../src/lib/num/rng';
import { accept, formatter, resolve, valueList } from '../src/lib/ui/param-core';
import { Clock } from '../src/tools/capacitor/circuit';
import { closed, DEMOS, type DemoId, diode, RECT, RED, type Run, VTN, VTP, WHITE } from '../src/tools/capacitor/demos';
import { ampText, capText, ohmText, voltText } from '../src/tools/capacitor/format';
import { Inside } from '../src/tools/capacitor/inside';
import { highpass, loop } from '../src/tools/capacitor/loop';
import { CAPS, INSIDE, micro, OPEN } from '../src/tools/capacitor/params';
import { Plates } from '../src/tools/capacitor/plates';

afterEach(() => setRandomSource(null));

/** 回路例 id を静電容量 c [µF] で始める */
function begin(id: DemoId, c: number): Clock {
  const k = new Clock();
  k.use(id, c);
  return k;
}
/** sec [s] の間の、なし・ありの最低と最高 */
function range(k: Clock, sec: number, f: (r: Run) => number): [number, number][] {
  const out: [number, number][] = [
    [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY],
    [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY],
  ];
  for (let t = 0; t < sec; t += k.demo.dt) {
    k.run(k.demo.dt);
    k.runs.forEach((r, j) => {
      out[j] = [Math.min(out[j][0], f(r)), Math.max(out[j][1], f(r))];
    });
  }
  return out;
}

describe('コンデンサ: 極板', () => {
  test('空から時定数だけ充電すると 63 % になり、やがて電源の電圧になる', () => {
    const p = new Plates();
    expect(p.c).toBeCloseTo(0.005, 12);
    expect(p.tau).toBeCloseTo(1.65, 12);
    for (let k = 0; k < 99; k++) p.step(1 / 60);
    expect(p.v).toBeCloseTo(10 * (1 - Math.exp(-1)), 6);
    expect(p.i).toBeCloseTo((10 - p.v) / 330, 12);
    for (let k = 0; k < 1800; k++) p.step(1 / 60);
    expect(p.v).toBeCloseTo(10, 3);
    expect(p.moved).toBeCloseTo(p.q, 12);
  });
  test('放電すると電流が逆に流れ、流れた電荷が戻る', () => {
    const p = new Plates();
    p.q = p.c * 10;
    p.pos = 'dis';
    for (let k = 0; k < 99; k++) p.step(1 / 60);
    expect(p.v).toBeCloseTo(10 * Math.exp(-1), 6);
    expect(p.i).toBeLessThan(0);
    expect(p.moved).toBeCloseTo(p.q - p.c * 10, 12);
  });
  test('切り離して極板を動かすと、電荷は変わらず電圧だけが変わる', () => {
    const p = new Plates();
    p.q = p.c * 10;
    p.pos = 'off';
    Object.assign(p.aim, { area: 0.5, gap: 1 });
    expect(p.moving).toBe(true);
    for (let k = 0; k < 60; k++) p.step(1 / 60);
    expect(p.moving).toBe(false);
    expect(p.c).toBeCloseTo(0.0025, 12);
    expect(p.v).toBeCloseTo(20, 9);
    expect([p.i, p.moved]).toEqual([0, 0]);
  });
  test('電源につないだまま極板を近づけると、電流が流れ込む', () => {
    const p = new Plates();
    p.q = p.c * 10;
    p.aim.gap = 0.5;
    for (let k = 0; k < 30; k++) p.step(1 / 60);
    expect(p.v).toBeLessThan(10);
    expect(p.i).toBeGreaterThan(0);
  });
  test('交流では、周波数を変えても電圧が飛ばない', () => {
    const p = new Plates();
    p.ac = true;
    for (let k = 0; k < 47; k++) p.step(1 / 60);
    const was = p.supply;
    p.f = 2;
    expect(p.supply).toBe(was);
    p.step(1 / 240);
    expect(Math.abs(p.supply - was)).toBeLessThan(0.6);
  });
});

describe('電圧の波形', () => {
  test('交流から直流に替えた後も、負の波形が残る間は負の側を出す', () => {
    const q = new Inside(),
      low = (): number => q.charts()[0].range[0],
      run = (sec: number): void => {
        for (let t = 0; t < sec; t += 0.05) q.step(0.05);
      };
    run(1);
    expect(low()).toBe(0);
    q.cell.ac = true;
    q.empty();
    run(4);
    q.cell.ac = false;
    q.empty();
    run(1);
    expect(low()).toBeLessThan(-10);
    run(11);
    expect(low()).toBe(0);
  });
});

describe('電流の波形', () => {
  test('電源の電圧を下げたときも、極板を離して放電したときも、範囲に収まる', () => {
    const top = (q: Inside): number => q.charts()[1].range[1],
      most = (q: Inside): number => Math.max(...q.charts()[1].traces[0].hist.map((p) => Math.abs(p[1]))),
      run = (q: Inside, sec: number): void => {
        for (let t = 0; t < sec; t += 0.05) q.step(0.05);
      },
      a = new Inside();
    run(a, 9);
    a.cell.e = 0;
    run(a, 1);
    expect(most(a)).toBeGreaterThan(25);
    expect(top(a)).toBeGreaterThanOrEqual(most(a));
    const b = new Inside();
    Object.assign(b.cell.aim, { area: 1, gap: 0.5 });
    run(b, 20);
    b.cell.pos = 'off';
    Object.assign(b.cell.aim, { area: 0.5, gap: 1 });
    run(b, 2);
    expect(b.cell.v).toBeCloseTo(40, 0);
    b.cell.pos = 'dis';
    run(b, 1);
    expect(most(b)).toBeGreaterThan(100);
    expect(top(b)).toBeGreaterThanOrEqual(most(b));
  });
});

describe('コンデンサ: 回路例', () => {
  test('ダイオードと LED の順電圧', () => {
    for (const [k, i, v] of [
      [RECT, 0.1, 0.735],
      [RED, 0.003, 1.81],
      [WHITE, 0.5, 3.61],
    ] as const) {
      expect(k.nv * Math.log1p(i / k.is) + i * k.rs).toBeCloseTo(v, 2);
      expect(diode(k.nv * Math.log1p(i / k.is) + i * k.rs, k)).toBeCloseTo(i, 6);
    }
    expect(diode(0, RECT)).toBe(0);
    expect(diode(-100, RECT)).toBeCloseTo(-RECT.is, 12);
  });
  test.each([
    [47, 0.88, 10.87],
    [470, 7.47, 9.91],
    [2200, 8.42, 9.1],
  ])('平滑化: %d µF で電球の電圧が %d〜%d V', (c, lo, hi) => {
    const [no, has] = range(begin('ripple', c), 0.04, (r) => r.net.x[2]);
    expect(no[0]).toBeCloseTo(0, 2);
    expect(no[1]).toBeCloseTo(10.91, 1);
    expect(has[0]).toBeCloseTo(lo, 1);
    expect(has[1]).toBeCloseTo(hi, 1);
  });
  test('平滑化: コンデンサがあると、電源の電流のピークが大きくなる', () => {
    const [no, has] = range(begin('ripple', 470), 0.02, (r) => -r.net.i[0]);
    expect(no[1]).toBeCloseTo(0.091, 2);
    expect(has[1]).toBeCloseTo(0.528, 2);
  });
  test.each([
    [470, 1.18],
    [2200, 5.48],
  ])('電源を切った後: %d µF の LED の電流が 10 % になるまで %d 秒', (c, sec) => {
    const k = begin('hold', c),
      led = (): number => k.runs[1].net.i[2],
      i0 = led();
    expect(k.runs[1].net.x[2]).toBeCloseTo(4.42, 1);
    expect(i0).toBeCloseTo(0.00262, 4);
    k.act();
    const from = k.t;
    while (led() > i0 * 0.1) k.run(k.demo.dt);
    expect(k.t - from).toBeCloseTo(sec, 1);
    expect(k.runs[0].net.i[2]).toBeCloseTo(0, 6);
  });
  test.each([
    [220, 0.544],
    [2200, 0.573],
    [4700, 0.552],
  ])('フラッシュ: %d µF で最大 %d A', (c, a) => {
    const k = begin('flash', c);
    k.act();
    k.run(0.08);
    expect(k.runs[0].peak).toBeCloseTo(0.0448, 3);
    expect(k.runs[1].peak).toBeCloseTo(a, 2);
  });
  test('チャタリング: なしでは 2 回以上、0.47 µF 以上では毎回 1 回だけ数える', () => {
    setRandomSource(mulberry32(1));
    for (const c of [0.47, 1]) {
      const k = begin('bounce', c);
      for (let n = 1; n <= 12; n++) {
        k.zero();
        k.act();
        k.run(0.12);
        expect(k.runs[0].count).toBeGreaterThanOrEqual(2);
        expect(k.runs[1].count).toBe(1);
      }
    }
    expect([VTN, VTP].map((v) => v.toFixed(3))).toEqual(['1.778', '2.778']);
  });
  test('チャタリング防止: 受け付けた直後に続けて押しても、コンデンサありは数え落とさない', () => {
    setRandomSource(mulberry32(3));
    const k = begin('bounce', 1);
    for (let n = 1; n <= 10; n++) {
      k.act();
      for (let t = 0; k.busy && t < 1; t += 1e-3) k.run(1e-3);
      k.run(1e-4);
      expect([k.ops.taps, k.runs[1].count]).toEqual([n, n]);
    }
  });
  test('ボタンは、前の動作が終わるまで受け付けない', () => {
    const k = begin('flash', 220);
    k.act();
    k.act();
    expect(k.ops.taps).toBe(1);
    k.run(0.05);
    expect(k.busy).toBe(false);
    k.act();
    expect(k.ops.taps).toBe(2);
    expect([0, 1, 2.5, 3, 9].map((t) => closed([1, 2, 3], t))).toEqual([false, true, false, true, true]);
  });
  test('低音カット: 低い音だけが小さくなる', () => {
    const k = begin('treble', 4.7),
      n = 1250,
      /* 1 周期（200 Hz）分の波形から、周波数 f の振幅を求める */
      rows = Array.from({ length: n }, () => {
        k.run(k.demo.dt);
        return [k.t, ...k.runs.map((r) => r.net.x[2])];
      }),
      amp = (f: number, j: number): number =>
        (2 / n) *
        Math.hypot(...[Math.sin, Math.cos].map((g) => rows.reduce((s, r) => s + r[j] * g(2 * Math.PI * f * r[0]), 0)));
    expect(rows).toHaveLength(n);
    expect(amp(200, 1)).toBeCloseTo(4, 0);
    expect(amp(200, 2) / 4).toBeCloseTo(0.047, 2);
    expect(amp(5000, 2) / 1.5).toBeCloseTo(0.763, 1);
  });
  test('粒は、回路を流れた電荷の分だけ進む', () => {
    const k = begin('ripple', 470),
      was = [...k.runs[1].q];
    k.run(0.02);
    const [src, , load, cap] = k.runs[1].q.map((q, j) => q - was[j]);
    /* 1 周期で、コンデンサの出入りは釣り合い、電源から出た分が電球を通る */
    expect(Math.abs(cap)).toBeLessThan(load * 0.01);
    expect(-src).toBeCloseTo(load, 3);
  });
  test('波形は、表示する長さの分だけ残す', () => {
    const k = begin('ripple', 470),
      c = k.chart();
    expect(c.traces.map((t) => t.name)).toEqual(['交流電源', 'コンデンサなし', 'コンデンサあり']);
    expect(c.traces[0].hist.length).toBeLessThan(c.span / k.demo.dt + 30);
  });
});

describe('コンデンサ: 試聴', () => {
  test('フィルタは、遮断周波数で 3 dB 下がる 1 次のハイパスになる', () => {
    const fs = 48000,
      c = 4.7e-6,
      [b, a] = highpass(c, fs),
      gain = (f: number): number => {
        const w = (2 * Math.PI * f) / fs,
          abs = ([p, q]: [number, number]) => Math.hypot(p + q * Math.cos(w), q * Math.sin(w));
        return abs(b) / abs(a);
      };
    /* 双一次変換では、周波数 f の特性が fs / π · atan(πf / fs) に現れる */
    expect(gain((fs / Math.PI) * Math.atan(1 / (2 * 8 * c * fs)))).toBeCloseTo(Math.SQRT1_2, 9);
    expect(gain(200)).toBeCloseTo(0.047, 3);
  });
  test('繰り返しは 2 秒で、音が割れない', () => {
    const d = loop(8000);
    expect(d).toHaveLength(16000);
    expect(d.reduce((m, v) => Math.max(m, Math.abs(v)), 0)).toBeLessThan(1);
  });
});

describe('コンデンサ: 表記', () => {
  test('電圧・電流・静電容量・抵抗', () => {
    expect([voltText(-0.01), voltText(-9.94), voltText(5)]).toEqual(['0.0 V', '−9.9 V', '5.0 V']);
    expect([0, 0.00371, -0.0302, 0.573, 1.2].map(ampText)).toEqual(['0 mA', '3.71 mA', '−30.2 mA', '573 mA', '1.20 A']);
    expect([capText(0.047), capText(2200), ohmText(470), ohmText(2200)]).toEqual([
      '0.047 µF',
      '2200 µF',
      '470 Ω',
      '2.2 kΩ',
    ]);
  });
  test('どの欄も、範囲の両端の値を入力できる', () => {
    expect([INSIDE.e.min, OPEN.min]).toEqual([0, 0]);
    for (const d of [...Object.values(INSIDE), ...Object.values(CAPS), OPEN])
      for (const v of [d.min, d.max]) {
        expect(accept(d, v), `${d.k}: ${v}`).toBe(true);
        expect(resolve(d, valueList(d, 24), formatter(d), v)).toEqual({ w: v, why: '' });
      }
    expect(accept(INSIDE.e, -1)).toBe(false);
  });
  test('静電容量の欄は F で、選べる値だけを出す', () => {
    for (const d of DEMOS) {
      const p = CAPS[d.id];
      expect((p.list as number[]).map(micro)).toEqual(d.caps);
      expect(micro(p.v)).toBe(d.c0);
    }
    expect(CAPS.hold.format?.input?.(0.01)).toBe('10000 µ');
    expect(CAPS.bounce.format?.text?.(4.7e-8)).toBe('0.047 µF');
    expect(INSIDE.r.list).toEqual([330, 470, 680, 1000, 2200]);
  });
});
