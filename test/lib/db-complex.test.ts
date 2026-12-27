/**
 * dB 変換・目盛りの丸め・複素数の計算を、まとめる前の各ページの式（このファイルの legacy…・書き下した式）と
 * 引数ごとに比べる。数は toBe（Object.is）で比べ、最下位ビットのずれも 0 の符号の違いも通さない。
 * 引数は、呼び出し側が実際に渡す定数（下駄・下限）と、0・負・極小・極大・無限大・NaN を含む
 */
import { describe, expect, it } from 'vitest';
import { add, cabs, cexp, cx, div, mul, scl, sub } from '../../src/lib/num/complex';
import { cadd, cdiv, cmul, cscl, csub, cabs as pAbs, cexp as pExp } from '../../src/lib/num/complex-pair';
import {
  ampDb,
  ampDbFloor,
  ampDbPlus,
  dbToAmp,
  dbToPower,
  powerDb,
  powerDbFloor,
  powerDbPlus,
  snrDb,
  toDb,
} from '../../src/lib/num/db';
import { mulberry32 } from '../../src/lib/num/rng';
import { roundSig3 } from '../../src/lib/num/round';
import { niceStep, roundStep } from '../../src/lib/plot/axis';
import * as iir from '../../src/tools/iir/complex';

/* ---------- 引数 ---------- */

const rnd = mulberry32(251);
/** 正の値: 10⁻³⁰〜10³⁰ を対数でばらまく */
const POS: number[] = [];
for (let i = 0; i < 3000; i++) POS.push(10 ** (rnd() * 60 - 30) * (1 + rnd()));
/** 切りのよい値とその前後 */
for (let e = -12; e <= 12; e++)
  for (const m of [1, 1.5, 2, 2.5, 3.5, 5, 7.5, 10]) {
    const v = m * 10 ** e;
    POS.push(v, v * (1 + 1e-15), v * (1 - 1e-15), v * 1.0001, v * 0.9999);
  }

const SPECIAL = [
  0,
  -0,
  1,
  -1,
  0.5,
  2,
  1e-30,
  1e-20,
  1e-12,
  1e-9,
  1e-300,
  5e-324,
  1e300,
  Infinity,
  -Infinity,
  Number.NaN,
];
const ARGS: number[] = [...SPECIAL, ...POS, ...POS.slice(0, 500).map((v) => -v)];

/* ---------- dB 変換 ---------- */

