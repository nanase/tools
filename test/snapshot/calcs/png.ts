/**
 * png の計算の固定。adam7・adler32・bits・filter・huffman・deflate・inflate・zlib・trace（符号化と復号の部品）、
 * png（符号化・復号・壊れたファイル）・model（ページに見せる値のまとめ・行と画素の対応）・samples（見本の画素）、
 * ladder の distLabel。画像は 5×3〜16×12 程度で、壊れたファイルは正しいファイルから作る。
 * 対象外は client・worker・params・theory（画面と説明）と、Ladder クラス（DOM の描画）、huff・filemap・tables（表）
 */
import { createHash } from 'node:crypto';
import { crc32 } from '../../../src/lib/imgfmt/crc32';
import { ADAM7, adam7Passes, adam7PassOf, passToImage, singlePass } from '../../../src/lib/imgfmt/png/adam7';
import { adler32, adler32Update } from '../../../src/lib/imgfmt/png/adler32';
import { BitReader, BitWriter } from '../../../src/lib/imgfmt/png/bits';
import { deflate, LEVELS, storedBits } from '../../../src/lib/imgfmt/png/deflate';
import {
  FILTER_NAMES,
  type FilterMode,
  type FilterType,
  filterImage,
  filterRow,
  paeth,
  unfilterImage,
  unfilterRow,
} from '../../../src/lib/imgfmt/png/filter';
import { buildDecoder, canonicalCodes, codeLengths, MAX_BITS, reverseBits } from '../../../src/lib/imgfmt/png/huffman';
import { InflateError, inflate } from '../../../src/lib/imgfmt/png/inflate';
import {
  CHANNELS,
  type ColorType,
  DEPTHS,
  decodePng,
  encodePng,
  idatToFile,
  type Layout,
  PNG_SIGNATURE,
  PngError,
  pngLayout,
} from '../../../src/lib/imgfmt/png/png';
import {
  CHART_BAND,
  CHART_FILTERS,
  CHART_H,
  CHART_W,
  chart,
  ISLAND_H,
  ISLAND_W,
  island,
  PHOTO_H,
  PHOTO_W,
  photo,
  SAMPLES,
  SCREEN_H,
  SCREEN_W,
  SODA_H,
  SODA_W,
  screen,
  soda,
} from '../../../src/lib/imgfmt/png/samples';
import {
  emptyTokens,
  TK_END,
  TK_LIT,
  TK_MATCH,
  TK_STORED,
  TokenLog,
  tokenAt,
  tokenAtBit,
  tokenAtPos,
  tokenBytes,
} from '../../../src/lib/imgfmt/png/trace';
import { flevelOf, parseZlibHeader, zlibCompress, zlibDecompress } from '../../../src/lib/imgfmt/png/zlib';
import { mulberry32 } from '../../../src/lib/num/rng';
import { distLabel } from '../../../src/tools/png/ladder';
import {
  bitsPerPixelMap,
  bytePixels,
  CMP_MODES,
  channelOf,
  compare,
  type EncOpts,
  encodeModel,
  FILE_MAX_PIXELS,
  fileModel,
  filterAll,
  filterName,
  type Model,
  passMap,
  pixelByte,
  pixelRow,
  posRow,
  rawRowPos,
  residualImage,
  rowPass,
  rowPixelXY,
  rowStartPos,
  sgn,
} from '../../../src/tools/png/model';
import type { Scenes } from '../support';

const row = (...v: (number | string | boolean | null)[]) =>
  v.map((x) => (typeof x === 'number' ? Number(x.toPrecision(6)) : String(x))).join(' ');
/** 配列の内容の短い指紋 */
const hx = (a: ArrayLike<number>): string =>
  createHash('sha1')
    .update(JSON.stringify(Array.from(a)))
    .digest('hex')
    .slice(0, 10);
const bytes = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const u8 = (a: ArrayLike<number>) => Uint8Array.from(a);
const seeded = (n: number, seed: number): Uint8Array => {
  const r = mulberry32(seed);
  return Uint8Array.from({ length: n }, () => Math.floor(r() * 256));
};
const TEXT = bytes('the quick brown fox jumps over the lazy dog. '.repeat(6));
const MIXED = (() => {
  const a = new Uint8Array(1500);
  a.set(TEXT.subarray(0, 270), 0);
  a.set(seeded(400, 5), 270);
  a.set(TEXT.subarray(0, 200), 700);
  for (let i = 900; i < 1500; i++) a[i] = (i >> 5) & 7;
  return a;
})();
const DATA: Record<string, Uint8Array> = {
  空: new Uint8Array(0),
  '1 バイト': u8([65]),
  abc: bytes('abc'),
  繰り返し: bytes('abc'.repeat(100)),
  文章: TEXT,
  乱数: seeded(300, 3),
  零: new Uint8Array(800),
  傾き: Uint8Array.from({ length: 400 }, (_, i) => i & 255),
  混在: MIXED,
};
const kinds = (t: { count: number; kind: Uint8Array }) => {
  const c = [0, 0, 0, 0];
  for (let i = 0; i < t.count; i++) c[t.kind[i]]++;
  return c.join('/');
};
const blockRows = (b: ReturnType<typeof deflate>['trace']) =>
  (b?.blocks ?? []).map((k) =>
    row(
      k.type,
      k.final,
      k.start,
      k.end,
      k.headerBits,
      k.srcStart,
      k.srcEnd,
      k.tokenStart,
      k.tokenEnd,
      k.hlit,
      k.hdist,
      k.hclen,
      k.sizes ? `${k.sizes.stored}/${k.sizes.fixed}/${k.sizes.dynamic}` : '-',
    ),
  );
const dsum = (r: ReturnType<typeof deflate>) =>
  row(r.data.length, hx(r.data), r.bits, r.trace ? `${r.trace.tokens.count} ${kinds(r.trace.tokens)}` : '記録なし');

const scenes: Scenes = {};

/* adam7 */
scenes['adam7/パス'] = () => ({
  ADAM7,
  sizes: [
    [1, 1],
    [2, 2],
    [5, 3],
    [8, 8],
    [9, 9],
    [16, 12],
    [0, 4],
  ].map(([w, h]) => adam7Passes(w, h).map((p) => row(p.pass, p.w, p.h))),
  single: singlePass(7, 5),
  toImage: [
    [0, 0],
    [3, 2],
    [10, 1],
  ].map(([x, y]) => passToImage(adam7Passes(40, 40)[4], x, y)),
});
scenes['adam7/画素のパス'] = () => {
  const out: string[] = [];
  for (let y = 0; y < 8; y++) out.push(Array.from({ length: 8 }, (_, x) => adam7PassOf(x, y)).join(''));
  return { block: out, wrap: [8, 9, 12, 13, 17, 100].map((x) => adam7PassOf(x, x + 3)) };
};

