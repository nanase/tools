/**
 * 部品を基板に置いて、回路の立体を組み立てる。どの回路を組むかは呼ぶ側が決める。
 * 座標は回路図の座標（x 右・y 手前）で受け取り、W で世界の座標へ移す
 */
import type { Pt } from '@lib/circuit/parts';
import { lines, Mesh, type Paint, type V3 } from '@lib/gfx/mesh';
import * as part from './parts';
import type { Branch } from './segments';
import { type Frame, KY, W } from './view';

const MASK = '#1c3a5e',
  EDGE = '#17304f',
  PAD = '#cfd6db',
  HOLE = '#0d1d31',
  SILK = '#e8eef4',
  INK = '#d3dde6';

/** スライド抵抗の台の上を通る粒の高さ。つまみには隠れる */
export const DECK = 4;

/** 正面を向けて置く文字。at は文字の揃えの点（回路図の座標）と高さ */
export interface Label {
  cls: string;
  x: number;
  y: number;
  z: number;
  an: 'start' | 'middle' | 'end';
  s: string;
  /** 下付きの文字 */
  sub: string;
  id: string;
  /** 下の行に置く値の id（値は呼ぶ側が入れる）。id でなければ、そのまま書く */
  val: string;
  /** 文字の指す部品の中央（回路図の座標）。込み合う向きでは、部品の反対側にも置く */
  of?: Pt;
  /** この名前の線の電圧を書く文字。色を線にそろえる */
  net?: string;
  /** 線の電圧でない値（電流など）の色 */
  tint?: string;
}
/** 点いた部品の色（0〜1）: 縁・正面・まわりの光と、光の広がり */
export interface Light {
  edge: V3;
  face: V3;
  halo: V3;
  reach?: number;
}
/** 動かす部品の見え方。決めなければ、影のある回らない部品で、点くと赤く光る */
export interface Look {
  /** at を通る軸のまわりに回す。角度は呼ぶ側が turn で渡す */
  axis?: 'x' | 'z';
  at?: V3;
  glass?: boolean;
  light?: Light;
  /** 影を落とさない */
  bare?: boolean;
}
/** 文字がよける所: 世界の点と半分の大きさ */
export type Obstacle = readonly [p: V3, w: number, h: number, body?: boolean];
/** 押す・動かす所。box は世界の座標の箱 [x0, y0, x1, y1, z0, z1] */
export interface Hit {
  /** 押す部品の名前。つまみにはない */
  btn?: string;
  label: string;
  box: readonly [number, number, number, number, number, number];
}
/** 1 つの図で使える、線の電圧の種類の数（シェーダの uNet の長さ） */
export const NETS = 16;
/** スライド抵抗のつまみの、動かす部品としての名前 */
export const KNOB = 'knob';

export class Scene {
  /** 線の電圧の名前。番号は mesh の a・b */
  readonly nets: string[] = [];
  /** 基板の面に刷ったもの: 影の下と上 */
  readonly under: Mesh;
  readonly silk: Mesh;
  readonly solid: Mesh;
  /** 動かす・光らせる・隠す部品 */
  readonly movers = new Map<string, Mesh>();
  readonly looks = new Map<string, Look>();
  /** 点いたときに、まわりへ光を広げる所 */
  readonly glows = new Map<string, V3>();
  readonly labels: Label[] = [];
  readonly hits: Hit[] = [];
  readonly blocks: Obstacle[] = [];
  /** 寝かせた部品の上を粒が通る区間 [x0, y0, x1, y1, 高さ, 上り下りの長さ] */
  protected readonly lifts: [number, number, number, number, number, number][] = [];
  /** 台の上を粒が通る場所 [x0, y0, x1, y1, 高さ] */
  protected readonly decks: [number, number, number, number, number][] = [];
  /** 電流の通り道 */
  branches: Branch[] = [];
  /** つまみの動く範囲の両端（値の小さい側・大きい側） */
  pot: readonly [V3, V3] | null = null;

  /** つまみの位置（0 で作った形を動かす量） */
  knob: V3 = [0, 0, 0];

