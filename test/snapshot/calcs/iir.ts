/**
 * iir の計算の固定。complex・poly（根と安定判別）・elliptic・analog（原型と周波数変換と次数）・digital（双一次変換・SOS・特性・時間応答）・
 * design（仕様から設計・指標）・plot（SVG の組み立て）。根は複素数を文字にして並べ、周波数は 0.45 fs までの 20 点で見る。
 * math（biquad の式の組み立て）・params・theory・client は対象外
 */

import { polyMul } from '../../../src/lib/dsp/poly';
import { fixed, sig } from '../../../src/lib/num/format';
import { mulberry32 } from '../../../src/lib/num/rng';
import {
  A3,
  analogToProto,
  attenAt,
  bessel,
  besselDelay,
  besselPoly,
  butter,
  cheby1,
  cheby2,
  cheby2Pass,
  edgeOf,
  ellip,
  epsOf,
  type Kind,
  lp2bp,
  lp2bs,
  lp2hp,
  lp2lp,
  minOrder,
  NMAX,
  protoToAnalog,
  type Resp,
  rescale,
  type ZPK,
} from '../../../src/tools/iir/analog';
import {
  abs,
  add,
  arg,
  type C,
  canon,
  conj,
  cos,
  cx,
  div,
  exp,
  inv,
  mul,
  neg,
  prodDiff,
  scale,
  sin,
  sqrt,
  sub,
} from '../../../src/tools/iir/complex';
import {
  type Design,
  design,
  f3dB,
  isBand,
  type Mask,
  metrics,
  type Spec,
  selectivity,
  stopEdges,
} from '../../../src/tools/iir/design';
import {
  analogTime,
  bilinear,
  type Curve,
  cumsum,
  impinv,
  impulseBA,
  impulsePF,
  impulseSOS,
  pfToBA,
  prewarp,
  quantize,
  respBA,
  respPF,
  respS,
  respSOS,
  respZ,
  toBA,
  toSOS,
  unwarp,
  zpkFns,
  zRoots,
} from '../../../src/tools/iir/digital';
import {
  acdeR,
  asneR,
  cde,
  cdeR,
  comp,
  ellipdeg,
  ellipK,
  ellipKp,
  landen,
  sne,
  sneR,
} from '../../../src/tools/iir/elliptic';
import { freqAxis, frPlot, line, PZ, pzPlot, sRange, TH, TR, timePlot } from '../../../src/tools/iir/plot';
import { evalZ, evalZd, fromRoots, isStable, roots } from '../../../src/tools/iir/poly';
import { r9, roundNums, type Scenes, str } from '../support';

/** 複素数を文字に（1e-12 より小さい値は 0） */
const cs = (c: C): string => {
  const re = r9(c.re, 1e-12),
    im = r9(c.im, 1e-12);
  return `${re}${im < 0 || Object.is(im, -0) ? '-' : '+'}${Math.abs(im)}j`;
};
/** 粗く丸めた複素数（重根のように、桁の定まらない根に使う） */
const cs3 = (c: C): string => `${(c.re + 0).toFixed(3)}${c.im < 0 ? '-' : '+'}${Math.abs(c.im).toFixed(3)}j`;
const zpk = (f: ZPK): string => `k ${r9(f.k)} z [${f.z.map(cs).join(' ')}] p [${f.p.map(cs).join(' ')}]`;
/** 1 行の文字にまとめる（数は丸める） */
const j = (v: unknown): string => JSON.stringify(v, (_, x) => (typeof x === 'number' ? r9(x, 1e-12) : x));
/** 小数 6 桁に丸めた数の列（0 の近くの値の丸め誤差を消す） */
const q = (a: ArrayLike<number>): number[] => Array.from(a, (x) => Number(x.toFixed(6)) + 0);
const cv = (c: Curve) => ({ mag: q(c.mag), ph: q(c.ph), gd: q(c.gd) });
const S = (s: string): string => str(roundNums(s));
/** 0 から 0.45 fs までの 20 点 [Hz] */
const grid = (fs: number): number[] => Array.from({ length: 20 }, (_, i) => 0.005 * fs + (0.445 * fs * i) / 19);

