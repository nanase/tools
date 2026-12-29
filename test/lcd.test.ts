import { describe, expect, it } from 'vitest';
import { Part } from '../src/tools/lcd/bench';
import { CB5, Cell, E0, KIND, type Mode, N } from '../src/tools/lcd/cell';
import { FONT, inside, lean, MID, SEGS } from '../src/tools/lcd/digits';
import { AXES, fix, pass, pct, ray, rgb, stokes, tones } from '../src/tools/lcd/light';
import { ATOMS, GROUP, Swarm } from '../src/tools/lcd/mol';
import { STEPS } from '../src/tools/lcd/steps';
import { FILMS, MOLECULE, WORDS } from '../src/tools/lcd/words';
import { CALM, HOLD, MAX, pinchStep, Steps, stopAt, wheelStep } from '../src/tools/lcd/zoom';
import { lengthOf } from '../src/tools/lcd/zoom-marks';

const FRONT = ray(0, 0);
const cell = (m: Mode, v: number, t = 0.3): Cell => {
  const c = new Cell(m);
  c.v = v;
  c.step(t);
  return c;
};
const light = (c: Cell, nm = 550): number => pct(c, FRONT, nm, ...AXES[c.mode]);

describe('分子の向き', () => {
  it('電圧がなければ、TN 方式は 90° ねじれ、IPS 方式は向きがそろう', () => {
    const [tn, ips] = [cell('tn', 0), cell('ips', 0)];
    expect(tn.ph[N] - tn.ph[0]).toBeCloseTo(Math.PI / 2);
    expect(tn.ph[N / 2]).toBeCloseTo(Math.PI / 4, 2);
    for (const p of ips.ph) expect(p).toBeCloseTo(KIND.ips.p0);
  });
  it('TN 方式の分子は、しきい値より低い電圧ではほとんど動かず、高い電圧で起き上がる', () => {
    const { k1, k2, k3, ep, es } = CB5;
    const vth = Math.PI * Math.sqrt((k1 + (k3 - 2 * k2) / 4) / (E0 * (ep - es)));
    expect(vth).toBeCloseTo(0.77, 2);
    expect(cell('tn', vth * 0.7).th[N / 2]).toBeLessThan(0.2);
    expect(cell('tn', vth * 3).th[N / 2]).toBeGreaterThan(1.4);
  });
  it('IPS 方式の分子は、画面と平行なまま回る', () => {
    const c = cell('ips', KIND.ips.vmax);
    expect(Math.max(...c.th)).toBe(0);
    expect(c.ph[N / 2] - KIND.ips.p0).toBeGreaterThan(0.6);
  });
  it('膜に触れる分子は、電圧をかけても動かない', () => {
    for (const m of ['tn', 'ips'] as const) {
      const [a, b] = [new Cell(m), cell(m, KIND[m].vmax)];
      for (const i of [0, N]) expect([b.th[i], b.ph[i]]).toEqual([a.th[i], a.ph[i]]);
    }
  });
  it('電圧を切ると、元の向きに戻る', () => {
    const c = cell('tn', 3);
    c.v = 0;
    c.step(0.002);
    const mid = c.th[N / 2];
    c.step(0.3);
    expect(mid).toBeGreaterThan(0.5);
    expect(c.th[N / 2]).toBeLessThan(0.1);
  });
  it('つり合った後に計算を休んでも、電圧を変えれば休まない場合と同じ向きになる', () => {
    for (const m of ['tn', 'ips'] as const) {
      const [p, c] = [new Part(m), new Cell(m)];
      for (const q of [1, 0.4, 0]) {
        p.cell.v = c.v = q * KIND[m].vmax;
        for (let i = 0; i < 90; i++) {
          p.step(1 / 60);
          c.step(1 / 60);
        }
        expect(p.cell.th[N / 2]).toBeCloseTo(c.th[N / 2], 3);
        expect(p.cell.ph[N / 2]).toBeCloseTo(c.ph[N / 2], 3);
      }
    }
  });
});

