/** 景色の中の物: 送信塔・受信する人とアンテナ・舟・飛行機 */
import type { Ctx } from '@lib/radio/canvas';
import { TAU } from './dsp';
import type { Geometry } from './geometry';
import { lerp } from './mix';
import type { Palette } from './palette';
import { ANTENNAS, pattern } from './propagation';
import type { Setup, Station } from './scenes';

function line(q: Ctx, width: number, ...p: readonly (readonly [number, number])[]): void {
  q.lineWidth = width;
  q.beginPath();
  for (let i = 0; i < p.length; i += 2) {
    q.moveTo(...p[i]);
    q.lineTo(...p[i + 1]);
  }
  q.stroke();
}
function dot(q: Ctx, x: number, y: number, r: number): void {
  q.beginPath();
  q.arc(x, y, r, 0, TAU);
  q.fill();
}

/** 送信塔。先端のアンテナと点を局の色で塗る */
export function tower(q: Ctx, g: Geometry, c: Palette, t: Station, color: string): void {
  const x = g.x(t.x),
    y = g.ground - g.land(t.x),
    h = g.mastPx(t.h),
    half = Math.min(9, 4 + h * 0.06),
    top = y - h;
  q.strokeStyle = c.ink;
  line(q, 1.5, [x - half, y + 1], [x - 1.2, top + 8], [x + half, y + 1], [x + 1.2, top + 8]);
  const n = Math.max(2, Math.round((h - 8) / 8)),
    cross: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const wa = lerp(half, 1.2, i / n),
      wb = lerp(half, 1.2, (i + 1) / n),
      ya = lerp(y, top + 8, i / n),
      yb = lerp(y, top + 8, (i + 1) / n);
    cross.push([x - wa, ya], [x + wb, yb], [x + wa, ya], [x - wb, yb], [x - wb, yb], [x + wb, yb]);
  }
  line(q, 0.9, ...cross);
  q.strokeStyle = q.fillStyle = color;
  line(q, 3, [x, top + 9], [x, top - 2]);
  dot(q, x, top - 3, 3.2);
}

/** 受信する人と、持っているか立てたアンテナ。屋内の家は room の色で塗る */
export function person(q: Ctx, g: Geometry, c: Palette, rx: Setup['rx'], room: string): void {
  const ant = ANTENNAS[rx.ant],
    x = g.x(rx.x),
    y = g.ground - g.land(rx.x),
    tip = g.poleTip(rx),
    pole = ant.directional,
    /* 柱を立てるときは、人は柱の左に立つ */
    px = pole ? x - 13 : x - 4;
  q.lineCap = 'round';
  if (rx.indoor) {
    const roof = tip.y - 13,
      w = pole ? 31 : 23;
    q.fillStyle = room;
    q.strokeStyle = c.ink2;
    q.lineWidth = 1.5;
    q.beginPath();
    q.moveTo(x - w, y);
    q.lineTo(x - w, roof + 8);
    q.lineTo(x - 2, roof - 9);
    q.lineTo(x + w - 4, roof + 8);
    q.lineTo(x + w - 4, y);
    q.closePath();
    q.fill();
    q.stroke();
  }
  if (pole) {
    lobe(q, c, rx, tip.x, tip.y);
    q.strokeStyle = c.ink2;
    line(q, 2, [x, y], [tip.x, tip.y]);
  }
  q.fillStyle = q.strokeStyle = c.ink;
  dot(q, px, y - 22, 3.7);
  line(q, 5.5, [px, y - 15], [px, y - 9]);
  line(q, 2.4, [px - 1.6, y - 8], [px - 2, y], [px + 1.6, y - 8], [px + 2, y], [px + 1, y - 14], [px + 7, y - 12]);
  q.strokeStyle = q.fillStyle = c.ch1;
  if (rx.ant === 'cord') {
    q.lineWidth = 1.5;
    q.beginPath();
    q.moveTo(px + 3, y - 22);
    q.quadraticCurveTo(px + 9, y - 17, px + 8, y - 12);
    q.stroke();
    q.fillRect(px + 5, y - 13, 6, 5);
  } else {
    q.fillRect(px + 5, y - 15, 8, 6);
    if (!pole) line(q, 1.6, [px + 12, y - 15], [tip.x + 10, Math.min(tip.y, y - 26)]);
  }
  if (pole) antenna(q, rx, tip.x, tip.y);
}

/** アンテナの指向性の形 */
function lobe(q: Ctx, c: Palette, rx: Setup['rx'], x: number, y: number): void {
  q.beginPath();
  for (let d = 0; d <= 360; d += 4) {
    const a = (d * Math.PI) / 180,
      r = 8 + 38 * Math.max(0, 1 + pattern(ANTENNAS[rx.ant], d - rx.dir) / 24);
    q.lineTo(x + r * Math.cos(a), y - r * Math.sin(a));
  }
  q.closePath();
  q.fillStyle = c.dark ? 'rgb(242 194 48 / .16)' : 'rgb(154 108 0 / .16)';
  q.fill();
  q.strokeStyle = c.ch1;
  q.lineWidth = 1;
  q.globalAlpha = 0.7;
  q.stroke();
  q.globalAlpha = 1;
}

/** 柱の先のアンテナ。八木は素子を並べ、ダイポールは向きに直角な線にする */
function antenna(q: Ctx, rx: Setup['rx'], x: number, y: number): void {
  const a = (rx.dir * Math.PI) / 180,
    cos = Math.cos(a),
    sin = -Math.sin(a),
    n = ANTENNAS[rx.ant].elements;
  if (!n) {
    line(q, 2, [x - sin * 10, y + cos * 10], [x + sin * 10, y - cos * 10]);
    return;
  }
  const boom = 8 + n * 3,
    rods: [number, number][] = [];
  line(q, 2, [x - (cos * boom) / 2, y - (sin * boom) / 2], [x + (cos * boom) / 2, y + (sin * boom) / 2]);
  for (let i = 0; i < n; i++) {
    const u = (i / (n - 1) - 0.5) * boom,
      half = 7.5 - i * (3 / n);
    rods.push(
      [x + cos * u - sin * half, y + sin * u + cos * half],
      [x + cos * u + sin * half, y + sin * u - cos * half],
    );
  }
  line(q, 1.6, ...rods);
}

/** 水の上の人が乗る舟 */
export function boat(q: Ctx, g: Geometry, c: Palette, km: number): void {
  const x = g.x(km),
    y = g.ground;
  q.fillStyle = c.wall;
  q.strokeStyle = c.ink;
  q.lineWidth = 1.3;
  q.lineJoin = 'round';
  q.beginPath();
  q.moveTo(x - 19, y - 5);
  q.lineTo(x + 19, y - 5);
  q.lineTo(x + 13, y + 4);
  q.lineTo(x - 13, y + 4);
  q.closePath();
  q.fill();
  q.stroke();
}

/** 飛行機。上っている間は機首を上げる */
export function plane(q: Ctx, c: Palette, x: number, y: number, climbing: boolean): void {
  q.save();
  q.translate(x, y);
  if (climbing) q.rotate(-0.2);
  q.fillStyle = c.ink;
  q.beginPath();
  q.ellipse(0, 0, 14, 2.7, 0, 0, TAU);
  q.fill();
  for (const part of [
    [3, 0, -5, 7, -8, 7, -3, 0],
    [-9, 0, -14, -7, -11.5, -7, -5, -1],
  ]) {
    q.beginPath();
    for (let i = 0; i < part.length; i += 2) q.lineTo(part[i], part[i + 1]);
    q.fill();
  }
  q.restore();
}
