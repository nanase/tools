import { describe, expect, it } from 'vitest';
import { C_KM, type Cond, HOME, L_KM, solve } from '../src/tools/power-transmission/grid';
import { Path } from '../src/tools/power-transmission/lane';
import { EXAMPLES, KM, KM_TICKS, PARAMS, roundVolt, SEND } from '../src/tools/power-transmission/params';
import { amp, dist, percent, rgb, volt, watt } from '../src/tools/power-transmission/show';
import { TALK } from '../src/tools/power-transmission/talk';
import { drawTrack, lowest } from '../src/tools/power-transmission/track';
import { build } from '../src/tools/power-transmission/world';

const cond = (o: Partial<Cond> = {}): Cond => ({ vg: 100, vs: 6600, p: 2000, km: 1, ohm: 0.5, ...o });
const LENGTHS = [0.1, 1, 10, 100, 1000];
const VOLTS = [100, 400, 1600, 3300, 6600];
const each = (fn: (c: Cond, ac: boolean) => void): void => {
  for (const km of LENGTHS) for (const vs of VOLTS) for (const ac of [true, false]) fn(cond({ km, vs }), ac);
};
const OMEGA = 2 * Math.PI * 50;

describe('送電の計算', () => {
  it('送り出した電力は、電線の損失と家に届く電力の和になる', () => {
    each((c, ac) => {
      const r = solve(c, true, ac);
      expect(r.sent).toBeCloseTo(r.loss + r.got, 6);
      expect(r.at(0).v).toBeCloseTo(r.v0, 6);
      expect(r.at(1).v).toBeCloseTo(r.v1, 6);
      expect(r.at(1).loss).toBeCloseTo(r.loss, 6);
      expect(r.at(0).loss).toBeCloseTo(0, 6);
    });
  });

  it('損失は、電線の各所の抵抗 × 電流² を足した値に一致する', () => {
    each((c, ac) => {
      const r = solve(c, true, ac),
        n = 4000;
      let sum = 0;
      for (let k = 0; k < n; k++) sum += r.at((k + 0.5) / n).i ** 2 * 2 * c.ohm * (c.km / n);
      expect(sum / r.loss).toBeCloseTo(1, 3);
    });
  });

  it('直流は、往復の抵抗だけの回路と同じになる', () => {
    const c = cond({ vs: 200 }),
      R = 2 * c.ohm * c.km,
      r = solve(c, true, false);
    expect(r.v1).toBeCloseTo((200 + Math.sqrt(200 ** 2 - 4 * R * c.p)) / 2, 9);
    expect(r.loss).toBeCloseTo(R * r.i0 ** 2, 6);
    expect(r.i0).toBeCloseTo(r.i1, 12);
  });

  it('短い交流の電線は、抵抗だけの計算とほぼ同じになる', () => {
    for (const vs of [200, 400, 1600]) {
      const c = cond({ vs, km: 0.1 }),
        ac = solve(c, true, true),
        dc = solve(c, true, false);
      expect(ac.v1 / dc.v1).toBeCloseTo(1, 3);
      expect(ac.loss / dc.loss).toBeCloseTo(1, 2);
    }
  });

  it('抵抗がほぼ 0 の長い交流の電線は、損失のない線の式に一致する', () => {
    /* 損失のない線: V0 = V1 cos βl + j Z I1 sin βl、β = ω√(LC)、Z = √(L/C) */
    for (const km of [100, 500, 1000]) {
      const r = solve(cond({ km, ohm: 1e-6 }), true, true),
        bl = OMEGA * Math.sqrt(L_KM * C_KM) * km,
        z = Math.sqrt(L_KM / C_KM);
      expect(Math.hypot(r.v1 * Math.cos(bl), z * r.i1 * Math.sin(bl)) / 6600).toBeCloseTo(1, 5);
      expect(Math.hypot((r.v1 / z) * Math.sin(bl), r.i1 * Math.cos(bl)) / r.i0).toBeCloseTo(1, 5);
      expect(r.lost).toBeLessThan(0.001);
      /* 家の側の電圧が、送り出した電圧より高くなる */
      expect(r.v1).toBeGreaterThan(6600);
    }
  });

  it('家でほとんど使わないとき、風車の側の電流は充電電流 ωClV に近い', () => {
    const c = cond({ km: 100, p: 0.001, ohm: 0.01 }),
      r = solve(c, true, true);
    expect(r.i0 / (OMEGA * C_KM * c.km * c.vs)).toBeCloseTo(1, 2);
    expect(solve(c, true, false).i0).toBeLessThan(1e-6);
  });

  it('細かく分けた回路を順に解いた値に一致する', () => {
    /* 電線を 2 万の区間に分け、家の側から電圧と電流を足していく */
    const c = cond({ km: 1000 }),
      r = solve(c, true, true),
      n = 20_000,
      d = c.km / n;
    let [vr, vi, ir, ii] = [r.v1, 0, r.i1, 0];
    for (let k = 0; k < n; k++) {
      const hr = vr + ((2 * c.ohm * ir - OMEGA * L_KM * ii) * d) / 2,
        hi = vi + ((2 * c.ohm * ii + OMEGA * L_KM * ir) * d) / 2;
      ir -= OMEGA * C_KM * hi * d;
      ii += OMEGA * C_KM * hr * d;
      vr = hr + ((2 * c.ohm * ir - OMEGA * L_KM * ii) * d) / 2;
      vi = hi + ((2 * c.ohm * ii + OMEGA * L_KM * ir) * d) / 2;
    }
    expect(Math.hypot(vr, vi) / r.v0).toBeCloseTo(1, 3);
    expect(Math.hypot(ir, ii) / r.i0).toBeCloseTo(1, 3);
  });

  it('電力が足りないときは、直流なら V²/4R の上限まで届く', () => {
    const r = solve(cond({ vs: 100, p: 5000 }), true, false);
    expect(r.enough).toBe(false);
    expect(r.got).toBeCloseTo(100 ** 2 / 4, 6);
    expect(r.v1).toBeCloseTo(50, 6);
  });

  it('装置を外すと、発電機の電圧のまま送る', () => {
    const r = solve(cond({ vg: 400 }), false, true);
    expect(r.v0).toBe(400);
    expect(r.vh).toBe(r.v1);
    expect(solve(cond({ vg: 400 }), true, true).vh).toBeCloseTo(HOME, 0);
  });
});

