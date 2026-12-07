/**
 * qr-code の計算の固定。gf（GF(2⁸) の表と演算）・rs（リード・ソロモン符号の符号化と復号）・
 * spec（バージョンごとの数・機能パターンの枠・形式情報とバージョン情報の BCH 符号・マスク）・
 * encode（モードと単位・ビット列・ペナルティ・符号化の全体）・decode（形式情報の読み取り・ビット列の解析・格子の復号）。
 * 漢字モードは TextDecoder の Shift_JIS 表に頼る。対象外は draw.ts（Canvas）・view.ts（解説の HTML）・client.ts・params.ts
 */

import { mulberry32 } from '../../../src/lib/num/rng';
import { decode, parse, readFormat, readVersion } from '../../../src/tools/qr-code/decode';
import {
  ALNUM,
  autoMode,
  badChar,
  capBits,
  ccBits,
  countOf,
  drawInfo,
  type Encoded,
  encode,
  MODE_IND,
  MODE_NAME,
  MODES,
  type Mode,
  maskPattern,
  needBits,
  type Options,
  PAD,
  penalty,
  sjisChar,
  sjisMap,
  srcOrder,
  units,
} from '../../../src/tools/qr-code/encode';
import { div, EXP, evalHigh, evalLow, LOG, mul, PRIM, pow } from '../../../src/tools/qr-code/gf';
import { generator, rsDecode, rsEncode } from '../../../src/tools/qr-code/rs';
import {
  alignPos,
  bchFormatRem,
  blocks,
  ECC_BITS,
  ECC_RATE,
  ECCS,
  type Ecc,
  FORMAT_GEN,
  FORMAT_MASK,
  formatBits,
  formatCells,
  frame,
  MASK_TEXT,
  MASKS,
  ROLE_NAME,
  Role,
  rawModules,
  size,
  VERSION_GEN,
  versionBits,
  versionCells,
} from '../../../src/tools/qr-code/spec';
import { type Scenes, str } from '../support';

const scenes: Scenes = {};

/** 格子を行ごとの文字にする（暗いモジュールが #） */
const grid = (m: Uint8Array, n: number): string[] =>
  Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => (m[y * n + x] ? '#' : '.')).join(''));
const OPT: Options = { ecc: 'M', ver: 0, mask: -1, mode: 'auto', boost: false };
const enc = (text: string, o: Partial<Options> = {}): Encoded => {
  const r = encode(text, { ...OPT, ...o });
  if ('err' in r) throw new Error(`encode: ${r.err}`);
  return r;
};
/** 符号化の結果の要約 */
const sum = (q: Encoded) => ({
  text: q.text.length > 40 ? `${q.text.slice(0, 40)}…` : q.text,
  mode: q.mode,
  ecc: q.ecc,
  ecc0: q.ecc0,
  ver: q.ver,
  n: q.n,
  mask: q.mask,
  fmt: q.fmt,
  units: q.units.length,
  bk: q.bk,
  spans: q.spans.map((s) => `${s.k}:${s.from}-${s.to}:${s.v}`),
  data: q.data,
  blocks: q.blocks.map((b) => [b.data.length, b.ec.length, ...b.ec]),
  cw: q.cw,
  pens: q.pens.map((p) => [p.n1, p.n2, p.n3, p.n4, p.total, p.dark]),
  暗い: q.mods.reduce((a, b) => a + b, 0),
});