  /** keep なら形は作らない（値を変えても形が前と同じときに、文字・つまみ・電流の通り道だけを求める） */
  constructor(
    { board }: Frame,
    protected readonly keep = false,
  ) {
    this.under = new Mesh(keep);
    this.silk = new Mesh(keep);
    this.solid = new Mesh(keep);
    const { under: u } = this;
    this.silk.gloss = 1;
    u.gloss = 0.1;
    const [x0, y0, x1, y1] = [board[0], board[1] * KY, board[2], board[3] * KY],
      rim = [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ] as const;
    rim.forEach(([ax, ay], i) => {
      const [bx, by] = rim[(i + 1) % 4] as (typeof rim)[number];
      u.quad([ax, ay, -6], [bx, by, -6], [bx, by, 0], [ax, ay, 0], EDGE);
    });
    /* 縁の後に表を塗る（基板は奥行きを比べずに描く） */
    u.gloss = 1;
    u.rect(x0, y0, x1, y1, 0, MASK);
  }

  protected net(n: string): number {
    const i = this.nets.indexOf(n);
    if (i >= 0) return i;
    if (this.nets.length === NETS) throw new Error(`線の電圧の種類は ${NETS} まで（${n}）`);
    return this.nets.push(n) - 1;
  }
  protected mover(k: string, look?: Look): Mesh {
    const m = new Mesh(this.keep);
    this.movers.set(k, m);
    if (look) this.looks.set(k, look);
    return m;
  }
  protected print(m: Mesh, d: string, w: number, c: Paint): void {
    m.gloss = 1;
    for (const l of lines(d))
      m.ribbon(
        l.map(([x, y]) => [x, y * KY] as const),
        0,
        w,
        c,
      );
  }

  /** 部品の場所を、文字がよける四角で覆う。y は回路図の座標 */
  protected block(x: number, y: number, w: number, ...zs: number[]): void {
    for (const z of zs) this.blocks.push([W(x, y, z), w, w]);
  }

