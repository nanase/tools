/**
 * spectrum の計算の固定。lib/plot/axis（周波数軸の写像・bin の対応・目盛り・ピーク・音名）・fft（窓関数・FFT・2 チャンネルのパワー）。
 * client・params は DOM とイベントなので対象外
 */
import { toDb } from '../../../src/lib/num/db';
import {
  type Axis,
  axisFn,
  binMap,
  dbStep,
  fLab,
  fTicks,
  imel,
  mel,
  niceStep,
  noteOf,
  peak,
  valAt,
} from '../../../src/lib/plot/axis';
import { fft, plan, spectra, WINS, type Win, winData, winOf } from '../../../src/tools/spectrum/fft';
import type { Scenes } from '../support';

const scenes: Scenes = {};
const AXES: Axis[] = ['lin', 'log', 'mel'];

/* axis */
scenes['axis/mel と逆変換'] = () => [0, 100, 700, 1000, 4000, 20000].map((f) => ({ f, m: mel(f), back: imel(mel(f)) }));
scenes['axis/axisFn 軸ごと'] = () =>
  Object.fromEntries(
    AXES.map((ax) => {
      const a = axisFn(ax, 20, 20000, 48000, 4096);
      return [
        ax,
        { lo: a.lo, hi: a.hi, fwd: [20, 100, 1000, 10000, 20000].map(a.fwd), inv: [0, 0.25, 0.5, 1].map(a.inv) },
      ];
    }),
  );
scenes['axis/axisFn 範囲の補正'] = () => {
  const f = (ax: Axis, fl: number, fh: number, fs: number, N: number) => {
    const a = axisFn(ax, fl, fh, fs, N);
    return { lo: a.lo, hi: a.hi };
  };
  return {
    /* fh は fs/2 で頭打ち */
    頭打ち: f('lin', 0, 30000, 44100, 1024),
    /* 下端は hi の半分以下 */
    下端が高い: f('lin', 15000, 20000, 48000, 1024),
    /* 対数の下端は Δf と 1 Hz 以上 */
    対数の下端: [f('log', 0, 20000, 48000, 1024), f('log', 0, 20000, 8000, 8192), f('log', 0.1, 5000, 1000, 65536)],
    メル: f('mel', 0, 8000, 16000, 2048),
  };
};
scenes['axis/binMap と valAt'] = () => {
  const N = 256,
    fs = 8000,
    n = 40;
  const P = new Float32Array(N / 2 + 1).map((_, k) => 1 / (1 + ((k - 20) / 4) ** 2) + (k === 90 ? 0.5 : 0));
  return Object.fromEntries(
    AXES.map((ax) => {
      const a = axisFn(ax, 0, 4000, fs, N),
        m = binMap(n, a, fs, N);
      return [ax, { k0: m.k0, k1: m.k1, fk: m.fk, v: Array.from({ length: n }, (_, j) => valAt(P, m, j)) }];
    }),
  );
};
scenes['axis/binMap 点が bin より細かいとき'] = () => {
  const N = 64,
    fs = 6400,
    n = 300;
  const P = Array.from({ length: N / 2 + 1 }, (_, k) => (k % 5) + 1);
  const m = binMap(n, axisFn('lin', 0, 3200, fs, N), fs, N);
  return { k0: m.k0, k1: m.k1, fk: m.fk, v: Array.from({ length: n }, (_, j) => valAt(P, m, j)) };
};
scenes['axis/niceStep と dbStep'] = () => ({
  nice: [0.013, 0.1, 0.9, 1, 1.01, 2, 2.5, 5, 7, 12, 480, 1234].map(niceStep),
  db: [10, 40, 60, 80, 100, 120, 160, 200, 500, 1000].map(dbStep),
});
scenes['axis/fTicks と fLab'] = () =>
  Object.fromEntries(
    AXES.flatMap((ax) =>
      [
        [20, 20000],
        [0, 4000],
        [300, 1500],
      ].map(([lo, hi]) => {
        const t = fTicks(ax, axisFn(ax, lo, hi, 48000, 4096));
        return [`${ax} ${lo}-${hi}`, { t, lab: t.map(fLab) }];
      }),
    ),
  );
scenes['axis/fLab'] = () => [0, 5, 20, 999, 1000, 1500, 2500, 12000, 20000, 0.5].map(fLab);
/** 0 になるはずの dB の誤差（1e-16）を落とす */
const roundPeak = (p: { f: number; db: number } | null) => (p ? { f: p.f, db: Number(p.db.toFixed(9)) } : p);
scenes['axis/peak 補間'] = () => {
  /* 正弦波のスペクトルの山（bin 10.3 付近）を、放物線で補間する */
  const df = 10;
  const P = (k: number) => 10 ** (-((k - 10.3) ** 2) / 4);
  return {
    山: roundPeak(peak(P, 0, 30, df)),
    範囲の端: roundPeak(peak(P, 0, 9, df)),
    範囲外: peak(P, 20, 30, df),
    全部ゼロ: peak(() => 0, 0, 30, df),
    小さすぎる: peak(() => 1e-15, 0, 30, df),
    平ら: peak(() => 1, 0, 30, df),
    DCは除く: peak((k) => (k === 0 ? 5 : 0.5), 0, 8, df),
  };
};
scenes['axis/noteOf'] = () =>
  [0, 15.9, 16, 27.5, 261.63, 440, 442, 450, 466.16, 880, 1000, 4186, 20000, NaN].map((f) => ({ f, n: noteOf(f) }));

