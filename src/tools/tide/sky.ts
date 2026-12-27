/**
 * 月と太陽の引力の図: 斜め上から見下ろした地球・地球を包む海・月・太陽と、力の矢印・港。
 * 位置と矢印は赤道の面の上で計算し、画面へは縦を縮めて置く
 */

import { COL, dpr, surface, TEX, txt } from './fig';
import { CE, drawBall, drawWater, fbm, fract, NA, rgb, SE, shade, sprite, sunSprite } from './globe';
import { type Ring, ringEta, type Shio } from './model';

export interface SkyFig {
  sun: boolean;
  /** 矢印: 月の引力そのもの（pull）か中心との差（diff）。sE は 0→1 で切り替えの途中 */
  arrows: 'pull' | 'diff';
  sE: number;
  /** 月の向き・港の向き [rad]、月の距離（地球の半径の倍数）、太陽の潮汐力の比 */
  moonTh: number;
  portTh: number;
  moonD: number;
  sunK: number;
  ring: Ring;
  shio: Shio;
  /** 港のラベル（満潮・満ち潮・干潮・引き潮） */
  portTag: string;
  /** 水の粒を描く（動きを減らす設定では描かない） */
  drops: boolean;
}
export interface SkyGeo {
  cx: number;
  cy: number;
  R: number;
  w: number;
  h: number;
  /** 赤道の面の縦の縮み（見下ろす高さの正弦） */
  sy: number;
}

/** 宇宙の地の上の文字の色（テーマによらない） */
const ON_SPACE = '#e6e8e4',
  ON_SPACE2 = '#b4bec8',
  HI_SPACE = '#ffb27a',
  LO_SPACE = '#9fd0ff',
  HALO = 'rgba(6,9,16,.72)';
const PORT_LON_RAD = (135 * Math.PI) / 180;
/** 太陽ありの図で月を置く距離（地球の半径の倍数）。図に収めるため縮める */
const MOON_D_SUN = 3.3;
/** 水の平均の半径（地球の半径の倍数） */
const SEA = 1.3;
type G = CanvasRenderingContext2D;

/** 画面の角度ごとの水の輪郭（地球の半径の倍数） */
const sil = new Float32Array(NA);
/** 輪郭の候補の数: 画面の角度ごとに、手前と奥へ −0.6〜0.6 rad ずらした 7 点 */
const NT = 7;
/** 候補ごとの、赤道の上の角度・海面の高さの重み（極へ向かって 0 に近づける）・画面での縮み */
const RIM = new Float64Array(NA * NT * 3);
for (let i = 0; i < NA * NT; i++) {
  const a = (Math.floor(i / NT) / NA) * 2 * Math.PI,
    t = ((i % NT) - 3) * 0.2,
    x = Math.cos(a) * Math.cos(t),
    y = Math.sin(a) * Math.cos(t) * SE - Math.sin(t) * CE;
  RIM.set([Math.atan2(y, x), x * x + y * y, Math.cos(t)], i * 3);
}
function outline(ring: Ring, k: number): void {
  for (let i = 0, o = 0; i < NA; i++) {
    let best = 0;
    for (let j = 0; j < NT; j++, o += 3)
      best = Math.max(best, (SEA + k * ringEta(ring, RIM[o]) * RIM[o + 1]) * RIM[o + 2]);
    sil[i] = best;
  }
}
function silPath(g: G, cx: number, cy: number, R: number): void {
  g.beginPath();
  for (let i = 0; i < NA; i++) {
    const a = (i / NA) * 2 * Math.PI;
    g.lineTo(cx + sil[i] * R * Math.cos(a), cy - sil[i] * R * Math.sin(a));
  }
  g.closePath();
}

