/** 「かめで響く音の強さ」のグラフ。振動 1 つを縦の線 1 本で示し、線を押すとその音だけを鳴らす */
import { $, setText } from '@lib/ui/dom';
import type { Modes } from './cavity';
import { type Engine, SLOW } from './engine';
import { F0, F1, fx, level, noteOf } from './tones';

/** 左右の余白と、押したとみなす線までの距離 [px] */
const PAD = 8,
  NEAR = 14;
/** 選んだ音を図に残す時間 [s] */
const HOLD_S = 5;
/** 選んだ音だけを図に出すときの強さ */
export const PICK_AMP = 6e-3;
const TICKS = [500, 1000, 2000, 4000];

export class ToneView {
  /** 選んでいる音の番号。なければ −1 */
  pick = -1;
  private hold = 0;
  private hover = -1;

  /** onPick は音を選んだときに呼ぶ（音の準備を待ってから鳴らす） */
  constructor(
    private readonly cv: HTMLCanvasElement,
    private readonly en: Engine,
    private readonly onPick: () => Promise<void>,
  ) {
    cv.addEventListener('pointerdown', (e) => this.choose(this.near(e.offsetX)));
    cv.addEventListener('pointermove', (e) => {
      this.hover = this.near(e.offsetX);
      if (e.buttons && this.hover !== this.pick) this.choose(this.hover);
    });
    cv.addEventListener('pointerleave', () => {
      this.hover = -1;
    });
    cv.addEventListener('keydown', (e) => {
      const d = { ArrowRight: 1, ArrowLeft: -1, Enter: 0, ' ': 0 }[e.key],
        m = en.modes;
      if (d === undefined || !m) return;
      e.preventDefault();
      const shown = [...m.f.keys()].filter((i) => this.inside(m, i)),
        at = shown.indexOf(this.pick);
      this.choose(shown[at < 0 ? 0 : Math.min(shown.length - 1, Math.max(0, at + d))] ?? -1);
    });
  }

  private inside(m: Modes, i: number): boolean {
    return m.f[i] >= F0 && m.f[i] <= F1;
  }

  /** 横の位置 x [px] にいちばん近い線の番号 */
  private near(x: number): number {
    const m = this.en.modes;
    let best = -1,
      d = NEAR;
    for (let i = 0; m && i < m.n; i++) {
      const q = Math.abs(PAD + fx(m.f[i]) * (this.cv.clientWidth - PAD * 2) - x);
      if (this.inside(m, i) && q < d) {
        d = q;
        best = i;
      }
    }
    return best;
  }

  private choose(i: number): void {
    const m = this.en.modes;
    if (i < 0 || !m) return;
    this.pick = i;
    this.hold = HOLD_S;
    /* 音の準備を待つ間に、かめの形か選んだ音が変わることがある */
    void this.onPick().then(() => {
      if (this.en.modes === m && this.pick === i) this.en.pluck(i);
    });
  }

  /** かめの響きが変わった。選んだ音をやめる */
  reset(): void {
    this.pick = this.hover = -1;
  }

  /** 時間を進める。音を選んでいる間は、その音だけの振れを返す */
  step(dt: number, m: Modes): Float32Array | null {
    if (this.pick < 0) return null;
    this.hold -= dt;
    if (this.hold <= 0) {
      this.pick = -1;
      return null;
    }
    const x = new Float32Array(m.n);
    x[this.pick] = PICK_AMP * Math.cos(((2 * Math.PI * m.f[this.pick]) / SLOW) * this.en.t) * Math.min(1, this.hold);
    return x;
  }

  /** e は振動ごとの今の強さ */
  draw(m: Modes, e: Float32Array, dpr: number): void {
    this.say(m, e);
    const { cv, en } = this,
      w = cv.clientWidth,
      h = cv.clientHeight,
      g = cv.getContext('2d');
    if (!g || !w) return;
    const W = Math.round(w * dpr),
      H = Math.round(h * dpr);
    if (cv.width !== W || cv.height !== H) {
      cv.width = W;
      cv.height = H;
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const base = h - 18,
      X = (f: number): number => PAD + fx(f) * (w - PAD * 2),
      on = this.pick >= 0 ? this.pick : this.hover,
      bar = (x: number, y0: number, y1: number, width: number, color: string): void => {
        g.strokeStyle = color;
        g.lineWidth = width;
        g.beginPath();
        g.moveTo(x, y0);
        g.lineTo(x, y1);
        g.stroke();
      };
    g.font = '11px system-ui, sans-serif';
    g.textAlign = 'center';
    for (const f of TICKS) {
      g.fillStyle = 'rgb(255 255 255 / .14)';
      g.fillRect(X(f) - 0.5, 2, 1, base - 2);
      g.fillStyle = 'rgb(244 242 236 / .78)';
      g.fillText(f < 1000 ? `${f} Hz` : `${f / 1000} kHz`, X(f), h - 4);
    }
    g.fillStyle = 'rgb(255 255 255 / .3)';
    g.fillRect(4, base, w - 8, 1);
    g.lineCap = 'round';
    for (let i = 0; i < m.n; i++) {
      if (!this.inside(m, i)) continue;
      const v = level(Math.abs(e[i] * en.mouth(i))),
        x = X(m.f[i]);
      bar(x, base, base - 4, 1, 'rgb(255 255 255 / .28)');
      if (i === on) bar(x, base, 6, 1.5, 'rgb(255 255 255 / .75)');
      if (v < 0.02) continue;
      const color = `rgb(255 ${Math.round(190 + 40 * v)} ${Math.round(110 + 70 * v)} / ${0.45 + 0.55 * v})`;
      bar(x, base - 2, base - 2 - v * (base - 8), 3, color);
    }
  }

  /** グラフの上の、選んだ音かいちばん強い音の名前 */
  private say(m: Modes, e: Float32Array): void {
    const { en } = this;
    let top = this.pick;
    if (top < 0) {
      top = 0;
      for (let i = 1; i < m.n; i++) if (Math.abs(e[i] * en.mouth(i)) > Math.abs(e[top] * en.mouth(top))) top = i;
    }
    const f = m.f[top] ?? 0,
      heard = this.pick >= 0 || level(Math.abs((e[top] ?? 0) * en.mouth(top))) > 0.25,
      wait = en.auto ? '次のしずくを待っています' : '水を流すと、しずくが落ち始めます';
    setText('#sk-top', heard ? (this.pick >= 0 ? '選んだ音' : 'いちばん強い音') : wait);
    setText('#sk-hz', heard ? `${Math.round(f).toLocaleString('ja')} Hz（${noteOf(f)}）` : '');
    $('#sk-hz').hidden = !heard;
  }
}
