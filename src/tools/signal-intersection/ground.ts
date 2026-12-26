/** 地面の絵。真上から見た図を 2D の canvas に描き、立体図の地面に貼る。長さは m */
import { xorshift32 } from '@lib/num/rng';
import type { Palette } from '@lib/street/colors';
import {
  ARMS,
  armPoint,
  BAY,
  CORNER,
  CROSSWALK,
  LANE,
  type Move,
  REACH,
  type Road,
  SIDEWALK,
  STOP_GAP,
  TAPER,
  TAU,
} from './road';

type Ctx = CanvasRenderingContext2D;
type XY = { x: number; y: number };

const steps = (a: number, b: number, step: number): number[] =>
  Array.from({ length: Math.floor((b - a) / step + 1e-6) + 1 }, (_, i) => a + i * step);

function trace(g: Ctx, points: readonly XY[], close = true): void {
  g.beginPath();
  for (const p of points) g.lineTo(p.x, p.y);
  if (close) g.closePath();
}

/** 車道の輪郭。o だけ外へ広げる */
export function roadOutline(g: Ctx, road: Road, o: number): void {
  const pts: XY[] = [];
  for (let k = 0; k < ARMS; k++) {
    const sec = road.sec(k),
      next = road.other(k),
      cx = next.out + CORNER,
      cy = sec.in + CORNER,
      r = CORNER - o;
    for (const x of steps(cx, REACH, 1).reverse()) pts.push(armPoint(k, x, road.kerbIn(k, x) + o));
    for (let i = 0; i <= 12; i++) {
      const t = ((i / 12) * Math.PI) / 2;
      pts.push(armPoint(k, cx - r * Math.sin(t), cy - r * Math.cos(t)));
    }
    pts.push(armPoint(k, next.out - o, REACH));
  }
  trace(g, pts);
}

/** 進む向きの矢印。車線の中心 (x, y) に、入る車の向きで描く */
function arrow(g: Ctx, arm: number, x: number, y: number, moves: readonly Move[]): void {
  const p = (a: number, b: number): XY => armPoint(arm, x - a, y + b),
    fill = (...pts: [number, number][]): void => {
      trace(
        g,
        pts.map(([a, b]) => p(a, b)),
      );
      g.fill();
    };
  fill([-2.4, -0.12], [moves.includes('S') ? 1.2 : 0.4, -0.12], [moves.includes('S') ? 1.2 : 0.4, 0.12], [-2.4, 0.12]);
  if (moves.includes('S')) fill([2.5, 0], [1, -0.42], [1, 0.42]);
  for (const [m, s] of [
    ['L', 1],
    ['R', -1],
  ] as const) {
    if (!moves.includes(m)) continue;
    const a = moves.includes('S') ? -0.7 : 0.3;
    fill([a - 0.5, 0], [a, 0], [a + 0.35, 0.55 * s], [a, 0.6 * s]);
    fill([a - 0.35, 0.5 * s], [a + 0.75, 0.5 * s], [a + 0.2, 1.25 * s]);
  }
}

/** 車線ごとの、進める向き */
export function laneMoves(road: Road, arm: number): { lane: number; moves: Move[] }[] {
  const out = new Map<number, Move[]>();
  for (const p of road.paths) if (p.arm === arm) out.set(p.lane, [...(out.get(p.lane) ?? []), p.move]);
  return [...out].map(([lane, moves]) => ({ lane, moves })).sort((a, b) => a.lane - b.lane);
}

function armMarks(g: Ctx, road: Road, arm: number): void {
  const { mid, through, left, right, out } = road.sec(arm),
    stop = road.stopX[arm % 2],
    bay = stop + BAY,
    at = (x: number, y: number): XY => armPoint(arm, x, y),
    line = (x0: number, x1: number, y: number, width = 0.15, dash: number[] = []): void => {
      g.setLineDash(dash);
      g.lineWidth = width;
      trace(g, [at(x0, y), at(x1, y)], false);
      g.stroke();
      g.setLineDash([]);
    },
    outer = stop - 0.4;
  /* 中央線と、右折専用レーンの先の斜線 */
  line(stop, REACH, -mid, 0.17);
  if (right) {
    line(stop, bay - 4, mid);
    line(bay + TAPER, REACH, mid);
    line(bay - 2, bay + TAPER, mid, 0.15, [1.2, 1.2]);
    g.save();
    const x0 = bay + TAPER - 6;
    trace(g, [at(x0, -mid), at(x0 + 7, mid), at(REACH, mid), at(REACH, -mid)]);
    g.lineWidth = 0.14;
    g.stroke();
    g.clip();
    for (const x of steps(x0 - 2, REACH, 2.4)) {
      trace(g, [at(x, -mid), at(x + 2.6, mid)], false);
      g.lineWidth = 0.4;
      g.stroke();
    }
    g.restore();
  }
  for (let i = 1; i < through; i++) {
    const y = mid + LANE * i;
    line(stop, stop + 30, y);
    line(stop + 34, REACH, y, 0.15, [4, 4]);
    line(outer, REACH, -y, 0.15, [4, 4]);
  }
  if (left) {
    line(stop, bay - 4, mid + LANE * through);
    line(bay - 2, bay + TAPER - 2, mid + LANE * through, 0.15, [1.2, 1.2]);
  }
  /* 停止線 */
  const lanes = laneMoves(road, arm);
  line(stop, stop, 0);
  g.lineWidth = 0.45;
  trace(g, [at(stop + 0.22, -mid + 0.15), at(stop + 0.22, road.kerbIn(arm, stop) - 0.4)], false);
  g.stroke();
  for (const { lane, moves } of lanes)
    for (const x of [stop + 7, stop + 24]) arrow(g, arm, x, road.laneY(arm, lane, 0), moves);
  /* 端の線 */
  for (const s of [1, -1]) {
    g.lineWidth = 0.13;
    trace(
      g,
      steps(Math.max(stop, road.other(arm).in + CORNER), REACH, 1).map((x) =>
        at(x, s * ((s > 0 ? road.kerbIn(arm, x) : out) - 0.35)),
      ),
      false,
    );
    g.stroke();
  }
}

