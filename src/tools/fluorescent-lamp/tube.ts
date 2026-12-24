/** 蛍光管。遠くからはガラス管、近くでは切り口と電極が見える */
import type { View } from './camera';
import { CATHODE, RIN, ROUT } from './camera';
import { blend, type G, glow, ramp, rgba, shade, TAU, unit } from './pen';
import type { Scene } from './scene';
import { WEARS } from './wear';
import { PIN } from './wires';

/** 管の端・口金の手前で細くなる所と、そこの半径 */
const END = -286,
  NECK = -275,
  RNECK = 14.2;
/** 画面の外へはみ出して描く幅 [px] */
const OVER = 20;
/** 拡大の度合いで決まる、切り口の見え方。cut は手前のガラスが消えた度合い、deep は粉まで寄った度合い */
interface Look {
  z: number;
  cut: number;
  deep: number;
  /** 管の端の細くなった形を描くか */
  neck: boolean;
  /** 画面に見える管の左右の端 [px] */
  x0: number;
  x1: number;
}

/* ---------- 電極 ---------- */
/** 管の左の端の、ガラスの支え・導線・電極。mm で描き、右の端は左右を返して使う */
function electrodeEnd(g: G, right: boolean, heat: number, coated: number, broken: boolean): void {
  g.save();
  if (right) g.scale(-1, 1);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  stem(g);
  /* ピンから電極までの導線 */
  g.strokeStyle = '#8f9aa2';
  g.lineWidth = 0.7;
  for (const s of [-1, 1]) {
    g.beginPath();
    for (const [x, y] of [
      [-290, PIN],
      [-284, 4.6],
      [-272, 3.6],
      [-257, 3.6],
      [-246.6, 5],
      [-245.2, 5],
      [-245.4, 4.2],
    ])
      g.lineTo(x, y * s);
    g.stroke();
  }
  const hot = unit(heat);
  coil(g, hot, coated, broken);
  if (!broken) coating(g, hot, coated);
  g.restore();
}
/** ガラスの支え。先は平たくつぶして導線を通す */
function stem(g: G): void {
  const q = g.createLinearGradient(0, -6, 0, 6);
  q.addColorStop(0, 'rgb(190 220 230/.5)');
  q.addColorStop(0.35, 'rgb(150 186 200/.2)');
  q.addColorStop(1, 'rgb(170 204 216/.44)');
  g.fillStyle = q;
  g.strokeStyle = 'rgb(206 230 238/.6)';
  g.lineWidth = 0.3;
  g.beginPath();
  g.moveTo(-286, -14);
  g.bezierCurveTo(-284, -7.4, -281, -5.7, -277, -5.7);
  g.lineTo(-268, -5.7);
  g.bezierCurveTo(-265, -5.6, -265.5, -4.5, -263, -4.5);
  g.lineTo(-259.6, -4.5);
  g.quadraticCurveTo(-258.4, -4.5, -258.4, -3.4);
  g.lineTo(-258.4, 3.4);
  g.quadraticCurveTo(-258.4, 4.5, -259.6, 4.5);
  g.lineTo(-263, 4.5);
  g.bezierCurveTo(-265.5, 4.5, -265, 5.6, -268, 5.7);
  g.lineTo(-277, 5.7);
  g.bezierCurveTo(-281, 5.7, -284, 7.4, -286, 14);
  g.closePath();
  g.fill();
  g.stroke();
  /* 作るときに中の空気を抜いた細い管 */
  g.strokeStyle = 'rgb(206 230 238/.42)';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(-287, 1.7 * s);
    g.lineTo(-268, 1.7 * s);
    g.quadraticCurveTo(-266, 1.7 * s, -265, 3 * s);
    g.stroke();
  }
}
/** 細いコイルをさらに巻いた電極。切れた線は、切れ目の両側が垂れる */
function coil(g: G, hot: number, coated: number, broken: boolean): void {
  const n = 180,
    glowing = hot ** 1.3,
    gap = 0.085;
  for (const [w, c] of [
    [1.15, blend([74, 78, 82], [198, 70, 22], glowing)],
    [0.5 + 0.24 * coated, blend(blend([112, 118, 124], [216, 217, 211], coated), [255, 188, 104], glowing)],
  ] as const) {
    g.strokeStyle = rgba(c);
    g.lineWidth = w;
    g.beginPath();
    let pen = false;
    for (let i = 0; i <= n; i++) {
      const u = i / n,
        from = Math.abs(u - 0.5);
      if (broken && from < gap) {
        pen = false;
        continue;
      }
      const a = u * TAU * 7,
        edge = Math.min(1, u * 14, (1 - u) * 14),
        sag = broken ? Math.max(0, 1 - from * 3.4) ** 2 * 2.6 : 0,
        x = CATHODE + (1.35 * Math.cos(a) + 0.5 * Math.sin(u * Math.PI)) * edge + sag,
        y = -4.7 + 9.4 * u + 0.5 * Math.sin(a) * edge;
      if (pen) g.lineTo(x, y);
      else g.moveTo(x, y);
      pen = true;
    }
    g.stroke();
  }
}
/** コイルのすき間に塗った、電子を出す白い物質。減ると、まばらに残る */
function coating(g: G, hot: number, coated: number): void {
  g.fillStyle = rgba(blend([238, 240, 234], [255, 240, 214], hot));
  g.strokeStyle = rgba(blend([120, 126, 128], [206, 104, 44], hot));
  g.lineWidth = 0.16;
  [0.2, 0.5, 0.3, 0.9, 0.4, 0.6].forEach((need, i) => {
    if (coated < need) return;
    g.beginPath();
    g.ellipse(CATHODE + 0.3, -4.4 + (9.4 * (i + 1)) / 7, 1.75, 0.62, 0.12, 0, TAU);
    g.fill();
    g.stroke();
  });
}

