/** 波形と音色の計算: 地図の座標、形と名前、倍音、大きさ、曲のデータ、保存した値の読み込み */
import { describe, expect, it } from 'vitest';
import {
  dutyOf,
  type Form,
  NODES,
  nameOf,
  PRESETS,
  pickPlace,
  placeAt,
  pos,
  presetOf,
  sameForm,
} from '../src/tools/waveform/form';
import { PARTS } from '../src/tools/waveform/params';
import { approach, CYCLE, restore } from '../src/tools/waveform/parts';
import { LENGTH, SONGS } from '../src/tools/waveform/songs';
import { brightness, elevation } from '../src/tools/waveform/terrain';
import { aWeight, shapeOf, waveOf } from '../src/tools/waveform/wave';

const at = (x: number, y: number, steps = 0): Form => ({ x, y, steps });
const grid = (n: number, f: (x: number, y: number) => void): void => {
  for (let j = 0; j <= 2 * n; j++) for (let i = 0; i <= n; i++) f(i / n, 1 - j / n);
};
const sinc = (x: number): number => (x ? Math.sin(Math.PI * x) / (Math.PI * x) : 1);
/** 「動作原理と式」にある、台形の k 番目の倍音の振幅 */
function harmonic(r: number, h: number, d: number, k: number): number {
  const q = 2 * Math.PI * k * (h + (r + d) / 2);
  return (2 / (Math.PI * k)) * Math.hypot(sinc(k * r) - sinc(k * d) * Math.cos(q), sinc(k * d) * Math.sin(q));
}

describe('地図の座標', () => {
  it('位置から形へ戻せる', () => {
    grid(10, (x, y) => {
      if (y <= -0.97) return;
      const p = placeAt(...pos({ x, y }));
      expect(p.x).toBeCloseTo(x, 6);
      expect(p.y).toBeCloseTo(y, 6);
    });
  });
  it('地図の外と下の端は、中の形に寄せる', () => {
    expect(placeAt(-500, -500)).toEqual({ x: 0, y: 1 });
    expect(placeAt(2000, 0)).toEqual({ x: 1, y: 1 });
    expect(placeAt(0, 9999)).toEqual({ x: 1, y: -1 });
  });
  it('名前のある形の近くを押すと、その形になる', () => {
    const [x, y] = pos({ x: 1, y: 1 });
    expect(pickPlace(x - 6, y + 6)).toEqual({ x: 1, y: 1 });
  });
});

describe('形と名前', () => {
  it('名前のある波形は、その名前で呼ぶ', () => {
    for (const p of PRESETS) expect(nameOf(presetOf(p.k))).toBe(p.name);
  });
  it('ほかの形は、場所から名前を決める', () => {
    expect(nameOf(at(0, 1))).toBe('パルス波 5 %');
    expect(nameOf(at(1, -0.5))).toBe('角の丸い三角波');
    expect(nameOf(at(0, -0.5))).toBe('角の丸いのこぎり波');
    expect(nameOf(at(0.5, 0.5))).toBe('中間の形');
    expect(nameOf(at(0.5, 0.5, 4))).toBe('階段状の形');
    expect(nameOf(at(1, 0, 5))).toBe('階段状の三角波');
    expect(nameOf(at(1, 1, 5))).toBe('矩形波');
  });
  it('正弦波は横の位置によらない', () => {
    expect(sameForm(at(0, -1), at(1, -1))).toBe(true);
    expect(sameForm(at(0, 0), at(1, 0))).toBe(false);
  });
});

