/**
 * lib/plot の対数目盛り・dB/div・間引いた折れ線・色表が、まとめる前の各ページの実装と同じ出力であることを固定する。
 * 参照の実装は、各ページにあったコピーをそのまま残したもの。ページの関数の出力も、コピーの出力と比べる
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parts } from '../../src/lib/num/format';
import { mulberry32 } from '../../src/lib/num/rng';
import { LUT_STEPS, lutOfStops } from '../../src/lib/plot/colormap';
import { DB_DIVS, dbPerDiv } from '../../src/lib/plot/db-div';
import { logAxis } from '../../src/lib/plot/log-axis';
import { decadeLines, decadePowers, logGridSvg } from '../../src/lib/plot/log-grid';
import { decimatedPath } from '../../src/lib/plot/trace';
import { DV, SH, SW } from '../../src/lib/ui/scope';
import { PARAMS as BIQUAD_PARAMS } from '../../src/tools/biquad/params';
import { frPlot as biquadFr } from '../../src/tools/biquad/plot';
import { bodyGrid as guitarGrid } from '../../src/tools/guitar/plot';
import { PARAMS as IIR_PARAMS } from '../../src/tools/iir/params';
import { freqAxis, line } from '../../src/tools/iir/plot';
import { frGrid } from '../../src/tools/pcb-coil/plot';
import { boardGrid } from '../../src/tools/piano/plot';
import { PARAMS as PZ_PARAMS, presetOf } from '../../src/tools/pole-zero/params';
import { frAxis, frWs, frPlot as pzFr } from '../../src/tools/pole-zero/plot';
import { curves, type Pt } from '../../src/tools/pole-zero/pz';
import { zGrid } from '../../src/tools/trumpet/plot';
import { bodyGrid as violinGrid } from '../../src/tools/violin/plot';

/* ---------- 対数周波数の目盛り: 各ページにあったコピー ---------- */

/** ビルド時の目盛り（piano・violin・guitar・trumpet・pcb-coil）。d の範囲は各ページの固定値 */
function legacyFixedGrid(F0: number, F1: number, d0: number, d1: number, H: number): string {
  const LX = (f: number): number => (Math.log10(f / F0) / Math.log10(F1 / F0)) * SW;
  let g = '';
  for (let d = d0; d <= d1; d++)
    for (let m = 1; m < 10; m++) {
      const f = m * 10 ** d;
      if (f <= F0 || f >= F1) continue;
      g += `<path class="${m === 1 ? 'gl' : 'gl2'}" d="M${LX(f).toFixed(1)} 0V${H}"/>`;
    }
  for (let j = 1; j < 6; j++) g += `<path class="gl" d="M0 ${j * DV}H${SW}"/>`;
  for (let y = 8; y < H; y += 8) g += `<path class="gb" d="M0 ${y}h4M${SW} ${y}h-4"/>`;
  return `${g}<rect class="gb" x="0" y="0" width="${SW}" height="${H}"/>`;
}

/** biquad・iir・pole-zero の縦線。両端 0.0001 の余裕で端の線を外す */
function legacyLines(f0: number, f1: number, X: (f: number) => string): { g: string; m: number[] } {
  const l0 = Math.log10(f0),
    l1 = Math.log10(f1),
    ms: number[] = [];
  let g = '';
  for (let d = Math.floor(l0); d <= Math.ceil(l1); d++)
    for (let m = 1; m < 10; m++) {
      const f = m * 10 ** d;
      if (f <= f0 * 1.0001 || f >= f1 * 0.9999) continue;
      g += `<path class="${m === 1 ? 'gl' : 'gl2'}" d="M${X(f)} 0V${SH}"/>`;
      ms.push(f);
    }
  return { g, m: ms };
}

const FRAME = (() => {
  let g = '';
  for (let j = 1; j < 6; j++) g += `<path class="gl" d="M0 ${j * DV}H${SW}"/>`;
  for (let y = 8; y < SH; y += 8) g += `<path class="gb" d="M0 ${y}h4M${SW} ${y}h-4"/>`;
  return `${g}<rect class="gb" x="0" y="0" width="${SW}" height="${SH}"/>`;
})();

