/** 運転席から見た窓の縁・計器・ハンドル・吊るした飾り。大きさを四角に合わせるので、小さい画面でも同じ絵になる */
import type { Shot } from './drive';
import { disc, type G2, hoop, plate, shade, TAU } from './ink';
import type { Rect } from './view';

/** 木と革を巻いた 3 本スポークのハンドル。右へ切ると時計回り。真上の黄色い革が切った角の目印になる */
function wheel(g: G2, x: number, y: number, r: number, deg: number): void {
  const a = (deg * Math.PI) / 180,
    rim = r * 0.9,
    w = r * 0.2,
    up = -Math.PI / 2;
  g.save();
  g.translate(x, y);
  g.lineCap = 'butt';
  /* まっすぐのときの位置と、そこから切った角 */
  g.strokeStyle = '#fff';
  g.lineWidth = Math.max(1.5, r * 0.035);
  g.beginPath();
  g.moveTo(0, -r * 1.07);
  g.lineTo(0, -r * 1.24);
  g.stroke();
  if (Math.abs(deg) > 0.8)
    hoop(g, r * 1.13, Math.max(2.5, r * 0.07), '#ffc93c', up + Math.min(0, a), up + Math.max(0, a));
  g.rotate(a);
  for (const q of [0, Math.PI / 2, Math.PI]) spoke(g, r, rim - w * 0.3, q);
  /* 握り: 木目を重ねた輪と鋲 */
  hoop(g, rim, w * 1.12, '#2b1508');
  hoop(g, rim, w * 0.94, '#7c3f1a');
  hoop(g, rim + w * 0.17, w * 0.3, '#a4602c');
  hoop(g, rim + w * 0.24, w * 0.1, 'rgba(255,214,160,.7)');
  hoop(g, rim - w * 0.26, w * 0.14, '#532810');
  if (r > 22)
    for (let i = 0; i < 20; i++) {
      const q = ((i + 0.5) / 20) * TAU;
      disc(g, Math.cos(q) * rim, Math.sin(q) * rim, Math.max(0.7, r * 0.016), '#f0cf8e');
    }
  /* 左右の手元と真上の革 */
  for (const q of [0, Math.PI]) {
    hoop(g, rim, w * 1.14, '#23282c', q - 0.3, q + 0.3);
    if (r <= 40) continue;
    g.setLineDash([3, 3]);
    hoop(g, rim, 1.2, '#d8b27a', q - 0.27, q + 0.27);
    g.setLineDash([]);
  }
  hoop(g, rim, w * 1.2, '#7a5600', up - 0.17, up + 0.17);
  hoop(g, rim, w * 1.06, '#ffc93c', up - 0.145, up + 0.145);
  hub(g, r);
  g.restore();
}
/** 中心から外へ細くなる金属の板と、軽くする穴 */
function spoke(g: G2, r: number, end: number, turn: number): void {
  g.save();
  g.rotate(turn);
  g.fillStyle = shade(g.createLinearGradient(0, -r * 0.12, 0, r * 0.12), [
    [0, '#f1f3f3'],
    [0.45, '#c3c9cc'],
    [1, '#868e93'],
  ]);
  g.strokeStyle = '#4b5358';
  g.lineWidth = Math.max(0.8, r * 0.012);
  g.beginPath();
  g.moveTo(r * 0.2, -r * 0.13);
  g.lineTo(end, -r * 0.075);
  g.lineTo(end, r * 0.075);
  g.lineTo(r * 0.2, r * 0.13);
  g.closePath();
  g.fill();
  g.stroke();
  for (const [i, f] of [0.4, 0.53, 0.65].entries()) disc(g, r * f, 0, r * (0.05 - i * 0.008), '#30383d');
  g.restore();
}
/** 花の模様が付いた中心のボタン */
function hub(g: G2, r: number): void {
  disc(g, 0, 0, r * 0.29, '#4b5358');
  disc(g, 0, 0, r * 0.27, '#d5dadc');
  const face = shade(g.createRadialGradient(-r * 0.07, -r * 0.08, 0, 0, 0, r * 0.23), [
    [0, '#4a565d'],
    [1, '#171d21'],
  ]);
  disc(g, 0, 0, r * 0.225, face);
  g.fillStyle = '#e3bb62';
  for (let i = 0; i < 8; i++) {
    g.beginPath();
    g.ellipse(
      Math.sin((i / 8) * TAU) * r * 0.1,
      -Math.cos((i / 8) * TAU) * r * 0.1,
      r * 0.03,
      r * 0.06,
      (i / 8) * TAU,
      0,
      TAU,
    );
    g.fill();
  }
  disc(g, 0, 0, r * 0.03, '#b5402f');
}

