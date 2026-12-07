/**
 * mandelbrot の計算の固定。fixed（固定小数点）・formula（式と発散の速さ）・morph（式の移り変わり）・orbit（基準の軌道）・
 * ref（基準の選び方）・view（見ている範囲）。軌道は BigInt で正確に求めるので桁の多い中心も通す。
 * client・contour・how・pad・palette・places・render・shader・steps・ref-worker は描画か DOM で対象外
 */

import {
  BAIL,
  FAMS,
  type Formula,
  famOf,
  isInt,
  maxIter,
  nu,
  q1024,
} from '../../../src/lib/cards/shared/mandelbrot-formula';
import { FB, fromDec, fromFix, toFix } from '../../../src/tools/mandelbrot/fixed';
import { MORPH_MS, type Morph, morphAt, REAL_P_MAX, snapMix, snapPower } from '../../../src/tools/mandelbrot/morph';
import { orbit } from '../../../src/tools/mandelbrot/orbit';
import { fkey, pickRef, RefSource, refStale, wantFor } from '../../../src/tools/mandelbrot/ref';
import { fmtPower, fmtZoom, parseView, View, ZOOM_MAX, ZOOM_MIN } from '../../../src/tools/mandelbrot/view';
import type { Scenes } from '../support';

const F = (o: Partial<Formula>): Formula => ({ p: 2, pre: 0, post: 0, conj: false, ...o });
const FORMS: Record<string, Formula> = {
  マンデルブロ: F({}),
  バーニングシップ: F({ pre: 1 }),
  トリコーン: F({ conj: true }),
  セルティック: F({ post: 1 }),
  バッファロー: F({ pre: 1, post: 1 }),
  '3 乗': F({ p: 3 }),
  途中の混ぜ方: F({ pre: 0.25, post: 0.5 }),
  非整数のべき: F({ p: 2.5 }),
};

const scenes: Scenes = {};

/* fixed */
scenes['fixed/toFix・fromFix'] = () => {
  const vs = [0, 1, -1, 0.5, -0.75, 1e-10, -Math.PI, 123456.789, 2 ** -60, 1e-30, Number.NaN, Number.POSITIVE_INFINITY];
  return {
    FB,
    toFix: vs.map((v) => toFix(v)),
    /* 大きさの違う値を 1 つの配列に入れると小さい値が丸められるので、文字にする */
    back: vs.map((v) => fromFix(toFix(v)).toExponential(8)),
    fromBig: [0n, 1n << FB, -(1n << (FB - 1n)), 5n, 123456789n << 100n].map((b) => fromFix(b).toExponential(8)),
  };
};
scenes['fixed/fromDec'] = () =>
  [
    '0',
    '1',
    '-0.5',
    '−0.25',
    '  0.1 ',
    '-0.7436438870371587',
    '0.131825904205330',
    '3',
    '.5',
    '-',
    '12.3456789012345678901234567890',
  ].map((s) => [s, fromDec(s)]);

/* formula */
scenes['formula/FAMS・famOf'] = () => ({
  FAMS,
  BAIL,
  fam: Object.entries(FORMS).map(([k, f]) => [k, famOf(f)]),
  none: famOf(F({ pre: 0.5 })),
});
scenes['formula/q1024・isInt'] = () => ({
  q: [-1, 0, 0.0004, 0.0005, 0.3333, 0.5, 0.9999, 1, 2].map(q1024),
  isInt: [2, 3, 2.5, 2.000000001, 1.9999999999, 0, -2].map(isInt),
});
scenes['formula/maxIter'] = () => [0.5, 1, 10, 100, 1e3, 1e6, 1e12, 1e20, 1e30, 1e100].map((z) => [z, maxIter(z)]);
scenes['formula/nu 点ごと'] = () =>
  Object.fromEntries(
    Object.entries(FORMS).map(([name, f]) => [
      name,
      [
        [0, 0],
        [-1, 0],
        [0.3, 0.5],
        [-0.75, 0.1],
        [0.5, 0.5],
        [-1.5, 0.2],
        [1, 1],
        [-0.5, -0.9],
        [2, 2],
        [0, -1.1],
      ].map(([a, b]) => nu(a, b, f, 200, BAIL)),
    ]),
  );
