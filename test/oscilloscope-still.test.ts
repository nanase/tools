import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type AudioIn, NB } from '../src/lib/audio-input/capture';
import { findTrig } from '../src/lib/audio-input/trigger';
import { AnalogView, type Scene } from '../src/tools/oscilloscope/analog';
import type { BeamOpt } from '../src/tools/oscilloscope/beam';

/** 描いた点（b は CH2 の線） */
const pts = vi.hoisted(() => [] as { x: number; y: number; b: boolean }[]);
vi.mock('../src/tools/oscilloscope/beam', () => ({
  Beam: class {
    resize = () => false;
    clear = () => {
      pts.length = 0;
    };
    draw() {}
    move = (x: number, y: number) => pts.push({ x, y, b: false });
    line = (x: number, y: number, _dt: number, _age: number, b: boolean) => pts.push({ x, y, b });
  },
}));
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
  },
);
vi.stubGlobal('devicePixelRatio', 1);
beforeEach(() => {
  pts.length = 0;
});

const tone = (n: number, fs: number, f = 110) =>
  Float32Array.from({ length: n }, (_, i) => 0.5 * Math.sin((2 * Math.PI * f * i) / fs));
const buf = (x: Float32Array, fs: number) =>
  ({ length: x.length, sampleRate: fs, numberOfChannels: 1, getChannelData: () => x }) as unknown as AudioBuffer;
/** 止まっている入力 */
const input = (o: Partial<Record<'src' | 'art' | 'pos' | 'L' | 'R' | 'fs', unknown>>) =>
  ({
    src: 'file',
    art: null,
    pos: 0,
    L: new Float32Array(NB),
    R: new Float32Array(NB),
    fs: 48000,
    drain: () => null,
    ...o,
  }) as unknown as AudioIn;
const view = (a: AudioIn) => new AnalogView({ clientWidth: 0, clientHeight: 0 } as HTMLCanvasElement, a, {} as BeamOpt);
const scene = (o: Partial<Scene> & Pick<Scene, 'view'>): Scene => {
  const hd = o.hd ?? 200e-6;
  return {
    run: true,
    hd,
    pos: 0.1,
    ch1: true,
    ch2: true,
    xy: 'xy',
    xr: 1,
    y: (v) => 160 - v * 100,
    trig: (L, R, fs) => {
      const cnt = 10 * hd * fs,
        end = NB - 0.9 * cnt - 2,
        c = findTrig(L, 0, 'up', 0, 0.1 * cnt + 1, end);
      return { L, R, fs, c: c >= 0 ? c : end };
    },
    ...o,
  };
};

describe('止まっている絵の描き直し', () => {
  it('波形: 高い周波数の音と長い時間軸でも、表示窓の端から端まで両方のチャンネルを描く', () => {
    for (const fs of [48000, 96000, 192000]) {
      const v = view(input({ art: buf(tone(2 * fs, fs), fs), pos: 1.5 }));
      v.newInput();
      const w = v.frame(0, false, null, scene({ view: 'yt', hd: 50e-3 }));
      expect(w?.fs).toBeLessThanOrEqual(50000);
      /* 1 回の描画で持てる点は 60000 まで（beam.ts の MAX） */
      expect(pts.length).toBeLessThan(60000);
      const two = pts.filter((p) => p.b).map((p) => p.x);
      expect(Math.min(...two.slice(0, 5))).toBeLessThan(1);
      expect(two[two.length - 1]).toBeGreaterThanOrEqual(400);
      /* トリガの位置（左から 10 %）で 0 を横切る */
      const at = pts.find((p) => p.x >= 40);
      expect(Math.abs((at?.y ?? 0) - 160)).toBeLessThan(2);
    }
  });
  it('リサジュー: トリガがかからず波形がなくても、直近の音で描く。RUN を切っていれば残した波形で描く', () => {
    const x = tone(NB, 48000),
      v = view(input({ src: 'mic', L: x, R: x }));
    v.frame(0, false, null, scene({ view: 'xy' }));
    expect(pts.length).toBeGreaterThan(1000);
    v.redraw();
    v.frame(16, false, null, scene({ view: 'xy', run: false }));
    expect(pts).toHaveLength(0);
  });
  it('リサジュー: 音がまだ来ていなければ、何も描かない', () => {
    view(input({ src: 'mic' })).frame(0, false, null, scene({ view: 'xy' }));
    expect(pts).toHaveLength(0);
  });
  it('入力が変わったら、前の入力の位置を使わない', () => {
    const fs = 48000,
      a = { ...input({ art: buf(tone(fs, fs), fs), pos: 0.9 }) } as AudioIn & { pos: number; art: AudioBuffer },
      v = view(a);
    v.newInput();
    /* 0.5 秒までが L だけ正、後が負の音 */
    const next = Float32Array.from({ length: fs }, (_, i) => (i < fs / 2 ? 0.5 : -0.5));
    Object.assign(a, { art: buf(next, fs), pos: 0 });
    v.newInput();
    v.frame(0, false, null, scene({ view: 'xy', run: false }));
    expect(pts[pts.length - 1].x).toBeCloseTo(240, 1);
  });
});
