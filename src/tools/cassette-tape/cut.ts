/** テープとヘッドの拡大図の入口。変化に合わせて、描く場面を選ぶ */
import { drawCapstan } from './cut-capstan';
import { drawCopies, drawPlies } from './cut-plies';
import { drawTape } from './cut-tape';
import type { Frame } from './look';

/** env は、位置 [サンプル] の音の大きさ */
export function drawCut(g: CanvasRenderingContext2D, w: number, h: number, f: Frame, env: (s: number) => number): void {
  const b = g.createRadialGradient(w * 0.45, h * 0.3, 0, w * 0.45, h * 0.3, Math.max(w, h) * 0.8);
  b.addColorStop(0, '#39434a');
  b.addColorStop(1, '#14191d');
  g.fillStyle = b;
  g.fillRect(0, 0, w, h);
  if (f.id === 'print') drawPlies(g, f, w, h, env);
  else if (f.id === 'wow') drawCapstan(g, f, w, h);
  else if (f.id === 'dub') drawCopies(g, f, w, h);
  else drawTape(g, f, w, h);
}
