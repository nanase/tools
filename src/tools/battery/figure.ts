/** 立体の机の上に重ねる絵。電球の光・拡大を示す線・電子・計器と、その下の極と電解質の図 */
import { drawMeters, type Reading } from './meters';
import { type Micro, SHUT, type XY } from './micro';
import type { Plan, Spots } from './plan';
import { drawWorld, ELECTRON, electron, type G, sphere, text } from './world';

/** 手で運んでいる電子。s は導線の上の位置 */
export interface Held {
  x: number;
  y: number;
  s: number;
  /** 導線の上を動いている */
  on: boolean;
  /** 電解質に当たったことを示すメッセージの残り時間 [s] */
  hit: number;
}
export interface Shot {
  plan: Plan;
  at: Spots;
  m: Micro;
  /** 電球の明るさ */
  glow: number;
  /** スイッチの開き [rad] */
  open: number;
  /** 導線に並ぶ電子の進み */
  phase: number;
  /** 電流が流れている度合い（0〜1） */
  flow: number;
  reading: Reading;
  hand: boolean;
  held: Held | null;
  /** 手で運ぶ電子が待っている所 */
  home: XY | null;
}
const GUIDE = '#ffe9a8';
const FACE = '#f2f4f0';
/** 導線に並ぶ電子の間隔 */
const GAP = 30;

