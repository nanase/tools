/** 交点ごとの静電容量の減少量を、高さで表す立体図。「画面」の左（狭い画面では上）に置く */
import type { Pt, Spot } from '@lib/ui/figure-notes';
import { C, font, type G, label, mono, ramp, text } from './draw';
import { apart, type Box, seat } from './marks';
import { DROP_MAX, type Found, type Grid, PITCH, THRESH } from './model';

/** 検出した点の数と位置を右上に表示する。right は右端、plate は下の図に重なるときの背景を敷くか */
export function state(
  g: G,
  right: number,
  y: number,
  found: readonly Found[],
  wide: boolean,
  opt: StateOpts = {},
): void {
  const y0 = y + (wide ? 28 : 22);
  text(
    g,
    found.length ? `${found.length} 点を検出` : '検出なし',
    right,
    y0,
    font(wide ? 19 : 16, 700),
    '#fff',
    'right',
  );
  if (opt.brief) return;
  const f = mono(13);
  found.slice(0, rows(wide)).forEach((p, i) => {
    const s = `x ${p.x.toFixed(1)}  y ${p.y.toFixed(1)} mm`,
      yi = y0 + 22 + i * ROW;
    if (opt.plate) {
      g.font = f;
      const w = g.measureText(s).width;
      g.fillStyle = 'rgb(11 16 22/.86)';
      g.fillRect(right - w - 5, yi - ROW / 2, w + 8, ROW);
    }
    label(g, s, right, yi, f, C.sub, 'right');
  });
}
interface StateOpts {
  /** 位置を省き、点の数だけを表示する */
  brief?: boolean;
  plate?: boolean;
}
/** 位置の 1 行の高さ */
export const ROW = 18;
/** 位置を表示する点の数の上限 */
export const rows = (wide: boolean): number => (wide ? 5 : 2);

export interface ReliefOpts {
  grid: Grid;
  found: readonly Found[];
  wide: boolean;
  /** 測定中の送信電極。なければ −1 */
  line: number;
  /** 水滴で静電容量が増えているか */
  wet: boolean;
  /** 検出した点の数だけを表示する */
  brief: boolean;
  /** 解説の名前を表示しているか */
  notes: boolean;
  /** 触れている点の数。位置の行の分だけ、バーを低くする */
  points: number;
}

/** 格子の位置（電極の間隔を 1 とする）と高さ [pF] から、図の位置を求める */
type Project = (x: number, y: number, v?: number) => [number, number];

/** バーの側面と床のすき間 */
const M = 0.05;
/** 検出した位置に立てる目印の丸の半径 */
const DOT = 4.5;
/** 「解説」のボタンの下端 */
const BUTTON = 52;

