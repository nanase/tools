import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  BODIES,
  type Condition,
  EJECTA,
  ejectaSpeed,
  entry,
  finalCrater,
  plan,
  transientD,
  transitionD,
} from '../src/tools/impact/model';
import { fmtLen, fmtMt, fmtScale, fmtT, kindNote, sci } from '../src/tools/impact/params';
import { addFrame, analyze, fateOf, measureCrater, type Run, smooth } from '../src/tools/impact/run';
import { createSim } from '../src/tools/impact/sim';
import type { SimFrame } from '../src/tools/impact/types';

const base: Condition = { L: 1000, v: 20, th: 45, body: 'earth', air: true, imp: 'stone', tgt: 'rock', q: 70 };

describe('大気圏突入（Collins ほか 2005）', () => {
  const earth = BODIES.earth;

  it('表 6 の鉄 40 m は砕けながら地面に届き、速度が半分ほどになる', () => {
    const e = entry(40, 8000, 20000, 45, earth, true);
    expect(e.kind).toBe('breakup');
    expect(e.v / 20000).toBeGreaterThan(0.35);
    expect(e.v / 20000).toBeLessThan(0.6);
  });

  it('ツングースカ相当の岩石は空中で爆発する', () => {
    const e = entry(60, 2700, 15000, 45, earth, true);
    expect(e.kind).toBe('airburst');
    expect(e.zb).toBeGreaterThan(3000);
    expect(e.zb).toBeLessThan(12000);
  });

  it('大きい衝突体はほとんど減速しない', () => {
    expect(entry(18000, 2700, 20000, 45, earth, true).v / 20000).toBeGreaterThan(0.99);
  });

  it('大気がなければ減速しない', () => {
    expect(entry(10, 3000, 20000, 45, BODIES.moon, false)).toEqual({ kind: 'none', v: 20000 });
    expect(entry(10, 3000, 20000, 45, earth, false).v).toBe(20000);
  });
});

describe('クレーターの大きさ（Collins ほか 2005）', () => {
  it('表 6 のリースとチクシュルーブに近い（論文は Dc = 3.2 km、ここは Schenk の 4.5 km）', () => {
    const f = (L: number) => finalCrater(transientD(L, 2700, 20000, 45, 9.81, 'rock'), 9.81).Dfr / 1000;
    expect(f(1750)).toBeGreaterThan(20);
    expect(f(1750)).toBeLessThan(26);
    expect(f(18000)).toBeGreaterThan(160);
    expect(f(18000)).toBeLessThan(195);
  });

  it('重力が小さいほど単純クレーターの範囲が広い', () => {
    expect(transitionD(1.62) / 1000).toBeGreaterThan(10);
    expect(transitionD(9.81)).toBeLessThan(transitionD(1.62));
    expect(finalCrater(5000, 1.62).kind).toBe('単純クレーター');
    expect(finalCrater(5000, 9.81).kind).toBe('中央丘クレーター');
  });

  it('速いほど、角度が大きいほど大きくなる', () => {
    const d = (v: number, th: number) => transientD(1000, 3000, v, th, 9.81, 'rock');
    expect(d(40000, 45)).toBeGreaterThan(d(20000, 45));
    expect(d(20000, 90)).toBeGreaterThan(d(20000, 30));
  });

  it('計算の条件は空中で爆発しても壊れない', () => {
    const p = plan({ ...base, L: 60, v: 15 });
    expect(p.e.kind).toBe('airburst');
    expect(Number.isFinite(p.size)).toBe(true);
  });
});

describe('噴出物の速度（Housen & Holsapple 2011）', () => {
  it('縁に近いほど遅く、n2 Rc の外では 0 になる', () => {
    const law = EJECTA.rock;
    expect(ejectaSpeed(law, 1000, 5000, 9.81)).toBeGreaterThan(ejectaSpeed(law, 4000, 5000, 9.81));
    expect(ejectaSpeed(law, 8000, 5000, 9.81)).toBe(0);
  });
  it('重力が小さいと遅い', () => {
    expect(ejectaSpeed(EJECTA.sand, 1000, 5000, 1.62)).toBeLessThan(ejectaSpeed(EJECTA.sand, 1000, 5000, 9.81));
  });
});

