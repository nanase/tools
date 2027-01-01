/** Kit に、このページだけの部品を足したもの: 向かい合う極板・切り開いたコンデンサ */
import { Kit } from '@lib/circuit/board/kit';
import { KY } from '@lib/circuit/board/view';
import type { Paint } from '@lib/gfx/mesh';
import { plates, type RealKind, real } from './shapes';

export class Parts extends Kit {
  /** 線 n の電圧の色 */
  private paint(n: string): Paint {
    const i = this.net(n);
    return { a: i, b: i, t: 0 };
  }
  /** 向かい合う 2 枚の極板（左 a・右 b）。half は中央から穴まで、h は極板の奥行きの半分、g は間隔の半分 */
  plates(x: number, y: number, half: number, h: number, g: number, a: string, b: string): this {
    this.face('h', x, y, half, 13, a, b);
    this.pad([x - half, y], [x + half, y]);
    this.lifts.push([x - half, y, x - 12, y, 13, 4], [x + 12, y, x + half, y, 13, 4]);
    plates(this.solid, this.mover('gap', { glass: true }), x, y * KY, half, h, g, this.paint(a), this.paint(b));
    for (const z of [8, 28, 48]) this.block(x, y, 20, z);
    return this;
  }
  /** 切り開いたコンデンサ。t は 0（閉じた形）〜 1、big は広い画面の大きさ */
  real(kind: RealKind, x: number, y: number, t: number, a: string, b: string, big: boolean): this {
    const coat = this.mover('coat', { glass: true });
    for (const { s, p } of real(this.solid, coat, { kind, x, y: y * KY, t, a: this.paint(a), b: this.paint(b), big }))
      this.t('s-n', p[0] + 6, p[1] / KY + 7, s, 'middle', '', p[2]);
    return this;
  }
}