export function relief(g: G, b: Box, spots: Spot[], o: ReliefOpts): void {
  const { grid, found, wide, wet } = o,
    { nx, ny } = grid;
  /* 一番奥で最も高いバーと目印は右上の表示とボタンの下に、水滴で下へ伸びるバーは説明文の上に収まる高さにする */
  const lines = Math.max(1, Math.min(o.points, rows(wide))),
    head = o.brief ? BUTTON : Math.max(BUTTON, (wide ? 28 : 22) + 13 + lines * ROW),
    tail = wide ? 24 : o.brief ? 10 : 13,
    foot = wide ? 36 : 27,
    room = b.h - foot - head - 3 - (wet ? 0 : DOT * 2 + tail),
    skew = 0.24,
    kx = Math.min((b.w - 28) / (nx + ny * skew), 46),
    ky = Math.min((wide ? b.h - 138 : room * 0.5) / ny, kx * 0.6),
    bar = Math.min(b.h * 0.42, 200, (room - ky * ny) / (wet ? 1 + THRESH / DROP_MAX : 1)),
    kz = bar / DROP_MAX,
    X0 = b.x + (b.w - kx * (nx + ny * skew)) / 2,
    Y0 = b.y + b.h - foot - ky * ny - (wet ? bar : 0);
  const at: Project = (x, y, v = 0) => [X0 + x * kx + (ny - y) * skew * kx, Y0 + y * ky - v * kz];

  const low = sunk(g, grid, at);
  quad(g, [at(0, 0), at(nx, 0), at(nx, ny), at(0, ny)], low ? 'rgb(18 27 35/.72)' : '#121b23');
  g.strokeStyle = '#26343f';
  g.lineWidth = 1;
  g.beginPath();
  for (let i = 0; i <= nx; i++) {
    g.moveTo(...at(i, 0));
    g.lineTo(...at(i, ny));
  }
  for (let j = 0; j <= ny; j++) {
    g.moveTo(...at(0, j));
    g.lineTo(...at(nx, j));
  }
  g.stroke();
  if (o.line >= 0)
    quad(g, [at(0, o.line), at(nx, o.line), at(nx, o.line + 1), at(0, o.line + 1)], 'rgb(224 164 88/.4)');
  for (let j = 0; j < ny; j++) {
    for (let i = nx - 1; i >= 0; i--) column(g, i, j, grid.at(i, j), at);
    for (const f of found) if (Math.floor(f.y / PITCH) === j) pin(g, f, at, tail);
  }

  /* しきい値の高さ */
  g.setLineDash([5, 5]);
  g.lineWidth = 1.3;
  g.strokeStyle = 'rgb(255 224 138/.75)';
  g.beginPath();
  for (const [x, y] of [
    [0, 0],
    [nx, 0],
    [nx, ny],
    [0, ny],
  ])
    g.lineTo(...at(x, y, THRESH));
  g.closePath();
  g.stroke();
  g.setLineDash([]);

  const [tx, ty] = wide ? at(0, ny, THRESH) : at(nx, ny, THRESH);
  text(g, 'しきい値', tx + (wide ? 8 : 7), ty + (wide ? 12 : 3), font(wide ? 11.5 : 11), C.key);
  label(
    g,
    wet ? '下向きのバーは静電容量の増加量' : 'バーの高さは静電容量の減少量',
    b.x + b.w / 2,
    wide && !wet ? at(0, ny)[1] + 15 : b.y + b.h - (wide ? 14 : 12),
    font(wide ? 12 : 11.5),
    C.sub,
  );
  state(g, b.x + b.w - (wide ? 20 : 14), b.y, found, wide, { brief: o.brief, plate: !wide });
  const f = found[0];
  if (!f) return;
  const taken = [...columns(grid, at), ...found.map((q) => pinBox(q, at, tail))];
  taken.push({ x: tx + (wide ? 30 : 29), y: ty + (wide ? 12 : 3), w: 46, h: 13 });
  const area = { x: b.x, y: b.y + head, w: b.w, h: b.h - head - foot + 6 };
  spots.push(name(b, f, found, at, wide, o.notes ? { taken, area } : null));
}

/** 交点ごとのバーの範囲。床とほとんど変わらない高さのものは除く。x・y は中心 */
function columns(grid: Grid, at: Project): Box[] {
  const out: Box[] = [];
  for (let j = 0; j < grid.ny; j++)
    for (let i = 0; i < grid.nx; i++) {
      const v = grid.at(i, j),
        [x0, y1] = at(i, j + 1),
        [x1, y0] = at(i + 1, j, v);
      if (v > 0 && at(i, j)[1] - y0 > 3) out.push({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 });
    }
  return out;
}
/** 検出した位置に立てる目印の範囲 */
function pinBox(f: Found, at: Project, tail: number): Box {
  const [x, y] = at(f.x / PITCH, f.y / PITCH, f.peak);
  return { x, y: y - (tail + DOT) / 2, w: DOT * 2, h: tail + DOT };
}

/** 「静電容量の減少量」の名前の幅。lib/ui/figure-notes.ts の計算と同じ */
const HILL = 121;
/**
 * 「静電容量の減少量」の名前の位置。ほかのバーと右上の表示を避ける
 * @param free 名前を表示するときの、避ける範囲と置ける範囲。表示しないときは null
 */
