/**
 * 拡大の図の座標と筆。円板を真上から見て、ヘッドの所を図の横の中央に、外周を下にして描く。
 * 円板は上から見て時計回りなので、この向きでは記録が右から左へ流れ、読む順に左から右へ並ぶ
 */
import { clamp } from '@lib/num/clamp';
import { fade, narrow, type Size, scaleOf } from './camera';
import { BITS, bitLength, radius, type Side, TRACK_W } from './disk-format';
import { flipFrom, HALVES } from './track';

const TAU = 2 * Math.PI;
/** 1 周の継ぎ目をまたいで描くための、前後の 1 周のずれ */
export const LAPS: readonly number[] = [-BITS, 0, BITS];

export interface ZoomView {
  size: Size;
  /** 下の操作の部分の高さ */
  bar: number;
  /** 縮尺の対数 [px/mm] */
  z: number;
  /** 図の中央に置く半径 [mm] */
  center: number;
  /** ヘッドのあるトラックと面 */
  track: number;
  side: Side;
  /** ヘッドの下にあるビットの番号（端数つき） */
  bit: number;
  sans: string;
  mono: string;
}

/** 文字・ビット・信号の行の上端 */
const rowsTop = (v: ZoomView): number => (v.size.h - v.bar) * (narrow(v.size.w) ? 0.44 : 0.5) + 6;
/** ヘッドのある所の、図の上からの位置 */
export function headY(v: ZoomView): number {
  const byte = scaleOf('byte', v.size),
    k = fade(v.z, byte - 1.3, byte - 0.45);
  return (v.size.h - v.bar) * 0.6 * (1 - k) + (rowsTop(v) / 2) * k;
}

export class Pen {
  readonly w: number;
  readonly h: number;
  readonly cx: number;
  readonly cy: number;
  /** 1 mm と 1 ビットの画素数 */
  readonly mm: number;
  readonly bitPx: number;
  /** ヘッドのあるトラックの中心・内側・外側の半径 */
  readonly r: number;
  readonly inner: number;
  readonly outer: number;
  /** 見えている範囲 [ビット] */
  readonly from: number;
  readonly to: number;
  readonly small: boolean;
  /** それぞれの細かさの濃さ: セクタの中身、磁化、下の 3 行 */
  readonly parts: number;
  readonly magnet: number;
  readonly rows: number;
  /** 下の 3 行の上端 */
  readonly top: number;

  constructor(
    readonly g: CanvasRenderingContext2D,
    readonly v: ZoomView,
  ) {
    const { w, h } = v.size;
    this.w = w;
    this.h = h;
    this.cx = w / 2;
    this.cy = headY(v);
    this.mm = Math.exp(v.z);
    this.r = radius(v.track, v.side);
    this.inner = this.r - TRACK_W / 2;
    this.outer = this.r + TRACK_W / 2;
    this.bitPx = bitLength(v.track, v.side) * this.mm;
    this.small = narrow(w);
    const edge = Math.max(24, v.center - this.cy / this.mm),
      span = Math.min(BITS / 2, (Math.asin(Math.min(1, (w * 0.56) / (edge * this.mm))) / TAU) * BITS),
      sector = scaleOf('sector', v.size),
      byte = scaleOf('byte', v.size);
    this.from = v.bit - span;
    this.to = v.bit + span;
    this.parts = fade(v.z, sector - 0.6, sector - 0.15);
    this.magnet = fade(v.z, byte - 1.3, byte - 0.6);
    this.rows = fade(v.z, byte - 1, byte - 0.35);
    this.top = rowsTop(v) + (1 - this.rows) * 60;
  }

  /** 半径 r・ビット b の点。角度の小さな差から求め、拡大しても桁が落ちないようにする */
  point(r: number, b: number): [number, number] {
    const a = ((b - this.v.bit) / BITS) * TAU,
      s = Math.sin(a / 2);
    return [this.cx + r * Math.sin(a) * this.mm, this.cy + (r - this.v.center - 2 * r * s * s) * this.mm];
  }
  /** 半径 r の弧を、ビット a から b まで今の道筋へ足す */
  private arc(r: number, a: number, b: number, join = false): void {
    const n = clamp(Math.ceil(((Math.abs(b - a) / BITS) * TAU * r * this.mm) / 14), 1, 300);
    for (let i = 0; i <= n; i++) {
      const [x, y] = this.point(r, a + ((b - a) * i) / n);
      if (i || join) this.g.lineTo(x, y);
      else this.g.moveTo(x, y);
    }
  }
  /** 弧を引く */
  ring(r: number, a = this.from, b = this.to): void {
    this.g.beginPath();
    this.arc(r, a, b);
    this.g.stroke();
  }
  /** 半径 r0〜r1、ビット a〜b を塗る */
  fill(r0: number, r1: number, a: number, b: number): void {
    this.g.beginPath();
    this.arc(r1, a, b);
    this.arc(r0, b, a, true);
    this.g.closePath();
    this.g.fill();
  }
  /** 見えている反転から次の反転までを順に渡す。1 周の継ぎ目も続ける。i は反転の番号（1 周の始まりは −1） */
  eachSpan(flips: Uint32Array, fn: (a: number, b: number, i: number) => void): void {
    for (const lap of LAPS) {
      if (this.to < lap || this.from > lap + BITS) continue;
      const first = flipFrom(flips, Math.max(0, (this.from - lap) * 2)),
        last = flipFrom(flips, Math.min(HALVES, (this.to - lap) * 2));
      for (let i = first - 1; i <= last && i < flips.length; i++)
        fn(lap + (i < 0 ? 0 : flips[i] / 2), lap + (i + 1 < flips.length ? flips[i + 1] / 2 : BITS), i);
    }
  }
  line(...ps: readonly (readonly [number, number])[]): void {
    this.g.beginPath();
    for (const [i, [x, y]] of ps.entries()) {
      if (i) this.g.lineTo(x, y);
      else this.g.moveTo(x, y);
    }
    this.g.stroke();
  }
  /** 濃さ a で描く */
  shade(a: number, draw: () => void): void {
    if (a <= 0) return;
    this.g.globalAlpha = a;
    draw();
    this.g.globalAlpha = 1;
  }
  /** 地のある文字。図の外へはみ出さない */
  tag(text: string, x: number, y: number, col = '#f2f2ee', left = false): void {
    const { g } = this,
      w = g.measureText(text).width + 12,
      at = clamp(left ? x : x - w / 2, 4, this.w - w - 4);
    g.fillStyle = 'rgb(8 9 10/.8)';
    g.beginPath();
    g.roundRect(at, y - 10, w, 20, 4);
    g.fill();
    g.fillStyle = col;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(text, at + 6, y + 0.5);
  }
  font(px: number, weight = 600, family = this.v.sans): void {
    this.g.font = `${weight} ${px}px ${family}`;
  }
}
