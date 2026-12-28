/** ノックの図に重ねる線と名前、カムの展開図 */
import { type Cam, CLAW, OUT, rib, teeth } from './cam';
import type { Box, Eye } from './knock-gl';
import { CX, LEAD } from './knock-mesh';
import { label } from './label';

type Pt = readonly [number, number];
const INK = '#f2f2ee',
  YELLOW = '#f2c230',
  MOVE = '#ff8a4c';

/** 部品を指す線と名前。名前は p の真下に置き、right を越える分だけ左へ寄せる */
function lead(c: CanvasRenderingContext2D, text: string, p: Pt, y: number, right: number): void {
  c.strokeStyle = 'rgb(242 242 238/.75)';
  c.lineWidth = 1.2;
  c.beginPath();
  c.moveTo(...p);
  c.lineTo(p[0], y);
  c.stroke();
  c.fillStyle = INK;
  c.beginPath();
  c.arc(p[0], p[1], 2.3, 0, 7);
  c.fill();
  label(c, text, Math.min(p[0], right - text.length * 6.5 - 8), y + 11, { align: 'center' });
}

export function drawNames(
  c: CanvasRenderingContext2D,
  cam: Cam,
  eye: Eye,
  zoom: Eye,
  cut: boolean,
  big: boolean,
): void {
  const [left, top, w, h] = eye.box,
    x = cam.u - LEAD,
    y = top + h * 0.86,
    name = (text: string, px: number, py: number): void => lead(c, text, eye.place(px, py, 0), y, left + w);
  if (cut) {
    name('ばね', 19, -1.9);
    name('インク', 44 + x, -0.6);
    name('回転子', 98 + x, -1.8);
  }
  name('ノック棒', CX + cam.p + 26, -2.6);
  const at = cam.rest;
  label(c, at === 'out' ? '先端が出た位置' : at === 'in' ? '先端が引っ込んだ位置' : '', 12, 18, {
    size: big ? 15 : 13,
    weight: 700,
  });
  /* 拡大している範囲 */
  const a = eye.place(CX - 9, -6.5, 0),
    b = eye.place(CX + 17, -6.5, 0);
  c.strokeStyle = 'rgb(242 242 238/.45)';
  c.lineWidth = 1.2;
  c.beginPath();
  c.moveTo(a[0], a[1] - 6);
  c.lineTo(...a);
  c.lineTo(...b);
  c.lineTo(b[0], b[1] - 6);
  c.stroke();
  label(c, 'カムの拡大図', zoom.box[0] + 12, zoom.box[1] + 18, { size: 12, color: '#e6e8e4' });
}

