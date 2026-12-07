/**
 * jpeg の計算の固定。tables・dct・color・huffman・entropy・bits・encoder・decoder・block・metrics。
 * 画像は決まった式で作った 16×16 と 24×16。fig・params・worker・theory・sample（描画）は対象外
 */

import { BitReader, BitWriter, ByteWriter } from '../../../src/lib/imgfmt/jpeg/bits';
import {
  downsample,
  planesToRgba,
  rgbToYcc,
  toYccPlanes,
  upsample,
  yccToRgb,
} from '../../../src/lib/imgfmt/jpeg/color';
import { basis, dequantIdct, fdct, idct, quantize, roundHalfAway, toSample } from '../../../src/lib/imgfmt/jpeg/dct';
import { decode } from '../../../src/lib/imgfmt/jpeg/decoder';
import { type EncOpts, encode, forEachBlock, prevBlock } from '../../../src/lib/imgfmt/jpeg/encoder';
import { blockSymbols, scanBlock } from '../../../src/lib/imgfmt/jpeg/entropy';
import { bitStr, buildCodes, category, extend, extraBits, optimalSpec } from '../../../src/lib/imgfmt/jpeg/huffman';
import {
  AC_CHR,
  AC_LUM,
  DC_CHR,
  DC_LUM,
  FLAT,
  K1,
  K2,
  qualityScale,
  quantTables,
  scaleTable,
  ZIGZAG,
  ZZ_OF,
} from '../../../src/lib/imgfmt/jpeg/tables';
import { mulberry32 } from '../../../src/lib/num/rng';
import { blockInfo, compBlock } from '../../../src/tools/jpeg/block';
import { bitsImage, diffImage, mse, psnr, ramp } from '../../../src/tools/jpeg/metrics';
import type { Scenes } from '../support';

/** 滑らかな模様に雑音を足した RGBA 画像 */
function image(w: number, h: number, seed: number, noise = 40): Uint8ClampedArray {
  const r = mulberry32(seed),
    d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      d[i] = 128 + 100 * Math.sin(x / 7) + (r() - 0.5) * noise;
      d[i + 1] = 128 + 100 * Math.cos(y / 5) + (r() - 0.5) * noise;
      d[i + 2] = (x * 255) / w + (r() - 0.5) * noise;
      d[i + 3] = 255;
    }
  return d;
}

const OPTS: Record<string, EncOpts> = {
  'q75 420 標準': { q: 75, sub: '420', qt: 'k', huff: 'std' },
  'q30 444 最適': { q: 30, sub: '444', qt: 'k', huff: 'opt' },
  'q90 422 平ら リスタート': { q: 90, sub: '422', qt: 'flat', huff: 'std', dri: 1 },
};

/** エンコードの結果のうち、数と並びのまとまりだけを取り出す（バイト列は先頭と全体の要約が出る） */
const encoded = (e: ReturnType<typeof encode>) => ({
  w: e.w,
  h: e.h,
  hmax: e.hmax,
  vmax: e.vmax,
  mx: e.mx,
  my: e.my,
  bytes: e.bytes,
  segs: e.segs,
  ecs: e.ecs,
  stuffed: e.stuffed,
  pad: e.pad,
  qt: e.qt,
  dc: e.dc,
  ac: e.ac,
  map: e.map,
  comps: e.comps.map((c) => ({ ...c, plane: c.plane.d })),
});

