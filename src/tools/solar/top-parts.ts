/** 上から見た図の部品: 描くときに渡す値・名前の置き場・球と土星の環 */
import type { Vec3 } from '@lib/astro/vec';
import { type Ball, ball } from './ball';
import { type Id, NAME, ORBIT } from './model';

type RangeKey = 'mars' | 'saturn' | 'neptune';
export type P2 = [number, number];

export interface TopScene {
  c: CanvasRenderingContext2D;
  W: number;
  H: number;
  /** 装置の画素の倍率 */
  dpr: number;
  key: RangeKey;
  /** 図に収める太陽からの距離 [au] */
  range: number;
  sel: Id;
  /** 日心位置（日付の黄道の直交座標）[au] */
  pos: Record<Ball, Vec3>;
  orbit: (id: Ball) => Vec3[];
  /** 選んだ惑星までの距離の文字 */
  dist: string;
  font: (w: number, px: number) => string;
}

export const ALL: readonly Ball[] = ['me', 've', 'ea', 'ma', 'ju', 'sa', 'ur', 'ne'];
export const auOf = (id: Ball): number => (id === 'ea' ? 1 : ORBIT[id][0]);
export const inRange = (s: TopScene, p: Vec3): boolean => Math.hypot(p[0], p[1]) <= s.range * 1.02;

const BASE: Record<Ball, number> = { me: 6.5, ve: 10, ea: 10.5, ma: 8, ju: 14, sa: 11.5, ur: 9.5, ne: 9.5 };
/** 太陽の半径 [px]。範囲を広げるほど小さくして、内側の軌道にかぶせない */
const SUN_R: Record<RangeKey, number> = { mars: 17, saturn: 6, neptune: 3.6 };
/** 縁の矢じりと名前の色（図の地はテーマに依らず暗い） */
export const TINT: Record<Ball, string> = {
  me: '#b4b8c0',
  ve: '#ead07a',
  ea: '#62aaf2',
  ma: '#ff7a52',
  ju: '#dcaa78',
  sa: '#e5c35e',
  ur: '#6ad4d4',
  ne: '#8b9dff',
};
/** 太陽の半径 [px]。水星の軌道（1 au が k [px]）に光の形が触れない大きさにする */
export const sunR = (s: TopScene, k: number): number =>
  s.key === 'mars' ? Math.min(SUN_R.mars, k * 0.145) : SUN_R[s.key];
/** 球の半径 [px]。軌道の半径 orb [px] に比べて大きすぎれば縮める */
export const ballR = (id: Ball, orb: number): number => Math.max(1.7, Math.min(BASE[id], orb * 0.24));

/** 土星の環の片側（奥か手前） */
function ringHalf(c: CanvasRenderingContext2D, x: number, y: number, r: number, front: boolean): void {
  c.save();
  c.translate(x, y);
  c.rotate(-0.3);
  const arc = (q: number, w: number, col: string) => {
    c.strokeStyle = col;
    c.lineWidth = Math.max(0.8, w * r);
    c.beginPath();
    c.ellipse(0, 0, q * r, q * r * 0.34, 0, front ? 0 : Math.PI, front ? Math.PI : 2 * Math.PI);
    c.stroke();
  };
  arc(1.55, 0.34, 'rgb(176,152,104)');
  arc(1.98, 0.32, 'rgb(214,192,142)');
  c.restore();
}

/** 半径 r の球を置く。light は光の来る向き（右・上・手前） */
export function putBall(s: TopScene, id: Ball, x: number, y: number, r: number, light: Vec3): void {
  const c = s.c;
  const im = ball(id, r * s.dpr, light);
  const w = im.width / s.dpr;
  if (id === 'sa') ringHalf(c, x, y, r, false);
  c.drawImage(im, x - w / 2, y - w / 2, w, w);
  if (id === 'sa') ringHalf(c, x, y, r, true);
}

