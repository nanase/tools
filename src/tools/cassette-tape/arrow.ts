/** 磁気の向きの矢印。x を真ん中に、長さ l（負なら左向き）で描く */
export function arrow(g: CanvasRenderingContext2D, x: number, y: number, l: number): void {
  if (Math.abs(l) < 3) return;
  const s = Math.sign(l),
    h = Math.min(4.5, Math.abs(l) * 0.45),
    e = x + l / 2;
  g.beginPath();
  g.moveTo(x - l / 2, y);
  g.lineTo(e - s * h * 0.6, y);
  g.moveTo(e - s * h, y - h * 0.8);
  g.lineTo(e, y);
  g.lineTo(e - s * h, y + h * 0.8);
  g.stroke();
}
