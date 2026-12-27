/** 下の図: 曲は音ごとの行に並べ、手回しサイレンと霧笛は音の高さの変わり方を描く */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { clamp } from '@lib/num/clamp';
import { cssVars } from '@lib/ui/theme';
import type { Machine } from './machine';
import { TONES } from './spec';

/** 左の見出しの幅。狭い画面では、穴の数 × 回転数を数字だけで書く */
const leftOf = (w: number): number => (w > 640 ? 196 : 106);
/** 高さの記録の長さ [s] */
const SPAN = 14;
export class Roll {
  private hist: [t: number, f: number, on: number][] = [];
  private t = 0;
  private kind = '';
  constructor(
    private readonly cv: HTMLCanvasElement,
    private readonly c: Machine,
    on: {
      /** 音を選び、離すまで鳴らす */
      press: (i: number) => void;
      release: () => void;
      pick: (i: number) => void;
      /** 曲の位置を移る。play なら、止まっていれば演奏を始める */
      seek: (beat: number, play: boolean) => void;
    },
  ) {
    /** 指で押した位置。ページのスクロールと区別するため、離すまで曲の位置を移さない */
    let tap: { id: number; x: number; y: number } | null = null;
    const seek = (x: number, w: number): void => on.seek(((x - leftOf(w)) / (w - leftOf(w))) * c.song.len, true);
    cv.addEventListener('pointerdown', (e) => {
      if (c.kind !== 'music' || e.button) return;
      const r = cv.getBoundingClientRect(),
        x = e.clientX - r.left,
        left = leftOf(r.width),
        i = clamp(TONES.length - 1 - Math.floor(((e.clientY - r.top) / r.height) * TONES.length), 0, TONES.length - 1);
      if (x < left) {
        cv.setPointerCapture(e.pointerId);
        on.press(i);
      } else if (e.pointerType === 'mouse') seek(x, r.width);
      else tap = { id: e.pointerId, x: e.clientX, y: e.clientY };
    });
    cv.addEventListener('pointerup', (e) => {
      const t = tap;
      tap = null;
      if (t?.id !== e.pointerId || c.kind !== 'music' || Math.hypot(e.clientX - t.x, e.clientY - t.y) > 10) return;
      const r = cv.getBoundingClientRect();
      seek(t.x - r.left, r.width);
    });
    cv.addEventListener('pointercancel', () => {
      tap = null;
    });
    cv.addEventListener('keydown', (e) => {
      if (c.kind !== 'music') return;
      const { key } = e;
      if (key === 'ArrowUp' || key === 'ArrowDown')
        on.pick(clamp(c.pick + (key === 'ArrowUp' ? 1 : -1), 0, TONES.length - 1));
      else if (key === 'ArrowRight' || key === 'ArrowLeft') on.seek(c.beat + (key === 'ArrowRight' ? 1 : -1), false);
      else if (key === ' ') {
        if (!e.repeat) on.press(c.pick);
      } else return;
      e.preventDefault();
    });
    for (const t of ['pointerup', 'pointercancel', 'keyup', 'blur']) cv.addEventListener(t, on.release);
  }
  draw(dt: number): void {
    const { cv, c } = this,
      w = cv.clientWidth,
      h = cv.clientHeight,
      g = fitContext(cv, w, h, pixelRatio(2));
    if (!g || !w) return;
    const css = cssVars(),
      font = getComputedStyle(cv).fontFamily;
    g.fillStyle = css('--screen');
    g.fillRect(0, 0, w, h);
    g.textBaseline = 'middle';
    if (c.kind === 'music') this.song(g, w, h, css, font);
    else this.pitch(g, w, h, css, font, dt);
  }
  private song(g: CanvasRenderingContext2D, w: number, h: number, css: (n: string) => string, font: string): void {
    const { c } = this,
      N = TONES.length,
      rh = h / N,
      LEFT = leftOf(w),
      X = (b: number): number => LEFT + (b / c.song.len) * (w - LEFT);
    for (let k = 0; k < N; k++) {
      const i = N - 1 - k,
        y = k * rh,
        on = c.open[i];
      if (i === c.pick) {
        g.fillStyle = css('--grid');
        g.fillRect(0, y, w, rh);
      }
      if (on > 0.03) {
        g.globalAlpha = on;
        g.fillStyle = css('--ch1');
        g.fillRect(0, y + 1, LEFT - 6, rh - 2);
        g.globalAlpha = 1;
      }
      g.fillStyle = css(on > 0.5 ? '--screen' : i === c.pick ? '--ink' : '--ink-2');
      g.font = `700 12px ${font}`;
      g.textAlign = 'left';
      g.fillText(TONES[i].name, 9, y + rh / 2 + 0.5);
      g.textAlign = 'right';
      g.font = `500 11.5px ${font}`;
      const rps = Number((c.rps * c.ratio(i)).toFixed(1));
      g.fillText(
        LEFT > 150 ? `${c.holes[i]} 個 × 毎秒 ${rps} 回転` : `${c.holes[i]} × ${rps}`,
        LEFT - 13,
        y + rh / 2 + 0.5,
      );
      g.fillStyle = css('--grid-2');
      g.fillRect(0, y, w, k ? 0.5 : 0);
    }
    for (const e of c.song.ev) {
      const k = N - 1 - e.i,
        x = X(e.t),
        now = c.playing && c.beat >= e.t && c.beat < e.t + e.d;
      g.fillStyle = css(now ? '--ch1' : '--ch2');
      g.globalAlpha = now || c.beat < e.t || !c.beat ? 0.95 : 0.45;
      g.beginPath();
      g.roundRect(x + 0.5, k * rh + rh * 0.2, Math.max(2, X(e.t + e.d) - x - 1.5), rh * 0.6, 2);
      g.fill();
      g.globalAlpha = 1;
    }
    g.fillStyle = css('--ink');
    g.fillRect(X(Math.min(c.beat, c.song.len)) - 1, 0, 2, h);
  }
  private pitch(
    g: CanvasRenderingContext2D,
    w: number,
    h: number,
    css: (n: string) => string,
    font: string,
    dt: number,
  ): void {
    const { c } = this;
    if (this.kind !== c.kind) {
      this.kind = c.kind;
      this.hist = [];
    }
    this.t += dt;
    this.hist.push([this.t, c.hz(0), c.open[0]]);
    while (this.hist.length && this.hist[0][0] < this.t - SPAN) this.hist.shift();
    const top = [800, 1600, 3200].find((v) => v >= c.rate[c.kind] * c.n(0)) ?? 6400,
      Y = (f: number): number => h - 16 - (Math.min(f, top) / top) * (h - 30),
      X = (t: number): number => w - 14 - ((this.t - t) / SPAN) * (w - 74);
    g.font = `500 11.5px ${font}`;
    for (const f of [0, 0.25, 0.5, 0.75, 1].map((v) => v * top)) {
      g.fillStyle = css('--grid');
      g.fillRect(60, Y(f), w - 74, 1);
      g.fillStyle = css('--ink-2');
      g.textAlign = 'right';
      g.fillText(f === top ? `${f} Hz` : String(f), 54, Y(f));
    }
    g.strokeStyle = css('--ch1');
    g.lineCap = 'round';
    for (let i = 1; i < this.hist.length; i++) {
      const a = this.hist[i - 1],
        b = this.hist[i];
      g.globalAlpha = 0.25 + 0.75 * b[2];
      g.lineWidth = 1.5 + 3 * b[2];
      g.beginPath();
      g.moveTo(X(a[0]), Y(a[1]));
      g.lineTo(X(b[0]), Y(b[1]));
      g.stroke();
    }
    g.globalAlpha = 1;
    g.textAlign = 'left';
    g.fillStyle = css('--ink-2');
    const tw = g.measureText('音の高さ').width;
    g.fillStyle = css('--screen');
    g.fillRect(58, 4, tw + 14, 20);
    g.fillStyle = css('--ink-2');
    g.fillText('音の高さ', 62, 14);
  }
}
