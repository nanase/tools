/**
 * Scene に、部品のページで使う部品を足したもの: 横の抵抗器・ダイオード・豆電球・乾電池・電源装置・切り替えスイッチ・電流計・
 * スピーカ・イヤホン・白い LED・横向きの電解コンデンサ・線をつなぐ穴。
 * 1 つのページだけの部品は、このクラスを継承してページの側に足す。
 *
 * 長さの half は、縦でも横でも盤面の長さ（回路図の座標）で受け取る。a は奥か左の線、b は手前か右の線
 */
import type { Pt } from '@lib/circuit/parts';
import type { V3 } from '@lib/gfx/mesh';
import type { Dir } from './parts';
import * as part from './parts';
import { type Light, Scene } from './scene';
import * as shape from './shapes';
import { KY } from './view';

const INK = '#d3dde6';
/** 点いた豆電球 */
const LAMP: V3 = [1, 0.74, 0.34];
const WARM: Light = { edge: LAMP, face: [1, 0.905, 0.76], halo: LAMP, reach: 78 },
  /** 点いた白い LED */
  WHITE: Light = { edge: [1, 0.96, 0.85], face: [1, 1, 0.98], halo: [1, 0.97, 0.88], reach: 210 };
/** 電池と電源装置の、本体の端から穴までの長さ（盤面） */
export const TAIL = 10;

/** 向きの付いた部品の、軸に沿う長さを世界の長さにする倍率 */
const along = (dir: Dir) => (dir === 'v' ? KY : 1);

export class Kit extends Scene {
  /** 広い幅の図か。図記号の大きさと名前の位置を、ページの部品がこれで変える */
  wide = true;
  /** 置いたときから変えない、部品の角度。ページが Now の turn に入れる */
  readonly turned: Record<string, number> = {};

