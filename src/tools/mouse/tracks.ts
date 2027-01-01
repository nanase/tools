/** マウスとカーソルの動きの線。ディスプレイの画面と、面の上の線の絵を作る */
import { clamp } from '@lib/num/clamp';
import { HOLE } from './outside';
import { PAD } from './place';

/** 線の色。黄色はマウスの動きをそのまま写したもの、青は撮影した画像から計算したカーソルの動き */
const YELLOW = '#ffd21f';
const EDGE = '#1d2226';
const BLUE = '#1257b8';
/** 画面の絵の大きさ。ディスプレイは 5120×2880 で、1/4 で描く */
const W = 1280;
const H = 720;
const DOWN = 4;
/** 見出しの下の端と、そこを除いた範囲の縦の中央 */
const HEAD = 84;
const MID = 389;
/** 面の上の線の絵の大きさ */
const TW = 1024;
const TH = 845;

interface Dot {
  x: number;
  y: number;
}
interface Sheet {
  readonly cv: HTMLCanvasElement;
  readonly g: CanvasRenderingContext2D;
}
function sheet(w: number, h: number): Sheet {
  const cv = document.createElement('canvas'),
    g = cv.getContext('2d');
  if (!g) throw new Error('2d');
  cv.width = w;
  cv.height = h;
  g.lineCap = 'round';
  return { cv, g };
}
function line({ g }: Sheet, a: Dot, b: Dot, width: number, color: string): void {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.beginPath();
  g.moveTo(a.x, a.y);
  g.lineTo(b.x, b.y);
  g.stroke();
}
/** 矢印のカーソルの輪郭 */
const ARROW = [
  [0, 0],
  [0, 17],
  [3.9, 13.6],
  [6.6, 19.6],
  [9.3, 18.4],
  [6.7, 12.6],
  [12, 12.4],
] as const;

/** 感度 dpi で 1 mm 動かしたときの、画面の絵の上の長さ [px] */
export const pxPerMm = (dpi: number): number => dpi / 25.4 / DOWN;

export class Tracks {
  /** ディスプレイの画面 */
  private readonly pic = sheet(W, H);
  /** 面の上の線。赤の成分が縁、緑の成分が線 */
  private readonly trail = sheet(TW, TH);
  /** 画面の、マウスの線の縁・マウスの線・カーソルの線 */
  private readonly rim = sheet(W, H);
  private readonly hand = sheet(W, H);
  private readonly ink = sheet(W, H);
  /** カーソルと、マウスの動きをそのまま写した点。[今, 最後に線を引いた点] */
  private cursor: [Dot, Dot] = this.home();
  private real: [Dot, Dot] = this.home();
  /** 面の上で最後に線を引いた点 */
  private foot: Dot = { x: PAD[0], y: PAD[1] };
  /** 前に渡してから変わったか */
  private dirty = { pic: true, trail: true };

  constructor(private readonly sans: string) {}