/* gf */
scenes['gf/表'] = () => ({
  PRIM,
  EXP,
  LOG,
  EXP先頭: Array.from(EXP.slice(0, 20)),
  LOG先頭: Array.from(LOG.slice(0, 20)),
});
scenes['gf/演算'] = () => {
  const xs = [0, 1, 2, 3, 29, 87, 128, 200, 255];
  return {
    mul: xs.map((a) => xs.map((b) => mul(a, b)).join(',')),
    div: [
      [1, 2],
      [29, 3],
      [255, 255],
      [0, 7],
      [200, 87],
    ].map(([a, b]) => div(a, b)),
    零で割る: (() => {
      try {
        return div(5, 0);
      } catch (e) {
        return String(e);
      }
    })(),
    pow: [0, 1, 8, 254, 255, 256, -1, -255, -256, 1000].map(pow),
    逆元: [1, 2, 3, 100, 255].map((a) => mul(a, div(1, a))),
  };
};
scenes['gf/多項式'] = () => {
  const p = [3, 0, 7, 1];
  return {
    evalLow: [0, 1, 2, 5, 255].map((x) => evalLow(p, x)),
    evalHigh: [0, 1, 2, 5, 255].map((x) => evalHigh(p, x)),
    空: [evalLow([], 3), evalHigh([], 3)],
    逆順は同じ: [2, 9].map((x) => evalLow(p, x) === evalHigh([...p].reverse(), x)),
  };
};

/* rs */
const HELLO = [32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17];
scenes['rs/generator'] = () => Object.fromEntries([0, 1, 2, 7, 10, 17, 30].map((n) => [n, generator(n)]));
scenes['rs/generator 同じ配列を返す'] = () => {
  const a = generator(10),
    b = generator(10);
  return a === b;
};
scenes['rs/rsEncode'] = () => ({
  HELLO_WORLD: rsEncode(HELLO, 10),
  短い: rsEncode([1, 2, 3], 4),
  空のデータ: rsEncode([], 5),
  語0: rsEncode([0, 0, 0, 0], 6),
  長い: rsEncode(
    Array.from({ length: 60 }, (_, i) => (i * 37 + 11) & 255),
    30,
  ),
});
const corrupt = (cw: number[], pos: number[], rnd: () => number): number[] => {
  const o = cw.slice();
  for (const i of pos) o[i] ^= 1 + Math.floor(rnd() * 255);
  return o;
};
const rsRes = (r: ReturnType<typeof rsDecode>) => ({
  ok: r.ok,
  why: r.why ?? '',
  S: r.S,
  lambda: r.lambda,
  omega: r.omega,
  fixes: r.fixes.map((f) => `${f.i}/${f.j}:${f.got}^${f.e}`),
  out: r.out,
});
scenes['rs/rsDecode 誤りの数ごと'] = () => {
  const rnd = mulberry32(11),
    cw = [...HELLO, ...rsEncode(HELLO, 10)],
    out: Record<string, unknown> = {};
  for (const [name, pos] of [
    ['なし', []],
    ['1', [3]],
    ['2', [0, 25]],
    ['3', [5, 12, 20]],
    ['4', [1, 8, 17, 24]],
    ['5 で限界', [0, 4, 9, 15, 22]],
    ['6 で超える', [0, 3, 6, 9, 12, 15]],
    ['7', [0, 3, 6, 9, 12, 15, 18]],
  ] as [string, number[]][])
    out[name] = rsRes(rsDecode(corrupt(cw, pos, rnd), 10));
  return out;
};
scenes['rs/rsDecode 位置と n'] = () => {
  const rnd = mulberry32(5);
  const data = Array.from({ length: 30 }, (_, i) => (i * 53 + 7) & 255),
    out: Record<string, unknown> = {};
  for (const n of [2, 4, 7, 16]) {
    const cw = [...data, ...rsEncode(data, n)];
    out[`n${n} 1 個`] = rsRes(rsDecode(corrupt(cw, [cw.length - 1], rnd), n));
    out[`n${n} 先頭`] = rsRes(rsDecode(corrupt(cw, [0], rnd), n));
    out[`n${n} 限界`] = rsRes(
      rsDecode(
        corrupt(
          cw,
          Array.from({ length: n >> 1 }, (_, i) => i * 3),
          rnd,
        ),
        n,
      ),
    );
  }
  return out;
};
scenes['rs/rsDecode 誤り訂正語だけが壊れる'] = () => {
  const rnd = mulberry32(3),
    cw = [...HELLO, ...rsEncode(HELLO, 10)];
  return rsRes(rsDecode(corrupt(cw, [17, 20], rnd), 10));
};

