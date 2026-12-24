/** ACアダプタのページ: 回路のつながりと基板の間隔、計算、波形と説明、電流の粒 */
import { describe, expect, it } from 'vitest';
import { DEF, NETS, type PartDef, pin, type XZ } from '../src/tools/ac-adapter/circuit';
import { dotsOf, Flow } from '../src/tools/ac-adapter/dots';
import { FSW, hf, LP, NR, type Opt, peak, run, TON_MAX, V_BREAK, VF } from '../src/tools/ac-adapter/model';
import { PATHS } from '../src/tools/ac-adapter/paths';
import { linesOf, route } from '../src/tools/ac-adapter/route';
import { cursor, wavesOf } from '../src/tools/ac-adapter/waves';
import { LONGEST, lineOf, STAGES } from '../src/tools/ac-adapter/words';

const PARTS = Object.entries(DEF as Record<string, PartDef>),
  PINS = PARTS.flatMap(([ref, d]) => Object.keys(d.pins).map((n) => `${ref}.${n}`)),
  opt = (p: Partial<Opt> = {}): Opt => ({ vac: 100, load: 2, cap: true, fb: true, ...p });

/** 点 p と線分 ab の距離 */
function reach(p: XZ, a: XZ, b: XZ): number {
  const [x, z] = [b[0] - a[0], b[1] - a[1]],
    l = x * x + z * z,
    t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * z) / l)) : 0;
  return Math.hypot(p[0] - a[0] - t * x, p[1] - a[1] - t * z);
}
/** 線分どうしの距離。交わっていれば 0 */
function apart(a: XZ, b: XZ, c: XZ, d: XZ): number {
  const side = (o: XZ, p: XZ, q: XZ): number => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return 0;
  return Math.min(reach(a, c, d), reach(b, c, d), reach(c, a, b), reach(d, a, b));
}
/** 銅のある所: 配線の線分と、端子のはんだ（board.ts と同じ半径） */
const COPPER = Object.entries(NETS).flatMap(([net, d]) => [
  ...linesOf(net).flatMap(({ ps, w }) => ps.slice(1).map((b, i) => ({ net, a: ps[i], b, r: w / 2, name: `線 ${b}` }))),
  ...d.pins.map((n) => ({
    net,
    a: pin(n),
    b: pin(n),
    r: /^(U1|U2|C2|J1|Q1|R2)/.test(n) ? 0.85 : 1.25,
    name: n,
  })),
]);
/** 違う組の銅の、最も近い間隔と場所 */
function closest(ok: (a: string, b: string) => boolean = () => true): { gap: number; where: string } {
  let best = { gap: Infinity, where: '' };
  for (const [i, p] of COPPER.entries())
    for (const q of COPPER.slice(i + 1)) {
      if (p.net === q.net || !ok(p.net, q.net)) continue;
      const gap = apart(p.a, p.b, q.a, q.b) - p.r - q.r;
      if (gap < best.gap) best = { gap, where: `${p.net} ${p.name} / ${q.net} ${q.name}` };
    }
  return best;
}

describe('回路', () => {
  it('すべての端子が、ちょうど 1 つの組につながる', () => {
    expect(
      Object.values(NETS)
        .flatMap((n) => n.pins)
        .sort(),
    ).toEqual([...PINS].sort());
  });
  it.each(Object.keys(NETS))('%s の端子は、配線でひと続きになっている', (net) => {
    const [first, ...rest] = NETS[net].pins;
    expect(rest.length).toBeGreaterThan(0);
    expect(rest.filter((p) => !route(net, pin(first), pin(p)))).toEqual([]);
  });
  it('違う組の配線とはんだは、0.5 mm 以上離れている', () => {
    const { gap, where } = closest();
    expect(gap, where).toBeGreaterThan(0.5);
  });
  it('100 V 側と 5 V 側の銅は 6 mm 以上離れている', () => {
    const low = new Set(['SA', '5V', '0V', 'LA', 'LK', 'DD']),
      { gap, where } = closest((a, b) => low.has(a) !== low.has(b));
    expect(gap, where).toBeGreaterThan(6);
  });
  it('部品どうしは重ならず、ほかの部品の端子の上にも載らない', () => {
    const hits: string[] = [];
    for (const [i, [a, { body: p }]] of PARTS.entries()) {
      for (const [b, { body: q }] of PARTS.slice(i + 1))
        if (p[0] < q[1] && q[0] < p[1] && p[2] < q[3] && q[2] < p[3]) hits.push(`${a} と ${b}`);
      for (const n of PINS) {
        const [x, z] = pin(n);
        if (!n.startsWith(`${a}.`) && x > p[0] && x < p[1] && z > p[2] && z < p[3]) hits.push(`${a} の下に ${n}`);
      }
    }
    expect(hits).toEqual([]);
  });
  it('つながっていない点への道は null になる', () => {
    expect(route('L', pin('PL.L'), pin('PL.N'))).toBeNull();
  });
});

