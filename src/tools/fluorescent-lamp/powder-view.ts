/** 蛍光体の粉の層を拡大した図 */
import { mod } from '@lib/num/mod';
import { RIN, type View } from './camera';
import { blend, font, GLOWS, glow, HALO, INK2, photon, ramp, rgba, streak, TAU, text, UV, unit, warmth } from './pen';
import { fade, type Grain, PERIOD } from './powder';
import type { Scene } from './scene';

const POWDER = [206, 210, 206];

function grain(v: View, q: Grain, x: number, y: number, light: number): void {
  const { g } = v,
    r = q.r * v.s,
    c = GLOWS[q.k],
    body = blend(POWDER, c, 0.16).map((b, i) => b * light + c[i] * q.lit * 0.75),
    top = (k: number, add: number): string => rgba(body.map((b) => Math.min(255, b * k + add)));
  if (q.lit > 0.02) glow(g, x, y, r * 2.7, q.wait > 0 ? UV : c, 0.75 * q.lit);
  const s = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r * 1.1);
  s.addColorStop(0, top(1.22, 12));
  s.addColorStop(1, top(0.62, 0));
  g.fillStyle = s;
  const at = (i: number): readonly [number, number] => {
      const t = (i / 8) * TAU,
        m = q.edge[mod(i, 8)] * r;
      return [x + Math.cos(t) * m, y + Math.sin(t) * m];
    },
    mid = (i: number): readonly [number, number] => {
      const [a, b] = [at(i), at(i + 1)];
      return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    };
  g.beginPath();
  g.moveTo(...mid(0));
  for (let i = 1; i <= 8; i++) g.quadraticCurveTo(...at(i), ...mid(i));
  g.fill();
}
export function drawPowder(v: View, s: Scene): void {
  const a = ramp(1400, 3600, v.s);
  if (a < 0.01) return;
  const { g } = v,
    { powder } = s,
    half = v.w / 2 / v.s;
  g.save();
  g.globalAlpha = a;
  if (s.coat) {
    const light = 0.42 + 0.34 * s.light;
    for (let n = Math.floor((v.cx - half) / PERIOD) - 1; n <= Math.ceil((v.cx + half) / PERIOD); n++)
      for (const q of powder.grains) {
        const x = v.x(q.x + n * PERIOD),
          r = q.r * v.s * 2;
        if (x > -r && x < v.w + r) grain(v, q, x, v.y(q.y), light);
      }
  }
  for (const p of powder.heats) warmth(g, v.x(p.x), v.y(p.y) - 6 - (1 - p.a) * 14, 22, p.a * 6, p.a * 0.9);
  for (const p of powder.rays)
    if (p.k < 0) photon(g, v.x(p.x), v.y(p.y), p.vx, p.vy, 58, 7);
    else streak(g, v.x(p.x), v.y(p.y), p.vx, p.vy, GLOWS[p.k], 60, unit(fade(p.life)));
  g.restore();
}
/** 層の名前と、上の端の凡例 */
export function drawPowderNames(v: View, s: Scene, alpha: number): void {
  if (alpha < 0.01) return;
  const { g, w, h, phone } = v,
    x = phone ? 12 : 22,
    y = 26,
    bold = { font: font(14, 700), halo: HALO },
    word = { halo: HALO };
  g.save();
  g.globalAlpha = alpha;
  /* 凡例に飛んでいる紫外線が重なって見えないように、上の端を暗くする */
  const shade = g.createLinearGradient(0, 0, 0, 58);
  shade.addColorStop(0.65, 'rgb(18 20 30/.94)');
  shade.addColorStop(1, 'rgb(18 20 30/0)');
  g.fillStyle = shade;
  g.fillRect(0, 0, w, 58);
  text(g, '管の中', x, y, bold);
  if (s.coat) text(g, phone ? '蛍光体' : '蛍光体の粉', x, v.y(RIN - 0.01), { ...bold, haloWidth: 5 });
  text(g, 'ガラス', x, v.y(RIN) + (phone ? 30 : 34), bold);
  text(g, '部屋の側 ↓', x, h - 58, { color: INK2, halo: HALO });
  let tx = w * (phone ? 0.27 : 0.32);
  photon(g, tx + 26, y, 1, 0, 30);
  text(g, '紫外線', tx + 38, y, word);
  tx += phone ? 104 : 118;
  if (s.coat) {
    GLOWS.forEach((c, k) => {
      streak(g, tx + k * 9, y, 1, 0, c, 8);
    });
    text(g, phone ? '光' : '目に見える光', tx + 32, y, word);
    tx += phone ? 62 : 136;
  }
  warmth(g, tx + 8, y + 8, 16, 0);
  text(g, '熱', tx + 24, y, word);
  g.restore();
}
