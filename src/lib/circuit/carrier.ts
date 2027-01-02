/** 部品の中を 2D で拡大する図に描くもの: 文字・電子・正孔・動けないイオン */
export type G = CanvasRenderingContext2D;
/** 電子・正孔・拡大を示す線の色 */
export const C = { e: '#4fc3ea', h: '#ff9d57', guide: '#ffe9a8' } as const;

export interface Font {
  px: number;
  color?: string;
  align?: CanvasTextAlign;
  weight?: number;
  /** 縁取りの色 */
  halo?: string;
}
export function text(g: G, s: string, x: number, y: number, f: Font): void {
  g.font = `${f.weight ?? 600} ${f.px}px "Hiragino Sans","Noto Sans JP",system-ui,sans-serif`;
  g.textAlign = f.align ?? 'center';
  g.textBaseline = 'middle';
  if (f.halo) {
    g.strokeStyle = f.halo;
    g.lineWidth = f.px * 0.3;
    g.lineJoin = 'round';
    g.strokeText(s, x, y);
  }
  g.fillStyle = f.color ?? '#e6e8e4';
  g.fillText(s, x, y);
}
/** 粒の絵。大きさごとに 1 回だけ描く */
const cache = new Map<string, HTMLCanvasElement>();
function sprite(key: string, size: number, draw: (g: G) => void): HTMLCanvasElement {
  const old = cache.get(key);
  if (old) return old;
  const cv = document.createElement('canvas');
  cv.width = cv.height = Math.ceil(size * 6);
  const g = cv.getContext('2d') as G;
  g.scale(3, 3);
  g.translate(size, size);
  draw(g);
  cache.set(key, cv);
  /* GPU の描画が止まると絵が消えるので、次に使うときに描き直す */
  cv.addEventListener('contextlost', () => cache.delete(key));
  return cv;
}
const put = (g: G, cv: HTMLCanvasElement, x: number, y: number, size: number): void =>
  g.drawImage(cv, x - size, y - size, size * 2, size * 2);
/** 電子: 青い玉と − */
export function electron(g: G, x: number, y: number, r: number): void {
  const s = r * 2;
  put(
    g,
    sprite(`e${r}`, s, (q) => {
      const a = q.createRadialGradient(0, 0, r * 0.8, 0, 0, s);
      a.addColorStop(0, '#4fc3ea66');
      a.addColorStop(1, '#4fc3ea00');
      q.fillStyle = a;
      q.fillRect(-s, -s, s * 2, s * 2);
      const m = q.createRadialGradient(-r * 0.35, -r * 0.42, r * 0.08, 0, 0, r * 1.02);
      m.addColorStop(0, '#c6ecf9');
      m.addColorStop(0.42, C.e);
      m.addColorStop(1, '#276175');
      q.fillStyle = m;
      q.beginPath();
      q.arc(0, 0, r, 0, 7);
      q.fill();
      q.fillStyle = '#04202b';
      q.fillRect(-r * 0.52, -r * 0.14, r * 1.04, r * 0.28);
    }),
    x,
    y,
    s,
  );
}
/** 正孔: 中の抜けた橙の輪と + */
export function hole(g: G, x: number, y: number, r: number): void {
  const s = r * 2;
  put(
    g,
    sprite(`h${r}`, s, (q) => {
      const a = q.createRadialGradient(0, 0, r * 0.8, 0, 0, s);
      a.addColorStop(0, '#ff9d5748');
      a.addColorStop(1, '#ff9d5700');
      q.fillStyle = a;
      q.fillRect(-s, -s, s * 2, s * 2);
      q.fillStyle = '#25120a';
      q.beginPath();
      q.arc(0, 0, r, 0, 7);
      q.fill();
      q.strokeStyle = C.h;
      q.lineWidth = r * 0.3;
      q.beginPath();
      q.arc(0, 0, r * 0.86, 0, 7);
      q.stroke();
      q.fillStyle = '#ffc798';
      q.fillRect(-r * 0.46, -r * 0.11, r * 0.92, r * 0.22);
      q.fillRect(-r * 0.11, -r * 0.46, r * 0.22, r * 0.92);
    }),
    x,
    y,
    s,
  );
}
/** 動けないイオン。s は四角の幅の半分、plus は + の電荷、open は空乏層の中。fill は空乏層の中の塗りの色、dim は外の濃さ */
export function ion(
  g: G,
  x: number,
  y: number,
  s: number,
  plus: boolean,
  open: boolean,
  { fill = '#59646b', dim = 0.3 }: { fill?: string; dim?: number } = {},
): void {
  g.globalAlpha = open ? 1 : dim;
  g.fillStyle = open ? fill : '#8a949a';
  g.beginPath();
  g.roundRect(x - s, y - s, s * 2, s * 2, s * 0.4);
  g.fill();
  g.fillStyle = open ? '#fff' : '#0c1114';
  const k = s * 0.62,
    q = s * 0.17;
  g.fillRect(x - k, y - q, k * 2, q * 2);
  if (plus) g.fillRect(x - q, y - k, q * 2, k * 2);
  g.globalAlpha = 1;
}
