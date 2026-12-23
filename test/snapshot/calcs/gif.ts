/**
 * gif の計算の固定。samples（見本の画素）・quant（減色）・lzw（符号化と復号・辞書）・gif（組み立てと読み取り）・model（画面が使う計算結果）。
 * 減色と符号化は、16×16 のロケットと 96×64 のタータンを代表にする。画像は ドット絵 3 種・織物と編み物・192×128 の写真風の見本と、場面の中で作る小さな画像。
 * fig・params・track・file-view・lzw-view・client は描画なので対象外
 */

import {
  decodeFrame,
  deinterlace,
  encodeGif,
  type FrameSpec,
  type GifFile,
  type GifSpec,
  interlace,
  interlaceRows,
  PASSES,
  parseGif,
} from '../../../src/lib/imgfmt/gif/gif';
import {
  DICT_MAX,
  decodeLzw,
  dictAt,
  encodeLzw,
  encView,
  type LzwDecoded,
  type LzwEncoded,
  type LzwTrace,
} from '../../../src/lib/imgfmt/gif/lzw';
import { medianCut, quantize, toRgba } from '../../../src/lib/imgfmt/gif/quant';
import { mulberry32 } from '../../../src/lib/num/rng';
import {
  BLOCK_NAME,
  BLOCK_SHORT,
  blockAt,
  blockInfo,
  buildTree,
  dataIndex,
  fileRanges,
  frameView,
  fromBytes,
  fromImage,
  interlacePair,
  MAX_PIXELS,
  progressive,
  stopLabel,
} from '../../../src/tools/gif/model';
import { type Picture, SAMPLES } from '../../../src/tools/gif/samples';
import type { Scenes } from '../support';

/** 記録の配列は余裕を持って作られる（余りの長さは実装の都合）ので、使っている n 個だけ取る */
const trace = (t: LzwTrace) => ({
  n: t.n,
  code: t.code.subarray(0, t.n),
  width: t.width.subarray(0, t.n),
  bit: t.bit.subarray(0, t.n),
  start: t.start.subarray(0, t.n),
  len: t.len.subarray(0, t.n),
  added: t.added.subarray(0, t.n),
});
/** 復号の結果から記録を整える */
const dec = (d: LzwDecoded) => ({ ...d, trace: d.trace && trace(d.trace) });
/** 符号化の結果から、画面で見る値だけを取る */
const enc = (e: LzwEncoded) => ({
  data: e.data,
  bits: e.bits,
  clears: e.clears,
  maxWidth: e.maxWidth,
  trace: trace(e.trace),
});
/** 読み取りの結果の要約: 版・大きさ・フレームの数・壊れた位置・区画の並び */
const brief = (g: GifFile | null) =>
  g && {
    version: g.version,
    size: [g.w, g.h],
    loop: g.loop,
    comment: g.comment,
    brokenAt: g.brokenAt,
    frames: g.frames.map(
      (f) =>
        `${f.x},${f.y} ${f.w}x${f.h} il ${f.interlace} d ${f.disposal}/${f.delay}/${f.transparent} m ${f.minCode} data ${f.data.length}`,
    ),
    blocks: g.blocks.map((b) => `${b.kind}@${b.start}-${b.end}#${b.frame}`).join(' '),
  };