const scenes: Scenes = {};

/* ---------- complex ---------- */
scenes['complex/四則と関数'] = () => {
  const a = cx(3, -4),
    b = cx(-1.5, 2),
    z = cx(0, 0);
  return {
    add: cs(add(a, b)),
    sub: cs(sub(a, b)),
    mul: cs(mul(a, b)),
    div: [cs(div(a, b)), cs(div(b, a)), cs(div(a, cx(0, 2))), cs(div(cx(1, 1), cx(1e-200, 3e-200)))],
    inv: cs(inv(a)),
    scale: cs(scale(a, -0.5)),
    conj: cs(conj(a)),
    neg: cs(neg(a)),
    abs: [abs(a), abs(z), abs(cx(1e200, 1e200))],
    arg: [arg(a), arg(b), arg(cx(-1, 0)), arg(z)],
    sqrt: [cx(4), cx(-4), cx(3, 4), cx(-3, -4), cx(-3, 4), z, cx(0, 2)].map((c) => cs(sqrt(c))),
    exp: [cx(0, Math.PI), cx(1, 1), cx(-2, 0.5)].map((c) => cs(exp(c))),
    cos: [cx(0.3, 0.2), cx(1, -1)].map((c) => cs(cos(c))),
    sin: [cx(0.3, 0.2), cx(1, -1)].map((c) => cs(sin(c))),
  };
};
scenes['complex/prodDiff と canon'] = () => ({
  prodDiff: [
    cs(prodDiff(cx(2), [cx(1), cx(3, 1), cx(3, -1)])),
    cs(prodDiff(cx(0, 1), [])),
    cs(prodDiff(cx(1), [cx(1)])),
  ],
  canon: canon([cx(-1, 0.5), cx(-3, 1e-12), cx(-1, -0.5), cx(-2, 0), cx(-0.2, 2), cx(-0.2, -2)]).map(cs),
  共役の無い根: canon([cx(-1, 0.5), cx(-4, -3)]).map(cs),
  許容を広く: canon([cx(-1, 0.01), cx(-1, -0.01)], 0.1).map(cs),
});

/* ---------- poly ---------- */
scenes['poly/fromRoots と polyMul'] = () => ({
  fromRoots: [
    fromRoots([]),
    fromRoots([cx(0.5)]),
    fromRoots([cx(0.5, 0.5), cx(0.5, -0.5)]),
    fromRoots([cx(0.9, 0.2), cx(0.9, -0.2), cx(-0.3), cx(0.1)]),
  ],
  polyMul: [polyMul([1, 2], [1, -2]), polyMul([1], [3, 4, 5]), polyMul([1, 0.5, 0.25], [2, 0, -1, 1])],
});
scenes['poly/roots'] = () => {
  const sortRe = (rs: C[]) => rs.map(cs).sort();
  const r = mulberry32(5);
  const rand = Array.from({ length: 9 }, () => r() * 2 - 1);
  return {
    二次: sortRe(roots([1, -3, 2])),
    複素: sortRe(roots([1, 2, 5])),
    三重根の中心: (() => {
      const t = roots([1, -3, 3, -1]);
      return [r9(t.reduce((a, c) => a + c.re, 0) / 3, 1e-12), t.every((c) => Math.hypot(c.re - 1, c.im) < 1e-3)];
    })(),
    先頭が0: sortRe(roots([0, 0, 1, -3, 2])),
    末尾が0: sortRe(roots([1, -3, 2, 0, 0])),
    一次: sortRe(roots([2, -4])),
    定数: sortRe(roots([5])),
    全部0: sortRe(roots([1, 0, 0])),
    大きさが違う: sortRe(roots([1, -1e6, 1e12 - 1, -1e12 + 1].slice(0, 3))),
    八次: sortRe(roots([1, 0, 0, 0, 0, 0, 0, 0, -1])),
    乱数の係数: sortRe(roots(rand)),
  };
};
scenes['poly/isStable'] = () => ({
  安定: isStable([1, -0.5]),
  不安定: isStable([1, -1.5]),
  境目: isStable([1, -1]),
  二次: [isStable([1, -1, 0.5]), isStable([1, -2, 1.2]), isStable([1, 0, 1]), isStable([1, 0, -0.99])],
  a0が0: isStable([0, 1]),
  定数: isStable([2]),
  極に近い: [isStable([1, -1.9999, 0.99995]), isStable([1, -2.0001, 1.0001])],
  六次: [
    isStable(
      fromRoots(
        Array.from({ length: 3 }, (_, i) => cx(0.98 * Math.cos(1 + i), 0.98 * Math.sin(1 + i))).flatMap((c) => [
          c,
          conj(c),
        ]),
      ),
    ),
    isStable(fromRoots([cx(0.7, 0.8), cx(0.7, -0.8), cx(0.5)])),
  ],
});
scenes['poly/evalZ と evalZd'] = () => {
  const c = [1, -0.8, 0.3, 0.1];
  return [0, 0.4, 1.5, Math.PI].map((w) => ({ w, z: cs(evalZ(c, w)), d: cs(evalZd(c, w)) }));
};

