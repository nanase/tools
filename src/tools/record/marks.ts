/** 図に重ねる名前とマーク。溝の図では壁・針先・傷・ほこりの名前と長さの目盛り、寄ったプレーヤーの図では針の名前 */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import type { GrooveView } from './groove-gl';
import type { PlayerView } from './player-gl';

/** 左と右の壁の色 */
const WALL = ['#ffc83c', '#58cdf0'] as const,
  PALE = '#cfd6da',
  WARN = '#ff9a6b';
/** これより引いて見ているときは、名前を出さない [µm] */
const FAR = 1300;
/** 触れている点の光の半径 [px] */
const GLOW = 20;
/** 真上に近い視点で、針先の名前を針先から離す高さ [px] */
const APART = 88;

type XY = readonly [x: number, y: number];
type Tag = (s: string, at: XY, color: string, align?: CanvasTextAlign, px?: number) => void;

/** 重ねる図を消して、縁取りのある文字を書く関数を返す */
function wipe(cv: HTMLCanvasElement, W: number, H: number): { g: CanvasRenderingContext2D; tag: Tag } | null {
  const g = fitContext(cv, W, H, pixelRatio(2));
  if (!g) return null;
  g.clearRect(0, 0, W, H);
  g.lineJoin = 'round';
  const sans = getComputedStyle(cv).getPropertyValue('--sans');
  return {
    g,
    tag: (s, [x, y], color, align = 'center', px = 15) => {
      g.font = `${px < 15 ? 500 : 700} ${px}px ${sans}`;
      g.textAlign = align;
      g.lineWidth = 5;
      g.strokeStyle = 'rgb(5 7 10 / .85)';
      g.strokeText(s, x, y);
      g.fillStyle = color;
      g.fillText(s, x, y);
    },
  };
}
function lead(g: CanvasRenderingContext2D, a: XY, b: XY, color: string): void {
  for (const [w, c] of [
    [4, 'rgb(5 7 10 / .7)'],
    [1.5, color],
  ] as const) {
    g.strokeStyle = c;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(...a);
    g.lineTo(...b);
    g.stroke();
  }
}

/** 溝の図に出す傷かほこり。z は溝に沿う位置 [µm]（手前が正） */
export interface Flaw {
  name: string;
  z: number;
  wall: 0 | 1;
}
export interface Marks {
  /** 針が溝に触れているか */
  down: boolean;
  /** 溝に沿って見える長さ [µm] */
  span: number;
  flaws: readonly Flaw[];
}
export function drawMarks(cv: HTMLCanvasElement, v: GrooveView, { down, span, flaws }: Marks): void {
  const c = wipe(cv, v.W, v.H);
  if (!c) return;
  const { g, tag } = c;
  if (down) {
    g.globalCompositeOperation = 'lighter';
    v.touch.forEach((p, k) => {
      const [x, y] = v.at(p),
        q = g.createRadialGradient(x, y, 0, x, y, GLOW);
      q.addColorStop(0, `${WALL[k]}ee`);
      q.addColorStop(0.25, `${WALL[k]}77`);
      q.addColorStop(1, `${WALL[k]}00`);
      g.fillStyle = q;
      g.fillRect(x - GLOW, y - GLOW, 2 * GLOW, 2 * GLOW);
    });
    g.globalCompositeOperation = 'source-over';
  }
  const left = v.at([-46, 0, span * 0.2]),
    right = v.at([46, 0, span * 0.2]);
  for (const f of flaws) {
    const [x, y] = v.at([f.wall ? 14 : -14, -10, f.z]),
      side = f.wall ? right : left,
      at = x + (f.wall ? 34 : -34);
    /* 左右の壁の名前に重なるなら、その上へ逃がす */
    const near = f.wall ? at > side[0] - 26 : at < side[0] + 26,
      up: XY = [at, near && Math.abs(y - 44 - side[1]) < 40 ? side[1] - 24 : y - 40];
    lead(g, [x, y], up, WARN);
    tag(f.name, [up[0], up[1] - 6], WARN);
  }
  if (span > FAR) return;
  tag('L 左の音', [left[0] - 6, left[1] + 2], WALL[0], 'right');
  tag('R 右の音', [right[0] + 6, right[1] + 2], WALL[1], 'left');
  tag('内周側の壁', [left[0] - 6, left[1] + 22], PALE, 'right', 13);
  tag('外周側の壁', [right[0] + 6, right[1] + 22], PALE, 'left', 13);
  if (down) {
    const [x, y] = v.at([v.tip[0], v.tip[1] + 112, 0]),
      [tx, ty] = v.at(v.tip);
    if (ty - y < APART) lead(g, [tx, ty - 30], [tx, ty - APART + 6], PALE);
    tag('針先', ty - y < APART ? [tx, ty - APART] : [x, y], '#dfe9ee');
  }
  /* 長さの目盛り。狭い画面では、左右の名前と針先に重ならない内周側へ置く */
  const slim = v.W < 600,
    x0 = slim ? -190 : 144,
    z = span * (slim ? -0.1 : 0.12),
    a = v.at([x0, 0, z]),
    b = v.at([x0 + 100, 0, z]);
  lead(g, a, b, PALE);
  for (const [x, y] of [a, b]) lead(g, [x, y - 5], [x, y + 5], PALE);
  tag('0.1 mm', [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 10], PALE);
}

/** 寄ったプレーヤーの図に、針の名前を重ねる */
export function drawNames(cv: HTMLCanvasElement, v: PlayerView): void {
  const c = wipe(cv, v.W, v.H);
  if (!c) return;
  const p = v.at(v.tip);
  if (p[0] < 40 || p[0] > v.W - 60 || p[1] < 40 || p[1] > v.H - 60) return;
  lead(c.g, [p[0] + 10, p[1] + 3], [p[0] + 44, p[1] + 16], PALE);
  c.tag('針', [p[0] + 50, p[1] + 22], '#dfe9ee', 'left');
}
