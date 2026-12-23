/** 地面の絵。真上から見た図を 2D の canvas に描き、立体図の地面に貼る。長さは m */
import { xorshift32 } from '@lib/num/rng';
import type { Palette } from '@lib/street/colors';
import { type Rule, ringYields } from './driving';
import { ARMS, armPoint, REACH, type Road, STOP_GAP, TAU } from './road';

/** 縁石の角の円弧。中心（腕の座標）・半径・環道に接する角 */
export interface Corner {
  x: number;
  y: number;
  r: number;
  angle: number;
}
export function cornerOf(road: Road): Corner {
  const r = Math.max(12, road.bend),
    y = road.kerb(0) + r,
    x = Math.sqrt((road.outer + r) ** 2 - y * y);
  return { x, y, r, angle: Math.atan2(y, x) };
}

type Ctx = CanvasRenderingContext2D;
type XY = { x: number; y: number };

function trace(g: Ctx, points: readonly XY[], close = true): void {
  g.beginPath();
  for (const p of points) g.lineTo(p.x, p.y);
  if (close) g.closePath();
}

function stroke(g: Ctx, points: readonly XY[], width: number): void {
  trace(g, points, false);
  g.lineWidth = width;
  g.stroke();
}

function disc(g: Ctx, r: number, fill: string): void {
  g.beginPath();
  g.arc(0, 0, r, 0, TAU);
  g.fillStyle = fill;
  g.fill();
}

/** a から b まで、step ごとの値 */
const steps = (a: number, b: number, step: number): number[] =>
  Array.from({ length: Math.floor((b - a) / step + 1e-6) + 1 }, (_, i) => a + i * step);

/** 腕の軸をはさんで対称な、閉じた形。half は軸からの幅 */
const mirrored = (arm: number, xs: readonly number[], half: (x: number) => number): XY[] => [
  ...xs.map((x) => armPoint(arm, x, half(x))),
  ...[...xs].reverse().map((x) => armPoint(arm, x, -half(x))),
];

/** 車道の輪郭。out だけ外へ広げる */
export function roadOutline(g: Ctx, road: Road, out: number): void {
  const c = cornerOf(road),
    xs = [...steps(0, REACH - c.x, 2).map((d) => REACH - d), c.x];
  g.beginPath();
  for (let k = 0; k < ARMS; k++) {
    const a = (k * Math.PI) / 2,
      b = a + Math.PI / 2,
      side = (x: number, s: 1 | -1): void => {
        const p = armPoint(k, x, s * (road.kerb(x) + out));
        g.lineTo(p.x, p.y);
      };
    for (const x of [...xs].reverse()) side(x, -1);
    for (const x of xs) side(x, 1);
    const p = armPoint(k, c.x, c.y),
      q = armPoint((k + 1) % ARMS, c.x, -c.y);
    g.arc(p.x, p.y, c.r - out, a - Math.PI / 2, a - Math.PI + c.angle, true);
    g.arc(0, 0, road.outer + out, a + c.angle, b - c.angle);
    g.arc(q.x, q.y, c.r - out, b + Math.PI - c.angle, b + Math.PI / 2, true);
  }
  g.closePath();
}

/** 車線の線・分離島の先の斜線・横断歩道・停止線 */
function armMarks(g: Ctx, road: Road, arm: number): void {
  const at = (x: number, y: number): XY => armPoint(arm, x, y),
    out = steps(road.cross1 + 1.8, REACH, 1),
    paintEnd = road.narrow - 4;
  for (const s of [1, -1])
    stroke(
      g,
      out.map((x) => at(x, s * (road.kerb(x) - 0.4))),
      0.15,
    );
  stroke(g, [at(paintEnd, 0), at(REACH, 0)], 0.15);

  g.save();
  trace(
    g,
    mirrored(arm, steps(road.tip + 1.6, paintEnd, 0.7), (x) => Math.max(0, road.lane(x) - 1.75)),
  );
  g.lineWidth = 0.14;
  g.stroke();
  g.clip();
  for (const x of steps(road.tip, road.narrow - 2, 1.5)) stroke(g, [at(x, -2), at(x + 2.2, 2)], 0.3);
  g.restore();

  for (const s of [1, -1])
    for (const y of steps(1.75, 4.7, 0.9)) {
      trace(g, [
        at(road.cross0, s * y),
        at(road.cross1, s * y),
        at(road.cross1, s * (y + 0.45)),
        at(road.cross0, s * (y + 0.45)),
      ]);
      g.fill();
    }
  stroke(g, [at(road.cross1 + STOP_GAP, 1.5), at(road.cross1 + STOP_GAP, 4.6)], 0.42);
}

