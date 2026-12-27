/** 送信・受信の条件の型と、場面 */
import type { RxMode } from './link';
import type { AntennaKey } from './propagation';

/** 送信する局。x は絵の左端からの km、h は塔の高さ [m]、erp は実効放射電力 [W] */
export interface Station {
  x: number;
  h: number;
  erp: number;
}

/** 画面で決める条件のすべて */
export interface Setup {
  tx: Station;
  rx: {
    x: number;
    h: number;
    ant: AntennaKey;
    /** アンテナの向き [°]。0 は右、90 は上、180 は左 */
    dir: number;
    indoor: boolean;
  };
  /** アンテナを前後に動かした量 [m] */
  fine: number;
  /** B 局。off は A 局との周波数の差 [Hz] */
  tx2: Station & { on: boolean; off: number };
  plane: { on: boolean; x: number };
  dev: number;
  stereo: boolean;
  mode: RxMode;
  ifbw: number;
  pre: number;
  de: number;
  tune: number;
  limiter: boolean;
  impulse: number;
}

export interface Scene {
  name: string;
  /** TERRAINS の番号 */
  terrain: number;
  tx: Station;
  rx: { x: number };
  tx2?: Station & { off?: number };
  plane?: number;
}

export const SCENES: readonly Scene[] = [
  { name: '町の放送局', terrain: 0, tx: { x: 4, h: 30, erp: 20 }, rx: { x: 10.5 } },
  { name: '受信できる限界', terrain: 1, tx: { x: 8, h: 100, erp: 100 }, rx: { x: 62 } },
  { name: '山の陰', terrain: 0, tx: { x: 4, h: 30, erp: 20 }, rx: { x: 23.4 } },
  { name: '盆地の外の局', terrain: 2, tx: { x: 1.2, h: 30, erp: 20 }, rx: { x: 14.5 } },
  { name: '峰を越える電波', terrain: 3, tx: { x: 3.4, h: 30, erp: 5 }, rx: { x: 17.9 } },
  { name: 'ビルの反射', terrain: 4, tx: { x: 1.2, h: 100, erp: 20 }, rx: { x: 4.6 } },
  { name: '海の向こうの島', terrain: 5, tx: { x: 6, h: 50, erp: 100 }, rx: { x: 43.6 } },
  {
    name: '同じ周波数の 2 局',
    terrain: 0,
    tx: { x: 4, h: 30, erp: 20 },
    rx: { x: 9.4 },
    tx2: { x: 14, h: 60, erp: 50 },
  },
  {
    name: 'わずかに違う周波数の 2 局',
    terrain: 0,
    tx: { x: 4, h: 30, erp: 20 },
    rx: { x: 9.4 },
    tx2: { x: 14, h: 60, erp: 20, off: 25000 },
  },
  {
    name: '隣の周波数の局',
    terrain: 0,
    tx: { x: 4, h: 30, erp: 20 },
    rx: { x: 10.9 },
    tx2: { x: 14, h: 60, erp: 50, off: 100000 },
  },
  { name: '飛行機の反射', terrain: 0, tx: { x: 0.8, h: 20, erp: 20 }, rx: { x: 6.6 }, plane: 5.4 },
  { name: '沖まで届く大きな局', terrain: 6, tx: { x: 70, h: 250, erp: 125000 }, rx: { x: 190 } },
];

/** 場面を選んだときの条件。場面にない項目は、放送と受信機のふつうの値 */
export function setupOf(scene: Scene, terrain: { km: number; start: readonly [number, number, number] }): Setup {
  return {
    tx: { ...scene.tx },
    rx: { x: scene.rx.x, h: 2, ant: 'rod', dir: 180, indoor: false },
    fine: 0,
    tx2: { on: !!scene.tx2, x: terrain.start[2], h: 40, erp: 20, off: 0, ...scene.tx2 },
    plane: { on: scene.plane !== undefined, x: scene.plane ?? terrain.km * 0.4 },
    dev: 75000,
    stereo: true,
    mode: 'auto',
    ifbw: 200000,
    pre: 50e-6,
    de: 50e-6,
    tune: 0,
    limiter: true,
    impulse: 0,
  };
}