describe('地表の線から測る寸法', () => {
  it('お椀の形の直径と深さを測る', () => {
    const n = 200,
      dx = 100,
      Rw = n * dx,
      R = 4000,
      s = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = -Rw / 2 + i * dx,
        a = Math.abs(x);
      s[i] = a < R ? -800 * (1 - (a / R) ** 2) + 200 : 200 * Math.exp(-(a - R) / 1500);
    }
    const m = measureCrater(s, dx, Rw, 0, 4000);
    expect(m.D).toBeGreaterThan(7400);
    expect(m.D).toBeLessThan(8600);
    expect(m.depth).toBeGreaterThan(700);
    expect(m.depth).toBeLessThan(900);
    expect(Math.abs(m.xc)).toBeLessThan(300);
  });

  it('なめらかにしても欠けた列を数えない', () => {
    expect(smooth(Float32Array.of(-1e9, 1, 1, 1, -1e9))[2]).toBe(1);
  });
});

describe('工程の時刻', () => {
  const frameAt = (t: number, depth: number) =>
    ({
      t,
      base: false,
      surf: Float32Array.of(-depth, -depth),
      air: new Float32Array(0),
      land: new Float32Array(0),
    }) as unknown as Run['frames'][number];
  const newRun = (): Run =>
    ({
      c: base,
      pl: plan(base),
      info: { dx: 1, Rw: 2, D: 100, Tg: 100 },
      frames: [],
      land: [],
      res: null,
      secs: 0,
      lastGrid: null,
      tFall: null,
      tr: null,
      trFixed: false,
      aMax: -1,
      aSeen: 0,
      mt: null,
      st: [],
      col: null,
    }) as unknown as Run;

  it('穴が揺れて大きくなる間は掘削の終わりを決めない', () => {
    const r = newRun();
    for (const [t, d] of [
      [10, 5],
      [11, 8],
      [12, 7.9],
      [13, 9],
      [14, 8.9],
    ] as const) {
      r.frames.push(frameAt(t, d));
      analyze(r);
      expect(r.st[2]).toBe(Infinity);
    }
  });

  it('十分縮んだら掘削の終わりを決め、あとは動かさない', () => {
    const r = newRun();
    for (const [t, d] of [
      [10, 5],
      [20, 9],
      [30, 4],
    ] as const) {
      r.frames.push(frameAt(t, d));
      analyze(r);
    }
    expect(r.st[2]).toBe(20);
    r.frames.push(frameAt(40, 50));
    analyze(r);
    expect(r.st[2]).toBe(20);
  });
});

