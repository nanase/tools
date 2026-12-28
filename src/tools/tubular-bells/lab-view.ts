/** 「1 本の管」の図。左に吊した管とハンマー、右に部分音ごとの形・高さ・強さ・余韻を描く */
import { fitContext } from '@lib/gfx/canvas';
import { isCore } from './chimes';
import { barOf, brass, peak, SHOWN } from './shapes';
import { type Hammer, level, type Partial } from './tone';
import { at, nodes, type Tube } from './tube';

/** ドラッグで変えるもの: 長さ・吊す位置・叩く位置 */
export type Grip = 'len' | 'hang' | 'hit';
export interface LabState {
  tube: Tube;
  /** 今の設定で叩いたときの部分音 */
  ps: readonly Partial[];
  /** 叩く位置と吊す位置（上端からの割合） */
  s: number;
  hang: number;
  ham: Hammer;
  /** 鳴っている音と、叩いてからの時間 [s] */
  ring: { ps: readonly Partial[]; age: number } | null;
  /** ハンマーを引いた量（0〜1） */
  back: number;
  grip: Grip | null;
  /** 動きを減らす設定 */
  still: boolean;
}
/** いつも暗い背景の上に描くので、色は site.css の --vf-* と同じ値にする */
const Y = '#f2c230',
  B = '#52c4dd',
  INK = '#e6e8e4',
  SUB = '#aab3b8',
  BRASS = '#f0d08a',
  DEEP = '#0b0d10';
/** 管の上端の高さ [px] と、図に収める最も長い管 [m] */
const TOP = 92,
  LONGEST = 1.66;
/** 上端の近くでは、ハンマーを斜め上からふたの角へ当てる。その範囲（管の長さに対する割合）と角度 */
const SLANT = { to: 0.05, a: (24 * Math.PI) / 180 };
/** 管の中心から、叩く位置を指でドラッグできる右端まで [px]。ハンマーとつまみが入る */
const REACH = { small: 60, wide: 140 };