/* spec */
scenes['spec/定数'] = () => ({
  ECCS,
  ECC_BITS,
  ECC_RATE,
  FORMAT_MASK,
  FORMAT_GEN,
  VERSION_GEN,
  Role,
  ROLE_NAME,
  MASK_TEXT,
});
scenes['spec/size・alignPos・rawModules'] = () => ({
  size: [1, 2, 7, 40].map(size),
  alignPos: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [i + 1, alignPos(i + 1)])),
  rawModules: Array.from({ length: 40 }, (_, i) => rawModules(i + 1)),
});
scenes['spec/blocks'] = () =>
  Object.fromEntries(
    ECCS.map((e) => [
      e,
      Array.from({ length: 40 }, (_, i) => {
        const b = blocks(i + 1, e);
        return [b.total, b.data, b.ec, b.sizes.length, b.sizes[0], b.sizes[b.sizes.length - 1]];
      }).flat(),
    ]),
  );
scenes['spec/blocks 長さの違うブロック'] = () => ({
  v5Q: blocks(5, 'Q'),
  v5H: blocks(5, 'H'),
  v10M: blocks(10, 'M'),
  v40L: blocks(40, 'L'),
});
scenes['spec/BCH'] = () => ({
  formatBits: Object.fromEntries(ECCS.map((e) => [e, Array.from({ length: 8 }, (_, m) => formatBits(e, m))])),
  bchFormatRem: [0, 1, 5, 17, 31].map(bchFormatRem),
  versionBits: Array.from({ length: 34 }, (_, i) => versionBits(i + 7)),
});
scenes['spec/MASKS'] = () =>
  MASKS.map((f, i) => [
    i,
    Array.from({ length: 6 }, (_, y) => Array.from({ length: 8 }, (_, x) => (f(x, y) ? '1' : '0')).join('')).join('/'),
  ]);
scenes['spec/formatCells・versionCells'] = () => ({
  formatCells: [21, 25, 177].map((n) => formatCells(n).map((c) => c.map(([x, y]) => `${x},${y}`).join(' '))),
  versionCells: [45, 177].map((n) => versionCells(n).map((c) => c.map(([x, y]) => `${x},${y}`).join(' '))),
});
scenes['spec/frame 小さいバージョン'] = () =>
  Object.fromEntries(
    [1, 2, 7].map((v) => {
      const f = frame(v);
      if (v > 1)
        return [
          v,
          {
            n: f.n,
            order: f.order,
            役割の数: Array.from({ length: 9 }, (_, r) => f.role.filter((x) => x === r).length),
          },
        ];
      return [
        v,
        {
          n: f.n,
          order数: f.order.length,
          order: f.order,
          役割: grid(
            Uint8Array.from(f.role, (r) => (r === Role.Data ? 0 : 1)),
            f.n,
          ),
          機能の色: f.fn,
          役割の数: Array.from({ length: 9 }, (_, r) => f.role.filter((x) => x === r).length),
        },
      ];
    }),
  );
scenes['spec/frame 全バージョンの要約'] = () =>
  Object.fromEntries(
    [1, 2, 5, 6, 7, 10, 14, 20, 27, 32, 35, 40].map((v) => {
      const f = frame(v);
      return [
        v,
        [
          f.n,
          f.order.length,
          f.order[0],
          f.order[f.order.length - 1],
          ...Array.from({ length: 9 }, (_, r) => f.role.filter((x) => x === r).length),
        ],
      ];
    }),
  );
scenes['spec/frame 同じものを返す'] = () => {
  const a = frame(3),
    b = frame(3);
  return a === b;
};

