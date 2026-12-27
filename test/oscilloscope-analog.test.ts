import { afterEach, describe, expect, it, vi } from 'vitest';
import { fileRate } from '../src/lib/audio-input/file-rate';
import { feedXy, feedYt, fineness } from '../src/tools/oscilloscope/analog';
import { song } from '../src/tools/oscilloscope/song';
import { rgb, tintColors } from '../src/tools/oscilloscope/tint';
import { PAD, upsample } from '../src/tools/oscilloscope/upsample';

afterEach(() => vi.unstubAllGlobals());

/** AudioBuffer の代わり */
class FakeBuffer {
  readonly length: number;
  readonly sampleRate: number;
  readonly numberOfChannels = 2;
  private readonly ch: Float32Array[];
  constructor(o: { length: number; sampleRate: number }) {
    this.length = o.length;
    this.sampleRate = o.sampleRate;
    this.ch = [new Float32Array(o.length), new Float32Array(o.length)];
  }
  get duration(): number {
    return this.length / this.sampleRate;
  }
  getChannelData(c: number): Float32Array {
    return this.ch[c];
  }
}

const ascii = (v: DataView, at: number, s: string) => {
  for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i));
};

describe('ファイルの標本化周波数', () => {
  /** fmt の前に、別のかたまり（長さ junk）を挟んだ WAV の先頭 */
  const wav = (fs: number, junk = 0) => {
    const at = junk ? 20 + junk + (junk % 2) : 12,
      v = new DataView(new ArrayBuffer(at + 32));
    ascii(v, 0, 'RIFF');
    ascii(v, 8, 'WAVE');
    if (junk) {
      ascii(v, 12, 'JUNK');
      v.setUint32(16, junk, true);
    }
    ascii(v, at, 'fmt ');
    v.setUint32(at + 4, 16, true);
    v.setUint32(at + 12, fs, true);
    return v.buffer as ArrayBuffer;
  };
  it('WAV は fmt から読む。前に別のかたまりがあってもよい', () => {
    expect(fileRate(wav(192000))).toBe(192000);
    expect(fileRate(wav(96000, 28))).toBe(96000);
    expect(fileRate(wav(44100, 27))).toBe(44100);
  });
  it('FLAC は STREAMINFO の 20 ビットから読む', () => {
    const v = new DataView(new ArrayBuffer(42));
    ascii(v, 0, 'fLaC');
    v.setUint32(18, (96000 << 12) >>> 0);
    expect(fileRate(v.buffer as ArrayBuffer)).toBe(96000);
  });
  it('ほかの形式と途中で切れたファイルは 0', () => {
    expect(fileRate(new ArrayBuffer(0))).toBe(0);
    expect(fileRate(new ArrayBuffer(64))).toBe(0);
    expect(fileRate(wav(48000).slice(0, 14))).toBe(0);
  });
});

describe('サンプルの間の補間', () => {
  const src = (f: (i: number) => number, n: number) =>
    Float32Array.from({ length: n + 2 * PAD + 1 }, (_, i) => f(i - PAD));
  it('元のサンプルを通り、間は元の正弦波に乗る', () => {
    const f = (t: number) => Math.sin(0.6 * t + 0.3),
      o = upsample(src(f, 50), 50, 4);
    expect(o).toHaveLength(201);
    for (let i = 0; i <= 200; i++) expect(Math.abs(o[i] - f(i / 4))).toBeLessThan(0.005);
    expect(o[80]).toBeCloseTo(f(20), 5);
  });
  it('直流の大きさを変えない。1 倍なら切り出すだけ', () => {
    for (const v of upsample(
      src(() => 0.5, 10),
      10,
      4,
    ))
      expect(v).toBeCloseTo(0.5, 6);
    expect([
      ...upsample(
        src((i) => i, 3),
        3,
        1,
      ),
    ]).toEqual([0, 1, 2, 3]);
  });
});

