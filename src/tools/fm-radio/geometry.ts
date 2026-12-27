/** 景色の絵の座標。km と海抜 [m] を px に直す。計算の地図と描画が同じものを使う */
import { clamp } from '@lib/num/clamp';
import { lerp } from './mix';
import type { Station } from './scenes';
import { type Terrain, toMeters, toPx } from './terrain';

/** 地面の線から図の下端まで [px]。位置の溝・聞こえる範囲のバー・目盛り・凡例が入る */
const BELOW = 66;
/** これより狭い幅では、峰の上の塔まで入るように縦を縮める [px] */
const NARROW = 640;

export interface Pt {
  x: number;
  y: number;
}

export class Geometry {
  /** 海抜 0 m の線の y */
  readonly ground: number;
  readonly narrow: boolean;
  /** 横の縮み。飾りの数と大きさに掛ける */
  readonly sx: number;
  private readonly sy: number;

  constructor(
    readonly w: number,
    readonly h: number,
    readonly terrain: Terrain,
  ) {
    this.ground = h - BELOW;
    this.narrow = w < NARROW;
    this.sy = this.narrow ? 0.8 : 1;
    this.sx = clamp(w / 1146, 0.42, 1);
  }

  get km(): number {
    return this.terrain.km;
  }
  /** km → 横の px */
  x(km: number): number {
    return 6 + (km / this.km) * (this.w - 12);
  }
  /** 横の px → km */
  kmAt(px: number): number {
    return ((px - 6) / (this.w - 12)) * this.km;
  }
  /** 地形の px（terrain.ts の高さ）を、縦の縮みに合わせる */
  scaled(px: number): number {
    return px * this.sy;
  }
  /** x [km] の地面の高さ [px] */
  land(km: number): number {
    return this.terrain.px(km) * this.sy;
  }
  /** 海抜 [m] → 地面の線からの高さ [px] */
  up(m: number): number {
    return toPx(m) * this.sy;
  }
  /** 高さ [px] → 海抜 [m] */
  meters(px: number): number {
    return toMeters(px / this.sy);
  }
  /** 塔の高さ [m] → 絵の長さ [px]。短い塔でも見えるように下駄を履かせる */
  mastPx(m: number): number {
    return 10 + this.up(m) * 0.86;
  }
  mastMeters(px: number): number {
    return this.meters(Math.max(0, px - 10) / 0.86);
  }
  /** 受信アンテナの柱の高さ [m] → 絵の長さ [px] */
  polePx(m: number): number {
    return 15 + this.up(m) * 1.15;
  }
  poleMeters(px: number): number {
    return this.meters(Math.max(0, px - 15) / 1.15);
  }
  /** 送信アンテナの先 */
  mastTip(t: Station): Pt {
    return { x: this.x(t.x), y: this.ground - this.land(t.x) - this.mastPx(t.h) };
  }
  /** 受信アンテナの先 */
  poleTip(rx: { x: number; h: number }): Pt {
    return { x: this.x(rx.x), y: this.ground - this.land(rx.x) - this.polePx(rx.h) };
  }

  /**
   * 絵の点の海抜 [m]。地面の近くは受信アンテナの柱と同じ目盛りで読み、その上は山と同じ目盛りへ移す。
   * 受信アンテナの先の色が、表示の値と合う。rxH は受信アンテナの高さ [m]
   */
  altitude(km: number, y: number, rxH: number): number {
    const above = this.ground - this.land(km) - y,
      pole = this.terrain.height(km) + Math.max(1, this.meters((above - 15) / 1.15)),
      u = clamp((above - this.polePx(rxH) - 3) / 16, 0, 1);
    return u ? lerp(pole, Math.max(pole, this.meters(this.ground - y)), u * u * (3 - 2 * u)) : pole;
  }
}
