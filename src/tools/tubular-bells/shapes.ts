/** 図の部品: 部分音の形の曲線と、磨いた真ちゅうの色 */
import { at, type Mode, nodes, type Tube } from './tube';

/** 表に出す部分音の番号から 1 を引いた値（2〜8 番目）。1 番目は弱くて聞こえない */
export const SHOWN = [1, 2, 3, 4, 5, 6, 7] as const;
/** 形の最も大きな振れ */
export const peak = ({ w }: Mode): number => w.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
/** 大きさ [dB] を 0〜1 のバーの長さにする */
export const barOf = (db: number): number => Math.max(0, Math.min(1, 1 + (db + 4) / 50));

/** 磨いた真ちゅうの円筒の、幅の向きの濃淡 */
export function brass(c: CanvasRenderingContext2D, x0: number, x1: number): CanvasGradient {
  const g = c.createLinearGradient(x0, 0, x1, 0);
  for (const [k, v] of [
    [0, '#4a3012'],
    [0.1, '#8a5f26'],
    [0.22, '#fbe7b0'],
    [0.32, '#e2b45c'],
    [0.55, '#b07c30'],
    [0.72, '#6d4818'],
    [0.86, '#c08d42'],
    [1, '#3a240c'],
  ] as const)
    g.addColorStop(k, v);
  return g;
}

export interface RowLook {
  /** 揺れの位相 */
  phase: number;
  color: string;
  /** 鳴らさない部分音は薄くする */
  dim: boolean;
}
/** 管 t の部分音 k の形を横向きに描く。左が上端で、点は節 */
export function drawRow(
  c: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: Tube,
  k: number,
  { phase, color, dim }: RowLook,
): void {
  const m = t.modes[k],
    top = peak(m),
    x = 6,
    W = w - 12,
    a = h * 0.36,
    y = h / 2;
  const curve = (s: number, width: number, alpha: number): void => {
    c.beginPath();
    for (let i = 0; i <= 60; i++) c.lineTo(x + (W * i) / 60, y + (at(m.w, i / 60) / top) * a * s);
    c.lineWidth = width;
    c.globalAlpha = alpha;
    c.stroke();
  };
  c.clearRect(0, 0, w, h);
  c.lineCap = 'round';
  c.strokeStyle = c.fillStyle = color;
  for (const s of [1, -1]) curve(s, 1.5, dim ? 0.18 : 0.3);
  curve(Math.cos(phase), 3, dim ? 0.35 : 1);
  c.globalAlpha = 1;
  if (dim) return;
  for (const n of nodes(m.w)) {
    c.beginPath();
    c.arc(x + W * n, y, 2.2, 0, 7);
    c.fill();
  }
}