const listOf = (
  ps: readonly { k: string; list?: readonly number[] | (() => readonly number[]) }[],
  k: string,
): readonly number[] => {
  const d = ps.find((p) => p.k === k)?.list,
    l = typeof d === 'function' ? d() : d;
  if (!l?.length) throw new Error(k);
  return l;
};

describe('対数周波数の目盛り', () => {
  it('ビルド時の目盛りは、5 ページとも写しと同じ文字列', () => {
    expect(boardGrid()).toBe(legacyFixedGrid(20, 10000, 1, 4, 240));
    expect(violinGrid()).toBe(legacyFixedGrid(100, 10000, 2, 4, 240));
    expect(guitarGrid()).toBe(legacyFixedGrid(50, 5000, 1, 3, 240));
    expect(zGrid()).toBe(legacyFixedGrid(60, 2000, 1, 3, 240));
    expect(frGrid()).toBe(legacyFixedGrid(1e3, 1e8, 3, 8, SH));
  });

  it('範囲を変えても、固定の d の範囲の写しと同じ線を返す', () => {
    const LX = (lo: number, hi: number) => (f: number) => (Math.log10(f / lo) / Math.log10(hi / lo)) * SW;
    for (const [lo, hi, d0, d1] of [
      [20, 10000, 1, 4],
      [100, 10000, 2, 4],
      [10, 1000, 1, 3],
      [1, 100, 0, 2],
      [30, 3000, 1, 3],
    ] as const)
      expect(logGridSvg(lo, hi, 240, LX(lo, hi))).toBe(legacyFixedGrid(lo, hi, d0, d1, 240));
  });

  it('biquad: fs と N のすべての組で、縦線とラベルが写しと同じ', () => {
    const fss = listOf(BIQUAD_PARAMS, 'fs'),
      Ns = listOf(BIQUAD_PARAMS, 'n');
    let n = 0;
    for (const fs of fss)
      for (const N of Ns) {
        const f0 = fs / N,
          f1 = fs / 2;
        if (!(f0 < f1)) continue;
        const mag = new Float64Array(N / 2).fill(-3),
          ph = new Float64Array(N / 2),
          p = biquadFr({ N, fs, fc: f1 / 4, mag, ph, max: 0, bot: -60 }),
          ref = legacyLines(f0, f1, (f) => p.X(f).toFixed(1));
        expect(p.grid).toBe(ref.g + FRAME);
        /* ラベルは 10 の累乗で、窓の内側（両端を含む）のもの */
        let lab = '';
        const l0 = Math.log10(f0),
          l1 = Math.log10(f1);
        for (let d = Math.ceil(l0); d <= Math.floor(l1); d++) {
          const f = 10 ** d;
          if (f >= f0 && f <= f1)
            lab += `<text x="${p.X(f).toFixed(1)}" y="${SH + 17}" text-anchor="middle">${parts(f, '', 3).join('')}</text>`;
        }
        expect(p.axes).toContain(lab);
        n++;
      }
    expect(n).toBeGreaterThan(100);
  });

  it('iir: fs と f0 のすべての組で、縦線とラベルが写しと同じ', () => {
    const fss = listOf(IIR_PARAMS, 'fs');
    let n = 0;
    for (const fs of fss)
      for (const f0 of [0.01, 0.1, 1, 3, 10, 20, 100, 250, 1000, 5000, 10000]) {
        if (!(f0 < fs / 2)) continue;
        const ax = freqAxis(fs, true, f0),
          f1 = fs / 2,
          l0 = Math.log10(f0),
          l1 = Math.log10(f1),
          ref = legacyLines(f0, f1, (f) => ax.X(f).toFixed(1));
        expect(ax.grid).toBe(ref.g);
        let a = '';
        for (let d = Math.floor(l0); d <= Math.ceil(l1); d++)
          for (let m = 1; m < 10; m++) {
            const f = m * 10 ** d;
            if (f <= f0 * 1.0001 || f >= f1 * 0.9999) continue;
            if (m === 1 || (l1 - l0 < 1.6 && (m === 2 || m === 5)))
              a += `<text x="${ax.X(f).toFixed(1)}" y="${SH + 17}" text-anchor="middle">${parts(f, '', 3).join('')}</text>`;
          }
        expect(ax.labels).toBe(a);
        n++;
      }
    expect(n).toBeGreaterThan(100);
  });

  it('pole-zero: fs のすべてで、対数の縦線とラベルが写しと同じ', () => {
    const p: Pt[] = (presetOf('res')?.pts() ?? []).map((q, i) => ({ ...q, id: i + 1 }));
    for (const fs of listOf(PZ_PARAMS, 'fs')) {
      const ax = frAxis(false, fs),
        ws = frWs(ax, 201),
        f = pzFr({ ax, ws, c: curves(p, ws, 1), bot: -60, ch2: 'ph' }),
        fw = (w: number) => (w * fs) / (2 * Math.PI),
        xs = (f: number) => ax.X((2 * Math.PI * f) / fs).toFixed(1);
      expect(f.grid).toBe(legacyLines(fw(ax.w0), fs / 2, xs).g + FRAME);
      let lab = '';
      const l0 = Math.log10(fw(ax.w0)),
        l1 = Math.log10(fs / 2);
      for (let d = Math.ceil(l0); d <= Math.floor(l1); d++)
        lab += `<text x="${xs(10 ** d)}" y="${SH + 17}" text-anchor="middle">${parts(10 ** d, '', 3).join('')}</text>`;
      expect(f.axes).toContain(lab);
    }
  });

  it('端が 10 の累乗でも、10 の累乗でなくても、端の線は返さない', () => {
    expect(decadeLines(10, 1000).map((l) => l.f)).toEqual([
      20, 30, 40, 50, 60, 70, 80, 90, 100, 200, 300, 400, 500, 600, 700, 800, 900,
    ]);
    expect(decadeLines(15, 250).map((l) => l.f)).toEqual([20, 30, 40, 50, 60, 70, 80, 90, 100, 200]);
    expect(decadePowers(10, 1000)).toEqual([10, 100, 1000]);
    expect(decadePowers(11, 999)).toEqual([100]);
    expect(decadePowers(2, 5)).toEqual([]);
    /* 下端が 0 以下の対数軸は描けない。止まらずに空を返す */
    expect(decadeLines(0, 100)).toEqual([]);
    expect(decadePowers(-1, 100)).toEqual([]);
  });
});