describe('dB 変換', () => {
  it('dbToAmp は 10 ** (db / 20)、dbToPower は 10 ** (db / 10)。負号つきの書き方とも同じ', () => {
    const dbs = [...ARGS, ...Array.from({ length: 4001 }, (_, i) => (i - 2000) / 10)];
    for (const d of dbs) {
      expect(dbToAmp(d)).toBe(10 ** (d / 20));
      expect(dbToAmp(-d)).toBe(10 ** (-d / 20));
      expect(dbToPower(d)).toBe(10 ** (d / 10));
      expect(dbToPower(-d)).toBe(10 ** (-d / 10));
    }
  });

  it('定数を渡した値は、式に定数を書いたときと同じ', () => {
    /* violin の胴・vvvf・engine・organ などが定数で渡す値。定数だけの式は実行の前に畳まれることがあるので、呼んで計算した値と比べる */
    expect([-30, -22, -15.5, -14.5, -6, -4, -3, 2, 4].map(dbToAmp)).toEqual([
      10 ** (-30 / 20),
      10 ** (-22 / 20),
      10 ** (-15.5 / 20),
      10 ** (-14.5 / 20),
      10 ** (-6 / 20),
      10 ** (-4 / 20),
      10 ** (-3 / 20),
      10 ** (2 / 20),
      10 ** (4 / 20),
    ]);
  });

  it('ampDb は 20·log10(a)。引き算の前の負号・biquad の「log10 × 20」の書き方とも同じ', () => {
    for (const a of ARGS) {
      expect(ampDb(a)).toBe(20 * Math.log10(a));
      expect(ampDb(a)).toBe(Math.log10(a) * 20);
      expect(-ampDb(a)).toBe(-20 * Math.log10(a));
    }
  });

  it('powerDb は 10·log10(p)。負号つきの書き方とも同じ', () => {
    for (const p of ARGS) {
      expect(powerDb(p)).toBe(10 * Math.log10(p));
      expect(-powerDb(p)).toBe(-10 * Math.log10(p));
    }
  });

  it('toDb は 10·log10(p + 1e-20)', () => {
    for (const p of ARGS) expect(toDb(p)).toBe(10 * Math.log10(p + 1e-20));
  });

  /* 振幅の下駄: laplace・oscilloscope・wavelet-denoise・violin・sampling-theorem・audio-input は 1e-12、
     wavelet・wavelet-denoise の worker・electric-guitar・trumpet は 1e-9、vvvf は 1e-6 */
  it('ampDbPlus は 20·log10(a + eps)', () => {
    for (const a of ARGS) {
      expect(ampDbPlus(a, 1e-12)).toBe(20 * Math.log10(a + 1e-12));
      expect(ampDbPlus(a, 1e-9)).toBe(20 * Math.log10(a + 1e-9));
      expect(ampDbPlus(a, 1e-6)).toBe(20 * Math.log10(a + 1e-6));
    }
  });

  /* パワーの下駄: adpcm・jjy・mp3 は 1e-12、mp3 の評価と図は 1e-14、pcm は 1e-16、noise は 1e-30 */
  it('powerDbPlus は 10·log10(p + eps)', () => {
    for (const p of ARGS) {
      expect(powerDbPlus(p, 1e-12)).toBe(10 * Math.log10(p + 1e-12));
      expect(powerDbPlus(p, 1e-14)).toBe(10 * Math.log10(p + 1e-14));
      expect(powerDbPlus(p, 1e-16)).toBe(10 * Math.log10(p + 1e-16));
      expect(powerDbPlus(p, 1e-30)).toBe(10 * Math.log10(p + 1e-30));
    }
  });

  /* 下限: oversampling は 1e-12、organ は 1e-9（振幅）、reverb は 1e-30（パワー） */
  it('ampDbFloor・powerDbFloor は下限で止めてから変換する。Math.max の引数の順は結果に関わらない', () => {
    for (const v of ARGS) {
      expect(ampDbFloor(v, 1e-12)).toBe(20 * Math.log10(Math.max(v, 1e-12)));
      expect(ampDbFloor(v, 1e-9)).toBe(20 * Math.log10(Math.max(v, 1e-9)));
      expect(ampDbFloor(v, 1e-9)).toBe(20 * Math.log10(Math.max(1e-9, v)));
      expect(powerDbFloor(v, 1e-30)).toBe(10 * Math.log10(Math.max(v, 1e-30)));
    }
  });

  it('snrDb は誤差が 0 以下なら +∞、そうでなければ 10·log10(ps / pe)（adpcm・pcm の写し 4 つ）', () => {
    const legacy = (ps: number, pe: number): number => (pe > 0 ? 10 * Math.log10(ps / pe) : Number.POSITIVE_INFINITY);
    for (const ps of SPECIAL.concat(POS.slice(0, 80)))
      for (const pe of SPECIAL.concat(POS.slice(0, 80))) expect(snrDb(ps, pe)).toBe(legacy(ps, pe));
  });

  it('0 の扱いは名前ごとに違う（寄せてはいけない理由）', () => {
    expect(ampDb(0)).toBe(Number.NEGATIVE_INFINITY);
    expect(powerDb(0)).toBe(Number.NEGATIVE_INFINITY);
    expect(toDb(0)).toBeCloseTo(-200, 9);
    expect(ampDbPlus(0, 1e-12)).toBeCloseTo(-240, 9);
    expect(ampDbPlus(0, 1e-9)).toBeCloseTo(-180, 9);
    expect(ampDbFloor(0, 1e-9)).toBeCloseTo(-180, 9);
    expect(powerDbPlus(0, 1e-30)).toBeCloseTo(-300, 9);
    expect(snrDb(1, 0)).toBe(Number.POSITIVE_INFINITY);
    expect(ampDb(-1)).toBeNaN();
    expect(ampDbPlus(-1, 1e-12)).toBeNaN();
  });
});

/* ---------- 目盛りの丸め ---------- */

