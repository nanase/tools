/** 図の左下に出す、イメージセンサの撮影画像と、ボール式の受光素子の信号 */
import { type Ball, HISTORY } from './ball';
import { gain, type Shot } from './sensor';

/** 画像を、1 画素を 1 点として描く。k は明るさの倍率 */
export function drawShot(cv: HTMLCanvasElement, s: Shot, k = 290 * gain(s)): void {
  const g = cv.getContext('2d');
  if (!g) return;
  if (cv.width !== s.n || cv.height !== s.n) cv.width = cv.height = s.n;
  const im = g.createImageData(s.n, s.n);
  s.px.forEach((v, i) => {
    im.data.fill(v * k, i * 4, i * 4 + 3);
    im.data[i * 4 + 3] = 255;
  });
  g.putImageData(im, 0, 0);
}

const SIZE = 380;
const ROWS = [
  ['横A相', '#f2c230', 34],
  ['横B相', '#f2c230', 122],
  ['縦A相', '#52c4dd', 224],
  ['縦B相', '#52c4dd', 312],
] as const;
/** 光が届いている間を高くした 4 本の信号。右の端が今 */
export function drawSignals(cv: HTMLCanvasElement, ball: Ball, sans: string): void {
  const g = cv.getContext('2d');
  if (!g) return;
  if (cv.width !== SIZE || cv.height !== SIZE) cv.width = cv.height = SIZE;
  g.fillStyle = '#08090a';
  g.fillRect(0, 0, SIZE, SIZE);
  g.font = `600 26px ${sans}`;
  g.textBaseline = 'middle';
  g.lineWidth = 4;
  /* 波形は、名前の右に間をあけて始める */
  const left = 10 + Math.max(...ROWS.map(([name]) => g.measureText(name).width)) + 14,
    step = (SIZE - 10 - left) / (HISTORY - 1);
  ROWS.forEach(([name, color, y], i) => {
    g.fillStyle = g.strokeStyle = color;
    g.fillText(name, 10, y + 24);
    g.beginPath();
    ball.signals.forEach((s, k) => {
      g.lineTo(left + k * step, s[i] ? y : y + 48);
    });
    g.stroke();
  });
}