/* ---------- elliptic ---------- */
const KS = [0, 0.1, 0.5, 0.9, 0.999, 1 - 1e-9];
scenes['elliptic/母数ごとの値'] = () =>
  KS.map((k) => ({ k, comp: comp(k), landen: landen(k), K: ellipK(k), Kp: ellipKp(k) }));
scenes['elliptic/sn と cd'] = () => {
  const us = [0, 0.25, 0.5, 0.75, 1];
  return {
    sneR: [0.3, 0.9].map((k) => us.map((u) => sneR(u, k))),
    cdeR: [0.3, 0.9].map((k) => us.map((u) => cdeR(u, k))),
    複素: [cx(0.3, 0.2), cx(0.5, -0.4)].map((u) => ({ sn: cs(sne(u, 0.7)), cd: cs(cde(u, 0.7)) })),
    k0は三角関数: [sneR(0.5, 0), Math.sin(Math.PI / 4)],
  };
};
scenes['elliptic/逆関数'] = () => ({
  acdeR: [0, 0.2, 0.6, 0.95, 1].map((w) => acdeR(w, 0.8)),
  asneR: [0, 0.2, 0.6, 0.95, 1].map((w) => asneR(w, 0.8)),
  往復: [0.1, 0.4, 0.8].map((u) => acdeR(cdeR(u, 0.6), 0.6)),
});
scenes['elliptic/ellipdeg'] = () =>
  [1, 2, 3, 4, 5, 8].map((N) => j({ N, 緩い: ellipdeg(N, 0.01), 厳しい: ellipdeg(N, 0.0005, comp(0.0005)) }));

