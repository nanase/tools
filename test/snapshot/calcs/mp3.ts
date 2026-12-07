/**
 * mp3 の計算の固定。tables（符号表と窓）・sources（サンプル音源）・filterbank（32 帯域・MDCT・ローパス）・huffman・psy（心理音響）・
 * encoder（全体の符号化と途中経過）・evaluate（NMR・遅れ・スペクトログラム）・story の札。
 * 音は 0.2〜0.4 秒の短いものを使う。fig・params・worker・描画の drawStory は対象外
 */
import { mulberry32 } from '../../../src/lib/num/rng';
import {
  BITRATES,
  type Capture,
  type Encoded,
  type EncodeOptions,
  encode,
  FS,
  SFB_L,
} from '../../../src/tools/mp3/encoder';
import {
  BAND_HI,
  bandOf,
  evaluate,
  findDelay,
  NBANDS,
  SG_DT,
  shifted,
  spectrogram,
} from '../../../src/tools/mp3/evaluate';
import { ALIAS_CA, ALIAS_CS, lowpass, mdctGranule, polyphase, WINDOWS } from '../../../src/tools/mp3/filterbank';
import { BitWriter, huffInfo, LIN, lineBits, MAX_IX, tabOf, writeHuffman } from '../../../src/tools/mp3/huffman';
import { analyze, ath, FULL_SCALE_SPL, type PsyPrev, psyTable } from '../../../src/tools/mp3/psy';
import { DUR, makeSource, SOURCES } from '../../../src/tools/mp3/sources';
import { caption, STEPS, type StoryData } from '../../../src/tools/mp3/story';
import { HUFF, SYNTH_D } from '../../../src/tools/mp3/tables';
import type { Scenes } from '../support';

const scenes: Scenes = {};

/** 正弦波の和に雑音を足した音（種で決まる） */
function tone(n: number, seed: number, freqs: number[] = [440, 2200, 7000]): Float32Array {
  const r = mulberry32(seed),
    x = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let v = 0;
    freqs.forEach((f, k) => {
      v += (0.3 / (k + 1)) * Math.sin((2 * Math.PI * f * i) / FS);
    });
    x[i] = v + 0.02 * (r() * 2 - 1);
  }
  return x;
}

/* ---------- tables ---------- */
scenes['tables/HUFF 表ごとの形'] = () =>
  Object.fromEntries(
    Object.entries(HUFF).map(([k, v]) => {
      const bits = v.filter((_, i) => i % 3 === 2);
      return [k, { 項目数: v.length / 3, 最短: Math.min(...bits), 最長: Math.max(...bits), 先頭: v.slice(0, 9) }];
    }),
  );
scenes['tables/SYNTH_D'] = () => ({
  n: SYNTH_D.length,
  D: SYNTH_D,
  窓の和: SYNTH_D.reduce((a, b) => a + Math.abs(b), 0),
});

/* ---------- sources ---------- */
scenes['sources/一覧'] = () => ({ SOURCES, DUR });
scenes['sources/makeSource'] = () => Object.fromEntries(SOURCES.map(([name]) => [name, makeSource(name, 0.25)]));

/* ---------- filterbank ---------- */
scenes['filterbank/窓とエイリアスの係数'] = () => ({ WINDOWS, ALIAS_CS, ALIAS_CA });
scenes['filterbank/polyphase'] = () => {
  const s = polyphase(tone(1500, 1));
  return { T: s.T, sub: s.sub, 空: polyphase([]).T, 無音: polyphase(new Float32Array(100)).sub.every((v) => v === 0) };
};
scenes['filterbank/mdctGranule ブロックの型'] = () => {
  const sb = polyphase(tone(3000, 2));
  const out: Record<string, unknown> = {};
  for (const bt of [0, 1, 2, 3]) {
    const xr = new Float64Array(576);
    mdctGranule(sb, 2, bt, xr);
    out[`型${bt}`] = xr;
  }
  const first = new Float64Array(576),
    past = new Float64Array(576);
  mdctGranule(sb, 0, 0, first);
  mdctGranule(sb, 100, 0, past);
  out.先頭 = first;
  out.範囲外 = past;
  return out;
};
scenes['filterbank/lowpass'] = () => {
  const x = tone(2500, 3, [300, 3000, 9000, 16000]);
  return {
    なし: lowpass(x, FS, 0) === x,
    ナイキスト以上: lowpass(x, FS, 22050) === x,
    '4 kHz': lowpass(x, FS, 4000),
    '10 kHz': lowpass(x, FS, 10000),
    '100 Hz 狭い遷移': lowpass(x.slice(0, 600), FS, 100),
  };
};