/** 縞。a から b へ向かう幅 CROSSWALK の横断歩道。blank を渡すと、中ほどから両側へ blank までの範囲に掛かる縞を省く */
function stripes(g: Ctx, a: XY, b: XY, blank = 0): void {
  const l = Math.hypot(b.x - a.x, b.y - a.y),
    ux = (b.x - a.x) / l,
    uy = (b.y - a.y) / l,
    n = Math.floor((l - 0.45) / 0.9),
    from = (l - n * 0.9 - 0.45) / 2,
    h = CROSSWALK / 2;
  for (let i = 0; i <= n; i++) {
    const d = from + i * 0.9;
    if (blank && d < l / 2 + blank && d + 0.45 > l / 2 - blank) continue;
    const p = (e: number, k: number): XY => ({ x: a.x + ux * e - uy * k, y: a.y + uy * e + ux * k });
    trace(g, [p(d, -h), p(d + 0.45, -h), p(d + 0.45, h), p(d, h)]);
    g.fill();
  }
}

/** 斜めの 2 本の横断歩道が重なる範囲の、中心から道のりに沿った長さ。ここより外の縞は、もう 1 本に掛からない */
function diagonalBlank(road: Road): number {
  const [a, b] = [road.cornerPoint(0), road.cornerPoint(1)],
    l = Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y),
    cos = Math.abs(a.x * b.x + a.y * b.y) / l,
    sin = Math.abs(a.x * b.y - a.y * b.x) / l;
  return ((CROSSWALK / 2) * (1 + cos)) / sin;
}

function crosswalks(g: Ctx, road: Road): void {
  if (road.layout.cross === 'none') return;
  g.save();
  roadOutline(g, road, 0);
  g.clip();
  for (let k = 0; k < ARMS; k++) {
    const x = road.c0[k % 2] + CROSSWALK / 2;
    stripes(g, armPoint(k, x, road.kerb(k, 1, x)), armPoint(k, x, -road.kerb(k, -1, x)));
  }
  if (road.layout.cross === 'scramble') {
    /* 斜めの縞は、4 辺の横断歩道に重ねない */
    const [x, y] = [road.c0[0] - 0.6, road.c0[1] - 0.6];
    trace(g, [
      { x, y },
      { x: -x, y },
      { x: -x, y: -y },
      { x, y: -y },
    ]);
    g.clip();
    for (const i of [0, 1]) stripes(g, road.cornerPoint(i), road.cornerPoint(i + 2), diagonalBlank(road));
  }
  g.restore();
}

/** 右折の導流線の、道すじの中心からの幅 */
const GUIDE = 1.35;

/**
 * 右折の導流線。右折専用レーンの車が対向車を待つ所まで、道すじの両側に破線を引き、先端を横線で閉じる。
 * 横断歩道には重ねない。スクランブルには、実物にならって描かない
 */
function guides(g: Ctx, road: Road): void {
  if (road.layout.cross === 'scramble') return;
  const cross = road.layout.cross === 'zebra';
  g.save();
  g.lineWidth = 0.17;
  for (const p of road.paths) {
    if (p.move !== 'R' || p.lane >= 0) continue;
    const from = cross ? p.stop + STOP_GAP + CROSSWALK + 0.6 : p.stop + 1,
      to = road.waitAt(p),
      side = (s: number, k: number): XY => {
        const { x, y, hx, hy } = road.at(p, s);
        return { x: x - hy * k, y: y + hx * k };
      };
    if (to - from < 2) continue;
    g.setLineDash([1, 0.8]);
    for (const k of [-GUIDE, GUIDE]) {
      trace(
        g,
        steps(-to, -from, 0.25).map((s) => side(-s, k)),
        false,
      );
      g.stroke();
    }
    g.setLineDash([]);
    trace(g, [side(to, -GUIDE - 0.08), side(to, GUIDE + 0.08)], false);
    g.stroke();
  }
  g.restore();
}

/** 地面を描く。g の座標は、中心が原点で 1 m が 1 になるようにしておく */
export function paintGround(g: Ctx, road: Road, { css }: Palette): void {
  g.fillStyle = css.grass;
  g.fillRect(-160, -160, 320, 320);
  const r = xorshift32(5);
  g.fillStyle = css['grass-2'];
  for (let i = 0; i < 260; i++) {
    g.beginPath();
    g.ellipse((r() - 0.5) * 200, (r() - 0.5) * 200, 1 + r() * 4, 0.6 + r() * 2, r() * 3, 0, TAU);
    g.fill();
  }
  roadOutline(g, road, SIDEWALK);
  g.fillStyle = css.walk;
  g.fill();
  g.strokeStyle = css['walk-2'];
  g.lineWidth = 0.15;
  g.stroke();
  for (const [o, fill] of [
    [0.2, css.kerb],
    [0, css.road],
  ] as const) {
    roadOutline(g, road, o);
    g.fillStyle = fill;
    g.fill();
  }
  g.strokeStyle = css.line;
  g.fillStyle = css.line;
  for (let k = 0; k < ARMS; k++) armMarks(g, road, k);
  crosswalks(g, road);
  guides(g, road);
}