function name(
  b: Box,
  f: Found,
  found: readonly Found[],
  at: Project,
  wide: boolean,
  free: { taken: Box[]; area: Box } | null,
): Spot {
  const [fx, fy] = [f.x / PITCH, f.y / PITCH],
    /* 狭い画面では「解説」のボタンの下に入らない高さにする */
    y = Math.max(at(0, fy, f.peak * 0.62)[1], wide ? 0 : b.y + 72),
    cands = [-4.2, 4.2, -5.6, 5.6].map((d): Pt => [Math.max(b.x + 66, Math.min(b.x + b.w - 66, at(fx + d, fy)[0])), y]),
    from = found.map((q): Pt => at(q.x / PITCH, q.y / PITCH, q.peak * 0.62)),
    want = apart(cands, [...from, [b.x + b.w - 50, b.y + 22]]),
    to = at(fx, fy, f.peak * 0.5);
  if (!free) return { id: 'hill', at: want, to };
  const { area: a, taken } = free,
    all: Pt[] = [];
  for (let v = a.y + 15; v <= a.y + a.h - 15; v += 4)
    for (let u = a.x + HILL / 2 + 6; u <= a.x + a.w - HILL / 2 - 6; u += 6) all.push([u, v]);
  return { id: 'hill', at: seat(want, HILL, all, taken), to };
}

function quad(g: G, q: readonly (readonly [number, number])[], c: string): void {
  g.beginPath();
  for (const p of q) g.lineTo(...p);
  g.closePath();
  g.fillStyle = c;
  g.fill();
}

/** 静電容量が増えた分のバー。床より下へ伸ばす。先に描き、半透明の床を重ねる。1 本でもあれば true */
function sunk(g: G, grid: Grid, at: Project): boolean {
  let any = false;
  for (let j = 0; j < grid.ny; j++)
    for (let i = grid.nx - 1; i >= 0; i--) {
      const v = grid.at(i, j);
      if (v > -0.0008) continue;
      any = true;
      const [x, X, y, Y] = [i + M, i + 1 - M, j + M, j + 1 - M];
      quad(g, [at(x, y), at(x, Y), at(x, Y, v), at(x, y, v)], 'rgb(84 60 128)');
      quad(g, [at(x, Y), at(X, Y), at(X, Y, v), at(x, Y, v)], 'rgb(116 84 172)');
    }
  return any;
}
/** 減少量のバー。増えた交点は、床のマスに色を付ける */
function column(g: G, i: number, j: number, v: number, at: Project): void {
  if (Math.abs(v) < 0.0008) return;
  const [x, X, y, Y] = [i + M, i + 1 - M, j + M, j + 1 - M];
  if (v < 0) {
    g.globalAlpha = 0.75;
    quad(g, [at(x, y), at(X, y), at(X, Y), at(x, Y)], 'rgb(143 103 203)');
    g.globalAlpha = 1;
    return;
  }
  const c = (shade: number): string => ramp(v / DROP_MAX, shade);
  quad(g, [at(x, y), at(x, Y), at(x, Y, v), at(x, y, v)], c(0.5));
  quad(g, [at(x, Y), at(X, Y), at(X, Y, v), at(x, Y, v)], c(0.72));
  quad(g, [at(x, y, v), at(X, y, v), at(X, Y, v), at(x, Y, v)], c(1));
}
/** 検出した位置に立てる目印 */
function pin(g: G, f: Found, at: Project, tail: number): void {
  const [x, y] = at(f.x / PITCH, f.y / PITCH, f.peak),
    lo = [x, y - 2] as const,
    hi = [x, y - tail] as const;
  for (const [w, c] of [
    [5, 'rgb(8 11 15/.8)'],
    [2.4, C.hit],
  ] as const) {
    g.strokeStyle = c;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(...lo);
    g.lineTo(...hi);
    g.stroke();
  }
  g.beginPath();
  g.arc(...hi, DOT, 0, 7);
  g.fillStyle = C.hit;
  g.fill();
}
