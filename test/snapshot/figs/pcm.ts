import { makeSource, type SrcName } from '../../../src/lib/audio/test-source';
import { type Law, quantize } from '../../../src/lib/dsp/quantize';
import { type Rc, restore, sample } from '../../../src/lib/dsp/resample';
import { COL, drawOverview, readAt, readCols, trigger } from '../../../src/lib/gfx/wave-canvas';
import { bitStr, drawScope, drawSpec, levelList } from '../../../src/tools/pcm/fig';
import { specAt } from '../../../src/tools/pcm/pcm';
import { canvas, type Scenes } from '../support';

const F = 44100,
  WIN = 5,
  M = 4096;

interface Set {
  src: SrcName;
  f?: number;
  lv?: number;
  fs: number;
  bits: number;
  law?: Law;
  dith?: boolean;
  aa?: boolean;
  rc?: Rc;
}

/** worker.ts と同じ手順で、標本化と量子化の結果を作る（音源は 0.3 秒だけ） */
function run(s: Set) {
  const { src, f = 440, lv = -3, fs, bits, law = 'lin', dith = false, aa = true, rc = 'smooth' } = s,
    g = 10 ** (lv / 20),
    x = Float32Array.from(makeSource(src, f, F, 0.3)[0], (v) => v * g),
    ss = sample(x, F, fs, aa),
    so = restore(ss, F, fs, x.length, rc),
    qq = quantize(x, bits, law, dith),
    N = law === 'lin' ? bits : 8;
  return { x, ss: Float32Array.from(ss), so, qy: Float32Array.from(qq.y), qe: Float32Array.from(qq.e), N, fs, law, rc };
}

/** ページ下の 4 つの図（標本化の波形・量子化の波形・2 つのスペクトル）と全体の波形を描く */
function draw(s: Set) {
  const r = run(s),
    t = trigger(r.x, F, 0.05),
    stair = r.fs >= F || r.rc === 'stair',
    c0 = 0.1 * F,
    bin = F / M,
    sx = specAt(r.x, c0, M);
  drawScope(canvas(640, 150), { F, fs: r.fs, t, ms: WIN, x: r.x, s: r.ss, ...(stair ? { stair: r.ss } : { o: r.so }) });
  drawScope(canvas(640, 190), { F, fs: F, t, ms: WIN, x: r.x, stair: r.qy, bits: r.N, law: r.law, e: r.qe });
  drawSpec(canvas(640, 150), F, r.fs / 2, [
    { sp: specAt(r.so, c0, M), bin, col: COL.ch1, lw: 1.2, fill: true },
    { sp: sx, bin, col: COL.ch2, lw: 1 },
  ]);
  drawSpec(canvas(640, 150), F, null, [
    { sp: specAt(r.qy, c0, M), bin, col: COL.ch1, lw: 1.2, fill: true },
    { sp: specAt(r.qe, c0, M), bin, col: COL.err, lw: 1 },
    { sp: sx, bin, col: COL.ch2, lw: 1 },
  ]);
  drawOverview(canvas(640, 60), r.x, COL.ink3);
  return { t };
}

/** 標本化周波数・ビット数・G.711・ディザ・折り返し・階段を変えて、波形とスペクトルを描く */
export default (): Scenes => {
  readCols(document.documentElement as unknown as Element);
  return {
    mix: () => draw({ src: 'mix', fs: 8000, bits: 4 }),
    sine: () => draw({ src: 'sine', f: 1000, fs: 8000, bits: 3 }),
    stair: () => draw({ src: 'saw', f: 300, fs: 4000, bits: 5, rc: 'stair' }),
    alias: () => draw({ src: 'sweep', fs: 8000, bits: 8, aa: false }),
    dither: () => draw({ src: 'decay', fs: 22050, bits: 3, dith: true }),
    mu: () => draw({ src: 'sine', f: 440, lv: -20, fs: 8000, bits: 8, law: 'mu' }),
    a: () => draw({ src: 'sine', f: 440, lv: -20, fs: 8000, bits: 8, law: 'a' }),
    full: () => draw({ src: 'sine', f: 440, fs: 44100, bits: 16 }),
    utils: () => {
      const x = Float32Array.from({ length: 200 }, (_, i) => Math.sin(i / 7));
      return {
        lin1: levelList(1, 'lin'),
        lin3: levelList(3, 'lin'),
        lin16: levelList(16, 'lin'),
        mu: levelList(8, 'mu')?.slice(0, 5),
        a: levelList(8, 'a')?.slice(-5),
        bits: [bitStr(5, 4), bitStr(-3, 4), bitStr(0, 8)],
        trig: trigger(x, 4000, 0.01),
        read: [readAt(x, 4000, 0.0123), readAt(x, 4000, 0.0501)],
      };
    },
  };
};