  wire(n: string, d: string): this {
    const i = this.net(n);
    this.print(this.under, d, 3.6, { a: i, b: i, t: 0 });
    return this;
  }
  protected pad(...ps: Pt[]): this {
    for (const [x, y] of ps) {
      this.silk.disc(x, y * KY, 0, 4.4, PAD);
      this.silk.disc(x, y * KY, 0, 1.8, HOLE, 12);
    }
    return this;
  }
  jn(...ps: Pt[]): this {
    for (const [x, y] of ps) this.silk.disc(x, y * KY, 0, 4, SILK);
    return this;
  }
  /** 両端の電圧の色の下敷き。色は、縦（v）なら奥から手前へ、横（h）なら左から右へ変わる */
  protected mat(x: number, y: number, w: number, h: number, a: string, b: string, dir: part.Dir = 'v'): void {
    const u = this.under;
    u.gloss = 0.62;
    u.rect(x, y * KY, x + w, (y + h) * KY, 0, [this.net(a), this.net(b)], dir);
    u.gloss = 1;
  }
  /** 縦の抵抗器（上 a・下 b） */
  res(x: number, y1: number, y2: number, a: string, b: string, val: number): this {
    const m = (y1 + y2) / 2,
      pad = ((y2 - y1) / 2) * KY,
      H = Math.min(17, pad - 7.5),
      R = H < 15 ? 5.8 : 6.6;
    this.mat(x - 9.5, y1 + 1, 19, y2 - y1 - 2, a, b);
    this.pad([x, y1], [x, y2]);
    this.lifts.push([x, y1, x, y2, part.RZ, (pad - H) / KY]);
    for (const k of [-0.7, 0, 0.7]) this.block(x, m + (k * H) / KY, R + 2, part.RZ);
    this.solid.once(`res ${x} ${m} ${pad} ${part.bandsOf(val)}`, () =>
      part.resistor(this.solid, x, m * KY, 'v', pad, val, H, R),
    );
    return this;
  }
  /** コンデンサ。上の極は y、下の極は y + 8（回路図と同じ） */
  cap(x: number, y: number, a: string, b: string, v: number, small = false): this {
    const m = y + 4,
      g = small ? 10 : 13,
      w = small ? 9 : 14.5;
    this.mat(x - w, m - g, 2 * w, 2 * g, a, b);
    if (part.capKind(v) === 'disc' && !small)
      this.wire(a, `M${x} ${y - 8}L${x - 5} ${m}`).wire(b, `M${x + 5} ${m}L${x} ${m + 12}`);
    const top = part.capacitor(this.solid, x, m * KY, v, KY, small),
      r = small ? 6 : part.capKind(v) === 'film' ? 9.5 : 11.5;
    for (const k of part.capKind(v) === 'film' ? [-0.5, 0.5] : [0])
      this.block(x, m + k * (small ? 9 : 10.5), r, 4, top - 4);
    return this;
  }
  led(id: string, x: number, y: number, a: string, b: string): this {
    this.mat(x - 13, y - 13, 26, 26, a, b);
    this.print(this.silk, `M${x - 24} ${y - 5}h10l-5 8zM${x - 24} ${y + 3}h10`, 1.5, INK);
    this.block(x - 19, y - 1, 5, 0);
    this.block(x, y, 9, 3, 14);
    part.ledBase(this.solid, x, y * KY);
    const lamp = this.mover(id);
    lamp.once(`dome ${x} ${y}`, () => part.dome(lamp, x, y * KY));
    this.glows.set(id, W(x, y, part.DOME_Z));
    return this;
  }
  /** ダイオード。dir は電流の向き */
  diode(x: number, y: number, dir: 'down' | 'up'): this {
    this.pad([x, y - 13], [x, y + 13]);
    this.lifts.push([x, y - 13, x, y + 13, 6, 5]);
    for (const k of [-5, 5]) this.block(x, y + k, 5, 6);
    part.glass(this.solid, x, y * KY, 'v', 13 * KY, dir === 'down' ? 1 : -1);
    return this;
  }
  gnd(x: number, y: number): this {
    this.block(x, y + 11, 6, 0);
    this.print(
      this.silk,
      `M${x} ${y}V${y + 8}M${x - 9} ${y + 8}H${x + 9}M${x - 6} ${y + 12}H${x + 6}M${x - 3} ${y + 16}H${x + 3}`,
      1.5,
      INK,
    );
    return this;
  }
  vcc(x: number, y: number): this {
    this.block(x, y, 4, 0);
    this.wire('rail', `M${x - 7} ${y}H${x + 7}M${x} ${y}V${y + 10}`);
    return this.t('s-t', x, y - 5, 'VCC', 'middle');
  }
  /** 文字。z は置く高さ、sub は下付き、val は下の行に置く値の id */
  t(cls: string, x: number, y: number, s: string, an: Label['an'] = 'start', id = '', z = 0, sub = '', val = ''): this {
    this.labels.push({ cls, x, y, z, an, s, sub, id, val });
    return this;
  }
  /** 記号と、下の行の値。値は呼ぶ側が id で入れるか、そのまま渡す */
  lbl(x: number, y: number, sym: string, sub: string, val: string): this {
    return this.t('s-l', x, y, sym, 'end', '', 0, sub, val);
  }
  /** 直前の文字の値を、線 n の電圧の色で書く */
  hue(n: string): this {
    const l = this.labels.at(-1);
    if (l) l.net = n;
    return this;
  }
  /** 直前の文字の値を、決まった色で書く */
  tint(c: string): this {
    const l = this.labels.at(-1);
    if (l) l.tint = c;
    return this;
  }
  /** 直前の文字が指す部品の中央を決める */
  of(x: number, y: number): this {
    const l = this.labels.at(-1);
    if (l) l.of = [x, y];
    return this;
  }
  photo(x: number, y: number): this {
    this.block(x, y, 15, 4);
    part.cds(this.solid, x, y * KY);
    this.lifts.push([x, y - 18, x, y + 18, 8, 6]);
    return this;
  }
  /** 右上から (x, y) の部品に当たる光 */
  rays(x: number, y: number): this {
    const c = '#ffe08a',
      n: V3 = [0, 0, 0],
      head = (...ps: [Pt, Pt, Pt]) => {
        const [p, q, r] = ps.map(([a, b]) => W(x + a, y + b)) as [V3, V3, V3];
        this.silk.tri(p, q, r, n, n, n, c);
      };
    this.print(this.silk, `M${x + 46} ${y - 40}L${x + 28} ${y - 23}M${x + 56} ${y - 24}L${x + 35} ${y - 10}`, 2, c);
    head([23, -18], [27, -27], [32.5, -20.5]);
    head([29, -5], [33, -14], [38, -7.5]);
    return this;
  }
  btn(k: string, x: number, y: number, label: string): this {
    this.block(x, y, 13, 4, 10);
    part.buttonBase(this.solid, x, y * KY);
    part.buttonCap(this.mover(k), x, y * KY);
    this.hits.push({ btn: k, label, box: [x - 15, y * KY - 15, x + 15, y * KY + 15, 0, 14] });
    return this.t('act', x + 18, y + 4, label);
  }
  /** スライド抵抗。dir は抵抗の面の向き、p は面・q はレールの位置、a〜b は面の両端、w はつまみの位置、tap はレールの端子の位置。値は、横では左、縦では手前が小さい */
  slide(
    dir: 'v' | 'h',
    p: number,
    q: number,
    a: number,
    b: number,
    w: number,
    tap: number,
    na: string,
    nb: string,
    label: string,
  ): this {
    const [kp, ku] = dir === 'h' ? [KY, 1] : [1, KY],
      [P0, Q0, A, B, U, T] = [p * kp, q * kp, a * ku, b * ku, w * ku, tap * ku],
      lo = Math.min(P0, Q0) - 8,
      hi = Math.max(P0, Q0) + 8;
    for (let t = Math.min(a, b); t <= Math.max(a, b) + 1; t += 12)
      for (const o of [p, q]) dir === 'h' ? this.block(t, o, 7, 4) : this.block(o, t, 7, 4);
    part.sliderBase(this.solid, dir, P0, Q0, A, B, T, [this.net(na), this.net(nb)]);
    part.sliderKnob(this.mover(KNOB), dir, P0, Q0);
    this.knob = dir === 'h' ? [U, 0, 0] : [0, U, 0];
    const [d0, d1] = [Math.min(p, q) - 6, Math.max(p, q) + 6];
    this.decks.push(dir === 'h' ? [a - 6, d0, b + 6, d1, DECK] : [d0, a - 5, d1, b + 5, DECK]);
    const m = (p + q) / 2;
    this.pot = dir === 'h' ? [W(a, m, 8), W(b, m, 8)] : [W(m, b, 8), W(m, a, 8)];
    this.hits.push({
      label,
      box: dir === 'h' ? [A - 8, lo, B + 8, hi, 0, 12] : [lo, A - 8, hi, B + 8, 0, 12],
    });
    return this;
  }

