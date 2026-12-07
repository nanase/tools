/**
 * sampling-theorem の計算の固定。signal（入力の信号・成分・折り返し・判定・止めた図の復元・自動で下げる fs）・
 * music（音楽の入力の読み出しとスペクトル）・stream（流れのまま標本化と復元）。kernel は signal から通る。
 * 音楽の音源は決まった式と種付きの乱数で作った 4 秒の合成音（実際のサンプル音源ではない）。
 * audio（AudioContext）・worklet・music-worker（ワーカー）・fig・params・how・client は対象外
 */
import { mulberry32 } from '../../../src/lib/num/rng';
import {
  binHz,
  hasMusic,
  MUSIC_DUR,
  MUSIC_RATE,
  musicAt,
  musicSpec,
  SPEC_N,
  setMusic,
} from '../../../src/tools/sampling-theorem/music';
import {
  AMP,
  autoFs,
  type Comp,
  CYC,
  comps,
  copyName,
  FS_HI,
  FS_LO,
  fold,
  hasF,
  isMusic,
  judge,
  ker,
  L,
  reconAt,
  type Sig,
  type SrcId,
  SW0,
  SW1,
  SWD,
  samplesAt,
  source,
  swF,
} from '../../../src/tools/sampling-theorem/signal';
import { Stream, type StreamSet } from '../../../src/tools/sampling-theorem/stream';
import { fft, plan } from '../../../src/tools/spectrum/fft';
import { cleaned } from '../calc-util';
import type { Scenes } from '../support';

/** 成分の列は、周波数と振幅を別の列にして要約で固定する */
const split = (c: Comp[]) => ({ n: c.length, f: c.map((x) => x.f), a: c.map((x) => x.a) });

/** 入力の種類ごとの代表の信号 */
const SIGS: Sig[] = [
  { src: 'sine', f: 440 },
  { src: 'square', f: 300 },
  { src: 'saw', f: 300 },
  { src: 'tri', f: 300 },
  { src: 'chord', f: 220 },
  { src: 'sweep', f: 0 },
];
const sigName = (s: Sig): string => `${s.src} ${s.f}`;

/**
 * 音楽の音源（4 秒・44.1 kHz）の代わり。名前ごとに違う波形にする。
 * 場面どうしが独立になるよう、使う場面が自分で setMusic する。pad は設定せず「音源がない」の確認に使う
 */
function synth(kind: 'mix' | 'drums' | 'pluck'): Float32Array {
  const r = mulberry32(kind.length * 977),
    n = MUSIC_RATE * MUSIC_DUR,
    x = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / MUSIC_RATE,
      beat = t % 0.5;
    if (kind === 'drums') x[i] = (r() - 0.5) * Math.exp(-beat * 30) * 0.9;
    else if (kind === 'pluck')
      x[i] = [1, 2, 3].reduce((s, h) => s + Math.sin(2 * Math.PI * 330 * h * t) / h, 0) * Math.exp(-beat * 6) * 0.3;
    else x[i] = 0.4 * Math.sin(2 * Math.PI * 440 * t) + 0.2 * Math.sin(2 * Math.PI * 5000 * t) + (r() - 0.5) * 0.05;
  }
  return x;
}

/** 4096 点の FFT（client と同じ橋渡し） */
const P = plan(SPEC_N);
function fftIn(re: Float64Array, im: Float64Array): void {
  P.re.set(re);
  P.im.set(im);
  fft(P);
  re.set(P.re);
  im.set(P.im);
}

/** Stream を作り、n 標本を何回かに分けて描き出す */
function run(rate: number, set: StreamSet, chunks: number[], t0?: number) {
  const s = new Stream(rate, set),
    out: Float32Array[] = [],
    marks: { t: number; fs: number }[] = [];
  if (t0 !== undefined) s.reset(t0);
  for (const n of chunks) {
    const b = new Float32Array(n);
    s.render(b);
    out.push(b);
    marks.push({ t: s.t, fs: s.fs });
  }
  return { out, marks };
}

