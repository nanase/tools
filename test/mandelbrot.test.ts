import { describe, expect, it } from 'vitest';
import { type Formula, famOf, isInt, maxIter, nu, q1024 } from '../src/lib/cards/shared/mandelbrot-formula';
import { FB, fromDec, fromFix, toFix } from '../src/tools/mandelbrot/fixed';
import { morphAt, snapMix, snapPower } from '../src/tools/mandelbrot/morph';
import { orbit } from '../src/tools/mandelbrot/orbit';
import { pickRef, refStale } from '../src/tools/mandelbrot/ref';
import { fmtPower, fmtZoom, parseView, View } from '../src/tools/mandelbrot/view';

const F = (o: Partial<Formula> = {}): Formula => ({ p: 2, pre: 0, post: 0, conj: false, ...o });

/** 倍精度で直接くり返した軌道 */
function direct(cr: number, ci: number, f: Formula, n: number): [number, number][] {
  const out: [number, number][] = [[0, 0]];
  let x = 0,
    y = 0;
  for (let k = 0; k < n; k++) {
    const a = x + f.pre * (Math.abs(x) - x),
      b = (y + f.pre * (Math.abs(y) - y)) * (f.conj ? -1 : 1);
    let wr = a,
      wi = b;
    for (let j = 1; j < f.p; j++) [wr, wi] = [wr * a - wi * b, wr * b + wi * a];
    wr += f.post * (Math.abs(wr) - wr);
    x = wr + cr;
    y = wi + ci;
    out.push([x, y]);
  }
  return out;
}

describe('固定小数点', () => {
  it('10 進の文字列と倍精度から同じ値になる', () => {
    expect(fromDec('-0.75')).toBe(toFix(-0.75));
    expect(fromDec('1')).toBe(1n << FB);
    expect(fromDec('0')).toBe(0n);
  });
  it('倍精度へ戻すと元の値', () => {
    for (const v of [0.3, -1.75, 1e-30, -3.2e-25, 2]) expect(fromFix(toFix(v)) / v).toBeCloseTo(1, 12);
  });
});

describe('式', () => {
  it('種類は混ぜる量と共役だけで決まる', () => {
    expect(famOf(F())).toBe('m');
    expect(famOf(F({ p: 3, pre: 1 }))).toBe('bs');
    expect(famOf(F({ conj: true }))).toBe('tc');
    expect(famOf(F({ post: 1 }))).toBe('ce');
    expect(famOf(F({ pre: 1, post: 1 }))).toBe('bu');
    expect(famOf(F({ pre: 0.5 }))).toBeNull();
  });
  it('混ぜる量は 1/1024 刻み、べきの整数の判定', () => {
    expect(q1024(0.30001)).toBe(307 / 1024);
    expect(isInt(3)).toBe(true);
    expect(isInt(2.5)).toBe(false);
  });
  it('反復の上限は倍率から', () => {
    expect(maxIter(1)).toBe(200);
    expect(maxIter(0.5)).toBe(200);
    expect(maxIter(1e29)).toBe(27170);
    expect(maxIter(1e60)).toBe(60000);
  });
  it('発散の速さは |z_k| = R で整数になり、内側は N + 1', () => {
    expect(nu(0, 0, F(), 50, 1000)).toBe(51);
    const v = nu(1, 0, F(), 50, 1000);
    expect(v).toBeGreaterThan(1);
    expect(v).toBeLessThan(7);
  });
});

describe('基準の軌道', () => {
  const cases: [string, Formula][] = [
    ['マンデルブロ', F()],
    ['べき 3', F({ p: 3 })],
    ['バーニングシップ', F({ pre: 1 })],
    ['トリコーン', F({ conj: true })],
    ['セルティック', F({ post: 1 })],
    ['混ぜた途中', F({ pre: q1024(0.3), post: q1024(0.6) })],
  ];
  for (const [name, f] of cases)
    it(`${name}: 倍精度の直接計算と合う`, () => {
      const cr = -0.1,
        ci = 0.65,
        o = orbit(toFix(cr), toFix(ci), f, 40),
        d = direct(cr, ci, f, 40);
      for (let k = 0; k < Math.min(o.len, 30); k++) {
        /* 単精度の列なので相対誤差で比べる */
        for (const j of [0, 1]) {
          const want = d[k][j];
          expect(Math.abs(o.data[2 * k + j] - want), `${k}`).toBeLessThan(1e-6 * Math.max(1, Math.abs(want)));
        }
      }
    });
  it('発散しない点は最後まで、発散する点は早く止まる', () => {
    expect(orbit(0n, fromDec('1'), F(), 500).len).toBe(501);
    expect(orbit(fromDec('1'), 0n, F(), 500).len).toBeLessThan(10);
  });
});