/* encode */
scenes['encode/定数と表'] = () => ({
  MODES,
  MODE_IND,
  MODE_NAME,
  ALNUM,
  PAD,
  ccBits: MODES.map((m) => [1, 9, 10, 26, 27, 40].map((v) => ccBits(m, v))),
});
scenes['encode/Shift_JIS'] = () => {
  const m = sjisMap();
  return {
    あり: m !== null,
    数: m?.size ?? 0,
    符号: ['あ', 'ア', '漢', '字', 'Ａ', '々', 'a'].map((c) => m?.get(c) ?? -1),
    sjisChar: [0x82a0, 0x8341, 0x8abf, 0x889f, 0xeaa4, 0x8140].map(sjisChar),
  };
};
scenes['encode/badChar・units・autoMode'] = () => {
  const chars = (s: string) => [...s];
  const cases: [string, string][] = [
    ['数字', '0123456789'],
    ['英数字', 'HELLO WORLD'],
    ['小文字', 'hello'],
    ['URL', 'https://nanase.cc/'],
    ['漢字', '日本語'],
    ['かな', 'こんにちは'],
    ['混ざる', 'ABC日本'],
    ['絵文字', 'a😀'],
    ['1 文字', '7'],
    ['2 文字', 'A1'],
    ['空', ''],
  ];
  return Object.fromEntries(
    cases.map(([k, s]) => {
      const c = chars(s);
      return [
        k,
        {
          auto: autoMode(c),
          bad: MODES.map((m) => badChar(c, m)),
          count: MODES.map((m) => (badChar(c, m) < 0 ? countOf(c, m) : -1)),
          units: Object.fromEntries(
            MODES.filter((m) => badChar(c, m) < 0).map((m) => [
              m,
              units(c, m).map((u) => `${u.v}/${u.bits}/${u.c0}-${u.c1}`),
            ]),
          ),
          needBits: MODES.filter((m) => badChar(c, m) < 0).map((m) => needBits(units(c, m), m, 1)),
        },
      ];
    }),
  );
};
scenes['encode/capBits・srcOrder'] = () => ({
  capBits: ECCS.map((e) => [1, 5, 10, 40].map((v) => capBits(v, e))),
  srcOrder: [
    [1, 'M'],
    [5, 'Q'],
    [10, 'H'],
  ].map(([v, e]) => {
    const s = srcOrder(blocks(v as number, e as Ecc));
    return {
      数: s.length,
      先頭: s.slice(0, 6).map((x) => `${x.b}.${x.i}${x.ec ? 'e' : ''}`),
      末尾: s.slice(-4).map((x) => `${x.b}.${x.i}${x.ec ? 'e' : ''}`),
    };
  }),
});
scenes['encode/encode バージョン 1 の全体'] = () => {
  const q = enc('HELLO WORLD', { ecc: 'M', ver: 1, mask: 6 });
  return { ...sum(q), 格子: grid(q.mods, q.n), 完成前: grid(q.base, q.n) };
};
scenes['encode/encode モードごと'] = () =>
  Object.fromEntries(
    (
      [
        ['数字', '01234567', 'auto'],
        ['数字を英数字で', '01234567', 'alnum'],
        ['数字をバイトで', '01234567', 'byte'],
        ['英数字', 'HELLO WORLD', 'auto'],
        ['バイト', 'Hello, World!', 'auto'],
        ['日本語のバイト', 'こんにちは', 'byte'],
        ['漢字', '漢字テスト', 'kanji'],
        ['URL', 'https://nanase.cc/tools/qr-code/', 'auto'],
        ['1 文字', 'A', 'auto'],
      ] as [string, string, Mode | 'auto'][]
    ).map(([k, t, mode]) => [
      k,
      (({ pens, blocks, cw, spans, ...r }) => ({
        ...r,
        区切り数: spans.length,
        語: cw.length,
        最小のペナルティ: Math.min(...pens.map((p) => p[4])),
      }))(sum(enc(t, { mode }))),
    ]),
  );
