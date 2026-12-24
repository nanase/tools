/** 天井に付けた器具の図（管を除く）と、端から見た断面 */
import type { View } from './camera';
import { ROUT } from './camera';
import { starterBulb, starterCap } from './parts';
import { blend, block, disc, font, type G, glow, HALO, INK, LEAD, line, rgba, shade, text } from './pen';
import type { Scene } from './scene';
import { BALLAST, BASE, CABLE, CEILING, EDGE, PIN, STARTER, SWITCH, TERMINAL, WIRES } from './wires';

const SLOT = 'rgb(20 26 32/.55)',
  STEEL = '#a7b0b6',
  BRASS = '#c7a157';
/** 部屋の明るさ u で、暗い所の色から明るい所の色へ */
const lit = blend;

function room(v: View, u: number): void {
  const { g, w, h } = v,
    top = v.y(CEILING);
  g.fillStyle = rgba(lit([17, 22, 28], [132, 129, 120], u));
  g.fillRect(0, 0, w, h);
  if (top > 0) {
    g.fillStyle = rgba(lit([26, 32, 39], [186, 183, 172], u));
    g.fillRect(0, 0, w, top);
  }
  if (u <= 0.01) return;
  g.save();
  g.translate(v.x(0), v.y(20));
  g.scale(1, 0.46);
  glow(g, 0, 0, 400 * v.s, [255, 246, 218], 0.6 * u);
  g.restore();
}
/** 天井に留める鉄板の本体と、反射板の切り口 */
function body(g: G, u: number): void {
  const paint = rgba(lit([150, 157, 162], [240, 240, 234], 0.2 + 0.8 * u)),
    zinc = lit([84, 92, 98], [112, 119, 122], u);
  g.fillStyle = rgba(lit([50, 57, 63], [72, 78, 82], u));
  g.fillRect(-EDGE, CEILING, 2 * EDGE, BASE - CEILING);
  g.fillStyle = rgba(shade(zinc, 0.78));
  g.fillRect(-EDGE + 3, CEILING, 2 * EDGE - 6, 31);
  g.fillStyle = rgba(shade(zinc, 1.05));
  g.fillRect(-EDGE + 3, CEILING + 29.6, 2 * EDGE - 6, 1.4);
  g.fillStyle = rgba(shade(zinc, 1.5));
  g.fillRect(-EDGE + 1.6, CEILING, 2 * EDGE - 3.2, 1.6);
  g.fillStyle = paint;
  for (const x of [-EDGE, EDGE - 1.6]) g.fillRect(x, CEILING, 1.6, BASE - CEILING);
  /* 底の板には、ソケットと点灯管の穴がある */
  for (const [x0, x1] of [
    [-EDGE, -311],
    [-290.5, STARTER.x - 11],
    [STARTER.x + 11, 290.5],
    [311, EDGE],
  ])
    g.fillRect(x0, BASE - 1.6, x1 - x0, 1.6);
}
/** 天井に留めるねじと、反射板を留めるつまみねじ */
function screws(g: G, white: readonly number[]): void {
  for (const x of [-200, 200]) {
    g.fillStyle = STEEL;
    g.fillRect(x - 5, CEILING + 1.6, 10, 4.6);
    g.fillRect(x - 2.4, CEILING + 6.2, 4.8, 3);
    g.fillStyle = 'rgb(20 26 32/.4)';
    g.fillRect(x - 1.7, CEILING + 1.6, 0.6, 4.6);
    g.fillRect(x + 1.1, CEILING + 1.6, 0.6, 4.6);
  }
  for (const x of [-236, 236]) {
    g.fillStyle = '#8f999f';
    g.fillRect(x - 1.6, CEILING + 29.6, 3.2, BASE - CEILING - 29.6);
    block(g, x - 5, BASE, 10, 5.4, 1.6, white);
    g.fillStyle = 'rgb(20 26 32/.28)';
    for (let k = -3; k < 4; k += 2) g.fillRect(x + k - 0.3, BASE + 1, 0.6, 4);
  }
}
/** 切って見せた、左右のソケットとピンを受ける金具 */
function sockets(g: G, u: number, white: readonly number[]): void {
  for (const left of [true, false]) {
    block(g, left ? -310 : 291, -48, 19, 68, 4, white);
    g.fillStyle = rgba(lit([58, 64, 69], [92, 97, 99], u));
    g.beginPath();
    g.roundRect(left ? -307 : 293, -45, 14, 61, 2);
    g.fill();
    g.fillStyle = BRASS;
    for (const [y, x] of [
      [-PIN, 297.5],
      [PIN, 303],
    ]) {
      g.fillRect((left ? -x : x) - 0.9, y - 13, 1.8, 14.6);
      for (const dy of [-1.9, 0.9]) g.fillRect(left ? -x : 293, y + dy, x - 293, 1.1);
    }
  }
}
function wires(g: G, u: number): void {
  g.lineCap = 'butt';
  CABLE.trace(g);
  for (const [w, c] of [
    [10.4, '#59636b'],
    [8.8, '#929ca3'],
  ] as const) {
    g.strokeStyle = c;
    g.lineWidth = w;
    g.stroke();
  }
  g.lineCap = 'round';
  for (const { path, dark } of WIRES) {
    path.trace(g);
    g.strokeStyle = dark ? 'rgb(214 220 224/.7)' : 'rgb(18 24 29/.75)';
    g.lineWidth = 3.4;
    g.stroke();
    g.strokeStyle = dark ? '#2b3238' : rgba(lit([176, 182, 184], [226, 226, 220], u));
    g.lineWidth = 2.3;
    g.stroke();
  }
}
function terminal(g: G, white: readonly number[]): void {
  const { x, y, w, h } = TERMINAL;
  block(g, x, y, w, h, 1.6, white);
  g.fillStyle = SLOT;
  for (const yy of [-73.6, -67.6]) for (const xx of [x + 5, x + w - 11]) g.fillRect(xx, yy, 6, 2);
}
function pullSwitch(g: G, white: readonly number[]): void {
  const { x, y, w, h } = SWITCH;
  block(g, -154.6, y + h, 5.2, BASE - y - h, 0.6, [150, 158, 164]);
  block(g, x, y, w, h, 2, white);
  g.fillStyle = 'rgb(20 26 32/.3)';
  g.fillRect(x + 3, y + 6, w - 6, 0.7);
  block(g, -156.5, BASE - 1.6, 9, 5, 1, [170, 178, 184]);
}
/** 安定器の外側。取付板・鉄板を重ねた鉄心・下へふくらむ巻線・樹脂の部分・端子 */
function ballastCase(g: G, white: readonly number[]): void {
  const { x, y, w, h } = BALLAST;
  block(g, x, y, w, 2.4, 0.4, [176, 184, 190]);
  for (const dx of [22, 60]) block(g, x + dx, y + 2.4, 8, 4, 0.4, [160, 168, 174]);
  block(g, x + 22, y + 4, 46, h - 4, 1.4, [206, 204, 190]);
  block(g, x + 12, y + 6.4, 66, 16.6, 0.6, [136, 146, 153]);
  g.fillStyle = 'rgb(20 26 32/.3)';
  for (let k = 1; k < 9; k++) g.fillRect(x + 12, y + 6.4 + k * 1.84, 66, 0.5);
  block(g, x + 5, y + 4, 10, h - 6, 1.2, white);
  block(g, x + 75, y + 3, 21, h - 4, 1.4, white);
  g.fillStyle = SLOT;
  for (const dy of [8.2, 19.2]) g.fillRect(x + 80, y + dy, 7, 2);
}
/** 点灯管は、切って見せた筒形のソケットに下からねじ込む。先だけが器具の外へ出る */
function starterUnit(g: G, white: readonly number[]): void {
  const { x, y } = STARTER;
  g.save();
  g.translate(x, y);
  starterCap(g);
  starterBulb(g);
  g.fillStyle = 'rgb(206 222 226/.72)';
  g.fill();
  g.strokeStyle = 'rgb(238 246 248/.9)';
  g.lineWidth = 0.8;
  g.stroke();
  g.fillStyle = 'rgb(52 60 66/.8)';
  g.fillRect(-2.6, 2, 1.1, 9);
  g.fillRect(1.6, 2, 1.1, 8);
  g.fillStyle = 'rgb(255 255 255/.6)';
  g.fillRect(-6, 3, 1.5, 12);
  g.restore();
  for (const dx of [-13, 10]) block(g, x + dx, -65, 3, 24, 0.8, white);
  block(g, x - 13, -66, 26, 3, 1, white);
  /* ねじの側と先の接点に触れる金具 */
  g.fillStyle = '#d9b060';
  g.fillRect(x - 13.6, -51.8, 5, 1.6);
  g.fillRect(x - 9.8, -53, 1.5, 9);
  g.fillRect(x - 2, -61.8, 16, 1.6);
  g.fillRect(x - 2, -61.8, 4, 3);
  g.fillStyle = STEEL;
  g.fillRect(x - 1.4, CEILING + 1.6, 2.8, 13.4);
}
export function drawFixture(v: View, u: number): void {
  const { g } = v,
    white = lit([196, 200, 200], [238, 238, 232], u);
  room(v, u);
  v.inMm(() => {
    g.lineJoin = 'round';
    g.lineCap = 'round';
    body(g, u);
    screws(g, white);
    sockets(g, u, white);
    wires(g, u);
    terminal(g, white);
    pullSwitch(g, white);
    ballastCase(g, white);
    starterUnit(g, white);
  });
}

