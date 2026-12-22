/**
 * 「時刻」のグラフ。受信する人の所に届く A 局の電波と雑音の強さを 24 時間ぶん描き、押すかドラッグすると時刻を選ぶ。
 * 数は time-line.ts が求める
 */
import { clamp } from '@lib/num/clamp';
import { type Ctx, fitCanvas } from '@lib/radio/canvas';
import { drag, keys } from '@lib/radio/drag';
import { font, type Palette, rgba } from './palette';
import type { TimeLine } from './time-line';

/** 左右の余白 [px]。右は線の名前を置く */
const LEFT = 26,
  RIGHT = 66;
/** 縦の範囲 [dBµV/m] と上下の余白 [px] */
const LO = -10,
  HI = 100,
  PAD_T = 14,
  PAD_B = 14;
/** 矢印キーで動かす時刻 [時]。Shift と矢印・PageUp・PageDown は 1 時間、Home・End は端 */
const KEY_HOUR = 0.25,
  KEY_BIG_HOURS = 1;
/** 線の名前を上下にずらすときの間 [px] */
const TAG_GAP = 10;

export interface TimeView {
  hour: number;
  /** B 局を出している */
  b: boolean;
}

export class TimeChart {
  constructor(
    private readonly canvas: HTMLCanvasElement,
    /** 時刻を選んだ（時刻 [時]。0〜24 未満） */
    onHour: (h: number, by: 'set' | 'step') => void,
  ) {
    const hourAt = (cx: number) => {
      const r = canvas.getBoundingClientRect();
      return clamp(Math.round(((cx - r.left - LEFT) / (r.width - LEFT - RIGHT)) * 24 * 4) / 4, 0, 24) % 24;
    };
    /* 指では横に動かすか、その場で離したときだけ時刻を変える（縦のスクロールで変えない。FM の図と同じ） */
    drag(canvas, { jump: true, begin: () => 0, move: (e) => onHour(hourAt(e.clientX), 'set') });
    keys(canvas, (n) => {
      if (!Number.isFinite(n)) onHour(n > 0 ? 24 - KEY_HOUR : 0, 'set');
      else onHour(Math.abs(n) === 1 ? n * KEY_HOUR : Math.sign(n) * KEY_BIG_HOURS, 'step');
    });
  }

  draw(c: TimeLine, v: TimeView, pal: Palette): void {
    const { q, w, h } = fitCanvas(this.canvas),
      X = (hh: number) => LEFT + ((w - LEFT - RIGHT) * hh) / 24,
      Y = (x: number) => PAD_T + (h - PAD_T - PAD_B) * (1 - (clamp(x, LO, HI) - LO) / (HI - LO));
    q.clearRect(0, 0, w, h);
    /* 昼（D 層の吸収が強い間）を薄く塗る */
    for (let i = 0; i < c.day.length - 1; i++) {
      q.fillStyle = rgba(pal.dark ? '#7fb0c8' : '#e0b040', 0.06 + 0.22 * c.day[i]);
      q.fillRect(X(i / 2), PAD_T, X((i + 1) / 2) - X(i / 2) + 0.5, h - PAD_T - PAD_B);
    }
    /* 縦軸 [dBµV/m]。単位は上の余白に置く */
    q.font = font(pal.mono, 9, 500);
    q.textAlign = 'right';
    q.textBaseline = 'middle';
    for (const y of [80, 40, 0]) {
      q.fillStyle = pal.grid;
      q.fillRect(X(0), Y(y), X(24) - X(0), 1);
      q.fillStyle = pal.screenInk;
      q.fillText(String(y), LEFT - 4, Y(y));
    }
    q.strokeStyle = pal.grid;
    q.lineWidth = 1;
    for (let hh = 0; hh <= 24; hh += 3) {
      q.beginPath();
      q.moveTo(X(hh) + 0.5, PAD_T);
      q.lineTo(X(hh) + 0.5, h - PAD_B);
      q.stroke();
    }
    q.font = font(pal.mono, 9.5, 500);
    q.fillStyle = pal.screenInk;
    q.textAlign = 'center';
    q.textBaseline = 'alphabetic';
    for (let hh = 0; hh <= 24; hh += w < 400 ? 6 : 3)
      q.fillText(hh === 24 ? '24 時' : String(hh), hh === 24 ? X(hh) - 10 : hh === 0 ? X(hh) + 3 : X(hh), h - 3);
    const line = (arr: readonly (number | null)[], col: string, dash: number[], lw: number) => {
      q.strokeStyle = col;
      q.lineWidth = lw;
      q.setLineDash(dash);
      q.beginPath();
      arr.forEach((y, i) => {
        if (y === null) return;
        const x = X((i * 24) / (arr.length - 1));
        if (i) q.lineTo(x, Y(y));
        else q.moveTo(x, Y(y));
      });
      q.stroke();
      q.setLineDash([]);
    };
    line(c.nz, pal.ink3, [1.5, 2.5], 1.3);
    /* 地上波は時刻で変わらないので水平の破線、空間波は実線（景色と同じ線の種類） */
    q.strokeStyle = pal.ch2;
    q.lineWidth = 1.8;
    q.setLineDash([6, 3.5]);
    q.beginPath();
    q.moveTo(X(0), Y(c.gA));
    q.lineTo(X(24), Y(c.gA));
    q.stroke();
    q.setLineDash([]);
    if (v.b) line(c.b, pal.accent, [], 1.4);
    line(c.a, pal.ch2, [], 2);
    this.tags(q, c, v, pal, X(24), Y, h);
    q.font = font(pal.mono, 9, 500);
    q.textAlign = 'left';
    q.textBaseline = 'top';
    q.fillStyle = pal.screenInk;
    q.fillText('dBµV/m', 4, 2);
    /* 今の時刻 */
    const x = X(v.hour);
    q.fillStyle = pal.ink;
    q.fillRect(x - 0.75, PAD_T - 2, 1.5, h - PAD_T - PAD_B + 2);
    q.beginPath();
    q.moveTo(x - 5, PAD_T - 9);
    q.lineTo(x + 5, PAD_T - 9);
    q.lineTo(x, PAD_T - 2);
    q.fill();
  }

