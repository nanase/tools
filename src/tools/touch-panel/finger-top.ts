/** 上から見た指・手袋・ペン・水滴 */
import { C, type G } from './draw';
import type { Finger } from './hold';
import { CREASE, NAIL, OUTLINE, PRINT, type Skin } from './shape';

/** 触れるものを、触れている中心 (x, y) に描く。k は 1 mm の px。パネルから離れるほど薄く大きくする */
export function tip(g: G, x: number, y: number, k: number, f: Finger): void {
  g.save();
  g.translate(x, y);
  g.globalAlpha = Math.max(0, 1 - f.z / 14);
  if (f.kind === 'pen') pen(g, k);
  else if (f.kind === 'water') {
    g.strokeStyle = C.wet;
    g.lineWidth = 1.6;
    g.setLineDash([4, 4]);
    g.beginPath();
    /* 線が縁からはみ出さないように、水滴の半径（field.ts の DROP）より少し内側に引く */
    g.arc(0, 0, 3 * k, 0, 7);
    g.stroke();
  } else {
    const s = 1 + f.z * 0.02;
    g.scale(s, s);
    finger(g, k, f.kind, f.z);
  }
  g.restore();
}

function pen(g: G, k: number): void {
  g.rotate(-0.62);
  g.fillStyle = 'rgb(120 132 142/.55)';
  g.strokeStyle = 'rgb(230 236 240/.9)';
  g.lineWidth = 1.5;
  g.beginPath();
  for (const [x, y] of [
    [0, 0],
    [-1.5, 5],
    [-1.5, 24],
    [1.5, 24],
    [1.5, 5],
  ])
    g.lineTo(x * k, y * k);
  g.closePath();
  g.fill();
  g.stroke();
}

/** 付け根の側ほど薄くなる色 */
function fade(g: G, k: number, c: string, a: number): CanvasGradient {
  const q = g.createLinearGradient(0, 6 * k, 0, 40 * k);
  q.addColorStop(0, `rgb(${c}/${a})`);
  q.addColorStop(1, `rgb(${c}/0)`);
  return q;
}
/** [横, 指の軸の向き] の並びをたどる */
function track(g: G, ps: readonly (readonly [number, number])[], k: number): void {
  g.beginPath();
  for (const [b, a] of ps) g.lineTo(b * k, a * k);
}

/** 指。原点は触れている中心で、付け根は下へ続く */
function finger(g: G, k: number, kind: Skin, z: number): void {
  /* 方式の比較の小さい図では、細かい線を省く */
  const fine = k < 4,
    bare = kind === 'finger';
  g.lineJoin = g.lineCap = 'round';
  if (!bare) {
    track(g, OUTLINE[kind], k);
    g.fillStyle = fade(g, k, '176 204 150', 0.36);
    g.fill();
    g.strokeStyle = fade(g, k, '208 222 180', 0.85);
    g.lineWidth = 1.6;
    g.stroke();
  }
  track(g, OUTLINE.finger, k);
  g.fillStyle = fade(g, k, '246 206 184', bare ? 0.27 : 0.08);
  g.fill();
  g.strokeStyle = fade(g, k, '255 232 220', bare ? 0.9 : 0.32);
  g.lineWidth = fine ? 1.3 : 1.6;
  g.stroke();
  if (z < 0.3 && kind !== 'thick') print(g, k, 1 - z / 0.3, !fine);
  if (!bare) return;
  nail(g, k, fine);
  if (!fine) creases(g, k);
}

/** 触れている面。指の裏側なので破線で囲む */
function print(g: G, k: number, alpha: number, line: boolean): void {
  track(g, PRINT, k);
  g.closePath();
  g.fillStyle = `rgb(255 176 150/${0.36 * alpha})`;
  g.fill();
  if (!line) return;
  g.setLineDash([3, 3]);
  g.lineWidth = 1.2;
  g.strokeStyle = `rgb(255 196 172/${0.8 * alpha})`;
  g.stroke();
  g.setLineDash([]);
}

/** 爪。先の縁はゆるい弧、付け根の側は丸い */
function nail(g: G, k: number, fine: boolean): void {
  const { from, to, w } = NAIL;
  const curve = (...p: readonly [number, number, number, number, number, number]): void =>
    g.bezierCurveTo(p[0] * k, p[1] * k, p[2] * k, p[3] * k, p[4] * k, p[5] * k);
  g.beginPath();
  g.moveTo((-w + 1) * k, (from + 1.9) * k);
  curve(-w + 2.2, from + 0.3, -1.8, from, 0, from);
  curve(1.8, from, w - 2.2, from + 0.3, w - 1, from + 1.9);
  curve(w - 0.1, from + 4, w + 0.1, to - 5, w - 0.3, to - 3);
  curve(w - 0.9, to - 0.7, 2.8, to, 0, to);
  curve(-2.8, to, -w + 0.9, to - 0.7, -w + 0.3, to - 3);
  curve(-w - 0.1, to - 5, -w + 0.1, from + 4, -w + 1, from + 1.9);
  g.closePath();
  g.fillStyle = 'rgb(255 238 232/.13)';
  g.fill();
  g.strokeStyle = 'rgb(255 240 234/.72)';
  g.lineWidth = fine ? 1 : 1.3;
  g.stroke();
}

/** 関節のしわ。左端・右端・たわみ */
const FOLDS = [
  [-2.8, 3.6, -0.2],
  [-5, 4.8, 0.35],
  [-3.4, 2.6, 0.5],
] as const;
function creases(g: G, k: number): void {
  g.strokeStyle = 'rgb(255 240 234/.34)';
  g.lineWidth = 1.2;
  CREASE.forEach((a, i) => {
    const [l, r, s] = FOLDS[i];
    g.beginPath();
    g.moveTo(l * k, a * k);
    g.quadraticCurveTo(((l + r) / 2) * k, (a + s) * k, r * k, (a - 0.15) * k);
    g.stroke();
  });
}