export class LabView {
  private w = 1;
  private h = 1;
  private len = 1;
  constructor(private readonly cv: HTMLCanvasElement) {}
  private get small(): boolean {
    return this.w < 620;
  }
  /** 管の中心の横の位置と、柱の位置 */
  private get x(): number {
    return this.small ? 62 : 178;
  }
  private get post(): number {
    return this.small ? 14 : 62;
  }
  /** 1 m の長さ [px] */
  private get scale(): number {
    return (this.h - TOP - 74) / LONGEST;
  }
  /** 上端からの割合 q の高さ [px] */
  private y(q: number): number {
    return TOP + q * this.len * this.scale;
  }
  /** 高さ y の、上端からの割合 [%] と、上端から測った長さ [cm] */
  percentAt(y: number): number {
    return ((y - TOP) / (this.y(1) - TOP)) * 100;
  }
  cmAt(y: number): number {
    return ((y - TOP) / this.scale) * 100;
  }
  /** 管の下端の高さ [px] */
  get end(): number {
    return this.y(1);
  }
  /** 図の点が指す、ドラッグできるもの */
  gripAt(x: number, y: number, hang: number): Grip | null {
    if (Math.hypot(x - this.x, y - this.end - 17) < 24) return 'len';
    if (Math.hypot(x - this.post, y - this.y(hang)) < 26) return 'hang';
    return y > TOP - 14 && y < this.end + 6 && x > this.x - 22 ? 'hit' : null;
  }
  /** 指でドラッグできる範囲か。部分音の図の上では、画面のスクロールを優先する */
  holds(x: number, y: number, hang: number): boolean {
    const g = this.gripAt(x, y, hang);
    return g === 'hit' ? x < this.x + (this.small ? REACH.small : REACH.wide) : g !== null;
  }
  draw(st: LabState, dpr: number): void {
    const w = this.cv.clientWidth,
      h = this.cv.clientHeight,
      c = fitContext(this.cv, w, h, dpr);
    if (!c || !w) return;
    this.w = w;
    this.h = h;
    this.len = st.tube.L;
    const bg = c.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#171c21');
    bg.addColorStop(1, DEEP);
    c.fillStyle = bg;
    c.fillRect(0, 0, w, h);
    c.lineCap = c.lineJoin = 'round';
    for (const [i, k] of SHOWN.entries()) this.column(c, st, k, i);
    this.labels(c);
    this.guides(c, st);
    this.holder(c, st);
    this.pipe(c, st);
    this.hammer(c, st);
    this.grips(c, st);
  }
  private font(c: CanvasRenderingContext2D, px: number, bold = 600): void {
    c.font = `${bold} ${px}px system-ui,"Hiragino Sans","Noto Sans JP",sans-serif`;
  }
  /** 部分音 k の列。上から番号・高さ・強さのバー・形・余韻 */
  private column(c: CanvasRenderingContext2D, st: LabState, k: number, i: number): void {
    const sm = this.small,
      x0 = sm ? 118 : 330,
      cw = (this.w - x0 - (sm ? 6 : 24)) / SHOWN.length,
      x = x0 + (i + 0.5) * cw,
      m = st.tube.modes[k],
      color = isCore(k) ? Y : INK,
      full = barOf(level(st.ps[k], 0)),
      now = st.ring ? barOf(level(st.ring.ps[k], st.ring.age)) : 0;
    if (isCore(k)) {
      c.fillStyle = 'rgba(242,194,48,.055)';
      c.fillRect(x - cw / 2, 0, cw, this.h);
    }
    const a = Math.min(cw * 0.42, 46) / peak(m),
      swing = st.ring && !st.still ? Math.cos(st.ring.age * (4 + k * 3.1)) * (0.25 + 0.75 * now) : 1,
      curve = (s: number, back = false): void => {
        for (let q = 0; q <= 64; q++) {
          const u = (back ? 64 - q : q) / 64;
          c.lineTo(x + Math.abs(at(m.w, u)) * a * s, this.y(u));
        }
      };
    c.beginPath();
    curve(1);
    curve(-1, true);
    c.closePath();
    c.fillStyle = c.strokeStyle = color;
    c.globalAlpha = 0.06 + 0.1 * full + 0.34 * now;
    c.fill();
    c.globalAlpha = 0.25 + 0.4 * full;
    c.lineWidth = 1;
    c.stroke();
    c.save();
    c.globalAlpha = 0.3 + 0.7 * Math.max(now, full * 0.6);
    c.lineWidth = sm ? 2.5 : 3.5;
    c.shadowColor = color;
    c.shadowBlur = 18 * now;
    c.beginPath();
    for (let q = 0; q <= 64; q++) c.lineTo(x + at(m.w, q / 64) * a * swing, this.y(q / 64));
    c.stroke();
    c.restore();
    c.globalAlpha = 1;
    c.fillStyle = '#0d1013';
    c.lineWidth = 1.4;
    for (const n of nodes(m.w)) {
      c.beginPath();
      c.arc(x, this.y(n), sm ? 2.4 : 3.4, 0, 7);
      c.fill();
      c.stroke();
    }
    c.textAlign = 'center';
    this.font(c, sm ? 14 : 17, 700);
    c.fillStyle = color;
    c.fillText(String(k + 1), x, 25);
    this.font(c, sm ? 11 : 13, 500);
    c.fillStyle = SUB;
    c.fillText(m.f.toFixed(0) + (sm ? '' : ' Hz'), x, sm ? 41 : 45);
    const bw = cw - (sm ? 8 : 26);
    c.fillStyle = '#2b3238';
    c.fillRect(x - bw / 2, 54, bw, 6);
    c.fillStyle = color;
    c.globalAlpha = 0.35;
    c.fillRect(x - bw / 2, 54, bw * full, 6);
    c.globalAlpha = 1;
    c.fillRect(x - bw / 2, 54, bw * now, 6);
    this.font(c, sm ? 11 : 13);
    c.fillStyle = INK;
    c.fillText(st.ps[k].t60.toFixed(st.ps[k].t60 < 9.95 ? 1 : 0), x, this.h - 14);
  }
  private labels(c: CanvasRenderingContext2D): void {
    const sm = this.small,
      x = sm ? 8 : 18;
    c.textAlign = 'left';
    c.fillStyle = SUB;
    this.font(c, sm ? 11 : 13);
    c.fillText('部分音', x, 25);
    c.fillText(sm ? '高さ [Hz]' : '高さ', x, sm ? 41 : 45);
    c.fillText('強さ', x, 62);
    c.fillText('余韻 [秒]', x, this.h - 14);
  }
  /** 吊す位置と叩く位置を、部分音の列まで延ばす破線 */
  private guides(c: CanvasRenderingContext2D, st: LabState): void {
    const right = this.w - (this.small ? 4 : 18);
    c.save();
    c.setLineDash([5, 5]);
    c.lineWidth = 1.5;
    c.globalAlpha = 0.75;
    for (const [q, from, color] of [
      [st.hang, 18, B],
      [st.s, 44, Y],
    ] as const) {
      c.strokeStyle = color;
      c.beginPath();
      c.moveTo(this.x + from, this.y(q));
      c.lineTo(right, this.y(q));
      c.stroke();
    }
    c.restore();
  }
  /** 管を吊す柱と腕 */
  private holder(c: CanvasRenderingContext2D, { hang }: LabState): void {
    const { x, post } = this,
      sm = this.small,
      y = this.y(hang) - 3,
      r = sm ? 9 : 14,
      g = c.createLinearGradient(post - 5, 0, post + 5, 0);
    g.addColorStop(0, '#3d454b');
    g.addColorStop(0.35, '#cfd6da');
    g.addColorStop(1, '#30373c');
    c.fillStyle = g;
    c.fillRect(post - 5, TOP - 18, 10, this.h - TOP - 22);
    c.strokeStyle = '#7d888f';
    c.lineWidth = 6;
    c.beginPath();
    c.moveTo(post, y);
    c.lineTo(x + r + (sm ? 9 : 15), y);
    c.stroke();
    c.fillStyle = '#d5dcdf';
    for (const e of [-1, 1]) {
      c.beginPath();
      c.arc(x + e * (r + (sm ? 8 : 14)), y - 1, sm ? 2.5 : 3.5, 0, 7);
      c.fill();
    }
  }
  private pipe(c: CanvasRenderingContext2D, st: LabState): void {
    const { x } = this,
      sm = this.small,
      r = sm ? 9 : 14,
      y0 = TOP,
      y1 = this.end,
      yh = this.y(st.hang),
      hole = (y: number): void => {
        c.fillStyle = '#1c1206';
        c.beginPath();
        c.ellipse(x, y, r, r * 0.26, 0, 0, 7);
        c.fill();
      };
    c.save();
    if (st.ring && !st.still) c.translate(1.6 * Math.sin(st.ring.age * 9) * Math.exp(-st.ring.age * 1.6), 0);
    c.fillStyle = brass(c, x - r, x + r);
    c.fillRect(x - r, y0, r * 2, y1 - y0);
    hole(y1);
    if (st.tube.cap) {
      c.fillStyle = brass(c, x - r - 2, x + r + 2);
      c.beginPath();
      c.roundRect(x - r - 2, y0 - 5, r * 2 + 4, 14, 2);
      c.fill();
      c.strokeStyle = 'rgba(30,16,0,.6)';
      c.lineWidth = 1;
      c.stroke();
    } else hole(y0);
    /* 穴に通したひも */
    for (const e of [-1, 1]) {
      c.fillStyle = '#140c03';
      c.beginPath();
      c.arc(x + e * r * 0.45, yh, 2.3, 0, 7);
      c.fill();
      c.strokeStyle = '#efe0ba';
      c.lineWidth = sm ? 1.8 : 2.4;
      c.beginPath();
      c.moveTo(x + e * (r + (sm ? 8 : 14)), yh - 5);
      c.quadraticCurveTo(x + e * (r + 2), yh + 1, x + e * r * 0.45, yh);
      c.stroke();
    }
    c.restore();
  }
  private hammer(c: CanvasRenderingContext2D, st: LabState): void {
    const sm = this.small,
      r = sm ? 9 : 14,
      D = sm ? 21 : 35,
      L = D * 1.7,
      /* 上端では斜め上から面の下寄りを当て、下へ行くほど水平にして面の中央を当てる */
      k = 1 - Math.min(1, st.s / SLANT.to),
      tilt = SLANT.a * k * k * (3 - 2 * k),
      low = (D / 2) * 0.35 * k,
      edge = st.tube.cap && st.s * st.tube.L * this.scale < 9 ? r + 2.5 : r + 0.5,
      arm = sm ? 62 : 150;
    c.save();
    c.translate(this.x + edge - low * Math.sin(tilt), this.y(st.s) - 4 * k - low * Math.cos(tilt));
    c.rotate(-tilt);
    /* 手首を中心に引く */
    c.translate(L / 2, arm);
    c.rotate((sm ? 0.12 : 0.2) * st.back);
    c.translate(-L / 2, -arm);
    this.stick(c, D, L, arm);
    this.head(c, D, L, st.ham);
    c.restore();
  }
  /** 頭の中央から直角に出る柄。先へ行くほど太い */
  private stick(c: CanvasRenderingContext2D, D: number, L: number, arm: number): void {
    const x = L / 2,
      y = D / 2,
      thin = D * 0.18,
      thick = D * 0.27,
      end = arm + D * 0.7,
      wood = c.createLinearGradient(x - thick, 0, x + thick, 0);
    wood.addColorStop(0, '#8a5f33');
    wood.addColorStop(0.35, '#d9a86a');
    wood.addColorStop(1, '#6d4724');
    c.fillStyle = wood;
    c.strokeStyle = 'rgba(0,0,0,.55)';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(x - thin, y - 1);
    c.bezierCurveTo(x - thin, y + D * 0.8, x - thick, y + D * 0.8, x - thick, y + D * 1.7);
    c.lineTo(x - thick, end);
    c.quadraticCurveTo(x, end + thick * 1.2, x + thick, end);
    c.lineTo(x + thick, y + D * 1.7);
    c.bezierCurveTo(x + thick, y + D * 0.8, x + thin, y + D * 0.8, x + thin, y - 1);
    c.closePath();
    c.fill();
    c.stroke();
  }
  private head(c: CanvasRenderingContext2D, D: number, L: number, { color }: Hammer): void {
    const tone = (q: number): string => `rgb(${color.map((v) => Math.round(255 * Math.min(1, v * q))).join()})`,
      g = c.createLinearGradient(0, -D / 2, 0, D / 2);
    g.addColorStop(0, tone(0.95));
    g.addColorStop(0.3, tone(1.6));
    g.addColorStop(1, tone(0.65));
    c.fillStyle = g;
    c.beginPath();
    c.roundRect(0, -D / 2, L, D, D * 0.1);
    c.fill();
    c.stroke();
    c.fillStyle = 'rgba(0,0,0,.4)';
    c.fillRect(D * 0.3, -D / 2, D * 0.12, D);
  }
  /** ドラッグするつまみと、その名前 */
  private grips(c: CanvasRenderingContext2D, st: LabState): void {
    const sm = this.small,
      { x, post, end } = this,
      yh = this.y(st.hang),
      ys = this.y(st.s),
      knob = (kx: number, ky: number, color: string, on: boolean): void => {
        c.fillStyle = color;
        c.beginPath();
        c.arc(kx, ky, on ? 13 : 11, 0, 7);
        c.fill();
        c.strokeStyle = DEEP;
        c.lineWidth = 2;
        for (const e of [-1, 1]) {
          c.beginPath();
          c.moveTo(kx - 4, ky + e * 2.5);
          c.lineTo(kx, ky + e * 6.5);
          c.lineTo(kx + 4, ky + e * 2.5);
          c.stroke();
        }
      };
    knob(post, yh, B, st.grip === 'hang');
    if (!sm) knob(x + 118, ys, Y, st.grip === 'hit');
    knob(x, end + 17, BRASS, st.grip === 'len');
    c.textAlign = sm ? 'center' : 'left';
    this.font(c, sm ? 12 : 14, 700);
    c.fillStyle = BRASS;
    c.fillText(`${(this.len * 100).toFixed(1)} cm`, sm ? x : x + 22, sm ? end + 45 : end + 22);
    if (sm) return;
    c.textAlign = 'center';
    this.font(c, 12);
    c.fillStyle = B;
    c.fillText('吊す位置', post + 46, yh + 22);
    c.fillStyle = Y;
    c.fillText('叩く位置', x + 118, ys + 28);
  }
}
