/** 立つ場所のまわりを拡大した断面図。縦と横の縮尺は同じで、惑星の丸みも実物どおり */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { drawBeam, drawDots, drawGlow, drawLabel, drawSpot, type Mark } from './beam';
import { OVER, type Path, path, TOP } from './path';
import { hue } from './spectrum';
import { isDark, moonUp, type Shot, SPACE, sky } from './view';

const DIM = '#aab3b8';

export class SectionView {
  private readonly still = document.createElement('canvas');
  private marks: Mark[] = [];
  private w = 0;
  private h = 0;
  constructor(readonly cv: HTMLCanvasElement) {}

  /** 動かない部分を描いて保存する */
  draw(s: Shot): void {
    const w = this.cv.clientWidth,
      H = this.cv.clientHeight,
      g = w && H ? fitContext(this.still, w, H, pixelRatio(2)) : null;
    if (!g) return;
    this.w = w;
    this.h = H;
    const { R } = sky(s.air).o.c,
      mars = s.air.planet === 'mars',
      space = s.h > SPACE,
      dark = isDark(s),
      small = w < 500,
      /* 1 km の幅 [px] */
      k = Math.max(small ? 0.42 : 0.62, (w * 0.9) / (mars ? 640 : 880)),
      /* 太陽の光が図に入らなくなるにつれて、立つ場所を中央へ寄せる */
      q = space ? 0 : Math.min(1, Math.max(0, (s.sun + 7) / -5)),
      side = Math.max(small ? 34 : 40, w * 0.04),
      x0 = space ? w * 0.42 : side + (w * 0.5 - side) * q * q * (3 - 2 * q),
      y0 = Math.min(H - 34, 62 * k + 16),
      X = (x: number) => x0 + x * k,
      Y = (y: number) => y0 - y * k,
      arc = (h: number): void => {
        g.beginPath();
        g.arc(x0, Y(-R), (R + h) * k, -Math.PI * 0.62, -Math.PI * 0.38);
      },
      disk = (h: number): void => {
        arc(h);
        g.lineTo(X(3000), H + 4000);
        g.lineTo(X(-3000), H + 4000);
        g.closePath();
        g.fill();
      },
      marks = (p: Path): Mark[] => p.pts.map((v) => ({ T: v.T, s: v.s, k: v.k, X: X(v.x), Y: Y(v.y) }));
    g.fillStyle = '#08090a';
    g.fillRect(0, 0, w, H);
    /* 空気。濃いほど明るくする */
    const dens =
      s.air.air <= 0 && s.air.tau <= 0
        ? 0
        : Math.min(2.2, Math.max(0.25, mars ? 0.5 : s.air.air ** 0.45)) * (1 - 0.5 * q);
    g.fillStyle = mars ? `rgb(214 150 100 / ${0.03 * dens})` : `rgb(120 170 235 / ${0.028 * dens})`;
    for (let i = 0; i < 26; i++) disk(TOP * (1 - i / 26) ** 1.6);
    g.strokeStyle = 'rgb(230 235 240 / .28)';
    g.lineWidth = 1;
    g.setLineDash([2, 4]);
    arc(50);
    g.stroke();
    g.setLineDash([]);

    this.marks = marks(path(s));
    const high = dark ? marks(path(s, s.sun, OVER.high)) : [],
      main = high.length ? high : this.marks;
    drawGlow(g, this.marks, 9, 35);
    drawGlow(g, high, 9, 35);
    g.fillStyle = mars ? '#5a3422' : '#2c3833';
    disk(0);
    if (s.sun < 60 && s.sun > -7 && !space) drawBeam(g, marks(path(s, 90)), 2, 0.55);
    drawBeam(g, this.marks, dark ? 3 : 4);
    drawBeam(g, high, 3);

    const ex = X(0),
      ey = Y(Math.min(s.h, TOP));
    if (dark && main.length) {
      const v = main[main.length - 1];
      g.setLineDash([3, 4]);
      g.strokeStyle = hue(v.s);
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(v.X, v.Y);
      g.lineTo(ex, ey - 5);
      g.stroke();
      g.setLineDash([]);
    }
    if (!main.length && !space) this.night(g, s, [ex, ey], Y(TOP), marks, w);
    if (space) {
      const v = this.marks[this.marks.length - 1];
      if (v) drawLabel(g, '宇宙から見る位置へ', Math.max(8, v.X + 6), Math.max(30, v.Y - 12));
    } else {
      drawSpot(g, ex, ey, 5);
      if (ex > 60) drawLabel(g, '立つ場所', ex, ey + 22, { weight: 700, align: 'center' });
      else drawLabel(g, '立つ場所', small ? 9 : 14, ey + 22, { weight: 700 });
    }
    this.names(g, s, main, { w, H, k, x0, X, Y, R, space, dark, small });
  }