describe('表記', () => {
  it('長さと時間', () => {
    expect(fmtLen(500)).toBe('500 m');
    expect(fmtLen(1750)).toBe('1.75 km');
    expect(fmtLen(12300000)).toBe('12,300 km');
    expect(fmtT(0.5)).toBe('0.50 秒');
    expect(fmtT(300)).toBe('5.0 分');
  });
  it('大きい数は指数で書く', () => {
    expect(sci(7.4e4)).toBe('7.4 × 10⁴');
    expect(sci(162)).toBe('162');
  });
  it('仮数が丸めで 10 になるとき、指数を 1 つ上げる', () => {
    expect(sci(99960)).toBe('1.0 × 10⁵');
    expect(sci(9.96e8)).toBe('1.0 × 10⁹');
    /* 丸めても 10 に届かない値は、そのままの指数 */
    expect(sci(99400)).toBe('9.9 × 10⁴');
  });
  /* 1 Mt = 4.184e15 J */
  const mt = (x: number) => fmtMt(x * 4.184e15);
  it('丸めて 100 になる値は、3 桁の整数で書く', () => {
    expect(sci(99.5)).toBe('100');
    expect(sci(99.96)).toBe('100');
    expect(mt(99.7)).toBe('100 Mt');
    expect(sci(99.4)).toBe('99');
  });
  it('丸めて 1000 kt になる値は、Mt で書く', () => {
    expect(mt(0.9996)).toBe('1.0 Mt');
    expect(mt(1)).toBe('1.0 Mt');
    expect(mt(0.9994)).toBe('999 kt');
  });
  it('丸めて 1 万になる値は、指数で書く', () => {
    expect(sci(9999.5)).toBe('1.0 × 10⁴');
    expect(mt(9999.7)).toBe('1.0 × 10⁴ Mt');
    expect(sci(9999.4)).toBe('9999');
  });
  it('丸めて 1 秒・10 秒になる時間は、桁を減らして書く', () => {
    expect(fmtT(0.994)).toBe('0.99 秒');
    expect(fmtT(0.996)).toBe('1.0 秒');
    expect(fmtT(1)).toBe('1.0 秒');
    expect(fmtT(9.94)).toBe('9.9 秒');
    expect(fmtT(9.96)).toBe('10 秒');
    expect(fmtT(10)).toBe('10 秒');
  });
  it('丸めて 120 秒・60 分になる時間は、次の単位で書く', () => {
    expect(fmtT(119.4)).toBe('119 秒');
    expect(fmtT(119.5)).toBe('2.0 分');
    expect(fmtT(120)).toBe('2.0 分');
    expect(fmtT(3596)).toBe('59.9 分');
    expect(fmtT(3598)).toBe('1.0 時間');
    expect(fmtT(3600)).toBe('1.0 時間');
  });
  it('丸めて 1000 m になる長さは、km で書く', () => {
    expect(fmtLen(999.4)).toBe('999 m');
    expect(fmtLen(999.5)).toBe('1.00 km');
    expect(fmtLen(1000)).toBe('1.00 km');
  });
  it('計算結果の長さは、桁をそろえて末尾の 0 を残す', () => {
    expect(fmtLen(5)).toBe('5.0 m');
    expect(fmtLen(50)).toBe('50.0 m');
    expect(fmtLen(4800)).toBe('4.80 km');
    expect(fmtLen(18000)).toBe('18.0 km');
    expect(fmtLen(100000)).toBe('100 km');
  });
  it('丸めて 100 m・10 km・100 km になる長さは、桁を減らして書く', () => {
    expect(fmtLen(99.94)).toBe('99.9 m');
    expect(fmtLen(99.96)).toBe('100 m');
    expect(fmtLen(9994)).toBe('9.99 km');
    expect(fmtLen(9996)).toBe('10.0 km');
    expect(fmtLen(99940)).toBe('99.9 km');
    expect(fmtLen(99960)).toBe('100 km');
  });
  it('縮尺の長さは、末尾の 0 を落とす', () => {
    expect(fmtScale(0.5)).toBe('0.5 m');
    expect(fmtScale(50)).toBe('50 m');
    expect(fmtScale(200)).toBe('200 m');
    expect(fmtScale(1000)).toBe('1 km');
    expect(fmtScale(20000)).toBe('20 km');
    expect(fmtScale(2e6)).toBe('2,000 km');
  });
});

describe('形の下の補足', () => {
  const read = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
  it('1 行に入らないので、境の直径の後で改行する', () => {
    expect(kindNote(transitionD(BODIES.earth.g))).toBe('4.54 km 以上で\n複雑クレーター');
    expect(read('tools/impact/style.css')).toMatch(/#impact #o-kinds[^{]*\{white-space:pre-line\}/);
  });
  it('出る前から、いちばん長い補足の高さを取る', () => {
    const tag = read('pages/impact.astro').match(/<span[^>]* id="o-kinds"[^>]*>/)?.[0] ?? '';
    expect(tag).toMatch(/class="[^"]*\bhh\b/);
    /* 境の直径がいちばん長いのは、重力のいちばん小さい月 */
    const longest = kindNote(transitionD(BODIES.moon.g)).replace(/\d/g, '0').replace('\n', '&#10;');
    expect(tag).toContain(`data-ph="${longest}"`);
  });
});

