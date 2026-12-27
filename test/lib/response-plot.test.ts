/**
 * lib/acoustics/response-plot.ts の応答の図が、まとめる前のピアノ（響板）・ギター（胴）・ヴァイオリン（胴）の実装と同じ
 * 出力であることを固定する。参照の実装は、3 ページにあったコピー（周波数の範囲・縦軸の上端・点の数・横軸の数字が違う。
 * ヴァイオリンは曲線の dB の下駄とカーソルの読みの書き方も違う）を 1 つにしたもの
 */

import { describe, expect, it } from 'vitest';
import { type BodySpec, admittance as gAdm, pressure as gPrs, makeBody } from '../../src/lib/acoustics/guitar/body';
import { makeBoard, admittance as pAdm, pressure as pPrs } from '../../src/lib/acoustics/piano/soundboard';
import { PIANO_TYPES } from '../../src/lib/acoustics/piano/strings';
import { RESP_H, ResponsePlot } from '../../src/lib/acoustics/response-plot';
import { C, cabs } from '../../src/lib/num/complex';
import { ampDb, ampDbPlus } from '../../src/lib/num/db';
import { fmt, fmtR, minus } from '../../src/lib/num/format';
import { logGridSvg } from '../../src/lib/plot/log-grid';
import { DV, SW } from '../../src/lib/ui/scope';
import { bodyGrid, bodyPlot, bodyRead } from '../../src/tools/guitar/plot';
import { boardGrid, boardPlot, boardRead } from '../../src/tools/piano/plot';
import { BODY_DEFAULT, radiation, makeBody as vMakeBody, yTop } from '../../src/tools/violin/body';
import { bodyGrid as vGrid, bodyPlot as vPlot, bodyRead as vRead } from '../../src/tools/violin/plot';

/* ---------- まとめる前のコピー ---------- */

interface Legacy {
  F0: number;
  F1: number;
  Y1_TOP: number;
  Y2_TOP: number;
  n: number;
  ticks: number[];
  /** 曲線の dB への換算（省くと ampDb） */
  curveDb?: (a: number) => number;
}
const VIOLIN: Legacy = {
  F0: 100,
  F1: 10000,
  Y1_TOP: -10,
  Y2_TOP: 10,
  n: 400,
  ticks: [100, 200, 500, 1000, 2000, 5000, 10000],
  curveDb: (a) => ampDbPlus(a, 1e-12),
};
const PIANO: Legacy = {
  F0: 20,
  F1: 10000,
  Y1_TOP: -40,
  Y2_TOP: 0,
  n: 500,
  ticks: [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000],
};
const GUITAR: Legacy = {
  F0: 50,
  F1: 5000,
  Y1_TOP: -10,
  Y2_TOP: 10,
  n: 400,
  ticks: [50, 100, 200, 500, 1000, 2000, 5000],
};

function legacy(L: Legacy) {
  const BH = 6 * DV,
    DB_DIV = 10,
    LX = (f: number): number => (Math.log10(f / L.F0) / Math.log10(L.F1 / L.F0)) * SW,
    fAtX = (x: number): number => L.F0 * (L.F1 / L.F0) ** (x / SW),
    cdb = L.curveDb ?? ampDb,
    yDb = (db: number, top: number) => Math.max(-6, Math.min(BH + 6, ((top - db) / DB_DIV) * DV));
  return {
    LX,
    grid: () => logGridSvg(L.F0, L.F1, BH, LX),
    plot(ya: (f: number) => number, pa: (f: number) => number, fs: readonly number[]) {
      let y = '',
        p = '';
      for (let i = 0; i <= L.n; i++) {
        const x = (i / L.n) * SW,
          f = fAtX(x);
        y += `${i ? 'L' : 'M'}${x.toFixed(1)} ${yDb(cdb(ya(f)), L.Y1_TOP).toFixed(1)}`;
        p += `${i ? 'L' : 'M'}${x.toFixed(1)} ${yDb(cdb(pa(f)), L.Y2_TOP).toFixed(1)}`;
      }
      let partials = '';
      for (const f of fs) if (f > L.F0 && f < L.F1) partials += `M${LX(f).toFixed(1)} ${BH}v-7`;
      let axes = '';
      for (const f of L.ticks)
        axes += `<text x="${LX(f).toFixed(1)}" y="${BH + 17}" text-anchor="middle">${fmt(f, 'Hz', 3).replace(' ', '')}</text>`;
      for (let j = 0; j <= 6; j += 2) {
        axes += `<text x="-8" y="${j * DV + 4}" text-anchor="end">${minus(String(L.Y1_TOP - j * DB_DIV))}</text>`;
        axes += `<text class="r2" x="${SW + 8}" y="${j * DV + 4}">${minus(String(L.Y2_TOP - j * DB_DIV))}</text>`;
      }
      return { y, p, partials: `<path class="mkp" d="${partials}"/>`, axes };
    },
    read(x: number, ya: (f: number) => number, pa: (f: number) => number) {
      const f = fAtX(x);
      return {
        d: `M${x.toFixed(1)} 0V${BH}`,
        text: `f ${fmtR(f, 'Hz', 4)}   CH1 ${minus(ampDb(ya(f)).toFixed(1))} dB   CH2 ${minus(ampDb(pa(f)).toFixed(1))} dB`,
      };
    },
  };
}

const BODIES: BodySpec[] = [
  { type: 'classical', wood: 'spruce', h: 2.5e-3, V: 13e-3, dh: 85e-3 },
  { type: 'classical', wood: 'cedar', h: 2.5e-3, V: 13e-3, dh: 85e-3 },
  { type: 'dread', wood: 'spruce', h: 2.9e-3, V: 17.5e-3, dh: 100e-3 },
  { type: 'dread', wood: 'cedar', h: 4e-3, V: 10e-3, dh: 60e-3 },
];
const XS = Array.from({ length: 81 }, (_, i) => i * 6.17);

