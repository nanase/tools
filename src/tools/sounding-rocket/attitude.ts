/** 機体を真横から見た小さな図。水平からの角度だけを表し、機首はいつも右に描く。機体の回転や、上から見た向きは出さない */
import { CUT, DIA, LEN, zenith } from './flight';
import type { State } from './track';
import { dot, len } from './vec';

const DEG = 180 / Math.PI;
export function drawAttitude(cv: HTMLCanvasElement, s: State): { body: number; way: number | null } {
  const r = Math.min(3, devicePixelRatio || 1),
    W = cv.clientWidth,
    H = cv.clientHeight,
    c = cv.getContext('2d'),
    v = len(s.vel),
    /* その場の水平から測る */
    top = zenith(s.pos),
    up = (k: number) => Math.asin(Math.max(-1, Math.min(1, k))),
    body = up(dot(s.ax, top)),
    way = v > 1 ? up(dot(s.vel, top) / v) : null,
    out = { body: body * DEG, way: way === null ? null : way * DEG };
  if (!c || !W) return out;
  if (cv.width !== Math.round(W * r)) {
    cv.width = Math.round(W * r);
    cv.height = Math.round(H * r);
  }
  c.setTransform(r, 0, 0, r, 0, 0);
  c.clearRect(0, 0, W, H);
  const x = W / 2,
    y = H / 2,
    k = (Math.min(W, H) - 14) / LEN;
  /* 水平の線 */
  c.strokeStyle = 'rgb(255 255 255 / .35)';
  c.lineWidth = 1;
  c.setLineDash([3, 3]);
  c.beginPath();
  c.moveTo(3, y);
  c.lineTo(W - 3, y);
  c.stroke();
  c.setLineDash([]);
  c.fillStyle = 'rgb(255 255 255 / .75)';
  c.font = '500 10px system-ui,sans-serif';
  c.fillText('0°', W - 14, y - 4);
  if (way !== null) {
    const p = Math.cos(way),
      q = Math.sin(way),
      L = Math.min(W, H) / 2 - 3;
    c.strokeStyle = '#ff8a4c';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + p * L, y - q * L);
    c.moveTo(x + p * (L - 7) - q * 3.5, y - q * (L - 7) - p * 3.5);
    c.lineTo(x + p * L, y - q * L);
    c.lineTo(x + p * (L - 7) + q * 3.5, y - q * (L - 7) + p * 3.5);
    c.stroke();
  }
  /* 機体の輪郭 */
  const R = DIA * 0.85,
    F = R + 0.34,
    E = s.sep > 0 ? CUT : LEN - 0.8;
  c.save();
  c.translate(x, y);
  c.rotate(-body);
  c.scale(k, k);
  c.translate(-(s.sep > 0 ? CUT : LEN) / 2, 0);
  c.beginPath();
  c.moveTo(0, -F);
  c.lineTo(0.22, -F);
  c.lineTo(0.75, -R);
  c.lineTo(E, -R);
  if (s.sep > 0) c.lineTo(E, R);
  else {
    c.quadraticCurveTo(LEN - 0.25, -R * 0.8, LEN, 0);
    c.quadraticCurveTo(LEN - 0.25, R * 0.8, E, R);
  }
  c.lineTo(0.75, R);
  c.lineTo(0.22, F);
  c.lineTo(0, F);
  c.closePath();
  c.restore();
  c.strokeStyle = '#fff';
  c.lineWidth = 1.5;
  c.lineJoin = 'round';
  c.stroke();
  return out;
}