/* ---------- 端から見た断面 ---------- */
const CUT = '#1c242b';
function reflector(g: G): void {
  g.beginPath();
  for (const [x, y] of [
    [-64, CEILING],
    [-64, CEILING + 12],
    [-29, BASE],
    [29, BASE],
    [64, CEILING + 12],
    [64, CEILING],
  ])
    g.lineTo(x, y);
}
function section(g: G, s: Scene): void {
  const u = s.light;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.fillStyle = 'rgb(255 255 255/.16)';
  g.fillRect(-78, CEILING - 6, 156, 6);
  reflector(g);
  g.fillStyle = CUT;
  g.fill();
  /* 奥のソケット */
  g.fillStyle = rgba(lit([112, 118, 122], [170, 171, 167], u));
  g.beginPath();
  g.moveTo(-19, BASE);
  g.lineTo(-19, 3);
  g.arc(0, 1, 19, Math.PI, 0, true);
  g.lineTo(19, BASE);
  g.fill();
  /* 本体 */
  g.strokeStyle = '#a9b3ba';
  g.lineWidth = 1.8;
  g.beginPath();
  for (const [x, y] of [
    [-43, 31],
    [-38, 31],
    [-38, 1],
    [38, 1],
    [38, 15],
  ])
    g.lineTo(x, CEILING + y);
  g.stroke();
  /* 安定器。中央の鉄心をコイルが囲み、左右に外側の鉄心がある */
  g.fillStyle = '#b4bdc3';
  g.fillRect(-24, CEILING + 2, 44, 1.8);
  g.fillStyle = '#c8713a';
  g.fillRect(-13.5, CEILING + 5, 23, 24);
  g.fillStyle = '#939ea6';
  for (const [x, w] of [
    [-21, 7],
    [10, 7],
    [-7.5, 11],
  ])
    g.fillRect(x, CEILING + 8.5, w, 17);
  /* 反射板。点灯管の穴だけ切れている */
  reflector(g);
  g.strokeStyle = rgba(lit([178, 185, 190], [246, 246, 240], u));
  g.lineWidth = 2;
  g.stroke();
  g.strokeStyle = CUT;
  g.lineWidth = 3.4;
  g.lineCap = 'butt';
  g.beginPath();
  g.moveTo(21.5, BASE);
  g.lineTo(29, BASE);
  g.lineTo(39.5, BASE - 13);
  g.stroke();
  /* 点灯管 */
  g.save();
  g.translate(30.5, STARTER.y);
  starterCap(g);
  starterBulb(g);
  g.fillStyle = 'rgb(206 222 226/.85)';
  g.fill();
  g.restore();
  g.strokeStyle = '#dfe3e2';
  g.lineWidth = 1.8;
  g.beginPath();
  g.moveTo(20, -42);
  g.lineTo(20, -60);
  g.lineTo(36.4, -60);
  g.stroke();
  /* 管 */
  g.fillStyle = rgba(lit([104, 113, 120], s.coat ? [255, 252, 238] : [126, 136, 204], u));
  disc(g, 0, 0, ROUT);
  g.fill();
  g.strokeStyle = '#eef3f5';
  g.lineWidth = 1.2;
  g.stroke();
}
/** 点灯管が管の横にあることと、反射板の形を見せる */
export function drawSection(v: View, s: Scene): void {
  const { g, phone } = v,
    x = phone ? 55 : v.w * 0.105,
    y = phone ? 284 : v.h * 0.79,
    m = phone ? 0.68 : 1.42;
  g.save();
  g.translate(x, y);
  g.scale(m, m);
  section(g, s);
  g.restore();
  if (!phone)
    for (const [name, ax, ay, ty] of [
      ['安定器', 13, -68, -68],
      ['点灯管', 38, -27, -27],
      ['管', 15, 4, 4],
    ] as const) {
      const tx = x + 74 * m;
      g.strokeStyle = LEAD;
      g.lineWidth = 1.1;
      line(g, x + ax * m, y + ay * m, tx - 4, y + ty * m);
      text(g, name, tx, y + ty * m, { font: font(12.5, 500), halo: HALO });
    }
  text(g, phone ? '端から見た断面' : '端から見た器具の断面', x, y + 22 * m + (phone ? 13 : 18), {
    font: font(phone ? 11 : 13.5, 700),
    align: 'center',
    color: INK,
    halo: HALO,
  });
}