/* ---------- analog ---------- */
scenes['analog/定数と ε'] = () => ({ A3, NMAX, eps: [0.1, 1, A3, 3, 40, 80].map(epsOf) });
scenes['analog/butter'] = () => ({
  次数: [1, 2, 3, 4, 5, 6, 9].map((N) => zpk(butter(N))),
  リップル1dB: zpk(butter(4, 1)),
  次数20: zpk(butter(NMAX)),
});
scenes['analog/cheby1'] = () => ({
  次数: [1, 2, 3, 4, 5, 6].map((N) => zpk(cheby1(N, 1))),
  リップル: [0.1, 0.5, 3].map((a) => zpk(cheby1(4, a))),
});
scenes['analog/cheby2'] = () => ({
  次数: [1, 2, 3, 4, 5, 6].map((N) => zpk(cheby2(N, 40))),
  減衰: [20, 60].map((a) => zpk(cheby2(4, a))),
  通過域端: [2, 3, 5, 8].map((N) => cheby2Pass(N, 1, 40)),
});
scenes['analog/ellip'] = () => ({
  次数: [1, 2, 3, 4, 5, 6, 7].map((N) => {
    const e = ellip(N, 1, 40);
    return `${zpk(e)} ks ${r9(e.ks)}`;
  }),
  緩い仕様: (() => {
    const e = ellip(5, 0.5, 60);
    return `${zpk(e)} ks ${r9(e.ks)}`;
  })(),
});
scenes['analog/bessel'] = () => ({
  besselPoly: [1, 2, 3, 5].map(besselPoly),
  delay: [1, 2, 3, 4, 6].map((N) => zpk(besselDelay(N))),
  既定: [1, 2, 3, 4, 5, 6, 8].map((N) => zpk(bessel(N))),
  減衰1dB: zpk(bessel(4, 1)),
});
scenes['analog/attenAt・rescale・edgeOf'] = () => {
  const f = cheby1(3, 1),
    b = bessel(3);
  return {
    attenAt: [0.1, 0.5, 1, 2, 10].map((w) => attenAt(f, w)),
    rescale: zpk(rescale(f, 2.5)),
    edge: [3, 20, 40].map((A) => edgeOf(butter(4), A)),
    edgeベッセル: [1, 3].map((A) => edgeOf(b, A)),
    ベッセルの減衰: [0.5, 1, 2].map((w) => attenAt(b, w)),
  };
};
scenes['analog/minOrder'] = () => {
  const kinds: Kind[] = ['butter', 'cheby1', 'cheby2', 'ellip', 'bessel'];
  const out: Record<string, unknown> = {};
  for (const k of kinds)
    out[k] = j([1.5, 4].map((W) => ({ W, 緩い: minOrder(k, W, 3, 20), 厳しい: minOrder(k, W, 0.5, 60) })));
  out.ベッセルの緩い仕様 = j([
    minOrder('bessel', 2, 3, 10),
    minOrder('bessel', 6, 3, 30),
    minOrder('bessel', 3, 1, 20),
  ]);
  out.上限を超える = j(kinds.map((k) => minOrder(k, 1.01, 0.1, 90)));
  return out;
};
scenes['analog/周波数変換'] = () => {
  const protos: [string, ZPK][] = [
    ['butter3', butter(3)],
    ['cheby2 4', cheby2(4, 40)],
    ['ellip4', ellip(4, 1, 40)],
  ];
  const out: Record<string, unknown> = {};
  for (const [n, f] of protos)
    out[n] = {
      lp: zpk(lp2lp(f, 2000)),
      hp: zpk(lp2hp(f, 2000)),
      bp: zpk(lp2bp(f, 2000, 800)),
      bs: zpk(lp2bs(f, 2000, 800)),
    };
  return out;
};
scenes['analog/原型と変換後の周波数の写像'] = () => {
  const out: Record<string, unknown> = {};
  for (const r of ['lp', 'hp', 'bp', 'bs'] as Resp[])
    out[r] = {
      toAnalog: [1.2, 2, 5].map((W) => protoToAnalog(r, W, 2000, 600)),
      toProto: [500, 1500, 2000, 3500].map((w) => analogToProto(r, w, 2000, 600)),
    };
  return out;
};