/* ---------- dB/div ---------- */

describe('dB/div の候補', () => {
  const LEGACY = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50];

  it('候補は 4 ページにあった並びと同じ', () => {
    expect([...DB_DIVS]).toEqual(LEGACY);
  });

  it('6 div（biquad・iir・pole-zero）の選び方は写しと同じ', () => {
    for (let B = -200; B <= -10; B += 5)
      for (let need = -20; need <= 420; need += 0.5)
        expect(dbPerDiv(need, B, 6)).toBe(LEGACY.find((d) => B + 6 * d >= need) ?? Math.ceil((need - B) / 60) * 10);
  });

  it('5 div（fir の通過域でない縦軸）の選び方は写しと同じ', () => {
    for (let depth = -10; depth <= 400; depth += 0.25)
      expect(dbPerDiv(depth + 10, 0, 5)).toBe(
        LEGACY.find((x) => 5 * x >= depth + 10) ?? Math.ceil((depth + 10) / 50) * 10,
      );
  });

  it('biquad・iir・pole-zero の図の dv は、写しの選び方と同じ', () => {
    for (const max of [-30, -3, 0, 6, 12, 24, 40, 80, 150])
      for (const bot of [-120, -90, -60, -40, -20]) {
        const need = Math.max(max, 0) + 3,
          want = LEGACY.find((d) => bot + 6 * d >= need) ?? Math.ceil((need - bot) / 60) * 10;
        expect(
          biquadFr({ N: 256, fs: 48e3, fc: 1e3, mag: new Float64Array(128), ph: new Float64Array(128), max, bot }).dv,
        ).toBe(want);
      }
  });
});

