import { describe, expect, it } from 'vitest';
import { estimate } from '../src/tools/am-radio/estimate';
import type { PathSpec } from '../src/tools/am-radio/link';
import { measure, measureMany } from '../src/tools/am-radio/measure';

/* AM ラジオの検波と SINAD。src/tools/am-radio/link.ts・measure.ts・estimate.ts */

/** 試作で出した値と、許す差の内で合うか（音の計算は CPU や OS の Math 関数の差でわずかに揺れる） */
const near = (got: number | null, want: number, msg: string, tol = 0.2) =>
  expect(Math.abs((got ?? Number.NaN) - want), `${msg}: ${got}（試作 ${want}）`).toBeLessThan(tol);

const CNR = [-5, 0, 5, 10, 15, 20, 30, 40, 50, 60];

describe('雑音と検波', () => {
  it('包絡線検波の SINAD が CNR の表（ifbw 6 kHz、m 0.8）と合う', () => {
    const want = [0.39, 1.86, 4.92, 8.99, 13.63, 18.52, 28.48, 38.48, 48.47, 58.43];
    CNR.forEach((cnr, i) => {
      near(measure({ cnr }).sinad, want[i], `${cnr} dB`);
    });
  });

  it('同期検波は CNR の低い所でだけ少しよい', () => {
    const want = [0.85, 2.33, 5.12, 9.05, 13.66, 18.53, 28.48, 38.48, 48.47, 58.43];
    CNR.forEach((cnr, i) => {
      const sync = measure({ cnr, det: 'sync' }).sinad;
      near(sync, want[i], `${cnr} dB`);
      expect(sync).toBeGreaterThanOrEqual((measure({ cnr }).sinad ?? Number.NaN) - 0.01);
    });
  });

  it('estimate は測った SINAD と 0.2 dB ほどで合う', () => {
    for (const cnr of CNR)
      expect(Math.abs(estimate({ cnr }).total - (measure({ cnr }).sinad ?? Number.NaN)), `${cnr} dB`).toBeLessThan(0.2);
  });

  it('SINAD は (S + N + D) / (N + D) で、局がなくても 0 dB を下回らない', () => {
    for (const p of [{ cnr: -30 }, { paths: [{ a: 0 }] }]) {
      const s = measure(p).sinad;
      expect(s).toBeGreaterThanOrEqual(0);
      expect(s).toBeLessThan(0.1);
    }
    /* 同期検波は雑音しかないとロックしないので、測れない（null） */
    const s = measure({ cnr: -30, det: 'sync' });
    expect(s.sinad).toBeNull();
    expect(s.lockMean).toBeLessThan(0.5);
  });
});

describe('過変調', () => {
  it('m が 1 を超えると搬送波が途切れて SINAD が落ち、同期検波のほうがひずみが小さい', () => {
    const want: [number, number, number, number][] = [
      /* m、包絡線の SINAD、同期の SINAD、途切れた時間の割合 */
      [0.8, 60.38, 60.38, 0],
      [1, 45.14, 45.14, 0],
      [1.2, 23.47, 27.48, 0.1768],
      [1.5, 18.02, 20.36, 0.2599],
    ];
    for (const [m, env, sync, clip] of want) {
      const a = measure({ m, cnr: 60 }, { amp: 1 }),
        b = measure({ m, cnr: 60, det: 'sync' }, { amp: 1 });
      near(a.sinad, env, `m ${m}`);
      near(b.sinad, sync, `m ${m}`);
      near(a.clip, clip, `m ${m}`, 0.002);
    }
  });
});

