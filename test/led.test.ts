/** LED のページの計算: データシートの値との一致、回路の動作点、状態の表示、バンド図、光の道、電子と正孔の動き */
import { describe, expect, it } from 'vitest';
import { Carriers, COUNT, PHOTON_REACH, PHOTON_SPEED } from '../src/tools/led/carriers';
import {
  breaks,
  type Circuit,
  currentAt,
  REVERSE_MAX,
  slopeHeight,
  solve,
  statusOf,
  voltsAt,
} from '../src/tools/led/circuit';
import { milliamps } from '../src/tools/led/iv-plot';
import { KINDS, type KindId, kindOf, photonEnergy } from '../src/tools/led/kinds';
import { HALF_X, landOf, lower, upper, WELL } from '../src/tools/led/land';
import { trace } from '../src/tools/led/optics';

const circuit = (p: Partial<Circuit> = {}): Circuit => ({ kind: kindOf('r'), e: 5, r: 150, forward: true, ...p });
const say = (c: Circuit, broken = false): string => statusOf(c, solve(c), broken).text;

describe('電圧と電流', () => {
  it('データシートの標準の順電圧で、決まった電流が流れる', () => {
    for (const k of KINDS) expect(currentAt(k, k.vf) / k.iRef).toBeCloseTo(1, 6);
  });
  /* 点は SOURCES.md の「グラフから読み取った点」 */
  it.each<[KindId, number, number]>([
    ['ir', 1, 1.12],
    ['ir', 20, 1.2],
    ['r', 8, 1.96],
    ['r', 70, 2.5],
    ['y', 70, 2.39],
    ['g', 14, 3.08],
    ['g', 40, 3.5],
    ['g', 72, 3.9],
    ['uv', 1, 2.98],
    ['uv', 80, 3.95],
  ])('%s の曲線が、グラフから読み取った点（%d mA で %d V）の近くを通る', (id, mA, v) => {
    expect(Math.abs(voltsAt(kindOf(id), mA / 1000) - v)).toBeLessThan(0.06);
  });
  it('緑と青は同じ曲線になる', () => {
    expect(voltsAt(kindOf('g'), 0.03)).toBe(voltsAt(kindOf('b'), 0.03));
  });
  it('0 V 以下では流れず、電圧とともに増える', () => {
    for (const k of KINDS) {
      expect(currentAt(k, 0)).toBe(0);
      expect(currentAt(k, -3)).toBe(0);
      let last = 0;
      for (let v = 0.5; v <= 12; v += 0.5) {
        const i = currentAt(k, v);
        expect(i).toBeGreaterThan(last);
        last = i;
      }
    }
  });
});

describe('回路', () => {
  it('抵抗器と LED の電圧の和が電池の電圧になり、同じ電流が流れる', () => {
    for (const kind of KINDS)
      for (const [e, r] of [
        [1.5, 47],
        [5, 150],
        [12, 1000],
      ]) {
        const p = solve(circuit({ kind, e, r }));
        expect(p.v + p.i * r).toBeCloseTo(e, 9);
        expect(currentAt(kind, p.v)).toBeCloseTo(p.i, 6);
      }
  });
  it('赤・5 V・150 Ω で約 20 mA 流れる', () => {
    const p = solve(circuit());
    expect(p.i * 1000).toBeCloseTo(19.4, 0);
    expect(p.v).toBeCloseTo(2.1, 1);
  });
  it('抵抗器を外すと電池の電圧がそのままかかり、壊れる電流になる', () => {
    const p = solve(circuit({ r: 0 }));
    expect(p.v).toBe(5);
    expect(breaks(kindOf('r'), p.i)).toBe(true);
    expect(breaks(kindOf('r'), solve(circuit()).i)).toBe(false);
  });
  it('逆方向では流れず、電池の電圧が逆向きにかかる', () => {
    expect(solve(circuit({ forward: false }))).toEqual({ v: -5, i: 0 });
  });
});

describe('状態の表示', () => {
  it('ふつうに光っている間は何も出さない', () => {
    expect(say(circuit())).toBe('');
  });
  it('見えない光・電圧不足・過電流・逆方向・破損を出し分ける', () => {
    expect(say(circuit({ kind: kindOf('ir') }))).toBe('赤外線（目に見えない光）');
    expect(say(circuit({ kind: kindOf('uv') }))).toBe('紫外線（目に見えない光）');
    expect(say(circuit({ e: 0 }))).toBe('電圧 0 V');
    expect(say(circuit({ e: 1.2 }))).toBe('電圧不足');
    expect(say(circuit({ r: 47 }))).toBe('過電流');
    expect(say(circuit({ forward: false }))).toBe('逆方向では電流が流れません');
    expect(say(circuit({ forward: false, e: REVERSE_MAX + 0.1 }))).toBe('逆方向の電圧が高すぎます');
    expect(say(circuit({ r: 0 }), true)).toBe('LED が壊れました');
  });
  it('電流の単位を大きさに合わせる', () => {
    expect(milliamps(0)).toBe('0 mA');
    expect(milliamps(1.64e-4)).toBe('160 µA');
    expect(milliamps(0.01936)).toBe('19.4 mA');
    expect(milliamps(1.234)).toBe('1,230 mA');
  });
});