describe('線の並び', () => {
  const pen = () => {
    const p: { x: number; y: number; dt: number; age: number; b: boolean }[] = [];
    return {
      p,
      move: (x: number, y: number) => p.push({ x, y, dt: 0, age: 0, b: false }),
      line: (x: number, y: number, dt: number, age: number, b: boolean) => p.push({ x, y, dt, age, b }),
    };
  };
  it('リサジュー: L が横、R が縦（上が正）。続けて渡した 2 回の線は同じ点でつながる', () => {
    const n = 40,
      all = (f: (i: number) => number, from: number) =>
        Float32Array.from({ length: n + 2 * PAD + 1 }, (_, i) => f(from + i - PAD)),
      L = (i: number) => 0.5 * Math.cos(i / 8),
      R = (i: number) => 0.5 * Math.sin(i / 8),
      a = pen(),
      b = pen();
    feedXy(a, { L: all(L, 0), R: all(R, 0), n, fs: 48000 }, { xy: 'xy', xr: 1 });
    feedXy(b, { L: all(L, n), R: all(R, n), n, fs: 48000 }, { xy: 'xy', xr: 1 });
    expect(a.p[0].x).toBeCloseTo(240, 2);
    expect(a.p[0].y).toBeCloseTo(160, 2);
    expect(a.p[20].y).toBeLessThan(160);
    const end = a.p[a.p.length - 1];
    expect(end.x).toBeCloseTo(b.p[0].x, 4);
    expect(end.y).toBeCloseTo(b.p[0].y, 4);
    expect(end.age).toBe(0);
    /* かかった時間の合計は、渡したサンプルの長さ */
    expect(a.p.reduce((s, q) => s + q.dt, 0)).toBeCloseTo(n / 48000, 9);
  });
  it('M-S では、モノラルの音が縦の線になる', () => {
    const a = pen(),
      x = Float32Array.from({ length: 27 }, (_, i) => Math.sin(i));
    feedXy(a, { L: x, R: x, n: 10, fs: 192000 }, { xy: 'ms', xr: 1 });
    expect(a.p).toHaveLength(11);
    for (const q of a.p) expect(q.x).toBeCloseTo(160, 6);
  });
  it('波形: 出しているチャンネルだけを、合計の時間をそろえて描く', () => {
    const a = pen(),
      x = new Float32Array(1000);
    const o = { view: 'yt', run: true, hd: 1e-3, pos: 0.5, ch1: false, ch2: true, xy: 'xy', xr: 1 } as const;
    feedYt(
      a,
      { L: x, R: x, c: 500, fs: 48000 },
      { ...o, y: () => 99, trig: () => ({ L: x, R: x, c: 0, fs: 1 }) },
      0.02,
    );
    expect(a.p.slice(1).every((q) => q.b && q.y === 99)).toBe(true);
    expect(a.p.reduce((s, q) => s + q.dt, 0)).toBeCloseTo(0.02, 9);
    expect(a.p[0].x).toBeLessThanOrEqual(0);
    expect(a.p[a.p.length - 1].x).toBeGreaterThanOrEqual(400);
  });
  it('補間の倍率は、標本化周波数が高いほど小さい', () => {
    expect([44100, 48000, 96000, 192000].map(fineness)).toEqual([4, 4, 2, 1]);
  });
});

describe('線の色', () => {
  const dark = { screen: '#08090a', ch1: '#f2c230', ch2: '#52c4dd' },
    bright = { screen: '#f6f7f2', ch1: '#8a6a00', ch2: '#0f6f8a' };
  it('画面の明るさで、光の色とインクの色を替える', () => {
    const d = tintColors('green', dark),
      l = tintColors('green', bright);
    expect(d.light).toBe(false);
    expect(l.light).toBe(true);
    expect(d.trail[0]).not.toEqual(l.trail[0]);
  });
  it('CH の色は CH1 と CH2 を分け、2 層の蛍光体は瞬間の光と残光を分ける', () => {
    expect(tintColors('ch', dark).trail).toEqual([rgb(dark.ch1), rgb(dark.ch2)]);
    const p7 = tintColors('p7', dark);
    expect(p7.flash[0]).not.toEqual(p7.trail[0]);
  });
});

describe('サンプル曲', () => {
  it('4 つの場面のそれぞれで、最大を 0.7 にそろえる', () => {
    vi.stubGlobal('AudioBuffer', FakeBuffer);
    const b = song(9600),
      q = b.length / 4;
    expect(b.duration).toBe(16);
    for (let k = 0; k < 4; k++) {
      let pk = 0;
      for (const c of [0, 1])
        for (const v of b.getChannelData(c).subarray(k * q, (k + 1) * q)) pk = Math.max(pk, Math.abs(v));
      expect(pk).toBeCloseTo(0.7, 5);
    }
  });
});
