/** 「ブレーキの中」の図の隅に置く、車輪の速さと液の圧力のグラフ */
import { box, type G, heat, type Ink, label, MONO, PHASE, SANS } from './ink';
import type { Inside, Lay } from './layout';
import { pressureTop } from './road';
import { QUIT } from './wheel';

/** 車輪の速さと圧力の、今の前後 1 秒ほどの移り変わり */
export function chart(g: G, L: Lay, o: Inside, k: Ink, F: number): void {
  const [x, y, w, h] = L.graph,
    a = x + 12,
    b = x + w - 12,
    /* 今の位置は右寄りに置く */
    span = o.halt > 12 ? 2.4 : 1.2,
    t0 = Math.max(-0.1, Math.min(o.halt - span * 0.75, o.t - span * 0.72)),
    X = (t: number): number => a + ((t - t0) / span) * (b - a),
    top = pressureTop(o.road),
    y1 = y + F + 18,
    y2 = y + h * 0.5 - 2,
    y3 = y2 + F + 16,
    y4 = y + h - (o.abs ? 24 : 12),
    vm = o.v0 * 1.04,
    part = o.shots.filter((s) => s.t >= t0 - 0.02 && s.t <= t0 + span + 0.02),
    line = (get: (s: Inside['shots'][number]) => number, lo: number, hi: number): void => {
      g.beginPath();
      if (t0 < 0) g.moveTo(X(t0), hi + (lo - hi) * (1 - get(o.shots[0])));
      for (const s of part) g.lineTo(X(s.t), hi + (lo - hi) * (1 - get(s)));
    };
  g.save();
  g.shadowColor = 'rgb(0 0 0 / .22)';
  g.shadowBlur = 5;
  g.shadowOffsetY = 1;
  box(g, x, y, w, h, 9, k.bg, '', 0);
  g.restore();
  box(g, x, y, w, h, 9, k.bg, k.line, 1);
  g.save();
  g.beginPath();
  g.rect(a, y, b - a, h);
  g.clip();
  g.fillStyle = k.line;
  for (const q of [y2, y4]) g.fillRect(a, q, b - a, 1);
  g.lineJoin = 'round';
  line((s) => s.w / vm, y2, y1);
  g.strokeStyle = k.col;
  g.lineWidth = 2.4;
  g.stroke();
  line((s) => s.v / vm, y2, y1);
  g.strokeStyle = k.ink;
  g.lineWidth = 1.4;
  g.setLineDash([5, 4]);
  g.stroke();
  g.setLineDash([]);
  const P0 = (s: { p: number }): number => Math.min(1, s.p / top),
    m = g.createLinearGradient(0, y4, 0, y3);
  for (let i = 0; i <= 10; i++) m.addColorStop(i / 10, heat(i / 10));
  line(P0, y4, y3);
  g.lineTo(X(part.length ? part[part.length - 1].t : t0), y4);
  g.lineTo(X(Math.max(t0, 0)), y4);
  g.fillStyle = m;
  g.globalAlpha = 0.5;
  g.fill();
  g.globalAlpha = 1;
  line(P0, y4, y3);
  g.strokeStyle = m;
  g.lineWidth = 2.6;
  g.stroke();
  /* 滑り出す圧力の高さ */
  const rim = y4 + (y3 - y4) * o.edge;
  g.strokeStyle = k.ink;
  g.lineWidth = 1.2;
  g.setLineDash([3, 3]);
  g.beginPath();
  g.moveTo(a, rim);
  g.lineTo(b, rim);
  g.stroke();
  g.setLineDash([]);
  /* 弁の動きの並び */
  if (o.abs)
    for (let i = 0; i + 1 < part.length; i++) {
      const s = part[i];
      if (s.v < QUIT) continue;
      g.fillStyle = PHASE[s.phase];
      g.fillRect(X(s.t), y4 + 6, X(part[i + 1].t) - X(s.t) + 0.6, 9);
    }
  /* これから先は薄くする */
  const now = X(Math.max(t0, Math.min(o.t, o.halt)));
  g.fillStyle = k.bg;
  g.globalAlpha = 0.62;
  g.fillRect(now, y1 - 4, b - now, y + h - y1 - 4);
  g.globalAlpha = 1;
  /* 今の時刻の線は、間の見出しの文字を避けて 2 本に分ける */
  g.fillStyle = k.ink;
  g.fillRect(now - 0.8, y1 - 4, 1.6, y2 - y1 + 4);
  g.fillRect(now - 0.8, y3 - 6, 1.6, y + h - y3 - 2);
  g.restore();
  const s = L.small,
    num = (n: number, u: string, xr: number, yy: number, c: string): void => {
      g.font = `400 ${F - 1}px ${SANS}`;
      const wd = u ? g.measureText(u).width + 3 : 0;
      label(g, u, xr, yy, k.ink2, 'right', F - 1, false);
      g.font = `700 ${F + 2}px ${MONO}`;
      g.textAlign = 'right';
      g.fillStyle = c;
      g.fillText(n.toFixed(0), xr - wd, yy);
    };
  label(g, '車輪', a, y + F + 6, k.col, 'left', F);
  num(o.w * 3.6, '', a + F * 2 + (s ? 24 : 28), y + F + 6, k.col);
  label(g, '車', b - (s ? 70 : 78), y + F + 6, k.ink, 'left', F);
  num(o.v * 3.6, 'km/h', b, y + F + 6, k.ink);
  label(g, s ? '液の圧力' : '前輪の液の圧力', a, y2 + F + 4, k.ink, 'left', F);
  /* 圧力は、この路面で滑り出す圧力との比べ方だけを見せる */
  label(g, '滑り出す圧力', b, y2 + F + 4, k.ink2, 'right', F - 0.5, false);
  g.font = `500 ${F - 0.5}px ${SANS}`;
  const key = b - g.measureText('滑り出す圧力').width - 4;
  g.strokeStyle = k.ink;
  g.lineWidth = 1.2;
  g.setLineDash([3, 3]);
  g.beginPath();
  g.moveTo(key - 14, y2 + F);
  g.lineTo(key, y2 + F);
  g.stroke();
  g.setLineDash([]);
}
