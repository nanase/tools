/**
 * passive-combination の計算の固定。search（直列・並列の組み合わせ探索）・model（組の平坦化・式・誤差の表記・カラーコード）・circuit（回路図の SVG 文字列）。
 * 値は E6〜E12 の小さな範囲（探索は数十個の値）。時刻は差し替えて、途中経過と早期終了も通す。params（設定）・worker は対象外
 */
import { circuitSvg } from '../../../src/tools/passive-combination/circuit';
import {
  bands,
  type Cand,
  cand,
  codeOf,
  conn,
  errTxt,
  expr,
  flat,
  GOLD,
  leaves,
  nval,
  SILVER,
  short,
  usable,
} from '../../../src/tools/passive-combination/model';
import type { Ty } from '../../../src/tools/passive-combination/params';
import {
  createSearch,
  type Found,
  MAX_N,
  type SearchInput,
  type Tree,
} from '../../../src/tools/passive-combination/search';
import { type Scenes, str } from '../support';

const scenes: Scenes = {};

/** 探索の結果を、本数・値・誤差・式にして返す */
const list = (found: Found[], ty: Ty, target: number) =>
  found.map((f) => {
    const c = cand(f, ty, target);
    return { v: c.v, e: c.e, 式: c.x, 種類: c.k, 本数: c.n };
  });

/** 呼ぶたびに step ms 進む時計 */
const ticker = (step = 100) => {
  let t = 0;
  return () => {
    t += step;
    return t;
  };
};

const E6 = usable(6, { t: 1234, min: 100, max: 10000, ex: [] });
const E12 = usable(12, { t: 1234, min: 220, max: 4700, ex: [] });

scenes['usable/使う値'] = () => ({
  E6: E6,
  E12: E12,
  目標と同じ値を除く: usable(12, { t: 1000, min: 470, max: 2200, ex: [] }),
  除外: usable(12, { t: 1234, min: 470, max: 1500, ex: [680, 1000] }),
  空: usable(6, { t: 1, min: 5000, max: 6000, ex: [] }),
});

/* search */
scenes['search/2 本から 4 本 E6'] = () => {
  const inp: SearchInput = { t: 1234, v: E6, stop: null, K: 6 },
    s = createSearch(inp),
    out: Record<string, unknown> = {};
  for (const n of [2, 3, 4]) {
    const [reason, found] = s.run(n);
    out[`${n} 本`] = { reason, 候補: list(found, 'R', 1234) };
  }
  return out;
};
scenes['search/5 本 E6 と範囲外'] = () => {
  const s = createSearch({ t: 1234, v: usable(6, { t: 1234, min: 470, max: 3300, ex: [] }), stop: null, K: 4 });
  const [reason, found] = s.run(5);
  let e1 = '',
    e2 = '';
  try {
    s.run(1);
  } catch (e) {
    e1 = (e as Error).message;
  }
  try {
    s.run(MAX_N + 1);
  } catch (e) {
    e2 = (e as Error).message;
  }
  return { reason, 候補: list(found, 'R', 1234), e1, e2 };
};
scenes['search/値が無いと例外'] = () => {
  try {
    createSearch({ t: 1, v: [], stop: null, K: 3 });
    return 'ok';
  } catch (e) {
    return (e as Error).message;
  }
};
scenes['search/誤差の条件で早く終える'] = () => {
  const out: Record<string, unknown> = {};
  for (const stop of [0.5, 0.01, 0]) {
    const s = createSearch({ t: 1234, v: E12, stop, K: 3 }, ticker());
    const [reason, found] = s.run(3);
    out[`stop ${stop}`] = { reason, 候補: list(found, 'R', 1234) };
  }
  return out;
};
scenes['search/途中経過'] = () => {
  const s = createSearch({ t: 1234, v: E12, stop: null, K: 3 }, ticker(200)),
    log: [number, number | null][] = [];
  const [reason, found] = s.run(4, (p, l) => log.push([Math.round(p * 1000) / 1000, l ? l.length : null]));
  return { reason, 件数: log.length, 先頭: log.slice(0, 6), 終わり: log.slice(-3), 候補: list(found, 'R', 1234) };
};
scenes['search/コンデンサと目標が小さい'] = () => {
  const v = usable(6, { t: 1e-6, min: 1e-9, max: 1e-6, ex: [] }),
    s = createSearch({ t: 3.3e-7, v, stop: null, K: 4 }),
    [reason, found] = s.run(3);
  return { reason, 候補: list(found, 'C', 3.3e-7) };
};
scenes['search/目標が範囲の外'] = () => {
  const out: Record<string, unknown> = {};
  for (const t of [1, 1e9]) {
    const [reason, found] = createSearch({ t, v: E6, stop: null, K: 3 }).run(3);
    out[`目標 ${t}`] = { reason, 候補: list(found, 'R', t) };
  }
  return out;
};