describe('解説の文と計算', () => {
  const lost = (o: Partial<Cond>, ac = true): number => solve(cond(o), true, ac).lost;
  it('1 km で電圧を 2 倍にすると、損失は 4 分の 1 以下になる', () => {
    for (const vs of [100, 200, 400, 1600, 3300]) {
      const a = solve(cond({ vs }), true, true),
        b = solve(cond({ vs: vs * 2 }), true, true);
      if (a.enough) expect(b.loss * 4).toBeLessThanOrEqual(a.loss * 1.001);
    }
  });
  it('電気をたくさん使う家では、100 V で電力が足りない', () => {
    expect(solve(cond({ vs: 100, p: 5000 }), true, true).enough).toBe(false);
  });
  it('1 km なら、交流と直流の損失はほとんど同じ', () => {
    expect(lost({ vs: 400 }) / lost({ vs: 400 }, false)).toBeCloseTo(1, 2);
  });
  it('100 km の交流は約 4,400 V で損失が最小になる', () => {
    let best = 0;
    for (let vs = 1600; vs <= 6600; vs += 50)
      if (!best || lost({ km: 100, vs }) < lost({ km: 100, vs: best })) best = vs;
    expect(Math.abs(best - 4400)).toBeLessThanOrEqual(100);
    expect(lost({ km: 100, vs: 6600 })).toBeGreaterThan(lost({ km: 100, vs: 4400 }) * 1.2);
  });
  it('1,000 km の直流は、電圧を上げると損失が減る', () => {
    expect(lost({ km: 1000, vs: 6600 }, false)).toBeLessThan(lost({ km: 1000, vs: 3300 }, false) / 4);
  });
  it('文は 7 段で、段ごとに実演がある', () => {
    expect(TALK).toHaveLength(7);
  });
});