describe('バンド図', () => {
  it('波長が短いほどエネルギーが大きい', () => {
    const e = KINDS.map(photonEnergy);
    expect(e).toEqual([...e].sort((a, b) => a - b));
    expect(photonEnergy(kindOf('ir'))).toBeCloseTo(1.32, 2);
    expect(photonEnergy(kindOf('b'))).toBeCloseTo(2.64, 2);
  });
  it('坂は順方向で低く、逆方向で高くなる', () => {
    for (const k of KINDS) {
      const none = slopeHeight(k, 0);
      expect(slopeHeight(k, k.vf)).toBeCloseTo(0.12, 9);
      expect(slopeHeight(k, k.vf / 2)).toBeLessThan(none);
      expect(slopeHeight(k, -5)).toBeCloseTo(none + 5, 9);
    }
  });
  it('p 型の側が高く、発光層はほかよりバンドギャップが狭い', () => {
    for (const k of KINDS) {
      const l = landOf(k, 0),
        gap = (x: number): number => upper(l, x) - lower(l, x);
      expect(upper(l, -HALF_X)).toBeGreaterThan(upper(l, HALF_X));
      expect(gap(0)).toBeCloseTo(l.gap, 9);
      expect(gap(WELL + 0.01)).toBeGreaterThan(gap(0));
    }
  });
});

describe('光の道', () => {
  it('左右対称で、真上へ出た光はまっすぐ進む', () => {
    const up = trace(210, 0);
    expect(up?.points.every(([x]) => Math.abs(x - 210) < 1e-9)).toBe(true);
    for (const a of [0.2, 0.5, 0.9]) {
      const [r, l] = [trace(210, a), trace(210, -a)];
      expect(r?.weight).toBeCloseTo(l?.weight ?? Number.NaN, 12);
      expect((r?.points.at(-1)?.[0] ?? 0) - 210).toBeCloseTo(210 - (l?.points.at(-1)?.[0] ?? 0), 6);
    }
  });
  it('樹脂の先で、光は真上の側へ曲がる', () => {
    const p = trace(210, 0.3)?.points ?? [],
      [a, b] = p.slice(-2);
    expect(Math.atan2(b[0] - a[0], a[1] - b[1])).toBeLessThan(0.3);
  });
});

describe('電子と正孔の動き', () => {
  const run = (c: Carriers, id: KindId, p: { v: number; i: number }, s: number, each = (): void => {}): void => {
    for (let t = 0; t < s; t += 1 / 60) {
      c.step(1 / 60, kindOf(id), p.v, p.i);
      each();
    }
  };
  it('電流が流れると光の粒が出て、止めると消える', () => {
    const c = new Carriers();
    let seen = 0;
    run(c, 'r', solve(circuit()), 4, () => {
      seen = Math.max(seen, c.photons.length);
    });
    expect(seen).toBeGreaterThan(2);
    run(c, 'r', { v: 0, i: 0 }, 0.6);
    expect(c.photons).toHaveLength(0);
    expect(c.drops).toHaveLength(0);
    expect(c.fade).toBe(0);
  });
  it('逆方向と電圧不足では光の粒が出ない', () => {
    for (const p of [solve(circuit({ forward: false })), solve(circuit({ e: 1.2 }))]) {
      const c = new Carriers();
      let seen = 0;
      run(c, 'r', p, 4, () => {
        seen += c.photons.length;
      });
      expect(seen).toBe(0);
    }
  });
  it('長く動かしても数は変わらず、図の外や、数にならない位置へ行かない', () => {
    for (const id of ['ir', 'uv'] as const) {
      const c = new Carriers();
      let lost = 0;
      run(c, id, solve(circuit({ kind: kindOf(id), e: 7 })), 20, () => {
        for (const p of c.photons) expect(p.t * PHOTON_SPEED).toBeLessThan(PHOTON_REACH);
        for (const p of [...c.electrons, ...c.holes]) if (!Number.isFinite(p.q + p.y + p.z)) lost++;
      });
      expect(lost).toBe(0);
      for (const set of [c.electrons, c.holes]) {
        expect(set).toHaveLength(COUNT);
        for (const p of set) {
          expect(Math.abs(p.q)).toBeLessThan(HALF_X + 0.6);
        }
      }
    }
  });
});
