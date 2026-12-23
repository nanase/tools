/** 上から見た位置: 太陽に照らされた円盤を斜め上から見る。惑星は太陽の側だけ明るく、反対の側へ影が伸びる */
import type { Vec3 } from '@lib/astro/vec';
import { mulberry32 } from '@lib/num/rng';
import { NAME } from './model';
import {
  ALL,
  auOf,
  ballR,
  inRange,
  Labels,
  nameBalls,
  outside,
  type P2,
  putBall,
  still,
  sunR as sunRadius,
  TINT,
  type TopScene,
  trace,
} from './top-parts';

const EL = (53 * Math.PI) / 180;
const SE = Math.sin(EL);
const CE = Math.cos(EL);
/** カメラの距離（図に収める距離の何倍か） */
const CAM = 4.2;
/** 円盤の半径（図に収める距離の何倍か） */
const DISC = 1.09;
/** 円盤の手前の端の、太陽からの画面での距離（図に収める距離の何倍か）。手前は透視で大きく写る */
const NEAR = (DISC * SE * CAM) / (CAM - DISC * CE);

export function drawTop(s: TopScene): void {
  const { c, W, H, range } = s;
  const cx = W / 2;
  const cy = H * 0.478;
  /* 1 au の長さ [px]。幅と、手前の端に置く球や矢じりが下へはみ出さない高さの、小さいほうに合わせる */
  const k = Math.min((W / 2 - 14) / DISC, (H - cy - 16) / NEAR) / range;
  const D = CAM * range;
  const at = (x: number, y: number, z = 0): P2 => {
    const q = D / (D + y * CE - z * SE);
    return [cx + k * x * q, cy - k * (y * SE + z * CE) * q];
  };
  const P = (p: Vec3) => at(p[0], p[1], p[2]);
  const circle = (r: number): P2[] =>
    Array.from({ length: 97 }, (_, i) => at(r * Math.cos((i * Math.PI) / 48), r * Math.sin((i * Math.PI) / 48)));

  still(s, (g) => {
    g.beginPath();
    g.roundRect(0, 0, W, H, 4);
    g.clip();
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#060a14');
    bg.addColorStop(1, '#0b1120');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    const rnd = mulberry32(71);
    for (let i = 0; i < 90; i++) {
      g.fillStyle = `rgba(210,222,245,${0.12 + 0.4 * rnd() ** 3})`;
      g.beginPath();
      g.arc(rnd() * W, rnd() * H, 0.4 + 0.6 * rnd() ** 3, 0, 7);
      g.fill();
    }
    // 太陽の光が届く円盤。外へ行くほど暗い
    const disc = circle(range * DISC);
    g.save();
    trace(g, disc);
    g.fillStyle = '#0d1526';
    g.fill();
    g.clip();
    g.translate(cx, cy);
    g.scale(1, SE);
    const R = k * range * 1.5;
    const lit = g.createRadialGradient(0, 0, 0, 0, 0, R);
    lit.addColorStop(0, 'rgba(255,200,120,.8)');
    lit.addColorStop(0.14, 'rgba(222,164,108,.62)');
    lit.addColorStop(0.36, 'rgba(142,132,146,.5)');
    lit.addColorStop(0.75, 'rgba(82,108,156,.46)');
    lit.addColorStop(1, 'rgba(62,86,132,.42)');
    g.fillStyle = lit;
    g.fillRect(-R, -R, 2 * R, 2 * R);
    g.restore();
    for (const id of ALL) {
      if (auOf(id) > range * 1.06) continue;
      trace(g, s.orbit(id).map(P));
      g.strokeStyle = id === 'ea' ? 'rgba(150,196,250,.85)' : 'rgba(222,228,242,.5)';
      g.lineWidth = id === 'ea' ? 1.5 : 1;
      g.stroke();
    }
  });

  const sunR = sunRadius(s, k);
  const balls = ALL.filter((id) => inRange(s, s.pos[id])).map((id) => {
    const p = s.pos[id];
    const [x, y] = P(p);
    return { id, p, x, y, r: ballR(id, k * auOf(id)) * (D / (D + p[1] * CE)) };
  });
  // 影: 太陽と反対の側へ円盤の上を伸びる
  c.save();
  trace(c, circle(range * DISC));
  c.clip();
  for (const b of balls) {
    const [px, py] = b.p;
    const d = Math.hypot(px, py);
    const ux = px / d;
    const uy = py / d;
    const w = b.r / k;
    const len = Math.min(w * 5.5, range * 0.4);
    const e = (t: number, side: number, q: number) => at(px + ux * t - uy * side * q, py + uy * t + ux * side * q);
    const far = e(len, 0, 0);
    const g = c.createLinearGradient(b.x, b.y, far[0], far[1]);
    g.addColorStop(0, 'rgba(5,9,20,.58)');
    g.addColorStop(1, 'rgba(3,6,14,0)');
    c.fillStyle = g;
    trace(c, [e(0, 1, w), e(len, 1, w * 0.62), e(len, -1, w * 0.62), e(0, -1, w)]);
    c.fill();
  }
  c.restore();
  // 太陽
  const glow = c.createRadialGradient(cx, cy, sunR * 0.8, cx, cy, sunR * 3.4);
  glow.addColorStop(0, 'rgba(255,186,84,.6)');
  glow.addColorStop(1, 'rgba(255,170,70,0)');
  const sun = () => {
    c.fillStyle = glow;
    c.beginPath();
    c.arc(cx, cy, sunR * 3.4, 0, 7);
    c.fill();
    const g = c.createRadialGradient(cx, cy, 0, cx, cy, sunR);
    g.addColorStop(0, '#ffe3a0');
    g.addColorStop(0.7, '#ffc255');
    g.addColorStop(1, '#f0922c');
    c.fillStyle = g;
    c.beginPath();
    c.arc(cx, cy, sunR, 0, 7);
    c.fill();
  };
  const E = balls.find((b) => b.id === 'ea');
  const T = balls.find((b) => b.id === s.sel);
  const link = () => {
    if (!E || !T) return;
    c.strokeStyle = 'rgba(255,255,255,.92)';
    c.lineWidth = 1.5;
    trace(c, [
      [E.x, E.y],
      [T.x, T.y],
    ]);
    c.stroke();
  };
  // 奥から手前へ
  const order = [...balls].sort((a, b) => b.p[1] - a.p[1]);
  const put = (b: (typeof balls)[number]) => {
    const [x, y, z] = b.p;
    const d = Math.hypot(x, y, z);
    putBall(s, b.id, b.x, b.y, b.r, [-x / d, -(y * SE + z * CE) / d, (y * CE - z * SE) / d]);
  };
  for (const b of order) if (b.p[1] >= 0) put(b);
  sun();
  link();
  for (const b of order) if (b.p[1] < 0 || b.id === 'ea' || b.id === s.sel) put(b);

  const L = new Labels(s, 'rgba(8,13,25,.9)');
  L.block(cx, cy, sunR);
  if (E && T) L.line(E, T);
  for (const { id, a, way } of outside(s)) {
    const u = (r: number, o: number) => at(r * Math.cos(a) - o * Math.sin(a), r * Math.sin(a) + o * Math.cos(a));
    const t = 9 / k;
    const e = range * 1.05;
    c.fillStyle = TINT[id];
    trace(c, [u(e + t * 0.4, 0), u(e - t, t * 0.62), u(e - t * 0.7, 0), u(e - t, -t * 0.62)]);
    c.fill();
    const m = u(e - t * 0.4, 0);
    L.block(m[0], m[1], 6);
    const n = u(e - t * 1.15, 0);
    L.add({
      x: n[0],
      y: n[1],
      r: 0,
      way,
      to: [-Math.cos(a), Math.sin(a)],
      text: NAME[id],
      col: TINT[id],
      font: s.font(600, 13),
    });
  }
  nameBalls(s, L, balls, k, { ink: '#fff', sub: '#c3cbd9', ea: '#8cc3ff' });
  L.draw();
}
