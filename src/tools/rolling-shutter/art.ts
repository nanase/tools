/** 場面ごとの、焼く絵の並びと描くときの値 */
import type { Parts } from './bake/build';
import type { Bake, Baker } from './bake/gl';
import { MOTO_LABELS, STREET_LABELS, sheet, TRAIN_LABELS } from './bake/labels';
import { DAY, FLAT, spin } from './bake/light';
import type { Part } from './bake/mesh';
import { EYES } from './bake/views';
import {
  BIKE,
  CAR,
  CAR_VIEW,
  GOLF_VIEW,
  HELI_VIEW,
  MOTO,
  MOTO_VIEW,
  motoPose,
  type Subject,
  TRAIN,
  TRAIN_VIEW,
} from './motion';

/** 絵と、シェーダへ渡す値（名前は shader.ts の uniform） */
export interface Art {
  /** uTex0〜5 */
  tex: (WebGLTexture | null)[];
  f1?: Record<string, number>;
  f2?: Record<string, readonly [number, number]>;
  f4?: Record<string, readonly [number, number, number, number]>;
  f3v?: Record<string, readonly number[]>;
  /** 面塗りの場面 */
  flat?: boolean;
  /** 時刻 t の向きと絵が合わなければ、合わせて焼き直す手順を返す。焼き終わるまでは、前の絵を使う */
  turn?: (t: number) => Steps<void> | null;
}
/** 1 段ずつ進む手順。段ごとに、GPU の仕事を少しずつ積む */
export type Steps<T> = Generator<void, T>;
type Rect = readonly [number, number, number, number];
type Make<S extends Subject> = (
  bake: (b: Bake) => Steps<WebGLTexture>,
  P: Parts<S>,
  /** 撮る時刻 */
  mid: () => number,
  drop: (t: WebGLTexture | null) => void,
) => Steps<Art>;

/** 背景の画素の数 */
const BG = { w: 2048, h: 1152 } as const;
/** 正面から見る、回る部品 */
const FACE = { eye: { o: [0, 0] }, c: [0, 0, 0] } as const;
/** 半径 r の車輪の絵の範囲（少し余らせる） */
const around = (r: number): Rect => [-r * 1.05, -r * 1.05, r * 2.1, r * 2.1];
const wheelsOf = (M: { wheels: readonly number[]; wy: number; wr: number }, dx = 0, dy = 0): number[] =>
  M.wheels.flatMap((x) => [x + dx, M.wy + dy, M.wr]);

const prop: Make<'prop'> = function* (bake, P) {
  const base = { light: FLAT, flat: 1, eye: EYES.prop.body } as const;
  const bg = yield* bake({ ...base, ...BG, rect: [-16 / 9, -1, 32 / 9, 2], mesh: P.bg, c: [0, 0, -3], r: 7 });
  const uRect1: Rect = [-0.32, -0.32, 0.64, 0.64];
  const sp = yield* bake({ ...base, rect: uRect1, w: 512, h: 512, mesh: P.spinner, c: [0, 0, 0], r: 0.5 });
  return { tex: [bg, sp], f4: { uRect1 }, flat: true };
};

const train: Make<'train'> = function* (bake, P) {
  const { body: eye, far } = EYES.train;
  const base = { light: DAY, flat: 0, atlas: sheet(TRAIN_LABELS) } as const;
  const view = { ...base, ...BG, eye: far, rect: TRAIN_VIEW } as const;
  const bg = yield* bake({ ...view, mesh: P.bg, sky: 4.1, haze: 0.003, c: [0, 0, -9], r: 24 });
  const fg = yield* bake({ ...view, mesh: P.front, c: [2, 4, 0], r: 13 });
  const uRect1: Rect = [-0.2, -0.75, 22.2, 7.0];
  const side = { ...base, eye, rect: uRect1, w: 2304, h: 726, c: [10.25, 2.4, -1.4], r: 11 } as const;
  const car = yield* bake({ ...side, mesh: P.body });
  const bog = yield* bake({ ...side, mesh: P.bogies, passes: 48 });
  const wheel = yield* bake({
    ...base,
    ...FACE,
    light: spin(DAY),
    rect: around(TRAIN.wr),
    w: 256,
    h: 256,
    mesh: P.wheel,
    r: 0.7,
    passes: 32,
  });
  // 車輪は側面より奥にあるので、見下ろす分だけ上へずれる
  const z = -0.66;
  return {
    tex: [bg, car, wheel, bog, null, fg],
    f4: { uRect1 },
    f1: { uPeriod: TRAIN.period },
    f3v: { uW: wheelsOf(TRAIN, eye.o[0] * z, eye.o[1] * z) },
  };
};