/* ---------- digital ---------- */
const FS = 8000;
scenes['digital/prewarp と unwarp'] = () => ({
  prewarp: [10, 500, 1000, 2000, 3900].map((f) => prewarp(f, FS)),
  unwarp: [100, 5000, 20000, 1e6].map((w) => unwarp(w, FS)),
  往復: [300, 1800, 3800].map((f) => unwarp(prewarp(f, FS), FS)),
});
const sampleZpk = (): [string, ZPK][] => [
  ['butter4', lp2lp(butter(4), prewarp(1000, FS))],
  ['cheby1 3 hp', lp2hp(cheby1(3, 1), prewarp(1500, FS))],
  [
    'cheby2 4 bp',
    lp2bp(cheby2(4, 40), Math.sqrt(prewarp(800, FS) * prewarp(1400, FS)), prewarp(1400, FS) - prewarp(800, FS)),
  ],
  [
    'ellip4 bs',
    lp2bs(ellip(4, 1, 40), Math.sqrt(prewarp(900, FS) * prewarp(1300, FS)), prewarp(1300, FS) - prewarp(900, FS)),
  ],
];
scenes['digital/bilinear'] = () => Object.fromEntries(sampleZpk().map(([n, f]) => [n, zpk(bilinear(f, FS))]));
scenes['digital/toSOS'] = () => {
  const out: Record<string, unknown> = {};
  for (const [n, f] of sampleZpk()) {
    const d = bilinear(f, FS);
    for (const [order, gain] of [
      ['up', 'linf'],
      ['down', 'first'],
    ] as const)
      out[`${n} ${order} ${gain}`] = toSOS(d, order, gain).map((s) => ({
        b: s.b,
        a: s.a,
        p: s.p.map(cs).join(' '),
        peak: Number(s.peak.toFixed(6)) + 0,
      }));
  }
  const d = bilinear(lp2lp(butter(5), prewarp(700, FS)), FS);
  out['奇数次 全部の既定'] = toSOS(d).map((s) => ({ b: s.b, a: s.a, peak: Number(s.peak.toFixed(6)) + 0 }));
  out.零点なし = toSOS({ z: [], p: [cx(0.5, 0.5), cx(0.5, -0.5)], k: 0.3 }).map((s) => ({ b: s.b, a: s.a }));
  return out;
};
scenes['digital/toBA と quantize と zRoots'] = () => {
  const d = bilinear(lp2lp(butter(4), prewarp(1000, FS)), FS),
    { b, a } = toBA(d);
  return {
    b,
    a,
    量子化: [0.123456789, -5.55555, 0, 1e-7, 123456.789].map((x) => ({
      f32: quantize(x, 'f32'),
      d3: quantize(x, '3'),
      d6: quantize(x, '6'),
    })),
    分母の根: zRoots(a).map(cs),
    分子の根: zRoots(b).map(cs3),
  };
};
scenes['digital/zpkFns'] = () => {
  const out: Record<string, unknown> = {};
  for (const [n, f] of sampleZpk()) {
    const F = zpkFns(bilinear(f, FS)),
      ws = grid(FS).map((x) => (2 * Math.PI * x) / FS);
    out[n] = { mag: q(ws.map(F.mag)), gd: q(ws.map(F.gd)) };
  }
  return out;
};
scenes['digital/respZ と respBA と respSOS が一致'] = () => {
  const out: Record<string, unknown> = {};
  const f = grid(FS);
  for (const [n, z] of sampleZpk().slice(0, 2)) {
    const d = bilinear(z, FS),
      { b, a } = toBA(d);
    out[n] = { Z: cv(respZ(d, f, FS)), BA: q(respBA(b, a, f, FS).mag), SOS: q(respSOS(toSOS(d), f, FS).mag) };
  }
  return out;
};
scenes['digital/respS'] = () => {
  const out: Record<string, unknown> = {};
  for (const [n, z] of sampleZpk()) out[n] = cv(respS(z, grid(FS), FS));
  return out;
};
scenes['digital/インパルス不変法'] = () => {
  const out: Record<string, unknown> = {};
  const f = grid(FS);
  for (const [n, z] of sampleZpk().slice(0, 2)) {
    const pf = impinv(z, FS),
      { b, a } = pfToBA(pf);
    out[n] = {
      pf: { d: pf.d, c: pf.c.map(cs).join(' '), q: pf.q.map(cs).join(' ') },
      b,
      a,
      resp: cv(respPF(pf, f, FS)),
      h: impulsePF(pf, 16),
      時間: analogTime(z, FS, 16),
    };
  }
  /* 分子と分母が同じ次数（定数項あり） */
  const e = lp2bs(butter(2), 2 * Math.PI * 1000, 2 * Math.PI * 400),
    pf = impinv(e, FS);
  out['同じ次数 bs'] = { d: pf.d, q: pf.q.map(cs), h: impulsePF(pf, 12) };
  return out;
};
scenes['digital/時間応答'] = () => {
  const out: Record<string, unknown> = {};
  for (const [n, z] of sampleZpk().slice(0, 3)) {
    const d = bilinear(z, FS),
      { b, a } = toBA(d),
      sos = toSOS(d);
    out[n] = { sos: impulseSOS(sos, 40), ba: impulseBA(b, a, 40), step: cumsum(impulseSOS(sos, 40)) };
  }
  out.長さ0 = [
    impulseSOS(toSOS(bilinear(sampleZpk()[0][1], FS)), 0),
    impulseBA([1], [1, -0.5], 0),
    cumsum(new Float64Array(0)),
  ];
  out.直接形 = impulseBA([1, 0.5], [1, -0.9, 0.2], 12);
  return out;
};

