/** 回転むらの図: キャプスタンとローラーがテープを送る所を真上から見る */
import { arrow } from './arrow';
import { PASS } from './causes';
import { FS } from './head';
import { type Frame, sway } from './look';
import { hue, INK, TAPE, text } from './paint';

type G = CanvasRenderingContext2D;
/** ローラーとキャプスタンの半径 [mm] */
const ROLLER = 6.5,
  SHAFT = 1.1;
/** 速さのずれを広げて見せる倍率: 矢印の長さと、軸の振れ */
const WIDEN = 12,
  SWAY = 40;
const clamp1 = (v: number, m = 1): number => Math.max(-m, Math.min(m, v));

function disc(g: G, x: number, y: number, r: number, a: string, b: string): void {
  const l = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.05, x, y, r);
  l.addColorStop(0, a);
  l.addColorStop(1, b);
  g.fillStyle = l;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
}
/** ゴムのローラー。金属の軸とゴムの 2 重 */
function roller(g: G, x: number, y: number, r: number, turn: number): void {
  disc(g, x, y, r, '#596067', '#1b1e21');
  disc(g, x, y, r * 0.5, '#e8e4d6', '#8d8a7d');
  for (let i = 0; i < 3; i++) {
    const a = turn + (i * Math.PI * 2) / 3;
    disc(g, x + Math.cos(a) * r * 0.32, y + Math.sin(a) * r * 0.32, r * 0.08, '#5d5a50', '#3a382f');
  }
  disc(g, x, y, r * 0.16, '#f4f6f7', '#7d868d');
}
/** テープの速さの矢印。灰色はむらのないときの長さ */
function speed(g: G, x: number, y: number, l: number, k: number): void {
  const e = x + l * (1 + clamp1(k * WIDEN, 0.8)),
    pc = k * 100;
  g.fillStyle = 'rgba(143,163,173,.4)';
  g.fillRect(x, y - 8, l, 16);
  g.fillStyle = TAPE;
  g.fillRect(x, y - 4, e - x, 8);
  g.beginPath();
  g.moveTo(e - 1, y - 12);
  g.lineTo(e + 16, y);
  g.lineTo(e - 1, y + 12);
  g.fill();
  text(g, `テープの速さ ${pc < 0 ? '−' : '+'}${Math.abs(pc).toFixed(1)} %`, x, y - 26, { size: 14, color: INK });
}

export function drawCapstan(g: G, f: Frame, w: number, h: number): void {
  const per = h / 15,
    k = sway(f, f.at),
    x = w / 2,
    y = h / 2,
    r = ROLLER * per,
    c = SHAFT * per,
    /* テープの厚さと、そのうちのフィルム */
    th = Math.max(12, h * 0.055),
    film = th * 0.34;
  /* 送った長さ [px]。ほかの図と同じ見た目の速さにし、軸の円周もテープと同じだけ動かす */
  const go = ((f.run / FS) * w) / PASS;
  roller(g, x, y + r + 1, r, go / r);
  /* 録るときに等しい間隔で付けた磁気。向きが交互に変わる */
  const cell = w / (w < 500 ? 7 : 13),
    from = (go % (cell * 2)) - cell * 2;
  for (let i = 0; from + i * cell < w; i++) {
    const q = from + i * cell,
      way = i % 2 ? 1 : -1;
    g.fillStyle = hue(way * 0.85);
    g.fillRect(q, y - th + film, cell + 0.6, th - film);
    g.strokeStyle = 'rgba(255,255,255,.92)';
    g.lineWidth = 1.7;
    arrow(g, q + cell / 2, y - (th - film) / 2, way * cell * 0.6);
  }
  g.fillStyle = 'rgba(198,216,222,.8)';
  g.fillRect(0, y - th, w, film);
  const cy = y - th - c - 1 + clamp1(k * SWAY) * per * 0.35,
    a = -go / c;
  disc(g, x, cy, c, '#ffffff', '#87929a');
  g.strokeStyle = '#3c454c';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(x, cy);
  g.lineTo(x + Math.cos(a) * c * 0.8, cy + Math.sin(a) * c * 0.8);
  g.stroke();
  speed(g, Math.max(14, w * 0.05), Math.max(42, y - th - Math.max(44, h * 0.2)), Math.min(200, w * 0.3), k);
  text(g, 'キャプスタン', x + c + 12, cy - 4);
  /* 図が縦に長いとローラーが右の端まで届くので、そのときはローラーに重ねる */
  text(g, 'ゴムのローラー', Math.min(x + r * 0.86 + 12, w - 108), y + r * 0.6);
}