/* adler32 */
scenes['adler32/値'] = () => ({
  empty: adler32(new Uint8Array(0)),
  wiki: adler32(bytes('Wikipedia')),
  one: adler32(u8([255])),
  zeros: adler32(new Uint8Array(70000)),
  ff: adler32(new Uint8Array(6000).fill(255)),
  seeded: adler32(seeded(12000, 9)),
  range: [adler32(TEXT, 5, 50), adler32(TEXT, 10, 10), adler32(TEXT, 0, 3)],
  array: adler32([1, 2, 3, 4]),
});
scenes['adler32/続けて計算'] = () => {
  const d = seeded(9000, 4),
    a = adler32Update(1, d, 0, 5552),
    b = adler32Update(a, d, 5552, 9000);
  return { whole: adler32(d), split: b, same: b === adler32(d), start: adler32Update(0x00010001, d, 0, 10) };
};

/* bits */
scenes['bits/書き手'] = () => {
  const w = new BitWriter();
  const log: number[] = [w.bits];
  w.put(1, 1);
  w.put(0b101, 3);
  log.push(w.bits);
  w.put(0xabcd, 16);
  log.push(w.bits);
  const pad = w.align();
  log.push(pad, w.bits);
  w.bytes(u8([1, 2, 3, 4, 5]), 1, 4);
  log.push(w.bits);
  w.put(0x1ffffff, 24);
  w.put(0, 0);
  w.put(7, 3);
  log.push(w.bits);
  const o = w.out();
  return { log, out: Array.from(o), size: o.length };
};
scenes['bits/大きく書く'] = () => {
  const w = new BitWriter();
  for (let i = 0; i < 20000; i++) w.put(i & 0x1fff, 13);
  w.bytes(seeded(70000, 2));
  const o = w.out();
  return { bits: w.bits, n: o.length, sha: hx(o) };
};
scenes['bits/読み手'] = () => {
  const r = new BitReader(u8([0b10110010, 0xff, 0x0f]), 0);
  const log: unknown[] = [r.left, r.bit(), r.read(3), r.pos];
  r.align();
  log.push(r.pos, r.read(8), r.read(4), r.left, r.over);
  r.read(10);
  log.push(r.pos, r.over, r.left, r.bit(), r.read(5));
  const r2 = new BitReader(u8([0xa5, 0x5a]), 5);
  log.push(r2.read(7), r2.pos, r2.end, r2.read(0));
  return log;
};

/* filter */
const IMG = (w: number, h: number, bpp: number): Uint8Array => {
  const r = mulberry32(11),
    a = new Uint8Array(w * h * bpp);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w * bpp; x++)
      a[y * w * bpp + x] = ((x * 5 + y * 9 + (x >> 2) * y) ^ Math.floor(r() * 12)) & 255;
  return a;
};
scenes['filter/paeth'] = () => ({
  names: FILTER_NAMES,
  p: [
    [0, 0, 0],
    [10, 20, 30],
    [30, 20, 10],
    [20, 20, 20],
    [255, 0, 0],
    [0, 255, 255],
    [100, 100, 50],
    [50, 100, 100],
    [128, 127, 0],
  ].map(([a, b, c]) => paeth(a, b, c)),
});
scenes['filter/filterRow と unfilterRow'] = () => {
  const cur = IMG(6, 1, 3),
    prev = IMG(6, 2, 3).subarray(18);
  const out: Record<string, unknown> = {};
  for (const t of [0, 1, 2, 3, 4] as FilterType[])
    for (const [name, p] of [
      ['上なし', null],
      ['上あり', prev],
    ] as const) {
      const f = new Uint8Array(18),
        sum = filterRow(t, cur, 0, p, 0, 18, 3, f, 0),
        back = Uint8Array.from(f);
      unfilterRow(t, back, 0, p, 0, 18, 3);
      out[`${FILTER_NAMES[t]} ${name}`] = row(sum, Array.from(f).join(','), String(back.every((v, i) => v === cur[i])));
    }
  const half = new Uint8Array(5);
  filterRow(1, u8([9, 8, 7, 6, 5, 4]), 1, null, 0, 5, 1, half, 0);
  out.offset = Array.from(half);
  return out;
};
scenes['filter/filterImage'] = () => {
  const out: Record<string, unknown> = {};
  for (const [name, w, h, bpp] of [
    ['RGB', 6, 5, 3],
    ['グレー', 7, 4, 1],
    ['半バイト', 3, 4, 0.5],
  ] as const) {
    const rb = Math.ceil(w * bpp),
      raw = IMG(rb, h, 1);
    for (const m of [0, 1, 2, 3, 4, 'adaptive'] as FilterMode[]) {
      const f = filterImage(raw, rb, h, bpp, m);
      out[`${name} ${m}`] = row(hx(f.data), Array.from(f.types).join(''), f.sums.slice(0, 5).join(','));
    }
  }
  return out;
};
scenes['filter/unfilterImage'] = () => {
  const w = 5,
    h = 4,
    bpp = 3,
    rb = w * bpp,
    raw = IMG(rb, h, 1),
    out: Record<string, unknown> = {};
  const un = (name: string, data: Uint8Array, keep = false) => {
    const u = unfilterImage(data, rb, h, bpp, keep);
    out[name] = row(
      u.rows,
      u.partial,
      u.badRow,
      Array.from(u.types).join(','),
      hx(u.raw),
      String(u.raw.every((v, i) => v === raw[i])),
    );
  };
  for (const m of [0, 1, 2, 3, 4, 'adaptive'] as FilterMode[]) un(`往復 ${m}`, filterImage(raw, rb, h, bpp, m).data);
  const f = filterImage(raw, rb, h, bpp, 'adaptive').data;
  un('途中で切れる', f.subarray(0, 2 * (rb + 1) + 7));
  un('行の頭で切れる', f.subarray(0, 2 * (rb + 1)));
  un('空', f.subarray(0, 0));
  const bad = Uint8Array.from(f);
  bad[rb + 1] = 9;
  un('不正な種類', bad);
  un('不正な種類を続ける', bad, true);
  return out;
};

/* huffman */
const FIB = [1, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233, 377, 610, 987, 1597, 2584, 4181, 6765];
const FREQS: Record<string, number[]> = {
  なし: [0, 0, 0, 0],
  '1 種': [0, 7, 0, 0],
  '2 種': [3, 0, 5, 0],
  同じ: [4, 4, 4, 4, 4, 4, 4, 4],
  偏り: [100, 50, 25, 12, 6, 3, 1, 1],
  フィボナッチ: FIB,
  長い: Array.from({ length: 40 }, (_, i) => (i % 7) + 1 + (i === 3 ? 400 : 0)),
};
scenes['huffman/codeLengths'] = () =>
  Object.fromEntries(
    Object.entries(FREQS).flatMap(([k, f]) => [
      [`${k} 15`, Array.from(codeLengths(f, 15)).join(',')],
      [`${k} 7`, Array.from(codeLengths(f, 7)).join(',')],
      [`${k} 4`, Array.from(codeLengths(f, f.length > 16 ? 6 : 4)).join(',')],
    ]),
  );
