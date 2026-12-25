/** 映像の横のグラフ。音の高さごとの大きさ（周波数特性）と、電流・コーンの動きの記録 */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { clamp } from '@lib/num/clamp';
import { BOXES, type Box, level } from './model';

/** 横は音の高さ [Hz]（対数）、縦は大きさ [dB] */
const F0 = 20,
  F1 = 1000,
  LOW = -30,
  HIGH = 9,
  PAD = { l: 34, r: 10, t: 10, b: 24 },
  DOTS = 180;
export const COLOR = { current: '#ffd75e', cone: '#fff', main: '#f2c230', at: '#ff8a4c' } as const;

const memo = new Map<Box, number[]>();
/** 箱の特性。高さを対数で等分した点の大きさ [dB] */
function points(b: Box): number[] {
  let a = memo.get(b);
  if (!a) {
    a = Array.from({ length: DOTS }, (_, i) => level(b, F0 * (F1 / F0) ** (i / (DOTS - 1))));
    memo.set(b, a);
  }
  return a;
}
/** 薄く重ねるほかの箱。2 ウェイの低音はバスレフ型と同じなので、重なる線は出さない */
const others = (main: Box): Box[] =>
  BOXES.filter((b) => b !== main && b.id !== 'twoway' && !(main.id === 'twoway' && b.id === 'reflex'));

/** 鳴っている音のスペクトル。db の i 番目が i × hz [Hz] */
export interface Live {
  db: Float32Array;
  hz: number;
}
/** hz は印を付ける高さ。live があれば、鳴っている音を下に塗る */
export function drawCurve(cv: HTMLCanvasElement, main: Box, hz: number | null, live: Live | null, sans: string): void {
  const w = cv.clientWidth,
    h = cv.clientHeight,
    g = w && h ? fitContext(cv, w, h, pixelRatio(2)) : null;
  if (!g) return;
  const span = w - PAD.l - PAD.r,
    X = (f: number): number => PAD.l + (span * Math.log(f / F0)) / Math.log(F1 / F0),
    Y = (d: number): number => PAD.t + ((h - PAD.t - PAD.b) * (HIGH - d)) / (HIGH - LOW),
    rule = (x0: number, y0: number, x1: number, y1: number, a: number): void => {
      g.strokeStyle = `rgb(255 255 255/${a})`;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
    };
  g.clearRect(0, 0, w, h);
  g.font = `500 11px ${sans}`;
  g.lineWidth = 1;
  g.fillStyle = '#aab3b8';
  g.textBaseline = 'middle';
  g.textAlign = 'right';
  for (let d = 0; d >= LOW; d -= 10) {
    rule(PAD.l, Y(d), w - PAD.r, Y(d), d ? 0.1 : 0.3);
    g.fillText(d ? `−${-d}` : '0 dB', PAD.l - 5, Y(d));
  }
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  for (const f of [20, 50, 100, 200, 500, 1000]) {
    rule(X(f), PAD.t, X(f), h - PAD.b, 0.1);
    g.fillText(
      f === F0 ? `${f} Hz` : f < 1000 ? String(f) : `${f / 1000}k`,
      Math.min(w - PAD.r - 6, X(f)),
      h - PAD.b + 15,
    );
  }
  g.save();
  g.beginPath();
  g.rect(PAD.l, PAD.t, span, h - PAD.t - PAD.b);
  g.clip();
  if (live) {
    g.beginPath();
    for (let x = PAD.l; x <= w - PAD.r; x += 2) {
      const f = F0 * (F1 / F0) ** ((x - PAD.l) / span);
      /* 右下がりになりがちな曲のスペクトルを、1 オクターブに 3.5 dB ずつ持ち上げて見せる */
      g.lineTo(x, Y(around(live, f) + 26 + 3.5 * Math.log2(f / 100)));
    }
    g.lineTo(w - PAD.r, h);
    g.lineTo(PAD.l, h);
    g.fillStyle = 'rgb(250 160 80/.28)';
    g.fill();
  }
  const line = (b: Box, color: string, width: number): void => {
    g.beginPath();
    for (const [i, d] of points(b).entries()) g.lineTo(PAD.l + (span * i) / (DOTS - 1), Y(d));
    g.strokeStyle = color;
    g.lineWidth = width;
    g.stroke();
  };
  g.lineJoin = 'round';
  for (const b of others(main)) line(b, 'rgb(200 210 220/.28)', 1.2);
  line(main, COLOR.main, 2.6);
  g.restore();
  if (hz === null || hz < F0 || hz > F1) return;
  const d = level(main, hz),
    x = X(hz);
  g.lineWidth = 1;
  g.setLineDash([3, 3]);
  rule(x, PAD.t, x, h - PAD.b, 0.55);
  g.setLineDash([]);
  if (d < LOW) return;
  g.fillStyle = COLOR.at;
  g.strokeStyle = '#0a0d10';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(x, Y(d), 5.5, 0, 7);
  g.fill();
  g.stroke();
}
/** 高さ f の前後 3 % の中でいちばん大きな値 [dB] */
function around({ db, hz }: Live, f: number): number {
  const lo = f / 1.03 / hz,
    hi = (f * 1.03) / hz,
    at = (q: number): number => {
      const i = Math.floor(q),
        t = (1 - Math.cos((q - i) * Math.PI)) / 2,
        v = (k: number): number => Math.max(-160, db[k] ?? -160);
      return v(i) * (1 - t) + v(i + 1) * t;
    };
  let d = Math.max(at(lo), at(hi));
  for (let i = Math.ceil(lo); i < hi; i++) d = Math.max(d, db[i] ?? -160);
  return d;
}

/** 記録する点の数と、1 秒あたりの点の数 */
const LOG = 420;
export const RATE = 90;
export const LOG_SPAN = LOG / RATE;
/** 電流とコーンの位置の記録。どちらも −1〜1 */
export class Trace {
  private readonly current = new Float32Array(LOG);
  private readonly cone = new Float32Array(LOG);
  private head = 0;
  /** 初めを、同じ動きが前から続いていた形で埋める。at は u 秒前の [電流, コーン]。なければ 0 */
  fill(at?: (u: number) => readonly [number, number]): void {
    this.head = 0;
    for (let i = 0; i < LOG; i++) this.put(...(at?.((LOG - i) / RATE) ?? [0, 0]));
  }
  put(current: number, cone: number): void {
    this.current[this.head] = clamp(current, -1, 1);
    this.cone[this.head] = clamp(cone, -0.97, 0.97);
    this.head = (this.head + 1) % LOG;
  }
  draw(cv: HTMLCanvasElement): void {
    const w = cv.clientWidth,
      h = cv.clientHeight,
      g = w && h ? fitContext(cv, w, h, pixelRatio(2)) : null;
    if (!g) return;
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgb(255 255 255/.25)';
    g.fillRect(0, h / 2, w, 1);
    g.lineJoin = 'round';
    for (const [a, color, width] of [
      [this.current, COLOR.current, 2],
      [this.cone, COLOR.cone, 2.8],
    ] as const) {
      g.beginPath();
      for (let i = 0; i < LOG; i++) g.lineTo((i / (LOG - 1)) * w, h / 2 - a[(this.head + i) % LOG] * (h / 2 - 8));
      g.strokeStyle = color;
      g.lineWidth = width;
      g.stroke();
    }
  }
}
