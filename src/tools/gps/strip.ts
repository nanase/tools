/** 受信機の画面の PRN コードの模様。上が届いたコード、下が受信機の作るコードで、下をずらして重ねる */
import { chips } from './prn';

/** 用意しておくコードの長さと、1 チップの幅 [画素] */
const LEN = 200,
  CHIP = 5.2;

export class Strip {
  private readonly bits: readonly number[];

  constructor(
    private readonly cv: HTMLCanvasElement,
    private readonly prn: number,
    private readonly hue: string,
  ) {
    this.bits = chips(prn, LEN);
  }
  /** lock は重なった割合、both なら重なった後も上下に分けて見せる。tick は雑音のちらつきの時計 [s] */
  draw(lock: number, dpr: number, both: boolean, off: boolean, tick: number): void {
    const { cv, bits, hue } = this,
      w = cv.clientWidth,
      h = cv.clientHeight,
      g = cv.getContext('2d');
    if (!w || !g) return;
    if (cv.width !== Math.round(w * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    if (off) return;
    const n = Math.ceil(w / CHIP) + 1,
      e = 1 - (1 - lock) ** 3,
      done = lock >= 1,
      m = h / 2,
      bar = (y: number, hh: number, shift: number, a: number, c: string): void => {
        g.fillStyle = c;
        g.globalAlpha = a;
        const k0 = Math.floor(shift);
        for (let k = 0; k <= n; k++)
          if (bits[(k + k0 + 40) % LEN]) g.fillRect((k - (shift - k0)) * CHIP, y, CHIP + 0.4, hh);
      };
    bar(0, m - 1.5, 0, 0.5 + 0.5 * e, hue);
    if (!done) {
      /* 雑音 */
      g.fillStyle = '#9fb0bd';
      for (let k = 0; k < w / 2; k++) {
        const r = Math.sin(k * 91.7 + this.prn * 13 + Math.floor(tick * 9) * 7.3) * 43758.5;
        g.globalAlpha = (1 - e) * (both ? 0.25 : 0.55) * (r - Math.floor(r));
        g.fillRect(k * 2, 0, 2, m - 1.5);
      }
    }
    const joined = done && !both;
    bar(joined ? m - 1.5 : m + 1.5, m - (joined ? -1.5 : 1.5), (1 - e) * 26, 1, joined ? hue : '#f2f5f7');
    g.globalAlpha = 1;
  }
}