/** 並びの規則で作る画素: 0〜colors-1 の値 */
const pattern = (n: number, colors: number, seed: number): Uint8Array => {
  const r = mulberry32(seed);
  return Uint8Array.from({ length: n }, (_, i) => (i % 40 < 20 ? i % colors : Math.floor(r() * colors)));
};
const PAL4 = Uint8Array.from([0, 0, 0, 255, 0, 0, 0, 255, 0, 255, 255, 255]);
const PAL8 = Uint8Array.from(Array.from({ length: 8 }, (_, i) => [i * 32, 255 - i * 32, (i * 77) % 256]).flat());
const frame = (o: Partial<FrameSpec> & Pick<FrameSpec, 'w' | 'h' | 'idx'>): FrameSpec => ({
  x: 0,
  y: 0,
  disposal: 0,
  delay: 0,
  transparent: -1,
  interlace: false,
  ...o,
});
const spec1 = (): GifSpec => ({
  w: 8,
  h: 8,
  gct: PAL8,
  bg: 1,
  loop: null,
  frames: [frame({ w: 8, h: 8, idx: pattern(64, 8, 3) })],
});
const spec3 = (): GifSpec => ({
  w: 10,
  h: 6,
  gct: PAL4,
  bg: 0,
  loop: 0,
  comment: 'テスト',
  frames: [
    frame({ w: 10, h: 6, idx: pattern(60, 4, 1), delay: 10, disposal: 1 }),
    frame({ x: 2, y: 1, w: 4, h: 3, idx: pattern(12, 8, 2), lct: PAL8, delay: 20, disposal: 2, transparent: 3 }),
    frame({ w: 10, h: 6, idx: pattern(60, 4, 5), delay: 5, disposal: 3, interlace: true }),
  ],
});
const bytes3 = (): Uint8Array => encodeGif(spec3()).bytes;
const bytes1 = (): Uint8Array => encodeGif(spec1()).bytes;

/** 写真風の見本は作るのに時間がかかるので、1 度だけ作って読むだけにする（どの場面も書き換えない） */
let softCache: Picture | null = null;
const soft = (): Picture => {
  softCache ??= SAMPLES.soft();
  return softCache;
};
const softImg = (): Uint8ClampedArray => soft().rgba;
const { w: SOFT_W, h: SOFT_H } = soft();
const sprite = (): Uint8ClampedArray => SAMPLES.rocket().rgba;
const { w: STRIPE_W, h: STRIPE_H } = SAMPLES.tartan();
const stripes = (): Uint8ClampedArray => SAMPLES.tartan().rgba;

const scenes: Scenes = {};

/* samples */
scenes['samples/見本'] = () => Object.fromEntries(Object.entries({ ...SAMPLES, soft }).map(([id, f]) => [id, f()]));

/* quant */
scenes['quant/medianCut'] = () => ({
  sprite4: medianCut(sprite(), 4),
  sprite16: medianCut(sprite(), 16),
  stripes: medianCut(stripes(), 3),
  soft8: medianCut(softImg(), 8),
  one: medianCut(sprite(), 1),
  clear: medianCut(new Uint8ClampedArray(16), 4),
});
scenes['quant/quantize ドット絵'] = () =>
  Object.fromEntries(
    [2, 4, 8, 16].flatMap((colors) =>
      [false, true].map((dither) => [
        `${colors} 色 ${dither ? '拡散' : 'なし'}`,
        quantize(sprite(), 16, 16, { colors, dither }),
      ]),
    ),
  );
scenes['quant/quantize タータンと写真風'] = () => ({
  stripes: quantize(stripes(), STRIPE_W, STRIPE_H, { colors: 4, dither: false }),
  stripes3: quantize(stripes(), STRIPE_W, STRIPE_H, { colors: 3, dither: true }),
  soft16: quantize(softImg(), SOFT_W, SOFT_H, { colors: 16, dither: false }),
  soft16d: quantize(softImg(), SOFT_W, SOFT_H, { colors: 16, dither: true }),
});
scenes['quant/quantize 境目'] = () => ({
  empty: quantize(new Uint8ClampedArray(0), 0, 0, { colors: 4, dither: false }),
  clear: quantize(new Uint8ClampedArray(4 * 4 * 4), 4, 4, { colors: 4, dither: true }),
  oneColor: quantize(new Uint8ClampedArray(16).fill(200), 2, 2, { colors: 2, dither: false }),
  colors1: quantize(sprite(), 16, 16, { colors: 1, dither: false }),
  colors256: quantize(sprite(), 16, 16, { colors: 256, dither: true }),
});
scenes['quant/toRgba'] = () => {
  const q = quantize(sprite(), 16, 16, { colors: 8, dither: false });
  return {
    rgba: toRgba(q.idx, q.pal, q.transparent),
    none: toRgba(q.idx, q.pal, -1),
    small: toRgba(Uint8Array.from([0, 1, 2]), PAL4, 1),
  };
};