/* ---------- 背景 ---------- */
/** 星空: うすい天の川と、明るさと色の違う星 */
function space(g: G, w: number, h: number): void {
  const [r0, g0, b0] = rgb(COL.space),
    d = dpr(),
    n = Math.round(w / 3),
    m = Math.round(h / 3),
    neb = sprite(`neb${COL.space}`, n, m, (q) =>
      shade(q, n, m, (x, y) => {
        const u = x / n,
          v = y / m,
          a = (v - 0.86 + 0.62 * u) / 0.2,
          k = Math.exp(-a * a) * (0.25 + 0.75 * fbm(u * 6, v * 6, 4)) * 1.1,
          dust = Math.max(0, fbm(u * 9 + 5, v * 9 + 2, 4) - 0.5) * 0.5 * Math.exp(-a * a * 4),
          l = Math.max(0, k - dust);
        return [r0 + 24 * l, g0 + 29 * l, b0 + 46 * l, 255];
      }),
    ),
    stars = sprite(`stars${d}`, Math.round(w * d), Math.round(h * d), (q) => {
      q.scale(d, d);
      const N = Math.round((w * h) / 900);
      for (let i = 0; i < N; i++) {
        const a = fract(i * 0.754877 + 0.31),
          b = fract(i * 0.569841 + 0.17),
          e = fract(Math.sin(i * 91.7) * 4375.85),
          c = fract(Math.sin(i * 37.3) * 9631.7),
          m2 = e ** 9;
        q.fillStyle = c < 0.2 ? '#ffd9b0' : c > 0.75 ? '#bcd6ff' : '#fff';
        q.globalAlpha = 0.16 + 0.7 * m2;
        q.beginPath();
        q.arc(a * w, b * h, 0.45 + 0.85 * m2, 0, 7);
        q.fill();
      }
    });
  if (neb) g.drawImage(neb, 0, 0, w, h);
  if (stars) g.drawImage(stars, 0, 0, w, h);
}

/** 左の端の太陽と、そのまわりの光 */
function sun(g: G, w: number, cy: number): void {
  const r = w * 0.15,
    x = -w * 0.09,
    s = sunSprite(Math.round(r * dpr())),
    gl = g.createRadialGradient(x, cy, r * 0.96, x, cy, r * 3.4);
  gl.addColorStop(0, 'rgba(255,170,80,.42)');
  gl.addColorStop(0.18, 'rgba(255,150,70,.17)');
  gl.addColorStop(0.5, 'rgba(255,140,80,.05)');
  gl.addColorStop(1, 'rgba(255,140,80,0)');
  g.fillStyle = gl;
  g.fillRect(0, 0, w * 0.45, cy * 2);
  if (s) g.drawImage(s, x - r, cy - r, 2 * r, 2 * r);
}

/** 写真が届くまでの 1 色の球。太陽のある図では、太陽と反対の右半分を暗くする */
function plainBall(g: G, x: number, y: number, r: number, col: string, sun: boolean): void {
  g.fillStyle = col;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
  if (!sun) return;
  g.fillStyle = 'rgba(8,10,16,.7)';
  g.beginPath();
  g.arc(x, y, r, -Math.PI / 2, Math.PI / 2);
  g.fill();
}