describe('計算', () => {
  it.each([
    [90, 2.4],
    [100, 0.1],
    [100, 2.4],
    [230, 2],
    [240, 0.1],
  ])('コンセントが %d V・電流が %d A でも、5 V を保つ', (vac, load) => {
    const r = run(opt({ vac, load }));
    expect(r.outMin).toBeGreaterThan(4.9);
    expect(r.outMax).toBeLessThan(5.1);
    expect(r.ton).toBeLessThan(TON_MAX);
  });
  it('次にオンになる前に、トランスが空になる', () => {
    for (const vac of [90, 100, 240]) {
      const r = run(opt({ vac, load: 2.4 })),
        ip = (r.busMin * TON_MAX) / LP;
      expect(r.ipk).toBeLessThan(ip);
      /* 最も電圧の低い所でも、オン時間とエネルギーを渡す時間の和が 1 周期に収まる */
      const ton = (r.ipk * LP) / r.busMin,
        off = (r.ipk * LP) / (NR * (r.outAvg + VF));
      expect(ton + off).toBeLessThan(1 / FSW);
    }
  });
  it('電圧が高いほど、オン時間は短くなる', () => {
    expect(run(opt({ vac: 230 })).ton).toBeLessThan(run(opt()).ton / 2);
  });
  it('平滑コンデンサを外すと、大きな電流では波の谷で 5 V を保てない', () => {
    expect(run(opt({ cap: false })).outMin).toBeLessThan(4.75);
    expect(run(opt({ cap: false, load: 0.1 })).outMin).toBeGreaterThan(4.75);
    expect(run(opt({ cap: false })).busMin).toBe(0);
  });
  it('自動調整を切ると、100 V・1 A では 5 V のまま、230 V では壊れる電圧になる', () => {
    expect(run(opt({ fb: false, load: 1 })).outAvg).toBeCloseTo(5, 0);
    expect(run(opt({ fb: false, load: 2 })).outAvg).toBeLessThan(4);
    expect(run(opt({ fb: false, load: 1, vac: 230 })).outMax).toBe(V_BREAK);
  });
  it('トランスの電流は、オンの間は 100 V 側だけ、オフになると 5 V 側だけに流れる', () => {
    const r = run(opt()),
      bus = (r.busMin + r.busMax) / 2,
      on = hf(r.ton * FSW * 0.9, bus, r.ton, 5),
      off = hf(r.ton * FSW * 1.1, bus, r.ton, 5);
    expect([on.on, on.is, off.on, off.ip]).toEqual([true, 0, false, 0]);
    expect(on.ip).toBeGreaterThan(0);
    expect(off.is).toBeGreaterThan(0);
    /* 切り替わる前後で、鉄心の磁気は続いている */
    expect(hf(r.ton * FSW * 1.0001, bus, r.ton, 5).is / NR).toBeCloseTo(r.ipk, 2);
  });
});

describe('波形と説明', () => {
  it('段の数だけ波形があり、どの点も縦の範囲に収まる', () => {
    for (const o of [opt(), opt({ cap: false }), opt({ vac: 240, fb: false }), opt({ vac: 90, load: 0.1 })]) {
      const ws = wavesOf(o, run(o));
      expect(ws).toHaveLength(STAGES.length);
      for (const [i, w] of ws.entries())
        for (let x = 0; x <= 1; x += 0.002) {
          expect(w.y(x), `${STAGES[i].name} ${x}`).toBeGreaterThanOrEqual(w.lo);
          expect(w.y(x), `${STAGES[i].name} ${x}`).toBeLessThanOrEqual(w.hi);
        }
    }
  });
  it('100 V・2 A の値', () => {
    const o = opt();
    expect(wavesOf(o, run(o)).map((w) => w.text)).toEqual([
      '±141 V',
      '0〜140 V',
      '116〜140 V',
      '+128 V / −77 V',
      '+5.5 V / −9 V',
      '5.0 V',
    ]);
    expect(Math.round(peak(230))).toBe(325);
  });
  it('今の時点は、波形の中にある', () => {
    const o = opt();
    for (const w of wavesOf(o, run(o)))
      for (const t of [0, 0.5, 0.999]) {
        expect(cursor(w, t, t)).toBeGreaterThanOrEqual(0);
        expect(cursor(w, t, t)).toBeLessThan(1);
      }
  });
  it('説明は条件に合わせて変わり、取っておく高さより長くならない', () => {
    const all = [true, false].flatMap((cap) =>
      [true, false].flatMap((fb) =>
        [100, 240].flatMap((vac) =>
          [0.1, 2.4].map((load) => {
            const o = opt({ cap, fb, vac, load }),
              r = run(o);
            return STAGES.map((_, i) => lineOf(i, o, r));
          }),
        ),
      ),
    );
    for (const s of all.flat()) expect(s.length, s).toBeLessThanOrEqual(LONGEST.length);
    expect(new Set(all.map((s) => s[2])).size).toBe(2);
    expect(new Set(all.map((s) => s[5])).size).toBe(4);
  });
});

describe('電流の粒', () => {
  const at = (o: Opt, u: number, h: number) => dotsOf({ ...o, stage: 0, run: run(o) }, { u, h }, new Flow());
  it('粒は、進めても道の上に残る', () => {
    for (const [name, path] of Object.entries(PATHS)) {
      expect(path.len, name).toBeGreaterThan(1);
      expect(path.at(0)).toEqual(path.p[0]);
      const end = path.at(path.len);
      path.p.at(-1)?.forEach((v, i) => {
        expect(end[i], name).toBeCloseTo(v, 6);
      });
    }
  });
  it('整流ダイオードは、電圧の山の近くでだけ電流を通す', () => {
    const o = opt(),
      peakDots = at(o, 0.24, 0.9).length,
      valley = at(o, 0.02, 0.9).length;
    expect(peakDots).toBeGreaterThan(valley);
  });
  it('出力が 5 V に届かない間は、信号の粒が消える', () => {
    const o = opt({ cap: false }),
      s = { ...o, stage: 0, run: run(o) },
      count = (fb: boolean) => dotsOf({ ...s, fb }, { u: 0.02, h: 0.9 }, new Flow()).length;
    expect(count(true)).toBe(count(false));
  });
  it('自動調整を切ると、信号の粒が消える', () => {
    expect(at(opt(), 0.02, 0.9).length).toBeGreaterThan(at(opt({ fb: false }), 0.02, 0.9).length);
  });
});