const car: Make<'car'> = function* (bake, P) {
  const base = { light: FLAT, flat: 1, eye: EYES.car.body, atlas: sheet(STREET_LABELS), passes: 80 } as const;
  const bg = yield* bake({ ...base, ...BG, rect: CAR_VIEW, mesh: P.bg, c: [0, 1.5, -2.5], r: 9 });
  const uRect1: Rect = [-2.7, -0.75, 6.2, 3.1];
  const uRect4: Rect = [-1.05, -0.62, 2.5, 2.2];
  const body = yield* bake({ ...base, rect: uRect1, w: 1792, h: 896, mesh: P.body, c: [0, 0.8, -0.9], r: 2.9 });
  const bike = yield* bake({ ...base, rect: uRect4, w: 900, h: 792, mesh: P.bike, c: [0, 0.5, 0], r: 1.35 });
  const face = { ...base, ...FACE, light: spin(FLAT), w: 320, h: 320, r: 0.55, passes: 40 } as const;
  const w1 = yield* bake({ ...face, rect: around(CAR.wr), mesh: P.wheel });
  const w2 = yield* bake({ ...face, rect: around(BIKE.wr), mesh: P.bikeWheel });
  return {
    tex: [bg, body, w1, null, bike, w2],
    f4: { uRect1, uRect4 },
    f3v: { uW: wheelsOf(CAR), uW2: wheelsOf(BIKE) },
    flat: true,
  };
};

const golf: Make<'golf'> = function* (bake, P) {
  const { body: eye, far } = EYES.golf;
  const base = { light: DAY, flat: 0 } as const;
  const bg = yield* bake({
    ...base,
    ...BG,
    eye: far,
    rect: GOLF_VIEW,
    mesh: P.bg,
    sky: 1.3,
    haze: 0.0032,
    lens: 0.0032,
    c: [0, 0.6, -1],
    r: 6,
    passes: 96,
  });
  const uRect1: Rect = [-0.6, -0.02, 1.2, 1.86];
  const c = [0, 0.9, -0.5] as const;
  const body = yield* bake({ ...base, eye, rect: uRect1, w: 832, h: 1290, mesh: P.body, c, r: 1.25, passes: 80 });
  return { tex: [bg, body], f4: { uRect1 } };
};

const moto: Make<'moto'> = function* (bake, P, mid, drop) {
  const { body: eye, far } = EYES.moto;
  const base = { light: DAY, flat: 0, atlas: sheet(MOTO_LABELS) } as const;
  const bg = yield* bake({
    ...base,
    ...BG,
    eye: far,
    rect: MOTO_VIEW,
    mesh: P.bg,
    sky: 2.1,
    haze: 0.004,
    lens: 0.0022,
    c: [0, 1.5, -4],
    r: 15,
  });
  const wheel = yield* bake({
    ...base,
    ...FACE,
    light: spin(DAY),
    rect: around(MOTO.wr),
    w: 320,
    h: 320,
    mesh: P.wheel,
    r: 0.6,
    passes: 40,
  });
  const uRect1: Rect = [-1.9, -1.9, 3.8, 3.8];
  const body = (turn: number) =>
    bake({
      ...base,
      eye,
      rect: uRect1,
      w: 1152,
      h: 1152,
      mesh: P.body,
      turn,
      keep: true,
      c: [0, 0, 0],
      r: 2,
      passes: 32,
    });
  const f1 = { uBase: motoPose(mid()).a };
  const art: Art = { tex: [bg, yield* body(f1.uBase), wheel], f4: { uRect1 }, f1 };
  // 向きが変わると光の当たり方も変わるので、撮る時刻の中ほどの向きで焼き直す
  art.turn = (t) => {
    const a = motoPose(t).a;
    if (Math.abs(a - f1.uBase) < 1e-6) return null;
    return (function* () {
      const next = yield* body(a);
      drop(art.tex[1]);
      art.tex[1] = next;
      f1.uBase = a;
    })();
  };
  return art;
};

const heli: Make<'heli'> = function* (bake, P) {
  const base = { light: FLAT, flat: 1, eye: EYES.heli.body } as const;
  const bg = yield* bake({ ...base, ...BG, rect: HELI_VIEW, mesh: P.bg, c: [-1, 1, -2], r: 13 });
  const uRect1: Rect = [-8.1, 0.05, 12.8, 3.9];
  const c = [-1.6, 2.1, 0] as const;
  const body = yield* bake({ ...base, rect: uRect1, w: 2304, h: 702, mesh: P.body, c, r: 6.4, passes: 80 });
  return { tex: [bg, body], f4: { uRect1 }, f2: { uO: base.eye.o }, flat: true };
};

const MAKE: { [S in Subject]: Make<S> } = { prop, train, car, golf, moto, heli };

/** 場面の絵を焼く手順。途中でやめたら（return()）、焼き終えた絵と GPU に残した立体も消す */
export function* makeArt<S extends Subject>(B: Baker, s: S, P: Parts<S>, mid: () => number): Steps<Art> {
  const made: WebGLTexture[] = [];
  let art: Art | null = null;
  function* bake(b: Bake): Steps<WebGLTexture> {
    const x = yield* B.bake(b);
    if (!art) made.push(x);
    return x;
  }
  try {
    art = yield* MAKE[s](bake, P, mid, (x) => B.drop(x));
    return art;
  } finally {
    if (!art) {
      for (const x of made) B.drop(x);
      for (const p of Object.values<Part>(P)) B.release(p);
    }
  }
}
