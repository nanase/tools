/** 寸法と時間。資料の値は出典の文書に、見積もりはその旨を書く。x が線路、y が道、z が上 [m] */
export const DIM = {
  /** 線路の中心（左側通行。+x へ進む列車は y が正の側） */
  track: 1.9,
  gauge: 1.067,
  /** 道の幅の半分・歩く所の内側 */
  road: 3.75,
  lane: 2.65,
  /** 遮断かんの面・車の停止線・人の止まる所（中心からの距離） */
  gate: 5.2,
  stop: 7.2,
  wait: 5.95,
  /** 遮断機の軸の位置 */
  hingeX: 4.75,
  hingeZ: 0.82,
  boom: 8.1,
  /** 警報機の柱 */
  postX: 4.95,
  postY: 6.0,
  /** 発光機の位置（踏切からの距離） */
  flashX: 46,
  flashY: 4.9,
} as const;
/** 時間 [s]。警報開始から遮断終了まで 15 秒、そこから列車の到達まで 20 秒が標準 */
export const TIME = { shut: 15, arrive: 35, down: 6.5, up: 4.6 } as const;
/** 列車の速さ [m/s]（80 km/h）と長さ */
export const TRAIN = { v: 80 / 3.6, car: 20, cars: 4, w: 2.8 } as const;
export const LEN = TRAIN.car * TRAIN.cars;
/** 警報開始点・警報終止点の、踏切の中心からの距離 */
export const START = Math.round(TRAIN.v * TIME.arrive) + 4;
export const END = 7;
/** 遮断かんが上がりきった角度 [rad] */
export const OPEN = (86 * Math.PI) / 180;
/** レールの継ぎ目。25 m の定尺レールで、道の中には来ない位置に置く */
export const RAIL = { at: 11, len: 25 } as const;
