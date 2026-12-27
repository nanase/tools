/**
 * 場面のバーのサムネイル（204×128）。少数の場面は軌道の線、太陽系は楕円、星団は星の散らばり、
 * 銀河の衝突は近づいたあとの尾と橋、恒星の接近は乱れた円盤、冷たい崩壊は縮んだあとの星団。
 * 時間を進めて描くもの（銀河の衝突・恒星の接近・冷たい崩壊）は何回かに分けて描く
 */
import { PALRGB, palAt, SPAL, tGlow } from './draw';
import { hexA } from './fmt';
import { directAcc } from './phys';
import { BFLY_T, build, KEYS, PAL, PRESETS, type PSys, pInit, pStep, type SceneKey, TAU, UNITS } from './scenes';

const W = 204,
  H = 128;
/** 銀河の衝突の絵の時刻（億年） */
const GAL_THUMB_T = 3;

type Pt = readonly [number, number];
type Job = () => boolean;

function prep(c: HTMLCanvasElement): CanvasRenderingContext2D | null {
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  return g;
}

function fitBox(pts: readonly Pt[], pad: number, cx?: number, cy?: number): (x: number, y: number) => Pt {
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity;
  for (const [x, y] of pts) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (cx !== undefined && cy !== undefined) {
    const hx = Math.max(Math.abs(x0 - cx), Math.abs(x1 - cx)),
      hy = Math.max(Math.abs(y0 - cy), Math.abs(y1 - cy));
    x0 = cx - hx;
    x1 = cx + hx;
    y0 = cy - hy;
    y1 = cy + hy;
  }
  const s = Math.min((W - 2 * pad) / Math.max(1e-9, x1 - x0), (H - 2 * pad) / Math.max(1e-9, y1 - y0)),
    mx = (x0 + x1) / 2,
    my = (y0 + y1) / 2;
  return (x, y) => [W / 2 + (x - mx) * s, H / 2 - (y - my) * s];
}

function cluster(c: HTMLCanvasElement): void {
  const g = prep(c);
  if (!g) return;
  const sp = PRESETS.cluster(1500),
    clip = (v: number) => Math.max(-1.6, Math.min(1.6, v)),
    T = fitBox(
      sp.b.filter((_, i) => i % 5 === 0).map((o) => [clip(o.p[0]), clip(o.p[1])] as const),
      6,
      0,
      0,
    );
  let s2 = 0;
  for (const o of sp.b) s2 += o.v[0] ** 2 + o.v[1] ** 2 + o.v[2] ** 2;
  const ref = Math.sqrt(s2 / sp.b.length),
    col = [0, 0, 0];
  g.globalCompositeOperation = 'lighter';
  for (const o of sp.b) {
    const [x, y] = T(o.p[0], o.p[1]);
    palAt(SPAL.speed, 0.55 + Math.log2(Math.hypot(...o.v) / ref + 1e-9) / 3, col, 0);
    g.fillStyle = `rgba(${(col[0] * 255) | 0},${(col[1] * 255) | 0},${(col[2] * 255) | 0},.55)`;
    g.fillRect(x - 0.9, y - 0.9, 1.8, 1.8);
  }
  g.globalCompositeOperation = 'source-over';
}

/** Q を T まで刻み dt の Leapfrog（直接の和）で進め、着いたら draw を呼ぶ。1 回に per 段ずつ */
function leapJob(Q: PSys, dt: number, T: number, per: number, draw: () => void): Job {
  const a = new Float64Array(3 * Q.n);
  directAcc(Q, Q.x, a);
  return () => {
    for (let s = 0; s < per && Q.t < T - dt / 2; s++) {
      const { x, v } = Q,
        h = dt / 2;
      for (let i = 0; i < 3 * Q.n; i++) {
        v[i] += a[i] * h;
        x[i] += v[i] * dt;
      }
      directAcc(Q, x, a);
      for (let i = 0; i < 3 * Q.n; i++) v[i] += a[i] * h;
      Q.t += dt;
    }
    if (Q.t < T - dt / 2) return false;
    draw();
    return true;
  };
}

