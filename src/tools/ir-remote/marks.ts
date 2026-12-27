/** 部屋の図に重ねるマーク。リモコンの持ち手・受光部・壁で反射する位置・光が止まる位置・ちらつく照明 */
import { clamp } from '@lib/num/clamp';
import { LAMP } from './furniture';
import type { Link } from './link';
import { aim, EYE, type Pose, ROOM, TOP, tip } from './room';
import { lampAt } from './rx';
import { add, type P3 } from './vec';
import { COLOR } from './waves';

type G = CanvasRenderingContext2D;
export interface Scene {
  l: Link;
  /** 部屋の絵の左上と大きさ */
  box: { x: number; y: number; w: number; h: number };
  small: boolean;
  sans: string;
  /** 赤外線を見せている */
  see: boolean;
  /** 向きを変えている途中 */
  turning: boolean;
  /** ドラッグの案内を出す */
  hint: boolean;
  /** 部屋の点 → 図の点 */
  at: (p: P3) => [number, number];
}

/** 向きを変える持ち手の場所 */
export const grip = (p: Pose): P3 => add(tip(p), aim(p), 0.42);

const circle = (g: G, [x, y]: readonly [number, number], r: number): void => {
  g.beginPath();
  g.arc(x, y, r, 0, 2 * Math.PI);
};
/** 中央から消えていく光 */
function halo(g: G, p: readonly [number, number], r: number, stops: readonly (readonly [number, string])[]): void {
  const q = g.createRadialGradient(...p, 0, ...p, r);
  for (const [k, c] of stops) q.addColorStop(k, c);
  g.fillStyle = q;
  circle(g, p, r);
  g.fill();
}
/** 縁取りした文字。部屋の絵の左右からはみ出さないように寄せる */
function label(
  g: G,
  { box, small, sans }: Scene,
  s: string,
  x: number,
  y: number,
  al: 'left' | 'center' | 'right',
): void {
  g.font = `600 ${small ? 11 : 12.5}px ${sans}`;
  const w = g.measureText(s).width;
  const left = clamp(al === 'left' ? x : al === 'right' ? x - w : x - w / 2, box.x + 6, box.x + box.w - 6 - w);
  g.textAlign = 'left';
  g.lineJoin = 'round';
  g.strokeStyle = 'rgba(0,0,0,.75)';
  g.lineWidth = 3.5;
  g.strokeText(s, left, y);
  g.fillStyle = COLOR.ink;
  g.fillText(s, left, y);
}

/** リモコンの先から伸びる持ち手 */
function handle(g: G, s: Scene): void {
  const { l, at, turning } = s;
  const { me } = l.c;
  const [a, b] = [at(tip(me)), at(grip(me))];
  g.strokeStyle = 'rgba(255,255,255,.75)';
  g.lineWidth = 1.5;
  g.setLineDash([2, 4]);
  g.beginPath();
  g.moveTo(...a);
  g.lineTo(...b);
  g.stroke();
  g.setLineDash([]);
  g.fillStyle = turning ? COLOR.num : '#fff';
  circle(g, b, 7);
  g.fill();
  g.strokeStyle = '#14181c';
  g.lineWidth = 1.6;
  g.beginPath();
  g.arc(...b, 3.4, -2.5, 1.6);
  g.stroke();
  if (!s.hint) return;
  const c = at([me.x, TOP, me.z]);
  label(g, s, 'ドラッグで移動・回転', c[0] + 62, c[1] + 34, 'left');
}

/** 受光部。光が届いている間だけ光る */
function eye(g: G, s: Scene): void {
  const { l, at, small } = s;
  const { r, rx } = l.shot;
  const p = at(EYE);
  const R = small ? 8 : 11;
  const got = l.run && l.rt > 0;
  const lit = got && r.e > rx.emin * 0.8 && l.lit(l.rt);
  if (lit)
    halo(g, p, R * 2.6, [
      [0, 'rgba(240,220,255,.95)'],
      [0.35, 'rgba(196,140,255,.6)'],
      [1, 'rgba(160,90,255,0)'],
    ]);
  g.strokeStyle = lit ? '#fff' : got ? COLOR.ir : 'rgba(255,255,255,.8)';
  g.lineWidth = lit ? 2.4 : 1.5;
  circle(g, p, R);
  g.stroke();
  label(g, s, '受光部', p[0], p[1] + (small ? 21 : 27), 'center');
}

/** ちらつく照明。波形の盛り上がりと同じ時刻で明るくなる */
function lamp(g: G, s: Scene): void {
  const { l, at, small, see } = s;
  const p = at(LAMP);
  if (see) {
    const v = l.run ? lampAt(l.rt / 1e6) : 0.35;
    halo(g, p, small ? 34 : 58, [
      [0, `rgba(222,190,255,${0.15 + 0.75 * v})`],
      [1, 'rgba(170,100,255,0)'],
    ]);
  }
  label(g, s, '照明', p[0], p[1] - (small ? 20 : 30), 'center');
}

/** 反射する位置のマークを表示する、反射した光の明るさ */
export const SEEN = 0.3;
/** 家具ではなく、部屋の壁の上の点か */
const onWall = ([x, , z]: P3): boolean => Math.min(x, ROOM[0] - x, z, ROOM[2] - z) < 0.01;

export function drawMarks(g: G, s: Scene): void {
  const { l, box, at } = s;
  const { r } = l.shot;
  g.save();
  g.beginPath();
  g.rect(box.x, box.y, box.w, box.h);
  g.clip();
  g.textBaseline = 'alphabetic';
  handle(g, s);
  eye(g, s);
  if (r.boxed && l.c.box) {
    const p = at(add(l.c.box, [-0.36, 0.14, 0]));
    label(g, s, 'ここで止まる', p[0] - 4, p[1], 'right');
  }
  if (r.via > SEEN) {
    const p = at(r.spot);
    g.save();
    g.globalAlpha = Math.min(1, (r.via - SEEN) / 0.1);
    g.strokeStyle = '#fff';
    g.lineWidth = 1.6;
    circle(g, p, 5);
    g.stroke();
    label(g, s, onWall(r.spot) ? '壁で反射' : 'ここで反射', p[0], p[1] - 13, 'center');
    g.restore();
  }
  if (l.c.lamp) lamp(g, s);
  g.restore();
}