describe('光', () => {
  it('TN 方式は電圧なしで明るく、IPS 方式は電圧なしで暗い', () => {
    expect(light(cell('tn', 0))).toBeGreaterThan(0.99);
    expect(light(cell('tn', 3))).toBeLessThan(0.01);
    expect(light(cell('ips', 0))).toBeLessThan(0.001);
    expect(light(cell('ips', KIND.ips.vmax))).toBeGreaterThan(0.85);
  });
  it('TN 方式の値は、ねじれた層の式と合う', () => {
    /* 壁での傾きのぶんだけ、わずかにずれる */
    const { d } = KIND.tn;
    for (const nm of [450, 550, 650]) {
      const u = (2 * d * (CB5.ne - CB5.no)) / (nm * 1e-9);
      const t = 1 - Math.sin((Math.PI / 2) * Math.sqrt(1 + u * u)) ** 2 / (1 + u * u);
      expect(light(cell('tn', 0), nm)).toBeCloseTo(t, 1);
    }
  });
  it('前の偏光板を 90° 回すと、明暗が入れ替わる', () => {
    const c = cell('tn', 0);
    const [rear, front] = AXES.tn;
    expect(pct(c, FRONT, 550, rear, front) + pct(c, FRONT, 550, rear, front + Math.PI / 2)).toBeCloseTo(1);
  });
  it('正面から見た偏光板は、透過軸の向きの振動を通す', () => {
    const [x, y] = pass(FRONT, 0.5);
    expect([Math.abs(x), Math.abs(y)].map((v) => Number(v.toFixed(6)))).toEqual(
      [Math.cos(0.5), Math.sin(0.5)].map((v) => Number(v.toFixed(6))),
    );
  });
  it('シェーダに渡す 3 つの値から、同じ明るさが求まる', () => {
    for (const m of ['tn', 'ips'] as const) {
      const c = cell(m, KIND[m].vmax * 0.4);
      const [rear, front] = AXES[m];
      const s = stokes(c, rear);
      const want = rgb(c, FRONT);
      for (let k = 0; k < 3; k++) {
        const t = (s[0][k] + s[1][k] * Math.cos(2 * front) + s[2][k] * Math.sin(2 * front)) / 2;
        expect(Math.max(0, t)).toBeCloseTo(want[k], 6);
      }
    }
  });
  it('明るさの表は 65 段で、暗いほうから明るいほうへ並ぶ', () => {
    const t = tones('ips', (m) => new Cell(m));
    expect([t.volt.length, t.cells.length]).toEqual([65, 65]);
    for (let i = 1; i < 65; i++) expect(t.volt[i]).toBeGreaterThanOrEqual(t.volt[i - 1]);
    const y = t.cells.map((c) => light(c));
    expect(y[64]).toBeGreaterThan(y[32]);
    expect(y[32]).toBeGreaterThan(y[0]);
    for (const row of fix(t, 'ips')) {
      expect([row.length, row[0]]).toEqual([65, 0]);
      expect(Math.max(...row)).toBeLessThanOrEqual(1);
    }
  });
});