/* lzw */
scenes['lzw/encodeLzw 小さな入力'] = () => ({
  m2: enc(encodeLzw(Uint8Array.from([0, 1, 2, 3, 0, 1, 2, 3, 0, 0, 0, 0, 0, 1]), 2)),
  m8: enc(encodeLzw(Uint8Array.from([255, 0, 128, 255, 0, 128, 255]), 8)),
  empty: enc(encodeLzw(new Uint8Array(0), 2)),
  one: enc(encodeLzw(Uint8Array.from([3]), 2)),
  run: enc(encodeLzw(new Uint8Array(40), 2)),
});
scenes['lzw/encodeLzw 辞書が埋まる'] = () => {
  const e = encodeLzw(pattern(12000, 16, 9), 4);
  return { DICT_MAX, ...enc(e) };
};
scenes['lzw/encodeLzw タータン'] = () => {
  const q = quantize(stripes(), STRIPE_W, STRIPE_H, { colors: 4, dither: false });
  return enc(encodeLzw(q.idx, 2));
};
scenes['lzw/decodeLzw 往復'] = () => {
  const out: Record<string, unknown> = {};
  for (const [name, idx, m] of [
    ['小さい', Uint8Array.from([0, 1, 2, 3, 0, 1, 2, 3, 0, 0, 0, 0, 0, 1]), 2],
    ['辞書が埋まる', pattern(12000, 16, 9), 4],
    ['KwKwK', new Uint8Array(30), 2],
  ] as const) {
    const e = encodeLzw(idx, m),
      d = decodeLzw(e.data, m, idx.length, { trace: true });
    out[name] = { same: d.out.every((v, i) => v === idx[i]), ...dec(d) };
  }
  return out;
};
scenes['lzw/decodeLzw 壊れたデータ'] = () => {
  const idx = pattern(300, 4, 4),
    e = encodeLzw(idx, 2),
    cut = e.data.slice(0, 20),
    flipped = e.data.slice();
  flipped[10] ^= 0xff;
  flipped[11] ^= 0x5a;
  return {
    truncated: decodeLzw(cut, 2, 300),
    flipped: decodeLzw(flipped, 2, 300),
    flippedKeep: dec(decodeLzw(flipped, 2, 300, { keepGoing: true, trace: true })),
    want少ない: decodeLzw(e.data, 2, 50),
    want多い: decodeLzw(e.data, 2, 400),
    minCode0: decodeLzw(e.data, 0, 300),
    minCode12: decodeLzw(e.data, 12, 300),
    empty: decodeLzw(new Uint8Array(0), 2, 10),
  };
};
scenes['lzw/encView・dictAt'] = () => {
  const idx = pattern(80, 4, 6),
    e = encodeLzw(idx, 2),
    d = decodeLzw(e.data, 2, 80, { trace: true }),
    tr = d.trace as LzwTrace,
    ev = encView(tr, 4);
  return {
    ev: trace(ev),
    e: [0, 20].map((s) => dictAt(e.trace, idx, 2, s, 'e')),
    d: [0, 20].map((s) => dictAt(tr, d.out, 2, s, 'd')),
    over: dictAt(e.trace, idx, 2, 100000).length,
  };
};

