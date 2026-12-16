/**
 * 音の出力を固定するテストの補助。PCM のハッシュではなく、音の性質（20 ms ごとの実効値・先頭の標本・オクターブ帯ごとの実効値）を
 * スナップショットに書き、許容つきで比べる（test/snapshot/tolerant.ts）。
 *
 * 同じ版の Node でも、Math.sin・exp・pow などの最後のビットは CPU と OS で違う（#481）。
 * その差は波形のビット列を変えるが、音としては S/N で 146 dB より小さく、耳では区別できない。
 * 許容は相対 1e-5 と、フレームの最大に対する 1e-6（-120 dB）にした。小さな帯の差は後者で吸収する。
 * Mac の arm64 と Linux の x64 の差（トランペット）は、この許容を 1/16 にしても収まる。
 * 音量を 0.001 dB・高さを 0.1 セント変える、1 標本遅らせる、のどれも、確かめた 15 本の音すべてで検出した
 */
import { fftArrays, winData } from '../../src/lib/dsp/fft';
import { r9, show } from '../snapshot/support';
import { matchTolerant, type Tolerances } from '../snapshot/tolerant';

type Pcm = Float32Array | Float64Array;

/**
 * オクターブ帯の中心 [Hz]。帯は中心の 1/√2 倍から √2 倍まで（FFT のビンで区切るので、低い帯ほど粗い。
 * 48 kHz では 63 Hz の帯はビン 1 つ）。直流と、16 kHz の帯より上は数えない
 */
const BANDS = [63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
/** フレームの長さ [s] */
const FRAME = 0.02;
/** チャンネルの最大に対してこれより小さい値は 0 にする（無音のフレームで、0 と 1e-20 の違いを差にしない） */
const FLOOR = 1e-12;

/**
 * 1 チャンネルの性質。フレームごとに「時刻 [ms] [実効値, 先頭の標本, 帯の実効値 × 9]」の 1 行。
 * 先頭の標本は、実効値と帯では見えない符号と位相の変化を拾う。
 * 帯の実効値は、ハン窓の FFT の帯の中のエネルギーを、窓の分だけ割り戻したもの（すべての帯の 2 乗の和が、窓の中の 2 乗平均に近い）
 */
function props(x: Pcm, fs: number): string {
  const hop = Math.round(FRAME * fs),
    N = Math.max(1024, 2 ** Math.ceil(Math.log2(hop))),
    { w } = winData('hann', N);
  let ww = 0,
    peak = 0;
  for (const v of w) ww += v * v;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  const edges = BANDS.map((c) => [Math.ceil(((c / Math.SQRT2) * N) / fs), Math.ceil((c * Math.SQRT2 * N) / fs)]);
  const cut = (v: number) => r9(Math.abs(v) < FLOOR * peak ? 0 : v);
  const rows: string[] = [];
  for (let s = 0; s < x.length; s += hop) {
    const re = new Float64Array(N),
      im = new Float64Array(N);
    for (let i = 0; i < N && s + i < x.length; i++) re[i] = x[s + i] * w[i];
    fftArrays(re, im);
    let e = 0;
    const end = Math.min(s + hop, x.length);
    for (let i = s; i < end; i++) e += x[i] * x[i];
    const bands = edges.map(([a, b]) => {
      let p = 0;
      for (let k = a; k < Math.min(b, N / 2); k++) p += re[k] * re[k] + im[k] * im[k];
      return Math.sqrt((2 * p) / (N * ww));
    });
    rows.push(`${Math.round((s / fs) * 1000)} ms [${[Math.sqrt(e / (end - s)), x[s], ...bands].map(cut).join(', ')}]`);
  }
  return `fs ${fs} n ${x.length} 帯 ${BANDS.join(' ')} Hz\n${rows.join('\n')}`;
}

const TOL = { rel: 1e-5, group: 1e-6 };
const CH = ['L', 'R'];

/**
 * 音（チャンネルは L・R の順。1 つなら L）の性質と、主スレッドへ送ったもの（sent。あれば）をスナップショットと比べる。
 * sent は既定の許容（相対 1e-6）で比べる。name は test/golden/__file_snapshots__/ の下のファイルの名前
 */
export async function expectAudio(name: string, fs: number, ch: Pcm[], sent?: unknown): Promise<void> {
  if (ch.length > CH.length) throw new RangeError('チャンネルは 2 つまで');
  const parts = ch.map((c, i) => `## ${CH[i]}\n${props(c, fs)}\n`);
  if (sent !== undefined) parts.push(`## sent\n${show(sent)}\n`);
  const per: Tolerances = { L: TOL, R: TOL };
  await matchTolerant(parts.join('\n'), `__file_snapshots__/${name}.txt`, per);
}