/** 入口のゆずれの線と、出口の点線。環道が譲るルールでは、線を環道の上に引く。必ず一時停止するルールでは実線にする */
function giveWayMarks(g: Ctx, road: Road, arm: number, rule: Rule): void {
  const a = (arm * Math.PI) / 2,
    r = road.outer + 0.25,
    mid = Math.asin(armSide(road) / r),
    w = 2.2 / r;
  g.setLineDash(rule === 'stop' ? [] : [0.55, 0.4]);
  g.lineWidth = 0.5;
  g.beginPath();
  if (ringYields(rule)) {
    const b = road.mergeAngle(arm) - (road.yieldBack - 0.6) / road.ring;
    g.moveTo(Math.cos(b) * (road.laneIn + 0.5), Math.sin(b) * (road.laneIn + 0.5));
    g.lineTo(Math.cos(b) * (road.laneOut - 0.1), Math.sin(b) * (road.laneOut - 0.1));
  } else g.arc(0, 0, r, a + mid - w, a + mid + w);
  g.stroke();
  g.setLineDash([0.9, 0.9]);
  g.lineWidth = 0.16;
  g.beginPath();
  g.arc(0, 0, r - 0.4, a - mid - w * 1.1, a - mid + w);
  g.stroke();
  g.setLineDash([]);
}
/** ゆずれの線の所での、車線の中心の横の位置 */
const armSide = (road: Road): number => road.at({ from: 0, to: 0, s: 0, lap: 0 }, road.giveWay).y;

/** 環道の向きの矢印 */
const ARROW: readonly XY[] = [
  [0, 1.5],
  [-0.55, 0.3],
  [-0.16, 0.3],
  [-0.16, -1.4],
  [0.16, -1.4],
  [0.16, 0.3],
  [0.55, 0.3],
].map(([x, y]) => ({ x, y }));

/** 中央の島と、大型車の後輪が乗るエプロン */
function centre(g: Ctx, road: Road, css: Palette['css']): void {
  disc(g, road.laneIn, css.apron);
  g.strokeStyle = css['apron-2'];
  g.lineWidth = 0.1;
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * TAU;
    g.beginPath();
    g.moveTo(Math.cos(a) * road.apron, Math.sin(a) * road.apron);
    g.lineTo(Math.cos(a) * road.laneIn, Math.sin(a) * road.laneIn);
    g.stroke();
  }
  g.beginPath();
  g.arc(0, 0, (road.apron + road.laneIn) / 2, 0, TAU);
  g.stroke();
  g.beginPath();
  g.arc(0, 0, road.laneIn + 0.12, 0, TAU);
  g.strokeStyle = css.line;
  g.lineWidth = 0.16;
  g.stroke();
  disc(g, road.apron, css.kerb);
  g.fillStyle = css.line;
  for (let i = 0; i < ARMS; i++) {
    g.save();
    g.rotate((i * Math.PI) / 2 - 0.02);
    g.translate(road.ring, 0);
    trace(g, ARROW);
    g.fill();
    g.restore();
  }
}

/** 地面を描く。g の座標は、中心が原点で 1 m が 1 になるようにしておく */
export function paintGround(g: Ctx, road: Road, { css }: Palette, rule: Rule): void {
  g.fillStyle = css.grass;
  g.fillRect(-160, -160, 320, 320);
  const r = xorshift32(5);
  g.fillStyle = css['grass-2'];
  for (let i = 0; i < 240; i++) {
    const x = (r() - 0.5) * 260,
      y = (r() - 0.5) * 180;
    g.beginPath();
    g.ellipse(x, y, 1 + r() * 4, 0.6 + r() * 2, r() * 3, 0, TAU);
    g.fill();
  }
  roadOutline(g, road, 3.2);
  g.fillStyle = css.walk;
  g.fill();
  g.strokeStyle = css['walk-2'];
  g.lineWidth = 0.15;
  g.stroke();
  for (const [out, fill] of [
    [0.18, css.kerb],
    [0, css.road],
  ] as const) {
    roadOutline(g, road, out);
    g.fillStyle = fill;
    g.fill();
  }
  g.strokeStyle = css.line;
  g.fillStyle = css.line;
  for (let k = 0; k < ARMS; k++) {
    armMarks(g, road, k);
    giveWayMarks(g, road, k, rule);
  }
  centre(g, road, css);
  /* 分離島の切れ目。歩行者が立ち止まれる */
  g.fillStyle = css.walk;
  for (let k = 0; k < ARMS; k++) {
    trace(
      g,
      mirrored(k, steps(road.cross0, road.cross1, 0.2), (x) => road.splitter(x)),
    );
    g.fill();
  }
}
