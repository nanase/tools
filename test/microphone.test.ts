import { describe, expect, it } from 'vitest';
import { fftArrays } from '../src/lib/dsp/fft';
import { STEPS } from '../src/tools/microphone/how';
import { bendOf, KINDS, kind, level, taps } from '../src/tools/microphone/kinds';
import { identity } from '../src/tools/microphone/matrix';
import { MicWave } from '../src/tools/microphone/mic-wave';
import { MAKE } from '../src/tools/microphone/mics';
import { gainAt, loud, mixOf, PAT, PATS, path, ROOM, reach, W0 } from '../src/tools/microphone/pickup';
import { person, speaker } from '../src/tools/microphone/room-parts';
import type { Sound } from '../src/tools/microphone/sound';

const FS = 48000,
  TAU = 2 * Math.PI;
const most = (a: ArrayLike<number>): number => Array.from(a).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const db = (v: number): number => 20 * Math.log10(v);

describe('種類ごとの特性', () => {
  it('周波数の順に並び、1 kHz を 0 dB とする', () => {
    for (const { id, curve } of KINDS) {
      expect(curve[0][0], id).toBe(20);
      expect(curve[curve.length - 1][0], id).toBe(20000);
      for (let i = 1; i < curve.length; i++) expect(curve[i][0], id).toBeGreaterThan(curve[i - 1][0]);
      expect(level(curve, 1000), id).toBeCloseTo(0, 9);
    }
  });
  it('点の間は対数の周波数で直線になり、範囲の外では端の値を返す', () => {
    const c = [
      [100, 0],
      [400, 12],
    ] as const;
    expect(level(c, 200)).toBeCloseTo(6, 9);
    expect(level(c, 10)).toBe(0);
    expect(level(c, 9000)).toBe(12);
  });
  it('音に掛ける応答が、特性の値と合う', () => {
    for (const { id, curve } of KINDS) {
      const n = 2048,
        re = Float64Array.from(taps(curve, FS, n)),
        im = new Float64Array(n);
      expect(Math.abs(re[0]), id).toBeLessThan(1e-9);
      fftArrays(re, im);
      for (const f of [1000, 3000, 8000]) {
        const k = Math.round((f * n) / FS),
          want = level(curve, (k * FS) / n);
        if (want > -30) expect(Math.abs(db(Math.hypot(re[k], im[k])) - want), `${id} ${f}`).toBeLessThan(0.7);
      }
    }
  });
  it('昔の電話機は、300 Hz より下と 4 kHz より上がほとんど入らない', () => {
    const { curve } = kind('car');
    expect(level(curve, 150)).toBeLessThan(-20);
    expect(level(curve, 5000)).toBeLessThan(-20);
  });
  it('カーボン型は、押されたときのほうが電流の変わり方が大きい', () => {
    expect(bendOf(0)).toBe(0);
    expect(bendOf(0.8)).toBeGreaterThan(-bendOf(-0.8));
    for (let x = -3; x < 3; x += 0.05) expect(bendOf(x + 0.05)).toBeGreaterThan(bendOf(x));
  });
});

describe('音の位置', () => {
  it('指向性ごとに、横と後ろの感度が決まる', () => {
    const far = (p: keyof typeof PATS, cos: number): number => gainAt(PATS[p], 100, cos, 1000);
    for (const [id] of PAT) expect(far(id, 1), id).toBeCloseTo(0, 1);
    expect(far('omni', -1)).toBeCloseTo(0, 6);
    expect(far('card', 0)).toBeCloseTo(-6.02, 1);
    expect(far('card', -1)).toBeLessThan(-35);
    expect(far('eight', 0)).toBeLessThan(-50);
    expect(far('eight', -1)).toBeCloseTo(0, 1);
  });
  it('近づくほど低い音が大きくなる。無指向性では変わらない', () => {
    const lift = (p: keyof typeof PATS, r: number): number => gainAt(PATS[p], r, 1, 100) - gainAt(PATS[p], r, 1, 5000);
    expect(lift('omni', 0.05)).toBeCloseTo(0, 6);
    expect(lift('card', 0.05)).toBeGreaterThan(10);
    expect(lift('card', 0.05)).toBeGreaterThan(lift('card', 0.3));
    expect(lift('eight', 0.05)).toBeGreaterThan(lift('card', 0.05));
    expect(lift('card', 2)).toBeLessThan(0.5);
  });
  it('音に掛ける倍率と低域通過が、グラフの式と同じ感度になる', () => {
    for (const [id] of PAT)
      for (const cos of [1, 0.6, -0.4]) {
        const p = path(PATS[id], { r: 0.2, cos }),
          w = TAU * 120,
          /* near は 1 次の低域通過 1/(1 + jω/W0) を通る */
          q = 1 + (w / W0) ** 2,
          re = p.direct + p.near / q,
          im = (-p.near * (w / W0)) / q;
        expect(db(Math.hypot(re, im) * 0.215), `${id} ${cos}`).toBeCloseTo(gainAt(PATS[id], 0.2, cos, 120), 6);
      }
  });
  it('直接届く音と響きの大きさは、無指向性なら臨界距離で等しくなる', () => {
    expect(reach).toBeCloseTo(0.057 * Math.sqrt(ROOM.v / ROOM.t), 9);
    const at = (p: keyof typeof PATS): number => mixOf(PATS[p], { r: reach - 0.015, cos: 1 }, null).hall;
    expect(at('omni')).toBeCloseTo(0, 6);
    /* 単一指向性と双指向性は、響きを拾う量が 1/3（−4.8 dB）になる */
    expect(at('card')).toBeCloseTo(-4.77, 1);
    expect(at('eight')).toBeCloseTo(-4.77, 1);
  });
  it('スピーカへ背を向けると、単一指向性ではスピーカの音が小さくなる', () => {
    const v = { r: 0.3, cos: 1 },
      at = (p: keyof typeof PATS, cos: number): number => mixOf(PATS[p], v, { r: 1.5, cos }).noiseDb ?? 0;
    expect(at('card', -1)).toBeLessThan(at('card', 1) - 25);
    expect(at('omni', -1)).toBeCloseTo(at('omni', 1), 6);
    expect(mixOf(PATS.card, v, null).noiseDb).toBeNull();
  });
  it('どの置き方でも、録れる音の大きさがそろう', () => {
    for (const [id] of PAT)
      for (const r of [0.05, 0.3, 2])
        for (const cos of [-1, 0, 1]) {
          const m = mixOf(PATS[id], { r, cos }, { r: 1, cos: -cos });
          expect(
            Object.values(m)
              .flatMap((x) => (typeof x === 'number' ? [x] : Object.values(x)))
              .every(Number.isFinite),
          ).toBe(true);
          expect(m.gain * Math.hypot(loud(m.voice), loud(m.noise), m.voice.far, m.noise.far)).toBeCloseTo(1, 6);
        }
  });
});