/* ---------- 間引いた折れ線 ---------- */

type Fn = (k: number) => number;

/** biquad の trace（k = 1 から。NaN は飛ばす） */
function legacyTrace(n: number, xOf: Fn, vOf: Fn, yOf: Fn, brk: boolean): string {
  let d = '',
    bx: number | null = null,
    x0 = 0,
    f = 0,
    lo = 0,
    hi = 0,
    la = 0,
    c = 0,
    pv: number | null = null,
    mv = 'M';
  const flush = () => {
    if (bx === null) return;
    const X = x0.toFixed(1);
    d += `${mv}${X} ${f.toFixed(1)}`;
    if (c > 1) d += `L${X} ${lo.toFixed(1)}L${X} ${hi.toFixed(1)}L${X} ${la.toFixed(1)}`;
    mv = 'L';
    bx = null;
  };
  for (let k = 1; k < n; k++) {
    const v = vOf(k);
    if (Number.isNaN(v)) continue;
    if (brk && pv !== null && Math.abs(v - pv) >= 180) {
      flush();
      mv = 'M';
    }
    pv = v;
    const x = xOf(k),
      y = yOf(v),
      b = Math.round(x * 2);
    if (b !== bx) {
      flush();
      bx = b;
      x0 = x;
      f = lo = hi = la = y;
      c = 1;
    } else {
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
      la = y;
      c++;
    }
  }
  flush();
  return d;
}

/** iir の line（k = 0 から。NaN で線を切る） */
function legacyLine(n: number, xOf: Fn, vOf: Fn, yOf: Fn, brk: boolean): string {
  let d = '',
    bx: number | null = null,
    x0 = 0,
    f = 0,
    lo = 0,
    hi = 0,
    la = 0,
    c = 0,
    pv: number | null = null,
    mv = 'M';
  const flush = () => {
    if (bx === null) return;
    const X = x0.toFixed(1);
    d += `${mv}${X} ${f.toFixed(1)}`;
    if (c > 1) d += `L${X} ${lo.toFixed(1)}L${X} ${hi.toFixed(1)}L${X} ${la.toFixed(1)}`;
    mv = 'L';
    bx = null;
  };
  for (let k = 0; k < n; k++) {
    const v = vOf(k);
    if (Number.isNaN(v)) {
      flush();
      mv = 'M';
      pv = null;
      continue;
    }
    if (brk && pv !== null && Math.abs(v - pv) >= 180) {
      flush();
      mv = 'M';
    }
    pv = v;
    const x = xOf(k),
      y = yOf(v),
      b = Math.round(x * 2);
    if (b !== bx) {
      flush();
      bx = b;
      x0 = x;
      f = lo = hi = la = y;
      c = 1;
    } else {
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
      la = y;
      c++;
    }
  }
  flush();
  return d;
}

/** 乱数の系列: 位相のような大きな跳び・NaN・同じ x の点・n = 0〜3 の短い列を混ぜる */
function* series(): Generator<{ n: number; x: number[]; v: number[]; brk: boolean; name: string }> {
  const r = mulberry32(251);
  for (const n of [0, 1, 2, 3, 5, 50, 400, 1601])
    for (const nan of [0, 0.05, 0.5])
      for (const dens of [0.05, 0.4, 3]) {
        const x: number[] = [],
          v: number[] = [];
        let xv = r() * 5;
        for (let k = 0; k < n; k++) {
          xv += r() * dens;
          x.push(xv);
          v.push(r() < nan ? NaN : (r() - 0.5) * (k % 7 === 0 ? 800 : 60));
        }
        for (const brk of [false, true]) yield { n, x, v, brk, name: `n=${n} nan=${nan} dens=${dens} brk=${brk}` };
      }
}