/** 3,000 個で GAL_THUMB_T まで（Leapfrog、刻み 0.005）。150 段ずつ */
function galaxies(c: HTMLCanvasElement): Job {
  const sp = PRESETS.galaxies(3000),
    Q = build(sp);
  const cores: number[] = [];
  for (let i = 0; i < Q.n; i++) if (!Q.ps[i]) cores.push(i);
  return leapJob(Q, sp.dt ?? 0.005, GAL_THUMB_T, 150, () => {
    const g = prep(c);
    if (!g) return;
    const cx = (Q.x[3 * cores[0]] + Q.x[3 * cores[1]]) / 2,
      cy = (Q.x[3 * cores[0] + 1] + Q.x[3 * cores[1] + 1]) / 2,
      d: number[] = [];
    for (let i = 0; i < Q.n; i += 3) d.push(Math.max(Math.abs(Q.x[3 * i] - cx), Math.abs(Q.x[3 * i + 1] - cy) * 1.6));
    d.sort((p, q) => p - q);
    const R = d[Math.floor(d.length * 0.95)],
      T = fitBox(
        [
          [cx - R, cy - R / 1.6],
          [cx + R, cy + R / 1.6],
        ],
        4,
      );
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < Q.n; i++) {
      if (!Q.ps[i]) continue;
      const [x, y] = T(Q.x[3 * i], Q.x[3 * i + 1]),
        k = PALRGB[Q.col[i]];
      g.fillStyle = `rgba(${(k[0] * 255) | 0},${(k[1] * 255) | 0},${(k[2] * 255) | 0},.7)`;
      g.fillRect(x - 0.9, y - 0.9, 1.8, 1.8);
    }
    g.globalCompositeOperation = 'source-over';
    for (const i of cores) {
      const [x, y] = T(Q.x[3 * i], Q.x[3 * i + 1]);
      tGlow(g, x, y, 2.6, '#e6e8e4');
    }
  });
}

/** 恒星の接近: 2,000 個で、近点を過ぎて 250 年のところ（Leapfrog、刻み 0.5 年） */
function flyby(c: HTMLCanvasElement): Job {
  const Q = build(PRESETS.flyby(2000));
  return leapJob(Q, 0.5, 1100, 100, () => {
    const g = prep(c);
    if (!g) return;
    const cx = Q.x[0],
      cy = Q.x[1],
      T = fitBox(
        [
          [cx - 150, cy - 95],
          [cx + 150, cy + 95],
        ],
        2,
      );
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < Q.n; i++) {
      if (!Q.ps[i]) continue;
      const [x, y] = T(Q.x[3 * i], Q.x[3 * i + 1]),
        k = PALRGB[Q.col[i]];
      g.fillStyle = `rgba(${(k[0] * 255) | 0},${(k[1] * 255) | 0},${(k[2] * 255) | 0},.65)`;
      g.fillRect(x - 0.8, y - 0.8, 1.6, 1.6);
    }
    g.globalCompositeOperation = 'source-over';
    for (const i of [0, 2]) {
      const [x, y] = T(Q.x[3 * i], Q.x[3 * i + 1]);
      if (x > -4 && x < W + 4 && y > -4 && y < H + 4) tGlow(g, x, y, 3, PAL[Q.col[i]]);
    }
  });
}