scenes['formula/nu 格子'] = () => {
  const out: Record<string, number[]> = {};
  for (const [name, f] of Object.entries(FORMS)) {
    const v: number[] = [];
    for (let j = 0; j < 20; j++)
      for (let i = 0; i < 30; i++) v.push(nu(-2.2 + (i * 3) / 30, -1.2 + (j * 2.4) / 20, f, 120, BAIL));
    out[name] = v;
  }
  return out;
};
scenes['formula/nu ジュリア集合'] = () => ({
  basic: Array.from({ length: 20 }, (_, i) => nu(-1.5 + i * 0.15, 0.1, F({}), 100, BAIL, [-0.8, 0.156])),
  ship: Array.from({ length: 20 }, (_, i) => nu(-1.5 + i * 0.15, -0.3, F({ pre: 1 }), 100, BAIL, [-0.5, -0.5])),
  cubic: Array.from({ length: 20 }, (_, i) => nu(-1.5 + i * 0.15, 0.2, F({ p: 3 }), 100, BAIL, [0.3, 0.4])),
});
scenes['formula/nu 半径と反復の違い'] = () => ({
  small: nu(0.5, 0.5, F({}), 50, 4),
  big: nu(0.5, 0.5, F({}), 50, 1e6),
  few: nu(0.3, 0.3, F({}), 3, BAIL),
  zero: nu(0.3, 0.3, F({}), 0, BAIL),
});

/* morph */
scenes['morph/morphAt'] = () => {
  const m: Morph = { from: FORMS.マンデルブロ, to: FORMS.バーニングシップ, t0: 1000, dur: MORPH_MS, deep: false };
  const deep: Morph = { from: F({ p: 2 }), to: F({ p: 4, conj: true, post: 1 }), t0: 0, dur: 100, deep: true };
  return {
    MORPH_MS,
    REAL_P_MAX,
    shallow: [900, 1000, 1100, 1375, 1500, 1750, 1800, 5000].map((t) => morphAt(m, t)),
    deep: [-5, 0, 25, 49, 51, 75, 100].map((t) => morphAt(deep, t)),
    power: [2, 3.5, 8].map((p) => morphAt({ from: F({ p: 2 }), to: F({ p }), t0: 0, dur: 100, deep: false }, 40)),
  };
};
scenes['morph/snap'] = () => ({
  power: [0, 1.4, 1.5, 1.96, 2, 2.04, 2.07, 2.5, 7.99, 8, 9, 100].map((p) => [snapPower(p, false), snapPower(p, true)]),
  mix: [-1, 0, 0.03, 0.04, 0.0412, 0.5, 0.95, 0.9609, 1, 3].map(snapMix),
});

/* orbit */
scenes['orbit/orbit'] = () => {
  const out: Record<string, unknown> = {};
  for (const [name, [x, y]] of Object.entries({
    集合の中心: ['0', '0'],
    集合の内側: ['-0.1', '0.1'],
    '周期 3': ['-0.1225611668766536', '0.7448617666197442'],
    外側: ['0.5', '0.5'],
    遠い: ['2', '2'],
    深い点: ['-0.7436438870371587', '0.1318259042053'],
  })) {
    const o = orbit(fromDec(x), fromDec(y), FORMS.マンデルブロ, 300);
    out[name] = { len: o.len, data: o.data };
  }
  return out;
};
scenes['orbit/orbit 式ごと'] = () =>
  Object.fromEntries(
    Object.entries(FORMS).map(([name, f]) => {
      const o = orbit(fromDec('-0.4'), fromDec('-0.35'), f, 100);
      return [name, { len: o.len, data: o.data }];
    }),
  );
scenes['orbit/orbit 境目'] = () => ({
  zero: orbit(0n, 0n, F({}), 0),
  one: orbit(fromDec('0.2'), 0n, F({}), 1),
  escape: (() => {
    const o = orbit(fromDec('3'), fromDec('3'), F({}), 100);
    return { len: o.len, data: Array.from(o.data.slice(0, 2 * o.len)) };
  })(),
});