  /** 外からの線をつなぐ丸い端子 */
  term(x: number, y: number): this {
    this.silk.disc(x, y * KY, 0, 7, PAD);
    this.silk.disc(x, y * KY, 0, 3.2, HOLE);
    this.block(x, y, 7.5, 0);
    return this;
  }
  /** ナイフスイッチ。x0 が軸、x1 が受け。刃は閉じた形（名前に 1 が付く）と開いた形（0 が付く）を作り、使わないほうを隠す */
  knife(k: string, x0: number, x1: number, y: number, label: string): this {
    for (const x of [x0 + 1, (x0 + x1) / 2 + 2, x1 + 2]) this.block(x, y, 7, 4, 10);
    this.decks.push([x0 - 5, y - 4, x1 + 5, y + 4, 7]);
    part.knifeBase(this.solid, x0, x1, y * KY);
    for (const [on, a] of [
      [1, 0],
      [0, 1.05],
    ] as const) {
      const m = this.mover(k + on);
      m.once(`blade ${x0} ${x1} ${y} ${on}`, () => part.blade(m, x0, x1, y * KY, a));
    }
    this.hits.push({ btn: k, label, box: [x0 - 7, y * KY - 10, x1 + 14, y * KY + 10, 0, 12] });
    return this;
  }
  /** IC。legs は足の出る所（本体の辺の上の点）と向き。粒は足の上を通って本体へ入る */
  chip(x0: number, y0: number, x1: number, y1: number, legs: readonly part.Leg[]): this {
    for (const [x, y, d] of legs) {
      const h = d === 'l' || d === 'r',
        o = d === 'l' || d === 't' ? -1 : 1;
      if (h) this.block(x + o * 6.5, y, 4, 2);
      else this.block(x, y + o * 6, 4, 2);
      this.lifts.push(h ? [x + o * 12, y, x - o * 5, y, 5.5, 5] : [x, y + o * 9.5, x, y - o * 4, 5.5, 4]);
    }
    /* 本体を四角で覆い、外の文字を本体に載せない。斜めに見ても縁からはみ出さないよう、縁は小さな四角にする */
    const Y0 = y0 * KY,
      Y1 = y1 * KY,
      cover = (inset: number, step: number, r: number, rim: boolean) => {
        const w = x1 - x0 - 2 * inset,
          h = Y1 - Y0 - 2 * inset,
          nx = Math.ceil(w / step),
          ny = Math.ceil(h / step);
        for (let i = 0; i <= nx; i++)
          for (let j = 0; j <= ny; j++)
            if (!rim || i === 0 || j === 0 || i === nx || j === ny)
              this.blocks.push([[x0 + inset + (w * i) / nx, Y0 + inset + (h * j) / ny, part.ICZ], r, r, true]);
      };
    cover(4, 12, 4, true);
    cover(16, 22, 11, false);
    this.solid.once(`chip ${[x0, y0, x1, y1, ...legs]}`, () =>
      part.chip(
        this.solid,
        x0,
        y0 * KY,
        x1,
        y1 * KY,
        legs.map(([x, y, d]) => [x, y * KY, d] as const),
      ),
    );
    return this;
  }
  /** 電流の通り道を決める */
  flow(branches: Branch[]): this {
    this.branches = branches;
    return this;
  }
  /** 粒の通り道（回路図の座標と高さ）: 寝かせた部品の区間では、穴から上がって部品の上を通る */
  path(a: Pt, b: Pt): V3[] {
    /* 通り道が触れる部品だけを見る。何もなければ基板の上の直線 */
    const near = ([x0, y0, x1, y1]: readonly number[]) =>
        Math.min(x0 as number, x1 as number) <= Math.max(a[0], b[0]) &&
        Math.max(x0 as number, x1 as number) >= Math.min(a[0], b[0]) &&
        Math.min(y0 as number, y1 as number) <= Math.max(a[1], b[1]) &&
        Math.max(y0 as number, y1 as number) >= Math.min(a[1], b[1]),
      decks = this.decks.filter(near),
      lifts = this.lifts.filter(near);
    if (!decks.length && !lifts.length)
      return [
        [a[0], a[1], 0],
        [b[0], b[1], 0],
      ];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2)),
      z = (x: number, y: number) => {
        for (const [x0, y0, x1, y1, h] of decks) if (x > x0 && x < x1 && y > y0 && y < y1) return h;
        for (const [x0, y0, x1, y1, h, up] of lifts) {
          const l = Math.hypot(x1 - x0, y1 - y0),
            t = ((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / l,
            d = Math.abs((x - x0) * (y1 - y0) - (y - y0) * (x1 - x0)) / l;
          if (d < 0.1 && t > 0 && t < l) return h * Math.min(1, Math.min(t, l - t) / up);
        }
        return 0;
      };
    return Array.from({ length: n + 1 }, (_, i) => {
      const x = a[0] + ((b[0] - a[0]) * i) / n,
        y = a[1] + ((b[1] - a[1]) * i) / n;
      return [x, y, z(x, y)] as const;
    });
  }
}