export function drawShot(g: G, s: Shot): void {
  const { plan, at, m } = s;
  if (m.charge) charger(g, s);
  else filament(g, s);
  zoom(g, plan, at.mark, m);
  drawWorld(g, m);
  g.fillStyle = GUIDE;
  g.fillRect(0, plan.top - 1, plan.w, 2);
  terminals(g, plan, m.same);
  electrons(g, s);
  if (s.flow > 0.05) arrows(g, plan, m.charge ? -1 : 1, Math.min(1, s.flow * 2));
  drawMeters(g, at, s.reading, plan.wide);
  if (!m.pass && m.bias >= SHUT - 1) charges(g, plan, m);
  if (s.hand && !m.same) carrying(g, s);
}
function filament(g: G, { at, glow, plan }: Shot): void {
  const [a, b] = at.wire;
  const u = Math.min(1, glow);
  g.strokeStyle = glow > 0.02 ? `rgb(255,${200 + 45 * u},${120 + 110 * u})` : '#6b5145';
  g.lineWidth = 2;
  g.beginPath();
  for (let i = 0; i <= 10; i++) g.lineTo(a[0] + ((b[0] - a[0]) * i) / 10, a[1] + (i % 2 ? -2 : 2));
  g.stroke();
  if (glow < 0.01) return;
  const [x, y] = at.lamp;
  const r = (b[0] - a[0]) * 1.35;
  g.save();
  g.beginPath();
  g.rect(0, 0, plan.w, plan.top);
  g.clip();
  g.globalCompositeOperation = 'lighter';
  const q = g.createRadialGradient(x, y, r * 0.1, x, y, r * 5.5);
  q.addColorStop(0, `rgba(255,214,130,${Math.min(0.95, 0.9 * glow + 0.08)})`);
  q.addColorStop(0.16, `rgba(255,190,96,${Math.min(0.8, 0.5 * glow)})`);
  q.addColorStop(0.4, `rgba(255,160,70,${0.13 * glow})`);
  q.addColorStop(1, 'rgba(255,150,60,0)');
  g.fillStyle = q;
  g.fillRect(x - r * 5.5, y - r * 5.5, r * 11, r * 11);
  g.restore();
}
function charger(g: G, { at, plan }: Shot): void {
  const [x, y, w, h] = at.box;
  text(g, '充電器', x + w / 2, y + h / 2 + 4, { px: plan.wide ? 15 : 16, color: '#15191c', weight: 700 });
}
/** 切り開いた電池の、下の図に拡大している所 */
function zoom(g: G, { top }: Plan, [x, y]: XY, m: Micro): void {
  const r = 9;
  const f = g.createLinearGradient(0, y, 0, top);
  f.addColorStop(0, '#ffe9a870');
  f.addColorStop(1, '#ffe9a81c');
  g.fillStyle = f;
  g.beginPath();
  g.moveTo(x - r, y);
  g.lineTo(m.L, top);
  g.lineTo(m.R, top);
  g.lineTo(x + r, y);
  g.fill();
  g.strokeStyle = GUIDE;
  g.lineWidth = 1.4;
  g.beginPath();
  g.moveTo(x - r, y);
  g.lineTo(m.L, top);
  g.moveTo(x + r, y);
  g.lineTo(m.R, top);
  g.stroke();
  g.lineWidth = 2.4;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.stroke();
}
function terminals(g: G, { xl, xr, top, wide }: Plan, same: boolean): void {
  for (const x of [xl, xr]) {
    const t = g.createLinearGradient(0, top - 7, 0, top + 9);
    t.addColorStop(0, '#eef2f4');
    t.addColorStop(0.5, '#a9b2b8');
    t.addColorStop(1, '#6b757b');
    g.fillStyle = t;
    g.beginPath();
    g.roundRect(x - 30, top - 6, 60, 14, 3);
    g.fill();
  }
  const f = { px: wide ? 15 : 16, color: FACE, weight: 700 };
  text(g, '負極 −', xl + (wide ? -78 : 40), top - 18, f);
  text(g, same ? '負極と同じ' : '正極 ＋', xr + (wide ? 78 : same ? -52 : -40), top - 18, f);
}
/** 導線に並ぶ電子と、反応した電子。同じ速さで進む */
function electrons(g: G, { at, m, phase, open }: Shot): void {
  const [bx, by, bw, bh] = at.box;
  /* 充電器の中は見えない */
  const hidden = ([x, y]: XY): boolean => m.charge && x > bx - 4 && x < bx + bw + 4 && y > by && y < by + bh + 6;
  g.globalAlpha = 0.42;
  for (let s = ((phase % GAP) + GAP) % GAP; s < at.lane.length; s += GAP) {
    const p = at.lane.point(s);
    if (open > 0.1 && Math.abs(p[0] - at.sw[0]) < 36 && Math.abs(p[1] - at.sw[1]) < 34) continue;
    if (!hidden(p)) sphere(g, ELECTRON, p[0], p[1], 3.4);
  }
  g.globalAlpha = 1;
  for (const e of m.els) if (!hidden([e.x, e.y])) electron(g, e.x, e.y, 6.5);
}
/** 電子の向き */
function arrows(g: G, p: Plan, dir: number, alpha: number): void {
  g.globalAlpha = alpha;
  g.strokeStyle = g.fillStyle = '#7fdcff';
  g.lineWidth = 2.4;
  const spots = p.wide
    ? [
        [(p.sw + p.lamp) / 2 + 8, p.y - 21, 0],
        [(p.amp + p.aw / 2 + p.xr) / 2 - 4, p.y - 21, 0],
      ]
    : [
        [p.xl - 21, 270, -1],
        [p.xr + 21, 270, 1],
      ];
  for (const [x, y, r] of spots) {
    g.save();
    g.translate(x, y);
    g.rotate((r * Math.PI) / 2);
    g.scale(dir, 1);
    g.beginPath();
    g.moveTo(-15, 0);
    g.lineTo(10, 0);
    g.stroke();
    g.beginPath();
    g.moveTo(18, 0);
    g.lineTo(8, -5.5);
    g.lineTo(8, 5.5);
    g.fill();
    g.restore();
  }
  g.globalAlpha = 1;
}
/** イオンを止めたときの、電荷のかたより */
function charges(g: G, { bottom, wide }: Plan, m: Micro): void {
  for (const [x, s, color] of [
    [(m.L + m.mid) / 2, '＋に帯電', '#ff8a4c'],
    [(m.R + m.mid) / 2, '−に帯電', '#7fb4ff'],
  ] as const) {
    g.fillStyle = '#0b0e10d8';
    g.beginPath();
    g.roundRect(x - 50, bottom - 44, 100, 28, 6);
    g.fill();
    text(g, s, x, bottom - 30, { px: wide ? 14 : 15, color, weight: 700 });
  }
}
function carrying(g: G, { m, held, home }: Shot): void {
  const p: XY | null = held ? [held.x, held.y] : home;
  if (!p) return;
  const hit = held !== null && held.hit > 0;
  g.strokeStyle = hit ? '#ff6a4a' : '#ffffff';
  g.globalAlpha = held ? 0.9 : 0.4 + 0.25 * (Math.sin(m.t * 5) + 1);
  g.lineWidth = 2;
  g.beginPath();
  g.roundRect(p[0] - 24, p[1] - 15, 48, 30, 15);
  g.stroke();
  g.globalAlpha = 1;
  electron(g, p[0] - 8.5, p[1], 9);
  electron(g, p[0] + 8.5, p[1], 9);
  if (!hit) return;
  g.fillStyle = '#0b0e10e6';
  g.beginPath();
  g.roundRect(m.mid - 112, p[1] - 18, 224, 36, 8);
  g.fill();
  text(g, '電子は電解質を通れない', m.mid, p[1], { px: 15, color: '#ffb08a', weight: 700 });
}