/* ---------- design ---------- */
const KINDS: Kind[] = ['butter', 'cheby1', 'cheby2', 'ellip', 'bessel'];
const RESPS: Resp[] = ['lp', 'hp', 'bp', 'bs'];
const spec = (kind: Kind, resp: Resp, mode: 'order' | 'spec', over: Partial<Spec> = {}): Spec => {
  const band = isBand(resp);
  const edges =
    resp === 'lp'
      ? { f1: 1000, f2: 1000, s1: 1600, s2: 1600 }
      : resp === 'hp'
        ? { f1: 1600, f2: 1600, s1: 1000, s2: 1000 }
        : resp === 'bp'
          ? { f1: 1000, f2: 1500, s1: 600, s2: 2200 }
          : { f1: 800, f2: 1800, s1: 1000, s2: 1500 };
  return { kind, resp, mode, n: 4, ap: 1, as: 40, fs: FS, ...edges, ...(band ? {} : {}), ...over };
};
const maskOf = (m: Mask) => ({ pass: m.pass, ap: m.ap, stop: m.stop, as: m.as });
const summary = (D: Design) => ({
  N: D.N,
  exact: D.exact,
  short: D.short,
  wst: D.wst,
  sel: D.sel,
  wo: D.wo,
  bw: D.bw,
  mask: maskOf(D.mask),
  dig: zpk(D.dig),
});
const full = (D: Design) => ({ ...summary(D), proto: zpk(D.proto), ana: zpk(D.ana), ana0: zpk(D.ana0) });
scenes['design/次数を指定 全組み合わせ'] = () => {
  const out: Record<string, unknown> = {};
  for (const k of KINDS)
    for (const r of ['lp', 'bp'] as Resp[]) out[`${k} ${r}`] = j(summary(design(spec(k, r, 'order', { n: 3 }))));
  for (const r of ['hp', 'bs'] as Resp[]) out[`ellip ${r}`] = j(summary(design(spec('ellip', r, 'order', { n: 3 }))));
  for (const k of KINDS) out[`${k} lp 原型とアナログ`] = j(full(design(spec(k, 'lp', 'order', { n: 3 }))));
  return out;
};
scenes['design/仕様から設計 全組み合わせ'] = () => {
  const out: Record<string, unknown> = {};
  for (const k of KINDS)
    for (const r of RESPS) {
      const D = design(spec(k, r, 'spec'));
      out[`${k} ${r}`] = j({ ...summary(D), dig: { k: D.dig.k, 極の数: D.dig.p.length } });
    }
  return out;
};
scenes['design/次数の固定と上限'] = () => ({
  nFix: j(summary(design(spec('ellip', 'lp', 'spec', { nFix: 3 })))),
  上限: ['butter', 'cheby1', 'cheby2', 'ellip', 'bessel'].map((k) => {
    const D = design(spec(k as Kind, 'lp', 'spec', { s1: 1020, as: 80 }));
    return { k, N: D.N, short: D.short, exact: D.exact };
  }),
  次数が小数: design(spec('butter', 'lp', 'order', { n: 3.6 })).N,
});
scenes['design/selectivity と stopEdges'] = () => {
  const out: Record<string, unknown> = {};
  for (const r of RESPS) {
    const s = spec('butter', r, 'spec'),
      D = design(s);
    out[r] = { selectivity: selectivity(s), stopEdges: stopEdges(r, 2.5, D.wo, D.bw, FS) };
  }
  out.isBand = RESPS.map(isBand);
  return out;
};
scenes['design/metrics 仕様から'] = () => {
  const out: Record<string, unknown> = {};
  for (const k of KINDS)
    for (const r of ['lp', 'bp'] as Resp[]) out[`${k} ${r}`] = j(metrics(design(spec(k, r, 'spec'))));
  for (const r of ['hp', 'bs'] as Resp[]) out[`ellip ${r}`] = j(metrics(design(spec('ellip', r, 'spec'))));
  return out;
};
scenes['design/metrics 次数から'] = () => {
  const out: Record<string, unknown> = {};
  for (const k of KINDS)
    for (const r of ['lp', 'bp'] as Resp[]) out[`${k} ${r}`] = j(metrics(design(spec(k, r, 'order', { n: 5 }))));
  return out;
};
scenes['design/f3dB'] = () => {
  const out: Record<string, unknown> = {};
  for (const r of RESPS) out[r] = f3dB(design(spec('cheby1', r, 'spec')));
  return out;
};