/* ---------- huffman ---------- */
/** 量子化後の値を模した列（先頭ほど大きく、後ろは 0） */
function ixOf(seed: number, big: number, end: number): Int32Array {
  const r = mulberry32(seed),
    ix = new Int32Array(576);
  for (let i = 0; i < end; i++) ix[i] = Math.floor(r() ** 3 * big * (1 - i / end) + (r() < 0.2 ? 1 : 0));
  return ix;
}
scenes['huffman/定数と表'] = () => {
  const tabs = [1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 16, 20, 24, 28, 32, 33];
  return {
    LIN,
    MAX_IX,
    表: Object.fromEntries(
      tabs.map((t) => [t, { c: tabOf(t).c.slice(0, 16), l: tabOf(t).l.slice(0, 16), 全体: [tabOf(t).c, tabOf(t).l] }]),
    ),
    共有: [tabOf(17) === tabOf(16), tabOf(25) === tabOf(24), tabOf(32) === tabOf(33)],
  };
};
scenes['huffman/huffInfo'] = () => {
  const out: Record<string, unknown> = {};
  const cases: [string, Int32Array][] = [
    ['小さい値', ixOf(1, 3, 200)],
    ['中くらい', ixOf(2, 14, 330)],
    ['大きい値(linbits)', ixOf(3, 300, 400)],
    ['ほぼ全帯域', ixOf(4, 8, 576)],
    ['0 だけ', new Int32Array(576)],
    ['先頭だけ', Int32Array.from({ length: 576 }, (_, i) => (i === 0 ? 2 : 0))],
  ];
  for (const [n, ix] of cases)
    for (const type of [0, 1, 2, 3]) out[`${n} 型${type}`] = JSON.stringify(huffInfo(ix, SFB_L, type));
  const over = new Int32Array(576);
  over[3] = MAX_IX + 1;
  out.表せない値 = huffInfo(over, SFB_L, 0);
  return out;
};
scenes['huffman/BitWriter と writeHuffman と lineBits'] = () => {
  const w = new BitWriter(2);
  w.put(0b101, 3);
  w.put(0, 0);
  w.put(0xffff, 16);
  w.put(1, 1);
  const out: Record<string, unknown> = { 書き込み: { n: w.n, bytes: w.b.slice(0, 4), 容量: w.b.length } };
  for (const type of [0, 2]) {
    const ix = ixOf(5, 40, 300),
      r = mulberry32(9),
      sign = Uint8Array.from({ length: 576 }, () => (r() < 0.5 ? 1 : 0)),
      info = huffInfo(ix, SFB_L, type);
    if (!info) continue;
    const bw = new BitWriter();
    writeHuffman(bw, ix, sign, info, type);
    out[`型${type}`] = {
      bits: info.bits,
      書いたビット: bw.n,
      bytes: bw.b.slice(0, Math.ceil(bw.n / 8)),
      線ごと: lineBits(ix, info, type),
    };
  }
  return out;
};

/* ---------- psy ---------- */
scenes['psy/ath'] = () => ({ FULL_SCALE_SPL, ath: [10, 20, 100, 1000, 3000, 4000, 10000, 16000, 20000].map(ath) });
scenes['psy/psyTable'] = () => {
  const t = psyTable(1024, FS, SFB_L);
  return {
    N: t.N,
    nb: t.nb,
    P: t.P,
    part: t.part,
    lo: t.lo,
    hi: t.hi,
    S: t.S,
    sLo: t.sLo,
    sHi: t.sHi,
    norm: t.norm,
    qt: t.qt,
    lim: t.lim,
    win: t.win,
  };
};
scenes['psy/analyze'] = () => {
  const t = psyTable(1024, FS, SFB_L),
    x = tone(6000, 4),
    a = analyze(t, x, 1000, null),
    p1: PsyPrev = { r1: a.r, r2: a.r, p1: a.ph, p2: a.ph },
    b = analyze(t, x, 1576, p1),
    sil = analyze(t, new Float32Array(3000), 1000, null),
    edge = analyze(t, x, 0, null);
  /* 直流とナイキストの位相は 0 と π が丸めの符号で入れ替わるので、見ない */
  const v = (o: typeof a) => ({ ratio: o.ratio, r: o.r, ph: o.ph.slice(1, 512) });
  return { 一回目: v(a), 前あり: v(b), 無音: v(sil), 先頭の端: v(edge) };
};