type Box = [number, number, number, number];
interface Label {
  x: number;
  y: number;
  /** 避ける円の半径。0 なら真ん中に置く */
  r: number;
  /** r が 0 のとき、名前を寄せる向き（図の内側。長さ 1） */
  to?: P2;
  /** r が 0 のとき、重なったら先に試す側（下が 1、上が -1） */
  way?: number;
  text: string;
  col: string;
  font: string;
}
/** 名前を、球・矢じり・ほかの名前に重ならない所へ置く */
export class Labels {
  private boxes: Box[] = [];
  private items: Label[] = [];
  constructor(
    private readonly s: TopScene,
    private readonly halo: string,
  ) {}
  block(x: number, y: number, r: number): void {
    this.boxes.push([x - r, y - r, 2 * r, 2 * r]);
  }
  /** 線の上に名前を置かない */
  line(a: { x: number; y: number }, b: { x: number; y: number }): void {
    const n = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / 5));
    for (let i = 0; i <= n; i++) this.block(a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n, 2);
  }
  add(l: Label, first = false): void {
    if (first) this.items.unshift(l);
    else this.items.push(l);
  }
  draw(): void {
    const { c, W, H } = this.s;
    const over = (b: Box) =>
      this.boxes.reduce(
        (a, q) =>
          a +
          Math.max(0, Math.min(b[0] + b[2], q[0] + q[2]) - Math.max(b[0], q[0])) *
            Math.max(0, Math.min(b[1] + b[3], q[1] + q[3]) - Math.max(b[1], q[1])),
        0,
      );
    for (const l of this.items) {
      c.font = l.font;
      const w = c.measureText(l.text).width;
      const h = 17;
      const { r } = l;
      const x = l.x + (l.to?.[0] ?? 0) * (w / 2);
      const y = l.y + (l.to?.[1] ?? 0) * (h / 2);
      /* 近い所から順に試す。球の名前は周りの 8 か所、縁の名前は上下とその内側 */
      const cand: P2[] = r
        ? [r, r + 8, r + 17, r + 26].flatMap((r): P2[] => [
            [x + r + 3, y - h / 2],
            [x + r * 0.7 + 2, y - r - h + 2],
            [x + r * 0.7 + 2, y + r - 2],
            [x - r - 3 - w, y - h / 2],
            [x - r * 0.7 - 2 - w, y - r - h + 2],
            [x - r * 0.7 - 2 - w, y + r - 2],
            [x - w / 2, y - r - h - 1],
            [x - w / 2, y + r + 1],
          ])
        : [0, 14, 28, 42, 56].flatMap((d) =>
            [0, 0.5, 1, -0.5, -1, 1.5, 2, -1.5, -2].map(
              (k): P2 => [
                x - w / 2 + d * (l.to?.[0] ?? 0),
                y - h / 2 + d * (l.to?.[1] ?? 0) + k * (l.way ?? 1) * (h + 1),
              ],
            ),
          );
      let best: Box | null = null;
      let low = Number.POSITIVE_INFINITY;
      for (const [bx, by] of cand) {
        const b: Box = [Math.max(3, Math.min(W - 3 - w, bx)), Math.max(3, Math.min(H - 3 - h, by)), w, h];
        const v = over(b);
        if (v < low) {
          low = v;
          best = b;
        }
        if (!v) break;
      }
      if (!best) continue;
      this.boxes.push(best);
      c.textAlign = 'left';
      c.textBaseline = 'middle';
      c.lineJoin = 'round';
      c.lineWidth = 3.5;
      c.strokeStyle = this.halo;
      c.strokeText(l.text, best[0], best[1] + h / 2);
      c.fillStyle = l.col;
      c.fillText(l.text, best[0], best[1] + h / 2);
    }
  }
}

/**
 * 球の名前を足す。軌道が小さくて太陽の近くに固まる惑星の名前は出さず、地球と選んだ惑星はいつも出す。k は 1 au の長さ [px]。
 * 画面での距離で分けると、公転のたびに名前が点滅する
 */
export function nameBalls(
  s: TopScene,
  L: Labels,
  at: { id: Ball; x: number; y: number; r: number }[],
  k: number,
  col: { ink: string; sub: string; ea: string },
): void {
  for (const b of at) L.block(b.x, b.y, b.r * (b.id === 'sa' ? 1.6 : 1) + 1);
  for (const b of at) {
    const r = b.r * (b.id === 'sa' ? 1.7 : 1);
    if (b.id === s.sel)
      L.add({ x: b.x, y: b.y, r, text: `${NAME[b.id]} ${s.dist}`, col: col.ink, font: s.font(700, 15) }, true);
    else if (b.id === 'ea' || k * auOf(b.id) > 20)
      L.add({
        x: b.x,
        y: b.y,
        r,
        text: NAME[b.id],
        col: b.id === 'ea' ? col.ea : col.sub,
        font: s.font(b.id === 'ea' ? 700 : 600, 13),
      });
  }
}

/** 範囲の外の惑星。縁で隣り合う 2 つは、名前を互いに離れる側へ寄せる */
export function outside(s: TopScene): { id: Ball; a: number; way: number }[] {
  const o = ALL.filter((id) => !inRange(s, s.pos[id])).map((id) => ({ id, a: Math.atan2(s.pos[id][1], s.pos[id][0]) }));
  return o.map((q) => {
    const near = o.find((w) => w !== q && Math.cos(w.a - q.a) > 0.9);
    return { ...q, way: near && Math.sin(q.a) > Math.sin(near.a) ? -1 : 1 };
  });
}

let layer: { key: string; cv: HTMLCanvasElement } | null = null;
/** 動かない絵（円盤と軌道）を 1 度だけ描いて使い回す */
export function still(s: TopScene, paint: (c: CanvasRenderingContext2D) => void): void {
  const key = [s.W, s.H, s.dpr, s.key].join(' ');
  if (layer?.key !== key) {
    const cv = document.createElement('canvas');
    cv.width = s.c.canvas.width;
    cv.height = s.c.canvas.height;
    const c = cv.getContext('2d');
    if (!c) return;
    c.scale(s.dpr, s.dpr);
    paint(c);
    layer = { key, cv };
  }
  /* 画素をそのまま写す（拡大率が端数でも、引き伸ばしてにじませない） */
  s.c.save();
  s.c.resetTransform();
  s.c.drawImage(layer.cv, 0, 0);
  s.c.restore();
}

/** 点の列をなぞる */
export function trace(c: CanvasRenderingContext2D, ps: readonly P2[]): void {
  c.beginPath();
  ps.forEach(([x, y], i) => {
    if (i) c.lineTo(x, y);
    else c.moveTo(x, y);
  });
}