/* model */
const T3: Tree = ['S', ['P', 1000, 2200], ['S', 470, ['S', 330, 100]]];
scenes['model/flat と nval と leaves'] = () => {
  const out: Record<string, unknown> = {};
  const cases: [string, Tree][] = [
    ['一本', 470],
    ['直列二本', ['S', 100, 330]],
    ['並列二本', ['P', 100, 330]],
    ['入れ子を平らに', T3],
    ['並列の中の並列', ['P', ['P', 220, 330], ['S', 100, 100]]],
  ];
  for (const [n, t] of cases) {
    const f = flat(t);
    out[n] = { f, 値: nval(f), 素子: leaves(f) };
  }
  return out;
};
scenes['model/conn と expr と short'] = () => {
  const f = flat(T3);
  return {
    conn: (['R', 'C', 'L'] as const).map((ty) => [ty, conn('S', ty), conn('P', ty)]),
    expr: (['R', 'C'] as const).map((ty) => expr(f, ty)),
    exprの入れ子: expr(flat(['P', ['P', 220, 330], ['S', 100, 100]]), 'R'),
    short: [1, 4.7, 1000, 2200, 4.7e-6, 3.3e-9, 1e-12, 0.047].map(short),
  };
};
const cs = (ty: Ty, t: number, f: Found): Cand => cand(f, ty, t);
scenes['model/cand'] = () => ({
  R: cs('R', 1234, { v: 1230.5, t: ['S', ['P', 1000, 2200], 470] }),
  C: cs('C', 1e-6, { v: 1.02e-6, t: ['P', 470e-9, 560e-9] }),
  一致: cs('R', 1000, { v: 1000, t: ['S', 470, 530] }),
});
scenes['model/errTxt'] = () => [0, 1e-13, 0.5, -0.5, 0.0123, -0.001, 0.00012, -3.4e-7, 2e-10, 1e-14, 12].map(errTxt);
scenes['model/bands カラーコード'] = () => ({
  金: [1, 4.7, 10, 47, 100, 330, 1000, 2200, 4.7e6, 10e6, 1e9, 0.1, 0.01, 0.001, 9.99e10].map((v) => [
    v,
    bands(v, GOLD),
  ]),
  銀: [22, 180e-6 * 1e6, 1.23, 4.99e3, 10.1e3].map((v) => [v, bands(v, SILVER)]),
  五本帯: [1.23e3, 4.99e3, 100.5, 0.123, 0.999, 9.99e3].map((v) => [v, bands(v, GOLD)]),
});
scenes['model/codeOf'] = () => ({
  R: [100, 4700, 1.5e6, 0.47].map((v) => [v, codeOf(v, 'R')]),
  L: [10e-6, 220e-6, 1e-3, 33e-9].map((v) => [v, codeOf(v, 'L')]),
  C: codeOf(1e-6, 'C'),
});

/* circuit */
const svgOf = (ty: Ty, target: number, t: Tree, v: number) => {
  const c = cand({ v, t }, ty, target);
  const s = circuitSvg(c, ty);
  return {
    長さ: s.length,
    本体: str(s),
    回路図の枠: /viewBox="([^"]+)"/.exec(s)?.[1],
    ラベル: /aria-label="([^"]+)"/.exec(s)?.[1],
  };
};
scenes['circuit/回路図 抵抗器'] = () => ({
  一本: svgOf('R', 470, 470, 470),
  直列: svgOf('R', 430, ['S', 100, 330], 430),
  並列: svgOf('R', 70, ['P', 100, 330], 76.74),
  混合: svgOf('R', 1234, T3, nval(flat(T3))),
  五本直列: svgOf('R', 1000, ['S', ['S', 100, 100], ['S', ['S', 100, 100], 600]], 1000),
});
scenes['circuit/回路図 インダクタとコンデンサ'] = () => ({
  インダクタ: svgOf('L', 3e-4, ['P', 470e-6, 820e-6], 2.99e-4),
  コンデンサ: svgOf('C', 1e-6, ['S', 470e-9, ['P', 560e-9, 100e-9]], 1.02e-6),
  カラーコードなし: svgOf('R', 1234, ['S', 1234.5, 3], 1237.5),
});

export default scenes;