describe('波形と倍音', () => {
  it('どの形も −1〜1 に収まり、段の数だけの値になる', () => {
    grid(4, (x, y) => {
      for (const steps of [0, 2, 5, 16]) {
        const v = shapeOf(at(x, y, steps), 1024);
        expect(Math.max(...v.map(Math.abs))).toBeLessThanOrEqual(1.000001);
        if (steps) expect(new Set(v.map((s) => Math.round(s * 1e4))).size).toBeLessThanOrEqual(steps);
      }
    });
  });
  it.each([
    ['saw', 1, 0, 0],
    ['tri', 0.5, 0, 0.5],
    ['trap', 0.25, 0.25, 0.25],
    ['square', 0, 0.5, 0],
    ['p25', 0, 0.25, 0],
  ])('%s の倍音は、動作原理の式と合う', (k, r, h, d) => {
    const w = waveOf(presetOf(k), 220).h,
      a1 = harmonic(r, h, d, 1);
    for (let n = 1; n <= 20; n++) expect(w[n]).toBeCloseTo(harmonic(r, h, d, n) / a1, 2);
  });
  it('鳴らす波形はフルスケールを超えず、大きさがそろう', () => {
    for (const { ref } of PARTS)
      for (const p of PRESETS) {
        const { h, table } = waveOf(p, ref),
          peak = Math.max(...table.mips.map((m) => m.reduce((a, v) => Math.max(a, Math.abs(v)), 0)));
        expect(peak * table.g).toBeLessThan(1);
        /* 上限に当たらなければ、A 特性の実効値が 0.08 になる */
        if (table.g >= 0.66) continue;
        const first = shapeOf(p).reduce((a, v, i, y) => a + v * Math.cos((2 * Math.PI * i) / y.length), 0),
          other = shapeOf(p).reduce((a, v, i, y) => a + v * Math.sin((2 * Math.PI * i) / y.length), 0),
          a1 = (2 * Math.hypot(first, other)) / 4096;
        let power = 0;
        for (let k = 1; k <= 512 && k * ref < 18000; k++) power += (a1 * h[k] * aWeight(k * ref)) ** 2 / 2;
        expect(table.g * Math.sqrt(power)).toBeCloseTo(0.08, 4);
      }
  });
  it('A 特性は 1 kHz で 1、100 Hz で −19.1 dB', () => {
    expect(aWeight(1000)).toBeCloseTo(1, 2);
    expect(20 * Math.log10(aWeight(100))).toBeCloseTo(-19.1, 1);
  });
});

describe('地形', () => {
  it('明るさは正弦波が最も低く、細いパルス波が高い', () => {
    const b = (k: string): number => brightness(presetOf(k));
    expect(b('sine')).toBeCloseTo(0, 3);
    expect(b('tri')).toBeLessThan(b('square'));
    expect(b('square')).toBeLessThan(b('p12'));
    expect(brightness(at(0, 1))).toBeGreaterThan(b('p12'));
  });
  it('標高は 0〜1 に収まる', () => {
    for (const steps of [0, 4]) {
      const f = elevation(steps);
      for (const { x, y } of NODES) {
        expect(f(x, y)).toBeGreaterThanOrEqual(0);
        expect(f(x, y)).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('曲', () => {
  it('どのパートにも音符があり、16 小節に収まる', () => {
    expect(SONGS.map((s) => s.notes.length)).toEqual([188, 246]);
    for (const { notes } of SONGS)
      for (const [c] of PARTS.entries()) {
        const part = notes.filter((n) => n.c === c);
        expect(part.length).toBeGreaterThan(20);
        expect(Math.min(...part.map((n) => n.t))).toBeLessThan(4);
        expect(Math.max(...part.map((n) => n.t + n.d))).toBeLessThanOrEqual(LENGTH);
      }
  });
  it('音符は始まりの順に並ぶ', () => {
    for (const { notes } of SONGS) expect(notes.every((n, i) => !i || notes[i - 1].t <= n.t)).toBe(true);
  });
  it('順に替える波形は、曲の長さでひと回りする', () => {
    expect(CYCLE.length * 4).toBe(LENGTH);
  });
});

describe('パートの波形', () => {
  it('保存した値を読み、読み取れない値は既定にする', () => {
    const ok = { x: 0.2, y: -0.4, steps: 6, cyc: true };
    expect(restore([ok], 0)).toEqual(ok);
    for (const bad of [undefined, null, 'x', [], [null], [{ ...ok, x: 2 }], [{ ...ok, steps: 1 }], [{ ...ok, y: NaN }]])
      expect(restore(bad, 0)).toEqual({ ...presetOf(PARTS[0].init), cyc: false });
  });
  it('選んだ形へ近づいて、ちょうど着く', () => {
    const p = { to: at(0, 0), now: at(1, 1), wave: waveOf(at(1, 1), 220), cyc: false };
    let n = 0;
    while (approach(p, 1 / 60) && n < 200) n++;
    expect(n).toBeLessThan(80);
    expect(p.now).toEqual(p.to);
  });
  it('パルス波の割合は 5〜50 %', () => {
    expect([dutyOf(0), dutyOf(1)]).toEqual([0.05, 0.5]);
  });
});
