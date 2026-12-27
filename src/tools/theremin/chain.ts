/** 手から音までの 3 段の図。1 静電容量、2 回路の振動、3 重ねた強弱 */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { RM } from '@lib/ui/motion';
import { fmtHz, handC, hzMidi, kana, kHz, varHz } from './field';
import type { Perf } from './play';

export const C1 = '#f2c230',
  C2 = '#52c4dd',
  C3 = '#ff8a4c',
  INK = '#e6e8e4',
  SUB = '#aab3b8';
export const SANS = 'system-ui,-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif';
export const font = (s: number, w = 500): string => `${w} ${s}px ${SANS}`;
export const mono = (s: number, w = 700): string => `${w} ${s}px "Fira Mono",ui-monospace,monospace`;
export function put(
  g: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  f: string,
  c = INK,
  al: CanvasTextAlign = 'left',
): number {
  g.font = f;
  g.fillStyle = c;
  g.textAlign = al;
  g.fillText(s, x, y);
  return g.measureText(s).width;
}
/** 数と単位を 1 行に書く */
function val(g: CanvasRenderingContext2D, n: string, u: string, x: number, y: number, c: string, s = 24): void {
  const w = put(g, u, x, y, font(13), SUB, 'right');
  put(g, n, x - w - 5, y, mono(s), c, 'right');
}
/** 図の上だけ、2 つの振動の違いを広げて見せる倍率 */
const WIDE = 30;
/** 波を流す位置 */
let ph = 0;
export function drawChain(cv: HTMLCanvasElement, p: Perf, dt: number): void {
  const w = cv.clientWidth,
    h = cv.clientHeight,
    g = fitContext(cv, w, h, pixelRatio(2));
  if (!g || !w) return;
  g.clearRect(0, 0, w, h);
  /* 広い画面では 3 つの段を横に並べ、狭い画面では縦に積む */
  const wide = w > 700,
    cw = wide ? w / 3 : w,
    ox = (i: number): number => (wide ? i * cw : 0),
    c = handC(p.pose.x),
    f = p.hz,
    fv = varHz(p.pose.x),
    x0 = 18,
    x1 = cw - 18,
    wx = x1 - 118,
    cut = wide ? [0, 0, 0, h] : [0, 0.27 * h, 0.58 * h, h],
    bot = (i: number): number => (wide ? h : cut[i + 1]);
  if (!RM.matches) ph += dt * 0.7;
  const head = (i: number, t: string): number => {
    const y = cut[i];
    if (i) g.restore();
    g.save();
    g.translate(ox(i), 0);
    if (i) {
      g.fillStyle = '#2b3237';
      if (wide) g.fillRect(0, 0, 1, h);
      else g.fillRect(0, y, cw, 1);
      g.fillStyle = '#48525a';
      g.beginPath();
      if (wide) {
        g.moveTo(1, h / 2 - 9);
        g.lineTo(1, h / 2 + 9);
        g.lineTo(10, h / 2);
      } else {
        g.moveTo(cw / 2 - 9, y + 1);
        g.lineTo(cw / 2 + 9, y + 1);
        g.lineTo(cw / 2, y + 10);
      }
      g.fill();
    }
    put(g, `${i + 1}`, x0, y + 28, mono(13), SUB);
    put(g, t, x0 + 16, y + 28, font(14, 650));
    return y;
  };
  const line = (a: number, b: number, fn: (u: number) => number, col: string, lw: number): void => {
    g.strokeStyle = col;
    g.lineWidth = lw;
    g.lineJoin = 'round';
    g.beginPath();
    for (let x = a; x <= b; x += 1) {
      const y = fn((x - a) / (b - a));
      if (x === a) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  };
  /* 1: コンデンサ。左が手、右がアンテナ */
  let y = head(0, '手とアンテナがコンデンサになる');
  {
    const H = bot(0),
      cy = y + 36 + (H - 58) / 2,
      r = Math.min(28, (H - 74) / 2),
      room = Math.min(110, cw * 0.26),
      gap = 9 + Math.min(1, p.pose.x / 60) * room,
      cx = x0 + 34 + room / 2 + 9,
      a = cx - gap / 2,
      b = cx + gap / 2,
      k = Math.min(1, Math.max(0, (c - 0.22) / 0.26));
    const bar = (x: number, ya: number, yb: number, col: string, lw: number): void => {
      g.strokeStyle = col;
      g.lineWidth = lw;
      g.beginPath();
      g.moveTo(x, ya);
      g.lineTo(x, yb);
      g.stroke();
    };
    g.strokeStyle = SUB;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x0, cy);
    g.lineTo(a, cy);
    g.moveTo(b, cy);
    g.lineTo(cx * 2 - x0, cy);
    g.stroke();
    bar(a, cy - r, cy + r, '#e0a78c', 5);
    bar(b, cy - r, cy + r, '#d6d9dc', 5);
    g.strokeStyle = `rgb(140 218 248 / ${0.25 + 0.7 * k})`;
    g.lineWidth = 1.5;
    g.beginPath();
    for (let i = -2; i <= 2; i++) {
      g.moveTo(a + 4, cy + (i * r) / 2.4);
      g.lineTo(b - 4, cy + (i * r) / 2.4);
    }
    g.stroke();
    put(g, '手', a + 3, cy + r + 15, font(11.5), SUB, 'right');
    put(g, 'アンテナ', b - 3, cy + r + 15, font(11.5), SUB);
    put(g, '静電容量', x1, cy - 12, font(13), SUB, 'right');
    val(g, c.toFixed(3), 'pF', x1, cy + 15, C1);
  }
  /* 2: 2 つの回路の振動 */
  y = head(1, '静電容量が増えると回路の振動が遅くなる');
  {
    const H = bot(1) - y,
      n = 9,
      slow = 1 - (f / p.tune.fix) * WIDE,
      mid = y + 38 + (H - 56) / 2,
      gy = Math.min(24, (H - 58) / 4),
      A = Math.min(12, gy * 0.6),
      ya = mid - gy,
      yb = mid + gy;
    line(x0, wx, (u) => ya - A * Math.sin(2 * Math.PI * (u * n - ph)), C2, 2);
    line(x0, wx, (u) => yb - A * Math.sin(2 * Math.PI * (u * n * slow - ph)), C1, 2);
    put(g, '固定の回路', x1, ya - 8, font(12), SUB, 'right');
    val(g, kHz(p.tune.fix), 'kHz', x1, ya + 12, C2, 17);
    put(g, '手で変わる回路', x1, yb - 8, font(12), SUB, 'right');
    val(g, kHz(fv), 'kHz', x1, yb + 12, C1, 17);
    put(g, `違いは ${WIDE} 倍に広げて表示`, x0, bot(1) - 8, font(11), SUB);
  }
  /* 3: 重ねた波の強弱が、差の周波数の音になる */
  y = head(2, '2 つを重ねたうなりが音になる');
  {
    const H = h - y,
      ms = 8,
      D = (f * ms) / 1000,
      k3 = (v: number): string => (v / 1000).toFixed(3).replace('-', '−'),
      fx = Math.round(p.tune.fix),
      fd = Math.round(p.tune.fix - fv),
      ya = y + 62 + (H - 74) * 0.27,
      A = Math.min(19, (H - 78) * 0.2),
      yb = y + 62 + (H - 74) * 0.78;
    let q = x0;
    for (const [s, c0] of [
      [k3(fx), C2],
      [' − ', SUB],
      [k3(fx - fd), C1],
      [' = ', SUB],
      [k3(fd), C3],
    ] as const)
      q += put(g, s, q, y + 50, mono(14.5), c0);
    put(g, 'kHz', q + 5, y + 50, font(12.5), SUB);
    line(
      x0,
      wx,
      (u) => ya - A * Math.abs(Math.cos(Math.PI * D * u)) * Math.sin(2 * Math.PI * (u * 46 - ph)),
      '#8d979d',
      1.3,
    );
    line(x0, wx, (u) => ya - A * Math.abs(Math.cos(Math.PI * D * u)) - 2, C3, 1.8);
    line(x0, wx, (u) => yb - A * 0.85 * p.tone.voice.f((((D * u) % 1) + 1) % 1), C3, 2.4);
    put(g, '重ねた波', x1, ya + 4, font(12.5), SUB, 'right');
    put(g, f > 20 ? `${kana(hzMidi(f))}の音` : '聞こえない', x1, yb - 12, font(13), SUB, 'right');
    val(g, fmtHz(f), 'Hz', x1, yb + 14, C3);
  }
  g.restore();
}