/* ---------- plot ---------- */
scenes['plot/sig と fixed'] = () => ({
  sig: [
    sig(0, 3),
    sig(123.456, 3),
    sig(-0.000123456, 2),
    sig(1500, 2, true),
    sig(1.5, 4, true),
    sig(1.5, 4),
    sig(NaN, 3),
    sig(Infinity, 3),
    sig(-Infinity, 3),
    sig(1e-9, 3),
  ],
  fixed: [
    fixed(0, 3),
    fixed(-0.0001, 3),
    fixed(-1.2345, 2),
    fixed(NaN, 2),
    fixed(Infinity, 1),
    fixed(-Infinity, 1),
    fixed(12.5, 0),
  ],
});
scenes['plot/line'] = () => {
  const n = 120;
  const X = (k: number) => (k / (n - 1)) * 400,
    Y = (v: number) => 120 - v * 2;
  return {
    正弦: S(line(n, X, (k) => 50 * Math.sin(k / 6), Y, false)),
    密な点: line(
      2000,
      (k) => (k / 1999) * 400,
      (k) => (k % 7) * 3,
      Y,
      false,
    ).length,
    'NaN で切る': line(
      30,
      (k) => k * 10,
      (k) => (k % 10 === 4 ? NaN : k),
      Y,
      false,
    ),
    位相の折り返し: line(
      30,
      (k) => k * 10,
      (k) => ((k * 50 + 170) % 360) - 180,
      Y,
      true,
    ),
    折り返しを切らない: line(
      12,
      (k) => k * 10,
      (k) => ((k * 50 + 170) % 360) - 180,
      Y,
      false,
    ),
    空: line(0, X, () => 0, Y, false),
  };
};
scenes['plot/freqAxis'] = () => {
  const out: Record<string, unknown> = {};
  for (const [name, fs, log, f0] of [
    ['対数 48k', 48000, true, 20],
    ['対数 8k', 8000, true, 100],
    ['線形 8k', 8000, false, 0],
    ['線形 44.1k', 44100, false, 0],
  ] as const) {
    const ax = freqAxis(fs, log, f0);
    out[name] = {
      log: ax.log,
      f0: ax.f0,
      f1: ax.f1,
      grid: S(ax.grid),
      labels: roundNums(ax.labels),
      X: [0, f0 * 2, fs / 8, fs / 2].map((f) => ax.X(f)),
      F: [0, 100, 200, 400].map((x) => ax.F(x)),
    };
  }
  return out;
};
scenes['plot/frPlot'] = () => {
  const out: Record<string, unknown> = {};
  const f = Array.from({ length: 200 }, (_, i) => 20 * (FS / 2 / 20) ** (i / 199) * 0.999);
  const D = design(spec('ellip', 'lp', 'spec')),
    D2 = design(spec('butter', 'bp', 'spec'));
  const a = respZ(D.dig, f, FS),
    b = respS(D.ana0, f, FS),
    c = respZ(D2.dig, f, FS);
  for (const log of [true, false]) {
    const ax = freqAxis(FS, log, 20);
    for (const view of log ? (['mag', 'ph', 'gd'] as const) : (['mag'] as const)) {
      const p = frPlot({ f, a, b, view, ax, bot: -80, mask: D.mask });
      out[`${log ? '対数' : '線形'} ${view}`] = {
        t1: S(p.t1),
        t2: S(p.t2),
        mask: roundNums(p.mask),
        maskLine: roundNums(p.maskLine),
        axes: roundNums(p.axes),
        dv: p.dv,
        y0: p.y0,
      };
    }
  }
  const p = frPlot({ f, a: c, b: null, view: 'mag', ax: freqAxis(FS, true, 20), bot: -120, mask: D2.mask });
  out['帯域 b なし'] = { t1: S(p.t1), t2: p.t2, mask: roundNums(p.mask), axes: roundNums(p.axes), dv: p.dv, y0: p.y0 };
  return out;
};
scenes['plot/pzPlot と sRange'] = () => {
  const D = design(spec('cheby2', 'bp', 'spec')),
    L = design(spec('ellip', 'lp', 'order', { n: 5 }));
  const lab = (v: number) => String(Number(v.toPrecision(3)));
  const pz = (
    z: readonly C[],
    p: readonly C[],
    R: number,
    plane: 'z' | 's',
    circle: boolean,
    z2?: readonly C[],
    p2?: readonly C[],
  ) => {
    const r = pzPlot({ z, p, z2, p2, R, plane, circle, lab });
    return { grid: S(r.grid), marks: roundNums(r.marks) };
  };
  return {
    PZ,
    z平面: pz(D.dig.z, D.dig.p, 1.5, 'z', true),
    s平面: pz(L.proto.z, L.proto.p, sRange(L.proto.z, L.proto.p), 's', true),
    二つ重ねる: pz(L.dig.z, L.dig.p, 1.2, 'z', true, L.dig.z, L.dig.p),
    重なる根と範囲外: pz([cx(0.5), cx(0.5), cx(0.5), cx(3, 4)], [cx(-0.2, 0.3), cx(-0.2, 0.3)], 2, 'z', false),
    sRange: [
      sRange(L.proto.z, L.proto.p),
      sRange([], []),
      sRange([cx(0, 100)], [cx(-1, 1)]),
      sRange([cx(0, 2)], [cx(-1, 1), cx(-1, -1)]),
    ],
  };
};
scenes['plot/timePlot'] = () => {
  const out: Record<string, unknown> = {};
  const D = design(spec('butter', 'lp', 'spec')),
    h = impulseSOS(toSOS(D.dig), 400),
    s = cumsum(h),
    tm = (r: ReturnType<typeof timePlot>) => ({
      t1: S(r.t1),
      width: r.width,
      dots: S(r.dots),
      t2: S(r.t2),
      zero: r.zero,
      axes: S(r.axes),
      vd: r.vd,
      d: r.d,
      nEnd: r.nEnd,
      X: [0, 5, 20].map((n) => r.X(n)),
    });
  out.constants = { TR, TH };
  out['棒 長さ16'] = tm(timePlot(h, null, 16, true));
  out['棒 長さ80'] = tm(timePlot(h, s, 80, true));
  out['折れ線 ステップ'] = tm(timePlot(s, h, 120, false));
  out.負だけ = tm(
    timePlot(
      Float64Array.from(h, (x) => -Math.abs(x)),
      null,
      40,
      true,
    ),
  );
  out['0だけ'] = tm(timePlot(new Float64Array(30), null, 24, true));
  out['b に NaN'] = tm(
    timePlot(
      h,
      Float64Array.from(h, (x, i) => (i % 5 === 0 ? NaN : x)),
      40,
      false,
    ),
  );
  return out;
};

export default scenes;