describe('視点', () => {
  it('指した点を動かさずに倍率を追う', () => {
    const v = new View(fromDec('-0.6'), 0n, 1);
    const before = v.pointAt(0.4, -0.3);
    v.zoomBy(4, 0.4, -0.3);
    for (let i = 0; i < 200 && v.step(1 / 60); i++);
    expect(v.zoom).toBeCloseTo(4, 9);
    const after = v.pointAt(0.4, -0.3);
    expect(fromFix(after[0] - before[0])).toBeCloseTo(0, 12);
    expect(fromFix(after[1] - before[1])).toBeCloseTo(0, 12);
  });
  it('深い所でも指した点がずれない', () => {
    const v = new View(
      fromDec('-0.743643887037158704752191506114774'),
      fromDec('0.131825904205311970493132056385139'),
      1e25,
    );
    const before = v.pointAt(-0.7, 0.2);
    v.zoomBy(1000, -0.7, 0.2);
    for (let i = 0; i < 400 && v.step(1 / 60); i++);
    const after = v.pointAt(-0.7, 0.2);
    expect(Math.abs(fromFix(after[0] - before[0])) * v.zoom).toBeLessThan(1e-6);
  });
  it('移動は中身を指の向きに動かす', () => {
    const v = new View(0n, 0n, 2);
    v.pan(0.5, 0);
    expect(fromFix(v.cx)).toBeCloseTo(-0.375, 12);
  });
  it('2 本指でつまんだ点が指の下に残る', () => {
    const v = new View(0n, 0n, 1);
    const p = v.pointAt(0.2, 0.1);
    v.pinch(0.2, 0.1, 0.3, 0.1, 2);
    expect(v.zoom).toBe(2);
    const q = v.pointAt(0.3, 0.1);
    expect(fromFix(q[0] - p[0])).toBeCloseTo(0, 12);
  });
  it('すぐ移ると動きが消え、上限で止まる', () => {
    const v = new View(0n, 0n, 1);
    v.zoomBy(8);
    v.jump(fromDec('0.25'), 0n, 100);
    expect(v.step(0.1)).toBe(false);
    expect(v.zoom).toBe(100);
    v.setMax(3e4);
    v.jump(0n, 0n, 1e10);
    expect(v.zoom).toBe(3e4);
    v.zoomBy(1e6);
    for (let i = 0; i < 300 && v.step(1 / 60); i++);
    expect(v.zoom).toBeCloseTo(3e4, 6);
  });
  it('保存した値を読む。壊れていれば null', () => {
    const v = new View(fromDec('-0.75'), fromDec('0.1'), 1e12);
    const back = parseView(JSON.parse(JSON.stringify(v.save())));
    expect(back?.cx).toBe(v.cx);
    expect(back?.zoom).toBe(1e12);
    expect(parseView({ cx: 'abc', cy: '0', z: 1 })).toBeNull();
    expect(parseView({ cx: '0', cy: '0', z: 1e40 })).toBeNull();
    expect(parseView(null)).toBeNull();
  });
});

describe('式の変形', () => {
  const m = F(),
    bs = F({ pre: 1 });
  it('始まり・半分・終わり', () => {
    const s = { from: m, to: { ...bs, conj: true }, t0: 0, dur: 750, deep: false };
    expect(morphAt(s, 0).f).toEqual(m);
    const mid = morphAt(s, 375).f;
    expect(mid.pre).toBe(0.5);
    expect(mid.conj).toBe(true);
    const end = morphAt(s, 750);
    expect(end.done).toBe(true);
    expect(end.f).toEqual({ ...bs, conj: true });
  });
  it('べきは浅い所で連続に、深い所では終わりに跳ぶ', () => {
    const to = F({ p: 3 });
    expect(morphAt({ from: m, to, t0: 0, dur: 600, deep: false }, 300).f.p).toBe(2.5);
    expect(morphAt({ from: m, to, t0: 0, dur: 600, deep: true }, 300).f.p).toBe(2);
    expect(morphAt({ from: m, to, t0: 0, dur: 600, deep: true }, 600).f.p).toBe(3);
  });
  it('べきと混ぜる量の吸い付き', () => {
    expect(snapPower(2.95, false)).toBe(3);
    expect(snapPower(2.9, false)).toBe(2.9);
    expect(snapPower(2.5, true)).toBe(3);
    expect(snapPower(1.5, true)).toBe(2);
    expect(snapPower(9, false)).toBe(8);
    expect(snapMix(0.97)).toBe(1);
    expect(snapMix(0.03)).toBe(0);
    expect(snapMix(0.5)).toBe(0.5);
  });
});

describe('基準の点', () => {
  const f = F();
  it('式・長さ・離れ具合で作り直す', () => {
    const r = pickRef(fromDec('-0.6'), 0n, 1.5, f, 200);
    expect(refStale(r, fromDec('-0.6'), 0n, 1.5, f, 200)).toBe(false);
    expect(refStale(r, fromDec('-0.6'), 0n, 1.5, F({ pre: 1 }), 200)).toBe(true);
    expect(refStale(r, fromDec('-0.6'), 0n, 1.5, F({ p: 2.5 }), 200)).toBe(true);
    expect(refStale(r, fromDec('-0.6'), 0n, 1.5, f, 50000)).toBe(true);
    expect(refStale(r, fromDec('3.5'), 0n, 1.5, f, 200)).toBe(true);
    expect(refStale(null, 0n, 0n, 1, f, 200)).toBe(true);
  });
  it('中心が早く発散したら、長く持つ点を選ぶ', () => {
    /* 1 = 発散する。0.3 span 左の 0.25 付近は長く持つ */
    const r = pickRef(fromDec('0.4'), 0n, 0.5, f, 200);
    expect(r.orbit.len).toBeGreaterThan(50);
    expect(r.x).not.toBe(fromDec('0.4'));
  });
});

describe('表示', () => {
  it('倍率とべき', () => {
    expect(fmtZoom(1)).toBe('×1.00');
    expect(fmtZoom(180)).toBe('×180');
    expect(fmtZoom(3e13)).toBe('×3.00×10¹³');
    expect(fmtZoom(9.999e4)).toBe('×1.00×10⁵');
    expect(fmtPower(3)).toBe('z³');
    expect(fmtPower(2.5)).toBe('z^2.50');
  });
});
