/** 平面の LED: 絵（lamp-art.ts）と、樹脂の先から広がる光 */
import { pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { parkMiller } from '@lib/num/rng';
import { LightBuffer } from '@lib/optics/light-buffer';
import { enc, mono } from '@lib/optics/spectral-color';
import { css, glowColor, hue, isClear, type Kind, resinColor } from './kinds';
import { lampArt, VIEW } from './lamp-art';
import type { LampState } from './lamp-solid';
import { trace } from './optics';

const RAYS = 9000;
/** 明るさの平方根の目盛り。暗い所でも色が段にならない */
const SCALE = 512;
/** 光の 3 成分の強さ。見えない光は、くすんだ色で弱く出す */
function power(k: Kind): readonly number[] {
  if (!k.visible) return k.nm > 700 ? [0.3, 0.1, 0.09] : [0.16, 0.12, 0.34];
  const add = k.nm < 490 ? [0.1, 0.16, 0] : [0.03, 0.03, 0.03];
  return mono(k.nm).map((v, i) => v + add[i]);
}

export class LampFlat {
  private readonly buf = new LightBuffer();
  private readonly glow: HTMLCanvasElement;
  private readonly art: HTMLElement;
  /** 明るさの平方根から画素の値を引く表（赤・緑・青） */
  private ink: Uint8ClampedArray[] = [];
  private key = '';
  private drawn = '';
  private shown = -1;

  /** box の中身は LampView.astro が出す */
  constructor(private readonly box: HTMLElement) {
    this.art = box.querySelector('.ld-art') as HTMLElement;
    this.glow = box.querySelector('canvas') as HTMLCanvasElement;
  }
  draw(s: LampState): void {
    const { kind } = s,
      key = [kind.id, s.bands?.join('-'), s.forward].join();
    if (key !== this.drawn) {
      this.drawn = key;
      this.art.innerHTML = lampArt({ bands: s.bands, forward: s.forward, clear: isClear(kind) });
      this.art.style.setProperty('--c', css(glowColor(kind)));
      this.art.style.setProperty('--c0', css(kind.visible ? hue(kind) : resinColor(kind)));
    }
    this.art.style.setProperty('--b', (s.lit * (kind.visible ? 1 : 0.22)).toFixed(3));
    this.box.classList.toggle('ld-on', s.flowing);
    this.box.classList.toggle('ld-dead', s.broken);
    const run = this.art.querySelector<SVGElement>('.ld-run');
    if (run) run.style.strokeDashoffset = String(-(s.flow % 16));
    this.light(kind, s.lit);
  }
  /** 光の濃淡は、大きさか色が変わったときだけ計算し直す */
  private light(k: Kind, lit: number): void {
    const cv = this.glow,
      w = cv.clientWidth,
      h = cv.clientHeight,
      d = pixelRatio(2),
      g = cv.getContext('2d');
    if (!w || !h || !g) return;
    const key = [w, h, d, k.id].join();
    if (key !== this.key) {
      this.key = key;
      this.shown = -1;
      resizeCanvas(cv, w, h, d);
      this.buf.resize(g, cv.width, cv.height);
      this.ink = power(k).map((p) =>
        Uint8ClampedArray.from({ length: 2048 }, (_, i) =>
          Math.round(255 * enc(1 - Math.exp(-((i / SCALE) ** 2) * p))),
        ),
      );
      this.gather(w, h, d);
    }
    const now = Math.round(lit * 50) / 50;
    if (now === this.shown) return;
    this.shown = now;
    this.show(g, now * (k.nm < 490 ? 2 : 1.25));
  }
  private gather(w: number, h: number, d: number): void {
    const s = Math.min(w / VIEW.w, h / VIEW.h),
      x = (v: number): number => ((w - VIEW.w * s) / 2 + (v - VIEW.x) * s) * d,
      y = (v: number): number => ((h - VIEW.h * s) / 2 + (v - VIEW.y) * s) * d,
      rnd = parkMiller(7);
    for (let i = 0; i < RAYS; i++) {
      const ray = trace(202 + 16 * rnd(), ((i + rnd()) / RAYS - 0.5) * 3);
      if (!ray) continue;
      ray.points.slice(1).forEach((b, j) => {
        const a = ray.points[j];
        this.buf.line(x(a[0]), y(a[1]), x(b[0]), y(b[1]), [1, 0, 0], ray.weight * 0.0071, 1.5 * d);
      });
    }
  }
  private show(g: CanvasRenderingContext2D, scale: number): void {
    const { img, acc } = this.buf;
    if (!img) return;
    for (let i = 0, j = 0; i < img.data.length; i += 4, j += 3) {
      const v = Math.min(2047, (Math.sqrt(acc[j] * scale) * SCALE) | 0);
      for (let c = 0; c < 3; c++) img.data[i + c] = this.ink[c][v];
      img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }
}
