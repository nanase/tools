/** 円筒 1 周を開いた小さな図。演奏の位置を示し、押した位置から演奏する */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { clamp } from '@lib/num/clamp';
import { frac, type Machine } from './machine';
import { COUNT, type Work } from './work';

const TAU = Math.PI * 2;
export class Overview {
  constructor(
    private readonly cv: HTMLCanvasElement,
    private readonly m: Machine,
    /** 位置 [周]（0〜1）へ移す */
    seek: (u: number) => void,
  ) {
    const to = (e: PointerEvent): void => {
      const r = cv.getBoundingClientRect();
      seek(clamp((e.clientX - r.left) / r.width, 0, 0.999));
    };
    cv.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      cv.setPointerCapture(e.pointerId);
      to(e);
    });
    cv.addEventListener('pointermove', (e) => {
      if (cv.hasPointerCapture(e.pointerId)) to(e);
    });
    cv.addEventListener('keydown', (e) => {
      const step: Partial<Record<string, number>> = {
          ArrowRight: 0.02,
          ArrowUp: 0.02,
          ArrowLeft: -0.02,
          ArrowDown: -0.02,
        },
        now = frac(m.u),
        at = e.key === 'Home' ? 0 : e.key === 'End' ? 0.999 : now + (step[e.key] ?? Number.NaN);
      if (Number.isNaN(at)) return;
      e.preventDefault();
      seek(clamp(at, 0, 0.999));
    });
  }
  /** seen は、編集の図に見えている範囲 [左端, 幅]（編集していなければ null） */
  draw(work: Work, seen: readonly [number, number] | null): void {
    const { cv, m } = this,
      w = cv.clientWidth,
      h = cv.clientHeight,
      g = w && h ? fitContext(cv, w, h, pixelRatio(2)) : null;
    if (!g) return;
    const brass = g.createLinearGradient(0, 0, 0, h),
      now = frac(m.u),
      Y = (k: number): number => h - ((k + 0.7) / (COUNT + 0.4)) * h;
    brass.addColorStop(0, '#c99a4b');
    brass.addColorStop(0.25, '#e3bd74');
    brass.addColorStop(0.6, '#c4944a');
    brass.addColorStop(1, '#8f6528');
    g.fillStyle = brass;
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgb(60 36 6/.16)';
    for (let k = 0; k < COUNT; k++) g.fillRect(0, Y(k), w, 1);
    if (seen) {
      const [x, l] = [seen[0] * w, Math.min(1, seen[1]) * w];
      g.fillStyle = 'rgb(255 250 225/.34)';
      g.fillRect(x, 0, l, h);
      g.strokeStyle = 'rgb(40 24 4/.7)';
      g.lineWidth = 1.5;
      g.strokeRect(x + 0.75, 0.75, l - 1.5, h - 1.5);
    } else {
      g.fillStyle = 'rgb(50 30 6/.2)';
      g.fillRect(0, 0, now * w, h);
    }
    const dot = (x: number, y: number, r: number, c: string): void => {
      g.fillStyle = c;
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
    };
    for (const p of work.pins) {
      const x = p.u * w,
        y = Y(p.k) + 0.5,
        lit = p.u <= now && now - p.u < 0.12 && m.teeth[p.k].lit > 0.05;
      dot(x + 0.8, y + 1.2, 2.5, 'rgb(50 28 4/.55)');
      dot(x, y, lit ? 3.6 : 2.2, m.bad.has(p) ? '#c22a3c' : lit ? '#fff8dc' : '#f1f3f6');
    }
    g.fillStyle = '#1d1206';
    g.fillRect(now * w - 1, 0, 2, h);
  }
}