/** 吊るした手まり。l は全体の長さ、a は振れた角 [rad]。点線は揺れていないときの位置 */
function charm(g: G2, x: number, y: number, l: number, a: number, ink: string): void {
  const r = l * 0.165,
    mid = l * 0.52;
  g.save();
  g.translate(x, y);
  g.save();
  g.strokeStyle = ink;
  g.globalAlpha = 0.55;
  g.lineWidth = 1.2;
  g.setLineDash([2, 3]);
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(0, l * 1.06);
  g.stroke();
  g.restore();
  g.rotate(a);
  cord(g, mid - r, l);
  disc(g, 0, mid - r - l * 0.1, l * 0.032, '#2f8f86');
  disc(g, 0, mid - r - l * 0.035, l * 0.042, '#f0c65a');
  g.save();
  g.translate(0, mid + r);
  /* 房は手まりより遅れて振れる */
  g.rotate(a * 0.3);
  tassel(g, l);
  g.restore();
  g.translate(0, mid);
  temari(g, r);
  g.restore();
}
/** 2 色の組みひも */
function cord(g: G2, end: number, l: number): void {
  g.lineWidth = Math.max(1.8, l * 0.026);
  for (const col of ['#8f1f30', '#f0c65a']) {
    g.strokeStyle = col;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, end);
    g.stroke();
    g.lineWidth *= 0.5;
    g.setLineDash([l * 0.025, l * 0.025]);
  }
  g.setLineDash([]);
}
function tassel(g: G2, l: number): void {
  const long = l * 0.3;
  g.lineWidth = Math.max(1, l * 0.018);
  for (let i = -4; i <= 4; i++) {
    g.strokeStyle = i % 2 ? '#d8485a' : '#a8253a';
    g.beginPath();
    g.moveTo(i * l * 0.007, l * 0.03);
    g.quadraticCurveTo(i * l * 0.013, long * 0.6, i * l * 0.017, long);
    g.stroke();
  }
  plate(g, -l * 0.04, -l * 0.005, l * 0.08, l * 0.05, l * 0.012, '#f0c65a');
}
/** 菊の模様を糸で刺した玉 */
function temari(g: G2, r: number): void {
  g.save();
  disc(g, 0, 0, r, '#b3263a');
  g.clip();
  g.lineWidth = Math.max(0.7, r * 0.05);
  for (let i = 0; i < 8; i++) {
    g.save();
    g.rotate((i / 8) * TAU + 0.2);
    g.fillStyle = i % 2 ? '#f6ecd6' : '#f0b93a';
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(r * 0.36, -r * 0.45, 0, -r * 0.98);
    g.quadraticCurveTo(-r * 0.36, -r * 0.45, 0, 0);
    g.fill();
    g.strokeStyle = i % 2 ? '#2f8f86' : '#8f1f30';
    g.beginPath();
    g.moveTo(0, -r * 0.2);
    g.lineTo(0, -r * 0.8);
    g.stroke();
    g.restore();
  }
  disc(g, 0, 0, r * 0.15, '#1d5f7c');
  const light = shade(g.createRadialGradient(-r * 0.4, -r * 0.45, r * 0.1, 0, 0, r * 1.05), [
    [0, 'rgba(255,255,255,.4)'],
    [0.4, 'rgba(255,255,255,0)'],
    [1, 'rgba(40,0,10,.45)'],
  ]);
  disc(g, 0, 0, r, light);
  g.restore();
  hoop(g, r, Math.max(0.9, r * 0.06), '#5c1220');
}