describe('拡大', () => {
  const wheel = (deltaY: number, o: { deltaMode?: number; ctrlKey?: boolean } = {}): number =>
    wheelStep({ deltaY, deltaMode: 0, ctrlKey: false, ...o });
  it('上へ回すと拡大し、1 回の量には上限がある', () => {
    expect(wheel(-100)).toBeCloseTo(0.12);
    expect(wheel(100)).toBeCloseTo(-0.12);
    expect(wheel(-5000)).toBe(wheel(-120));
    expect(wheel(-3, { deltaMode: 1 })).toBeCloseTo(wheel(-90));
    expect(wheel(-10, { ctrlKey: true })).toBeGreaterThan(wheel(-10));
  });
  it('2 本指を広げると拡大し、同じだけ狭めると元に戻る', () => {
    expect(pinchStep(100, 200)).toBeCloseTo(0.35, 2);
    expect(pinchStep(100, 200) + pinchStep(200, 100)).toBeCloseTo(0);
    expect(pinchStep(0, 100)).toBe(0);
  });
  it('段を通り過ぎずに止まる', () => {
    expect(stopAt(0.95, 1.07)).toBe(1);
    expect(stopAt(1, 1.12)).toBeCloseTo(1.12);
    expect(stopAt(1.05, 0.93)).toBe(1);
    expect(stopAt(1, 0.88)).toBeCloseTo(0.88);
    expect(stopAt(2.95, 3.3)).toBe(MAX);
    expect(stopAt(MAX, 3.2)).toBe(MAX);
    expect(stopAt(0, -0.2)).toBe(0);
  });
  it('ホイールを回し続けると、段で少し止まってから先へ進む', () => {
    const s = new Steps();
    const seen: number[] = [];
    let goal = 0;
    for (let t = 1000; goal < MAX && t < 9000; t += 40) {
      goal = s.move(goal, 0.12, t);
      seen.push(goal);
    }
    expect(goal).toBe(MAX);
    for (const k of [1, 2]) {
      const stay = seen.filter((v) => v === k).length * 40;
      expect(stay).toBeGreaterThanOrEqual(HOLD);
      expect(stay).toBeLessThan(HOLD + 80);
    }
  });
  it('「画面」で縮小する向きと、ページを動かしている途中は、ページのスクロールに渡す', () => {
    const s = new Steps();
    expect(s.passes(0, -0.1, 1000)).toBe(true);
    expect(s.passes(0, 0.1, 1000)).toBe(false);
    expect(s.passes(MAX, 0.1, 1000)).toBe(false);
    s.scrolled = 1000;
    expect(s.passes(0, 0.1, 1000 + CALM - 1)).toBe(true);
    expect(s.passes(0, 0.1, 1000 + CALM)).toBe(false);
  });
  it('「画面」に戻った直後の勢いは、ページに渡さない', () => {
    const s = new Steps();
    expect(s.move(0.05, -0.12, 1000)).toBe(0);
    expect(s.passes(0, -0.1, 1000 + HOLD - 1)).toBe(false);
    expect(s.passes(0, -0.1, 1000 + HOLD)).toBe(true);
  });
  it('長さを読みやすい単位で書く', () => {
    expect([50, 10, 5, 1, 0.05, 0.001, 5e-7].map(lengthOf)).toEqual([
      '5 cm',
      '1 cm',
      '5 mm',
      '1 mm',
      '50 µm',
      '1 µm',
      '0.5 nm',
    ]);
  });
});

describe('図の形', () => {
  it('数字の形は、どれも自分の中心を含み、ほかと重ならない', () => {
    for (const [i, m] of MID.entries()) expect(SEGS.flatMap((s, j) => (inside(s, m) ? [j] : []))).toEqual([i]);
    expect(lean([5, 9])).toEqual([5, 9]);
    expect(FONT.map((f) => f.length)).toEqual([6, 2, 5, 5, 4, 5, 6, 3, 7, 6]);
  });
  it('5CB の原子の数と長さが合う', () => {
    const n = (k: string): number => ATOMS.filter((a) => a.k === k).length;
    expect([n('c'), n('h'), n('n')]).toEqual([18, 19, 1]);
    const xs = ATOMS.map((a) => a.p[0]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(1.5);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(2);
    for (const [lo, hi] of Object.values(GROUP)) expect(xs.some((x) => x >= lo && x < hi)).toBe(true);
  });
  it('注目する分子の原子の位置を、毎回返す', () => {
    const s = new Swarm([3, 3, 3], 20);
    s.rods([1, 0, 0], [0, 0, 1]);
    const xs = s.hero.map((p) => p[0]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(1.4);
  });
});

describe('文', () => {
  const all = [...WORDS.color, ...WORDS.mono, MOLECULE, FILMS.color, FILMS.mono];
  it('解説は図の中で重ならない id を持ち、3 文までに収まる', () => {
    for (const list of all) {
      expect(new Set(list.map((n) => n.id)).size).toBe(list.length);
      for (const n of list) {
        expect(n.text.split('。').length - 1, n.name).toBeLessThanOrEqual(3);
        expect(n.text.endsWith('。')).toBe(true);
        expect([...n.text].length, n.name).toBeLessThanOrEqual(95);
      }
    }
  });
  it('しくみは 8 段', () => {
    expect(STEPS).toHaveLength(8);
  });
});