scenes['encode/encode レベルとバージョン'] = () => {
  const text = 'https://nanase.cc/tools/qr-code/',
    out: Record<string, unknown> = {};
  for (const e of ECCS)
    out[`自動 ${e}`] = (({ ver, n, mask, mode, bk }) => ({ ver, n, mask, mode, data: bk.data }))(enc(text, { ecc: e }));
  for (const v of [3, 5, 10])
    out[`固定 ${v}`] = (({ ver, mask, bits, spans }) => ({
      ver,
      mask,
      長さ: bits.length,
      末尾の区切り: spans.slice(-3).map((s) => `${s.k}:${s.from}-${s.to}`),
    }))(enc(text, { ver: v }));
  out.底上げ = (({ ecc, ecc0, ver }) => ({ ecc, ecc0, ver }))(enc('HELLO', { ecc: 'L', boost: true }));
  out.底上げなし = (({ ecc, ecc0, ver }) => ({ ecc, ecc0, ver }))(enc('HELLO', { ecc: 'L', boost: false }));
  out.底上げの限界 = (({ ecc, ecc0, ver }) => ({ ecc, ecc0, ver }))(
    enc('HELLO WORLD HELLO WORLD', { ecc: 'L', ver: 1, boost: true }),
  );
  return out;
};
scenes['encode/encode マスクごと'] = () =>
  Object.fromEntries(
    Array.from({ length: 8 }, (_, mk) => {
      const q = enc('QR', { ver: 1, mask: mk });
      return [
        mk,
        {
          mask: q.mask,
          fmt: q.fmt,
          暗い: q.mods.reduce((a, b) => a + b, 0),
          pens: q.pens[mk],
          格子の一部: grid(q.mods, q.n).slice(0, 3),
        },
      ];
    }),
  );
scenes['encode/encode 大きいバージョン'] = () => {
  const text = Array.from({ length: 120 }, (_, i) => String.fromCharCode(97 + ((i * 7) % 26))).join('');
  const q = enc(text, { ecc: 'Q' });
  const { blocks, cw, spans, ...r } = sum(q);
  return { ...r, 語: cw.length, ブロック数: blocks.length, 区切り数: spans.length, mods: q.mods, base: q.base };
};
scenes['encode/encode バージョン 7 以上の情報'] = () => {
  const q = enc('x'.repeat(150), { ecc: 'L', ver: 10 });
  const t = new Uint8Array(q.n * q.n);
  drawInfo(t, q.n, 10, 'L', 3);
  return {
    ver: q.ver,
    fmt: q.fmt,
    情報の暗い数: t.reduce((a, b) => a + b, 0),
    版情報: versionBits(10),
    情報の位置: str(grid(t, q.n).join('/')),
  };
};
scenes['encode/encode の誤り'] = () => ({
  空: encode('', OPT),
  数字にできない: encode('12a4', { ...OPT, mode: 'num' }),
  英数字にできない: encode('abc', { ...OPT, mode: 'alnum' }),
  漢字にできない: encode('abc', { ...OPT, mode: 'kanji' }),
  長すぎる: encode('1'.repeat(8000), { ...OPT, mode: 'num', ecc: 'H' }),
  バージョン固定で入らない: encode('HELLO WORLD HELLO WORLD', { ...OPT, ver: 1, ecc: 'H' }),
  文字数の欄に入らない: encode('a'.repeat(300), { ...OPT, ver: 1 }),
});
scenes['encode/penalty'] = () => {
  const n = 21,
    flat = new Uint8Array(n * n),
    all = new Uint8Array(n * n).fill(1),
    check = Uint8Array.from({ length: n * n }, (_, i) => ((i % n) + Math.floor(i / n)) % 2),
    rnd = mulberry32(2),
    noise = Uint8Array.from({ length: n * n }, () => (rnd() < 0.5 ? 1 : 0)),
    stripes = Uint8Array.from({ length: n * n }, (_, i) => (i % n < 10 ? 1 : 0)),
    finder = new Uint8Array(n * n);
  /* 1:1:3:1:1 の並びを 1 行に置く */
  for (const x of [4, 6, 7, 8, 10]) finder[10 * n + x] = 1;
  return {
    明るい: penalty(flat, n),
    暗い: penalty(all, n),
    市松: penalty(check, n),
    乱数: penalty(noise, n),
    縞: penalty(stripes, n),
    ファインダー風: penalty(finder, n),
  };
};
scenes['encode/maskPattern'] = () =>
  Object.fromEntries(
    [1, 3].flatMap((v) =>
      Array.from({ length: 8 }, (_, mk) => {
        const p = maskPattern(v, mk);
        return [
          `v${v} m${mk}`,
          [p.reduce((a, b) => a + b, 0), ...(v === 1 ? [grid(p, 21).slice(8, 12).join('/')] : [])],
        ] as const;
      }),
    ),
  );