describe('目盛りの丸め', () => {
  /** laplace・lens・acoustics・piano のコピー。e を「指数」で持つ書き方（lens・acoustics・piano）と「10 のべき」で持つ書き方（laplace）がある */
  const legacyUpExp = (x: number): number => {
    const e = Math.floor(Math.log10(x)),
      m = x / 10 ** e;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * 10 ** e;
  };
  const legacyUpPow = (v: number): number => {
    const e = 10 ** Math.floor(Math.log10(v)),
      f = v / e;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * e;
  };
  it('niceStep は 1・2・5 への切り上げの写し 5 つと同じ', () => {
    for (const x of POS) {
      expect(niceStep(x)).toBe(legacyUpExp(x));
      expect(niceStep(x)).toBe(legacyUpPow(x));
    }
    for (const x of SPECIAL) {
      expect(niceStep(x)).toBe(legacyUpExp(x));
      expect(niceStep(x)).toBe(legacyUpPow(x));
    }
  });

  /** thunder・bifurcation・pid のコピー（span を n で割ってから丸める） */
  const legacyThunder = (span: number): number => {
    const raw = span / 6,
      e = 10 ** Math.floor(Math.log10(raw)),
      m = raw / e;
    return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * e;
  };
  const legacyBifurcation = (span: number, n: number): number => {
    const raw = span / n,
      e = Math.floor(Math.log10(raw)),
      m = raw / 10 ** e;
    return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * 10 ** e;
  };
  const legacyPid = (span: number, target: number): number => {
    const raw = span / target,
      p = 10 ** Math.floor(Math.log10(raw)),
      m = raw / p;
    return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
  };
  it('roundStep は 1.5・3.5・7.5 を境にする丸めの写し 3 つと同じ', () => {
    for (const span of POS.concat(SPECIAL)) {
      expect(roundStep(span / 6)).toBe(legacyThunder(span));
      for (const n of [2, 3, 5, 6, 7.3, 9, 12.5]) {
        expect(roundStep(span / n)).toBe(legacyBifurcation(span, n));
        expect(roundStep(span / n)).toBe(legacyPid(span, n));
      }
    }
  });

  it('niceStep と roundStep は境の扱いが違う（寄せてはいけない）', () => {
    expect(niceStep(1.2)).toBe(2);
    expect(roundStep(1.2)).toBe(1);
  });

  /** sampling-theorem・oversampling のコピー */
  const legacySig3 = (v: number): number => {
    const p = 10 ** (Math.floor(Math.log10(v)) - 2);
    return Math.round(Math.round(v / p) * p);
  };
  it('roundSig3 は有効数字 3 桁の丸めの写し 2 つと同じ', () => {
    for (const v of POS.concat([1, 50, 440, 1760, 20000, 44100, 48000, 999.5, 1000, 1234.5678]))
      expect(roundSig3(v)).toBe(legacySig3(v));
  });
});

/* ---------- 複素数 ---------- */

/** 複素数の引数: 0・符号違い・極小・極大・無限大・NaN と乱数 */
const RE: number[] = [0, -0, 1, -1, 0.5, 2, 1e-300, 1e300, Infinity, -Infinity, Number.NaN];
for (let i = 0; i < 40; i++) RE.push((rnd() - 0.5) * 10 ** (rnd() * 12 - 6));
const CS: [number, number][] = [];
for (const a of RE) for (const b of RE.slice(0, 9)) CS.push([a, b]);
for (let i = 0; i < 400; i++) CS.push([(rnd() - 0.5) * 10 ** (rnd() * 8 - 4), (rnd() - 0.5) * 10 ** (rnd() * 8 - 4)]);

const same = (a: readonly [number, number], b: readonly [number, number]): void => {
  expect(a[0]).toBe(b[0]);
  expect(a[1]).toBe(b[1]);
};
const sameO = (a: { re: number; im: number }, b: { re: number; im: number }): void => {
  expect(a.re).toBe(b.re);
  expect(a.im).toBe(b.im);
};