/** 速度計。目盛りは 0〜140 km/h */
function meter(g: G2, x: number, y: number, r: number, kmh: number): void {
  disc(g, x, y, r * 1.08, '#aab2b6');
  disc(g, x, y, r, '#0c1114');
  const ray = (k: number, from: number, to: number): void => {
    const a = Math.PI * (0.8 + 1.4 * (k / 140));
    g.beginPath();
    g.moveTo(x + Math.cos(a) * r * from, y + Math.sin(a) * r * from);
    g.lineTo(x + Math.cos(a) * r * to, y + Math.sin(a) * r * to);
    g.stroke();
  };
  g.strokeStyle = '#e9ece8';
  g.lineWidth = Math.max(0.8, r * 0.04);
  for (let k = 0; k <= 140; k += 20) ray(k, 0.92, 0.74);
  g.strokeStyle = '#ff7a3c';
  g.lineWidth = Math.max(1.4, r * 0.07);
  g.lineCap = 'round';
  ray(Math.min(140, kmh), 0, 0.82);
}
/** 後ろの空と地面が映るルームミラー */
function mirror(g: G2, x: number, y: number, w: number, h: number, edge: number, dark: boolean): void {
  plate(g, x - w / 2, y, w, h, h * 0.35, '#14191c');
  const view = shade(
    g.createLinearGradient(0, y, 0, y + h),
    dark
      ? [
          [0, '#26313b'],
          [0.55, '#1c252c'],
          [0.58, '#2b3136'],
          [1, '#1f2428'],
        ]
      : [
          [0, '#a9cbe0'],
          [0.55, '#dbe9ef'],
          [0.58, '#8f979b'],
          [1, '#777f83'],
        ],
  );
  plate(g, x - w / 2 + edge, y + edge, w - edge * 2, h - edge * 2, h * 0.28, view);
}
/** 吹き出し口。窓の縁に掛かる所には描かない */
function vents(g: G2, { x, y, w, h }: Rect, gap: number): void {
  const vw = w * 0.13;
  for (const s of [-1, 1]) {
    const vx = x + w * 0.5 + s * gap;
    if (vx - vw / 2 < x || vx + vw / 2 > x + w * 0.97) continue;
    plate(g, vx - vw / 2, y + h * 0.84, vw, h * 0.052, h * 0.012, '#0b0f12');
    g.strokeStyle = '#6c777d';
    g.lineWidth = Math.max(0.6, h * 0.003);
    for (let i = 1; i < 4; i++) {
      g.beginPath();
      g.moveTo(vx - vw * 0.44, y + h * (0.84 + i * 0.013));
      g.lineTo(vx + vw * 0.44, y + h * (0.84 + i * 0.013));
      g.stroke();
    }
  }
}

/** 四角 q の中に、運転席の内側を描く。plain なら吹き出し口を省く */
export function cabin(g: G2, q: Rect, c: Shot, dark: boolean, plain = false): void {
  const { x, y, w, h } = q,
    deep = dark ? '#0d1215' : '#242b30',
    cx = x + w * 0.5;
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  /* 日よけの色と、窓の縁 */
  g.fillStyle = shade(g.createLinearGradient(0, y, 0, y + h * 0.2), [
    [0, 'rgba(30,80,110,.5)'],
    [1, 'rgba(30,80,110,0)'],
  ]);
  g.fillRect(x, y, w, h * 0.2);
  g.fillStyle = deep;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + w, y);
  g.lineTo(x + w, y + h * 0.035);
  g.quadraticCurveTo(cx, y, x, y + h * 0.035);
  g.fill();
  g.beginPath();
  g.moveTo(x + w, y);
  g.lineTo(x + w, y + h);
  g.lineTo(x + w * 0.965, y + h * 0.8);
  g.lineTo(x + w * 0.985, y);
  g.fill();
  /* ダッシュボードと縫い目 */
  const top = y + h * 0.77,
    brow = (d: number): void => {
      g.beginPath();
      g.moveTo(x, top + h * 0.05 + d);
      g.quadraticCurveTo(x + w * 0.35, top - h * 0.012 + d, x + w * 0.4, top + d);
      g.quadraticCurveTo(cx, top - h * 0.06 + d, x + w * 0.6, top + d);
      g.quadraticCurveTo(x + w * 0.7, top + d, x + w, top + h * 0.05 + d);
    };
  g.fillStyle = shade(g.createLinearGradient(0, top, 0, y + h), [
    [0, dark ? '#1d262b' : '#46525a'],
    [0.35, deep],
    [1, deep],
  ]);
  brow(0);
  g.lineTo(x + w, y + h);
  g.lineTo(x, y + h);
  g.fill();
  if (h > 200) {
    brow(h * 0.018);
    g.setLineDash([5, 4]);
    g.strokeStyle = '#c89a5e';
    g.lineWidth = 1.3;
    g.stroke();
    g.setLineDash([]);
  }
  /* 木の飾り板 */
  const r = Math.min(h * 0.29, w * 0.24),
    cy = y + h - r * 0.12,
    wood = y + h * 0.91;
  g.fillStyle = shade(g.createLinearGradient(0, wood, 0, wood + h * 0.05), [
    [0, '#a4602c'],
    [1, '#5d2d11'],
  ]);
  g.fillRect(x, wood, w, h * 0.045);
  if (!plain) vents(g, q, r + w * 0.14);
  meter(g, cx, cy - r * 0.42, r * 0.4, c.v * 3.6);
  wheel(g, cx, cy, r, c.wheel);
  const mx = x + w * 0.27,
    mh = h * 0.085,
    my = y + h * 0.012;
  mirror(g, mx, my, w * 0.17, mh, h * 0.008, dark);
  charm(g, mx, my + mh, Math.min(h * 0.5, 230), c.hang, dark ? '#e6e8e4' : '#1d2529');
  g.restore();
}