/* ref */
scenes['ref/fkey・wantFor'] = () => ({
  keys: Object.values(FORMS).map(fkey),
  want: [0, 100, 2000, 3000, 60000].map(wantFor),
});
scenes['ref/pickRef'] = () => {
  const out: Record<string, unknown> = {};
  for (const [name, cx, cy, span, f] of [
    ['集合の中心', '-0.5', '0', 1.5, F({})],
    ['中心が早く発散', '1.2', '1.2', 0.5, F({})],
    ['深い所', '-0.7436438870371587', '0.1318259042053', 1e-8, F({})],
    ['3 乗', '0.1', '0.1', 0.3, F({ p: 3 })],
  ] as const) {
    const r = pickRef(fromDec(cx), fromDec(cy), span, f, 150);
    out[name] = { x: r.x, y: r.y, key: r.key, want: r.want, len: r.orbit.len, data: r.orbit.data };
  }
  return out;
};
scenes['ref/refStale'] = () => {
  const cx = fromDec('-0.5'),
    cy = 0n,
    f = F({}),
    r = pickRef(cx, cy, 1, f, 100);
  return {
    none: refStale(null, cx, cy, 1, f, 100),
    same: refStale(r, cx, cy, 1, f, 100),
    otherFormula: refStale(r, cx, cy, 1, F({ p: 3 }), 100),
    near: refStale(r, cx + toFix(2), cy, 1, f, 100),
    far: refStale(r, cx + toFix(3), cy, 1, f, 100),
    longer: refStale({ ...r, orbit: { ...r.orbit, len: 5 }, want: 50 }, cx, cy, 1, f, 100),
    longerDone: refStale({ ...r, orbit: { ...r.orbit, len: 51 }, want: 50 }, cx, cy, 1, f, 100),
  };
};
scenes['ref/RefSource'] = () => {
  const src = new RefSource(),
    cx = fromDec('-0.5'),
    f = F({}),
    a = src.get(cx, 0n, 1, f, 100),
    b = src.get(cx, 0n, 1, f, 100),
    c = src.get(cx + toFix(10), 0n, 1, f, 100),
    d = src.get(cx, 0n, 1, F({ p: 3 }), 100);
  return {
    first: a && { x: a.x, len: a.orbit.len, key: a.key },
    sameObject: a === b,
    moved: c && { x: c.x, len: c.orbit.len },
    formula: d && { key: d.key, len: d.orbit.len },
    held: src.ref?.key,
  };
};

/* view */
scenes['view/定数と表示'] = () => ({
  ZOOM_MIN,
  ZOOM_MAX,
  zoom: [0.5, 1, 9.99, 10, 99.5, 999, 1000, 9999.9, 3e13, 9.996e5, 1e30].map(fmtZoom),
  power: [2, 3, 10, 2.5, 1.5, 2.005].map(fmtPower),
});
scenes['view/parseView'] = () =>
  [
    { cx: '123', cy: '-456', z: 10 },
    { cx: '1', cy: '2', z: 0.4 },
    { cx: '1', cy: '2', z: 1e31 },
    { cx: 'x', cy: '2', z: 2 },
    { cx: '1.5', cy: '2', z: 2 },
    { cx: '1', cy: '2', z: '2' },
    { cx: '1', cy: '2' },
    null,
    'a',
    { cx: '-0', cy: '00012', z: Number.NaN },
  ].map((o) => parseView(o));
scenes['view/View 操作'] = () => {
  const v = new View(fromDec('-0.5'), 0n, 1);
  const log: unknown[] = [];
  const snap = (what: string) => log.push({ what, cx: v.cx, cy: v.cy, zoom: v.zoom, moving: v.moving, span: v.span() });
  snap('初め');
  v.zoomBy(4, 0.5, -0.25);
  snap('zoomBy');
  for (let i = 0; i < 5; i++) {
    v.step(0.05);
    snap(`step ${i}`);
  }
  while (v.moving) v.step(0.1);
  snap('止まった');
  v.pan(0.2, -0.1);
  snap('pan');
  v.pinch(0.1, 0.1, -0.2, 0.3, 2.5);
  snap('pinch');
  v.zoomBy(1e40);
  while (v.moving) v.step(0.2);
  snap('上限');
  v.zoomBy(2);
  v.zoomBy(2);
  v.pan(0.1, 0.1);
  v.setMax(100);
  while (v.moving) v.step(0.3);
  snap('setMax');
  v.zoomBy(1e-9);
  while (v.moving) v.step(0.5);
  snap('下限');
  v.jump(5n, 6n, 1e50);
  snap('jump');
  return { log, saved: v.save(), point: v.pointAt(0.5, -0.5), noMove: v.step(0.1) };
};
scenes['view/View 保存の往復'] = () => {
  const v = new View(fromDec('-0.7436438870371587'), fromDec('0.1318259042053'), 1e12),
    p = parseView(v.save());
  return { saved: v.save(), p, same: p?.cx === v.cx && p?.cy === v.cy && p?.zoom === v.zoom };
};

export default scenes;