/* ---------- 内側 ---------- */
/** 端で細くなる管の形 */
function outline(v: View, r: number, wall: number): void {
  const { g } = v,
    a = v.x(END),
    b = v.x(NECK + 0.5),
    c = v.x(NECK + 4.5),
    e = Math.min(v.x(-NECK), v.w + 2 * OVER),
    n = RNECK - wall;
  g.beginPath();
  g.moveTo(a, v.y(-n));
  g.lineTo(b, v.y(-n));
  g.quadraticCurveTo((b + c) / 2, v.y(-r), c, v.y(-r));
  g.lineTo(e, v.y(-r));
  g.lineTo(e, v.y(r));
  g.lineTo(c, v.y(r));
  g.quadraticCurveTo((b + c) / 2, v.y(r), b, v.y(n));
  g.lineTo(a, v.y(n));
  g.closePath();
}
/** 端の黒ずみの濃さ。電極の近くがいちばん濃く、中央へ向かって薄くなる。先に弱った左のほうが広い */
function soot(v: View, s: Scene, right: boolean, k: number): CanvasGradient {
  const to = s.wear === 'old' ? 218 : right ? 206 : 192,
    side = right ? 1 : -1,
    q = v.g.createLinearGradient(v.x(276 * side), 0, v.x(to * side), 0);
  for (const [t, a] of [
    [0, 0.66],
    [0.24, 0.9],
    [0.4, 1],
    [0.6, 0.6],
    [0.8, 0.17],
    [1, 0],
  ])
    q.addColorStop(t, rgba([36, 36, 45], a * k * WEARS[s.wear].soot));
  return q;
}
/** 管の内側を塗る。neck のときは端の形に合わせる */
function fillInside(v: View, k: Look): void {
  const { g } = v,
    top = Math.max(-OVER, v.y(-RIN)),
    low = Math.min(v.h + OVER, v.y(RIN));
  if (k.neck) outline(v, RIN, 0.9);
  else {
    g.beginPath();
    g.rect(k.x0, top, Math.max(0, k.x1 - k.x0), low - top);
  }
  g.fill();
}
function inside(v: View, s: Scene, k: Look): void {
  const { g } = v,
    glass = blend([255, 250, 232], [86, 90, 122], k.cut),
    base = blend([58, 66, 74], s.coat ? glass : [40, 48, 66], s.lit * (0.35 + 0.65 * s.light)),
    q = g.createLinearGradient(0, v.y(-RIN), 0, v.y(RIN));
  q.addColorStop(0, rgba(shade(base, 0.5)));
  q.addColorStop(0.45, rgba(base));
  q.addColorStop(1, rgba(shade(base, 0.55)));
  g.fillStyle = q;
  fillInside(v, k);
  if (WEARS[s.wear].soot && k.cut > 0.01 && k.deep < 1) {
    g.fillStyle = soot(v, s, false, 0.9 * k.cut * (1 - k.deep));
    fillInside(v, k);
  }
}
/** 放電の光。電極の前で弱く始まり、管の中へ続く */
function discharge(v: View, s: Scene, k: Look): void {
  if (s.lit <= 0.01) return;
  const { g } = v,
    q = g.createLinearGradient(0, v.y(-RIN), 0, v.y(RIN)),
    a = s.lit * (0.4 + 0.3 * Math.abs(Math.sin(s.phase))) * (1 - k.deep * 0.75);
  q.addColorStop(0, 'rgb(90 90 220/0)');
  q.addColorStop(0.5, rgba([104, 112, 236], a * 0.8));
  q.addColorStop(1, 'rgb(90 90 220/0)');
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = q;
  const from = v.x(CATHODE - 4),
    fade = 16 * v.s,
    top = Math.max(-OVER, v.y(-RIN)),
    h = Math.min(v.h + OVER, v.y(RIN)) - top,
    n = 24,
    x = Math.max(-OVER, from + fade),
    to = k.z < 0.6 ? Math.min(k.x1, v.x(242)) : k.x1;
  for (let i = 0; i < n; i++) {
    g.globalAlpha = ramp(0, 1, (i + 0.5) / n);
    g.fillRect(from + (fade * i) / n, top, fade / n + 0.02, h);
  }
  g.globalAlpha = 1;
  g.fillRect(x, top, Math.max(0, to - x), h);
  g.restore();
}
function electrodes(v: View, s: Scene, z: number): void {
  if (z >= 1.7) return;
  const { left, right } = WEARS[s.wear],
    both = z < 0.7;
  if (z < 1.35)
    v.inMm(() => {
      electrodeEnd(v.g, false, s.heat, left, s.wear === 'cut');
      if (both) electrodeEnd(v.g, true, s.heat, right, false);
    });
  for (const x of both ? [CATHODE, -CATHODE] : [CATHODE])
    glow(v.g, v.x(x), v.y(0), 13 * v.s, [255, 116, 40], 0.75 * unit(s.heat) ** 1.4 * (1 - s.lit * 0.55));
}

