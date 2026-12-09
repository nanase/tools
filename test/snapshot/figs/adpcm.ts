import { makeSource, type SrcName } from '../../../src/lib/audio/test-source';
import { quantize } from '../../../src/lib/dsp/quantize';
import { restore, sample } from '../../../src/lib/dsp/resample';
import { readCols } from '../../../src/lib/gfx/wave-canvas';
import { type AdpSet, encode, marks } from '../../../src/tools/adpcm/adpcm';
import { drawGap, drawWhole, drawZoom, WHOLE_L, WHOLE_R } from '../../../src/tools/adpcm/fig';
import type { Out } from '../../../src/tools/adpcm/worker';
import { canvas, type Scenes } from '../support';

const F = 44100;

/** worker.ts と同じ手順で、1 チャンネルの結果を作る（音源は 0.4 秒だけ） */
function result(src: SrcName, fs: number, set: AdpSet, f = 440, lv = -3): Out {
  const g = 10 ** (lv / 20),
    x = Float32Array.from(makeSource(src, f, F, 0.4)[0], (v) => v * g),
    s = sample(x, F, fs, true),
    so = restore(s, F, fs, x.length, 'smooth'),
    a = encode(s, set),
    q = quantize(s, set.bits),
    o = restore(a.y, F, fs, x.length, 'smooth'),
    po = restore(q.y, F, fs, x.length, 'smooth');
  return {
    id: 1,
    F,
    fs,
    bits: set.bits,
    x: [x],
    po: [po],
    yo: [o],
    df: [Float32Array.from(o, (v, n) => v - so[n])],
    so,
    ss: Float32Array.from(s),
    y: Float32Array.from(a.y),
    p: Float32Array.from(a.p),
    st: Float32Array.from(a.st),
    e: Float32Array.from(a.e),
    qe: Float32Array.from(q.e),
    snrQ: q.snr,
    snrA: a.snr,
    marks: marks(s, a.e, fs),
  };
}

/** 全体・拡大・段階の間隔の 3 つの図を、2 つの窓の位置で描く */
function draw(r: Out, ms = 10) {
  const dur = r.ss.length / r.fs,
    ws = [0.02, dur * 0.6].map((t) => ({ t, ms }));
  for (const w of ws) {
    drawWhole(canvas(640, 120), r, w);
    drawZoom(canvas(640, 200), r, w);
    drawGap(canvas(640, 90), r, w);
  }
  return { n: r.ss.length, snrQ: r.snrQ, snrA: r.snrA, marks: r.marks, wholeL: [WHOLE_L, WHOLE_R] };
}

/** ビット数・予測・適応・標本化周波数・音源を変えて描く */
export default (): Scenes => {
  readCols(document.documentElement as unknown as Element);
  const base: AdpSet = { bits: 4, pred: true, adapt: true, fix: 337 };
  return {
    mix4: () => draw(result('mix', 8000, base)),
    bits2: () => draw(result('mix', 8000, { ...base, bits: 2 })),
    bits3: () => draw(result('sine', 8000, { ...base, bits: 3 }, 1000)),
    bits5: () => draw(result('saw', 16000, { ...base, bits: 5 }, 300)),
    nopred: () => draw(result('mix', 8000, { ...base, pred: false })),
    fixed: () => draw(result('sweep', 8000, { ...base, adapt: false, fix: 1060 })),
    plain: () => draw(result('decay', 8000, { ...base, pred: false, adapt: false, fix: 337 }), 40),
  };
};
