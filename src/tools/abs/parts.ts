/** 「ブレーキの中」の図の、車体・ペダル・ABS ユニット・前輪の断面・前輪 */
import { box, type G, type Ink, metal, pipe, TAU, valve } from './ink';
import { AX, type Inside, type Lay, X1, X2, XD, XP, YJ } from './layout';
import type { Stream } from './record';

const ROADC: Record<string, readonly [string, string]> = {
  dry: ['#868c90', '#666c70'],
  wet: ['#5f6a72', '#434d54'],
  gravel: ['#b9b0a0', '#8b8171'],
  snow: ['#eef3f7', '#bccad6'],
  ice: ['#c2d9e5', '#8fb2c6'],
};
/** 車体の切り口と路面 */
export function backdrop(g: G, L: Lay, k: Ink, o: Inside, x0: number, x1: number, gy: number): void {
  const [wx, wy, R] = L.wheel,
    H = L.H + 200,
    sky = g.createLinearGradient(0, 0, 0, gy);
  sky.addColorStop(0, k.dark ? '#20292f' : '#d5e2ea');
  sky.addColorStop(1, k.dark ? '#171d21' : '#eef2ee');
  g.fillStyle = sky;
  g.fillRect(x0, -200, x1 - x0, gy + 200);
  const [c1, c2] = ROADC[o.road.id],
    K = R / 0.31;
  g.fillStyle = c1;
  g.fillRect(x0, gy, x1 - x0, H - gy);
  g.save();
  g.beginPath();
  g.rect(x0, gy, x1 - x0, H - gy);
  g.clip();
  if (o.slip > 0.3 && o.v > 0.05) {
    g.fillStyle = o.road.id === 'snow' ? '#a9bac8' : o.road.id === 'ice' ? '#e8f2f7' : '#22292d';
    g.globalAlpha = Math.min(0.75, o.slip);
    g.fillRect(x0, gy, wx - x0, 5);
    g.globalAlpha = 1;
  }
  g.fillStyle = c2;
  const N = 120,
    pitch = 13,
    span = N * pitch,
    off = (((o.x * K) % span) + span) % span;
  for (let i = 0; i < N; i++) {
    const px = x0 + ((((i * pitch - off) % span) + span) % span),
      a = (i * 7919) % 17,
      b = (i * 104729) % 7;
    if (px > x1) continue;
    g.beginPath();
    g.ellipse(px, gy + 9 + a * 3.6, 3.5 + b * 0.7, 1.7 + b * 0.3, 0, 0, TAU);
    g.fill();
  }
  g.restore();
  /* 車体。前のガラスの付け根からボンネット・前の端・床まで */
  const A = R + (L.small ? 11 : 17),
    sill = gy - (L.small ? 18 : 25),
    ax = Math.sqrt(A * A - (sill - wy) ** 2),
    body = (): void => {
      g.beginPath();
      if (L.small) {
        g.moveTo(x0 - 20, 46);
        g.lineTo(60, 48);
        g.bezierCurveTo(236, 50, 366, 60, 378, 200);
        g.quadraticCurveTo(388, 300, 386, wy + 20);
        g.quadraticCurveTo(386, sill, 380, sill);
      } else {
        g.moveTo(x0 - 20, -300);
        g.lineTo(-44, -300);
        g.lineTo(214, 46);
        g.bezierCurveTo(520, 52, 860, 84, 1030, 142);
        g.quadraticCurveTo(1118, 176, 1130, 262);
        g.lineTo(1134, 396);
        g.quadraticCurveTo(1132, sill, 1116, sill);
      }
      g.lineTo(wx + ax, sill);
      g.arc(wx, wy, A, Math.atan2(sill - wy, ax), Math.atan2(sill - wy, -ax), true);
      g.lineTo(x0 - 20, sill);
      g.closePath();
    };
  body();
  g.fillStyle = k.bg;
  g.fill();
  g.save();
  g.globalAlpha = k.dark ? 0.2 : 0.13;
  g.fillStyle = k.col;
  g.fill();
  g.restore();
  g.strokeStyle = k.col;
  g.lineWidth = L.small ? 3.5 : 5;
  g.lineJoin = 'round';
  g.stroke();
  if (!L.small) {
    /* 室内と、エンジンルームとの仕切り */
    g.save();
    body();
    g.clip();
    g.fillStyle = k.dark ? 'rgb(255 255 255 / .06)' : 'rgb(255 255 255 / .6)';
    g.beginPath();
    g.moveTo(x0, -300);
    g.lineTo(166, -300);
    g.lineTo(166, 46);
    g.lineTo(166, 232);
    g.lineTo(122, 296);
    g.lineTo(x0, 296);
    g.fill();
    g.strokeStyle = k.dark ? '#7b868c' : '#87929a';
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(214, 48);
    g.lineTo(166, 58);
    g.lineTo(166, 232);
    g.lineTo(122, 296);
    g.lineTo(x0, 296);
    g.stroke();
    /* 前の明かり */
    g.beginPath();
    g.moveTo(1066, 176);
    g.quadraticCurveTo(1112, 194, 1124, 240);
    g.quadraticCurveTo(1088, 236, 1066, 176);
    g.fillStyle = k.dark ? '#c9b46b' : '#f6e6a8';
    g.fill();
    g.strokeStyle = k.ink2;
    g.lineWidth = 1.2;
    g.stroke();
    g.restore();
  }
}
/** ペダルからマスターシリンダーまで。踏むほど右へ押す */
export function pedal(g: G, p: number, cl: string, k: Ink): void {
  const e = Math.min(1, p),
    push = 10 * e,
    a = -0.13 * e;
  /* 腕の上の端が支点 */
  g.save();
  g.translate(64, -2);
  g.rotate(a);
  g.beginPath();
  g.moveTo(-7, 0);
  g.lineTo(-5, 60);
  g.quadraticCurveTo(-10, 120, -36, 152);
  g.lineTo(-24, 162);
  g.quadraticCurveTo(6, 126, 7, 60);
  g.lineTo(7, 0);
  g.closePath();
  g.fillStyle = metal(g, -8, 0, 10, 0);
  g.fill();
  g.strokeStyle = '#4c565d';
  g.lineWidth = 1.2;
  g.stroke();
  g.save();
  g.translate(-30, 157);
  g.rotate(0.72);
  box(g, -27, -6, 54, 13, 4, '#2c3338', '#14191c');
  for (let i = 0; i < 6; i++) box(g, -23 + i * 8, -8.5, 4, 5, 1, '#4d585f', '', 0);
  g.restore();
  g.restore();
  g.beginPath();
  g.arc(64, 0, 6, 0, TAU);
  g.fillStyle = '#59646c';
  g.fill();
  /* 踏む力の矢印 */
  if (e > 0.05) {
    g.save();
    g.translate(20 + push, 136);
    g.rotate(0.3);
    g.fillStyle = k.ink;
    g.globalAlpha = Math.min(1, e * 2);
    g.beginPath();
    g.moveTo(8, 8);
    g.lineTo(-10, 0);
    g.lineTo(-5, -4);
    g.lineTo(-22, -21);
    g.lineTo(-16, -27);
    g.lineTo(1, -10);
    g.lineTo(5, -15);
    g.closePath();
    g.fill();
    g.restore();
  }
  box(g, 66 + push * 0.4, 34, 60, 7, 3, metal(g, 0, 34, 0, 41), '#3a4349', 0.9);
  /* 倍力装置 */
  g.beginPath();
  g.moveTo(148, 2);
  g.quadraticCurveTo(128, 4, 126, 20);
  g.lineTo(126, 56);
  g.quadraticCurveTo(128, 72, 148, 74);
  g.lineTo(160, 74);
  g.quadraticCurveTo(178, 70, 180, 52);
  g.lineTo(180, 24);
  g.quadraticCurveTo(178, 6, 160, 2);
  g.closePath();
  g.fillStyle = metal(g, 0, 0, 0, 78, k.dark ? 0.55 : 0.62);
  g.fill();
  g.strokeStyle = '#2f383d';
  g.lineWidth = 1.3;
  g.stroke();
  g.strokeStyle = 'rgb(20 26 30 / .6)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(152, 3);
  g.lineTo(152, 73);
  g.stroke();
  /* 筒とピストン。室は前後 2 つ */
  box(g, 180, 22, 138, 32, 5, metal(g, 0, 22, 0, 54, 0.86));
  box(g, 188, 29, 126, 18, 2, cl, '#3f484e');
  box(g, 186, 29.5, 12 + push, 17, 1.5, metal(g, 0, 29, 0, 47), '#3a4349', 1);
  box(g, 246 + push * 0.8, 29.5, 10, 17, 1.5, metal(g, 0, 29, 0, 47), '#3a4349', 1);
}
/** ABS ユニットのうち前輪 1 つ分 */
export function unit(
  g: G,
  o: Inside,
  k: Ink,
  cl: string,
  cw: string,
  c0: string,
  { filling, dumping, pumping, back }: Stream,
): void {
  const body = g.createLinearGradient(34, 150, 340, 480);
  body.addColorStop(0, k.dark ? '#7d888f' : '#dfe3e2');
  body.addColorStop(1, k.dark ? '#59646b' : '#bcc4c6');
  box(g, 30, 156, 318, 336, 12, k.dark ? '#444e55' : '#8b969c', '#3f484e', 1.4);
  box(g, 36, 162, 306, 324, 9, body, '#5a656b', 0.8);
  g.save();
  g.beginPath();
  g.roundRect(36, 162, 306, 324, 9);
  g.clip();
  g.strokeStyle = k.dark ? 'rgb(255 255 255 / .07)' : 'rgb(40 50 56 / .09)';
  g.lineWidth = 1;
  g.beginPath();
  for (let i = -340; i < 320; i += 9) {
    g.moveTo(36 + i, 486);
    g.lineTo(36 + i + 324, 162);
  }
  g.stroke();
  g.restore();
  pipe(
    g,
    [
      [XP, 330],
      [XP, 190],
      [X1, 190],
    ],
    cl,
    pumping ? o.flowPump : null,
  );
  pipe(
    g,
    back
      ? [
          [X1, 190],
          [X1, 152],
        ]
      : [
          [X1, 152],
          [X1, 190],
        ],
    cl,
    null,
  );
  pipe(
    g,
    [
      [X1, 185],
      [X1, 292],
    ],
    cl,
    filling ? o.flowIn : null,
  );
  pipe(
    g,
    [
      [X1, 304],
      [X1, YJ],
    ],
    cw,
    filling ? o.flowIn : null,
  );
  pipe(
    g,
    [
      [X1, YJ],
      [X2, YJ],
    ],
    cw,
    dumping ? o.flowOut : null,
  );
  pipe(
    g,
    [
      [X2, YJ],
      [X2, 372],
    ],
    cw,
    null,
  );
  pipe(
    g,
    [
      [X2, 384],
      [X2, 432],
    ],
    c0,
    dumping ? o.flowOut : null,
  );
  pipe(
    g,
    [
      [X2, 446],
      [XP, 446],
      [XP, 366],
    ],
    c0,
    pumping ? o.flowPump : null,
  );
  pipe(
    g,
    dumping
      ? [
          [352, YJ],
          [X1, YJ],
        ]
      : [
          [X1, YJ],
          [352, YJ],
        ],
    cw,
    filling ? o.flowIn : dumping ? o.flowOut : null,
  );
  g.fillStyle = cw;
  g.fillRect(X1 - 5.5, YJ - 5.5, 11, 11);
  g.fillStyle = cl;
  g.fillRect(X1 - 5.5, 184.5, 11, 11);
  valve(g, X1, 292, o.inlet, o.inlet < 0.5);
  valve(g, X2, 372, o.outlet, o.outlet > 0.5);
  /* リザーバー */
  const fill = 3 + o.tank * 27;
  box(g, X2 - 44, 430, 88, 46, 4, '#4a545b', '#343d43');
  box(g, X2 - 41, 433, 82, fill, 2, c0, '', 0);
  box(g, X2 - 41, 433 + fill, 82, 7, 1.5, metal(g, X2 - 41, 0, X2 + 41, 0), '#3a4349', 0.8);
  g.strokeStyle = '#d5dce0';
  g.lineWidth = 1.6;
  g.beginPath();
  for (let i = 0; i <= 12; i++) g.lineTo(X2 - 34 + i * 5.7, i % 2 ? 441 + fill : 475);
  g.stroke();
  /* ポンプ */
  const pa = o.flowPump * 0.12;
  g.beginPath();
  g.arc(XP, 348, 23, 0, TAU);
  g.fillStyle = metal(g, XP - 23, 330, XP + 23, 366);
  g.fill();
  g.strokeStyle = '#3f484e';
  g.lineWidth = 1.4;
  g.stroke();
  g.beginPath();
  g.arc(XP + 5 * Math.cos(pa), 348 + 5 * Math.sin(pa), 12, 0, TAU);
  g.fillStyle = '#4a565d';
  g.fill();
  g.beginPath();
  g.arc(XP + 11 * Math.cos(pa), 348 + 11 * Math.sin(pa), 2.6, 0, TAU);
  g.fillStyle = '#f3c53a';
  g.fill();
}
/** 前輪まわりを、車の前から見て縦に切った図。左が車の内側。ピストンは内側に 1 つで、本体が横へ滑って外側のパッドも押す */
export function corner(g: G, o: Inside, k: Ink, cw: string, on: boolean): void {
  const gap = 4 * (1 - Math.min(1, o.p * 9)),
    y1 = 224,
    steel = '#5a656c',
    hatch = (x: number, y: number, w: number, h: number): void => {
      g.save();
      g.clip();
      g.strokeStyle = 'rgb(20 26 30 / .16)';
      g.lineWidth = 1;
      g.beginPath();
      for (let i = -h; i < w; i += 7) {
        g.moveTo(x + i, y + h);
        g.lineTo(x + i + h, y);
      }
      g.stroke();
      g.restore();
    };
  /* 駆動軸 */
  box(g, -22, AX - 8, 60, 16, 2, metal(g, 0, AX - 8, 0, AX + 8, 0.8), '#3a4349', 1);
  box(g, 6, AX - 17, 36, 34, 7, '#30393e', '#171c1f');
  /* ナックル */
  g.beginPath();
  g.moveTo(46, 98);
  g.lineTo(72, 98);
  g.lineTo(72, 136);
  g.lineTo(90, 148);
  g.lineTo(90, 162);
  g.lineTo(46, 162);
  g.closePath();
  g.moveTo(46, 214);
  g.lineTo(90, 214);
  g.lineTo(90, y1);
  g.lineTo(46, y1);
  g.closePath();
  g.fillStyle = k.dark ? '#6e7a81' : '#9ba6ab';
  g.fill();
  g.strokeStyle = '#3f484e';
  g.lineWidth = 1.2;
  g.stroke();
  hatch(40, 94, 60, 140);
  /* ハブと軸受 */
  box(g, 42, AX - 12, 92, 24, 2, metal(g, 0, AX - 12, 0, AX + 12), '#3a4349', 1);
  for (const s of [-1, 1])
    for (const bx of [62, 80]) {
      const b = g.createRadialGradient(bx - 2, AX + s * 19 - 2, 1, bx, AX + s * 19, 7);
      b.addColorStop(0, '#fff');
      b.addColorStop(1, '#66727a');
      g.beginPath();
      g.arc(bx, AX + s * 19, 6.4, 0, TAU);
      g.fillStyle = b;
      g.fill();
      g.strokeStyle = '#3a4349';
      g.lineWidth = 1;
      g.stroke();
    }
  box(g, 126, 140, 9, y1 - 140, 1.5, metal(g, 126, 0, 135, 0, 0.85), '#3a4349', 1);
  /* ディスク: 板 2 枚の間に風の通る溝。奥の羽根が回って動く */
  g.save();
  g.beginPath();
  g.rect(XD - 14, 34, 45, 92);
  g.clip();
  const vis = Math.max(0.12, 1 - Math.max(0, o.spin - 6) / 16);
  g.fillStyle = '#39434a';
  g.fillRect(XD - 5, 34, 10, 92);
  g.globalAlpha = vis;
  g.fillStyle = '#aeb8bd';
  const s = (((o.ang * 130) % 15) + 15) % 15;
  for (let i = -1; i < 8; i++) g.fillRect(XD - 5, 34 + i * 15 + s, 10, 5);
  g.globalAlpha = 1;
  g.restore();
  for (const x of [XD - 12, XD + 5]) box(g, x, 34, 7, 92, 1, metal(g, x, 0, x + 7, 0), '#3f484e', 1);
  /* ディスクの内側はハブに留まる */
  g.beginPath();
  g.moveTo(XD + 5, 118);
  g.lineTo(XD + 32, 118);
  g.lineTo(XD + 32, y1);
  g.lineTo(XD + 24, y1);
  g.lineTo(XD + 24, 126);
  g.lineTo(XD + 5, 126);
  g.closePath();
  g.fillStyle = metal(g, 0, 110, 0, 230, 0.94);
  g.fill();
  g.strokeStyle = '#3f484e';
  g.lineWidth = 1;
  g.stroke();
  for (const y of [154, 212]) box(g, XD + 32, y - 4, 13, 8, 1.5, metal(g, 0, y - 4, 0, y + 4, 0.8), '#3a4349', 0.8);
  /* 磁石の輪とセンサー */
  if (on) {
    for (const y of [AX - 27, AX + 12]) {
      g.save();
      g.beginPath();
      g.rect(46, y, 6, 15);
      g.clip();
      const m = (((o.ang * 26) % 10) + 10) % 10;
      for (let i = -2; i < 5; i++) {
        g.fillStyle = i % 2 ? '#d9b23c' : '#3b2f12';
        g.fillRect(46, y + i * 5 + (m % 10), 6, 5);
      }
      g.restore();
      g.strokeStyle = '#2a2208';
      g.lineWidth = 0.8;
      g.strokeRect(46, y, 6, 15);
    }
    box(g, 26, 154, 18, 13, 2.5, '#1c2327', '#000');
    box(g, 41, 157, 4, 7, 1, '#f3c53a', '#3d3210', 0.8);
  }
  /* 本体を支える棒 */
  box(g, 14, 103, 50, 6, 2.5, metal(g, 0, 103, 0, 109), '#3a4349', 0.9);
  /* キャリパーの本体 */
  g.save();
  g.translate(gap, 0);
  g.beginPath();
  g.moveTo(14, 20);
  g.quadraticCurveTo(14, 12, 24, 12);
  g.lineTo(146, 12);
  g.quadraticCurveTo(156, 12, 156, 24);
  g.lineTo(156, 94);
  g.quadraticCurveTo(156, 100, 150, 100);
  g.lineTo(138, 100);
  g.lineTo(138, 29);
  g.lineTo(84, 29);
  g.lineTo(84, 100);
  g.lineTo(8, 100);
  g.lineTo(8, 28);
  g.closePath();
  g.fillStyle = metal(g, 0, 8, 0, 104, k.dark ? 0.7 : 0.88);
  g.fill();
  g.strokeStyle = '#3f484e';
  g.lineWidth = 1.4;
  g.stroke();
  hatch(6, 8, 152, 96);
  /* 筒の中の液 */
  box(g, 20, 40, 64, 47, 2, cw, '#3f484e');
  g.fillStyle = cw;
  g.fillRect(6, 63 - 4.6, 18, 9.2);
  g.restore();
  /* ピストンとパッド */
  const f0 = XD - 12 - gap,
    f1 = XD + 12 + gap,
    hot = o.p > 0.05 && o.v > 0.05 ? Math.min(1, o.p) : 0,
    lining = `rgb(${Math.round(92 + 120 * hot)} ${Math.round(74 + 10 * hot)} ${Math.round(58 - 18 * hot)})`;
  box(g, f0 - 51, 41, 38, 45, 3, metal(g, 0, 41, 0, 86), '#3a4349', 1);
  for (const y of [38.5, 84.5]) box(g, 70 + gap, y, 6, 4, 0.5, '#1b2124', '', 0);
  box(g, f0 - 13, 34, 5, 60, 1, steel, '#2f383d', 0.8);
  box(g, f0 - 8, 36, 8, 56, 1, lining, '#3a2d22', 0.8);
  box(g, f1, 36, 8, 56, 1, lining, '#3a2d22', 0.8);
  box(g, f1 + 8, 34, 5, 60, 1, steel, '#2f383d', 0.8);
}
/** 前輪を右から見た図。中心は動かず、路面が後ろへ流れる */
export function tyre(g: G, cx: number, cy: number, R: number, o: Inside, k: Ink, cw: string): void {
  const u = R / 146,
    gy = cy + R,
    ring = (r: number, c: string | CanvasGradient): void => {
      g.beginPath();
      g.arc(cx, cy, r, 0, TAU);
      g.fillStyle = c;
      g.fill();
    },
    turn = (f: () => void): void => {
      g.save();
      g.translate(cx, cy);
      g.rotate(o.ang);
      f();
      g.restore();
    };
  g.fillStyle = 'rgb(0 0 0 / .25)';
  g.beginPath();
  g.ellipse(cx, gy + 3, R * 0.62, 6 * u, 0, 0, TAU);
  g.fill();
  const rub = g.createRadialGradient(cx, cy, R * 0.72, cx, cy, R);
  rub.addColorStop(0, '#15191b');
  rub.addColorStop(0.45, '#3a4246');
  rub.addColorStop(1, '#1b2023');
  ring(R, rub);
  turn(() => {
    g.strokeStyle = '#0c0f10';
    g.lineWidth = 3 * u;
    g.beginPath();
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * TAU;
      g.moveTo(Math.cos(a) * R * 0.93, Math.sin(a) * R * 0.93);
      g.lineTo(Math.cos(a + 0.04) * R, Math.sin(a + 0.04) * R);
    }
    g.stroke();
  });
  ring(R * 0.73, metal(g, cx - R * 0.7, cy - R * 0.7, cx + R * 0.7, cy + R * 0.7, 0.85));
  ring(R * 0.675, k.dark ? '#12171a' : '#2a3338');
  /* ディスク */
  const D = R * 0.55,
    steel = g.createConicGradient(0.6, cx, cy);
  for (let i = 0; i <= 8; i++) steel.addColorStop(i / 8, i % 2 ? '#8f9aa1' : '#e3e9ec');
  ring(D, steel);
  g.strokeStyle = '#4c565d';
  g.lineWidth = 1.2;
  g.stroke();
  ring(D * 0.56, '#6d787f');
  /* キャリパー（後ろ寄り） */
  const ca = Math.PI * 1.06;
  g.save();
  g.translate(cx + Math.cos(ca) * D * 0.86, cy + Math.sin(ca) * D * 0.86);
  g.rotate(ca + Math.PI / 2);
  g.scale(u, u);
  box(g, -38, -21, 76, 38, 10, metal(g, 0, -21, 0, 17, k.dark ? 0.72 : 0.92));
  box(g, -24, -13, 48, 20, 7, cw, '#3f484e', 1.6);
  g.restore();
  turn(() => {
    for (let i = 0; i < 5; i++) {
      g.rotate(TAU / 5);
      g.beginPath();
      g.moveTo(-9 * u, 0);
      g.lineTo(-8 * u, R * 0.3);
      g.lineTo(-13 * u, R * 0.7);
      g.lineTo(13 * u, R * 0.7);
      g.lineTo(8 * u, R * 0.3);
      g.lineTo(9 * u, 0);
      g.fillStyle = i ? '#c3cbd0' : '#f3c53a';
      g.fill();
      g.strokeStyle = '#3a444a';
      g.lineWidth = 1.2;
      g.stroke();
    }
  });
  ring(20 * u, '#c3cbd0');
  g.strokeStyle = '#3a444a';
  g.stroke();
  turn(() => {
    g.fillStyle = '#4a555c';
    for (let i = 0; i < 5; i++) {
      g.rotate(TAU / 5);
      g.beginPath();
      g.arc(0, 13 * u, 2.7 * u, 0, TAU);
      g.fill();
    }
  });
  ring(6 * u, '#59646c');
  /* 滑っている所 */
  if (o.slip > 0.03 && o.v > 0.05) {
    g.save();
    g.strokeStyle = o.slip > 0.4 ? k.bad : k.good;
    g.globalAlpha = 0.4 + 0.6 * Math.min(1, o.slip * 1.5);
    g.lineWidth = 3.4 * u;
    g.lineCap = 'round';
    g.beginPath();
    const n = 2 + Math.round(4 * Math.min(1, o.slip * 1.5));
    for (let i = 0; i < n; i++) {
      const y = gy - (4 + i * 5.5) * u,
        a = cx - (42 + i * 9 + ((o.x * 140 + i * 7) % 12)) * u;
      g.moveTo(a, y);
      g.lineTo(a - (18 + 62 * o.slip * (1 - i * 0.12)) * u, y);
    }
    g.stroke();
    g.restore();
  }
  /* 路面が車輪を引き止める力 */
  const F = (o.mu / Math.max(0.12, o.road.peak)) * 104 * u;
  if (F > 5 && o.v > 0.05) {
    const y = gy + 20 * u,
      a = cx + 52 * u,
      b = a - F;
    for (const [e, c] of [
      [3, '#fff'],
      [0, k.col],
    ] as const) {
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(a + e, y - 5 * u - e);
      g.lineTo(b, y - 5 * u - e);
      g.lineTo(b, y - 12 * u - e * 1.4);
      g.lineTo(b - 19 * u - e * 1.6, y);
      g.lineTo(b, y + 12 * u + e * 1.4);
      g.lineTo(b, y + 5 * u + e);
      g.lineTo(a + e, y + 5 * u + e);
      g.fill();
    }
  }
}
