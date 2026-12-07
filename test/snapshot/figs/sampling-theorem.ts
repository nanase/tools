import { makeMusic } from '../../../src/lib/audio/sample-music';
import { drawSpec, drawWave, readCols } from '../../../src/tools/sampling-theorem/fig';
import { MUSIC_DUR, MUSIC_RATE, musicSpec, SPEC_N, setMusic } from '../../../src/tools/sampling-theorem/music';
import { judge, type Sig, type SrcId } from '../../../src/tools/sampling-theorem/signal';
import { fft, plan } from '../../../src/tools/spectrum/fft';
import { canvas, type Scenes } from '../support';

const P = plan(SPEC_N);
const fftIn = (re: Float64Array, im: Float64Array): void => {
  P.re.set(re);
  P.im.set(im);
  fft(P);
  re.set(P.re);
  im.set(P.im);
};

/** 入力の種類・周波数・標本化周波数・入力のローパスごとに、波形とスペクトルを描く。スイープと音楽は時刻 t も */
export default (): Scenes => {
  readCols(document.documentElement);
  const scene =
    (src: SrcId, f: number, fs: number, aa: boolean, o: { t?: number; w?: number; music?: boolean } = {}) =>
    () => {
      const t = o.t ?? 0,
        w = o.w ?? 700,
        sig: Sig = { src, f },
        J = judge(sig, fs, aa, t),
        music = src === 'pluck' || src === 'mix' || src === 'drums' || src === 'pad',
        view: Sig = src === 'sweep' ? { src: 'sine', f: J.main.f } : sig,
        mspec = music && o.music ? musicSpec(src, t, fftIn) : undefined;
      drawWave(canvas(w, 240), { sig: view, fs, aa, t0: music ? t : 0 }, src === 'sweep');
      drawSpec(canvas(w, 300), { sig, t, fs, aa, mspec });
      return { main: J.main.f, fa: J.fa, over: J.over.length, cut: J.cut.length };
    };
  return {
    'sine-ok': scene('sine', 1000, 8000, true),
    'sine-alias': scene('sine', 5000, 8000, false),
    'sine-near-fs': scene('sine', 7500, 8000, true),
    'square-3000': scene('square', 440, 3000, false),
    'saw-aa': scene('saw', 1000, 44100, true),
    'tri-low-fs': scene('tri', 2000, 1500, true),
    'chord-6000': scene('chord', 220, 6000, false),
    'sweep-t3': scene('sweep', 1000, 12000, false, { t: 3 }),
    'sine-narrow': scene('sine', 3000, 8000, false, { w: 380 }),
    'music-loading': scene('pluck', 1000, 8000, true, { t: 0.5 }),
    'music-pluck': () => {
      setMusic('pluck', makeMusic('pluck', MUSIC_RATE, MUSIC_DUR)[0]);
      return scene('pluck', 1000, 8000, true, { t: 0.5, music: true })();
    },
  };
};