  private home(): [Dot, Dot] {
    return [
      { x: W / 2, y: MID },
      { x: W / 2, y: MID },
    ];
  }
  clear(): void {
    for (const { cv, g } of [this.trail, this.rim, this.hand, this.ink]) g.clearRect(0, 0, cv.width, cv.height);
    this.cursor = this.home();
    this.real = this.home();
    this.dirty = { pic: true, trail: true };
  }
  /** カーソルを (dx, dy) [mm] 分動かす */
  moveCursor(dx: number, dy: number, dpi: number): void {
    if (this.advance(this.cursor, dx, dy, dpi)) this.join(this.cursor, (a, b) => line(this.ink, a, b, 8, BLUE));
  }
  /** マウスの中心が (x, z) [mm] へ、(dx, dz) だけ動いた。持ち上げている間は線を引かない */
  moveMouse(x: number, z: number, dx: number, dz: number, dpi: number, touching: boolean): void {
    const to: Dot = { x, y: z };
    if (!touching) {
      this.foot = to;
      return;
    }
    if (this.advance(this.real, dx, dz, dpi))
      this.join(this.real, (a, b) => {
        line(this.rim, a, b, 32, EDGE);
        line(this.hand, a, b, 24, YELLOW);
      });
    if (Math.hypot(x - this.foot.x, z - this.foot.y) <= 0.4) return;
    const { trail } = this,
      a = this.onPad(this.foot),
      b = this.onPad(to);
    trail.g.globalCompositeOperation = 'lighter';
    line(trail, a, b, 25, '#f00');
    line(trail, a, b, 11, '#0f0');
    this.foot = to;
    this.dirty.trail = true;
  }
  /** 点を進め、線を引く長さになったら true を返す */
  private advance([now, drawn]: readonly [Dot, Dot], dx: number, dy: number, dpi: number): boolean {
    const k = pxPerMm(dpi);
    now.x = clamp(now.x + dx * k, 0, W - 1);
    now.y = clamp(now.y + dy * k, 0, H - 1);
    return Math.hypot(now.x - drawn.x, now.y - drawn.y) > 0.8;
  }
  private join(p: [Dot, Dot], draw: (a: Dot, b: Dot) => void): void {
    draw(p[1], p[0]);
    p[1] = { ...p[0] };
    this.dirty.pic = true;
  }
  /** センサの位置を、面の上の線の絵の点に直す */
  private onPad({ x, y }: Dot): Dot {
    return {
      x: ((x + HOLE[0] - PAD[0]) / PAD[2] / 2 + 0.5) * TW,
      y: ((y + HOLE[1] - PAD[1]) / PAD[3] / 2 + 0.5) * TH,
    };
  }

  /** 変わった絵だけを渡す */
  flush(paint: (which: 'pic' | 'trail', cv: HTMLCanvasElement) => void): void {
    if (this.dirty.pic) {
      this.drawScreen();
      paint('pic', this.pic.cv);
    }
    if (this.dirty.trail) paint('trail', this.trail.cv);
    this.dirty = { pic: false, trail: false };
  }
  private drawScreen(): void {
    const { g } = this.pic,
      back = g.createLinearGradient(0, 0, W, H);
    back.addColorStop(0, '#20405c');
    back.addColorStop(0.55, '#3f7391');
    back.addColorStop(1, '#8fb6b2');
    g.fillStyle = back;
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#f7f8f4';
    g.beginPath();
    g.roundRect(30, 26, W - 60, H - 52, 14);
    g.fill();
    g.fillStyle = '#d3d9d4';
    g.beginPath();
    g.roundRect(30, 26, W - 60, HEAD - 26, [14, 14, 0, 0]);
    g.fill();
    g.font = `600 32px ${this.sans}`;
    g.textBaseline = 'middle';
    const key = (x: number, text: string, strokes: readonly (readonly [number, string])[]): void => {
      for (const [w, c] of strokes) line(this.pic, { x, y: 55 }, { x: x + 44, y: 55 }, w, c);
      g.fillStyle = '#22292d';
      g.fillText(text, x + 66, 57);
    };
    key(62, 'マウスの動き', [
      [28, EDGE],
      [20, YELLOW],
    ]);
    key(372, 'カーソルの動き', [[9, BLUE]]);
    g.save();
    g.beginPath();
    g.rect(30, HEAD, W - 60, H - HEAD - 26);
    g.clip();
    for (const s of [this.rim, this.hand, this.ink]) g.drawImage(s.cv, 0, 0);
    g.restore();
    const [{ x, y }] = this.cursor;
    g.save();
    g.translate(x, y);
    g.scale(3.6, 3.6);
    g.beginPath();
    for (const [px, py] of ARROW) g.lineTo(px, py);
    g.closePath();
    g.lineJoin = 'round';
    g.lineWidth = 2.6;
    g.strokeStyle = '#fff';
    g.stroke();
    g.fillStyle = '#111';
    g.fill();
    g.restore();
  }
}