export function drawSky(c: HTMLCanvasElement, f: SkyFig): SkyGeo | null {
  const s = surface(c);
  if (!s) return null;
  const { g, w, h } = s,
    d = dpr(),
    /* 横に長い図でも、大きさは短い辺に合わせる */
    b = Math.min(w, h),
    R = b * 0.12,
    cx = w * (f.sun ? 0.56 : 0.5),
    cy = h * 0.5,
    mR = Math.max(10, R * 0.22),
    D = f.sun ? MOON_D_SUN : f.moonD,
    ma = f.moonTh,
    /** 地球の半径を 1 とする位置 → 画面 */
    X = (x: number): number => cx + x * R,
    Y = (y: number, z = 0): number => cy - (y * SE + z * CE) * R;
  g.save();
  g.beginPath();
  g.rect(0, 0, w, h);
  g.clip();
  /* 高さの誇張: 低い所でも海面が陸より上に残るよう、引き潮の深さに合わせて倍率を抑える */
  let lo = 0;
  for (const v of f.ring.eta) lo = Math.min(lo, v);
  const kE = Math.min(1.47, 0.2 / Math.max(1e-6, -lo));
  outline(f.ring, kE);
  const mx = X(D * Math.cos(ma)),
    my = Y(D * Math.sin(ma));

  space(g, w, h);
  if (f.sun) {
    sun(g, b, cy);
    g.strokeStyle = 'rgba(255,255,255,.26)';
    g.setLineDash([3, 4]);
    g.lineWidth = 1;
    g.beginPath();
    g.ellipse(cx, cy, D * R, D * R * SE, 0, 0, 7);
    g.stroke();
    g.setLineDash([]);
    txt(g, '太陽', b * 0.075, cy + b * 0.08 + 18, { col: ON_SPACE, size: 15, w: 700, halo: HALO });
  }

  /* 海と地球 */
  const lit = f.sun ? 'rgba(178,226,255,' : 'rgba(178,220,246,';
  drawWater(g, 'back', cx, cy, R, sil, f.sun);
  if (TEX.earth) drawBall(g, 'earth', TEX.earth, { cx, cy, R, rot: f.portTh - PORT_LON_RAD, sun: f.sun, d });
  else plainBall(g, cx, cy, R, COL.land, f.sun);
  drawWater(g, 'front', cx, cy, R, sil, f.sun);
  /* 海面の線。太陽の側ほど明るい */
  const eg = g.createLinearGradient(cx - 1.5 * R, 0, cx + 1.5 * R, 0);
  eg.addColorStop(0, `${lit}.95)`);
  eg.addColorStop(1, `${lit}${f.sun ? '.4' : '.75'})`);
  g.strokeStyle = eg;
  g.lineWidth = 1.4;
  silPath(g, cx, cy, R);
  g.stroke();
  /* 平均の海面 */
  g.strokeStyle = 'rgba(255,255,255,.5)';
  g.setLineDash([4, 4]);
  g.lineWidth = 1;
  g.beginPath();
  g.ellipse(cx, cy, SEA * R, SEA * R * SE, 0, 0, 7);
  g.stroke();
  g.setLineDash([]);
  /** 地球の裏に隠れる所 */
  const behind = (x: number, y: number): boolean => y > 0 && Math.hypot(x, y * SE) < 1;
  /* 赤道の海面: 手前は濃く、奥は薄く */
  for (const front of [false, true]) {
    g.strokeStyle = front ? 'rgba(214,240,255,.85)' : 'rgba(214,240,255,.4)';
    g.lineWidth = front ? 1.4 : 1;
    g.beginPath();
    let on = false;
    for (let i = 0; i <= 90; i++) {
      const a = (i / 90) * Math.PI + (front ? Math.PI : 0),
        r = SEA + kE * ringEta(f.ring, a),
        x = r * Math.cos(a),
        y = r * Math.sin(a);
      if (behind(x, y)) on = false;
      else if (on) g.lineTo(X(x), Y(y));
      else {
        g.moveTo(X(x), Y(y));
        on = true;
      }
    }
    g.stroke();
  }
  if (f.drops) {
    g.fillStyle = '#fff';
    for (const p of f.ring.tr) {
      const top = SEA + kE * ringEta(f.ring, p.a),
        r = 1 + (top - 1) * p.r,
        x = r * Math.cos(p.a),
        y = r * Math.sin(p.a);
      if (behind(x, y)) continue;
      g.globalAlpha = f.sun ? 0.62 - 0.22 * Math.cos(p.a) : 0.72;
      g.beginPath();
      g.arc(X(x), Y(y), 1.5, 0, 7);
      g.fill();
    }
    g.globalAlpha = 1;
  }

  /* 自転の向き: 北極のまわりの弧 */
  const a0 = -0.9,
    a1 = 2.5,
    at = (a: number): [number, number] => [X(0.36 * Math.cos(a)), Y(0.36 * Math.sin(a), 0.93)];
  g.strokeStyle = 'rgba(255,255,255,.8)';
  g.lineWidth = 2;
  g.beginPath();
  for (let i = 0; i <= 24; i++) g.lineTo(...at(a0 + (i / 24) * (a1 - a0)));
  g.stroke();
  /* 矢じりは図の大きさによらず同じ大きさ */
  const [ax, ay] = at(a1 - 0.05),
    [bx, by] = at(a1),
    al = Math.hypot(bx - ax, by - ay) || 1,
    tx = (bx - ax) / al,
    ty = (by - ay) / al;
  g.fillStyle = '#fff';
  g.beginPath();
  g.moveTo(bx + tx * 7, by + ty * 7);
  g.lineTo(bx - tx * 2 - ty * 5, by - ty * 2 + tx * 5);
  g.lineTo(bx - tx * 2 + ty * 5, by - ty * 2 - tx * 5);
  g.closePath();
  g.fill();
  txt(g, '地球', cx, cy + R * 0.25 + 5, { al: 'center', col: ON_SPACE, w: 700, halo: 'rgba(0,0,0,.55)' });

  /* 月 */
  g.strokeStyle = 'rgba(255,255,255,.5)';
  g.setLineDash([2, 3]);
  g.lineWidth = 1;
  g.beginPath();
  g.arc(mx, my, mR + 6, 0, 7);
  g.stroke();
  g.setLineDash([]);
  /* 表側（月面の経度 0）を地球へ向ける */
  if (TEX.moon) drawBall(g, 'moon', TEX.moon, { cx: mx, cy: my, R: mR, rot: ma + Math.PI, sun: f.sun, d });
  else plainBall(g, mx, my, mR, COL.moon, f.sun);
  txt(g, '月', mx, my - mR - 10, { al: 'center', col: ON_SPACE, w: 700, size: 15, halo: HALO });

  forces(g, f, X, Y);

  /* 港 */
  const tp = f.portTh,
    ux = Math.cos(tp),
    uy = Math.sin(tp),
    rp = SEA + kE * ringEta(f.ring, tp),
    px = X(ux),
    py = Y(uy),
    sx = X(rp * ux),
    sy = Y(rp * uy),
    L = Math.hypot(sx - px, sy - py) || 1,
    vx = (sx - px) / L,
    vy = (sy - py) / L;
  /* 地球の裏側に回った港は薄く描き、線は地球の輪郭の外だけを見せる */
  const hid = behind(ux, uy),
    far = Math.min(1, Math.max(0, uy / 0.4));
  g.save();
  if (hid) {
    g.beginPath();
    g.rect(0, 0, w, h);
    g.arc(cx, cy, R, 0, 2 * Math.PI);
    g.clip('evenodd');
  }
  g.lineCap = 'round';
  for (const [col, lw] of [
    ['rgba(6,9,16,.5)', 4.5],
    ['#fff', 2],
  ] as const) {
    g.strokeStyle = col;
    g.lineWidth = lw;
    g.beginPath();
    g.moveTo(px, py);
    g.lineTo(sx, sy);
    g.moveTo(sx - vy * 7, sy + vx * 7);
    g.lineTo(sx + vy * 7, sy - vx * 7);
    g.stroke();
  }
  g.restore();
  g.globalAlpha = 1 - 0.35 * far;
  g.fillStyle = COL.hi;
  g.beginPath();
  g.arc(px, py, 6.5, 0, 7);
  g.fill();
  g.strokeStyle = '#fff';
  g.lineWidth = 2;
  g.stroke();
  g.globalAlpha = 1;
  /* ラベルは水の輪郭の外へ出す */
  const sa = Math.atan2(-(sy - cy), sx - cx),
    edge = Math.max(Math.hypot(sx - cx, sy - cy), sil[Math.round((sa / (2 * Math.PI) + 1) * NA) % NA] * R) + 30,
    lx = Math.min(w - 30, Math.max(30, cx + edge * Math.cos(sa))),
    ly = Math.min(h - 26, Math.max(20, cy - edge * Math.sin(sa)));
  txt(g, '港', lx, ly - 2, { al: 'center', col: ON_SPACE, w: 700, size: 15, halo: HALO });
  const tagCol = f.portTag === '満潮' ? HI_SPACE : f.portTag === '干潮' ? LO_SPACE : ON_SPACE2;
  txt(g, f.portTag, lx, ly + 16, { al: 'center', col: tagCol, w: 700, size: 13, halo: HALO });

  if (f.sun) {
    const col = f.shio === '大潮' ? HI_SPACE : f.shio === '小潮' ? LO_SPACE : ON_SPACE;
    txt(g, f.shio, 14, 32, { size: 22, w: 700, col, halo: HALO });
  }
  txt(g, f.sun ? '月の距離と大きさは縮めて表示' : '月の距離は縮めて表示', w - 10, h - 10, {
    al: 'right',
    col: ON_SPACE2,
    size: 12,
    halo: HALO,
  });
  if (!f.sun)
    txt(g, 'ドラッグで移動', Math.min(w - 50, Math.max(50, mx)), Math.min(h - 28, my + mR + 24), {
      al: 'center',
      col: ON_SPACE2,
      size: 12,
      halo: HALO,
    });
  g.restore();
  return { cx, cy, R, w, h, sy: SE };
}