scenes['huffman/正準符号'] = () => ({
  max: MAX_BITS,
  rfc: Array.from(canonicalCodes([3, 3, 3, 3, 3, 2, 4, 4])),
  zero: Array.from(canonicalCodes([0, 0, 0])),
  lens: Array.from(canonicalCodes(codeLengths(FREQS.偏り, 15))),
  reverse: [
    [0b1, 1],
    [0b110, 3],
    [0b1011, 4],
    [0x1234, 16],
    [5, 0],
  ].map(([v, n]) => reverseBits(v, n)),
});
scenes['huffman/復号表'] = () => {
  const cases: Record<string, number[]> = {
    完全: [2, 1, 3, 3],
    不完全: [2, 2, 3],
    多すぎ: [1, 1, 1],
    空: [0, 0, 0],
    '1 つ': [0, 1, 0],
  };
  return Object.fromEntries(
    Object.entries(cases).map(([k, l]) => {
      const d = buildDecoder(l);
      return [k, row(d.left, Array.from(d.count).join(','), Array.from(d.symbol).join(','))];
    }),
  );
};

/* deflate */
scenes['deflate/レベル表と stored'] = () => ({
  LEVELS,
  stored: [
    [0, 0],
    [1, 0],
    [100, 3],
    [65535, 0],
    [65536, 5],
    [200000, 7],
  ].map(([n, b]) => storedBits(n, b)),
});
scenes['deflate/データごと'] = () =>
  Object.fromEntries(Object.entries(DATA).map(([k, d]) => [k, [1, 6].map((level) => dsum(deflate(d, { level })))]));
scenes['deflate/レベルごと'] = () =>
  Object.fromEntries(Array.from({ length: 10 }, (_, level) => [level, dsum(deflate(MIXED, { level }))]));
scenes['deflate/ブロックの分け'] = () =>
  Object.fromEntries(
    [200, 700, 100000].map((blockSymbols) => [blockSymbols, blockRows(deflate(MIXED, { blockSymbols }).trace)]),
  );
scenes['deflate/ブロックの種類'] = () =>
  Object.fromEntries(
    Object.entries(DATA).map(([k, d]) => [k, blockRows(deflate(d, { level: 6, blockSymbols: 120 }).trace)]),
  );
scenes['deflate/記録の中身'] = () => {
  const r = deflate(bytes('abcabcabcXYabc'), { level: 6 });
  return { dsum: dsum(r), tokens: r.trace?.tokens };
};
scenes['deflate/stored の記録'] = () => {
  const r = deflate(bytes('hello'), { level: 0 });
  return { dsum: dsum(r), blocks: r.trace?.blocks, tokens: r.trace?.tokens };
};
scenes['deflate/記録なしと範囲外'] = () => ({
  noTrace: dsum(deflate(MIXED, { trace: false })),
  low: dsum(deflate(MIXED, { level: -4 })),
  high: dsum(deflate(MIXED, { level: 12 })),
  round: dsum(deflate(MIXED, { level: 3.6 })),
  syms0: dsum(deflate(TEXT, { blockSymbols: 0 })),
});
scenes['deflate/大きなデータ'] = () => {
  const big = new Uint8Array(70000);
  for (let i = 0; i < big.length; i++) big[i] = (i * 31) ^ (i >> 7);
  return {
    stored: dsum(deflate(big, { level: 0 })),
    fast: dsum(deflate(big, { level: 1 })),
    blocks: blockRows(deflate(big, { level: 0 }).trace),
  };
};

/* inflate */
const bw = (f: (w: BitWriter) => void): Uint8Array => {
  const w = new BitWriter();
  f(w);
  return w.out();
};
/** 固定ハフマン符号の記号 sym（0〜287）を書く */
const fixedSym = (w: BitWriter, sym: number): void => {
  if (sym < 144) w.put(reverseBits(0x30 + sym, 8), 8);
  else if (sym < 256) w.put(reverseBits(0x190 + sym - 144, 9), 9);
  else if (sym < 280) w.put(reverseBits(sym - 256, 7), 7);
  else w.put(reverseBits(0xc0 + sym - 280, 8), 8);
};
const fixedHead = (w: BitWriter) => {
  w.put(1, 1);
  w.put(1, 2);
};
const BROKEN: Record<string, Uint8Array> = {
  空: new Uint8Array(0),
  正しい固定: bw((w) => {
    fixedHead(w);
    fixedSym(w, 97);
    fixedSym(w, 256);
  }),
  '種類 3': bw((w) => {
    w.put(1, 1);
    w.put(3, 2);
  }),
  'stored の不一致': bw((w) => {
    w.put(1, 1);
    w.put(0, 2);
    w.align();
    w.put(5, 16);
    w.put(5, 16);
  }),
  'stored の途切れ': bw((w) => {
    w.put(1, 1);
    w.put(0, 2);
    w.align();
    w.put(10, 16);
    w.put(~10 & 0xffff, 16);
    w.bytes(u8([1, 2, 3]));
  }),
  符号の数: bw((w) => {
    w.put(1, 1);
    w.put(2, 2);
    w.put(30, 5);
    w.put(0, 9);
  }),
  符号長の符号: bw((w) => {
    w.put(1, 1);
    w.put(2, 2);
    w.put(0, 5);
    w.put(0, 5);
    w.put(0, 4);
    for (let i = 0; i < 4; i++) w.put(1, 3);
  }),
  繰り返しの前なし: bw((w) => {
    w.put(1, 1);
    w.put(2, 2);
    w.put(0, 14);
    for (let i = 0; i < 4; i++) w.put(2, 3);
    w.put(reverseBits(1, 2), 2);
    w.put(0, 2);
  }),
  終わりなし: bw((w) => {
    w.put(1, 1);
    w.put(2, 2);
    w.put(0, 14);
    for (const l of [0, 0, 1, 1]) w.put(l, 3);
    w.put(1, 1);
    w.put(127, 7);
    w.put(1, 1);
    w.put(109, 7);
    w.put(0, 1);
  }),
  使えない長さ: bw((w) => {
    fixedHead(w);
    fixedSym(w, 97);
    fixedSym(w, 286);
  }),
  使えない距離: bw((w) => {
    fixedHead(w);
    fixedSym(w, 97);
    fixedSym(w, 257);
    w.put(reverseBits(30, 5), 5);
  }),
  遠すぎる距離: bw((w) => {
    fixedHead(w);
    fixedSym(w, 257);
    w.put(0, 5);
    fixedSym(w, 256);
  }),
  途中で切れる: bw((w) => {
    fixedHead(w);
    fixedSym(w, 97);
    fixedSym(w, 98);
  }),
};
const inflateRow = (src: Uint8Array, o: Parameters<typeof inflate>[1] = {}) => {
  const r = inflate(src, { tolerant: true, trace: false, ...o });
  return row(r.done, r.bits, r.data.length, r.error?.reason ?? '-', r.error?.bit ?? '-', hx(r.data));
};
scenes['inflate/往復'] = () =>
  Object.fromEntries(
    Object.entries(DATA).map(([k, d]) => [
      k,
      [0, 1, 6, 9].map((level) => {
        const e = deflate(d, { level }),
          r = inflate(e.data);
        return row(
          r.done,
          r.bits === e.bits,
          r.data.length === d.length && r.data.every((v, i) => v === d[i]),
          r.trace && e.trace ? `${r.trace.tokens.count === e.trace.tokens.count} ${kinds(r.trace.tokens)}` : '-',
        );
      }),
    ]),
  );