describe('響板・胴の応答の図', () => {
  it('ピアノの響板: 目盛り・曲線・部分音の印・軸の数字・カーソルの読みが写しと同じ', () => {
    const L = legacy(PIANO);
    expect(boardGrid()).toBe(L.grid());
    for (const t of PIANO_TYPES)
      for (const wood of ['spruce', 'fir']) {
        const b = makeBoard({ wood, area: t.area, h: 0.009, f1: t.f1 }),
          ya = (f: number) => cabs(pAdm(b, C.cx(2 * Math.PI * f))),
          pa = (f: number) => cabs(pPrs(b, f)),
          fs = Array.from({ length: 60 }, (_, i) => 27.5 * (i + 1) * 1.3 ** (i / 8));
        expect(boardPlot(b, fs)).toEqual(L.plot(ya, pa, fs));
        for (const x of XS) expect(boardRead(b, x)).toEqual(L.read(x, ya, pa));
      }
  });

  it('ギターの胴: 目盛り・曲線・共振の印・部分音の印・軸の数字・カーソルの読みが写しと同じ', () => {
    const L = legacy(GUITAR);
    expect(bodyGrid()).toBe(L.grid());
    for (const spec of BODIES) {
      const b = makeBody(spec),
        ya = (f: number) => cabs(gAdm(b, C.cx(2 * Math.PI * f), 0)),
        pa = (f: number) => cabs(gPrs(b, f)),
        fs = Array.from({ length: 60 }, (_, i) => 82.4 * (i + 1) * (1 + 1e-4 * i * i)),
        want = L.plot(ya, pa, fs);
      let marks = '';
      for (const [f, l] of [
        [b.fm, 'f₋'],
        [b.fh, 'fₕ'],
        [b.fpl, 'f₊'],
      ] as const) {
        const x = L.LX(f).toFixed(1);
        marks += `<path class="mkl" d="M${x} 0V${RESP_H}"/><text class="mkt" x="${x}" y="-4" text-anchor="middle">${l}</text>`;
      }
      expect(bodyPlot(b, fs)).toEqual({ ...want, marks });
      for (const x of XS) expect(bodyRead(b, x)).toEqual(L.read(x, ya, pa));
    }
  });

  it('ヴァイオリンの胴: 目盛り・曲線・モードの印・部分音の印・軸の数字・カーソルの読みが写しと同じ', () => {
    const L = legacy(VIOLIN);
    expect(vGrid()).toBe(L.grid());
    for (const [hold, mute, seed] of [
      [BODY_DEFAULT.hold, 0, BODY_DEFAULT.seed],
      [0, 1.5e-3, 2],
      [1, 0, 3],
    ]) {
      const b = vMakeBody({ ...BODY_DEFAULT, hold, mute, seed }),
        ya = (f: number) => {
          const y = yTop(b, f);
          return Math.hypot(y.re, y.im);
        },
        pa = (f: number) => {
          const r0 = radiation(b, f, 0),
            r1 = radiation(b, f, 1);
          return Math.sqrt((r0.re ** 2 + r0.im ** 2 + r1.re ** 2 + r1.im ** 2) / 2);
        },
        fs = Array.from({ length: 60 }, (_, i) => 196 * (i + 1) * 0.9);
      let marks = '',
        last = -1e9;
      for (const m of b.raw.filter((r) => r.name).sort((p, q) => p.f - q.f)) {
        const x = L.LX(m.f),
          lab = m.name === 'B1-' ? 'B1⁻' : m.name === 'B1+' ? 'B1⁺' : m.name,
          tx = Math.max(x, last + 24);
        last = tx;
        marks += `<path class="mkl" d="M${x.toFixed(1)} 0V${RESP_H}"/><text class="mkt" x="${tx.toFixed(1)}" y="-4" text-anchor="middle">${lab}</text>`;
      }
      expect(marks).not.toBe('');
      expect(vPlot(b, fs)).toEqual({ ...L.plot(ya, pa, fs), marks });
      /* カーソルの読みは、周波数が 3 桁で下駄なし（ピアノ・ギターと違う） */
      for (const x of XS) {
        const f = 100 * 100 ** (x / SW);
        expect(vRead(b, x)).toEqual({
          d: `M${x.toFixed(1)} 0V${RESP_H}`,
          text: `${fmt(f, 'Hz', 3)}  CH1 ${minus(ampDb(ya(f)).toFixed(1))} dB  CH2 ${minus(ampDb(pa(f)).toFixed(1))} dB`,
        });
      }
    }
  });

  it('横位置と周波数は互いに逆で、両端が窓の端に来る', () => {
    const R = new ResponsePlot({ f0: 20, f1: 10000, y1Top: 0, y2Top: 0, n: 10, ticks: [] });
    expect(R.x(20)).toBe(0);
    expect(R.x(10000)).toBeCloseTo(SW, 9);
    expect(R.f(0)).toBe(20);
    for (const x of XS) expect(R.x(R.f(x))).toBeCloseTo(x, 9);
  });

  it('曲線は窓の上下 6 単位で止める', () => {
    const R = new ResponsePlot({ f0: 100, f1: 1000, y1Top: 0, y2Top: 0, n: 1, ticks: [] }),
      c = R.plot(
        () => 1e6,
        () => 1e-9,
        [],
      );
    expect(c.y).toBe(`M0.0 -6.0L${SW.toFixed(1)} -6.0`);
    expect(c.p).toBe(`M0.0 ${(RESP_H + 6).toFixed(1)}L${SW.toFixed(1)} ${(RESP_H + 6).toFixed(1)}`);
  });
});
