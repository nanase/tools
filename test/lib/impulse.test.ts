/**
 * lib/plot/impulse.ts: biquad・fir・iir・pole-zero のインパルス応答・時間応答の棒グラフ。
 * 参照の実装は、まとめる前に各ページにあったコピーをそのまま残したもの
 */
import { describe, expect, it } from 'vitest';
import { minus } from '../../src/lib/num/format';
import { IH, IR, impPlot, stems, stemTicks, stemWidth, zeroPlace } from '../../src/lib/plot/impulse';
import { DV, nice, SW } from '../../src/lib/ui/scope';

/** 参照: 0 の位置と 1 div あたりを決める（biquad の impPlot にあったコピー） */
function refZero(mx: number, mn: number, rows: number): { zj: number; vd: number } {
  let zj = rows / 2,
    vd = nice(Math.max(mx, -mn) / (rows / 2 - 0.2));
  const vp = nice(mx / (rows - 1.4)),
    vn = nice(-mn / (rows - 1.4));
  if (mx > 0 && -mn <= vp * 0.95) {
    zj = 1;
    vd = vp;
  } else if (mn < 0 && mx <= vn * 0.95) {
    zj = rows - 1;
    vd = vn;
  }
  if (!(vd > 0) || !Number.isFinite(vd)) vd = 1;
  return { zj, vd };
}

/** 参照: 縦棒と点（biquad の impPlot にあったコピー） */
function refStems(nEnd: number, h: ArrayLike<number>, d: number, y0: number, vd: number) {
  const Y = (v: number) => y0 - (v / vd) * DV,
    X = (n: number) => DV + (n / d) * DV,
    sp = DV / d;
  let p = '',
    dots = '';
  if (sp >= 1) {
    for (let n = 0; n < nEnd; n++) p += `M${X(n).toFixed(2)} ${y0}V${Y(h[n]).toFixed(2)}`;
    if (sp >= 6)
      for (let n = 0; n < nEnd; n++)
        dots += `<circle class="dt1" cx="${X(n).toFixed(2)}" cy="${Y(h[n]).toFixed(2)}" r="2.3"/>`;
  } else {
    let bx = -1,
      lo = 0,
      hi = 0;
    const out = () => {
      if (bx >= 0) p += `M${bx + 0.5} ${Y(lo).toFixed(1)}V${Y(hi).toFixed(1)}`;
    };
    for (let n = 0; n < nEnd; n++) {
      const b = Math.floor(X(n));
      if (b !== bx) {
        out();
        bx = b;
        lo = Math.min(0, h[n]);
        hi = Math.max(0, h[n]);
      } else {
        lo = Math.min(lo, h[n]);
        hi = Math.max(hi, h[n]);
      }
    }
    out();
  }
  return { stem: p, dots };
}

describe('zeroPlace', () => {
  const cases: [string, number, number][] = [
    ['正だけ', 1, 0],
    ['ほぼ正だけ', 1, -0.04],
    ['負だけ', 0, -1],
    ['ほぼ負だけ', 0.04, -1],
    ['正負', 1, -1],
    ['正が大きい正負', 1, -0.5],
    ['すべて 0', 0, 0],
    ['とても小さい', 1e-12, -1e-12],
  ];
  for (const rows of [4, 6]) {
    for (const [name, mx, mn] of cases) {
      it(`${name}（縦 ${rows} div）は参照と同じ`, () => {
        expect(zeroPlace(mx, mn, rows)).toEqual(refZero(mx, mn, rows));
      });
    }
  }

  it('正だけなら 0 を下から 1 div、負だけなら上から 1 div、正負なら中央', () => {
    expect(zeroPlace(1, 0, 4).zj).toBe(1);
    expect(zeroPlace(0, -1, 4).zj).toBe(3);
    expect(zeroPlace(1, -1, 4).zj).toBe(2);
    expect(zeroPlace(1, -1, 6).zj).toBe(3);
  });

  it('すべて 0 のときの 1 div あたりは 1', () => {
    expect(zeroPlace(0, 0, 4).vd).toBe(1);
  });
});