function arrow(
  g: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  col: string,
  lw = 2,
  hd = 8,
): void {
  const dx = x1 - x0,
    dy = y1 - y0,
    L = Math.hypot(dx, dy);
  g.strokeStyle = col;
  g.fillStyle = col;
  g.lineWidth = lw;
  g.lineCap = 'round';
  if (L < 1.5) {
    g.beginPath();
    g.arc(x0, y0, lw, 0, 7);
    g.fill();
    return;
  }
  const h = Math.min(hd, L * 0.55),
    ux = dx / L,
    uy = dy / L;
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1 - ux * h * 0.7, y1 - uy * h * 0.7);
  g.stroke();
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x1 - ux * h - uy * h * 0.5, y1 - uy * h + ux * h * 0.5);
  g.lineTo(x1 - ux * h + uy * h * 0.5, y1 - uy * h - ux * h * 0.5);
  g.closePath();
  g.fill();
}
/** 力の矢印: 月は位置ごとの引力と中心の引力の差、太陽は遠いので潮汐の近似 k(3(p·n)n − p)。写真の上で読めるよう縁を付ける */
function forces(g: G, f: SkyFig, X: (x: number) => number, Y: (y: number) => number): void {
  const ma = f.moonTh,
    gm = (x: number, y: number): [number, number] => {
      const dx = Math.cos(ma) * f.moonD - x,
        dy = Math.sin(ma) * f.moonD - y,
        r3 = Math.hypot(dx, dy) ** 3;
      return [dx / r3, dy / r3];
    },
    gc = gm(0, 0),
    ks = f.sun ? f.sunK / f.moonD ** 3 : 0,
    vec = ([x, y]: [number, number]): [number, number] => {
      const [gx, gy] = gm(x, y);
      if (f.arrows === 'pull') return [gx - f.sE * gc[0], gy - f.sE * gc[1]];
      return [gx - gc[0] + ks * 2 * x, gy - gc[1] - ks * y];
    },
    pts: [number, number][] = [[0, 0]];
  for (let i = 0; i < 12; i++)
    pts.push([0.78 * Math.cos(ma + (i * Math.PI) / 6), 0.78 * Math.sin(ma + (i * Math.PI) / 6)]);
  const vmax = Math.max(...pts.map((p) => Math.hypot(...vec(p)))),
    sc = Math.min(11, 1.6 / vmax);
  /* 矢印は凡例と同じ色。ライトでは色が濃いので、明るい縁にして写真の上で読めるようにする */
  const edge = rgb(COL.on)[1] > 110 ? 'rgba(6,9,16,.6)' : 'rgba(255,226,206,.85)';
  for (const pass of [0, 1])
    for (const q of pts) {
      const [vx, vy] = vec(q),
        a: [number, number, number, number] = [X(q[0]), Y(q[1]), X(q[0] + vx * sc), Y(q[1] + vy * sc)];
      if (pass === 0) arrow(g, ...a, q[0] || q[1] ? edge : 'rgba(6,9,16,.6)', 4.5, 10);
      else arrow(g, ...a, q[0] || q[1] ? COL.on : '#fff', 2, 8);
    }
}