/** 冷たい崩壊: 400 個で、縮んで跳ね返ったあと（Leapfrog、刻み 0.1 万年）。色は速さ */
function collapse(c: HTMLCanvasElement): Job {
  const Q = build(PRESETS.collapse(400));
  return leapJob(Q, 0.1, 48, 20, () => {
    const g = prep(c);
    if (!g) return;
    const T = fitBox(
      [
        [-1.3, -1.3],
        [1.3, 1.3],
      ],
      4,
    );
    let s2 = 0;
    for (let i = 0; i < Q.n; i++) s2 += Q.v[3 * i] ** 2 + Q.v[3 * i + 1] ** 2 + Q.v[3 * i + 2] ** 2;
    const ref = Math.sqrt(s2 / Q.n),
      col = [0, 0, 0];
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < Q.n; i++) {
      const [x, y] = T(Q.x[3 * i], Q.x[3 * i + 1]);
      palAt(
        SPAL.speed,
        0.55 + Math.log2(Math.hypot(Q.v[3 * i], Q.v[3 * i + 1], Q.v[3 * i + 2]) / ref + 1e-9) / 3,
        col,
        0,
      );
      g.fillStyle = `rgba(${(col[0] * 255) | 0},${(col[1] * 255) | 0},${(col[2] * 255) | 0},.75)`;
      g.fillRect(x - 1, y - 1, 2, 2);
    }
    g.globalCompositeOperation = 'source-over';
  });
}

/** 太陽のまわりの楕円を、半径の平方根の目盛りで描く（外の惑星まで入れるため） */
function solar(c: HTMLCanvasElement): void {
  const g = prep(c);
  if (!g) return;
  const b = PRESETS.solar().b,
    G = UNITS.au.G,
    sun = b[0],
    T = (vx: number, vy: number): Pt => {
      const r = Math.hypot(vx, vy),
        q = (Math.sqrt(r) / Math.sqrt(31)) * 56;
      return r > 0 ? [W / 2 + (vx / r) * q, H / 2 - (vy / r) * q] : [W / 2, H / 2];
    };
  for (let i = 1; i < b.length; i++) {
    const o = b[i],
      rx = o.p[0] - sun.p[0],
      ry = o.p[1] - sun.p[1],
      vx = o.v[0] - sun.v[0],
      vy = o.v[1] - sun.v[1],
      mu = G * (1 + o.m),
      r = Math.hypot(rx, ry),
      a = 1 / (2 / r - (vx * vx + vy * vy) / mu),
      h = rx * vy - ry * vx,
      ex = (vy * h) / mu - rx / r,
      ey = (-vx * h) / mu - ry / r,
      e = Math.hypot(ex, ey),
      w = Math.atan2(ey, ex),
      bb = a * Math.sqrt(1 - e * e);
    g.strokeStyle = hexA(PAL[o.c], 0.7);
    g.lineWidth = 1.3;
    g.beginPath();
    for (let s = 0; s <= 96; s++) {
      const E = (s / 96) * TAU,
        px = a * (Math.cos(E) - e),
        py = bb * Math.sin(E),
        q = T(px * Math.cos(w) - py * Math.sin(w), px * Math.sin(w) + py * Math.cos(w));
      if (s) g.lineTo(q[0], q[1]);
      else g.moveTo(q[0], q[1]);
    }
    g.stroke();
  }
  for (let i = 1; i < b.length; i++) {
    const q = T(b[i].p[0] - sun.p[0], b[i].p[1] - sun.p[1]);
    tGlow(g, q[0], q[1], 1.7, PAL[b[i].c]);
  }
  tGlow(g, W / 2, H / 2, 3.4, PAL[0]);
}

const DUR: Partial<Record<SceneKey, number>> = {
  'star-planet': 1.02,
  binary: 2.12,
  lagrange: 0.99,
  figure8: 1.01,
  butterfly: BFLY_T / TAU,
  pythagorean: 7.6,
  galilean: 0.046,
  trojan: 30,
  horseshoe: 28,
  circumbinary: 0.63,
  swingby: 4,
};

