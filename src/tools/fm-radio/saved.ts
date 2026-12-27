/**
 * 条件の保存の形。場面のままなら場面の番号とアンテナの前後の位置だけ、動かしたら条件をまとめて持つ。
 * 読むときは、壊れた値や前のバージョンの形式でも動くように、項目ごとに検査して範囲へ収める
 */
import { clamp } from '@lib/num/clamp';
import { ERP, TX_H } from './params';
import { ANTENNAS, type AntennaKey } from './propagation';
import { SCENES, type Setup, setupOf } from './scenes';
import { TERRAINS, Terrain } from './terrain';

/** 保存する条件。地形と、場面から動かした条件 */
export interface SavedSetup {
  terrain: number;
  /** 動かす前の場面（‹ › の起点） */
  from: number;
  setup: Setup;
}

/** アンテナの前後の位置の端 [m] */
export const FINE_MAX = 6;
/** 場面のまま動かした、アンテナの前後の位置を読む */
export const readFine = (v: unknown): number =>
  typeof v === 'number' && Number.isFinite(v) ? clamp(v, -FINE_MAX, FINE_MAX) : 0;

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Rec) : {});

/** 保存した条件を読む。地形が分からなければ null */
export function readSetup(v: unknown): SavedSetup | null {
  const o = rec(v),
    index = (x: unknown, n: number) =>
      Number.isInteger(x) && (x as number) >= 0 && (x as number) < n ? (x as number) : -1,
    terrain = index(o.terrain, TERRAINS.length);
  if (terrain < 0) return null;
  const def = TERRAINS[terrain],
    ground = new Terrain(def),
    from = Math.max(0, index(o.from, SCENES.length)),
    base = setupOf(SCENES[from], def),
    s = rec(o.setup),
    tx = rec(s.tx),
    rx = rec(s.rx),
    tx2 = rec(s.tx2),
    plane = rec(s.plane),
    num = (x: unknown, lo: number, hi: number, or: number) =>
      typeof x === 'number' && Number.isFinite(x) ? clamp(x, lo, hi) : or,
    bool = (x: unknown, or: boolean) => (typeof x === 'boolean' ? x : or),
    one = <T>(x: unknown, list: readonly T[], or: T): T => (list.includes(x as T) ? (x as T) : or),
    station = (t: Rec, or: { x: number; h: number; erp: number }) => ({
      x: ground.ashore(ground.clampX(num(t.x, 0, def.km, or.x))),
      h: num(t.h, TX_H.min, TX_H.max, or.h),
      erp: num(t.erp, ERP.min, ERP.max, or.erp),
    });
  return {
    terrain,
    from,
    setup: {
      tx: station(tx, base.tx),
      rx: {
        x: ground.clampX(num(rx.x, 0, def.km, base.rx.x)),
        h: num(rx.h, 1, 30, base.rx.h),
        ant: one(rx.ant, Object.keys(ANTENNAS) as AntennaKey[], base.rx.ant),
        dir: num(rx.dir, 0, 180, base.rx.dir),
        indoor: bool(rx.indoor, base.rx.indoor),
      },
      fine: num(s.fine, -FINE_MAX, FINE_MAX, base.fine),
      tx2: { ...station(tx2, base.tx2), on: bool(tx2.on, base.tx2.on), off: num(tx2.off, 0, 200000, base.tx2.off) },
      plane: { on: bool(plane.on, base.plane.on), x: num(plane.x, 0, def.km, base.plane.x) },
      dev: num(s.dev, 10000, 150000, base.dev),
      stereo: bool(s.stereo, base.stereo),
      mode: one(s.mode, ['auto', 'stereo', 'mono'] as const, base.mode),
      ifbw: num(s.ifbw, 40000, 300000, base.ifbw),
      pre: one(s.pre, [0, 50e-6, 75e-6], base.pre),
      de: one(s.de, [0, 50e-6, 75e-6], base.de),
      tune: num(s.tune, -200000, 200000, base.tune),
      limiter: bool(s.limiter, base.limiter),
      impulse: num(s.impulse, 0, 200, base.impulse),
    },
  };
}