const scenes: Scenes = {
  /* signal */
  'signal/定数と判定': () => ({
    AMP,
    L,
    CYC,
    FS_HI,
    FS_LO,
    SW: [SWD, SW0, SW1],
    isMusic: (['sine', 'sweep', 'mix', 'drums', 'pluck', 'pad'] as SrcId[]).map((s) => isMusic(s)),
    hasF: (['sine', 'chord', 'sweep', 'mix'] as SrcId[]).map((s) => hasF(s)),
  }),
  'signal/ker': () =>
    [-17, -16, -15.5, -3.3, -1, -0.5, -0.001, 0, 0.001, 0.5, 1, 2.75, 15.99, 16, 40].map((d) => ker(d)),
  'signal/swF': () => [-3, 0, 1.3, 4, 7.99, 8, 12].map((t) => swF(t)),
  'signal/comps': () => [...SIGS, { src: 'mix', f: 0 } as Sig].map((s) => ({ n: sigName(s), c: split(comps(s, 2.5)) })),
  'signal/comps 高い周波数と上限': () => [
    split(comps({ src: 'square', f: 200 })),
    split(comps({ src: 'saw', f: 30000 })),
    split(comps({ src: 'tri', f: 100000 })),
  ],
  'signal/source ローパスなし': () =>
    Object.fromEntries(
      SIGS.map((s) => {
        const v = source(s);
        return [sigName(s), Array.from({ length: 10 }, (_, i) => v(i * 0.00037 + 0.1, Number.POSITIVE_INFINITY))];
      }),
    ),
  'signal/source ローパスあり': () =>
    Object.fromEntries(
      SIGS.map((s) => {
        const v = source(s);
        return [
          sigName(s),
          [250, 1000, 4000].map((fc) => Array.from({ length: 6 }, (_, i) => v(i * 0.00041 + 0.3, fc))),
        ];
      }),
    ),
  'signal/source 位相の境目': () => {
    const sq = source({ src: 'square', f: 100 }),
      saw = source({ src: 'saw', f: 100 }),
      tri = source({ src: 'tri', f: 100 }),
      inf = Number.POSITIVE_INFINITY;
    return [0, 0.0025, 0.005, 0.0075, 0.01, -0.0025].map((t) => ({
      t,
      sq: sq(t, inf),
      saw: saw(t, inf),
      tri: tri(t, inf),
    }));
  },
  'signal/source 音源がない音楽': () => ['pad'].map((src) => source({ src: src as SrcId, f: 0 })(0.3, 1000)),
  'signal/fold copyName': () =>
    [
      [100, 1000],
      [500, 1000],
      [600, 1000],
      [1000, 1000],
      [1700, 1000],
      [2400, 1000],
      [0, 1000],
      [5500, 1000],
    ].map(([f, fs]) => ({ f, fs, fold: fold(f, fs), name: copyName(f, fs) })),
  'signal/judge': () =>
    [
      [{ src: 'sine', f: 440 }, 8000, false],
      [{ src: 'sine', f: 5000 }, 8000, false],
      [{ src: 'sine', f: 5000 }, 8000, true],
      [{ src: 'square', f: 1000 }, 5000, false],
      [{ src: 'square', f: 1000 }, 5000, true],
      [{ src: 'chord', f: 400 }, 4000, false],
      [{ src: 'sweep', f: 0 }, 6000, false],
      [{ src: 'mix', f: 0 }, 6000, false],
    ].map(([sig, fs, aa]) => {
      const j = judge(sig as Sig, fs as number, aa as boolean, 5.5);
      return {
        sig: sigName(sig as Sig),
        fs,
        aa,
        main: j.main,
        fa: j.fa,
        spp: j.spp,
        c: j.c.length,
        over: split(j.over),
        cut: split(j.cut),
      };
    }),
  'signal/samplesAt': () => ({
    sine: samplesAt({ src: 'sine', f: 440 }, 4000, false, 0, 15),
    aa: samplesAt({ src: 'square', f: 300 }, 2000, true, -3, 20),
    plain: samplesAt({ src: 'square', f: 300 }, 2000, false, -3, 20),
    empty: samplesAt({ src: 'sine', f: 440 }, 4000, false, 5, 2),
  }),
  'signal/reconAt': () => {
    const ts = Float64Array.from({ length: 200 }, (_, i) => i / 20000 + 0.001);
    return {
      sine: reconAt({ src: 'sine', f: 440 }, 4000, false, ts),
      folded: reconAt({ src: 'sine', f: 3100 }, 4000, false, ts),
      saw: reconAt({ src: 'saw', f: 300 }, 3000, true, ts),
      none: reconAt({ src: 'sine', f: 440 }, 4000, false, []),
    };
  },
  'signal/autoFs': () => [-1, 0, 0.5, 0.6, 1, 3, 4.6, 8, 8.5, 8.6, 9, 10, 10.6, 25].map((t) => ({ t, fs: autoFs(t) })),

  /* music */
  'music/定数と音源の有無': () => {
    setMusic('mix', synth('mix'));
    return {
      MUSIC_RATE,
      MUSIC_DUR,
      SPEC_N,
      mix: hasMusic('mix'),
      pad: hasMusic('pad'),
      bins: [0, 1, 100, 2048].map(binHz),
    };
  },
  'music/musicAt': () => {
    for (const k of ['mix', 'drums', 'pluck'] as const) setMusic(k, synth(k));
    const inf = Number.POSITIVE_INFINITY;
    return {
      free: ['mix', 'drums', 'pluck'].map((k) =>
        [0, 0.0001, 0.37, 1.999, 4, 4.1, -0.3].map((t) => musicAt(k as 'mix', t, inf)),
      ),
      low: [500, 2000, 8000, 22050].map((fc) => [0.2, 0.25, 1.51].map((t) => musicAt('mix', t, fc))),
      none: musicAt('pad', 0.5, inf),
    };
  },
  'music/musicSpec': () => {
    for (const k of ['mix', 'pluck'] as const) setMusic(k, synth(k));
    const m = musicSpec('mix', 0.5, fftIn),
      peak = m.reduce((b, v, k) => (v > m[b] ? k : b), 0);
    return {
      mix: m,
      peakHz: binHz(peak),
      pluck: musicSpec('pluck', 3.9, fftIn),
      none: musicSpec('pad', 1, fftIn),
    };
  },

  /* stream */
  'stream/正弦波 fs 固定': () => {
    const { out, marks } = run(
      8000,
      { sig: { src: 'sine', f: 440 }, fs: 4000, aa: false, hear: 'rec', auto: false },
      [300, 100],
    );
    return { out, marks };
  },
  'stream/fs が 2f ちょうど': () => {
    const { out, marks } = run(
      8000,
      { sig: { src: 'sine', f: 500 }, fs: 1000, aa: false, hear: 'rec', auto: false },
      [400],
    );
    /* 0 の所で測るので無音になる。誤差の 1e-14 は固定せず、無音かどうかだけを返す */
    return { silent: out[0].every((v) => Math.abs(v) < 1e-9), marks };
  },
  'stream/折り返し ローパスの有無': () => {
    const sig: Sig = { src: 'square', f: 700 };
    return {
      alias: run(8000, { sig, fs: 3000, aa: false, hear: 'rec', auto: false }, [400]),
      lowpass: run(8000, { sig, fs: 3000, aa: true, hear: 'rec', auto: false }, [400]),
    };
  },
  'stream/原音と復元の切り替え': () => {
    const sig: Sig = { src: 'chord', f: 200 },
      s = new Stream(8000, { sig, fs: 2500, aa: true, hear: 'orig', auto: false }),
      a = new Float32Array(200),
      b = new Float32Array(300),
      c = new Float32Array(300);
    s.render(a);
    s.update({ sig, fs: 2500, aa: true, hear: 'rec', auto: false });
    s.render(b);
    s.update({ sig, fs: 2500, aa: true, hear: 'orig', auto: false });
    s.render(c);
    return { a, b, c, t: s.t, fs: s.fs };
  },
  'stream/fs の変更（なめらかに寄る）': () => {
    const sig: Sig = { src: 'saw', f: 300 },
      s = new Stream(8000, { sig, fs: 6000, aa: true, hear: 'rec', auto: false }),
      fsAt: number[] = [],
      outs: Float32Array[] = [];
    for (const fs of [6000, 1500, 1500, 6000]) {
      s.update({ sig, fs, aa: true, hear: 'rec', auto: false });
      const b = new Float32Array(160);
      s.render(b);
      outs.push(b);
      fsAt.push(s.fs);
    }
    return { fsAt, outs };
  },
  'stream/信号の変更と reset': () => {
    const sig: Sig = { src: 'sine', f: 300 },
      s = new Stream(8000, { sig, fs: 4000, aa: false, hear: 'rec', auto: false }),
      a = new Float32Array(120),
      b = new Float32Array(120),
      c = new Float32Array(120);
    s.render(a);
    s.update({ sig: { src: 'tri', f: 250 }, fs: 4000, aa: false, hear: 'rec', auto: false });
    s.render(b);
    s.reset(1.0003);
    s.render(c);
    return { a, b, c, t: s.t, fs: s.fs };
  },
  'stream/自動で下げる': () => {
    const sig: Sig = { src: 'sine', f: 600 },
      s = new Stream(8000, { sig, fs: 0, aa: true, hear: 'rec', auto: true }),
      fsAt: number[] = [],
      sums: number[] = [];
    s.reset(0.3);
    for (let k = 0; k < 8; k++) {
      const b = new Float32Array(2000);
      s.render(b);
      fsAt.push(s.fs);
      sums.push(b.reduce((a, v) => a + Math.abs(v), 0));
    }
    return { fsAt, sums, t: s.t };
  },
  'stream/スイープ': () => {
    const sig: Sig = { src: 'sweep', f: 0 },
      low = run(8000, { sig, fs: 6000, aa: true, hear: 'rec', auto: false }, [500, 500], 0.5),
      open = run(8000, { sig, fs: 6000, aa: false, hear: 'rec', auto: false }, [500], 3);
    return { low, open };
  },
  'stream/音楽': () => {
    for (const k of ['mix', 'drums'] as const) setMusic(k, synth(k));
    return {
      mix: run(8000, { sig: { src: 'mix', f: 0 }, fs: 3000, aa: true, hear: 'rec', auto: false }, [300], 0.2),
      drums: run(8000, { sig: { src: 'drums', f: 0 }, fs: 3000, aa: false, hear: 'orig', auto: false }, [300], 0.01),
    };
  },
  'stream/初期状態': () => {
    const s = new Stream(8000, { sig: { src: 'sine', f: 440 }, fs: 5000, aa: false, hear: 'rec', auto: false });
    return { t: s.t, fs: s.fs };
  },
};

/* 理論上 0 の誤差（sin π の 1e-16 など）は、固定する前に 0 へ寄せる */
cleaned(scenes, ['signal/source 位相の境目', 'music/musicAt']);

export default scenes;