  /** 部品の両端の点 */
  protected ends(dir: Dir, x: number, y: number, half: number): [Pt, Pt] {
    return dir === 'v'
      ? [
          [x, y - half],
          [x, y + half],
        ]
      : [
          [x - half, y],
          [x + half, y],
        ];
  }
  /** 名前と、下の行の値。値は呼ぶ側が id で入れる */
  read(x: number, y: number, name: string, id: string, an: 'start' | 'middle' | 'end' = 'middle', z = 0): this {
    return this.t('s-t', x, y, name, an, '', z, '', id);
  }
  /** 部品の下の、両端の電圧の色の面。w は幅の半分 */
  face(dir: Dir, x: number, y: number, half: number, w: number, a: string, b: string): this {
    if (dir === 'v') this.mat(x - w, y - half + 1, 2 * w, 2 * half - 2, a, b);
    else this.mat(x - half + 1, y - w, 2 * half - 2, 2 * w, a, b, 'h');
    return this;
  }
  /**
   * 抵抗器。bare なら下の色の面を描かない。body は本体の半分の長さ（盤面）で、R は太さ（半径）。
   * 決めなければ Scene の res と同じ形になる
   */
  resistor(
    dir: Dir,
    x: number,
    y: number,
    half: number,
    a: string,
    b: string,
    val: number,
    { bare = false, body, R }: { bare?: boolean; body?: number; R?: number } = {},
  ): this {
    const k = along(dir),
      pad = half * k,
      H = body ? body * k : Math.min(17, pad - 7.5),
      r = R ?? (H < 15 ? 5.8 : 6.6),
      [p, q] = this.ends(dir, x, y, half);
    if (!bare) this.face(dir, x, y, half, 9.5, a, b);
    this.pad(p, q);
    this.lifts.push([...p, ...q, part.axisOf(r), (pad - H) / k]);
    for (const [bx, by] of [-0.7, 0, 0.7].map((t) => this.ends(dir, x, y, (t * H) / k)[1]))
      this.block(bx, by, r + 2, part.axisOf(r));
    this.solid.once(`resistor ${[dir, x, y, pad, H, r, ...part.bandsOf(val)]}`, () =>
      part.resistor(this.solid, x, y * KY, dir, pad, val, H, r),
    );
    return this;
  }
  /**
   * 名前 k で回せるダイオードと、その横の図記号（名前は `${k}-s`）。押す所の名前も k。
   * out は電流の向き（1 が手前か右）、mark は図記号を置く側
   */
  turnDiode(
    k: string,
    kind: shape.DiodeKind,
    dir: Dir,
    x: number,
    y: number,
    a: string,
    b: string,
    out: 1 | -1,
    { mark = -1, half = 25, label = 'ダイオードの向きを反転' }: { mark?: 1 | -1; half?: number; label?: string } = {},
  ): this {
    const Y = y * KY,
      pad = half * along(dir),
      m = this.mover(k, { axis: 'z', at: [x, Y, 0] }),
      [p, q] = this.ends(dir, x, y, half);
    this.face(dir, x, y, half, kind === 'ph' ? 14 : 11, a, b);
    this.pad(p, q);
    if (kind === 'ph') {
      shape.legs(m, x, Y, dir, 7, pad);
      shape.can(m, x, Y);
      this.block(x, y, 13, 3, 11);
    } else if (kind === 'vc') {
      shape.legs(m, x, Y, dir, 5, pad);
      shape.resin(m, x, Y, 9.6, 4, 23);
      this.block(x, y, 11, 4, 20);
    } else {
      shape.axial(m, x, Y, dir, pad, out, kind);
      this.lifts.push([...p, ...q, 8, 5]);
      for (const [bx, by] of this.ends(dir, x, y, dir === 'v' ? 6.6 : 7.8)) this.block(bx, by, 8.5, 7);
    }
    if (dir === 'v') this.symbol(`${k}-s`, kind, dir, x + mark * 25, y, out);
    else this.symbol(`${k}-s`, kind, dir, x, y + mark * 26, out);
    const [w, h] = dir === 'v' ? [15, pad] : [pad, 16];
    this.hits.push({ btn: k, label, box: [x - w, Y - h, x + w, Y + h, 0, 16] });
    return this;
  }
  /** ダイオードの図記号。名前 k で回せる。s は三角の高さの半分 */
  symbol(k: string, kind: shape.DiodeKind, dir: Dir, x: number, y: number, out: 1 | -1, s = 7.5): this {
    const Y = y * KY,
      m = this.mover(k, { axis: 'z', at: [x, Y, 0], bare: true }),
      e = s * 0.38,
      /* 三角の先 */
      u = s * 0.8,
      /* 可変容量は、コンデンサの極の線をもう 1 本引く */
      u2 = kind === 'vc' ? u + e * 1.3 : u;
    /* 点は [電流の向き, 横] */
    const line = (...ps: readonly (readonly [number, number])[]) =>
      m.ribbon(
        ps.map(([p, q]) => (dir === 'v' ? [x - q * out, Y + p * out] : [x + p * out, Y + q * out]) as [number, number]),
        0.1,
        1.7,
        INK,
      );
    m.gloss = 1;
    line([-s, -s], [u, 0], [-s, s], [-s, -s]);
    if (kind === 'zd') line([u + e, -s], [u, -s], [u, s], [u - e, s]);
    else if (kind === 'sb') line([u + e, e - s], [u + e, -s], [u, -s], [u, s], [u - e, s], [u - e, s - e]);
    else line([u, -s], [u, s]);
    if (kind === 'vc') line([u2, -s], [u2, s]);
    line([-s - 4.5, 0], [-s, 0]);
    line([u2, 0], [u2 + 5 - (u2 - u), 0]);
    this.block(x, y, 11, 0);
    if (kind === 'ph') {
      /* 光の矢印は、部品を回しても画面の左上から入る向きのままにする */
      for (const d of [x, x + 6.5])
        this.print(
          this.silk,
          `M${d - 17} ${y - 14}L${d - 9} ${y - 8}M${d - 13.4} ${y - 8.2}L${d - 9} ${y - 8}L${d - 10.4} ${y - 12}`,
          1.4,
          '#ffe08a',
        );
      this.block(x - 10, y - 11, 7, 0);
    }
    return this;
  }
  /** 豆電球（奥 a・手前 b）。明るさは、k（フィラメント）と `${k}-glass`（ガラス）の 2 つの名前で渡す */
  bulb(k: string, x: number, y: number, a: string, b: string): this {
    this.face('v', x, y, 25, 13, a, b);
    this.wire(a, `M${x} ${y - 24}V${y - 14}`).wire(b, `M${x} ${y + 14}V${y + 24}`);
    const glass = this.mover(`${k}-glass`, { glass: true, light: WARM });
    shape.bulb(this.solid, glass, this.mover(k, { light: WARM }), x, y * KY);
    this.glows.set(k, [x, y * KY, shape.BULB_Z]);
    this.block(x, y, 14, 4);
    this.block(x, y, 12, 16, 30);
    return this;
  }
  /** 円筒の乾電池を n 本。half は本体の半分の長さで、線は half + TAIL の穴につなぐ。＋ と − のマークは marks: false で省ける。name を渡すと、その名前で回せる */
  battery(
    dir: Dir,
    x: number,
    y: number,
    half: number,
    plus: 1 | -1,
    { n = 1, R = 10.5, marks = true, name }: { n?: number; R?: number; marks?: boolean; name?: string } = {},
  ): this {
    const k = along(dir),
      m = name ? this.mover(name, { axis: 'z', at: [x, y * KY, 0] }) : this.solid,
      [p, q] = this.ends(dir, x, y, half + TAIL);
    this.pad(p, q);
    m.once(`cells ${[dir, x, y, half, plus, n, R, marks]}`, () =>
      shape.cells(m, x, y * KY, dir, plus, half * k, (half + TAIL) * k, n, R, marks),
    );
    this.lifts.push([...p, ...q, R + 1.5, TAIL - 1]);
    for (const t of [-1, -0.5, 0, 0.5, 1]) this.block(...this.ends(dir, x, y, t * (half - 6))[1], R + 3, 8);
    if (marks)
      for (const s of [1, -1]) {
        const [u, w] = [s * plus * (half - 2 / k), shape.markAt(dir, s, R) / (dir === 'v' ? 1 : KY)];
        this.block(dir === 'v' ? x + w : x + u, dir === 'v' ? y + u : y + w, 5, 0);
      }
    return this;
  }
  /** 電源装置。half は箱の半分の長さで、線は half + TAIL の穴につなぐ。名前 k で回せる。粒は箱に隠れる */
  supply(k: string, dir: Dir, x: number, y: number, half: number, plus: 1 | -1, ac = false): this {
    const w = along(dir),
      Y = y * KY,
      Z = shape.SUPPLY_Z + 0.6,
      m = this.mover(k, { axis: 'z', at: [x, Y, 0] });
    this.pad(...this.ends(dir, x, y, half + TAIL));
    shape.supply(m, x, Y, dir, plus, half * w, (half + TAIL) * w, ac);
    if (ac) {
      m.gloss = 1;
      m.ribbon(
        Array.from({ length: 25 }, (_, i) => {
          const t = i / 24;
          return [x - 13 + 26 * t, Y - 9 * KY - 6.4 * Math.sin(t * Math.PI * 2)] as const;
        }),
        Z,
        1.8,
        '#f3f7fa',
      );
    }
    this.t('ic', x, y + (ac ? 13 : 4), ac ? '交流電源' : '直流電源', 'middle', '', Z);
    const [bw, bh] = dir === 'v' ? [shape.SUPPLY_W, half * w] : [half * w, shape.SUPPLY_W],
      [nx, ny] = bw > bh ? [4, 1] : [1, 4];
    for (let i = -nx; i <= nx; i++)
      for (let j = -ny; j <= ny; j++)
        this.blocks.push([[x + (i / nx) * (bw - 7), Y + (j / ny) * (bh - 7), 14], 7, 7, true]);
    return this;
  }
  /**
   * 切り替えスイッチ。軸が (x, y) で、受けは左へ r と奥へ r（世界の長さ）。名前 k で回せて、0 で左、π/2 で奥につながる。
   * 押す所の名前も k
   */
  lever(k: string, x: number, y: number, r: number, label: string): this {
    const Y = y * KY;
    shape.leverBase(this.solid, x, Y, r);
    shape.lever(this.mover(k, { axis: 'z', at: [x, Y, 0] }), x, Y, r);
    for (const d of [0, -r / 2, -r]) {
      this.block(x + d, y, 8, 4, 9);
      this.block(x, y + d / KY, 8, 4, 9);
    }
    this.hits.push({ btn: k, label, box: [x - r - 20, Y - r - 18, x + 10, Y + 12, 0, 12] });
    return this;
  }
  /** 中央が 0 の電流計（左右の線の間）。half は中央から穴まで。針は名前 k で回し、±shape.SWING が目盛りの端 */
  meter(k: string, x: number, y: number, half: number): this {
    const Y = y * KY;
    this.pad([x - half, y], [x + half, y]);
    this.lifts.push([x - half, y, x + half, y, 5, 4]);
    shape.meter(this.solid, x, Y, half);
    shape.needle(this.mover(k, { axis: 'z', at: [x, Y + shape.PIVOT, 0] }), x, Y);
    for (const dx of [-22, 0, 22]) for (const dy of [-14, 12]) this.block(x + dx, y + dy / KY, 11, 13);
    return this;
  }
  /** 上を向いたスピーカ（奥 a・手前 b）。half は中央から穴まで */
  speaker(x: number, y: number, half: number, a: string, b: string): this {
    this.wire(a, `M${x} ${y - half}V${y}`).wire(b, `M${x} ${y}V${y + half}`);
    this.pad(...this.ends('v', x, y, half));
    shape.speaker(this.solid, x, y * KY);
    this.block(x, y, 24, 4, 8);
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
  /** 照明用の白い LED（奥 a・手前 b）。明るさは名前 k で渡す */
  flash(k: string, x: number, y: number, a: string, b: string): this {
    this.face('v', x, y, 20, 13, a, b);
    shape.flash(this.solid, this.mover(k, { light: WHITE }), x, y * KY);
    this.glows.set(k, [x, y * KY, 11]);
    this.block(x, y, 14, 4, 10);
    return this;
  }
  /** 左右の線の間の電解コンデンサ。v は容量 [F]、plus は ＋ の側（左が −1）。共通の形は − が手前なので、横へ回す */
  can(x: number, y: number, a: string, b: string, v: number, plus: 1 | -1 = -1): this {
    const k = `can ${x} ${y}`;
    this.mat(x - 14, y - 11, 28, 22, a, b, 'h');
    part.capacitor(this.mover(k, { axis: 'z', at: [x, y * KY, 0] }), x, y * KY, v, KY);
    this.turned[k] = (plus * Math.PI) / 2;
    this.block(x, y, 11, 4, 20);
    return this;
  }
  /** 線をつなぐ穴 */
  hole(x: number, y: number): this {
    return this.pad([x, y]);
  }
}