/* ---------- encoder ---------- */
/** 符号化の結果の要約 */
const enc = (e: Encoded) => ({
  bytes: e.bytes,
  types: e.stats.types,
  res: e.stats.res,
  frameMain: e.stats.frameMain,
  bandBits: e.stats.bandBits,
  sfBits: e.stats.sfBits,
  mainBits: e.stats.mainBits,
  sideBits: e.stats.sideBits,
  totalBits: e.stats.totalBits,
  capture: e.stats.capture ? e.stats.capture.fr : null,
});
const cap = (c: Capture) => ({
  xr: c.xr,
  ix: c.ix,
  xmin: c.xmin,
  lo: c.lo,
  sf: c.sf,
  gg: c.gg,
  type: c.type,
  bits: c.bits,
  tables: c.tables,
  e0: c.e0,
  c1: c.c1,
  end: c.end,
  lb: c.lb,
  fr: c.fr,
  frameBytes: c.frameBytes,
});
scenes['encoder/定数'] = () => ({ FS, BITRATES, SFB_L });
scenes['encoder/ビットレートごと'] = () => {
  const x = [tone(7000, 6)];
  const out: Record<string, unknown> = {};
  for (const kbps of [32, 128, 320]) out[`${kbps} kbps`] = enc(encode(x, { kbps }));
  return out;
};
scenes['encoder/ステレオと打楽器'] = () => {
  const out: Record<string, unknown> = {};
  out['mix 128'] = enc(encode(makeSource('mix', 0.2), { kbps: 128 }));
  out['drums 96 モノ'] = enc(encode([makeSource('drums', 0.25)[0]], { kbps: 96 }));
  return out;
};
scenes['encoder/ローパスと途中経過'] = () => {
  const x = makeSource('pluck', 0.2);
  const o: EncodeOptions = { kbps: 64, lowpass: 8000, capture: 2 };
  const e = encode(x, o);
  return { 結果: enc(e), 途中経過: e.stats.capture ? cap(e.stats.capture) : null };
};
scenes['encoder/進み具合の通知'] = () => {
  const ps: number[] = [];
  encode([tone(20000, 7)], { kbps: 32, onProgress: (p) => ps.push(p) });
  return { 回数: ps.length, 先頭: ps.slice(0, 5), 最後: ps.slice(-3) };
};
scenes['encoder/空と使えないビットレート'] = () => {
  const bad = (f: () => unknown) => {
    try {
      f();
      return 'ok';
    } catch (e) {
      return (e as Error).message;
    }
  };
  return {
    使えない: bad(() => encode([tone(1000, 1)], { kbps: 100 })),
    空の音: enc(encode([new Float32Array(0)], { kbps: 128 })),
    無音: enc(encode([new Float32Array(3000)], { kbps: 128 })),
  };
};

/* ---------- evaluate ---------- */
scenes['evaluate/帯'] = () => ({
  NBANDS,
  BAND_HI,
  bandOf: [0, 50, 500, 1000, 4000, 10000, 20000, 30000].map(bandOf),
  SG_DT,
});
/** 1e-6 より小さい比（桁落ちの雑音の水準）は 0 にする */
const big = (a: Float32Array): Float32Array => a.map((v) => (v < 1e-6 ? 0 : v));
scenes['evaluate/evaluate'] = () => {
  const a = makeSource('mix', 0.4)[0],
    r = mulberry32(11),
    noisy = Float32Array.from(a, (v) => v + 0.01 * (r() * 2 - 1)),
    low = lowpass(a, FS, 6000);
  const ev = (d: Float32Array, cut: number) => {
    const e = evaluate(a, d, cut);
    return { T: e.T, nmr: e.nmr, over: e.over, ratio: big(e.ratio) };
  };
  return {
    雑音: ev(noisy, 16000),
    ローパス: ev(low, 6000),
    同じ音: (() => {
      const e = evaluate(a, a, 16000);
      return { T: e.T, nmr: e.nmr, over: e.over, 最大の比: Math.max(...e.ratio) < 1e-20 };
    })(),
    短い音: (() => {
      const e = evaluate(a.slice(0, 500), noisy.slice(0, 500), 16000);
      return { T: e.T, nmr: e.nmr, over: e.over, ratio: big(e.ratio) };
    })(),
  };
};
scenes['evaluate/findDelay と shifted'] = () => {
  const a = makeSource('pluck', 0.3)[0],
    d = shifted(a, -120, a.length);
  return {
    遅れ: findDelay(a, d, -300, 600),
    範囲を変える: findDelay(a, d, -50, 200),
    同じ: findDelay(a, a, -100, 100),
    shifted: [shifted(a, 0, 10), shifted(a, 3, 10), shifted(a, -3, 10), shifted(a, a.length - 2, 6), shifted(a, 0, 0)],
  };
};
scenes['evaluate/spectrogram'] = () => {
  const s = spectrogram(tone(6000, 8)),
    t = spectrogram(new Float32Array(100));
  return { T: s.T, R: s.R, d: s.d, 短い: { T: t.T, R: t.R, d: t.d.slice(0, 4) } };
};

/* ---------- story ---------- */
scenes['story/STEPS'] = () => STEPS;
scenes['story/caption'] = () => {
  const x = makeSource('pluck', 0.25)[0],
    none = encode([x], { kbps: 64, capture: 2 }),
    withLp = encode([x], { kbps: 64, lowpass: 6000, capture: 2 });
  if (!none.stats.capture) return '途中経過なし';
  const pair = { cut: 6000, none: none.stats, with: withLp.stats, nmrNone: -3.14, nmrWith: -2.5 },
    d: StoryData = { cap: none.stats.capture, stats: none.stats, x, dur: 0.25, pair, cut: 6000 },
    small: StoryData = { ...d, pair: { ...pair, nmrNone: 1, nmrWith: 2 } };
  return {
    工程: [0, 1, 2, 3, 4, 5, 6].map((i) => caption(i, d)),
    比較なし: caption(6, { ...d, pair: null }),
    データなし: caption(3, null),
    差が小さい: caption(6, small),
  };
};

export default scenes;
