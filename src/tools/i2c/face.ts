/** 基板の手前に白く刷る名前・アドレス・ビットのマスと、状態の丸いマーク（canvas）。いつも正面を向く。通信の中身には触れない */
import { type BitCell, cells, disc, fitText, type G, ON } from './parts';

export interface Fonts {
  sans: string;
  mono: string;
}
/** 図柄を (x, y) から size の正方形に描く */
export type Glyph = (g: G, x: number, y: number, size: number, col: string) => void;
export interface FaceLook {
  icon: Glyph;
  /** 図柄の中に重ねる番号。なければ '' */
  no: string;
  label: string;
  name: string;
  /** 図柄と文字の色 */
  ink: string;
  bits: readonly BitCell[];
  /** 休んでいる機器は薄くする */
  dim: boolean;
}
/** 印刷の行の位置 */
export interface FaceRows {
  icon: number;
  bits: number;
  /** 狭い基板でマークを置く高さ。文字の上の、IC との間 */
  mark: number;
}

export function face(g: G, x: number, w: number, T: FaceRows, f: FaceLook, narrow: boolean, F: Fonts): void {
  const is = narrow ? 15 : 19,
    tx = x + (narrow ? 4 : 8);
  g.globalAlpha = f.dim ? 0.8 : 1;
  f.icon(g, tx, T.icon, is, f.ink);
  g.fillStyle = f.ink;
  if (f.no) {
    g.font = `700 10.5px ${F.sans}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(f.no, tx + is / 2, T.icon + is / 2);
  }
  g.font = `700 ${narrow ? 12 : 15}px ${F.mono}`;
  fitText(g, f.label, tx + is + 3, T.icon + is / 2, x + w - tx - is - 5);
  g.font = `700 ${narrow ? 12 : 13}px ${F.sans}`;
  fitText(g, f.name, tx, T.icon + is + (narrow ? 11 : 9), x + w - tx - 4);
  const bw = Math.min(17, (w - (narrow ? 5 : 12)) / 8);
  cells(
    g,
    x + (w - bw * 8) / 2 + 1,
    T.bits,
    bw,
    19,
    f.bits,
    { fill: '#121517', edge: '#7b8790', ink: ON.ink, own: '#808b93', bad: ON.warn },
    `700 13px ${F.mono}`,
  );
  g.globalAlpha = 1;
}

/** 状態のマーク。ケーブルの端子より手前に出す。文字の横に入らない狭い基板では low にして、文字の上に置く */
export function badge(g: G, x: number, w: number, T: FaceRows, icon: Glyph, col: string, low: boolean): void {
  const bx = x + w - (low ? 5 : 12),
    by = low ? T.mark : T.icon + 10;
  disc(g, bx, by, 9, '#101315');
  disc(g, bx, by, 7.8, col);
  icon(g, bx - 6, by - 6, 12, '#101315');
}