scenes['inflate/記録'] = () => {
  const r = inflate(deflate(bytes('abcabcabcXYabc'), { level: 6 }).data);
  return { done: r.done, bits: r.bits, error: r.error, blocks: blockRows(r.trace), tokens: r.trace?.tokens };
};
scenes['inflate/壊れた流れ'] = () =>
  Object.fromEntries(
    Object.entries(BROKEN).map(([k, d]) => {
      let strict = '-';
      try {
        inflate(d, { trace: false });
      } catch (e) {
        strict = e instanceof InflateError ? `${e.reason} ${e.bit} ${e.message}` : String(e);
      }
      return [k, { tolerant: inflateRow(d), strict }];
    }),
  );
scenes['inflate/1 か所ずつ壊す'] = () => {
  const src = deflate(TEXT, { level: 6 }).data,
    r = mulberry32(21),
    out: string[] = [];
  for (let i = 0; i < 14; i++) {
    const d = Uint8Array.from(src),
      p = Math.floor(r() * d.length);
    d[p] ^= 1 << Math.floor(r() * 8);
    out.push(`${p} ${inflateRow(d)}`);
  }
  for (const n of [1, 5, 20, src.length - 2]) out.push(`切る ${n} ${inflateRow(src.subarray(0, n))}`);
  return out;
};
scenes['inflate/動的ブロックの壊れ'] = () => {
  const src = deflate(MIXED, { level: 9, blockSymbols: 700 }).data,
    r = mulberry32(8),
    out: string[] = [];
  for (let i = 0; i < 24; i++) {
    const d = Uint8Array.from(src),
      p = 1 + Math.floor(r() * 18);
    d[p] ^= 1 << Math.floor(r() * 8);
    out.push(`${p} ${inflateRow(d)}`);
  }
  return out;
};
scenes['inflate/オプション'] = () => {
  const d = DATA.混在,
    e = deflate(d, { level: 6 }).data,
    shifted = bw((w) => {
      w.put(5, 3);
      w.bytes(e);
    });
  const r = inflate(e, { trace: false });
  return {
    maxOut: [10, 500, d.length, d.length + 1].map((m) => inflateRow(e, { maxOut: m })),
    startBit: inflateRow(shifted, { startBit: 3 }),
    startBitWrong: inflateRow(shifted, { startBit: 0 }),
    noTrace: [r.trace, r.done],
    strictMaxOut: (() => {
      try {
        inflate(e, { maxOut: 10 });
        return '-';
      } catch (x) {
        return x instanceof InflateError ? x.reason : String(x);
      }
    })(),
  };
};

/* zlib */
scenes['zlib/頭'] = () => ({
  headers: [
    [0x78, 0x9c],
    [0x78, 0xda],
    [0x78, 0x00],
    [0x88, 0x1c],
    [0x78, 0xbb],
  ].map(([c, f]) => parseZlibHeader(c, f)),
  flevel: Array.from({ length: 10 }, (_, i) => flevelOf(i)),
});
scenes['zlib/符号化'] = () =>
  Object.fromEntries(
    ['空', 'abc', '文章', '混在'].map((k) => [
      k,
      [0, 6, 9].map((level) => {
        const z = zlibCompress(DATA[k], { level, trace: false });
        return row(
          z.bytes.length,
          hx(z.bytes),
          z.bytes[0],
          z.bytes[1],
          z.header.flevel,
          z.header.checkOk,
          z.adler,
          z.deflate.bits,
        );
      }),
    ]),
  );
scenes['zlib/復号'] = () => {
  const z = zlibCompress(MIXED, { level: 6 }).bytes,
    out: Record<string, unknown> = {};
  const dec = (name: string, src: Uint8Array, tolerant: boolean) => {
    try {
      const r = zlibDecompress(src, { tolerant, trace: false });
      out[name] = row(
        r.data.length,
        hx(r.data),
        r.header ? `${r.header.cm}/${r.header.cinfo}/${r.header.fdict}/${r.header.checkOk}` : 'なし',
        r.adlerStored ?? 'なし',
        r.adlerActual,
        r.adlerOk,
        r.end,
        r.inflate.done,
        r.error ? `${r.error.reason} ${r.error.bit}` : '-',
      );
    } catch (e) {
      out[name] = e instanceof InflateError ? `例外 ${e.reason} ${e.bit}` : String(e);
    }
  };
  dec('正しい', z, false);
  const after = new Uint8Array(z.length + 7);
  after.set(z);
  dec('後ろに余り', after, false);
  const ad = Uint8Array.from(z);
  ad[ad.length - 1] ^= 1;
  dec('Adler の違い', ad, false);
  dec('Adler が足りない', z.subarray(0, z.length - 2), true);
  dec('Adler が足りない 厳しく', z.subarray(0, z.length - 2), false);
  dec('途中で切れる', z.subarray(0, 20), true);
  dec('途中で切れる 厳しく', z.subarray(0, 20), false);
  dec('1 バイト', z.subarray(0, 1), true);
  dec('空', new Uint8Array(0), false);
  for (const [name, c, f] of [
    ['方式 7', 0x77, 0x9c],
    ['窓 8', 0x88, 0x1c],
    ['FCHECK', 0x78, 0x9d],
    ['辞書', 0x78, 0xbb],
  ] as const) {
    const b = Uint8Array.from(z);
    b[0] = c;
    b[1] = f;
    dec(`${name} 寛容`, b, true);
    dec(`${name} 厳しく`, b, false);
  }
  return out;
};