describe('つまみと例', () => {
  it('電線の長さの目盛りは、つまみで選べる値の等間隔の所にある', () => {
    const at = KM_TICKS.map((_, i) => KM[(i * (KM.length - 1)) / (KM_TICKS.length - 1)]);
    expect(at).toEqual([0.1, 1, 10, 100, 1000]);
  });
  it('例の値は、つまみと条件の行で選べる', () => {
    const list = (k: string) => PARAMS.find((d) => d.k === k)?.list;
    for (const e of EXAMPLES) {
      expect(KM).toContain(e.km);
      expect(list('p')).toContain(e.p);
      expect(list('ohm')).toContain(e.ohm);
    }
  });
  it('つまみの端の電圧は、そろえても変わらない', () => {
    for (const v of SEND) expect(roundVolt(v)).toBe(v);
  });
  const track = (c: Cond, ac = true) =>
    Array.from({ length: 49 }, (_, i) => solve({ ...c, vs: 100 * 66 ** (i / 48) }, true, ac));
  it('損失が最小の印は、長い交流だけに出す', () => {
    expect(lowest(track(cond()))).toBeNull();
    const u = lowest(track(cond({ km: 100 })));
    expect(u).not.toBeNull();
    expect(100 * 66 ** (u ?? 0)).toBeGreaterThan(4000);
    expect(100 * 66 ** (u ?? 0)).toBeLessThan(4900);
  });
  it('電力が足りない範囲に斜めの線を入れ、変えられない列は塗らない', () => {
    const c = cond({ p: 5000 }),
      line = (u: number) => solve({ ...c, vs: 100 * 66 ** u }, true, true);
    const a = drawTrack([
      { dc: false, line },
      { dc: true, line: null },
    ]);
    expect(a.short).toBe(true);
    expect(a.html).toContain('repeating-linear-gradient');
    expect(a.html).toContain('pwr-fix');
    expect(drawTrack([{ dc: false, line: (u) => solve(cond({ vs: 400 * 16 ** u }), true, true) }]).short).toBe(false);
  });
});

describe('値の表し方', () => {
  it('大きさに合わせて桁を変える', () => {
    expect([watt(0.12), watt(3.4), watt(826.4), watt(11_100), watt(123_456)]).toEqual([
      '0.12 W',
      '3.4 W',
      '826 W',
      '11.1 kW',
      '123 kW',
    ]);
    expect([percent(0.9985), percent(1), percent(2e-8)]).toEqual(['99.8', '100', '<0.0001']);
    expect([percent(0), percent(0.276), percent(0.0127), percent(0.00005)]).toEqual(['0', '28', '1.3', '0.0050']);
    expect([amp(20), amp(0.3), amp(120)]).toEqual(['20.0', '0.30', '120']);
    expect([volt(99.4), volt(72.4), volt(6600)]).toEqual(['99.4', '72', '6,600']);
    expect([dist(0.15), dist(1.5), dist(1000)]).toEqual(['150 m', '1.5 km', '1,000 km']);
  });
  it('損失が増えるほど、青から赤へ変わる', () => {
    expect(rgb(0)).toEqual([72, 178, 205]);
    expect(rgb(0.05).map(Math.round)).toEqual([240, 207, 99]);
    expect(rgb(0.9)).toEqual([240, 78, 62]);
  });
});

describe('3D モデル', () => {
  const SHAPES = [
    [0, 0],
    [1, 0],
    [2, 0],
    [3, 1],
    [3, 2],
    [3, 3],
  ] as const;
  it('どの長さでも、電線が風車の側から家の側へ途切れずに続く', () => {
    for (const [size, cuts] of SHAPES)
      for (const dev of ['transformer', 'converter', 'none'] as const) {
        const w = build({ size, cuts, dev, thick: 1 });
        for (const s of [w.still, w.wire, w.rotor]) expect(s.data.every(Number.isFinite)).toBe(true);
        for (const p of w.wires) {
          for (let i = 1; i < p.length; i++) expect(p[i][0]).toBeGreaterThan(p[i - 1][0]);
          expect(p[0][0]).toBeGreaterThan(w.px);
          expect(p[p.length - 1][0]).toBeLessThan(w.hx);
        }
      }
  });
  it('折れ線の道は、長さで位置を返す', () => {
    const p = new Path([
      [0, 0, 0],
      [3, 4, 0],
      [3, 4, 5],
    ]);
    expect(p.len).toBe(10);
    expect(p.at(2.5)).toEqual([1.5, 2, 0]);
    expect(p.at(99)).toEqual([3, 4, 5]);
  });
});
