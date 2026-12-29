/** 図に重ねる、縁取りした文字 */
const FONT = '"Hiragino Sans","Noto Sans JP",system-ui,sans-serif';

export interface LabelStyle {
  size?: number;
  align?: CanvasTextAlign;
  color?: string;
  weight?: number;
  /** 縁取りの色。暗い面の上では 'transparent' */
  edge?: string;
}

export function label(
  c: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  { size = 13, align = 'left', color = '#f2f2ee', weight = 600, edge = 'rgb(0 0 0/.75)' }: LabelStyle = {},
): void {
  c.font = `${weight} ${size}px ${FONT}`;
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.lineJoin = 'round';
  c.lineWidth = 3.5;
  c.strokeStyle = edge;
  c.strokeText(text, x, y);
  c.fillStyle = color;
  c.fillText(text, x, y);
}
