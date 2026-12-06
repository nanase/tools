/**
 * image-corruption の計算の固定。corrupt（バイト列を壊す操作）・codec（3 形式への符号化・壊れたバイト列の復号・比較）・
 * model（壊す場所の割り出しと壊す操作の組み立て・1 形式の結果）。
 * 画像は決まった式で作った 16×16。符号化と復号の中身は png・jpeg・gif の各ツールの計算を通る。
 * 対象外: worker（実行の仕組み）・params
 */
import {
  DIFF_MIN,
  damage,
  decodeLax,
  ENCODE_DEFAULTS,
  type EncodeOpts,
  encodeAs,
  FMTS,
  type Fmt,
  gifParts,
  jpegParts,
  MAX_PIXELS,
  pngParts,
  type Source,
} from '../../../src/tools/image-corruption/codec';
import { applyOps, type Op, randomFlips, rng } from '../../../src/tools/image-corruption/corrupt';
import {
  locate,
  makeBase,
  outcome,
  type Place,
  type Plan,
  planOps,
  SPREAD,
} from '../../../src/tools/image-corruption/model';
import type { Scenes } from '../support';

const scenes: Scenes = {};

/** 滑らかな模様と縞のある 16×16 の画像 */
const SRC: Source = (() => {
  const w = 16,
    h = 16,
    rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      rgba[i] = 128 + 100 * Math.sin(x / 3);
      rgba[i + 1] = 128 + 100 * Math.cos(y / 2);
      rgba[i + 2] = (x + y) % 4 < 2 ? 220 : 40;
      rgba[i + 3] = 255;
    }
  return { w, h, rgba };
})();
const PLACES: Place[] = ['data', 'width', 'height', 'color', 'table'];
const plan = (p: Partial<Plan> = {}): Plan => ({
  place: 'data',
  op: 'flip',
  n: 1,
  seed: 1,
  pos: 0.3,
  width: 24,
  height: 8,
  ...p,
});
const dec = (d: ReturnType<typeof decodeLax>) => ({
  w: d.w,
  h: d.h,
  rgba: d.rgba,
  coverage: d.coverage,
  sumBad: d.sumBad,
  issues: d.issues,
});

/* corrupt */
scenes['corrupt/applyOps'] = () => {
  const src = Uint8Array.from({ length: 12 }, (_, i) => i * 3);
  const ops: Record<string, Op[]> = {
    flip: [{ kind: 'flip', pos: 2, bit: 3 }],
    'ビット番号は下位 3 ビット': [{ kind: 'flip', pos: 2, bit: 11 }],
    set: [{ kind: 'set', pos: 5, value: 255 }],
    del: [{ kind: 'del', pos: 0 }],
    ins: [{ kind: 'ins', pos: 4, value: 99 }],
    '末尾に ins': [{ kind: 'ins', pos: 12, value: 7 }],
    cut: [{ kind: 'cut', pos: 5 }],
    範囲外は無視: [
      { kind: 'set', pos: -1, value: 1 },
      { kind: 'set', pos: 12, value: 1 },
      { kind: 'del', pos: 99 },
      { kind: 'ins', pos: 13, value: 1 },
    ],
    順に当てる: [
      { kind: 'del', pos: 1 },
      { kind: 'set', pos: 1, value: 200 },
      { kind: 'ins', pos: 0, value: 1 },
      { kind: 'cut', pos: 8 },
    ],
  };
  return {
    ...Object.fromEntries(Object.entries(ops).map(([k, o]) => [k, Array.from(applyOps(src, o))])),
    元は変わらない: Array.from(src),
  };
};
scenes['corrupt/randomFlips と rng'] = () => ({
  flips: randomFlips(10, 50, 6, 3),
  種が違う: randomFlips(10, 50, 6, 4),
  空: randomFlips(0, 5, 0, 1),
  rng: Array.from(
    { length: 4 },
    (
      (r) => () =>
        r()
    )(rng(9)),
  ),
});

