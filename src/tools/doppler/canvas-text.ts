/** 図と記録の字とマーク（2D のキャンバス） */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { cssVars } from '@lib/ui/theme';

let sans = '';
/** サイトの書体の指定。CSS 変数は初めて使うときに 1 回だけ読む */
export function font(px: number, weight = 400): string {
  if (!sans) sans = cssVars()('--sans', 'sans-serif');
  return `${weight} ${px}px ${sans}`;
}

/** CSS の大きさに合わせて消した文脈と、その大きさ */
export function clearFit(cv: HTMLCanvasElement): { g: CanvasRenderingContext2D; w: number; h: number } | null {
  const w = cv.clientWidth,
    h = cv.clientHeight,
    g = w && h ? fitContext(cv, w, h, pixelRatio(2)) : null;
  if (!g) return null;
  g.clearRect(0, 0, w, h);
  return { g, w, h };
}

/** 字を書く。halo は縁取りの色 */
export function text(
  g: CanvasRenderingContext2D,
  s: string,
  x: number,
  y: number,
  color: string,
  o: { align?: CanvasTextAlign; font?: string; halo?: string } = {},
): void {
  g.font = o.font ?? font(12);
  g.textAlign = o.align ?? 'left';
  if (o.halo) {
    g.lineJoin = 'round';
    g.lineWidth = 4;
    g.strokeStyle = o.halo;
    g.strokeText(s, x, y);
  }
  g.fillStyle = color;
  g.fillText(s, x, y);
}

/** 縁取りのある点 */
export function dot(g: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, edge: string): void {
  g.beginPath();
  g.arc(x, y, r, 0, 2 * Math.PI);
  g.fillStyle = fill;
  g.fill();
  g.strokeStyle = edge;
  g.stroke();
}

/** 点を順に結ぶ線。null の後は離れた所から描き始める */
export function lines(g: CanvasRenderingContext2D, pts: readonly (readonly [number, number] | null)[]): void {
  g.beginPath();
  let pen = false;
  for (const p of pts) {
    if (!p) pen = false;
    else {
      if (pen) g.lineTo(...p);
      else g.moveTo(...p);
      pen = true;
    }
  }
  g.stroke();
}