describe('stems', () => {
  const h = Float64Array.from({ length: 200 }, (_, i) => Math.sin(i / 7) * Math.exp(-i / 90));
  /** 点の間隔 sp = DV/d が、6 以上・1〜6・1 未満になる d */
  for (const [name, d, n] of [
    ['6 px 以上（点を打つ）', 4, 33],
    ['1〜6 px（棒だけ）', 20, 180],
    ['1 px 未満（px ごとの縦線）', 100, 200],
  ] as const) {
    it(`${name}は参照と同じ棒と点`, () => {
      const y0 = IH - DV,
        vd = 0.25;
      const X = (k: number) => DV + (k / d) * DV,
        Y = (v: number) => y0 - (v / vd) * DV;
      const got = stems(n, h, X, Y, y0, DV / d);
      expect(got).toEqual(refStems(n, h, d, y0, vd));
      expect(got.stem).not.toBe('');
      expect(got.dots !== '').toBe(DV / d >= 6);
    });
  }

  it('標本が 0 個なら空', () => {
    expect(
      stems(
        0,
        [],
        () => 0,
        () => 0,
        0,
        10,
      ),
    ).toEqual({ stem: '', dots: '' });
  });
});

describe('stemWidth', () => {
  it('間隔 4 px 以上で 2、1.5 px 以上で 1.3、それ未満で 1', () => {
    expect(stemWidth(4)).toBe(2);
    expect(stemWidth(3.99)).toBe(1.3);
    expect(stemWidth(1.5)).toBe(1.3);
    expect(stemWidth(1.49)).toBe(1);
  });
});

describe('stemTicks', () => {
  it('縦軸は下から zj 番目が 0、0 に近い値は 0、負はマイナス記号。横軸は (i − 1)·d', () => {
    const t = stemTicks(IR, 2, 0.5, 8);
    const ys = [...t.matchAll(/<text x="-10" y="([\d.-]+)" text-anchor="end">([^<]*)<\/text>/g)];
    expect(ys.map((m) => m[2])).toEqual(['−1', '−0.5', '0', '0.5', '1']);
    expect(ys.map((m) => Number(m[1]))).toEqual([IH + 4, IH - DV + 4, IH - 2 * DV + 4, IH - 3 * DV + 4, 4]);
    const xs = [...t.matchAll(/<text x="(\d+)" y="(\d+)" text-anchor="middle">([^<]*)<\/text>/g)];
    expect(xs.map((m) => m[3])).toEqual(['0', '16', '32', '48', '64']);
    expect(xs.map((m) => Number(m[1]))).toEqual([DV, 3 * DV, 5 * DV, 7 * DV, 9 * DV]);
    expect(xs.every((m) => Number(m[2]) === IH + 17)).toBe(true);
  });

  it('縦 6 div なら 7 本、数値は 3 桁に丸める', () => {
    const t = stemTicks(6, 3, 0.123456, 1);
    expect([...t.matchAll(/text-anchor="end"/g)]).toHaveLength(7);
    expect(t).toContain(`>${minus('0.37')}<`);
    expect(t).not.toContain('0.123456');
  });
});

describe('impPlot', () => {
  const h = Float64Array.from({ length: 64 }, (_, i) => (i === 0 ? 1 : 0.5 ** i));
  it('n = 0 を 1 div 目に置き、表示長 L を 8 div に収める', () => {
    const p = impPlot(h, 64, 16);
    expect(p.d).toBe(2);
    expect(p.X(0)).toBe(DV);
    expect(p.X(2)).toBe(2 * DV);
    expect(p.nEnd).toBe(19);
    expect(p.zero).toBe(`M0 ${IH - DV}H${SW}`);
  });

  it('N より長い表示長は N に収める', () => {
    expect(impPlot(h, 64, 1024).d).toBe(8);
  });

  it('棒・点・軸は、同じ値から参照の実装と同じ文字列になる', () => {
    const p = impPlot(h, 64, 16);
    const { zj, vd } = refZero(1, 0, IR);
    expect(p.vd).toBe(vd);
    const ref = refStems(p.nEnd, h, 2, IH - zj * DV, vd);
    expect(p.stem).toBe(ref.stem);
    expect(p.dots).toBe(ref.dots);
    expect(p.axes).toContain(stemTicks(IR, zj, vd, 2));
  });
});