/* gif */
scenes['gif/インターレース'] = () => ({
  PASSES,
  rows: [0, 1, 5, 8, 9, 20].map((h) => interlaceRows(h)),
  il: interlace(
    Uint8Array.from({ length: 36 }, (_, i) => i),
    4,
    9,
  ),
  back: deinterlace(
    interlace(
      Uint8Array.from({ length: 36 }, (_, i) => i),
      4,
      9,
    ),
    4,
    9,
  ),
});
scenes['gif/encodeGif'] = () => {
  const a = encodeGif(spec1()),
    b = encodeGif(spec3());
  return {
    one: { bytes: a.bytes, minCode: a.minCode, order: a.order, lzw: a.lzw.map(enc) },
    three: {
      bytes: b.bytes,
      minCode: b.minCode,
      order: b.order,
      lzw: b.lzw.map((e) => ({ data: e.data, bits: e.bits, clears: e.clears, maxWidth: e.maxWidth, codes: e.trace.n })),
    },
  };
};
scenes['gif/encodeGif 色数ごと'] = () =>
  [2, 3, 4, 5, 16, 17, 256].map((n) => {
    const pal = Uint8Array.from({ length: n * 3 }, (_, i) => (i * 7) % 256);
    return encodeGif({
      w: 4,
      h: 4,
      gct: pal,
      bg: 0,
      loop: null,
      frames: [frame({ w: 4, h: 4, idx: pattern(16, n, 1) })],
    }).bytes;
  });
scenes['gif/encodeGif パレットなし'] = () =>
  encodeGif({
    w: 2,
    h: 2,
    gct: null,
    bg: 0,
    loop: 3,
    frames: [frame({ w: 2, h: 2, idx: Uint8Array.from([0, 1, 1, 0]), lct: PAL4 })],
  }).bytes;
scenes['gif/parseGif'] = () => ({
  one: parseGif(bytes1()),
  three: brief(parseGif(bytes3())),
  gct: parseGif(bytes3())?.gct,
  lct: parseGif(bytes3())?.frames[1].lct,
});
scenes['gif/parseGif 壊れたファイル'] = () => {
  const b = bytes3();
  const junk = new Uint8Array(b.length + 6);
  junk.set(b.subarray(0, 40));
  junk.set([1, 2, 3, 4, 5, 6], 40);
  junk.set(b.subarray(40), 46);
  const bad = b.slice();
  bad[0] = 0x58;
  return {
    short: parseGif(new Uint8Array(5)),
    notGif: parseGif(new Uint8Array(40).fill(7)),
    badSig: parseGif(bad),
    badSigLenient: brief(parseGif(bad, { lenient: true })),
    cut40: brief(parseGif(b.subarray(0, 40))),
    cut80: brief(parseGif(b.subarray(0, 80))),
    cutMid: brief(parseGif(b.subarray(0, Math.floor(b.length / 2)))),
    junk: brief(parseGif(junk)),
    junkLenient: brief(parseGif(junk, { lenient: true })),
    noTrailer: brief(parseGif(b.subarray(0, b.length - 1))),
  };
};
scenes['gif/decodeFrame'] = () => {
  const g = parseGif(bytes3());
  if (!g) return null;
  return g.frames.map((f) => {
    const d = decodeFrame(f);
    return { idx: d.idx, lzw: dec(d.lzw) };
  });
};

