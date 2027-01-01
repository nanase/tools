/** Kit に、このページだけの部品を足したもの: トランジスタと図記号・横向きの電解コンデンサ・金属板と指・イヤホン・またぐ線 */
import { Kit } from '@lib/circuit/board/kit';
import { capacitor } from '@lib/circuit/board/parts';
import { KY } from '@lib/circuit/board/view';
import type { V3 } from '@lib/gfx/mesh';
import type { Pol } from './bjt';
import * as shape from './shapes';

const INK = '#d3dde6';
/** 立てたトランジスタの、コレクタとエミッタの穴と、ベースの穴までの長さ（盤面） */
export const LEG = 18,
  BASE = 22;

export class Parts extends Kit {
  /** 広い幅の図か。狭い幅では図記号を大きくする */
  wide = true;
  /** 置いたときから変えない、部品の角度 */
  readonly turned: Record<string, number> = {};

  /**
   * 立てたトランジスタ。e はエミッタの側で、1 が手前。コレクタはその反対側に置く。base はベースの側（左が −1）。
   * at は、図記号を置く位置の部品からのずれ
   */
  tr(
    x: number,
    y: number,
    pol: Pol,
    { c, b, em }: { c: string; b: string; em: string },
    { e = 1, base = -1, at = [38, 0] }: { e?: 1 | -1; base?: 1 | -1; at?: readonly [number, number] } = {},
  ): this {
    this.mat(x - 11, y - LEG + 1, 22, 2 * LEG - 2, e > 0 ? c : em, e > 0 ? em : c);
    this.wire(b, `M${x + base * BASE} ${y}H${x + base * 10}`);
    this.pad([x, y - LEG], [x, y + LEG], [x + base * BASE, y]);
    shape.to92(this.solid, x, y * KY, e, base, LEG * KY, BASE);
    this.lifts.push([x, y - LEG, x, y - 9, 3.4, 3], [x, y + 9, x, y + LEG, 3.4, 3]);
    this.block(x, y, 12, 6, 26);
    return this.sym(x + at[0], y + at[1], pol, { e, base });
  }
  /** 図記号と、その下の型の名前。lie なら横に倒す（エミッタが左、ベースが奥） */
  sym(
    x: number,
    y: number,
    pol: Pol,
    { e = 1, base = -1, lie = false }: { e?: 1 | -1; base?: 1 | -1; lie?: boolean } = {},
  ): this {
    const { silk: m, wide } = this,
      k = wide || lie ? 1.3 : 1.6,
      /* a はベースからの向き、b は手前の向き */
      at = (a: number, b: number): [number, number] =>
        lie ? [x - b * k, y * KY + a * k] : [x - base * a * k, y * KY + b * k],
      line = (w: number, ...ps: [number, number][]): void =>
        m.ribbon(
          ps.map(([a, b]) => at(a, b)),
          0,
          w,
          INK,
        );
    m.gloss = 1;
    line(3.4, [-4, -8.5], [-4, 8.5]);
    line(1.9, [-11, 0], [-4, 0]);
    line(1.9, [-4, -3.5], [6, -10.5], [6, -15]);
    line(1.9, [-4, 3.5], [6, 10.5], [6, 15]);
    /* エミッタの矢印は電流の向き。npn 型は外へ、pnp 型は中へ向く */
    const [tx, ty, d] = pol === 'npn' ? [5.6, 10.2, 1] : [-2.6, 4.5, -1],
      head = (p: number, q: number): V3 => [
        ...at(tx + d * 0.82 * p - 0.573 * q, (lie ? 1 : e) * (ty + d * 0.573 * p + 0.82 * q)),
        0,
      ],
      up: V3 = [0, 0, 1];
    m.tri(head(0, 0), head(-7.4, 4.2), head(-7.4, -4.2), up, up, up, INK);
    this.block(x, y, lie ? 20 : 14, 0);
    const name = `${pol} 型`;
    if (lie) return wide ? this.t('s-v', x + 28, y + 4, name) : this.t('s-v', x, y - 19, name, 'middle');
    const [lx, ly, bx] = wide ? [18, 20, 20] : [19, 21, 15],
      pin = (s: string, px: number, py: number): this => this.t('s-n', px, py, s, 'middle');
    this.t('s-v', x, y + (wide ? 35 : 41), name, 'middle');
    pin('C', x - base * lx, y + 2 - ly * e);
    pin('E', x - base * lx, y + 2 + ly * e);
    return pin('B', x + base * bx, y - 8);
  }
  /** 切り開いた大きなトランジスタ。左がエミッタ、奥がベース、右がコレクタ */
  opened(pol: Pol, x: number, y: number, pad: number, back: number, em: string, b: string, c: string): shape.Chip {
    this.mat(x - pad + 1, y - 13, pad - 22, 26, em, em, 'h');
    this.mat(x + 21, y - 13, pad - 22, 26, c, c, 'h');
    this.wire(b, `M${x} ${y - back}V${y - 12}`);
    this.pad([x - pad, y], [x + pad, y], [x, y - back]);
    for (const z of [6, 26, 46]) this.block(x, y, 24, z);
    this.lifts.push([x - pad, y, x - 21, y, 4.5, 3], [x + 21, y, x + pad, y, 4.5, 3], [x, y - back, x, y - 17, 4.5, 3]);
    return shape.opened(this.solid, x, y * KY, pol, pad, back * KY);
  }
  /** 左右の線の間の電解コンデンサ。v は容量 [F]、plus は ＋ の側（左が −1）。共通の形は − が手前なので、横へ回す */
  can(x: number, y: number, a: string, b: string, v: number, plus: 1 | -1 = -1): this {
    const k = `can ${x} ${y}`;
    this.mat(x - 14, y - 11, 28, 22, a, b, 'h');
    capacitor(this.mover(k, { axis: 'z', at: [x, y * KY, 0] }), x, y * KY, v, KY);
    this.turned[k] = (plus * Math.PI) / 2;
    this.block(x, y, 11, 4, 20);
    return this;
  }
  /** ほかの線をまたぐ被覆線。粒も線の上を通る */
  hop(x0: number, x1: number, y: number): this {
    this.pad([x0, y], [x1, y]);
    shape.jumper(this.solid, x0, x1, y * KY);
    this.lifts.push([x0, y, x1, y, 12, 4]);
    return this;
  }
  /** 2 枚の金属板と、載せた指。押す所の名前は k で、指は finger の名前で隠せる */
  touch(k: string, x: number, y: number, a: string, b: string): this {
    const Y = y * KY;
    this.wire(a, `M${x - 26} ${y}H${x - 12}`).wire(b, `M${x + 12} ${y}H${x + 26}`);
    shape.plates(this.solid, x, Y);
    shape.finger(this.mover('finger'), x, Y);
    this.block(x, y, 16, 4);
    this.block(x, y + 26, 13, 14);
    this.hits.push({ btn: k, label: '金属板に触れる・離す', box: [x - 19, Y - 18, x + 19, Y + 44, 0, 22] });
    return this;
  }
  /** 上を向いたイヤホン（奥 a・手前 b）。half は穴までの長さ */
  ear(x: number, y: number, a: string, b: string, half: number): this {
    this.face('v', x, y, half, 11, a, b);
    this.pad([x, y - half], [x, y + half]);
    shape.earphone(this.solid, x, y * KY, half * KY);
    this.block(x, y, 11, 2, 26);
    return this;
  }
}