describe('選択性フェージング', () => {
  const sel: Partial<PathSpec>[] = [
    { a: 1, us: 0 },
    { a: 1, us: 413, fade: 1, rate: 0.06 },
  ];

  it('地上波と同じ強さの空間波（Δ 413 µs）では、同期検波が包絡線検波よりずっとよい', () => {
    const env = measureMany({ cnr: 45, paths: sel }, { n: 12 }),
      sync = measureMany({ cnr: 45, det: 'sync', paths: sel }, { n: 12 }),
      lsb = measureMany({ cnr: 45, det: 'lsb', paths: sel }, { n: 12 });
    /* 中央値は 12 回の真ん中の 2 つの平均（試作は 7 番目の値で 11.18・29.8・27.33）。同期検波は深い落ち込みで 1 回ロックが外れ、0 dB と数える */
    near(env.median, 10.7, '包絡線', 0.5);
    near(sync.median, 28.11, '同期', 0.5);
    near(lsb.median, 27.19, 'LSB', 0.5);
    expect(env.unlocked).toBe(0);
    expect(sync.unlocked).toBeLessThanOrEqual(2);
    expect(sync.median - env.median).toBeGreaterThan(15);
    /* 下位 10 % は、ロックが外れた回（搬送波だけが落ち込む t0 = 10 s）を 0 dB と数えるので差が縮む */
    expect(sync.p10 - env.p10).toBeGreaterThan(8);
  });
});

describe('同期検波のロック', () => {
  it('同調のずれが ±500 Hz の内なら、ロックした後の音を測る（引き込みの数秒を待たない）', () => {
    const at0 = measure({ cnr: 60, det: 'sync' }).sinad ?? Number.NaN;
    for (const tune of [100, -300, 450]) {
      const m = measure({ cnr: 60, det: 'sync', tune });
      expect(m.lockMean, `${tune} Hz`).toBeGreaterThan(0.9);
      near(m.sinad, at0, `${tune} Hz`, 0.5);
    }
    /* 0.2 s から始めても 10 s 回してから測っても同じ（もとは 0.2 s で 0 dB、10 s で 61.6 dB だった） */
    near(measure({ cnr: 60, det: 'sync', tune: 100 }, { settle: 10 }).sinad, at0, '10 s 後', 0.5);
  });

  it('±500 Hz を超えるずれではロックせず、うなりを試験音と数えないので null を返す', () => {
    for (const det of ['sync', 'usb', 'lsb'] as const)
      for (const tune of [600, 1000, -1000]) {
        const m = measure({ cnr: 60, det, tune });
        expect(m.sinad, `${det} ${tune} Hz`).toBeNull();
        expect(m.lockMean).toBeLessThan(0.5);
      }
    /* 包絡線検波は PLL に頼らないので、いつも値を返す */
    expect(measure({ cnr: 60, tune: 1000 }).sinad).not.toBeNull();
  });

  it('雑音が強くても、ロックしていれば値を返す（9 kHz の CNR −5 dB）', () => {
    const m = measure({ cnr: -5, det: 'sync' });
    expect(m.lockMean).toBeGreaterThan(0.5);
    near(m.sinad, 0.85, 'CNR −5 dB');
  });
});

describe('estimate の片側の側波帯', () => {
  it('雑音だけのとき、usb・lsb の SINAD が測った値と 0.2 dB ほどで合う（両側より 1〜3 dB 低い）', () => {
    for (const ifbw of [4000, 6000, 15000])
      for (const tune of [0, 300, -300])
        for (const det of ['usb', 'lsb'] as const) {
          const p = { cnr: 30, ifbw, tune, det },
            got = measure(p, { sec: 2 }).sinad ?? Number.NaN,
            est = estimate(p).snr;
          expect(Math.abs(got - est), `${ifbw} Hz ${tune} Hz ${det}: ${got} と ${est}`).toBeLessThan(0.2);
          const dsb = estimate({ ...p, det: 'sync' }).snr - est;
          expect(dsb).toBeGreaterThan(1);
          expect(dsb).toBeLessThan(3.01);
        }
  });
});

describe('measureMany', () => {
  it('中央値は、数が偶数なら真ん中の 2 つの平均', () => {
    const r = measureMany({ cnr: 30, paths: [{ a: 1 }, { a: 1, us: 413, fade: 1, rate: 0.06 }] }, { n: 4, span: 40 }),
      v = r.all.map((x) => x ?? 0).sort((a, b) => a - b);
    expect(r.median).toBeCloseTo((v[1] + v[2]) / 2, 9);
    expect(r.unlocked).toBe(0);
  });
});