/* trace */
scenes['trace/記録の入れ物'] = () => {
  const log = new TokenLog(2);
  for (let i = 0; i < 40; i++) log.push(TK_LIT, i, i * 8, 97 + (i % 26), 0x30 + i, 8);
  const m = log.push(TK_MATCH, 40, 320, 260, 3, 7);
  log.setLen(12, 3, 2);
  log.setDist(5, 9, 5, 100, 2, 1);
  log.block = 1;
  log.push(TK_END, 52, 340, 256, 0, 7);
  log.push(TK_STORED, 52, 347, 0, 0, 0);
  log.setLen(9, 0, 0);
  log.setBits(72);
  const t = log.finish();
  const empty = emptyTokens();
  return {
    count: log.count,
    m,
    sizes: [t.kind.length, t.nbits.length],
    at: [40, 42].map((i) => tokenAt(t, i)),
    bytes: [0, 40, 41, 42].map((i) => tokenBytes(t, i)),
    atBit: [0, 7, 8, 319, 320, 330, 345, 347, 400, -1].map((b) => tokenAtBit(t, b)),
    atPos: [0, 10, 39, 40, 51, 52, 60, 61, 100, -1].map((p) => tokenAtPos(t, p)),
    empty: [empty.count, tokenAtBit(empty, 3), tokenAtPos(empty, 3)],
    kinds: [TK_LIT, TK_MATCH, TK_END, TK_STORED],
  };
};
scenes['trace/符号化の記録を引く'] = () => {
  const r = deflate(TEXT, { level: 6 }),
    t = (r.trace ?? { tokens: emptyTokens() }).tokens;
  const mid = t.count >> 1;
  return {
    count: t.count,
    mid: tokenAt(t, mid),
    first: tokenAt(t, 0),
    end: tokenAt(t, t.count - 1),
    bitHit: [t.bit[mid], t.bit[mid] + t.nbits[mid] - 1, t.bit[mid] + t.nbits[mid]].map((b) => tokenAtBit(t, b) - mid),
    posHit: [t.pos[mid], t.pos[mid] + tokenBytes(t, mid) - 1, TEXT.length - 1, TEXT.length].map((p) =>
      tokenAtPos(t, p),
    ),
  };
};

