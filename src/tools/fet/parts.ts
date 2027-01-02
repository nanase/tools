/** Kit に、このページだけの部品を足したもの: FET と図記号・切り開いた FET・金属板 2 組・ファンの付いたモータ・機器の箱 */
import { Kit } from '@lib/circuit/board/kit';
import { finger, plates, to92 } from '@lib/circuit/board/shapes';
import { KY } from '@lib/circuit/board/view';
import type { V3 } from '@lib/gfx/mesh';
import type { Pol } from './mos';
import * as shape from './shapes';

/** 立てた FET の、ドレインとソースの穴と、ゲートの穴までの長さ（盤面） */
export const LEG = 18,
  BASE = 22;
const INK = '#d3dde6';
const NAME = { n: 'n チャネル', p: 'p チャネル' } as const;

/** 型の名前を書く場所（図記号からの距離） */
type Spot = readonly [number, number, 'start' | 'middle'];
export class Parts extends Kit {
  /** 立てた FET。e はソースの側で、1 が手前。ドレインはその反対側、base はゲートの側（左が −1）。big は電力用の形 */
  fet(
    x: number,
    y: number,
    ch: Pol,
    { d, g, s }: { d: string; g: string; s: string },
    {
      e = 1,
      base = -1,
      at = [38, 0],
      big = false,
      name,
    }: { e?: 1 | -1; base?: 1 | -1; at?: readonly [number, number]; big?: boolean; name?: Spot } = {},
  ): this {
    this.mat(x - 11, y - LEG + 1, 22, 2 * LEG - 2, e > 0 ? d : s, e > 0 ? s : d);
    this.wire(g, `M${x + base * BASE} ${y}H${x + base * 10}`);
    this.pad([x, y - LEG], [x, y + LEG], [x + base * BASE, y]);
    if (big) shape.to220(this.solid, x, y * KY, base, LEG * KY, BASE);
    else to92(this.solid, x, y * KY, e, base, LEG * KY, BASE);
    this.lifts.push([x, y - LEG, x, y - 9, 3.4, 3], [x, y + 9, x, y + LEG, 3.4, 3]);
    this.block(x, y, 12, 6, 26);
    if (big) this.block(x, y, 13, 44);
    return this.mark(x + at[0], y + at[1], ch, { e, base, name });
  }
  /** FET の図記号と型の名前。lie なら横に倒す（ソースが左、ゲートが奥） */
  mark(
    x: number,
    y: number,
    ch: Pol,
    { e = 1, base = -1, lie = false, name }: { e?: 1 | -1; base?: 1 | -1; lie?: boolean; name?: Spot } = {},
  ): this {
    const { silk: m, wide } = this,
      k = wide || lie ? 1.3 : 1.55,
      /* a はゲートからの向き、b はソースの向き */
      at = (a: number, b: number): [number, number] =>
        lie ? [x - b * k, y * KY + a * k] : [x - base * a * k, y * KY + b * e * k],
      line = (w: number, ...ps: [number, number][]): void =>
        m.ribbon(
          ps.map(([a, b]) => at(a, b)),
          0,
          w,
          INK,
        );
    m.gloss = 1;
    line(1.9, [-13, 0], [-7.5, 0]);
    line(2.4, [-7.5, -7.5], [-7.5, 7.5]);
    for (const b of [-6.6, 0, 6.6]) line(2.6, [-3.4, b - 2.3], [-3.4, b + 2.3]);
    line(1.9, [-3.4, -6.6], [6, -6.6], [6, -15]);
    line(1.9, [-3.4, 6.6], [6, 6.6], [6, 15]);
    line(1.9, [-3.4, 0], [6, 0], [6, 6.6]);
    /* 矢印は、p 型から n 型への向き */
    const [tip, q] = ch === 'n' ? [-2.4, 5] : [5.4, -5],
      head = (a: number, b: number): V3 => [...at(a, b), 0],
      up: V3 = [0, 0, 1];
    m.tri(head(tip, 0), head(tip + q, 3.1), head(tip + q, -3.1), up, up, up, INK);
    this.block(x, y, lie ? 20 : 14, 0);
    if (lie) return wide ? this.t('s-v', x + 28, y + 4, NAME[ch]) : this.t('s-v', x + 2, y - 19, NAME[ch], 'middle');
    const [lx, ly, bx] = wide ? [18, 20, 21] : [19, 21, 17],
      pin = (s: string, px: number, py: number): this => this.t('s-n', px, py, s, 'middle');
    const [nx, ny, an] = name ?? [wide ? 4 : 0, wide ? 36 : 41, 'middle'];
    this.t('s-v', x + nx, y + ny, NAME[ch], an);
    pin('D', x - base * lx, y + 2 - ly * e);
    pin('S', x - base * lx, y + 2 + ly * e);
    return pin('G', x + base * bx, y - 8);
  }
  /** 切り開いた大きな FET。左がソース、奥がゲート、右がドレイン */
  slit(ch: Pol, x: number, y: number, pad: number, back: number, s: string, g: string, d: string): shape.Chip {
    this.mat(x - pad + 1, y - 13, pad - 22, 26, s, s, 'h');
    this.mat(x + 21, y - 13, pad - 22, 26, d, d, 'h');
    this.wire(g, `M${x} ${y - back}V${y - 12}`);
    this.pad([x - pad, y], [x + pad, y], [x, y - back]);
    for (const z of [6, 26, 46]) this.block(x, y, 24, z);
    this.lifts.push([x - pad, y, x - 21, y, 4.5, 3], [x + 21, y, x + pad, y, 4.5, 3], [x, y - back, x, y - 17, 4.5, 3]);
    return shape.slit(this.solid, x, y * KY, ch, pad, back * KY);
  }
  /** 2 枚の金属板と、載せた指。押す所の名前は k で、指は `${k}-f` の名前で隠せる */
  plate(k: string, x: number, y: number, a: string, b: string, label: string): this {
    const Y = y * KY;
    this.wire(a, `M${x - 26} ${y}H${x - 12}`).wire(b, `M${x + 12} ${y}H${x + 26}`);
    plates(this.solid, x, Y);
    finger(this.mover(`${k}-f`), x, Y);
    this.block(x, y, 16, 4);
    this.hits.push({ btn: k, label, box: [x - 19, Y - 18, x + 19, Y + 40, 0, 22] });
    return this;
  }
  /** 上を向いたモータ（奥 a・手前 b）とファン。ファンは名前 k で回せる */
  motor(k: string, x: number, y: number, half: number, a: string, b: string): this {
    this.face('v', x, y, half, 15, a, b);
    this.pad([x, y - half], [x, y + half]);
    shape.motor(this.solid, x, y * KY, half * KY);
    shape.fan(this.mover(k, { axis: 'z', at: [x, y * KY, 0] }), x, y * KY);
    this.lifts.push([x, y - half, x, y + half, 3, 3]);
    this.block(x, y, 20, 30);
    return this;
  }
  /** 電源の入った機器。足は奥 a・手前 b で、表示のランプは名前 k */
  unit(k: string, x: number, y: number, half: number, name: string): this {
    this.chip(x - 32, y - half, x + 32, y + half, [
      [x, y - half, 't'],
      [x, y + half, 'b'],
    ]);
    this.t('ic', x, y - 2, name, 'middle', '', 12);
    const m = this.mover(k, {
      light: { edge: [0.3, 1, 0.45], face: [0.75, 1, 0.8], halo: [0.3, 1, 0.45], reach: 22 },
    });
    shape.pilot(m, x + 22, (y + half - 7) * KY);
    this.glows.set(k, [x + 22, (y + half - 7) * KY, 13]);
    return this;
  }
  /** ダイオードと図記号 */
  free(x: number, y: number): this {
    this.diode(x, y, 'up');
    this.face('v', x, y, 13, 8, 'vcc', 'drain');
    return this.symbol(`dsym${x}`, 'pn', 'v', x + 18, y, -1, 6);
  }
}