/* model */
scenes['model/表'] = () => ({ MAX_PIXELS, BLOCK_NAME, BLOCK_SHORT });
scenes['model/fromImage'] = () => {
  const out: Record<string, unknown> = {};
  for (const [name, rgba, w, h, colors, dither] of [
    ['ドット絵', sprite(), 16, 16, 16, false],
    ['ドット絵 4 色 拡散', sprite(), 16, 16, 4, true],
    ['タータン', stripes(), STRIPE_W, STRIPE_H, 8, false],
  ] as const) {
    const M = fromImage(rgba, w, h, { colors, dither }, name);
    out[name] = { ...M, file: brief(M.file), views: M.views.size };
  }
  return out;
};
scenes['model/fromBytes'] = () => {
  const ok = fromBytes(bytes3(), 'a.gif');
  const huge = bytes1().slice();
  huge[6] = huge[8] = 0xff;
  huge[7] = huge[9] = 0xff;
  const noFrame = bytes1().slice(0, 13 + 24);
  return {
    ok: typeof ok === 'string' ? ok : { ...ok, file: brief(ok.file), views: ok.views.size },
    notGif: fromBytes(new Uint8Array(30), 'x'),
    huge: fromBytes(huge, 'h'),
    noFrame: fromBytes(noFrame, 'n'),
  };
};
scenes['model/frameView・interlacePair'] = () => {
  const M = fromBytes(bytes3(), 'a.gif');
  if (typeof M === 'string') return M;
  const views = [0, 1, 2].map((i) => frameView(M, i));
  return {
    views: views.map((v) => ({
      i: v.i,
      pal: v.pal,
      colors: v.colors,
      m: v.m,
      order: v.order,
      idx: v.idx,
      rows: v.rows,
      dec: { ...v.dec, out: undefined, trace: undefined },
      enc: v.i === 0 ? trace(v.enc) : v.enc.n,
      tr: v.i === 0 ? trace(v.tr) : v.tr.n,
    })),
    cached: frameView(M, 1) === views[1],
    pairs: views.slice(1).map((v) => interlacePair(v)),
    count: M.views.size,
  };
};
scenes['model/frameView 保持の上限'] = () => {
  const frames = Array.from({ length: 10 }, (_, i) => frame({ w: 2, h: 2, idx: Uint8Array.from([i % 4, 1, 2, 3]) }));
  const M = fromBytes(encodeGif({ w: 2, h: 2, gct: PAL4, bg: 0, loop: 0, frames }).bytes, 'many');
  if (typeof M === 'string') return M;
  for (let i = 0; i < 10; i++) frameView(M, i);
  return { n: M.n, kept: [...M.views.keys()] };
};
scenes['model/progressive'] = () => {
  const idx = pattern(8 * 12, 4, 8),
    il = encodeLzw(interlace(idx, 8, 12), 2),
    cut = (k: number) => il.data.slice(0, k);
  return [0, 4, 10, 20, il.data.length].map((k) => {
    const r = progressive(cut(k), 2, 8, 12);
    return { k, rows: r.rows, px: Array.from(r.px) };
  });
};
scenes['model/stopLabel'] = () => (['eoi', 'end', 'bad-code', 'full', 'bad-min'] as const).map(stopLabel);
scenes['model/buildTree'] = () => {
  const idx = pattern(60, 4, 12),
    e = encodeLzw(idx, 2),
    ents = dictAt(e.trace, idx, 2, e.trace.n - 1, 'e'),
    flat = (t: ReturnType<typeof buildTree>) => ({
      leaves: t.leaves,
      depth: t.depth,
      nodes: t.nodes.map((n) => `${n.code}:${n.v} p${n.parent} d${n.d} x${n.x}`).join(' '),
    });
  return {
    ents: ents.length,
    all: flat(buildTree(ents, 4, 4, 1000)),
    capped: flat(buildTree(ents, 4, 4, 5)),
    empty: flat(buildTree([], 4, 4, 10)),
    manyColors: buildTree(ents, 4, 100, 1000).nodes.length,
  };
};
scenes['model/ファイルの区画'] = () => {
  const M = fromBytes(bytes3(), 'a.gif');
  if (typeof M === 'string') return M;
  const g = M.file;
  return {
    ranges: fileRanges(M),
    at: [0, 6, 13, 30, 60, 100, M.bytes.length - 1, M.bytes.length, -1].map((o) => [o, blockAt(M, o)]),
    info: g.blocks.map((_, i) => blockInfo(M, i)),
    dataIndex: g.frames.map((f) =>
      [f.dataStart, f.dataStart + 1, f.dataStart + 5, f.dataEnd - 1, f.dataEnd].map((o) => dataIndex(M, f, o)),
    ),
  };
};

export default scenes;
