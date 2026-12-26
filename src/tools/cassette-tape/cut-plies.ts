/** 転写の図（巻いて重なった 3 層）と、ダビングの図（写したテープを上から順に並べる） */
import { dbToAmp } from '@lib/num/db';
import { PASS } from './causes';
import { AHEAD, LAP } from './flaws';
import { FS } from './head';
import { type Frame, pick } from './look';
import { DIM, hue, INK, sampleAt, text } from './paint';

type G = CanvasRenderingContext2D;
/** 見せる縞の数 [1 秒あたり]。音の縞は細かすぎるので、間引いて見せる。整数なので、曲の継ぎ目でもつながる */
const STRIPES = 6;
/** 音の大きさを、色の濃さ（0〜1）にする。−46 dB より小さい音は見えない */
const shade = (v: number): number => Math.max(0, Math.min(1, 1 + (20 * Math.log10(v + 1e-5)) / 46));
const PLIES = [
  { j: -1, name: '1 周あとに読む層' },
  { j: 0, name: '今読む層' },
  { j: 1, name: '1 周前に読んだ層' },
] as const;

export function drawPlies(g: G, f: Frame, w: number, h: number, env: (s: number) => number): void {
  const k = dbToAmp(f.t.print),
    lap = LAP * FS,
    deep = h * 0.17,
    slant = deep * 0.6,
    thick = h * 0.235,
    top = (j: number): number => h * 0.52 + j * thick * 1.08 + deep * 0.35;
  for (const { j } of PLIES) {
    const y = top(j);
    for (let x = -slant; x < w; x += 3) {
      const s = f.at - (x / w - 0.5) * PASS * FS - j * lap,
        moved = k * Math.max(AHEAD * env(s + lap), env(s - lap)),
        m = Math.sin((s / FS) * 2 * Math.PI * STRIPES) * shade(env(s) + moved) * 1.15;
      g.strokeStyle = hue(m);
      g.lineWidth = 3.8;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + slant, y - deep);
      g.stroke();
      /* 切り口。上がフィルム、下が磁性の層 */
      g.fillStyle = 'rgba(206,222,226,.6)';
      g.fillRect(x, y, 3.5, thick * 0.2);
      g.fillStyle = hue(m, 1.15);
      g.fillRect(x, y + thick * 0.2, 3.5, thick * 0.2);
    }
    g.strokeStyle = 'rgba(255,255,255,.6)';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(w, y);
    g.stroke();
  }
  for (const { j, name } of PLIES) text(g, name, 14, top(j) - deep * 0.5, { color: j ? DIM : INK });
  /* 大きい音のある層から、静かな所へ移る向き */
  for (const j of [-1, 1]) {
    const loud = env(f.at - j * lap),
      v = shade(loud) * shade(k * 8);
    if (v < 0.1 || env(f.at) > 0.25 * loud) continue;
    const x = w / 2 + deep * 0.3,
      y = h * 0.52 + j * thick * 0.62 + deep * 0.1;
    g.globalAlpha = Math.min(1, v * 1.5);
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(x - 11, y + j * 12);
    g.lineTo(x + 11, y + j * 12);
    g.lineTo(x, y - j * 12);
    g.fill();
    g.globalAlpha = 1;
  }
}

export function drawCopies(g: G, f: Frame, w: number, h: number): void {
  const rows = [...f.steps.map((s) => s.m), f.m],
    top = rows[0].reduce((a, v) => Math.max(a, Math.abs(v)), 0.02),
    left = Math.min(74, w * 0.2),
    wide = w - 10 - left,
    rh = (h - 20) / rows.length,
    q = Math.max(8, rh * 0.8);
  rows.forEach((m, i) => {
    const y = 10 + i * rh;
    for (let x = left; x < left + wide; x += 2) {
      g.fillStyle = hue((pick(f, m, sampleAt(f, x, w)) / top) * 1.1);
      g.fillRect(x, y, 2.6, q);
    }
    const s = g.createLinearGradient(0, y, 0, y + q);
    s.addColorStop(0, 'rgba(255,255,255,.18)');
    s.addColorStop(0.4, 'rgba(255,255,255,0)');
    s.addColorStop(1, 'rgba(0,0,0,.3)');
    g.fillStyle = s;
    g.fillRect(left, y, wide, q);
    text(g, i ? `${i} 回目` : '初め', left - 10, y + q / 2, { size: rh < 36 ? 11 : 13, align: 'right' });
  });
}