/* codec */
scenes['codec/encodeAs 3 形式'] = () => {
  const out: Record<string, unknown> = {};
  for (const f of FMTS) {
    const e = encodeAs(f, SRC);
    out[f] = { bytes: e.bytes, parts: e.parts };
  }
  return out;
};
scenes['codec/encodeAs 設定'] = () => {
  const out: Record<string, unknown> = {};
  const cases: [string, Fmt, Partial<EncodeOpts>][] = [
    ['png フィルタなし 圧縮なし', 'png', { filter: 0, level: 0 }],
    ['png sub 9', 'png', { filter: 1, level: 9 }],
    ['jpeg q20 リスタート', 'jpeg', { q: 20, dri: 2 }],
    ['gif インターレース', 'gif', { interlace: true }],
  ];
  for (const [name, f, o] of cases) {
    const e = encodeAs(f, SRC, { ...ENCODE_DEFAULTS, ...o });
    out[name] = { bytes: e.bytes, parts: e.parts.map((p) => `${p.name} ${p.start}-${p.end} ${p.data}`) };
  }
  out.定数 = { ENCODE_DEFAULTS, MAX_PIXELS, FMTS, DIFF_MIN };
  return out;
};
scenes['codec/parts'] = () => {
  const png = encodeAs('png', SRC),
    gif = encodeAs('gif', SRC);
  return {
    png: pngParts(png.bytes),
    gif: gifParts(gif.bytes),
    jpeg: jpegParts([
      { name: 'SOI', off: 0, len: 2 },
      { name: 'ECS', off: 2, len: 10 },
    ]),
    壊れたGIF: gifParts(gif.bytes.slice(0, 20)),
  };
};
scenes['codec/decodeLax 壊れていない'] = () =>
  Object.fromEntries(FMTS.map((f) => [f, dec(decodeLax(f, encodeAs(f, SRC).bytes))]));
scenes['codec/decodeLax 壊れたバイト列'] = () => {
  const out: Record<string, unknown> = {};
  for (const f of FMTS) {
    const e = encodeAs(f, SRC),
      n = e.bytes.length;
    out[`${f} 途中で切れる`] = dec(decodeLax(f, e.bytes.slice(0, Math.floor(n * 0.6))));
    out[`${f} 先頭だけ`] = dec(decodeLax(f, e.bytes.slice(0, 12)));
    out[`${f} 空`] = dec(decodeLax(f, new Uint8Array(0)));
    out[`${f} ランダムなビット反転`] = dec(decodeLax(f, applyOps(e.bytes, randomFlips(0, n, 6, 21))));
    out[`${f} 別の形式のバイト列`] = dec(decodeLax(f, encodeAs(f === 'png' ? 'gif' : 'png', SRC).bytes));
  }
  return out;
};
scenes['codec/damage'] = () => {
  const out: Record<string, unknown> = {};
  for (const f of FMTS) {
    const e = encodeAs(f, SRC),
      a = decodeLax(f, e.bytes);
    out[`${f} 同じ`] = damage(a, a);
    out[`${f} 後半が切れる`] = damage(a, decodeLax(f, e.bytes.slice(0, Math.floor(e.bytes.length * 0.7))));
    out[`${f} 空との比較`] = damage(a, decodeLax(f, new Uint8Array(0)));
  }
  return out;
};

/* model */
scenes['model/locate'] = () => {
  const out: Record<string, unknown> = {};
  for (const f of FMTS) {
    const e = encodeAs(f, SRC);
    out[f] = Object.fromEntries(PLACES.map((p) => [p, locate(f, e, p)]));
  }
  return { ...out, SPREAD };
};
scenes['model/planOps'] = () => {
  const out: Record<string, unknown> = {};
  for (const f of FMTS) {
    const e = encodeAs(f, SRC);
    for (const p of PLACES) out[`${f} ${p} flip`] = planOps(f, e, plan({ place: p, op: 'flip', n: 4, seed: 2 }));
    for (const op of ['set', 'del', 'ins', 'cut'] as const)
      out[`${f} data ${op}`] = planOps(f, e, plan({ op, n: 3, seed: 5, pos: 0.8 }));
    out[`${f} 短い範囲`] = planOps(f, e, plan({ place: 'color', op: 'set', n: 9, seed: 7 }));
  }
  return out;
};
scenes['model/outcome'] = () => {
  const out: Record<string, unknown> = {};
  for (const f of FMTS) {
    const b = makeBase(f, SRC, ENCODE_DEFAULTS);
    out[`${f} base`] = { size: b.e.bytes.length, clean: dec(b.clean) };
    const cases: [string, Partial<Plan>][] = [
      ['データを 1 ビット', {}],
      ['データを 5 か所', { n: 5, op: 'set', seed: 3 }],
      ['幅を変える', { place: 'width', width: 20 }],
      ['高さを変える', { place: 'height', height: 12 }],
      ['色', { place: 'color', op: 'set', n: 2 }],
      ['符号の表', { place: 'table', op: 'flip', n: 2 }],
      ['データを消す', { op: 'del', n: 4 }],
      ['切る', { op: 'cut', pos: 0.5 }],
    ];
    for (const [name, p] of cases) {
      const o = outcome(f, b, plan(p), name === '切る');
      out[`${f} ${name}`] = {
        size: o.size,
        dataStart: o.dataStart,
        dataEnd: o.dataEnd,
        hit: o.hit,
        part: o.part,
        ratio: o.ratio,
        d: dec(o.d),
        bytes: o.bytes,
      };
    }
  }
  return out;
};
export default scenes;