/* png */
const rgbaImage = (w: number, h: number, alpha = false): Uint8ClampedArray => {
  const r = mulberry32(w * 31 + h),
    d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      d[i] = (x * 255) / Math.max(1, w - 1);
      d[i + 1] = (y * 255) / Math.max(1, h - 1);
      d[i + 2] = x > w / 2 ? 200 : Math.floor(r() * 40);
      d[i + 3] = alpha ? ((x + y) % 5 === 0 ? 0 : x % 3 === 0 ? 128 : 255) : 255;
    }
  return d;
};
const fewColors = (w: number, h: number, n: number): Uint8ClampedArray => {
  const pal = [
      [255, 0, 0, 255],
      [0, 255, 0, 255],
      [0, 0, 255, 255],
      [255, 255, 0, 128],
      [0, 0, 0, 0],
      [9, 9, 9, 255],
      ...Array.from({ length: 30 }, (_, i) => [i * 8, 255 - i * 8, 7, 255]),
    ],
    d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) d.set(pal[(i * 7 + (i >> 2)) % n], i * 4);
  return d;
};
const chunk = (type: string, data: ArrayLike<number>): Uint8Array => {
  const c = new Uint8Array(12 + data.length),
    dv = new DataView(c.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) c[4 + i] = type.charCodeAt(i);
  c.set(data, 8);
  dv.setUint32(8 + data.length, crc32(c, 4, 8 + data.length));
  return c;
};
const cat = (...a: Uint8Array[]): Uint8Array => {
  const o = new Uint8Array(a.reduce((s, x) => s + x.length, 0));
  let p = 0;
  for (const x of a) {
    o.set(x, p);
    p += x.length;
  }
  return o;
};
const ihdrOf = (w: number, h: number, depth: number, ct: number, il = 0): Uint8Array => {
  const d = new Uint8Array(13),
    dv = new DataView(d.buffer);
  dv.setUint32(0, w);
  dv.setUint32(4, h);
  d[8] = depth;
  d[9] = ct;
  d[12] = il;
  return d;
};
const IEND = chunk('IEND', new Uint8Array(0));
interface Mk {
  w: number;
  h: number;
  ct: ColorType;
  depth: number;
  il?: boolean;
  plte?: number | null;
  trns?: Uint8Array;
  edit?: (filtered: Uint8Array, L: Layout) => void;
  before?: Uint8Array[];
  iend?: boolean;
  split?: number;
  /** IHDR に書く大きさ（中身と食い違わせる） */
  claim?: [number, number];
}
/** 決まった中身から正しい PNG（または、1 か所だけ壊した PNG）を作る */
const mkPng = (o: Mk): Uint8Array => {
  const L = pngLayout(o.w, o.h, o.ct, o.depth, o.il ?? false),
    raw = Uint8Array.from({ length: L.rawSize }, (_, i) => (i * 37 + (i >> 3) * 11 + 5) & 255);
  if (o.ct === 3 && o.plte != null) for (let i = 0; i < raw.length; i++) raw[i] &= (1 << o.depth) - 1;
  const f = filterAll(L, raw, 'adaptive').data;
  o.edit?.(f, L);
  const z = zlibCompress(f, { level: 6, trace: false }).bytes;
  const idat: Uint8Array[] = [];
  const n = o.split ?? z.length;
  for (let p = 0; p < z.length; p += n) idat.push(chunk('IDAT', z.subarray(p, p + n)));
  return cat(
    PNG_SIGNATURE,
    chunk('IHDR', ihdrOf(o.claim?.[0] ?? o.w, o.claim?.[1] ?? o.h, o.depth, o.ct, o.il ? 1 : 0)),
    ...(o.plte
      ? [
          chunk(
            'PLTE',
            Uint8Array.from({ length: o.plte * 3 }, (_, i) => (i * 29) & 255),
          ),
        ]
      : []),
    ...(o.trns ? [chunk('tRNS', o.trns)] : []),
    ...(o.before ?? []),
    ...idat,
    ...(o.iend === false ? [] : [IEND]),
  );
};
const decRow = (src: Uint8Array, opts: Parameters<typeof decodePng>[1] = {}): string => {
  try {
    const d = decodePng(src, { trace: false, ...opts });
    return row(
      d.width,
      d.height,
      d.bitDepth,
      d.colorType,
      d.interlace,
      hx(d.rgba),
      d.rows,
      d.complete,
      d.issues.map((i) => i.reason).join('+') || '-',
      d.error?.reason ?? '-',
      d.palette ? d.palette.length : '-',
      d.trns ? d.trns.length : '-',
    );
  } catch (e) {
    return e instanceof PngError ? `例外 ${e.reason} ${e.issue.offset} ${e.message}` : String(e);
  }
};
scenes['png/定数と並べ方'] = () => ({
  sig: Array.from(PNG_SIGNATURE),
  CHANNELS,
  DEPTHS,
  layouts: [
    [1, 1, 0, 1, false],
    [5, 3, 2, 8, false],
    [5, 3, 2, 8, true],
    [9, 7, 3, 4, true],
    [10, 6, 4, 16, true],
    [2, 2, 0, 2, true],
  ].map(([w, h, ct, d, il]) => {
    const L = pngLayout(w as number, h as number, ct as ColorType, d as number, il as boolean);
    return {
      L: row(L.channels, L.bitsPerPixel, L.bpp, L.rows, L.rawSize, L.filteredSize),
      passes: L.passes.map((p) => row(p.pass, p.w, p.h, p.rowBytes, p.rowStart, p.rawOffset, p.filteredOffset)),
    };
  }),
});
scenes['png/符号化'] = () => {
  const img = rgbaImage(9, 6, true),
    out: Record<string, unknown> = {};
  const enc = (name: string, o: Parameters<typeof encodePng>[3]) => {
    const e = encodePng(img, 9, 6, o);
    out[name] = e.ok
      ? row(
          e.bytes.length,
          hx(e.bytes),
          e.chunks.map((c) => c.type).join(','),
          e.palette ? e.palette.length : '-',
          e.trns ? Array.from(e.trns).join(',') : '-',
          e.layout.rows,
          Array.from(e.filterTypes).join(''),
          e.loss.color,
          e.loss.alpha,
          e.zlib.bytes.length,
        )
      : `失敗 ${e.reason} ${e.colors}`;
  };
  enc('既定', {});
  for (const ct of [0, 2, 4, 6] as ColorType[]) enc(`型 ${ct}`, { colorType: ct });
  for (const ct of [0, 2, 4, 6] as ColorType[]) enc(`型 ${ct} 順次でない`, { colorType: ct, interlace: true });
  for (const d of [1, 4] as const) enc(`グレー深度 ${d}`, { colorType: 0, bitDepth: d });
  for (const f of [0, 4, 'adaptive'] as FilterMode[]) enc(`フィルタ ${f}`, { filter: f });
  for (const level of [0, 9]) enc(`レベル ${level}`, { level });
  enc('tRNS なし', { colorType: 2, trns: false });
  enc('IDAT を分ける', { idatSize: 60 });
  enc('記録なし', { trace: false });
  enc('パレット 深度 8', { colorType: 3 });
  return out;
};
scenes['png/パレット'] = () => {
  const out: Record<string, unknown> = {};
  for (const n of [2, 3, 4, 5, 16, 17, 40]) {
    const img = n === 40 ? rgbaImage(20, 15) : fewColors(20, 15, n);
    for (const d of [1, 2, 4, 8] as const) {
      const e = encodePng(img, 20, 15, { colorType: 3, bitDepth: d });
      out[`${n} 色 深度 ${d}`] = e.ok
        ? row(e.bytes.length, hx(e.bytes), e.palette?.length ?? '-', e.trns ? Array.from(e.trns).join(',') : '-')
        : `失敗 ${e.reason} ${e.colors}`;
    }
  }
  return out;
};
scenes['png/透明'] = () => {
  const out: Record<string, unknown> = {};
  const img = rgbaImage(8, 5, true);
  const used = new Uint8ClampedArray(img);
  for (let i = 0; i < 40; i++) if (used[i * 4 + 3] === 0) used.set([255, 255, 255, 0], i * 4);
  for (const [name, im] of [
    ['透明あり', img],
    ['同じ色が不透明にも', used],
  ] as const)
    for (const ct of [0, 2] as ColorType[]) {
      const e = encodePng(im, 8, 5, { colorType: ct });
      out[`${name} 型 ${ct}`] = e.ok
        ? row(e.trns ? Array.from(e.trns).join(',') : '-', e.loss.color, e.loss.alpha, hx(e.bytes))
        : e.reason;
    }
  return out;
};
scenes['png/符号化の例外'] = () =>
  [
    () => encodePng(new Uint8ClampedArray(16), 0, 2),
    () => encodePng(new Uint8ClampedArray(16), 2, -1),
    () => encodePng(new Uint8ClampedArray(8), 2, 2),
    () => encodePng(new Uint8ClampedArray(16), 2, 2, { colorType: 2, bitDepth: 4 }),
    () => encodePng(new Uint8ClampedArray(16), 2, 2, { colorType: 6, bitDepth: 1 }),
    () => encodePng(new Uint8ClampedArray(16), 2, 2, { colorType: 5 as ColorType }),
  ].map((f) => {
    try {
      f();
      return '例外なし';
    } catch (e) {
      return e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    }
  });
