/** 紙と、紙の上のペン先（2D のキャンバス） */
import { fitContext } from '@lib/gfx/canvas';
import { mulberry32 } from '@lib/num/rng';
import { INKS, TILT } from './ink';
import { drawSegment, noise } from './ink-draw';
import type { Stroke } from './writing';

/** 影をペンの外へ描くためにずらす幅 [画素]。ぼかしは影の機能だけで付ける（filter を使えないブラウザがある） */
const OFF = 4000;
type Outline = readonly (readonly [number, number])[];
/** ペン先の輪郭（先端からの長さ、半径 [mm]） */
const BODY: Outline = [
  [0, 0.12],
  [0.5, 0.36],
  [4.2, 1.15],
  [7.5, 1.15],
  [7.7, 2.3],
  [26, 3.7],
];
const METAL: readonly (readonly [number, string])[] = [
  [0, '#3d4347'],
  [0.25, '#878f93'],
  [0.4, '#f6f8f8'],
  [0.55, '#a4abae'],
  [0.82, '#50575b'],
  [1, '#2e3336'],
];

function trace(c: CanvasRenderingContext2D, k: number): void {
  c.beginPath();
  for (const [s, r] of BODY) c.lineTo(s * k, -r * k);
  for (const [s, r] of [...BODY].reverse()) c.lineTo(s * k, r * k);
  c.closePath();
}

export interface PenPose {
  /** 紙の上の位置 [mm] */
  x: number;
  y: number;
  /** 紙から浮いているか */
  lift: boolean;
  tilt: number;
  /** 画面の中で回す角度 [rad] */
  turn: number;
}

export class Paper {
  /** 幅と高さ [CSS px]、1 mm の長さ [CSS px] */
  w = 0;
  h = 0;
  k = 16;
  private dpr = 1;
  /** 紙と線だけの絵。ペンはこの上に毎回描く */
  private readonly sheet = document.createElement('canvas');
  private readonly pen = document.createElement('canvas');

  constructor(private readonly canvas: HTMLCanvasElement) {}

  size(w: number, h: number, dpr: number, k: number, strokes: readonly Stroke[]): void {
    Object.assign(this, { w, h, dpr, k });
    fitContext(this.canvas, w, h, dpr);
    fitContext(this.sheet, w, h, dpr);
    fitContext(this.pen, w, h, dpr);
    this.redraw(strokes);
  }

  /** 紙と、すべての線を描き直す */
  redraw(strokes: readonly Stroke[]): void {
    const c = this.sheet.getContext('2d');
    if (!c) return;
    const { width: w, height: h } = this.sheet,
      k = this.k * this.dpr,
      rnd = mulberry32(7);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#f1ede2';
    c.fillRect(0, 0, w, h);
    const grain = document.createElement('canvas');
    grain.width = grain.height = 256;
    const g = grain.getContext('2d'),
      d = g?.createImageData(256, 256);
    if (g && d) {
      for (let i = 0; i < 65536; i++) {
        d.data.set([70, 70, 50, (noise((i % 256) / 3, (i >> 8) / 3) * 0.6 + rnd() * 0.4) * 15], i * 4);
      }
      g.putImageData(d, 0, 0);
      const fill = c.createPattern(grain, 'repeat');
      if (fill) {
        c.fillStyle = fill;
        c.fillRect(0, 0, w, h);
      }
    }
    c.strokeStyle = 'rgb(70 120 170/.34)';
    c.lineWidth = 1.2 * this.dpr;
    for (let y = (this.k > 14 ? 6.2 : 5) * k; y < h; y += 7 * k) {
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(w, y);
      c.stroke();
    }
    const light = c.createLinearGradient(0, 0, w, h);
    light.addColorStop(0, 'rgb(255 255 255/.10)');
    light.addColorStop(1, 'rgb(60 45 20/.16)');
    c.fillStyle = light;
    c.fillRect(0, 0, w, h);
    for (const s of strokes) this.ink(s, 1);
  }

  /** from 番目の点から先の線を描き足す */
  ink({ ink, dots }: Stroke, from: number): void {
    const c = this.sheet.getContext('2d');
    if (!c) return;
    const color = `rgb(${INKS[ink].rgb.join(' ')}/.93)`;
    for (let i = Math.max(1, from); i < dots.length; i++)
      drawSegment(c, dots[i - 1], dots[i], this.k * this.dpr, 0, 0, color);
  }

  draw(o: PenPose): void {
    const c = this.canvas.getContext('2d'),
      m = this.pen.getContext('2d');
    if (!c || !m) return;
    const { dpr } = this,
      up = o.lift ? 9 : 0,
      x = o.x * this.k,
      y = o.y * this.k,
      k = this.k * 0.72,
      a = -0.95 + o.turn,
      /* 寝かせるほど長く見える */
      long = Math.min(1.8, Math.max(0.42, Math.cos(o.tilt) / Math.cos(TILT.first)));
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(this.sheet, 0, 0);
    /* 影 */
    c.save();
    c.shadowColor = 'rgb(60 45 25/.5)';
    c.shadowBlur = 5 * dpr;
    c.shadowOffsetX = OFF;
    c.setTransform(dpr, 0, 0, dpr, -OFF, 0);
    c.translate(x + up * 0.8, y + up * 0.4);
    c.rotate(a + 0.5);
    c.scale(long, 1);
    trace(c, k);
    const s = c.createLinearGradient(0, 0, 13 * k, 0);
    s.addColorStop(0, '#000');
    s.addColorStop(1, 'transparent');
    c.fillStyle = s;
    c.fill();
    c.restore();
    /* ペン先。手元の側ほど透かし、書いた線を隠さない */
    m.setTransform(1, 0, 0, 1, 0, 0);
    m.clearRect(0, 0, this.pen.width, this.pen.height);
    m.setTransform(dpr, 0, 0, dpr, 0, 0);
    m.save();
    m.translate(x, y - up);
    m.rotate(a);
    m.scale(long, 1);
    trace(m, k);
    const g = m.createLinearGradient(0, -1.5 * k, 0, 1.5 * k);
    for (const [at, color] of METAL) g.addColorStop(at, color);
    m.fillStyle = g;
    m.fill();
    m.globalCompositeOperation = 'destination-in';
    const f = m.createLinearGradient(0, 0, 15 * k, 0);
    f.addColorStop(0, '#000');
    f.addColorStop(0.42, '#000c');
    f.addColorStop(1, '#0000');
    m.fillStyle = f;
    m.fillRect(-9, -9 * k, 30 * k, 18 * k);
    m.restore();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(this.pen, 0, 0);
  }
}
