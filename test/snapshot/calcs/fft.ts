/**
 * fft の計算の固定。radix2（基数 2 の FFT の段ごとの記録・バタフライ・並べ替え・DFT）・count（演算の数と文献の式）・
 * signals（入力の見本）。N は 2〜64。client・fig・params は対象外
 */
import { type Cm, dftOps, fftOps, radix2Formula, splitRadixFormula, twKind } from '../../../src/tools/fft/count';
import {
  bitrev,
  butterflies,
  dft,
  type Flow,
  flow,
  group,
  type Kind,
  log2,
  output,
  tw,
} from '../../../src/tools/fft/radix2';
import { SIGS, type Sig, signal } from '../../../src/tools/fft/signals';
import type { Scenes } from '../support';

const KINDS: Kind[] = ['dit', 'dif'];
const SIG_IDS = SIGS.map(([s]) => s);
const CMS: Cm[] = ['4/2', '3/3'];

/**
 * 丸め誤差の雑音を 0 にそろえる。全部の列の最大の絶対値の 1e-9 倍より小さい値を 0 にする
 * （理論上 0 の値が 1e-16 になる差を固定しない。虚部が全部雑音のときも 0 になる）
 */
function clean(...cols: Float64Array[]): Float64Array[] {
  let m = 0;
  for (const c of cols) for (const v of c) m = Math.max(m, Math.abs(v));
  return cols.map((c) => c.map((v) => (Math.abs(v) < m * 1e-9 ? 0 : v)));
}
/** 1e-12 より小さい値を 0 にする（回転因子の表の sin(π) のような値） */
const z = (v: number): number => (Math.abs(v) < 1e-12 ? 0 : v);
const cx = (r: Float64Array, i: Float64Array): Float64Array[] => clean(r, i);

/** Flow の中身。列ごとの値と、段の操作（バタフライの組）を全部出す */
const flowOut = (f: Flow) => ({
  N: f.N,
  m: f.m,
  kind: f.kind,
  re: clean(...f.re, ...f.im).slice(0, f.re.length),
  im: clean(...f.re, ...f.im).slice(f.re.length),
  steps: f.steps.map((s) => (s.t === 'rev' ? 'rev' : { s: s.s, bf: s.bf.map((b) => `${b.a},${b.b},${b.p}`) })),
});

const scenes: Scenes = {};

/* signals */
scenes['signals/SIGS'] = () => SIGS;
for (const s of SIG_IDS) scenes[`signals/signal ${s}`] = () => signal(s, 16);
scenes['signals/signal rand 種'] = () => [1, 2, 99].map((seed) => signal('rand', 12, seed)[0]);
scenes['signals/signal 長さ'] = () => [1, 2, 3].map((N) => signal('rot', N).map((a) => a.map(z)));

/* radix2 */
scenes['radix2/log2'] = () => [2, 4, 8, 64, 1024].map(log2);
scenes['radix2/log2 2 の冪でない'] = () =>
  [0, 1, 3, 6, 100].map((N) => {
    try {
      return log2(N);
    } catch (e) {
      return String(e);
    }
  });
scenes['radix2/bitrev'] = () => ({
  m3: Array.from({ length: 8 }, (_, i) => bitrev(i, 3)),
  m1: [0, 1].map((i) => bitrev(i, 1)),
  m5: Array.from({ length: 32 }, (_, i) => bitrev(i, 5)),
});
scenes['radix2/tw'] = () =>
  Object.fromEntries([2, 4, 8, 16].map((N) => [N, Array.from({ length: N }, (_, p) => tw(N, p).map(z))]));
scenes['radix2/tw 負と大きい p'] = () => [-1, -3, 9, 17, 100].map((p) => tw(8, p).map(z));
for (const k of KINDS)
  scenes[`radix2/butterflies ${k}`] = () =>
    Object.fromEntries([4, 8].map((N) => [N, Array.from({ length: log2(N) }, (_, s) => butterflies(N, k, s + 1))]));
for (const k of KINDS)
  for (const s of SIG_IDS)
    scenes[`radix2/flow ${k} ${s}`] = () => {
      const [re, im] = signal(s, 16, 3),
        f = flow(re, im, k);
      return {
        出力: cx(...output(f)),
        列の数: f.re.length,
        steps: f.steps.length,
      };
    };
