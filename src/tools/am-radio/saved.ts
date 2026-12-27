/**
 * 条件の保存の形。場面のままなら場面の番号だけ、動かしたら条件をまとめて持つ（FM ラジオと同じ）。
 * 読むときは、壊れた値や前のバージョンの形式でも動くように、項目ごとに検査して範囲へ収める
 */
import { clamp } from '@lib/num/clamp';
import { same } from '@lib/num/eseries';
import { BIND, DEFS } from './params';
import { SCENES, sceneSetup } from './scenes';
import {
  AGC_CHOICES,
  ANT_CHOICES,
  AREA_CHOICES,
  type Choices,
  DET_CHOICES,
  derive,
  fixAshore,
  GROUND_CHOICES,
  MAX_KM,
  MONTH_CHOICES,
  makeCoast,
  SB_CHOICES,
  type Setup,
  TARGET_CHOICES,
  WALL_CHOICES,
} from './setup';

/** 保存する条件。動かす前の場面（‹ › の起点と欄の既定値）と、動かした条件 */
export interface SavedSetup {
  from: number;
  setup: Setup;
}

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Rec) : {});
const num = (x: unknown, lo: number, hi: number, or: number): number =>
  typeof x === 'number' && Number.isFinite(x) ? clamp(x, lo, hi) : or;
const bool = (x: unknown, or: boolean): boolean => (typeof x === 'boolean' ? x : or);
const one = <V>(x: unknown, list: Choices<V>, or: V): V => list.find(([v]) => v === x)?.[0] ?? or;

/** 保存した条件を読む。形が違えば null */
export function readSetup(v: unknown): SavedSetup | null {
  const o = rec(v),
    s = rec(o.setup);
  if (!Object.keys(s).length) return null;
  const from =
      Number.isInteger(o.from) && (o.from as number) >= 0 && (o.from as number) < SCENES.length
        ? (o.from as number)
        : 0,
    base = sceneSetup(from),
    b = rec(s.b),
    c = rec(s.c),
    pos = (x: unknown, or: number) => num(x, 0, MAX_KM, or),
    /* 海岸は 2 つとも有限の数のときだけ使い、小さい順に並べる。違えば作り直す */
    coast =
      Array.isArray(s.coast) &&
      s.coast.length === 2 &&
      s.coast.every((x) => typeof x === 'number' && Number.isFinite(x))
        ? (s.coast as number[]).map((x) => clamp(x, 0, MAX_KM)).sort((x, y) => x - y)
        : null,
    st: Setup = {
      ...base,
      /* 早送りで止めた時刻は 15 分刻みではない。0 以上 24 未満をそのまま読む */
      hour: num(s.hour, 0, 24, base.hour) % 24,
      month: one(s.month, MONTH_CHOICES, base.month),
      ground: one(s.ground, GROUND_CHOICES, base.ground),
      coast: coast ? [coast[0], coast[1]] : null,
      f: num(s.f, 0, 2000, base.f),
      pkW: num(s.pkW, 0, 1000, base.pkW),
      pa: pos(s.pa, base.pa),
      pl: pos(s.pl, base.pl),
      m: num(s.m, 0, 2, base.m),
      bw: num(s.bw, 0, 20000, base.bw),
      comp: bool(s.comp, base.comp),
      limit: bool(s.limit, base.limit),
      compTarget: one(s.compTarget, TARGET_CHOICES, base.compTarget),
      b: {
        ...base.b,
        on: bool(b.on, base.b.on),
        pkW: num(b.pkW, 0, 1000, base.b.pkW),
        p: pos(b.p, base.b.p),
        dHz: num(b.dHz, 0, 1000, base.b.dHz),
      },
      c: { ...base.c, on: bool(c.on, base.c.on), pkW: num(c.pkW, 0, 1000, base.c.pkW), p: pos(c.p, base.c.p) },
      storm: bool(s.storm, base.storm),
      stormRate: num(s.stormRate, 0, 1000, base.stormRate),
      buzz: bool(s.buzz, base.buzz),
      buzzDbuv: num(s.buzzDbuv, 0, 100, base.buzzDbuv),
      buzzDeg: num(s.buzzDeg, 0, 360, base.buzzDeg),
      ant: one(s.ant, ANT_CHOICES, base.ant),
      antDeg: num(s.antDeg, 0, 180, base.antDeg),
      wall: one(s.wall, WALL_CHOICES, base.wall),
      area: one(s.area, AREA_CHOICES, base.area),
      ifbw: num(s.ifbw, 0, 20000, base.ifbw),
      agc: one(s.agc, AGC_CHOICES, base.agc),
      det: one(s.det, DET_CHOICES, base.det),
      sb: one(s.sb, SB_CHOICES, base.sb),
      tune: num(s.tune, -10000, 10000, base.tune),
    };
  /* 数値の欄の値は、欄の並びにある値だけを戻す */
  for (const d of DEFS) {
    const list = typeof d.list === 'function' ? d.list() : (d.list ?? []),
      x = BIND[d.k].get(st);
    if (!list.some((y) => same(x, y))) BIND[d.k].set(st, BIND[d.k].get(base));
  }
  if (st.ground === 'cross' && !st.coast) st.coast = makeCoast(st);
  fixAshore(st);
  return { from, setup: derive(st) };
}