describe('間引いた折れ線', () => {
  it('biquad の設定（DC を飛ばし、NaN は飛ばす）は、写しと同じ文字列', () => {
    for (const s of series())
      expect(
        decimatedPath(
          s.n,
          (k) => s.x[k],
          (k) => s.v[k],
          (y) => 100 - y / 2,
          { brk: s.brk, from: 1 },
        ),
        s.name,
      ).toBe(
        legacyTrace(
          s.n,
          (k) => s.x[k],
          (k) => s.v[k],
          (y) => 100 - y / 2,
          s.brk,
        ),
      );
  });

  it('iir の設定（k = 0 から、NaN で切る）は、写しと同じ文字列で、line もそれと同じ', () => {
    for (const s of series()) {
      const want = legacyLine(
        s.n,
        (k) => s.x[k],
        (k) => s.v[k],
        (y) => 100 - y / 2,
        s.brk,
      );
      expect(
        decimatedPath(
          s.n,
          (k) => s.x[k],
          (k) => s.v[k],
          (y) => 100 - y / 2,
          { brk: s.brk, nan: 'cut' },
        ),
        s.name,
      ).toBe(want);
      expect(
        line(
          s.n,
          (k) => s.x[k],
          (k) => s.v[k],
          (y) => 100 - y / 2,
          s.brk,
        ),
        s.name,
      ).toBe(want);
    }
  });

  it('fir・pole-zero は k = 0 から描く。写しの「1 つずらす」と同じ文字列', () => {
    for (const s of series()) {
      const shifted = legacyTrace(
        s.n + 1,
        (k) => s.x[k - 1],
        (k) => s.v[k - 1],
        (y) => 100 - y / 2,
        s.brk,
      );
      expect(
        decimatedPath(
          s.n,
          (k) => s.x[k],
          (k) => s.v[k],
          (y) => 100 - y / 2,
          { brk: s.brk },
        ),
        s.name,
      ).toBe(shifted);
    }
  });

  it('同じ px の点は最初・最小・最大・最後だけ残し、位相の折り返しと NaN で線を切る', () => {
    const o = { brk: false, from: 0, nan: 'skip' } as const;
    const v = [0, 5, 1, 9, 3, 7];
    expect(
      decimatedPath(
        6,
        () => 10,
        (k) => v[k],
        (y) => y,
        o,
      ),
    ).toBe('M10.0 0.0L10.0 0.0L10.0 9.0L10.0 7.0');
    const p = [0, 170, 179, -179, -170];
    expect(
      decimatedPath(
        5,
        (k) => k * 10,
        (k) => p[k],
        (y) => y,
        { ...o, brk: true },
      ),
    ).toBe('M0.0 0.0L10.0 170.0L20.0 179.0M30.0 -179.0L40.0 -170.0');
    const q = [1, 2, Number.NaN, 4, 5];
    expect(
      decimatedPath(
        5,
        (k) => k * 10,
        (k) => q[k],
        (y) => y,
        o,
      ),
    ).toBe('M0.0 1.0L10.0 2.0L30.0 4.0L40.0 5.0');
    expect(
      decimatedPath(
        5,
        (k) => k * 10,
        (k) => q[k],
        (y) => y,
        { ...o, nan: 'cut' },
      ),
    ).toBe('M0.0 1.0L10.0 2.0M30.0 4.0L40.0 5.0');
  });
});

/* ---------- スペクトログラムの色表 ---------- */

/** spectrum・noise・wavelet・wavelet-denoise にあったコピー（色は 6 色の RGB） */
function legacyLut(st: number[][]): Uint8Array {
  const L = new Uint8Array(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = (i / 255) * 5,
      j = Math.min(4, Math.floor(t)),
      u = t - j;
    for (let c = 0; c < 3; c++) L[i * 3 + c] = Math.round(st[j][c] + (st[j + 1][c] - st[j][c]) * u);
  }
  return L;
}

const rgbOf = (hex: string): number[] => {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((o) => Number.parseInt(h.slice(o, o + 2), 16));
};