scenes['png/復号 すべての型と深度'] = () => {
  const out: Record<string, string> = {};
  for (const [ct, depths] of Object.entries(DEPTHS))
    for (const depth of depths)
      for (const il of [false, true]) {
        if (il && depth !== 8 && depth !== 16) continue;
        const c = Number(ct) as ColorType,
          trns = c === 0 ? u8([0, 1]) : c === 2 ? u8([0, 1, 0, 2, 0, 3]) : c === 3 ? u8([0, 128]) : undefined;
        out[`型 ${ct} 深度 ${depth}${il ? ' 順次でない' : ''}`] = decRow(
          mkPng({ w: 5, h: 3, ct: c, depth, il, plte: c === 3 ? 1 << depth : null, trns }),
        );
      }
  return out;
};
scenes['png/復号 符号化の往復'] = () => {
  const out: Record<string, string> = {};
  for (const ct of [0, 2, 4, 6] as ColorType[])
    for (const il of [false, true]) {
      const img = rgbaImage(11, 7, true),
        e = encodePng(img, 11, 7, { colorType: ct, interlace: il });
      if (!e.ok) continue;
      const d = decodePng(e.bytes);
      out[`型 ${ct}${il ? ' 順次でない' : ''}`] = row(
        hx(d.rgba),
        hx(img),
        d.complete,
        d.rows,
        d.issues.length,
        d.zlib?.adlerOk ?? '-',
        d.chunks.length,
      );
    }
  return out;
};
scenes['png/復号 壊れたファイル'] = () => {
  const ok = mkPng({ w: 7, h: 5, ct: 2, depth: 8 });
  const out: Record<string, string> = {};
  const both = (name: string, src: Uint8Array, o: Parameters<typeof decodePng>[1] = {}) => {
    const strict = decRow(src, o),
      tolerant = decRow(src, { ...o, tolerant: true });
    out[name] = strict === tolerant ? strict : `厳しく ${strict} / 寛容 ${tolerant}`;
  };
  both('正しい', ok);
  const sig = Uint8Array.from(ok);
  sig[1] = 0x51;
  both('署名', sig);
  for (const n of [12, 45, ok.length - 20]) both(`切る ${n}`, ok.subarray(0, n));
  const crc = Uint8Array.from(ok);
  crc[crc.length - 20] ^= 4;
  both('IDAT の中身', crc);
  both('CRC を見ない', crc, { ignoreCrc: true });
  both('IEND なし', mkPng({ w: 7, h: 5, ct: 2, depth: 8, iend: false }));
  both('IEND の後', cat(ok, u8([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])));
  both('知らない必須', mkPng({ w: 7, h: 5, ct: 2, depth: 8, before: [chunk('ABCD', u8([1]))] }));
  both('パレットなし', mkPng({ w: 7, h: 5, ct: 3, depth: 8, plte: null }));
  both('パレットが短い', mkPng({ w: 7, h: 5, ct: 3, depth: 8, plte: 3 }));
  both('パレットが多い', mkPng({ w: 7, h: 5, ct: 3, depth: 2, plte: 9 }));
  both('tRNS が合わない', mkPng({ w: 7, h: 5, ct: 2, depth: 8, trns: u8([1, 2]) }));
  const bad7 = (f: Uint8Array, L: Layout) => {
    f[L.passes[0].rowBytes + 1] = 7;
  };
  both('フィルタ 7', mkPng({ w: 7, h: 5, ct: 2, depth: 8, edit: bad7 }));
  both('フィルタ 7 を続ける', mkPng({ w: 7, h: 5, ct: 2, depth: 8, edit: bad7 }), { keepGoing: true });
  both('IDAT を分ける', mkPng({ w: 7, h: 5, ct: 2, depth: 8, split: 20 }));
  both('データが短い', mkPng({ w: 7, h: 5, ct: 2, depth: 8, claim: [7, 9] }));
  both('データが余る', mkPng({ w: 7, h: 5, ct: 2, depth: 8, claim: [7, 3] }));
  both(
    '順次でない 壊れ',
    mkPng({
      w: 9,
      h: 9,
      ct: 6,
      depth: 8,
      il: true,
      edit: (f, L) => {
        f[L.passes[3].filteredOffset] = 9;
      },
    }),
  );
  both('画素の上限', ok, { maxPixels: 10 });
  const hdr = (patch: (d: Uint8Array) => void) => {
    const d = ihdrOf(7, 5, 8, 2);
    patch(d);
    return cat(PNG_SIGNATURE, chunk('IHDR', d), IEND);
  };
  both(
    'IHDR 深度',
    hdr((d) => {
      d[8] = 3;
    }),
  );
  both(
    'IHDR 幅 0',
    hdr((d) => {
      d[3] = 0;
    }),
  );
  both(
    'IDAT なし',
    hdr(() => {}),
  );
  both('IHDR が最初でない', cat(PNG_SIGNATURE, IEND));
  both('空', new Uint8Array(0));
  return out;
};
scenes['png/idatToFile'] = () => {
  const e = encodePng(rgbaImage(20, 14, true), 20, 14, { idatSize: 100 });
  if (!e.ok) return 'ng';
  const n = e.chunks.filter((c) => c.type === 'IDAT').length;
  return {
    n,
    chunks: e.chunks.map((c) => row(c.type, c.offset, c.length, c.crcOk, c.critical, c.known)),
    pos: [-1, 0, 1, 99, 100, 101, 250, e.zlib.bytes.length - 1, e.zlib.bytes.length, 9999].map((p) =>
      idatToFile(e.chunks, p),
    ),
  };
};

/* model */
const modelRow = (m: Model | { fail: string; colors?: number }): string => {
  if ('fail' in m) return `失敗 ${m.fail} ${m.colors ?? '-'}`;
  const L = m.layout;
  return row(
    m.mode,
    `${L.width}x${L.height}/${L.colorType}/${L.bitDepth}/${L.interlace}`,
    L.passes.length,
    L.rows,
    m.bytes.length,
    hx(m.bytes),
    m.chunks.map((c) => c.type).join(','),
    m.palette?.length ?? '-',
    m.trns?.length ?? '-',
    hx(m.rgba),
    hx(m.raw),
    hx(m.filtered),
    Array.from(m.types).join(''),
    hx(m.sums),
    m.zlib.length,
    m.trace.blocks.length,
    m.trace.tokens.count,
    m.adlerOk,
    m.crcOk,
    m.level,
    m.loss ? `${m.loss.color}/${m.loss.alpha}` : '-',
    m.issues.join('|') || '-',
  );
};
const eopts = (o: Partial<EncOpts>): EncOpts => ({
  colorType: 6,
  filter: 'adaptive',
  level: 6,
  interlace: false,
  ...o,
});
scenes['model/encodeModel'] = () => {
  const img = rgbaImage(10, 6, true),
    out: Record<string, string> = {};
  for (const ct of [0, 2, 4, 6] as ColorType[])
    for (const il of [false, true])
      if (!il || ct === 6 || ct === 2)
        out[`型 ${ct}${il ? ' 順次でない' : ''}`] = modelRow(
          encodeModel(img, 10, 6, eopts({ colorType: ct, interlace: il })),
        );
  for (const n of [4, 20])
    out[`パレット ${n} 色`] = modelRow(encodeModel(fewColors(10, 6, n), 10, 6, eopts({ colorType: 3 })));
  out['パレット 多すぎ'] = modelRow(encodeModel(rgbaImage(20, 15), 20, 15, eopts({ colorType: 3 })));
  for (const f of [4] as FilterMode[]) out[`フィルタ ${f}`] = modelRow(encodeModel(img, 10, 6, eopts({ filter: f })));
  for (const level of [0]) out[`レベル ${level}`] = modelRow(encodeModel(img, 10, 6, eopts({ level })));
  return out;
};
scenes['model/fileModel'] = () => {
  const out: Record<string, string> = {};
  const e = encodePng(rgbaImage(10, 6, true), 10, 6, { interlace: true });
  if (!e.ok) return 'ng';
  out.符号化したファイル = modelRow(fileModel(e.bytes));
  out.順次でない = modelRow(fileModel(mkPng({ w: 9, h: 9, ct: 2, depth: 8, il: true })));
  out['深度 16'] = modelRow(fileModel(mkPng({ w: 5, h: 4, ct: 4, depth: 16 })));
  out['パレット 深度 2'] = modelRow(fileModel(mkPng({ w: 5, h: 4, ct: 3, depth: 2, plte: 4, trns: u8([10, 20]) })));
  out.切れたファイル = modelRow(fileModel(e.bytes.subarray(0, e.bytes.length - 40)));
  const crc = Uint8Array.from(e.bytes);
  crc[40] ^= 8;
  out['CRC の違い'] = modelRow(fileModel(crc));
  out['PNG でない'] = modelRow(fileModel(bytes('GIF89a not a png file at all')));
  out.空 = modelRow(fileModel(new Uint8Array(0)));
  out.大きすぎる = modelRow(fileModel(cat(PNG_SIGNATURE, chunk('IHDR', ihdrOf(2000, 2000, 8, 2)), IEND)));
  out.上限 = String(FILE_MAX_PIXELS);
  return out;
};
const MODELS = (): Model[] =>
  [
    encodeModel(rgbaImage(10, 6, true), 10, 6, eopts({})),
    encodeModel(rgbaImage(10, 6, true), 10, 6, eopts({ interlace: true })),
    encodeModel(fewColors(10, 6, 12), 10, 6, eopts({ colorType: 3, interlace: true })),
  ].filter((m): m is Model => !('fail' in m));