  /** 太陽の光が届かない夜。大気の外から来る星の光と、満月の光 */
  private night(
    g: CanvasRenderingContext2D,
    s: Shot,
    [x, y]: readonly [number, number],
    top: number,
    marks: (p: Path) => Mark[],
    w: number,
  ): void {
    const mars = s.air.planet === 'mars',
      up = y - top;
    g.strokeStyle = 'rgb(200 210 225 / .5)';
    g.lineWidth = 1.2;
    for (const a of [-58, -30, 0, 30, 58]) {
      const [sx, cy] = [Math.sin((a * Math.PI) / 180), Math.cos((a * Math.PI) / 180)],
        [far, near] = [Math.min(up / cy, up * 1.7) * 0.98, 15];
      g.beginPath();
      g.moveTo(x + sx * far, y - cy * far);
      g.lineTo(x + sx * near, y - cy * near);
      for (const b of [0.45, -0.45]) {
        const t = (a * Math.PI) / 180 + b;
        g.moveTo(x + sx * near, y - cy * near);
        g.lineTo(x + sx * near + Math.sin(t) * 6, y - cy * near - Math.cos(t) * 6);
      }
      g.stroke();
    }
    drawLabel(g, mars || s.air.air <= 0 ? '星の光' : '星と大気光', Math.min(w - 70, x + up * 1.45 + 8), top + up * 0.3);
    if (!moonUp(s)) return;
    /* 月は太陽の反対側にある。道すじは左右を裏返して描く */
    const m = marks(path(s, -s.sun)).map((v) => ({ ...v, X: 2 * x - v.X }));
    drawGlow(g, m, 7, 26);
    drawBeam(g, m, 4, 0.8);
    const f = m[0];
    if (f)
      drawLabel(g, '満月の光', Math.max(70, Math.min(x - 16, f.X - 10)), Math.max(16, f.Y + 4), { align: 'right' });
  }

  /** 名前・高さの線・物差し */
  private names(
    g: CanvasRenderingContext2D,
    s: Shot,
    main: readonly Mark[],
    v: {
      w: number;
      H: number;
      k: number;
      x0: number;
      X(x: number): number;
      Y(y: number): number;
      R: number;
      space: boolean;
      dark: boolean;
      small: boolean;
    },
  ): void {
    const { w, H, k, x0, X, Y, R } = v,
      f = main[0];
    if (f) {
      if (f.X > w - 60) drawLabel(g, '太陽の光', w - 12, Math.max(16, Math.min(H - 40, f.Y - 14)), { align: 'right' });
      else drawLabel(g, '太陽の光', Math.min(w - 60, f.X + 12), Math.max(16, f.Y + 4));
      if (s.sun < 60 && !v.dark && !v.space && !v.small && f.X > X(0) + 150)
        drawLabel(g, '太陽が真上のとき', X(0) + 10, Math.max(14, Y(TOP) + 8), { color: DIM });
      let at = Math.min(w - 60, w * 0.55);
      if (Math.abs(at - f.X) < 130) at = f.X > w * 0.6 ? f.X - 170 : Math.min(w - 60, f.X + 190);
      const y = Math.sqrt((R + 50) ** 2 - ((at - x0) / k) ** 2) - R;
      if (s.sun < 60) drawLabel(g, '高さ 50 km', at, Y(y) - 7, { align: 'center', color: DIM });
    }
    const bx = w - 14 - 100 * k,
      by = H - 11;
    g.strokeStyle = '#e6e8e4';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(bx, by - 4);
    g.lineTo(bx, by);
    g.lineTo(bx + 100 * k, by);
    g.lineTo(bx + 100 * k, by - 4);
    g.stroke();
    drawLabel(g, '100 km', bx + 50 * k, by - 6, { align: 'center' });
    drawLabel(
      g,
      v.space ? '縁の拡大' : v.small ? '拡大（実物の比）' : '立つ場所の拡大（実物の比）',
      v.small ? 70 : 96,
      H - 12,
      {
        color: DIM,
      },
    );
  }

  /** 保存した画像に、進む光の粒を重ねて出す。t は秒で、0 なら粒を描かない */
  frame(t: number): void {
    const g = fitContext(this.cv, this.w, this.h, pixelRatio(2));
    if (!g || !this.w) return;
    g.drawImage(this.still, 0, 0, this.w, this.h);
    if (t > 0) drawDots(g, this.marks, t, 4);
  }
}
