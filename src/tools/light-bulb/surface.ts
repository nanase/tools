/** フィラメントの表面の原子の図 */
import type { Area, Pt, Spot } from '@lib/ui/figure-notes';
import { type Atom, type Atoms, GAP, surface, WIDTH } from './atoms';
import { css, hot, type RGB } from './light';
import { disc } from './marks';

type G = CanvasRenderingContext2D;

/** 原子の列の間隔 */
const ROW = 1.1;
/** アルゴンの原子の色。明るい所・本体・縁 */
const ARGON = ['#d9efff', '#6fa9d8', '#2b567d'] as const;

/** 図の上の配置 */
export interface Ground {
  /** 長さの 1 単位の大きさ [px] */
  k: number;
  /** 表面の高さ [px] */
  y: number;
  /** 左端の位置 [px] */
  x: number;
}
/** 幅 w の図での配置。high は解説の文を避けた高さ */
export function ground(w: number, high: number): Ground {
  const k = Math.max(w / WIDTH, 11);
  return { k, y: high * 0.74, x: (w - WIDTH * k) / 2 };
}
/** 図に入る高さ */
export const room = ({ k, y }: Ground): number => Math.max(10, y / k + 1);

function ball(g: G, x: number, y: number, r: number, [light, body, edge]: readonly [string, string, string]): void {
  const q = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.08, x, y, r);
  q.addColorStop(0, light);
  q.addColorStop(0.62, body);
  q.addColorStop(1, edge);
  g.fillStyle = q;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
}

/** T は表面の温度 [K] */
export function drawSurface(g: G, atoms: Atoms, at: Ground, w: number, h: number, T: number): void {
  const { k } = at;
  const c = hot(T);
  const shade = (gain: number, add: Readonly<RGB>): string => css(c.map((v, i) => v * gain + add[i]));
  const metal = [
    shade(0.75, [0.25, 0.25, 0.25]),
    shade(0.8, [0.075, 0.08, 0.09]),
    shade(0.34, [0.02, 0.021, 0.025]),
  ] as const;

  const sky = g.createLinearGradient(0, 0, 0, at.y);
  sky.addColorStop(0, '#0c0f14');
  sky.addColorStop(1, css([0.012 + c[0] * 0.09, 0.014 + c[1] * 0.05, 0.02 + c[2] * 0.03]));
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);

  /* 表面の原子は、温度が高いほど大きく揺れる。奥の列から描く */
  const sway = 0.05 * Math.sqrt(T / 2772);
  for (let row = Math.ceil((h - at.y) / k / ROW) + 1; row >= 0; row--)
    for (let i = -2; i < WIDTH / GAP + 3; i++) {
      if (!row && atoms.holes.has(i)) continue;
      const x = (i + (row % 2) * 0.5) * GAP;
      const y = surface(x) + 0.45 - row * ROW;
      const seed = i * 7.3 + row * 3.1;
      const dx = sway * Math.sin(atoms.time * 31 + seed * 5);
      const dy = sway * Math.cos(atoms.time * 27 + seed * 3);
      ball(g, at.x + (x + dx) * k, at.y - (y + dy) * k, k * 0.66, metal);
    }
  g.shadowColor = css(c);
  for (const p of atoms.list) {
    const [x, y] = place(p, at);
    g.shadowBlur = p.w ? 14 : 0;
    ball(g, x, y, k * (p.w ? 0.66 : 0.6), p.w ? metal : ARGON);
  }
  g.shadowBlur = 0;
}

/** 左下の目盛りに重ならない、「フィラメントの表面」の名前の左の限界 [px] */
const CLEAR_X = 214;
/** 2 つの名前が重なる横と縦の差 [px] */
const LABEL = [114, 30] as const;

const place = (p: Atom, at: Ground): Pt => [at.x + p.x * at.k, at.y - p.y * at.k];
/** 段「表面」の名前の位置 */
export function surfaceSpots(atoms: Atoms, at: Ground, w: number, h: number, A: Area): Spot[] {
  const mid = A.x + A.w / 2;
  const spots: Spot[] = [
    {
      id: 'surf',
      at: [Math.max(mid, A.x + CLEAR_X), at.y + (A.h - at.y) * 0.5],
      dot: [mid, at.y + 22],
      shape: [
        [0, at.y - 4],
        [w, at.y - 4],
        [w, h],
        [0, h],
      ],
      plain: true,
    },
  ];
  const name = (p: Pt, dx: number, dy: number): [number, number] => [
    dx > 0 ? Math.min(w - 80, p[0] + dx) : Math.max(80, p[0] + dx),
    Math.max(76, p[1] + dy),
  ];
  const gas = atoms.list.find((p) => !p.w && p.x > 10 && p.x < 40 && p.y > 6);
  const fly = atoms.flying();
  let taken: Pt | null = null;
  if (gas) {
    const p = place(gas, at);
    taken = name(p, 70, -30);
    spots.push({ id: 'gas', at: taken, to: p, dot: p, shape: disc(p, 14) });
  }
  if (fly) {
    const p = place(fly, at);
    const q = name(p, -80, -24);
    if (taken && Math.abs(q[0] - taken[0]) < LABEL[0] && Math.abs(q[1] - taken[1]) < LABEL[1])
      q[1] = taken[1] + LABEL[1];
    spots.push({ id: 'fly', at: q, to: p, dot: p, shape: disc(p, 15) });
  }
  return spots;
}