const scenes: Scenes = {
  /* tables */
  'tables/表そのもの': () => ({ ZIGZAG, ZZ_OF, K1, K2, FLAT, DC_LUM, DC_CHR, AC_LUM, AC_CHR }),
  'tables/qualityScale': () => [1, 10, 30, 50, 75, 90, 100].map((q) => qualityScale(q)),
  'tables/scaleTable': () => [scaleTable(K1, 50), scaleTable(K2, 200), scaleTable(FLAT, 12)],
  'tables/quantTables': () => [quantTables(75, 'k'), quantTables(20, 'flat')],

  /* dct */
  'dct/fdct idct 往復': () => {
    const f = Float64Array.from({ length: 64 }, (_, i) => ((i * 37) % 101) - 50),
      F = fdct(f),
      g = idct(F);
    return { F, g };
  },
  'dct/basis': () => [basis(0, 0), basis(1, 2), basis(7, 7)],
  'dct/quantize 逆量子化': () => {
    const F = Float64Array.from({ length: 64 }, (_, i) => Math.sin(i) * 300),
      S = quantize(F, K1),
      back = dequantIdct(S, Uint8Array.from(K1));
    return { S, back };
  },
  'dct/丸め': () => [
    roundHalfAway(0.5),
    roundHalfAway(-0.5),
    roundHalfAway(-2.5),
    toSample(-3),
    toSample(255.4),
    toSample(100.5),
  ],

  /* color */
  'color/rgbToYcc yccToRgb': () => {
    const rgb: [number, number, number][] = [
      [0, 0, 0],
      [255, 255, 255],
      [255, 0, 0],
      [12, 200, 90],
      [250, 250, 3],
    ];
    return rgb.map((c) => ({ ycc: rgbToYcc(...c), back: yccToRgb(...rgbToYcc(...c)) }));
  },
  'color/planes 縮小 拡大': () => {
    const [Y, Cb, Cr] = toYccPlanes(image(16, 16, 3), 16, 16, 16, 16),
      d = downsample(Cb, 2, 2);
    return {
      Y: Y.d,
      d,
      near: upsample(d, 2, 2, 'near'),
      lin: upsample(d, 2, 2, 'lin'),
      cr: Cr.d,
    };
  },
  'color/planesToRgba': () => {
    const pl = toYccPlanes(image(16, 16, 3), 16, 16, 16, 16);
    return planesToRgba(pl[0].d, pl[1].d, pl[2].d, 16, 16, 16);
  },

  /* huffman */
  'huffman/category extend extraBits': () =>
    [-1023, -255, -8, -1, 0, 1, 7, 8, 255, 1023].map((x) => {
      const s = category(x);
      return { x, s, bits: extraBits(x, s), back: extend(extraBits(x, s), s), str: bitStr(extraBits(x, s), s) };
    }),
  'huffman/buildCodes 標準表': () => {
    const c = buildCodes(AC_LUM);
    return { len: c.len, code: c.code, dc: buildCodes(DC_CHR) };
  },
  'huffman/optimalSpec': () => {
    const f = new Array<number>(257).fill(0);
    for (let i = 0; i < 40; i++) f[(i * i) % 200] += 1 + (i % 7) * 13;
    return optimalSpec(f);
  },

  /* entropy */
  'entropy/scanBlock blockSymbols': () => {
    const S = new Int16Array(64);
    S.set([
      40, -3, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
      0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, -1,
    ]);
    const calls: number[][] = [];
    scanBlock(S, 0, 35, (dc, sym, amp, size, k) => calls.push([dc ? 1 : 0, sym, amp, size, k]));
    return { calls, syms: blockSymbols(S, 35, buildCodes(DC_LUM), buildCodes(AC_LUM)) };
  },

  /* bits */
  'bits/BitWriter ByteWriter BitReader': () => {
    const by = new ByteWriter(),
      bw = new BitWriter(by);
    bw.put(0b101, 3);
    bw.put(0xff, 8);
    bw.put(0, 1);
    bw.put(0x3ff, 10);
    const pad = bw.finish(),
      main = by.out(),
      w2 = new ByteWriter();
    w2.byte(0xff);
    w2.word(0xd8e0);
    w2.bytes([1, 2, 3]);
    const rd = new BitReader(main, 0),
      r = [rd.read(3), rd.read(8), rd.bit()];
    return { main, pad, stuffed: bw.stuffed, bits: bw.bits, other: w2.out(), r, p: rd.p, marker: rd.marker };
  },

  /* encoder・decoder・block・metrics */
  ...Object.fromEntries(
    Object.entries(OPTS).map(([name, o]) => [
      `encoder/encode ${name}`,
      () => encoded(encode(image(24, 16, 5), 24, 16, o)),
    ]),
  ),
  'encoder/forEachBlock prevBlock': () => {
    const e = encode(image(24, 16, 5), 24, 16, OPTS['q75 420 標準']),
      order: number[][] = [];
    forEachBlock(e, (ci, b) => order.push([ci, b]));
    return {
      order,
      prev: e.comps.map((c) => [prevBlock(c, e.mx, 0, 0), prevBlock(c, e.mx, 1, 1), prevBlock(c, e.mx, 2, 0)]),
    };
  },
  'decoder/decode 往復': () =>
    Object.fromEntries(
      Object.entries(OPTS).map(([name, o]) => {
        const e = encode(image(24, 16, 5), 24, 16, o),
          d = decode(e.bytes, 'lin');
        return [
          name,
          { w: d.w, h: d.h, markers: d.markers, jfif: d.jfif, rgba: d.rgba, near: decode(e.bytes, 'near').rgba },
        ];
      }),
    ),
  'decoder/壊れたバイト列': () => {
    const e = encode(image(24, 16, 5), 24, 16, OPTS['q75 420 標準']),
      cut = e.bytes.slice(0, Math.floor(e.bytes.length * 0.7)),
      d = decode(cut, 'lin', { tolerant: true });
    return { w: d.w, h: d.h, issues: d.issues, rgba: d.rgba };
  },
  'block/blockInfo compBlock': () => {
    const e = encode(image(24, 16, 5), 24, 16, OPTS['q75 420 標準']);
    return { pos: [0, 1, 2].map((ci) => compBlock(e, ci, 2, 1)), info: [0, 1, 2].map((ci) => blockInfo(e, ci, 1, 0)) };
  },
  'metrics/mse psnr diffImage ramp bitsImage': () => {
    const a = image(16, 16, 1),
      b = image(16, 16, 2),
      e = encode(a, 16, 16, OPTS['q75 420 標準']);
    return {
      mse: [mse(a, b, 'y'), mse(a, b, 'rgb')],
      psnr: [psnr(a, b, 'y'), psnr(a, b, 'rgb'), psnr(a, a, 'rgb')],
      diff: diffImage(a, b, 4),
      ramp: [0, 0.3, 1].map((t) =>
        ramp(
          [
            [0, 0, 0],
            [255, 128, 0],
            [255, 255, 255],
          ],
          t,
        ),
      ),
      bits: bitsImage(e.map, e.w / 8, e.w, e.h, 16, [
        [0, 0, 80],
        [255, 255, 0],
      ]),
    };
  },
};

export default scenes;