for (const k of KINDS)
  scenes[`radix2/flow ${k} 全部の列 N=8`] = () => {
    const [re, im] = signal('rand', 8, 5);
    return flowOut(flow(re, im, k));
  };
for (const k of KINDS)
  scenes[`radix2/flow ${k} 大きさ`] = () =>
    Object.fromEntries(
      [2, 4, 64].map((N) => {
        const [re, im] = signal('mix', N),
          [Xr, Xi] = output(flow(re, im, k));
        const [Cr, Ci] = cx(Xr, Xi);
        return [N, { Xr: Cr, Xi: Ci }];
      }),
    );
scenes['radix2/flow は DFT と一致する'] = () =>
  Object.fromEntries(
    KINDS.map((k) => {
      const [re, im] = signal('rand', 32, 7),
        [Xr, Xi] = output(flow(re, im, k)),
        [Dr, Di] = dft(re, im);
      return [k, Math.max(...Array.from(Xr, (v, i) => Math.max(Math.abs(v - Dr[i]), Math.abs(Xi[i] - Di[i])))) < 1e-12];
    }),
  );
scenes['radix2/flow 2 の冪でない'] = () => {
  try {
    flow([1, 2, 3], [0, 0, 0], 'dit');
    return 'ok';
  } catch (e) {
    return String(e);
  }
};
scenes['radix2/flow 入力は書き換えない'] = () => {
  const re = Float64Array.from([1, 2, 3, 4]),
    im = new Float64Array(4);
  flow(re, im, 'dit');
  return { re, im };
};
scenes['radix2/group'] = () =>
  Object.fromEntries(
    KINDS.map((k) => {
      const f = flow(...signal('cos', 8), k);
      return [k, Array.from({ length: f.re.length }, (_, c) => [0, 3, 5].map((r) => group(f, c, r)))];
    }),
  );
scenes['radix2/dft'] = () => {
  const out: Record<string, unknown> = {};
  for (const s of ['imp', 'shift', 'dc', 'cos', 'rot', 'step'] as Sig[]) out[s] = cx(...dft(...signal(s, 8)));
  out.rand = cx(...dft(...signal('rand', 24, 4)));
  out.空 = dft([], []);
  return out;
};

/* count */
scenes['count/dftOps'] = () =>
  Object.fromEntries(CMS.map((cm) => [cm, Object.fromEntries([1, 2, 8, 64, 1024].map((N) => [N, dftOps(N, cm)]))]));
scenes['count/twKind'] = () => ({
  N8: Array.from({ length: 8 }, (_, p) => twKind(8, p)),
  N16: Array.from({ length: 16 }, (_, p) => twKind(16, p)),
  負と大きい: [-8, -2, 9, 12, 32].map((p) => twKind(8, p)),
});
scenes['count/fftOps'] = () =>
  Object.fromEntries(
    KINDS.map((k) => [
      k,
      Object.fromEntries(
        CMS.map((cm) => [
          cm,
          Object.fromEntries(
            [2, 4, 8, 16, 64, 1024].map((N) => [N, { 一般: fftOps(N, k, cm, true), 省く: fftOps(N, k, cm, false) }]),
          ),
        ]),
      ),
    ]),
  );
scenes['count/fftOps 既定の引数'] = () => fftOps(32);
scenes['count/fftOps 2 の冪でない'] = () => {
  try {
    fftOps(6);
    return 'ok';
  } catch (e) {
    return String(e);
  }
};
scenes['count/文献の式'] = () =>
  Object.fromEntries(
    [2, 4, 8, 16, 64, 1024].map((N) => [N, { radix2: radix2Formula(N), split: splitRadixFormula(N) }]),
  );
scenes['count/文献の式と数えた値'] = () =>
  [8, 64, 1024].map((N) => ({
    N,
    数えた: fftOps(N, 'dit', '3/3', false),
    基数2の式: radix2Formula(N),
    分割基数の式: splitRadixFormula(N),
  }));

export default scenes;
