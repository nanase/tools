/**
 * adpcm の計算の固定。adpcm（符号化・復号・段階の距離・移動先の印）と story（工程の表と説明）。
 * 信号は小さい音から急に大きくなる 300 標本の正弦波。
 * 対象外: story の描画（drawStory・drawThumb）・worker・client・fig・params
 */
import { type AdpSet, decode, delta, encode, INDEX, marks, STEP } from '../../../src/tools/adpcm/adpcm';
import { CAPTIONS, STEPS } from '../../../src/tools/adpcm/story';
import type { Scenes } from '../support';

/** 大きくなる所を持つ正弦波（−1〜1 に収まる） */
const wave = (n: number, onset = 100, f = 0.05): Float64Array =>
  Float64Array.from({ length: n }, (_, i) => (i < onset ? 0.06 : 0.8) * Math.sin(2 * Math.PI * f * i));

const BITS = [2, 3, 4, 5];
const set = (bits: number, pred = true, adapt = true, fix = 700): AdpSet => ({ bits, pred, adapt, fix });
/** 結果の中身。大きい配列は show が要約する */
const pick = (a: ReturnType<typeof encode>) => ({ y: a.y, p: a.p, st: a.st, code: a.code, e: a.e, snr: a.snr });

const scenes: Scenes = {};

/* adpcm: 表と距離 */
scenes['adpcm/STEP・INDEX'] = () => ({ STEP: Array.from(STEP), INDEX });
scenes['adpcm/delta 全ビット数'] = () =>
  Object.fromEntries(
    BITS.map((N) => [
      N,
      [0, 1, (1 << (N - 1)) - 1].map((m) => ({
        m,
        d7: delta(m, 7, N),
        d1000: delta(m, 1000, N),
        dMax: delta(m, 32767, N),
      })),
    ]),
  );

/* adpcm: 符号化 */
for (const N of BITS) scenes[`adpcm/encode ${N}bit 予測と適応`] = () => pick(encode(wave(300), set(N)));
scenes['adpcm/encode 予測だけ（間隔は固定）'] = () => pick(encode(wave(300), set(4, true, false, 900)));
scenes['adpcm/encode 適応だけ（予測は 0）'] = () => pick(encode(wave(300), set(4, false, true)));
scenes['adpcm/encode どちらも切る'] = () => pick(encode(wave(300), set(4, false, false, 2000)));
scenes['adpcm/encode 空'] = () => pick(encode([], set(4)));
scenes['adpcm/encode 無音（誤差なし）'] = () => pick(encode(new Float64Array(40), set(4)));
scenes['adpcm/encode 範囲外は丸める'] = () => pick(encode([2, -2, 1, -1, 0.99999, 0], set(4, false, false, 4000)));

/* adpcm: 復号。符号化の再生した値と一致する */
for (const N of BITS)
  scenes[`adpcm/decode ${N}bit`] = () => {
    const s = set(N),
      a = encode(wave(300), s),
      d = decode(a.code, s);
    return { y: d, 符号化と同じ: d.every((v, i) => v === a.y[i]) };
  };
scenes['adpcm/decode 予測なし・間隔固定'] = () => {
  const s = set(3, false, false, 1500),
    a = encode(wave(200), s);
  return { y: decode(a.code, s), 符号化と同じ: decode(a.code, s).every((v, i) => v === a.y[i]) };
};
scenes['adpcm/decode 空'] = () => decode([], set(4));

/* adpcm: 移動先の印 */
scenes['adpcm/marks'] = () => {
  const fs = 8000,
    s = wave(1600, 800, 0.05),
    a = encode(s, set(4));
  return marks(s, a.e, fs);
};
scenes['adpcm/marks 短い・無音'] = () => [
  marks(new Float64Array(10), new Float64Array(10), 8000),
  marks(new Float64Array(400), new Float64Array(400), 8000),
];

/* story: 工程の表と説明（描画は対象外） */
scenes['story/STEPS・CAPTIONS'] = () => ({ STEPS, CAPTIONS });

export default scenes;