/* decode */
const flip = (m: Uint8Array, idx: number[]): Uint8Array => {
  const o = m.slice();
  for (const i of idx) o[i] ^= 1;
  return o;
};
const decSum = (d: ReturnType<typeof decode>) =>
  d === null
    ? null
    : {
        ver: d.ver,
        n: d.n,
        ecc: d.ecc,
        mask: d.mask,
        ok: d.ok,
        text: `${d.parsed.text.slice(0, 40)}/${d.parsed.text.length}`,
        mode: d.parsed.mode,
        err: d.parsed.err,
        raw同じ: d.raw.text === d.parsed.text,
        fmt: [d.fmt.got, d.fmt.dist, d.fmt.code, d.fmt.ok],
        vinfo: d.vinfo ? [d.vinfo.ver, d.vinfo.got, d.vinfo.dist, d.vinfo.ok] : null,
        rs: d.rs.map((r) => `${r.ok ? 'ok' : r.why}:${r.fixes.length}`),
        直した語: d.fixed.filter((v, i) => v !== d.recv[i]).length,
        data: d.data,
      };
scenes['decode/往復'] = () =>
  Object.fromEntries(
    (
      [
        ['数字', '0123456789012345', {}],
        ['英数字', 'HELLO WORLD', { ecc: 'Q' }],
        ['日本語', 'こんにちは世界', {}],
        ['漢字', '漢字モード', { mode: 'kanji' }],
        ['URL', 'https://nanase.cc/tools/qr-code/', { ecc: 'H' }],
        ['版情報あり', 'x'.repeat(160), { ecc: 'L', ver: 8 }],
        ['複数ブロック', 'y'.repeat(100), { ecc: 'H' }],
      ] as [string, string, Partial<Options>][]
    ).map(([k, t, o]) => {
      const q = enc(t, o);
      return [k, decSum(decode(q.mods, q.n))];
    }),
  );