/* fft */
scenes['fft/窓の係数と性質'] = () =>
  Object.fromEntries(
    WINS.map(([id, label, abbr, c]) => {
      const w = winData(id, 64);
      return [id, { label, abbr, c, w: w.w, sum: w.sum, enbw: w.enbw, cg: w.cg }];
    }),
  );
scenes['fft/winOf'] = () => ({ hann: winOf('hann')[0], 未知: winOf('xxx' as Win)[0], rect: winOf('rect')[1] });
scenes['fft/winData 長さ違い'] = () =>
  [8, 64, 1024].map((N) => {
    const { sum, enbw, cg } = winData('blackman', N);
    return { N, sum, enbw, cg };
  });
scenes['fft/plan'] = () => {
  const p = plan(16);
  return { N: p.N, rev: p.rev, cs: p.cs, sn: p.sn, 再利用: plan(16) === p };
};
scenes['fft/plan 2 のべきでない長さ'] = () => {
  try {
    plan(100);
    return 'ok';
  } catch (e) {
    return (e as Error).message;
  }
};
scenes['fft/fft 単位インパルスと複素指数'] = () => {
  const p = plan(32);
  p.re.fill(0);
  p.im.fill(0);
  p.re[0] = 1;
  fft(p);
  const imp = { re: Array.from(p.re), im: Array.from(p.im) };
  for (let i = 0; i < 32; i++) {
    p.re[i] = Math.cos((2 * Math.PI * 3 * i) / 32);
    p.im[i] = Math.sin((2 * Math.PI * 3 * i) / 32);
  }
  fft(p);
  /* e^{+j...} を e^{-j...} の核で変換するので、bin 3 に N が立つ */
  /* 虚部の丸め誤差（1e-14 程度）は固定しない */
  return {
    imp,
    tone: { re: Array.from(p.re, (v) => Number(v.toFixed(9))), imMax: Math.max(...Array.from(p.im, Math.abs)) < 1e-9 },
  };
};
scenes['fft/fft 実数の混合'] = () => {
  const N = 256,
    p = plan(N);
  for (let i = 0; i < N; i++) {
    p.re[i] = Math.sin(0.3 * i) + 0.5 * Math.sin(1.7 * i) + (i % 7) / 7;
    p.im[i] = Math.cos(0.9 * i) * (i < 128 ? 1 : 0.2);
  }
  fft(p);
  return { re: p.re.slice(), im: p.im.slice() };
};
const two = (N: number, len: number) => {
  /* 2 チャンネル: x は bin 12.5 の正弦波（窓のもれがある）、y は 2 倍の周波数と直流 */
  const x = new Float32Array(len),
    y = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    x[i] = 0.8 * Math.sin((2 * Math.PI * 12.5 * i) / N);
    y[i] = 0.3 * Math.sin((2 * Math.PI * 25 * i) / N + 1) + 0.1;
  }
  return { x, y };
};
for (const [id] of WINS) {
  scenes[`fft/spectra ${id}`] = () => {
    const N = 256,
      { x, y } = two(N, 300),
      px = new Float32Array(N / 2 + 1),
      py = new Float32Array(N / 2 + 1);
    spectra(x, y, N, id, px, py);
    return { px, py, db: Array.from(px.slice(8, 18), toDb) };
  };
}
scenes['fft/spectra 末尾 N 点・長さちょうど'] = () => {
  const N = 64,
    { x, y } = two(N, N),
    px = new Float32Array(N / 2 + 1),
    py = new Float32Array(N / 2 + 1);
  spectra(x, y, N, 'rect', px, py);
  /* x は bin 12.5 の正弦波。窓なし（矩形）では隣の bin 12・13 へもれる */
  return { px: Array.from(px.slice(0, 8)), py: Array.from(py.slice(0, 8)), もれ: [px[11], px[12], px[13], px[14]] };
};
scenes['fft/spectra フルスケールの正弦波'] = () => {
  const N = 128,
    x = new Float32Array(N).map((_, i) => Math.sin((2 * Math.PI * 16 * i) / N)),
    y = new Float32Array(N),
    px = new Float32Array(N / 2 + 1),
    py = new Float32Array(N / 2 + 1);
  spectra(x, y, N, 'rect', px, py);
  return { peak: px[16], db: toDb(px[16]), 無音: toDb(py[16]) };
};
scenes['fft/toDb'] = () => [0, 1e-20, 1e-10, 0.001, 0.5, 1, 10].map(toDb);

export default scenes;