  /** 線の右端に、線の見本（色と線の種類）を付けた名前を添える。重なるときは上下にずらし、線の端から細い引き出し線でつなぐ */
  private tags(q: Ctx, c: TimeLine, v: TimeView, pal: Palette, xe: number, Y: (x: number) => number, h: number): void {
    const last = <T>(a: readonly T[]) => a[a.length - 1],
      tags: { y: number; y0: number; text: string; col: string; dash: number[] }[] = [
        { y: Y(last(c.a)), y0: 0, text: '空間波', col: pal.ch2, dash: [] },
        { y: Y(c.gA), y0: 0, text: '地上波', col: pal.ch2, dash: [4, 2.5] },
        { y: Y(last(c.nz)), y0: 0, text: '雑音', col: pal.ink2, dash: [1.5, 2] },
      ];
    const lb = last(c.b);
    if (v.b && lb !== null) tags.push({ y: Y(lb), y0: 0, text: 'B 局', col: pal.accent, dash: [] });
    for (const t of tags) t.y0 = t.y;
    tags.sort((a, b) => a.y - b.y);
    const top = PAD_T + 4,
      bot = h - PAD_B;
    for (let i = 0; i < tags.length; i++) tags[i].y = Math.max(tags[i].y, i ? tags[i - 1].y + TAG_GAP : top);
    for (let i = tags.length - 1; i >= 0; i--)
      tags[i].y = Math.min(tags[i].y, i < tags.length - 1 ? tags[i + 1].y - TAG_GAP : bot);
    const xs = xe + 6;
    q.font = font(pal.sans, 9.5, 700);
    q.textAlign = 'left';
    q.textBaseline = 'middle';
    for (const t of tags) {
      q.strokeStyle = t.col;
      q.lineWidth = 0.8;
      q.globalAlpha = 0.6;
      q.setLineDash([]);
      q.beginPath();
      q.moveTo(xe, t.y0);
      q.lineTo(xs, t.y);
      q.stroke();
      q.globalAlpha = 1;
      q.lineWidth = t.text === '雑音' ? 1.3 : 1.8;
      q.setLineDash(t.dash);
      q.beginPath();
      q.moveTo(xs, t.y);
      q.lineTo(xs + 11, t.y);
      q.stroke();
      q.setLineDash([]);
      q.fillStyle = t.col;
      q.fillText(t.text, xs + 14, t.y);
    }
  }
}
