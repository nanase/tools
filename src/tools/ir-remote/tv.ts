/** 受け取る側のテレビ。番号を受け取ったときの動作と、画面の絵 */
import { clamp } from '@lib/num/clamp';
import { POWER, VOL_UP } from './code';

const MONO = '"Fira Mono",ui-monospace,monospace';

type G = CanvasRenderingContext2D;
type Scene = 'sea' | 'peak' | 'city' | 'hill' | 'dune' | 'night';
interface Look {
  scene: Scene;
  /** 空の上と下 */
  sky: readonly [string, string];
  /** 遠くから手前への 3 色 */
  land: readonly [string, string, string];
  /** 太陽か月の色と位置 */
  sun: string;
  x: number;
  y: number;
}
const look = (scene: Scene, sky: Look['sky'], land: Look['land'], sun: string, x: number, y: number): Look => ({
  scene,
  sky,
  land,
  sun,
  x,
  y,
});
/** 1〜9 チャンネルの絵 */
const LOOKS: readonly Look[] = [
  look('sea', ['#3f7fc0', '#bfe0ee'], ['#5d8fae', '#2f6f8f', '#1d4d6a'], '#fff6d8', 0.72, 0.24),
  look('peak', ['#5aa0d8', '#dcebf0'], ['#8aa3b8', '#5c7f62', '#365a3a'], '#ffffff', 0.22, 0.2),
  look('city', ['#3b2a63', '#f0875a'], ['#7a3f63', '#4a2a50', '#1f1730'], '#ffd9a0', 0.52, 0.52),
  look('hill', ['#7fb6a8', '#e8efd2'], ['#6f9f7a', '#3f7a4c', '#1f4a2d'], '#fffbe0', 0.8, 0.2),
  look('dune', ['#6aa9de', '#f4d9b8'], ['#d9a066', '#c07f45', '#8a5630'], '#fff3c8', 0.3, 0.3),
  look('night', ['#070b20', '#1d2f5c'], ['#1b2a4a', '#111b33', '#090f1f'], '#f2ecd0', 0.7, 0.26),
  look('hill', ['#8a6fc0', '#ffd0cf'], ['#b087b5', '#7d5a95', '#4a3568'], '#ffeedd', 0.24, 0.42),
  look('peak', ['#8fb9d8', '#f2f6f8'], ['#c5d5e0', '#e6eef3', '#fbfdff'], '#ffffff', 0.7, 0.22),
  look('hill', ['#5fb0e0', '#e6f4e8'], ['#8fc07a', '#d98a9f', '#c65f7f'], '#fffbe8', 0.78, 0.22),
];

const VOL_MAX = 30;
export class Tv {
  on = true;
  ch = 1;
  vol = 12;
  /** 番号や音量を画面に出しておく残り時間 [s] */
  osd = 0;
  private show: 'ch' | 'vol' = 'ch';

  /** ボタンの番号 n のとおりに動き、変わったことを返す */
  apply(n: number): string {
    if (n === POWER) {
      this.on = !this.on;
      this.osd = 2;
      this.show = 'ch';
      return this.on ? '電源が入りました。' : '電源が切れました。';
    }
    if (!this.on) return 'テレビの電源が切れているので変わりません。';
    this.osd = 3.2;
    if (n >= 1 && n <= 9) {
      this.ch = n;
      this.show = 'ch';
      return `${n} チャンネルになりました。`;
    }
    this.vol = clamp(this.vol + (n === VOL_UP ? 1 : -1), 0, VOL_MAX);
    this.show = 'vol';
    return `音量が ${this.vol} になりました。`;
  }

  /** 画面の絵を w × h に描く */
  paint(g: G, w: number, h: number): void {
    g.fillStyle = '#020304';
    g.fillRect(0, 0, w, h);
    if (!this.on) return;
    const k = LOOKS[this.ch - 1];
    sky(g, w, h, k);
    SCENES[k.scene](g, w, h, k);
    if (this.osd > 0) this.label(g, w, h);
  }

  private label(g: G, w: number, h: number): void {
    g.textAlign = 'right';
    g.textBaseline = 'top';
    if (this.show === 'ch') {
      g.font = `700 ${h * 0.34}px ${MONO}`;
      g.lineJoin = 'round';
      g.lineWidth = h * 0.035;
      g.strokeStyle = 'rgba(0,0,0,.6)';
      g.strokeText(String(this.ch), w * 0.95, h * 0.07);
      g.fillStyle = '#f3fff0';
      g.fillText(String(this.ch), w * 0.95, h * 0.07);
      return;
    }
    g.fillStyle = 'rgba(0,0,0,.62)';
    g.fillRect(w * 0.1, h * 0.76, w * 0.8, h * 0.15);
    g.fillStyle = '#f3fff0';
    for (let i = 0; i < VOL_MAX; i++) {
      g.globalAlpha = i < this.vol ? 1 : 0.22;
      g.fillRect(w * (0.13 + i * 0.0195), h * 0.8, w * 0.012, h * 0.07);
    }
    g.globalAlpha = 1;
    g.font = `700 ${h * 0.1}px ${MONO}`;
    g.fillText(String(this.vol), w * 0.87, h * 0.79);
  }
}