describe('複素数 [re, im]', () => {
  /* z-transform・trumpet・noise・laplace・pendulum-clock のコピー（割り算は分母 b·b̄ で割る式） */
  const legacyMul = (a: readonly [number, number], b: readonly [number, number]): [number, number] => [
    a[0] * b[0] - a[1] * b[1],
    a[0] * b[1] + a[1] * b[0],
  ];
  const legacyDiv = (a: readonly [number, number], b: readonly [number, number]): [number, number] => {
    const d = b[0] * b[0] + b[1] * b[1];
    return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
  };
  const legacyExp = (a: readonly [number, number]): [number, number] => {
    const e = Math.exp(a[0]);
    return [e * Math.cos(a[1]), e * Math.sin(a[1])];
  };
  it('加減乗除・倍・絶対値・指数は写しと同じ', () => {
    const B = CS.filter((_, i) => i % 7 === 0);
    for (const a of CS)
      for (const b of B) {
        same(cadd(a, b), [a[0] + b[0], a[1] + b[1]]);
        same(csub(a, b), [a[0] - b[0], a[1] - b[1]]);
        same(cmul(a, b), legacyMul(a, b));
        same(cdiv(a, b), legacyDiv(a, b));
      }
    for (const a of CS) {
      same(cscl(a, 0.37), [a[0] * 0.37, a[1] * 0.37]);
      expect(pAbs(a)).toBe(Math.hypot(a[0], a[1]));
      same(
        pExp(a.map((x) => Math.max(-50, Math.min(50, x))) as [number, number]),
        legacyExp(a.map((x) => Math.max(-50, Math.min(50, x))) as [number, number]),
      );
    }
  });
});

describe('複素数 {re, im}', () => {
  const legacyDiv = (a: { re: number; im: number }, b: { re: number; im: number }): { re: number; im: number } => {
    const d = b.re * b.re + b.im * b.im;
    return { re: (a.re * b.re + a.im * b.im) / d, im: (a.im * b.re - a.re * b.im) / d };
  };
  const O = CS.map(([re, im]) => ({ re, im }));
  it('加減乗除・倍・絶対値・指数は、ギター・ピアノと水晶の写しと同じ', () => {
    const B = O.filter((_, i) => i % 7 === 0);
    for (const a of O)
      for (const b of B) {
        sameO(add(a, b), { re: a.re + b.re, im: a.im + b.im });
        sameO(sub(a, b), { re: a.re - b.re, im: a.im - b.im });
        sameO(mul(a, b), { re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re });
        sameO(div(a, b), legacyDiv(a, b));
      }
    for (const a of O) {
      sameO(scl(a, 0.37), { re: a.re * 0.37, im: a.im * 0.37 });
      expect(cabs(a)).toBe(Math.hypot(a.re, a.im));
      const c = { re: Math.max(-50, Math.min(50, a.re)), im: Math.max(-50, Math.min(50, a.im)) };
      sameO(cexp(c), { re: Math.exp(c.re) * Math.cos(c.im), im: Math.exp(c.re) * Math.sin(c.im) });
    }
    sameO(cx(1.5), { re: 1.5, im: 0 });
  });

  it('IIR の設計の和・差・積・倍・絶対値・指数は共有の実装と同じ', () => {
    const B = O.filter((_, i) => i % 11 === 0);
    for (const a of O)
      for (const b of B) {
        sameO(iir.add(a, b), add(a, b));
        sameO(iir.sub(a, b), sub(a, b));
        sameO(iir.mul(a, b), mul(a, b));
      }
    for (const a of O) {
      sameO(iir.scale(a, 0.37), scl(a, 0.37));
      expect(iir.abs(a)).toBe(cabs(a));
    }
    for (const a of O.slice(0, 200)) {
      const c = { re: Math.max(-50, Math.min(50, a.re)), im: Math.max(-50, Math.min(50, a.im)) };
      sameO(iir.exp(c), cexp(c));
    }
  });

  it('IIR の割り算（Smith の方法）は教科書の式と結果が変わる値がある（寄せてはいけない）', () => {
    let differ = 0;
    for (let i = 0; i < 2000; i++) {
      const a = { re: rnd() * 2 - 1, im: rnd() * 2 - 1 },
        b = { re: rnd() * 2 - 1, im: rnd() * 2 - 1 };
      const x = iir.div(a, b),
        y = div(a, b);
      if (!Object.is(x.re, y.re) || !Object.is(x.im, y.im)) differ++;
    }
    expect(differ).toBeGreaterThan(0);
  });
});
