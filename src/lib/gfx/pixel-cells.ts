/** 拡大鏡の画素のマス（画像の一部を、1 画素 1 マスの四角で大きく描く）。2D の文脈へ描く */

export interface FillCellsOpts {
  /** マス (i, j) の画素が data のどこから始まるか。負なら描かない。省けば nx 画素幅の窓の並び */
  at?: (i: number, j: number) => number;
  /** マスの右と下へはみ出させる量（マスの継ぎ目の隙間を消す） */
  pad?: number;
}

/** data（RGBA）の nx × ny 画素を、1 辺 cell のマスで塗る。原点は文脈の左上 */
export function fillCells(
  g: CanvasRenderingContext2D,
  data: ArrayLike<number>,
  nx: number,
  ny: number,
  cell: number,
  o: FillCellsOpts = {},
): void {
  const { at = (i: number, j: number) => (j * nx + i) * 4, pad = 0 } = o;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const k = at(i, j);
      if (k < 0) continue;
      g.fillStyle = `rgb(${data[k]},${data[k + 1]},${data[k + 2]})`;
      g.fillRect(i * cell, j * cell, cell + pad, cell + pad);
    }
}

export interface GridLinesOpts {
  /** 線の色 */
  style: string;
  /** 外周の線も引くか（引かなければ内側の継ぎ目だけ） */
  edges: boolean;
  /** 縦線の長さ（省けば ny マスの高さ） */
  h?: number;
  /** 横線の長さ（省けば nx マスの幅） */
  w?: number;
}

/** マスの継ぎ目に 1 画素の線を引く。線は画素の中央に乗せる */
export function gridLines(g: CanvasRenderingContext2D, nx: number, ny: number, cell: number, o: GridLinesOpts): void {
  const { style, edges, h = ny * cell, w = nx * cell } = o;
  g.strokeStyle = style;
  g.lineWidth = 1;
  g.beginPath();
  for (let i = edges ? 0 : 1; edges ? i <= nx : i < nx; i++) {
    g.moveTo(i * cell + 0.5, 0);
    g.lineTo(i * cell + 0.5, h);
  }
  for (let j = edges ? 0 : 1; edges ? j <= ny : j < ny; j++) {
    g.moveTo(0, j * cell + 0.5);
    g.lineTo(w, j * cell + 0.5);
  }
  g.stroke();
}
