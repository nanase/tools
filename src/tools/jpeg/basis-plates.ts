/** DCT の基底の図: 8×8 のサンプル値を段の高さにした板を、8×8 枚並べる。白が正で高く、黒が負で低い */
import { basis } from '@lib/imgfmt/jpeg/dct';

/** 1 枚の大きさ T、間 GAP の座標を S 倍の細かさで描く */
const S = 3;
/** 段の縁の幅 [canvas の画素] と、隣のサンプル値との差に掛ける明るさ */
const EDGE = 2,
  SHADE = 55;

export function drawBasis(c: HTMLCanvasElement, T: number, GAP: number): void {
  const n = (8 * T + 9 * GAP) * S,
    P = T * S,
    s = P / 8;
  c.width = c.height = n;
  const x = c.getContext('2d') as CanvasRenderingContext2D;
  const bed = x.createLinearGradient(0, 0, n, n);
  bed.addColorStop(0, '#4a525c');
  bed.addColorStop(1, '#272c33');
  x.fillStyle = bed;
  x.fillRect(0, 0, n, n);
  const plate = document.createElement('canvas');
  plate.width = plate.height = P;
  const px = plate.getContext('2d') as CanvasRenderingContext2D,
    im = px.createImageData(P, P);
  for (let v = 0; v < 8; v++)
    for (let u = 0; u < 8; u++) {
      const b = basis(u, v),
        m = Math.max(...Array.from(b, Math.abs)),
        at = (i: number, k: number) => b[Math.max(0, k) * 8 + Math.max(0, i)] / m;
      for (let y = 0; y < P; y++)
        for (let i = 0; i < P; i++) {
          const sx = Math.floor(i / s),
            sy = Math.floor(y / s),
            w = at(sx, sy);
          /* 左と上の隣との段差に、左上からの光と影を付ける */
          let g = 127 + 116 * w;
          if (i - sx * s < EDGE) g += SHADE * (w - at(sx - 1, sy));
          if (y - sy * s < EDGE) g += SHADE * (w - at(sx, sy - 1));
          im.data.set([g, g, g + 3, 255], (y * P + i) * 4);
        }
      px.putImageData(im, 0, 0);
      const X = (GAP + u * (T + GAP)) * S,
        Y = (GAP + v * (T + GAP)) * S;
      x.save();
      x.beginPath();
      x.roundRect(X, Y, P, P, 3);
      x.shadowColor = 'rgb(0 0 0 / .6)';
      x.shadowBlur = 5;
      x.shadowOffsetX = 1.5;
      x.shadowOffsetY = 3;
      x.fillStyle = '#000';
      x.fill();
      x.shadowColor = 'transparent';
      x.clip();
      x.drawImage(plate, X, Y);
      x.restore();
      /* 上の縁の光 */
      x.fillStyle = 'rgb(255 255 255 / .4)';
      x.fillRect(X + 6, Y + 0.25, P - 12, 1.5);
    }
}
