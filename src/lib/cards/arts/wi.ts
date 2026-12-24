/** Wi-Fi: 家の中を斜め上から見て、2 台が交代で電波を出す。電波の輪は床の上を広がり、待つ端末の上で数が減る */
import { P, pl, r1, TAU } from '../draw';

/** 線で書いた数字。幅 1・高さ 2 の中の折れ線 */
const DIGIT: Record<string, number[][][]> = {
  1: [
    [
      [0.15, 0.35],
      [0.6, 0],
      [0.6, 2],
    ],
  ],
  2: [
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
      [0, 2],
      [1, 2],
    ],
  ],
  3: [
    [
      [0, 0],
      [1, 0],
      [1, 2],
      [0, 2],
    ],
    [
      [0.2, 1],
      [1, 1],
    ],
  ],
  4: [
    [
      [0, 0],
      [0, 1.15],
      [1, 1.15],
    ],
    [
      [1, 0],
      [1, 2],
    ],
  ],
};
const num = (c: string, s: number, x: number, y: number, k = 3.4): string => {
  if (s < 1) return '';
  const d = DIGIT[s].map((l) => pl(l.map(([a, b]) => [x - k / 2 + a * k, y + b * k]))).join('');
  return P('hl', d) + P(c, d);
};
export const loop = 4.2;
const T0 = 0.95;
type XY = [number, number];
const pt = (x: number, y: number, z = 0): XY => [45 + (y - x) * 5.9, 9.8 + (x + y) * 2.15 - z];
const poly = (a: XY[]): string => `${pl(a)}Z`;
const X = 6,
  Y = 11,
  H = 4;
const LAP: XY = [4.3, 2],
  PHO: XY = [3.4, 9],
  AP: XY = [2.1, 5];
/** 床の上だけに描く輪。中心 c、半径 r */
function ring(c: XY, r: number): string {
  let d = '',
    on = false;
  for (let i = 0; i <= 72; i++) {
    const a = (TAU * i) / 72,
      x = c[0] + r * Math.cos(a),
      y = c[1] + r * Math.sin(a),
      ok = x > 0.15 && x < X - 0.15 && y > 0.15 && y < Y - 0.15;
    if (ok) {
      const [u, v] = pt(x, y);
      d += `${on ? 'L' : 'M'}${r1(u)} ${r1(v)}`;
    }
    on = ok;
  }
  return d;
}
function waves(cls: string, c: XY, v: number, len: number): string {
  /* 送り終わると、最後の輪が外へ抜ける */
  let s = '';
  for (let k = 0; k < 7; k++) {
    const born = k * 0.22,
      r = (v - born) * 7.2;
    if (born > len || r < 0.9 || r > 11) continue;
    s += P(cls, ring(c, r), ` opacity="${r1(Math.max(0.15, 1 - r / 12))}"`);
  }
  return s;
}
const disk = (c: string, p: XY): string => {
  const [x, y] = pt(...p);
  return `<ellipse class="${c}" cx="${r1(x)}" cy="${r1(y)}" rx="7.5" ry="3.1"/>`;
};
const HOUSE =
  P('hd', poly([pt(0, 0, H), pt(0, Y, H), pt(0, Y), pt(X, Y), pt(X, 0), pt(X, 0, H)])) +
  P('fb', poly([pt(0, 0), pt(0, Y), pt(X, Y), pt(X, 0)]), ' opacity=".13"') +
  P('fc', poly([pt(0, 0, H), pt(X, 0, H), pt(X, 0), pt(0, 0)]), ' style="opacity:.2"') +
  P('fc', poly([pt(0, 0, H), pt(0, Y, H), pt(0, Y), pt(0, 0)]), ' style="opacity:.1"');
const EDGE = P(
  'c',
  `${poly([pt(0, 0, H), pt(0, Y, H), pt(0, Y), pt(X, Y), pt(X, 0), pt(X, 0, H)])}${pl([pt(X, 0), pt(0, 0), pt(0, Y)])}${pl([pt(0, 0), pt(0, 0, H)])}`,
);
function laptop(): string {
  const [x, y] = pt(...LAP);
  return (
    disk('fa', LAP) +
    P('fs', `M${r1(x - 4.5)} ${r1(y - 9)}L${r1(x + 3)} ${r1(y - 7)}V${r1(y - 0.8)}L${r1(x - 4.5)} ${r1(y - 2.6)}Z`) +
    P(
      'c',
      `M${r1(x - 4.5)} ${r1(y - 2.6)}L${r1(x - 7)} ${r1(y - 0.8)}L${r1(x + 0.6)} ${r1(y + 1.2)}L${r1(x + 3)} ${r1(y - 0.8)}`,
    )
  );
}
function phone(): string {
  const [x, y] = pt(...PHO);
  return (
    disk('fb', PHO) +
    P(
      'fs',
      `M${r1(x - 3.2)} ${r1(y - 11.8)}L${r1(x + 3.2)} ${r1(y - 10)}V${r1(y - 0.2)}L${r1(x - 3.2)} ${r1(y - 2)}Z`,
    ) +
    P('b', `M${r1(x - 1)} ${r1(y - 3.8)}l2 .6`)
  );
}
function router(ok: boolean): string {
  const [x, y] = pt(...AP);
  return (
    P('c', `M${r1(x - 3.6)} ${r1(y - 5)}V${r1(y - 13.5)}M${r1(x + 3.6)} ${r1(y - 4)}V${r1(y - 12.5)}`) +
    P('fs', `M${r1(x - 7.5)} ${r1(y - 6)}L${r1(x + 7.5)} ${r1(y - 3)}V${r1(y + 2.6)}L${r1(x - 7.5)} ${r1(y - 0.4)}Z`) +
    P('s3', `M${r1(x - 4)} ${r1(y - 2.4)}l3.4 .7`) +
    (ok
      ? P('hl', `M${r1(x - 4.5)} ${r1(y - 18.5)}l3.4 3.4l6.4 -7`) +
        P('s3 w', `M${r1(x - 4.5)} ${r1(y - 18.5)}l3.4 3.4l6.4 -7`)
      : '')
  );
}
export function art(t: number): string {
  const u = Math.round(((t + T0) % loop) * 1000) / 1000,
    second = u >= loop / 2,
    v = second ? u - loop / 2 : u,
    send = v < 1.1;
  const [lx, ly] = pt(...LAP),
    [px, py] = pt(...PHO),
    left = send ? 0 : Math.max(0, 3 - Math.floor((v - 1.45) / 0.22)),
    wait = v > 1.45;
  return (
    HOUSE +
    waves(second ? 'b' : 'a', second ? PHO : LAP, v, 1.1) +
    EDGE +
    router(v > 1.12 && v < 1.6) +
    laptop() +
    phone() +
    (wait && second ? num('a', left, lx - 1, ly - 18) : '') +
    (wait && !second ? num('b', left, px, py - 21) : '')
  );
}
