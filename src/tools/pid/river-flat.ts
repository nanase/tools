/** 川の簡略な絵。WebGL2 を使えないときと、立体の絵の用意ができるまでの間に、同じ配置で描く */
import { BUOY_DY, DAY, DUSK, PAINT, rows, type Scene, SHORE_Y, type View } from './river-scene';

const TAU = 2 * Math.PI;
/** 流れの筋の間隔（横・縦） */
const GAP = 96,
  ROW = 15;

export function drawFlat(g: CanvasRenderingContext2D, { W, H, dark }: View, s: Scene): void {
  const p = dark ? DUSK : DAY,
    { y1, yc } = rows(H);
  /* 岸・水・護岸 */
  g.fillStyle = p.grass;
  g.fillRect(0, 0, W, SHORE_Y);
  g.fillStyle = p.sand;
  g.fillRect(0, SHORE_Y - 6, W, 6);
  const water = g.createLinearGradient(0, SHORE_Y, 0, SHORE_Y + 60);
  water.addColorStop(0, p.shallow);
  water.addColorStop(1, p.deep);
  g.fillStyle = water;
  g.fillRect(0, SHORE_Y, W, y1 - SHORE_Y);
  g.fillStyle = p.quay;
  g.fillRect(0, y1, W, H - y1);

  /* 流れの筋 */
  g.strokeStyle = g.fillStyle = p.foam;
  g.lineCap = 'round';
  g.lineWidth = 1.5;
  g.globalAlpha = 0.45;
  g.beginPath();
  if (s.streak)
    for (let y = SHORE_Y + 12, k = 0; y < y1 - 4; y += ROW, k++) {
      const x0 = (((s.flow + k * 37) % GAP) + GAP) % GAP;
      for (let x = x0 - GAP; x < W + GAP; x += GAP) {
        g.moveTo(x, y);
        g.lineTo(x - s.streak, y);
      }
    }
  g.stroke();

  /* 泡 */
  for (const f of s.foam) {
    g.globalAlpha = Math.max(0, 1 - f.age) * (0.25 + 0.45 * f.k);
    g.beginPath();
    g.arc(f.x, yc + f.dy * (5 + f.age * 14), 1.4 + f.age * 3.2, 0, TAU);
    g.fill();
  }
  g.globalAlpha = 1;

  /* 桟橋 */
  const top = SHORE_Y - 16,
    end = yc - 13;
  g.fillStyle = PAINT.wood;
  g.fillRect(s.start - 10, top, 20, end - top);
  g.strokeStyle = PAINT.woodDark;
  g.lineWidth = 1;
  g.beginPath();
  for (let y = top + 4.5; y < end; y += 4) {
    g.moveTo(s.start - 10, y);
    g.lineTo(s.start + 10, y);
  }
  g.stroke();

  if (s.boat) boat(g, s.boat.x, yc);

  /* ブイ */
  const by = yc + BUOY_DY - 2,
    r = 8 * s.buoy.grow;
  g.fillStyle = PAINT.buoy;
  g.beginPath();
  g.arc(s.buoy.x, by, r, 0, TAU);
  g.fill();
  g.strokeStyle = PAINT.buoyWhite;
  g.lineWidth = 2;
  g.beginPath();
  g.arc(s.buoy.x, by, r * 0.55, 0, TAU);
  g.stroke();
}

function boat(g: CanvasRenderingContext2D, x: number, y: number): void {
  g.save();
  g.translate(x, y - 3);
  g.fillStyle = PAINT.motorLight;
  g.fillRect(-32, -3.5, 9, 7);
  g.fillStyle = PAINT.floor;
  g.strokeStyle = PAINT.hull;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(-24, -7);
  g.lineTo(8, -8);
  g.quadraticCurveTo(24, -6, 30, 0);
  g.quadraticCurveTo(24, 6, 8, 8);
  g.lineTo(-24, 7);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = PAINT.wood;
  g.fillRect(-13, -7, 5, 14);
  g.fillRect(4, -7, 5, 14);
  g.restore();
}