/* ---------- 手前のガラス ---------- */
function front(v: View, s: Scene, k: Look): void {
  const { g } = v,
    seen = 1 - k.cut,
    u = s.light;
  if (seen <= 0.01) return;
  const c = blend([122, 130, 136], s.coat ? [255, 253, 244] : [120, 132, 196], u),
    a = seen * (s.coat ? 0.93 : 0.35),
    q = g.createLinearGradient(0, v.y(-ROUT), 0, v.y(ROUT)),
    h = 2 * ROUT * v.s;
  q.addColorStop(0, rgba(shade(c, 0.62 + 0.38 * u), a));
  q.addColorStop(0.3, rgba(c, a));
  q.addColorStop(1, rgba(shade(c, 0.5 + 0.5 * u), a));
  g.fillStyle = q;
  g.beginPath();
  if (v.s < 30) g.roundRect(v.x(NECK), v.y(-ROUT), -2 * NECK * v.s, h, 2.6 * v.s);
  else g.rect(k.x0, v.y(-ROUT), k.x1 - k.x0, h);
  g.fill();
  /* 予熱の色はガラス越しに透ける */
  for (const x of [CATHODE, -CATHODE])
    glow(g, v.x(x), v.y(0), 30 * v.s, [255, 120, 44], 0.95 * unit(s.heat) ** 1.5 * (1 - s.lit) * seen);
  if (u > 0.01) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.shadowColor = rgba([255, 244, 208], 0.85 * u * seen);
    g.fillStyle = rgba([255, 250, 232], 0.5 * u * seen);
    for (const r of [26, 80]) {
      g.shadowBlur = r * v.s;
      g.fillRect(v.x(-274), v.y(2 - ROUT), 548 * v.s, (2 * ROUT - 4) * v.s);
    }
    g.restore();
  }
  if (WEARS[s.wear].soot)
    for (const right of [false, true]) {
      g.fillStyle = soot(v, s, right, seen * (right ? 0.72 : 1) * (1 - 0.1 * u));
      g.fillRect(v.x(right ? 190 : NECK), v.y(-ROUT), 85 * v.s, h);
    }
}

