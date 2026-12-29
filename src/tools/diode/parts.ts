/** Kit に、このページだけの部品を足したもの: 切り開いたダイオード・リレー・空心コイル・アンテナ・当たる光・横のコンデンサ */

import { Kit } from '@lib/circuit/board/kit';
import * as part from '@lib/circuit/board/parts';
import type { DiodeKind } from '@lib/circuit/board/shapes';
import { KY } from '@lib/circuit/board/view';
import type { V3 } from '@lib/gfx/mesh';
import * as shape from './shapes';

const RAY = '#ffe08a',
  SUN: V3 = [1, 0.86, 0.45];

export class Parts extends Kit {
  /** 左右の線の間に置く円板のコンデンサ */
  disc(x: number, y: number, a: string, b: string, v: number): this {
    this.mat(x - 13, y - 12, 26, 24, a, b, 'h');
    this.wire(a, `M${x - 13} ${y}H${x - 5}`).wire(b, `M${x + 5} ${y}H${x + 13}`);
    const top = part.capacitor(this.solid, x, y * KY, v, KY);
    this.block(x, y, 11, 4, top - 6);
    return this;
  }
  /** 部品に左上から当たる光。明るさは名前 sun で渡す */
  sun(x: number, y: number, z: number, reach = 74): this {
    const m = this.mover('sun', { light: { edge: SUN, face: SUN, halo: SUN, reach }, bare: true });
    m.gloss = 1;
    const at = (a: number, b: number, h: number): V3 => [x + a, (y + b) * KY, z + h],
      up: V3 = [0, 0, 1];
    for (const dx of [-7, 3, 13]) {
      m.tube([at(dx - 30, -6, 48), at(dx - 8.6, -1.9, 12.4)], 1.1, RAY, 6);
      const [a, b] = [at(dx - 8.6, -1.9, 12.4), at(dx - 3.6, -0.9, 4.2)],
        /* 矢の先の底の円 */
        p = (k: number): V3 => {
          const g = (k / 10) * Math.PI * 2;
          return [a[0] + 2.9 * Math.cos(g), a[1] + 3.4 * Math.sin(g), a[2] + 1.7 * Math.cos(g)];
        };
      for (let i = 0; i < 10; i++) m.tri(p(i), p(i + 1), b, up, up, up, RAY);
    }
    this.glows.set('sun', [x, y * KY, z]);
    return this;
  }
  /** リレー（奥 a・手前 b）。鉄片は名前 arm で回す */
  relay(x: number, y: number, half: number, a: string, b: string): this {
    this.wire(a, `M${x} ${y - half}V${y - 10}`).wire(b, `M${x} ${y + 9}V${y + half}`);
    this.pad(...this.ends('v', x, y, half));
    const { back, pivot } = shape.RELAY;
    shape.relay(this.solid, this.mover('arm', { axis: 'x', at: [x, y * KY - back, pivot] }), x, y * KY);
    this.block(x, y, 15, 4, 20, 34);
    return this;
  }
  /** 空心コイル（奥 a・手前 b） */
  spring(x: number, y: number, half: number, a: string, b: string): this {
    this.face('v', x, y, half, 11, a, b);
    this.pad(...this.ends('v', x, y, half));
    shape.spring(this.solid, x, y * KY, half * KY, 22 * KY, 9);
    for (const k of [-0.7, 0, 0.7]) this.block(x, y + k * 22, 11, 9);
    return this;
  }
  mast(x: number, y: number): this {
    shape.antenna(this.solid, x, y * KY);
    for (const z of [10, 30, 50]) this.block(x, y, 5, z);
    return this;
  }
  /** 切り開いた大きなダイオード（左 a・右 b）。左が陽極。H・R は寝かせた形の本体の半分の長さと半径 */
  opened(kind: DiodeKind, x: number, y: number, pad: number, H: number, R: number, a: string, b: string): shape.Chip {
    this.face('h', x, y, pad, 13, a, b);
    this.pad(...this.ends('h', x, y, pad));
    if (kind === 'ph' || kind === 'vc') {
      const window = this.mover('window', { glass: true });
      for (const z of [6, 26, 46]) this.block(x, y, 24, z);
      this.lifts.push([x - pad, y, x - 21, y, 4.5, 3], [x + 21, y, x + pad, y, 4.5, 3]);
      return shape.upright(this.solid, window, x, y * KY, pad, kind);
    }
    this.lifts.push([x - pad, y, x + pad, y, R + 2, 7]);
    for (const k of [-0.66, 0, 0.66]) this.block(x + k * H, y, R + 2, R + 2);
    return shape.lying(this.solid, x, y * KY, pad, kind, H, R);
  }
}