function sky(g: G, w: number, h: number, k: Look): void {
  const gr = g.createLinearGradient(0, 0, 0, h * 0.75);
  gr.addColorStop(0, k.sky[0]);
  gr.addColorStop(1, k.sky[1]);
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
  g.fillStyle = k.sun;
  g.beginPath();
  g.arc(w * k.x, h * k.y, h * 0.08, 0, 7);
  g.fill();
}

const poly = (g: G, w: number, h: number, col: string, pts: readonly (readonly [number, number])[]): void => {
  g.fillStyle = col;
  g.beginPath();
  for (const [x, y] of pts) g.lineTo(w * x, h * y);
  g.fill();
};
/** 山並み。y は裾、amp は高さ、f は山の数、ph は横のずれ */
type Ridge = readonly [y: number, amp: number, f: number, ph: number];
function ridge(g: G, w: number, h: number, col: string, [y, amp, f, ph]: Ridge, sharp: boolean): void {
  const pts: [number, number][] = [[0, 1]];
  for (let i = 0; i <= 100; i++) {
    const u = (i / 100) * f + ph;
    const s = sharp
      ? 1 - Math.abs((((u % 1) + 1) % 1) * 2 - 1) + 0.16 * Math.sin(u * 17)
      : 0.5 + 0.5 * Math.sin(u * 3.1) * Math.cos(u * 1.3);
    pts.push([i / 100, y - amp * s]);
  }
  poly(g, w, h, col, [...pts, [1, 1]]);
}
const ridges =
  (sharp: boolean) =>
  (g: G, w: number, h: number, { land }: Look): void => {
    ridge(g, w, h, land[0], sharp ? [0.7, 0.42, 1.6, 0.15] : [0.7, 0.2, 1.5, 0.15], sharp);
    ridge(g, w, h, land[1], sharp ? [0.82, 0.24, 2.2, 0.7] : [0.82, 0.2, 2, 0.7], sharp);
    ridge(g, w, h, land[2], [0.98, 0.18, 1.4, 2.1], false);
  };
const hills = ridges(false);

const SCENES: Record<Scene, (g: G, w: number, h: number, k: Look) => void> = {
  hill: hills,
  dune: hills,
  peak: ridges(true),
  night(g, w, h, k) {
    g.fillStyle = k.sun;
    for (let i = 0; i < 70; i++) {
      g.globalAlpha = 0.3 + ((i * 37) % 70) / 100;
      g.fillRect((i * 197) % w, ((i * 89) % 100) * h * 0.0055, 2.4, 2.4);
    }
    g.globalAlpha = 1;
    hills(g, w, h, k);
  },
  sea(g, w, h, { land, x }) {
    ridge(g, w, h, land[0], [0.56, 0.1, 2, 0.4], true);
    g.fillStyle = land[1];
    g.fillRect(0, h * 0.56, w, h);
    /* 水面の照り返し */
    g.fillStyle = 'rgba(255,255,255,.35)';
    for (let i = 0; i < 26; i++)
      g.fillRect(
        w * (x - 0.1 * (1 + i / 14)) + ((i * 53) % 60),
        h * (0.58 + 0.4 * (i / 26) ** 1.4),
        30 + i * 4,
        2 + i * 0.12,
      );
    /* ヨット */
    poly(g, w, h, '#f5f3ec', [
      [0.3, 0.34],
      [0.3, 0.64],
      [0.42, 0.64],
    ]);
    poly(g, w, h, '#c8473c', [
      [0.2, 0.67],
      [0.43, 0.67],
      [0.39, 0.74],
      [0.24, 0.74],
    ]);
  },
  city(g, w, h, { land }) {
    ridge(g, w, h, land[0], [0.72, 0.14, 2, 0.1], false);
    const N = 19;
    for (let i = 0; i < N; i++) {
      const x = (i * w) / N;
      const y = h * (0.76 - 0.24 * (((i * 7919) % 97) / 97));
      g.fillStyle = i % 2 ? land[1] : land[2];
      g.fillRect(x, y, w / N + 1, h);
      g.fillStyle = '#ffcf7a';
      for (let j = 0; j < 7; j++) if ((i * 31 + j * 17) % 5 < 2) g.fillRect(x + 7 + (j % 2) * 11, y + 8 + j * 12, 5, 6);
    }
  },
};