scenes['decode/誤りを直す'] = () => {
  const q = enc('HELLO WORLD', { ecc: 'M', ver: 1 }),
    fr = q.frame,
    rnd = mulberry32(9),
    dataIdx = Array.from(fr.order);
  const pick = (k: number) => Array.from({ length: k }, () => dataIdx[Math.floor(rnd() * dataIdx.length)]);
  return Object.fromEntries([0, 1, 3, 5, 8, 20].map((k) => [`${k} か所`, decSum(decode(flip(q.mods, pick(k)), q.n))]));
};
scenes['decode/形式情報が壊れる'] = () => {
  const q = enc('HELLO WORLD', { ecc: 'Q', ver: 1, mask: 3 }),
    n = q.n,
    [a, b] = formatCells(n);
  const at = (cs: [number, number][], ks: number[]) => ks.map((k) => cs[k][1] * n + cs[k][0]);
  return {
    正常: readFormat(q.mods, n),
    片方が壊れる: readFormat(flip(q.mods, at(a, [0, 1, 2, 3, 4, 5, 6])), n),
    近い: readFormat(flip(q.mods, at(a, [0, 5, 9]).concat(at(b, [2]))), n),
    読めない: readFormat(flip(flip(q.mods, at(a, [0, 1, 2, 3, 4])), at(b, [5, 6, 7, 8, 9])), n),
    復号はnull: decode(flip(flip(q.mods, at(a, [0, 1, 2, 3, 4, 5])), at(b, [5, 6, 7, 8, 9, 10])), n) === null,
  };
};
scenes['decode/バージョン情報'] = () => {
  const q = enc('x'.repeat(200), { ecc: 'L', ver: 12 }),
    n = q.n,
    [a, b] = versionCells(n);
  const at = (cs: [number, number][], ks: number[]) => ks.map((k) => cs[k][1] * n + cs[k][0]);
  return {
    正常: readVersion(q.mods, n),
    片方が壊れる: readVersion(flip(q.mods, at(a, [0, 3, 7, 11])), n),
    少し壊れる: readVersion(flip(q.mods, at(a, [1]).concat(at(b, [2]))), n),
    ほかの版: Object.fromEntries(
      [7, 20, 40].map((v) => {
        const t = new Uint8Array(size(v) ** 2);
        drawInfo(t, size(v), v, 'M', 0);
        return [v, readVersion(t, size(v)).ver];
      }),
    ),
  };
};
scenes['decode/大きさが合わない'] = () => ({
  大きさ20: decode(new Uint8Array(400), 20),
  大きさ0: decode(new Uint8Array(0), 0),
  大きさ181: decode(new Uint8Array(181 * 181), 181),
  真っ白な21: decode(new Uint8Array(441), 21),
  真っ黒な21: decode(new Uint8Array(441).fill(1), 21) === null,
});
scenes['decode/直せない'] = () => {
  const q = enc('HELLO WORLD', { ecc: 'L', ver: 1 }),
    idx = Array.from(q.frame.order).filter((_, i) => i % 3 === 0 && i < 8 * 26);
  const d = decode(flip(q.mods, idx), q.n);
  return decSum(d);
};
scenes['decode/parse'] = () => {
  const bits = (s: string): number[] => {
    const p = s.replace(/ /g, '').padEnd(Math.ceil(s.replace(/ /g, '').length / 8) * 8, '0');
    return Array.from({ length: p.length / 8 }, (_, i) => Number.parseInt(p.slice(i * 8, i * 8 + 8), 2));
  };
  const show = (d: number[], ver = 1) => {
    const r = parse(d, ver);
    return { mode: r.mode, text: r.text, err: r.err, 範囲: r.chars.map((c) => `${c.from}-${c.to}`).join(' ') };
  };
  return {
    数字: show(bits('0001 0000000011 0001111011 0000')),
    英数字: show(bits('0010 000000011 00111001110 000101110 0000')),
    英数字の奇数: show(bits('0010 000000001 000001 0000')),
    バイト: show(
      bits(
        '0100 00000011 01000001 11100011 10000001 10000010'.replace('11100011 10000001 10000010', '01000010 01000011'),
      ),
    ),
    UTF8: show([0x40, 0x3e, 0x3a, 0x0], 1),
    終端だけ: show([0]),
    空: show([]),
    知らない指示子: show(bits('1111 00000001 0000')),
    文字数の欄の途中: show(bits('0001 000000')),
    長すぎる数字: show(bits('0001 1111111111 0000000000')),
    長すぎるバイト: show(bits('0100 11111111 01000001')),
    二つの区切り: show(bits('0001 0000000001 0000000101 0010 000000001 000001 0000')),
    大きい版: show(bits('0001 00000000000011 0001111011 0000'), 10),
  };
};
scenes['decode/parse 漢字とバイトの文字'] = () => {
  const q = enc('日本語 abc', { mode: 'byte', ecc: 'M', ver: 1 }),
    k = enc('日本語', { mode: 'kanji', ecc: 'M', ver: 1 });
  const rd = (e: Encoded) => parse(e.data, e.ver).chars.map((c) => `${c.s}${c.from}-${c.to}`);
  return { バイト: rd(q), 漢字: rd(k) };
};

export default scenes;