describe('図の波形', () => {
  /** 鳴っていないか、800 Hz の音が鳴っている音源 */
  const source = (live: boolean): Sound => {
    const data = Float32Array.from({ length: FS }, (_, i) => 0.5 * Math.sin((TAU * 800 * i) / FS));
    return { live, rate: FS, playing: live ? { id: 'voice', data, rate: FS, pos: 0.7 } : null } as unknown as Sound;
  };
  const late = Array.from({ length: 200 }, (_, i) => i * 2e-5);
  it('鳴らしていなければ、選んだ周波数の正弦波を特性の大きさで描く', () => {
    for (const { id, curve } of KINDS) {
      if (id === 'car') continue;
      const w = new MicWave(source(false), () => 5000, id);
      w.step(0.1);
      expect(w.live).toBe(false);
      expect(most(late.map((t) => w.air(t).p)), id).toBeCloseTo(1, 1);
      expect(most(late.map((t) => w.volt(t))), id).toBeCloseTo(Math.min(1.7, 10 ** (level(curve, 5000) / 20)), 1);
    }
  });
  it('鳴っている音を切り出し、膜に届く音と電圧の時刻がそろう', () => {
    const w = new MicWave(source(true), () => 1000, 'con');
    w.step(0.1);
    expect(w.live).toBe(true);
    /* コンデンサ型は 800 Hz で平らなので、2 本の波が重なる */
    for (const t of late) expect(Math.abs(w.volt(t) - w.air(t).p)).toBeLessThan(0.15);
    w.setMic('car');
    expect(w.live).toBe(false);
  });
  it('曲を替えたら切り出し直す。動きを減らす設定では、最初の切り出しのまま止まる', () => {
    const s = source(true),
      w = new MicWave(s, () => 1000, 'con');
    w.step(0.1, true);
    const first = w.piece;
    expect(first).not.toBeNull();
    w.step(0.1, true);
    expect(w.piece).toBe(first);
    (s.playing as { id: string }).id = 'jazz';
    w.step(0.1, true);
    expect(w.piece).not.toBe(first);
  });
  it('立体図へ渡す正弦波の位相が、膜に届く音と合う', () => {
    const w = new MicWave(source(false), () => 15000, 'con');
    w.step(0.37);
    const { phase, hz } = w.pure ?? { phase: Number.NaN, hz: 0 };
    for (const t of late) expect(Math.sin(TAU * (phase - hz * t))).toBeCloseTo(w.air(t).p, 9);
  });
});

describe('立体の形', () => {
  it('どの部品も、頂点が有限の数で、法線の長さが 1 になる', () => {
    for (const items of [...KINDS.map(({ id }) => MAKE[id]().items), person(), speaker()]) {
      expect(items.length).toBeGreaterThan(3);
      for (const { shape } of items) {
        const { data } = shape;
        expect(data.length % 18).toBe(0);
        expect(data.every(Number.isFinite)).toBe(true);
        for (let i = 0; i < data.length; i += 6 * 41)
          expect(Math.hypot(data[i + 3], data[i + 4], data[i + 5])).toBeCloseTo(1, 4);
      }
    }
  });
  it('手前へ写す部品は、切り口より手前にはみ出さない', () => {
    for (const { id } of KINDS)
      for (const { shape, at = identity(), solo } of MAKE[id]().items) {
        if (solo) continue;
        const { data } = shape;
        let low = 0;
        for (let i = 0; i < data.length; i += 6)
          low = Math.min(low, at[1] * data[i] + at[5] * data[i + 1] + at[9] * data[i + 2] + at[13]);
        expect(low, id).toBeGreaterThan(-0.03);
      }
  });
  it('部品の名前が種類の中で重ならない', () => {
    for (const { id } of KINDS) {
      const names = MAKE[id]().tags.map((t) => t.k);
      expect(names.length, id).toBeGreaterThanOrEqual(3);
      expect(new Set(names).size, id).toBe(names.length);
    }
  });
});

describe('しくみ', () => {
  it('6 工程で、本文は 2 文までに収まる', () => {
    expect(STEPS).toHaveLength(6);
    for (const { p, h } of STEPS) expect(String(p).match(/。/g)?.length, h).toBeLessThanOrEqual(2);
  });
});