/** 少数の場面: 同じ積分法で回して軌道を集める */
function few(k: SceneKey, c: HTMLCanvasElement): void {
  const g = prep(c);
  if (!g) return;
  const dur = DUR[k] ?? 1,
    sp = PRESETS[k](),
    Q = build(sp);
  pInit(Q);
  const rot = !!sp.rot,
    frm = (): [number, number, number, number] => {
      if (!rot) return [0, 0, 1, 0];
      let M = 0,
        ox = 0,
        oy = 0;
      for (let i = 0; i < Q.n; i++) {
        const m = Q.m[i];
        M += m;
        ox += m * Q.x[3 * i];
        oy += m * Q.x[3 * i + 1];
      }
      ox /= M;
      oy /= M;
      const dx = Q.x[3] - Q.x[0],
        dy = Q.x[4] - Q.x[1],
        r = Math.hypot(dx, dy);
      return [ox, oy, dx / r, dy / r];
    };
  const paths: Pt[][] = Q.name.map(() => []),
    rec = () => {
      const [ox, oy, cs, sn] = frm();
      for (let i = 0; i < Q.n; i++) {
        const dx = Q.x[3 * i] - ox,
          dy = Q.x[3 * i + 1] - oy;
        paths[i].push([cs * dx + sn * dy, -sn * dx + cs * dy]);
      }
    };
  rec();
  let guard = 0;
  while (Q.t < dur && guard++ < 60000) {
    pStep(Q, dur / 900);
    rec();
  }
  const all: Pt[] = [];
  for (const p of paths) for (let j = 0; j < p.length; j += 4) all.push(p[j]);
  const T = fitBox(all, 9);
  g.lineCap = 'round';
  for (let i = 0; i < Q.n; i++) {
    const p = paths[i],
      n = p.length,
      seg = 10,
      per = Math.ceil(n / seg),
      col = PAL[Q.col[i]];
    for (let s = 0; s < seg; s++) {
      const a = s * per,
        b = Math.min(n - 1, (s + 1) * per);
      if (b <= a) continue;
      g.strokeStyle = hexA(col, 0.12 + 0.78 * ((s + 1) / seg) ** 1.4);
      g.lineWidth = Q.m[i] > 0 ? 1.6 : 1;
      g.beginPath();
      for (let j = a; j <= b; j++) {
        const q = T(p[j][0], p[j][1]);
        if (j === a) g.moveTo(q[0], q[1]);
        else g.lineTo(q[0], q[1]);
      }
      g.stroke();
    }
  }
  for (let i = 0; i < Q.n; i++) {
    const p = paths[i][paths[i].length - 1],
      q = T(p[0], p[1]);
    if (Q.m[i] > 0) tGlow(g, q[0], q[1], Q.m[i] >= 0.08 ? 3 : 2, PAL[Q.col[i]]);
    else {
      g.fillStyle = PAL[Q.col[i]];
      g.beginPath();
      g.arc(q[0], q[1], 1.3, 0, TAU);
      g.fill();
    }
  }
}

/** 場面の小さな絵を 1 枚ずつ描く（1 枚ごとに間をあけて、操作を止めない）。canvasOf は場面の絵の canvas */
export function drawThumbs(canvasOf: (k: SceneKey) => HTMLCanvasElement | null): void {
  const ks = KEYS.slice();
  let job: Job | null = null;
  const next = (): void => {
    if (job) {
      let fin = true;
      try {
        fin = job();
      } catch (e) {
        console.error(e);
      }
      if (!fin) {
        setTimeout(next, 0);
        return;
      }
      job = null;
    }
    const k = ks.shift();
    if (!k) return;
    const c = canvasOf(k);
    try {
      if (c) {
        if (k === 'cluster') cluster(c);
        else if (k === 'galaxies') job = galaxies(c);
        else if (k === 'flyby') job = flyby(c);
        else if (k === 'collapse') job = collapse(c);
        else if (k === 'solar') solar(c);
        else few(k, c);
      }
    } catch (e) {
      console.error(e);
    }
    setTimeout(next, 0);
  };
  setTimeout(next, 30);
}
