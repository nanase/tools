/** Kit に、このページだけの部品を足したもの */
import { Kit } from '@lib/circuit/board/kit';
import { KY } from '@lib/circuit/board/view';
import type { Paint, V3 } from '@lib/gfx/mesh';
import type { Film } from './model';
import { bead, type Marks, type RealKind, type Rod, reach, real, rod } from './shapes';

export class Parts extends Kit {
  /** 分解した部品の名前 */
  readonly marks: Marks = [];
  /** 中の見える横向きの抵抗器（左 a・右 b）。本体の中央の位置を返す */
  rod(
    x: number,
    y: number,
    H: number,
    R: number,
    pad: number,
    f: Film,
    a: string,
    b: string,
    coat: { c: string; val: number },
  ): Rod {
    const o: V3 = [x, y * KY, R + 5],
      q = { o, H, R, pad },
      [i, j] = [this.net(a), this.net(b)];
    this.face('h', x, y, pad, R * 0.7, a, b);
    this.pad([x - pad, y], [x + pad, y]);
    this.lifts.push([x - pad, y, x + pad, y, o[2], pad - H]);
    rod(this.solid, q, f, 0, (t): Paint => ({ a: i, b: j, t }), coat);
    for (let t = -1; t <= 1.01; t += 0.25) for (const z of [6, o[2] + R * 0.6]) this.block(x + t * H, y, R * 0.8, z);
    return q;
  }
  /** 分解した抵抗器。t は 0（閉じた形）〜 1、k は大きさの倍率 */
  real(kind: RealKind, x: number, y: number, t: number, k: number, a: string, b: string): this {
    const d = reach(kind, k);
    if (kind !== 'vr') {
      this.face('h', x, y, d, 12, a, b).pad([x - d, y], [x + d, y]);
      this.lifts.push([x - d, y, x + d, y, 20, 14]);
    }
    const ms = real(this.solid, kind, x, kind === 'vr' ? y * KY - 52 * k : y * KY, t, k);
    this.marks.push(...ms);
    for (const { s, p, an } of ms) this.t('s-n', p[0], p[1] / KY, s, an ?? 'middle', '', p[2]);
    return this;
  }
  /** 横のサーミスタ */
  ntc(x: number, y: number, half: number, a: string, b: string): this {
    this.face('h', x, y, half, 9.5, a, b);
    this.pad([x - half, y], [x + half, y]);
    this.lifts.push([x - half, y, x + half, y, 9, 8]);
    bead(this.solid, x, y * KY, half);
    this.block(x, y, 11, 8);
    return this;
  }
}
