import type { Setting, WaveId } from '../../../src/tools/oversampling/dsp';
import { drawSpec, drawWave, fAtX, readCols } from '../../../src/tools/oversampling/fig';
import type { Stage } from '../../../src/tools/oversampling/params';
import { canvas, type Scenes } from '../support';

const STAGES: Stage[] = ['gen', 'flt', 'out'];

/** 波形・倍率・ローパスフィルタ・基本周波数ごとに、スペクトル（広い図と狭い図）と 3 工程の波形を描く */
export default (): Scenes => {
  readCols(document.documentElement);
  const scene =
    (s: Setting, w = 700, h = 380, dragged = false) =>
    () => {
      drawSpec(canvas(w, h), s, dragged);
      for (const st of STAGES) drawWave(canvas(w, 260), s, st);
      return { f: Math.round(fAtX(w / 2, w, h)) };
    };
  const set = (wave: WaveId, f0: number, n: number, lpf: boolean): Setting => ({ wave, f0, n, lpf });
  return {
    'sine-n1': scene(set('sine', 1760, 1, false)),
    'saw-n4-nolpf': scene(set('saw', 5000, 4, false)),
    'saw-n4-lpf-dragged': scene(set('saw', 5000, 4, true), 700, 380, true),
    'square-n8-lpf': scene(set('square', 1760, 8, true)),
    'tri-n2-lpf': scene(set('tri', 440, 2, true)),
    'pulse-n16-lpf': scene(set('pulse', 12000, 16, true)),
    'clip-n4-nolpf': scene(set('clip', 440, 4, false)),
    'saw-n4-narrow': scene(set('saw', 12000, 4, true), 400, 320),
  };
};