describe('計算（粗い格子）', () => {
  const pl = plan(base),
    b = BODIES.earth;
  const run = (over = {}) => {
    const sim = createSim({
      D: pl.domain,
      Lc: pl.Lc,
      v: pl.vS,
      thetaDeg: 45,
      g: b.g,
      target: 'rock',
      impactor: 'stone',
      airRho: b.rho0,
      atmH: b.H,
      R: b.R,
      dxN: 24,
      cVib: pl.cVib,
      tMaxF: 3,
      tEnd: 3000,
      ej: { law: EJECTA.rock, a: 500, Rc: pl.size / 2, n: 300 },
      ...over,
    });
    const frames: SimFrame[] = [];
    while (!sim.tick(1000, (f) => frames.push(f)));
    return { sim, frames, r: sim.result() };
  };
  const { sim, frames, r } = run();

  it('穴ができ、縁が地面より高くなる', () => {
    const m = measureCrater(r.surf, sim.info.dx, sim.info.Rw, 0, pl.f.Dfr / 2);
    expect(m.D).toBeGreaterThan(0.5 * pl.f.Dfr);
    expect(m.D).toBeLessThan(2 * pl.f.Dfr);
    expect(m.depth).toBeGreaterThan(0);
    expect(m.rim).toBeGreaterThan(0);
  });

  it('時刻は増え続け、値は壊れない', () => {
    for (let i = 1; i < frames.length; i++) expect(frames[i].t).toBeGreaterThanOrEqual(frames[i - 1].t);
    for (const f of frames) {
      expect(f.air.every(Number.isFinite)).toBe(true);
      expect(f.land.every(Number.isFinite)).toBe(true);
    }
  });

  it('岩が止まったあとは噴出物だけを追い、決めた時刻まで計算する', () => {
    expect(frames.some((f) => f.base)).toBe(true);
    expect(r.t).toBeGreaterThan(r.tFall);
    expect(r.tDone).toBeGreaterThan(r.tFall);
    expect(r.t).toBeGreaterThanOrEqual(r.tDone);
    expect(r.farS).toBeGreaterThan(pl.size);
  });

  it('範囲の外へ出た波は、天体の裏側まで届く', () => {
    /* 裏側の地表から深さ 0.2R までで、いちばん強い波 */
    const far = frames.map((f) => {
      const w = f.wave;
      let top = 0;
      if (w)
        for (let j = 0; j < w.ny; j++)
          for (let i = 0; i < w.nx; i++) {
            const x = w.x0 + (i + 0.5) * w.dg,
              y = w.y0 + (j + 0.5) * w.dg;
            if (Math.abs(x) < 0.2 * b.R && y < -1.8 * b.R) top = Math.max(top, w.p[j * w.nx + i]);
          }
      return top;
    });
    expect(far[0]).toBe(0);
    expect(Math.max(...far)).toBeGreaterThan(0);
  });

  it('月では同じ衝突でも噴出物が飛び去ることがある（大気の抵抗もない）', () => {
    const m = BODIES.moon,
      p2 = plan({ ...base, body: 'moon', air: false }),
      o = run({ D: p2.domain, Lc: p2.Lc, v: p2.vS, g: m.g, airRho: 0, atmH: m.H, R: m.R, cVib: p2.cVib }).r;
    expect(o.escFrac).toBeGreaterThanOrEqual(0);
    expect(o.farS).toBeGreaterThan(p2.size);
  });
});