/** 展開図。横が角度、縦が軸に沿う位置で、上がノック棒の側。move は回転子が回っている強さ 0〜1 */
export function drawUnrolled(c: CanvasRenderingContext2D, cam: Cam, box: Box, big: boolean, move: number): void {
  const [x0, y0, w, h] = box,
    k = w / 360,
    mid = cam.th - CLAW / 2,
    my = big ? 21 : 15.5,
    X = (a: number): number => x0 + w / 2 + (a - mid) * k,
    Y = (u: number): number => y0 + h * (big ? 0.42 : 0.4) - (u - 1.6) * my,
    a0 = mid - 182,
    a1 = mid + 182,
    /** 上側を塗る形。縁は角度で決まる */
    edge = (f: (a: number) => number): void => {
      c.beginPath();
      c.moveTo(X(a0), y0 - 5);
      for (let a = a0; a <= a1; a += 0.5) c.lineTo(X(a), Y(f(a)));
      c.lineTo(X(a1), y0 - 5);
      c.closePath();
    },
    legend = y0 + h - 34;
  c.save();
  c.beginPath();
  c.rect(x0, y0, w, h);
  c.clip();
  c.fillStyle = '#171d20';
  c.fillRect(x0, y0, w, h);
  /* 回転子の胴 */
  const body = Y(cam.u - 3.4);
  c.fillStyle = '#93640c';
  c.fillRect(x0, body, w, h);
  c.strokeStyle = YELLOW;
  c.lineWidth = 1.5;
  c.beginPath();
  c.moveTo(x0, body);
  c.lineTo(x0 + w, body);
  c.stroke();
  /* 軸の内側の突起と溝 */
  edge(rib);
  c.fillStyle = '#5d6a71';
  c.fill();
  c.strokeStyle = '#8d999f';
  c.stroke();
  /* ノック棒 */
  edge((a) => cam.p + teeth(a));
  c.globalAlpha = 0.34;
  c.fillStyle = '#1b7f9f';
  c.fill();
  c.globalAlpha = 1;
  c.strokeStyle = '#6fd0ea';
  c.lineWidth = 2.2;
  c.stroke();
  /* 回転子の爪。真ん中の 1 つを明るくする */
  c.strokeStyle = YELLOW;
  c.lineWidth = 1.8;
  for (let q = -2; q <= 2; q++) {
    const a = cam.th + q * 120;
    c.beginPath();
    c.moveTo(X(a - CLAW), body + 1);
    c.lineTo(X(a - CLAW), Y(cam.u - (CLAW / 60) * OUT));
    c.lineTo(X(a), Y(cam.u));
    c.lineTo(X(a), body + 1);
    c.fillStyle = q ? '#c08a1c' : YELLOW;
    c.fill();
    c.stroke();
  }
  for (let q = Math.floor(a0 / 120); q <= a1 / 120; q++) {
    const x = X(q * 120 + 120 - CLAW / 2);
    if (x > x0 + 16 && x < x0 + w - 16) label(c, '溝', x, Y(3.9), { align: 'center', size: 12.5 });
  }
  /* ばねの力 */
  c.strokeStyle = c.fillStyle = '#e6e8e4';
  c.lineWidth = 2.4;
  for (const f of [0.12, 0.5]) {
    const x = x0 + w * f,
      y = legend - 9;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x, y - my * 1.1);
    c.stroke();
    c.beginPath();
    c.moveTo(x, y - my * 1.5);
    c.lineTo(x - 6, y - my * 1.05);
    c.lineTo(x + 6, y - my * 1.05);
    c.fill();
  }
  label(c, 'ばねが押す', x0 + w * 0.12 + 12, legend - 9 - my * 0.7);
  label(c, 'ノック側', x0 + w - 12, y0 + 18, { align: 'right', size: 12, color: '#cfe9f2' });
  label(c, '先端側', x0 + w - 12, legend - 13, { align: 'right', size: 12, color: '#f4e3b8' });
  label(c, '1 周分の展開図', x0 + 12, y0 + 18, { size: 12, color: '#e6e8e4' });
  if (move > 0.05) {
    const y = body + my * 0.9,
      x = X(cam.th) + 36;
    c.globalAlpha = Math.min(1, move);
    c.strokeStyle = c.fillStyle = MOVE;
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + 32, y);
    c.stroke();
    c.beginPath();
    c.moveTo(x + 42, y);
    c.lineTo(x + 30, y - 7);
    c.lineTo(x + 30, y + 7);
    c.fill();
    c.globalAlpha = 1;
  }
  /* 色の凡例 */
  c.fillStyle = 'rgb(10 12 14/.82)';
  c.fillRect(x0, legend, w, 34);
  let x = x0 + 12;
  for (const [text, color] of [
    ['軸の内側の突起', '#7d8a91'],
    ['ノック棒', '#2a9bc0'],
    ['回転子', YELLOW],
  ]) {
    c.fillStyle = color;
    c.fillRect(x, legend + 11, 12, 12);
    label(c, text, x + 17, legend + 17.5, { size: 12.5, edge: 'transparent' });
    x += 34 + c.measureText(text).width;
  }
  c.restore();
}