scenes['model/フィルタをまとめる'] = () =>
  Object.fromEntries(
    MODELS().flatMap((m, k) => {
      const L = m.layout;
      return [
        ...(['adaptive', 0, 1, 4] as FilterMode[]).map((f) => {
          const r = filterAll(L, m.raw, f);
          return [`${k} ${f}`, row(hx(r.data), Array.from(r.types).join(''), hx(r.sums))] as const;
        }),
        [
          `${k} 比べる`,
          (() => {
            const c = compare(L, m.raw, 6);
            return row(
              CMP_MODES.join(','),
              c.sizes.join(','),
              c.data.map((d) => hx(d)).join(','),
              c.types.map((t) => Array.from(t).join('')).join('|'),
            );
          })(),
        ] as const,
      ];
    }),
  );
scenes['model/行と画素の対応'] = () =>
  Object.fromEntries(
    MODELS()
      .slice(1)
      .map((m, k) => {
        const L = m.layout,
          rows = [0, 1, L.rows >> 1, L.rows - 1];
        return [
          k,
          {
            rowPass: rows.map((r) => {
              const [p, py] = rowPass(L, r);
              return row(p.pass, py);
            }),
            rowStartPos: rows.map((r) => rowStartPos(L, r)),
            rawRowPos: rows.map((r) => rawRowPos(L, r)),
            posRow: [0, 1, 7, L.filteredSize >> 1, L.filteredSize - 1].map((p) => posRow(L, p)),
            pixelRow: [
              [0, 0],
              [1, 0],
              [4, 3],
              [9, 5],
              [3, 1],
              [100, 100],
            ].map(([x, y]) => pixelRow(L, x, y)),
            bytePixels: [0, 1, 2, 5, 11, 99].map((j) => bytePixels(L, 0, j)),
            rowPixelXY: [0, 1, 3].map((px) => rowPixelXY(L, rows[2], px)),
            pixelByte: [0, 1, 2, 7].map((px) => pixelByte(L, px)),
            channel: [0, 1, 2, 3, 4, 5].map((j) => channelOf(L, j)),
          },
        ];
      }),
  );
scenes['model/チャンネルの名前'] = () =>
  Object.fromEntries(
    [
      [0, 8],
      [2, 8],
      [3, 8],
      [4, 8],
      [6, 8],
      [2, 16],
      [6, 16],
      [0, 4],
    ].map(([ct, d]) => {
      const L = pngLayout(4, 2, ct as ColorType, d, false);
      return [`${ct}/${d}`, [0, 1, 2, 3, 4, 5, 6, 7, 8].map((j) => channelOf(L, j))];
    }),
  );
scenes['model/画像にする'] = () =>
  Object.fromEntries(
    MODELS().map((m, k) => {
      const res = residualImage(m.layout, m.filtered, m.types),
        bits = bitsPerPixelMap(m.layout, m.trace);
      return [k, { residual: res, bits, passMap: hx(passMap(m.layout.width, m.layout.height)) }];
    }),
  );
scenes['model/パスの地図と名前'] = () => ({
  map: [
    [8, 8],
    [5, 3],
    [1, 1],
    [16, 2],
  ].map(([w, h]) => Array.from(passMap(w, h)).join('')),
  names: [0, 1, 2, 3, 4, 5, -1, 255].map(filterName),
  sgn: [0, 1, 127, 128, 129, 255].map(sgn),
});

/* ladder */
scenes['ladder/距離の言い換え'] = () => {
  const out: Record<string, unknown> = {};
  for (const [k, m] of MODELS().entries()) {
    const [p] = rowPass(m.layout, 0),
      stride = p.rowBytes + 1,
      bpp = m.layout.bitsPerPixel / 8;
    out[k] = [stride, stride * 2, stride * 3, bpp, bpp * 4, 1, 7, stride + 1, 100000, bpp * 100].map((d) =>
      distLabel(m, 0, d),
    );
  }
  return out;
};

/* samples */
const SMP = (() => {
  let memo: Record<string, Uint8ClampedArray> | null = null;
  return () => {
    memo ??= { chart: chart(), photo: photo(), screen: screen(), illust: island(), soda: soda() };
    return memo;
  };
})();
scenes['samples/見本の画素'] = () => {
  const draws = SMP();
  return {
    dims: {
      CHART_W,
      CHART_H,
      CHART_BAND,
      CHART_FILTERS,
      PHOTO_W,
      PHOTO_H,
      SCREEN_W,
      SCREEN_H,
      ISLAND_W,
      ISLAND_H,
      SODA_W,
      SODA_H,
    },
    list: SAMPLES.map((s) => row(s.id, s.w, s.h, s.at.join(','), draws[s.id].length === s.w * s.h * 4)),
    draws: Object.fromEntries(
      Object.entries(draws).map(([k, d]) => {
        const colors = new Set<number>();
        for (let i = 0; i < d.length; i += 4)
          colors.add(((d[i] << 24) | (d[i + 1] << 16) | (d[i + 2] << 8) | d[i + 3]) >>> 0);
        return [
          k,
          row(
            hx(d),
            colors.size,
            Array.from(d.subarray(0, 8)).join(','),
            Array.from(d.subarray(d.length - 8)).join(','),
          ),
        ];
      }),
    ),
  };
};
scenes['samples/見本を符号化'] = () => {
  /* ボートと水。透明でない色と、半透明の色の両方がある所 */
  const d = SMP().illust,
    w = 40,
    h = 24,
    crop = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    crop.set(d.subarray(((y + 205) * ISLAND_W + 180) * 4, ((y + 205) * ISLAND_W + 180 + w) * 4), y * w * 4);
  return Object.fromEntries(
    ([6, 3] as ColorType[]).map((ct) => [
      ct,
      modelRow(encodeModel(crop, w, h, eopts({ colorType: ct, interlace: true }))),
    ]),
  );
};

export default scenes;
