/** 横から見た板を、材料の質感のまま曲げて描く。1 本の絵を先に作り、細い縦の切れに分けて上下にずらす */
import { at, type MatId, NE, type Profile } from './bar';
import type { Mallet } from './tone';

type C2 = CanvasRenderingContext2D;
const rnd = (s: number): (() => number) => {
  let q = s;
  return () => {
    q = (q * 16807) % 2147483647;
    return q / 2147483647;
  };
};
const LOOK: Record<MatId, { top: string; face: [string, string, string]; line: string }> = {
  wood: { top: '#b4674a', face: ['#8d432c', '#74321f', '#5a2416'], line: '#2b0f08' },
  alu: { top: '#f7efd9', face: ['#d8c99f', '#b9a674', '#8f7d50'], line: '#4c4228' },
  steel: { top: '#ffffff', face: ['#cfd8df', '#a3afb9', '#737f8a'], line: '#38424b' },
  glass: { top: '#f2ffff', face: ['#a9dfe2', '#7cc4cb', '#569ea9'], line: '#245a63' },
};
/** 質感の絵（板の長さ × 厚さ） */
const skins = new Map<string, HTMLCanvasElement>();
function skin(mat: MatId, w: number, h: number): HTMLCanvasElement {
  const key = `${mat}${w}x${h}`,
    had = skins.get(key);
  if (had) return had;
  if (skins.size > 40) skins.clear();
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d') as C2,
    { face } = LOOK[mat],
    r = rnd(mat.length * 977 + 13),
    q = g.createLinearGradient(0, 0, 0, h);
  q.addColorStop(0, face[0]);
  q.addColorStop(0.45, face[1]);
  q.addColorStop(1, face[2]);
  g.fillStyle = q;
  g.fillRect(0, 0, w, h);
  if (mat === 'wood') {
    /* 木目: 板の長さの向きに走る、ゆるく曲がった筋 */
    for (let i = 0; i < 46; i++) {
      const y = r() * h,
        a = (r() - 0.5) * h * 0.22,
        p = r() * 6,
        x0 = r() < 0.5 ? 0 : r() * w * 0.8,
        x1 = Math.min(w, x0 + w * (0.25 + r() * 0.9));
      g.strokeStyle = r() < 0.7 ? `rgb(34 11 5/${0.12 + r() * 0.3})` : `rgb(214 138 98/${0.08 + r() * 0.16})`;
      g.lineWidth = (0.4 + r() * 1.3) * Math.max(1, h / 90);
      g.beginPath();
      for (let k = 0; k <= 16; k++) {
        const x = x0 + ((x1 - x0) * k) / 16;
        g.lineTo(x, y + a * Math.sin(p + (x / w) * 3.2));
      }
      g.stroke();
    }
    g.fillStyle = 'rgb(20 6 2/.35)';
    for (let i = 0; i < w / 5; i++) g.fillRect(r() * w, r() * h, 2 + r() * 9, Math.max(0.5, h / 120));
  } else {
    for (let i = 0; i < h * 1.5; i++) {
      g.fillStyle = r() < 0.5 ? `rgb(255 255 255/${r() * 0.1})` : `rgb(0 0 0/${r() * 0.07})`;
      g.fillRect(0, r() * h, w, 0.6 + r());
    }
    if (mat === 'glass') {
      g.fillStyle = 'rgb(255 255 255/.28)';
      g.fillRect(0, h * 0.1, w, h * 0.09);
    }
  }
  skins.set(key, c);
  return c;
}
export interface Plank {
  mat: MatId;
  /** 板の中央 x と上の面の y [px] */
  x: number;
  y: number;
  /** 長さと厚さの縮尺 [px/m] */
  sx: number;
  sy: number;
  L: number;
  h0: number;
  h: Profile;
  /** 位置 u（−1〜1）でのたわみ [px]。上が正 */
  bend?: (u: number) => number;
  /** 上の面の奥行きとして見せる高さ [px] */
  deep?: number;
  dpr: number;
}
/** u での厚さ [m] */
export const depthAt = (h: Profile, u: number): number => {
  const p = Math.min(1, Math.abs(u)) * NE,
    i = Math.min(NE - 1, Math.floor(p));
  return h[i] + (h[i + 1] - h[i]) * (p - i);
};
export function drawPlank(c: C2, o: Plank): void {
  const W = o.L * o.sx,
    H = o.h0 * o.sy,
    { line, top } = LOOK[o.mat],
    s = skin(o.mat, Math.max(8, Math.round(W * o.dpr)), Math.max(4, Math.round(H * o.dpr))),
    n = Math.max(24, Math.round(W / 3)),
    bend = o.bend ?? (() => 0),
    deep = o.deep ?? 0,
    pt = (i: number): [x: number, y: number, d: number] => {
      const u = -1 + (2 * i) / n;
      return [o.x + (u * W) / 2, o.y - bend(u), depthAt(o.h, u) * o.sy];
    };
  c.save();
  /* 横の面。継ぎ目が見えないよう、少し重ねて置く */
  c.save();
  c.beginPath();
  for (let i = 0; i <= n; i++) {
    const [x, y] = pt(i);
    c.lineTo(x, y);
  }
  for (let i = n; i >= 0; i--) {
    const [x, y, d] = pt(i);
    c.lineTo(x, y + d);
  }
  c.closePath();
  c.clip();
  for (let i = 0; i < n; i++) {
    const [x0, y0] = pt(i),
      [x1, y1] = pt(i + 1);
    c.drawImage(s, (i / n) * s.width, 0, s.width / n, s.height, x0 - 0.3, (y0 + y1) / 2, x1 - x0 + 0.6, H);
  }
  /* 削った面のすぐ上を少し暗くして、えぐれて見せる */
  c.lineWidth = Math.max(3, H * 0.1);
  c.strokeStyle = 'rgb(0 0 0/.24)';
  c.beginPath();
  for (let i = 0; i <= n; i++) {
    const [x, y, d] = pt(i);
    c.lineTo(x, y + d);
  }
  c.stroke();
  c.restore();
  if (deep) {
    /* 上の面。奥の縁は少し短く見える */
    c.beginPath();
    for (let i = 0; i <= n; i++) {
      const [x, y] = pt(i);
      c.lineTo(x, y);
    }
    for (let i = n; i >= 0; i--) {
      const [x, y] = pt(i);
      c.lineTo(o.x + (x - o.x) * 0.985, y - deep);
    }
    c.closePath();
    const g = c.createLinearGradient(o.x - W / 2, 0, o.x + W / 2, 0);
    g.addColorStop(0, top);
    g.addColorStop(0.5, LOOK[o.mat].face[0]);
    g.addColorStop(1, top);
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = line;
    c.lineWidth = 0.8;
    c.stroke();
  }
  c.strokeStyle = line;
  c.lineWidth = 1.1;
  c.lineJoin = 'round';
  c.beginPath();
  for (let i = 0; i <= n; i++) {
    const [x, y] = pt(i);
    c.lineTo(x, y);
  }
  for (let i = n; i >= 0; i--) {
    const [x, y, d] = pt(i);
    c.lineTo(x, y + d);
  }
  c.closePath();
  c.stroke();
  c.strokeStyle = top;
  c.globalAlpha *= 0.75;
  c.lineWidth = 1.4;
  c.beginPath();
  for (let i = 1; i < n; i++) {
    const [x, y] = pt(i);
    c.lineTo(x, y + 1.3);
  }
  c.stroke();
  c.restore();
}
/** 揺れの形の和で曲げる。a は振動ごとの今の振れ [px] */
export const bendOf =
  (ws: readonly Float64Array[], a: readonly number[], norm: number) =>
  (u: number): number => {
    let s = 0;
    for (let i = 0; i < ws.length; i++) if (a[i]) s += a[i] * at(ws[i], u) * norm;
    return s;
  };
