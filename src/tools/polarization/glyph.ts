/** 光の振動の向きを表す両矢印 */
import { TAU } from './vec';

export type G = CanvasRenderingContext2D;
/** 図の中の色。黄は消したい光、緑は残る光、水色は透過軸 */
export const INK = {
  one: '#ffd36b',
  two: '#9fe0b2',
  obj: '#d5dadd',
  axis: '#78e1ff',
  shade: 'rgba(10,14,19,.72)',
} as const;
/** 図の文字の書体。CSS の --sans と --mono に合わせる */
export const MONO = '"Fira Mono",ui-monospace,monospace';
let sans = '';
export const font = (px: number, mono = false): string => {
  sans ||= getComputedStyle(document.body).fontFamily;
  return `600 ${px}px ${mono ? MONO : sans}`;
};

export interface Vib {
  /** 向き [rad]。横が 0 で反時計回り */
  psi: number;
  /** 偏光度 0〜1 */
  p: number;
  /** 振れ幅 0〜1 */
  a: number;
}
/** 横と縦の振れ幅から、振動のマークを作る */
export function vibOf([a, b]: readonly [number, number]): Vib {
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  const even = lo > 0.93 * hi;
  return { psi: a > b ? 0 : Math.PI / 2, p: even ? 0 : (hi * hi - lo * lo) / (hi * hi), a: Math.min(1, hi) };
}

export function disc(g: G, x: number, y: number, r: number, fill: string): void {
  g.fillStyle = fill;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
}
function arrow(g: G, x: number, y: number, a: number, r: number, head: number): void {
  const c = Math.cos(a) * r;
  const s = -Math.sin(a) * r;
  g.beginPath();
  g.moveTo(x - c, y - s);
  g.lineTo(x + c, y + s);
  if (r > head * 0.9)
    for (const k of [1, -1])
      for (const b of [0.5, -0.5]) {
        const q = Math.atan2(-s * k, -c * k) + b;
        g.moveTo(x + c * k, y + s * k);
        g.lineTo(x + c * k + Math.cos(q) * head, y + s * k + Math.sin(q) * head);
      }
  g.stroke();
}
/**
 * 偏光した分は 1 本の両矢印、偏光していない分は放射状の細い線で描く。
 * 丸い点が線の上をゆっくり往復し、振動していることを示す。t は時刻 [s]、col は R,G,B
 */
export function vib(g: G, x: number, y: number, r: number, v: Vib, t: number, col = '255,214,92', lw = 2): void {
  const size = r * v.a;
  if (size < 1.2) {
    disc(g, x, y, 1.6, `rgba(${col},.75)`);
    return;
  }
  const star = size * Math.sqrt(Math.max(0, 1 - v.p));
  const main = size * Math.sqrt(v.p);
  const lines = (more: number): void => {
    if (star > 2)
      for (let k = 0; k < 4; k++) {
        g.lineWidth = lw * 0.62 + more;
        arrow(g, x, y, (k * Math.PI) / 4 + Math.PI / 8, star, 3.2);
      }
    if (main > 2) {
      g.lineWidth = lw + more;
      arrow(g, x, y, v.psi, main, 3.2 + lw);
    }
  };
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = 'rgba(8,12,16,.62)';
  lines(2.6);
  g.strokeStyle = `rgb(${col})`;
  lines(0);
  /* 揺れる点。偏光していない光では、往復するたびに向きを変える */
  const a = main >= star ? v.psi : (Math.floor(t / (Math.PI / 2.4)) * 3 * Math.PI) / 8;
  const q = Math.max(main, star) * 0.96 * Math.sin(t * 2.4);
  disc(g, x + Math.cos(a) * q, y - Math.sin(a) * q, lw * 1.25, '#fff');
}
/** 透過軸を回すつまみ */
export function knob(g: G, x: number, y: number, r: number, main = true): void {
  g.lineWidth = 2;
  g.strokeStyle = '#0b2a35';
  disc(g, x, y, r, main ? '#e9f8fd' : INK.axis);
  g.stroke();
  if (!main) return;
  g.beginPath();
  g.arc(x, y, r * 0.44, -2.4, 1.6);
  g.stroke();
}
/** 縁取りのある文字 */
export function word(
  g: G,
  x: number,
  y: number,
  s: string,
  col: string,
  f: string,
  al: CanvasTextAlign = 'center',
): void {
  g.font = f;
  g.textAlign = al;
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.lineWidth = 4;
  g.strokeStyle = 'rgba(8,11,15,.85)';
  g.strokeText(s, x, y);
  g.fillStyle = col;
  g.fillText(s, x, y);
}