/* ---------- 切り口 ---------- */
/** ガラスと蛍光体の層の切り口 */
function walls(v: View, s: Scene, k: Look): void {
  if (k.cut <= 0.01) return;
  const x = k.neck ? Math.max(k.x0, v.x(NECK + 4.5)) : k.x0;
  for (const side of [-1, 1] as const) {
    const a = v.y(side * RIN),
      b = v.y(side * ROUT);
    if (Math.min(a, b) > v.h + 5 || Math.max(a, b) < -5) continue;
    glass(v, k, side, a, b, x);
    if (s.coat) coat(v, s, k, side, a, x);
  }
}
function glass(v: View, k: Look, side: -1 | 1, a: number, b: number, x: number): void {
  const { g } = v,
    top = Math.max(-5, Math.min(a, b)),
    q = g.createLinearGradient(k.x0, 0, k.x1, v.h * 0.7);
  for (const [t, w] of [
    [0, 0.3],
    [0.3, 0.44],
    [0.36, 0.56],
    [0.46, 0.4],
    [0.62, 0.36],
    [0.68, 0.48],
    [1, 0.3],
  ])
    q.addColorStop(t, rgba([142, 190, 206], w * k.cut));
  g.fillStyle = q;
  g.fillRect(x, top, k.x1 - x, Math.min(v.h + 5, Math.max(a, b)) - top);
  g.fillStyle = rgba([214, 238, 246], 0.75 * k.cut);
  g.fillRect(x, b - (side > 0 ? 1.4 : 0), k.x1 - x, 1.4);
  if (!k.neck) return;
  const end = v.x(END),
    from = v.x(NECK + 0.5),
    mid = (from + x) / 2;
  g.beginPath();
  g.moveTo(end, v.y(side * RNECK));
  g.lineTo(from, v.y(side * RNECK));
  g.quadraticCurveTo(mid, b, x, b);
  g.lineTo(x, a);
  g.quadraticCurveTo(mid, a, from, v.y(side * (RNECK - 0.9)));
  g.lineTo(end, v.y(side * (RNECK - 0.9)));
  g.closePath();
  g.fillStyle = rgba([142, 190, 206], 0.42 * k.cut);
  g.fill();
}
/** 蛍光体の層。実際の厚さでは見えない間は、2.4 px の厚さで描く */
function coat(v: View, s: Scene, k: Look, side: -1 | 1, a: number, x: number): void {
  const { g } = v,
    h = Math.max(0.02 * v.s, 2.4),
    w = k.x1 - x;
  g.fillStyle = rgba(blend([150, 158, 164], [255, 252, 238], s.lit), k.cut * (1 - ramp(1400, 3600, v.s)));
  g.fillRect(x, side > 0 ? a - h : a, w, h);
  if (!WEARS[s.wear].soot || k.deep >= 1) return;
  g.fillStyle = soot(v, s, false, k.cut * (1 - k.deep));
  g.fillRect(x, side > 0 ? a - h * 1.6 : a, w, h * 1.6);
  sootLayer(v, s.wear === 'old' ? 0.47 : 0.85, side, a, x, k.cut * (1 - k.deep));
}
/** 壁に付いた黒い粒の層。thick は厚さの目安 [mm] で、見えるように実際より厚い */
function sootLayer(v: View, thick: number, side: -1 | 1, a: number, x: number, alpha: number): void {
  const { g } = v,
    to = v.x(-206),
    depth = (px: number): number => {
      const u = (px - x) / (to - x),
        rough = 0.72 + 0.28 * Math.sin(px * 0.9) * Math.sin(px * 0.37 + side);
      return thick * v.s * ramp(0, 0.3, u) * (1 - ramp(0.42, 1, u)) * rough;
    };
  g.beginPath();
  g.moveTo(x, a);
  for (let px = x; px <= to; px += 2) g.lineTo(px, a - side * depth(px));
  g.lineTo(to, a);
  g.closePath();
  g.fillStyle = rgba([14, 13, 16], alpha);
  g.fill();
  g.strokeStyle = rgba([142, 134, 140], 0.7 * alpha);
  g.lineWidth = 1;
  g.stroke();
}