/** ばち。頭の下の端が (x, y) に来る */
export function drawMallet(c: C2, x: number, y: number, r: number, m: Mallet, tilt: number, long: number): void {
  const col = m.color,
    rgb = (k: number): string => `rgb(${col.map((v) => Math.round(Math.min(1, v * k) ** (1 / 2.2) * 255)).join(' ')})`,
    cy = y - r;
  c.save();
  c.translate(x, cy);
  c.rotate(-tilt);
  const s = c.createLinearGradient(0, -2.4, 0, 2.4);
  s.addColorStop(0, '#f0d6a4');
  s.addColorStop(1, '#a97c43');
  c.fillStyle = s;
  c.fillRect(0, -Math.max(1.6, r * 0.14), long, Math.max(3.2, r * 0.28));
  c.restore();
  const g = c.createRadialGradient(x - r * 0.35, cy - r * 0.4, r * 0.1, x, cy, r * 1.05);
  const yarn = m.id === 'yarn';
  g.addColorStop(0, rgb(yarn ? 1.25 : 1.9));
  g.addColorStop(0.45, rgb(1));
  g.addColorStop(1, rgb(0.55));
  c.fillStyle = g;
  c.beginPath();
  c.arc(x, cy, r, 0, 7);
  c.fill();
  c.strokeStyle = 'rgb(0 0 0/.5)';
  c.lineWidth = 0.8;
  c.stroke();
  if (yarn) {
    /* 巻いた毛糸の筋 */
    c.save();
    c.clip();
    c.lineWidth = Math.max(0.6, r * 0.07);
    for (const [q, n] of [
      [0.5, 5],
      [-0.7, 4],
    ])
      for (let i = -n; i <= n; i++) {
        c.strokeStyle = i % 2 ? 'rgb(255 210 210/.32)' : 'rgb(40 0 0/.3)';
        c.beginPath();
        c.ellipse(x, cy, r * 1.05, Math.abs(r * (i / n)) + 0.01, q, i < 0 ? Math.PI : 0, i < 0 ? 2 * Math.PI : Math.PI);
        c.stroke();
      }
    c.restore();
  }
}
/** 板を支える所。pin なら上から留めるピン、ほかはひもを通す横穴 */
export function drawHold(c: C2, pin: boolean, x: number, y: number, d: number, r: number): void {
  c.strokeStyle = '#1b1510';
  c.lineWidth = Math.max(0.8, r * 0.33);
  if (pin) {
    c.fillStyle = '#59636c';
    c.fillRect(x - r * 0.45, y + d, r * 0.9, r * 1.6);
    c.beginPath();
    c.ellipse(x, y - r * 0.9, r * 1.5, r * 0.75, 0, 0, 7);
  } else {
    c.fillStyle = '#f4efe2';
    c.beginPath();
    c.arc(x, y + d / 2, r, 0, 7);
  }
  c.fill();
  c.stroke();
}
