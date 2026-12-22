/**
 * アンテナの向きを上から見た図。受け方（8 の字か丸）と、A・B・C 局と家電の雑音の来る向きを描く。
 * 押すかドラッグするか矢印キーで、アンテナの向きを 5° おきに選ぶ（0〜175°。8 の字は 180° で同じ形に戻る）
 */
import { fitCanvas } from '@lib/radio/canvas';
import { keys } from '@lib/radio/drag';
import { type AntLike, pattern } from './antenna';
import { font, type Palette, rgba } from './palette';
import type { Setup } from './setup';

/** 上の「北」の字の高さ [px] */
const NORTH = 12;
/** 刻み [度] */
const STEP = 5;
/** Shift と矢印・PageUp・PageDown で動かす角 [度] */
const BIG_DEG = 45;

/** 0〜180 未満に収める */
const half = (d: number): number => ((d % 180) + 180) % 180;

export class Dial {
  /** 向きを変えられない（無指向のアンテナ） */
  off = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    onDeg: (deg: number) => void,
    now: () => number,
  ) {
    canvas.addEventListener('pointerdown', (e) => {
      if (this.off || e.button) return;
      canvas.setPointerCapture(e.pointerId);
      const set = (ev: PointerEvent) => {
        const b = canvas.getBoundingClientRect(),
          a =
            (Math.atan2(ev.clientX - b.left - b.width / 2, -(ev.clientY - b.top - NORTH - (b.height - NORTH) / 2)) *
              180) /
            Math.PI;
        onDeg(half(Math.round(a / STEP) * STEP));
      };
      set(e);
      const up = () => {
        canvas.removeEventListener('pointermove', set);
        canvas.removeEventListener('pointerup', up);
        canvas.removeEventListener('pointercancel', up);
      };
      canvas.addEventListener('pointermove', set);
      canvas.addEventListener('pointerup', up);
      canvas.addEventListener('pointercancel', up);
    });
    keys(canvas, (n) => {
      if (this.off) return;
      if (!Number.isFinite(n)) onDeg(n > 0 ? 180 - STEP : 0);
      else onDeg(half(now() + (Math.abs(n) === 1 ? n * STEP : Math.sign(n) * BIG_DEG)));
    });
  }

  draw(st: Setup, ant: AntLike, pal: Palette): void {
    const { q, w, h } = fitCanvas(this.canvas),
      cx = w / 2,
      cy = NORTH + (h - NORTH) / 2,
      r = Math.min(w, h - NORTH) / 2 - 3,
      dir = (deg: number, rr: number): [number, number] => [
        cx + Math.sin((deg * Math.PI) / 180) * rr,
        cy - Math.cos((deg * Math.PI) / 180) * rr,
      ];
    q.clearRect(0, 0, w, h);
    q.fillStyle = pal.screen;
    q.beginPath();
    q.arc(cx, cy, r, 0, 6.3);
    q.fill();
    q.strokeStyle = pal.line2;
    q.lineWidth = 1;
    q.stroke();
    q.strokeStyle = pal.grid;
    q.beginPath();
    q.arc(cx, cy, r * 0.62, 0, 6.3);
    q.stroke();
    /* 「北」は円の上の外に置き、矢印と重ねない */
    q.font = font(pal.sans, 9, 700);
    q.fillStyle = pal.screenInk;
    q.textAlign = 'center';
    q.textBaseline = 'middle';
    q.fillText('北', cx, 6);
    /* 受け方（8 の字か丸） */
    q.beginPath();
    for (let a = 0; a <= 360; a += 4) {
      const [x, y] = dir(a, r * 0.78 * pattern(ant, a));
      if (a) q.lineTo(x, y);
      else q.moveTo(x, y);
    }
    q.closePath();
    q.fillStyle = rgba(pal.ch1, 0.22);
    q.fill();
    q.strokeStyle = pal.ch1;
    q.lineWidth = 1.3;
    q.stroke();
    if (!this.off) {
      const [ax, ay] = dir(st.antDeg, r * 0.36),
        [bx, by] = dir(st.antDeg + 180, r * 0.36);
      q.strokeStyle = pal.ink;
      q.lineWidth = 4;
      q.lineCap = 'round';
      q.beginPath();
      q.moveTo(ax, ay);
      q.lineTo(bx, by);
      q.stroke();
      q.lineCap = 'butt';
    }
    /* 来る向き（外から中心へ） */
    const arrow = (deg: number, col: string, lab: string) => {
      const [x1, y1] = dir(deg, r - 1),
        [x2, y2] = dir(deg, r * 0.6),
        ang = Math.atan2(y2 - y1, x2 - x1);
      q.strokeStyle = col;
      q.fillStyle = col;
      q.lineWidth = 2;
      q.beginPath();
      q.moveTo(x1, y1);
      q.lineTo(x2, y2);
      q.stroke();
      q.beginPath();
      q.moveTo(x2, y2);
      q.lineTo(x2 - 6 * Math.cos(ang - 0.5), y2 - 6 * Math.sin(ang - 0.5));
      q.lineTo(x2 - 6 * Math.cos(ang + 0.5), y2 - 6 * Math.sin(ang + 0.5));
      q.fill();
      const [lx, ly] = dir(deg + (lab.length > 1 ? 20 : 14), r * 0.78);
      q.font = font(pal.sans, 9, 700);
      const tw = q.measureText(lab).width;
      q.fillStyle = rgba(pal.screen, 0.85);
      q.fillRect(lx - tw / 2 - 2, ly - 6, tw + 4, 12);
      q.fillStyle = col;
      q.fillText(lab, lx, ly);
    };
    arrow(st.deg, pal.ch2, 'A');
    if (st.b.on) arrow(st.b.deg, pal.accent, 'B');
    if (st.c.on) arrow(st.c.deg, pal.accent, 'C');
    if (st.buzz) arrow(st.buzzDeg, pal.ink2, '家電');
  }
}