/* ---------- 口金とピン ---------- */
const CAP = 15.4;
function cap(g: G, open: boolean): void {
  g.beginPath();
  g.moveTo(-273.6, -CAP);
  g.lineTo(-287, -CAP);
  g.quadraticCurveTo(-290, -CAP, -290, 3.4 - CAP);
  g.lineTo(-290, CAP - 3.4);
  g.quadraticCurveTo(-290, CAP, -287, CAP);
  g.lineTo(-273.6, CAP);
  if (open) {
    g.strokeStyle = '#aab3b9';
    g.lineWidth = 0.9;
    g.stroke();
    /* ピンを金属の口金から絶縁する板 */
    g.fillStyle = '#3a4248';
    for (const y of [-PIN, PIN]) g.fillRect(-290.7, y - 3.6, 2.2, 7.2);
    return;
  }
  const q = g.createLinearGradient(0, -CAP, 0, CAP);
  q.addColorStop(0, '#79838a');
  q.addColorStop(0.28, '#eceff0');
  q.addColorStop(0.55, '#b3bbc0');
  q.addColorStop(1, '#5a646a');
  g.closePath();
  g.fillStyle = q;
  g.fill();
  g.fillStyle = 'rgb(20 26 32/.24)';
  g.fillRect(-275.2, -CAP, 0.7, 2 * CAP);
}
function pins(g: G): void {
  const q = g.createLinearGradient(0, -1.2, 0, 1.2);
  q.addColorStop(0, '#8d6d2e');
  q.addColorStop(0.4, '#efd48c');
  q.addColorStop(1, '#8d6d2e');
  for (const y of [-PIN, PIN]) {
    g.save();
    g.translate(0, y);
    g.fillStyle = q;
    g.beginPath();
    g.roundRect(-297.1, -1.2, 7.4, 2.4, 0.8);
    g.fill();
    g.restore();
  }
}
function ends(v: View, k: Look): void {
  if (v.x(-272) <= -10) return;
  const { g } = v;
  v.inMm(() => {
    for (const right of k.z > 0.6 ? [false] : [false, true]) {
      g.save();
      if (right) g.scale(-1, 1);
      cap(g, k.cut > 0.5 && !right);
      pins(g);
      g.restore();
    }
  });
}

export function drawTube(v: View, s: Scene): void {
  const { z } = v,
    k: Look = {
      z,
      cut: ramp(0.2, 0.62, z),
      deep: ramp(1.05, 1.5, z),
      neck: v.s < 60 && z > 0.05,
      x0: Math.max(-OVER, v.x(END)),
      x1: Math.min(v.w + OVER, v.x(-END)),
    };
  inside(v, s, k);
  discharge(v, s, k);
  electrodes(v, s, z);
  front(v, s, k);
  walls(v, s, k);
  ends(v, k);
}