describe('天体全体の計算（粗い格子）', () => {
  const run = (c: Partial<Condition>) => {
    const cond = { ...base, air: false, ...c },
      pl = plan(cond),
      b = BODIES[cond.body],
      sim = createSim({
        D: pl.domain,
        Lc: pl.Lc,
        v: pl.vS,
        thetaDeg: cond.th,
        g: b.g,
        target: 'rock',
        impactor: 'stone',
        airRho: 0,
        atmH: b.H,
        R: b.R,
        dxN: 30,
        cVib: pl.cVib,
        tMaxF: 6,
        ej: { law: EJECTA.rock, a: cond.L / 2, Rc: pl.size / 2, n: 300 },
      }),
      r: Run = {
        c: cond,
        pl,
        info: sim.info,
        frames: [],
        land: [],
        res: null,
        secs: 0,
        lastGrid: null,
        tFall: null,
        tr: null,
        trFixed: false,
        aMax: -1,
        aSeen: 0,
        mt: null,
        st: [],
        col: null,
      };
    while (!sim.tick(1000, (f) => addFrame(r, f)));
    r.res = sim.result();
    analyze(r);
    return r;
  };
  const basin = run({ L: 300e3, v: 15, body: 'moon' }),
    dent = run({ L: 1000e3, body: 'moon' }),
    gone = run({ L: 3000e3, body: 'moon' });

  it('クレーターが天体の大きさに近づいたときだけ、天体全体を解く', () => {
    expect(plan({ ...base, L: 100e3 }).whole).toBe(false);
    expect(plan({ ...base, L: 18e3, body: 'moon' }).whole).toBe(false);
    for (const r of [basin, dent, gone]) expect(r.info?.whole).toBe(true);
  });

  it('衝突体が大きいほど残る質量は減り、月に 3,000 km では壊れる', () => {
    const left = [basin, dent, gone].map((r) => r.res?.left ?? -1);
    expect(fateOf(left[0])).toBe('keep');
    expect(fateOf(left[1])).toBe('part');
    expect(left[2]).toBe(0);
  });

  it('値が壊れない', () => {
    for (const r of [basin, dent, gone])
      for (const f of r.frames) {
        expect(f.air.every(Number.isFinite)).toBe(true);
        expect(f.land.every(Number.isFinite)).toBe(true);
      }
  });

  it('残った天体から離れた岩は、固まったまま残らず飛ぶ物になる', () => {
    for (const r of [basin, dent]) {
      const I = r.info as NonNullable<Run['info']>,
        f = r.frames[r.frames.length - 1],
        q = I.dx / 16;
      let lost = 0;
      for (let p = 0; p < I.n; p++)
        if (
          f.xy[p * 2] !== -32768 &&
          Math.hypot(f.xy[p * 2] * q - (f.cx ?? 0), f.xy[p * 2 + 1] * q - (f.cy ?? 0)) > 1.6 * I.R
        )
          lost++;
      expect(lost).toBe(0);
    }
  });

  it('工程の時刻は順に並び、壊れたら集まり直しのあとはない', () => {
    for (const r of [basin, dent]) {
      const t = r.st.filter((x) => x < Infinity);
      expect(t).toEqual([...t].sort((a, b) => a - b));
      expect(r.st).toHaveLength(4);
    }
    expect(basin.st[3]).toBeLessThan(Infinity);
    expect(gone.st[2]).toBeLessThan(Infinity);
    expect(gone.st[3]).toBe(Infinity);
  });

  it('くぼみの直径は、天体がほぼ残ったときだけ測る', () => {
    expect(basin.mt?.D).toBeGreaterThan(1000e3);
    expect(basin.mt?.D).toBeLessThan(5000e3);
    expect(dent.mt).toBeNull();
    expect(gone.mt).toBeNull();
  });
});

describe('計算結果の欄の幅', () => {
  const read = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
  const css = () => read('tools/impact/style.css');
  it('選択肢の行の狭い枠の指定は共通の site.css にあり、impact では重ねない', () => {
    expect(css()).not.toMatch(/#impact \.prow\.segr/);
  });
  it('数値の行の狭い枠の指定は共通の site.css にあり、impact では重ねない', () => {
    expect(css()).not.toMatch(/#impact \.prow\.num/);
  });
  it('衝突のエネルギーは、欄に入らない枠（幅 520px 未満）では行の全幅に置く', () => {
    /* 値の「7.4 × 10⁴ Mt」は 137px、補足の「広島型原爆の約 4.9 × 10⁶ 倍」は 153px。欄は 2 列で 119〜139px、3 列で 116〜135px になるパネルがある */
    expect(read('pages/impact.astro')).toMatch(/<div class="m ip-energy"><dt>衝突のエネルギー/);
    expect(css()).toMatch(/@container \(max-width:519\.98px\)\{\.ip-energy\{grid-column:1\/-1\}\}/);
  });
  it('形の名前は、欄の幅に収まる字の大きさにする（いちばん長い「中央丘クレーター」は 8 字）', () => {
    /* 2 列はパネルの幅 360px 未満と 280px 未満、3 列は 360px 以上 508px 未満。508px 以上は 19px のまま */
    for (const w of ['max-width:359\\.98px', 'max-width:279\\.98px', 'min-width:360px\\) and \\(max-width:507\\.98px'])
      expect(css(), w).toMatch(new RegExp(`@container \\(${w}\\)\\{#impact #o-kind\\{font-size:`));
  });
});