describe('スペクトログラムの色表', () => {
  const CSS = ['spectrum', 'noise', 'wavelet', 'wavelet-denoise'].map((t) => ({
    tool: t,
    css: readFileSync(new URL(`../../src/tools/${t}/style.css`, import.meta.url), 'utf8'),
  }));

  it('4 ページの CSS は 6 色を site.css の --vf-sg0〜--vf-sg5 から引き、作った色表は写しと同じ 768 バイト', () => {
    const site = readFileSync(new URL('../../src/styles/site.css', import.meta.url), 'utf8');
    const m = site.match(
      /--vf-sg0:(#[0-9a-f]{6});--vf-sg1:(#[0-9a-f]{6});--vf-sg2:(#[0-9a-f]{6});--vf-sg3:(#[0-9a-f]{6});--vf-sg4:(#[0-9a-f]{6});--vf-sg5:(#[0-9a-f]{6})/i,
    );
    expect(m).not.toBeNull();
    const st = (m ?? []).slice(1).map(rgbOf),
      got = lutOfStops(st);
    expect(got.length).toBe(LUT_STEPS * 3);
    expect(Array.from(got)).toEqual(Array.from(legacyLut(st)));
    for (const { tool, css } of CSS) {
      expect(css, tool).toContain(
        '--sg0:var(--vf-sg0);--sg1:var(--vf-sg1);--sg2:var(--vf-sg2);--sg3:var(--vf-sg3);--sg4:var(--vf-sg4);--sg5:var(--vf-sg5)',
      );
    }
  });

  it('vvvf の手書きの 6 色（CSS と同じ色）でも写しと同じ', () => {
    const st = [
      [0x00, 0x00, 0x00],
      [0x5b, 0x1a, 0x8f],
      [0x20, 0x50, 0xe0],
      [0x1f, 0xb0, 0x4a],
      [0xe3, 0x26, 0x1f],
      [0xff, 0xff, 0xff],
    ];
    expect(Array.from(lutOfStops(st))).toEqual(Array.from(legacyLut(st)));
  });

  it('端の段は両端の色、中の段は隣り合う色の直線', () => {
    const st = [
      [0, 0, 0],
      [91, 26, 143],
      [32, 80, 224],
      [31, 176, 74],
      [227, 38, 31],
      [255, 255, 255],
    ];
    const L = lutOfStops(st);
    expect(Array.from(L.subarray(0, 3))).toEqual([0, 0, 0]);
    expect(Array.from(L.subarray(255 * 3, 256 * 3))).toEqual([255, 255, 255]);
    expect(Array.from(L.subarray(51 * 3, 52 * 3))).toEqual([91, 26, 143]);
  });

  it('任意の 6 色でも写しと同じ', () => {
    const r = mulberry32(61);
    for (let n = 0; n < 50; n++) {
      const st = Array.from({ length: 6 }, () => [0, 0, 0].map(() => Math.floor(r() * 256)));
      expect(Array.from(lutOfStops(st))).toEqual(Array.from(legacyLut(st)));
    }
  });
});

describe('対数の周波数軸', () => {
  const SW = 400;

  it('f0 が左端、f1 が右端に来る', () => {
    const a = logAxis(60, 2000, SW);
    expect(a.x(60)).toBe(0);
    expect(a.x(2000)).toBe(SW);
    expect(a.f(0)).toBe(60);
    expect(a.f(SW)).toBeCloseTo(2000, 9);
  });

  it('x と f は互いの逆になる', () => {
    const a = logAxis(100, 10000, SW);
    for (const f of [100, 220, 1000, 4500, 10000]) expect(a.f(a.x(f))).toBeCloseTo(f, 9);
  });

  it('ページに書いていた式と同じ値を返す', () => {
    for (const [f0, f1] of [
      [60, 2000],
      [100, 10000],
    ]) {
      const a = logAxis(f0, f1, SW);
      for (const f of [f0, 123.4, 440, 1500, f1]) {
        expect(a.x(f)).toBe((Math.log10(f / f0) / Math.log10(f1 / f0)) * SW);
        expect(a.f(f / 7)).toBe(f0 * (f1 / f0) ** (f / 7 / SW));
      }
    }
  });
});
