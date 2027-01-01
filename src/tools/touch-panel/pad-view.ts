/** 「画面」の図。上から見たガラスと電極に、触れるもの・交点ごとの変化・検出した位置を重ねる */
import type { Area, Pt, Spot } from '@lib/ui/figure-notes';
import { C, cross, digit, font, type G, hint, lattice, mono, ramp, rim, round, signed, text } from './draw';
import { tip } from './finger-top';
import type { Hold } from './hold';
import type { Ink } from './ink';
import { apart, type Box, body, ring, seat, spread } from './marks';
import { CM0, DROP_MAX, type Found, type Grid, type Kind, PITCH } from './model';
import { relief } from './relief';

/** ガラスの左上の位置と、電極の間隔の px */
export interface Glass {
  x: number;
  y: number;
  p: number;
}
export interface PadOpts {
  area: Area;
  wide: boolean;
  hold: Hold;
  grid: Grid;
  found: readonly Found[];
  ink: Ink;
  /** 測定中の送信電極。測定の順番を表示しないときは −1 */
  line: number;
  /** 解説を表示しているか */
  notes: boolean;
  /** 解説を表示している要素の id */
  now: string;
}

/** 図を描き、ガラスの位置と解説の位置を返す */
export function drawPad(g: G, o: PadOpts): { box: Glass[]; spots: Spot[] } {
  const { area: a, wide, hold, grid, found } = o,
    { nx, ny } = grid,
    m = wide ? 24 : 14,
    fit = wide ? ((a.w - m * 3) * 0.53) / nx : (a.w - m * 2) / nx,
    /* 狭い画面では、上に立体図の高さを残す。解説を表示すると図が低くなるので、割合を増やす */
    p = Math.min(fit, (a.h - m * 2 - 22 - (wide ? 0 : (o.notes ? 0.41 : 0.34) * a.h)) / ny),
    w = p * nx,
    h = p * ny;
  const s: Glass = wide
    ? { x: a.x + a.w - m - w, y: a.y + (a.h - h) / 2 - 8, p }
    : { x: a.x + (a.w - w) / 2, y: a.y + a.h - m - 18 - h, p };
  const spots: Spot[] = [];
  relief(
    g,
    wide ? { x: a.x, y: a.y, w: s.x - a.x - m / 2, h: a.h } : { x: a.x, y: a.y, w: a.w, h: s.y - a.y - 6 },
    spots,
    {
      grid,
      found,
      wide,
      line: o.line,
      wet: hold.kind === 'water',
      brief: !wide && o.notes,
      notes: o.notes,
      points: hold.list.length,
    },
  );
  rim(g, s.x, s.y, w, h, 10, 14);
  const all = marks(spots, s, w, h, o),
    rx = o.now === 'rx' && all.find((q) => q.id === 'rx');
  const lit = o.line >= 0 ? o.line : o.now === 'tx' ? ny - 2 : -1;
  lattice(g, s.x, s.y, nx, ny, p, lit, rx ? Math.floor(((rx.to?.[0] ?? 0) - s.x) / p) : -1);
  over(g, s, w, h, o);
  text(g, '数字は静電容量の変化（%）', s.x + w / 2, s.y + h + 22, font(12), C.sub, 'center');
  if (!hold.touched && !o.notes) hint(g, guide(hold.kind), s.x + w / 2, s.y + h - 24, wide ? 14 : 13);
  return { box: [s], spots: all };
}

function guide(kind: Kind): string {
  if (matchMedia('(pointer:coarse)').matches) return '触れた位置を検出します。';
  const what = kind === 'water' ? '水滴が移ります' : kind === 'pen' ? 'ペンが触れます' : '指が触れます';
  return `クリックした位置に${what}。`;
}

/** 変化の割合 [%] */
const percent = (v: number): number => Math.round((v / CM0) * 100);
/** 数字の大きさ [px] */
const figure = (p: number): number => Math.max(10.5, p * 0.34);

/** ガラスの内側。交点の色・軌跡・触れるもの・検出した位置・数字の順に重ねる */
function over(g: G, s: Glass, w: number, h: number, { grid, hold, found, ink }: PadOpts): void {
  const { p } = s,
    k = p / PITCH,
    nums: (() => void)[] = [],
    f = mono(figure(p), 700);
  g.save();
  g.beginPath();
  g.rect(s.x, s.y, w, h);
  g.clip();
  for (let j = 0; j < grid.ny; j++)
    for (let i = 0; i < grid.nx; i++) {
      const v = grid.at(i, j),
        n = percent(v),
        t = v / DROP_MAX,
        x = s.x + (i + 0.5) * p,
        y = s.y + (j + 0.5) * p;
      if (!n) continue;
      round(g, x - p * 0.34, y - p * 0.34, p * 0.68, p * 0.68, p * 0.16);
      g.fillStyle = v < 0 ? C.rise : ramp(t);
      g.globalAlpha = Math.min(1, 0.45 + Math.abs(t));
      g.fill();
      g.globalAlpha = 1;
      nums.push(() => digit(g, signed(n), x, y + 0.5, f, t));
    }
  ink.draw(g, s.x, s.y, k);
  for (const q of hold.list) tip(g, s.x + q.x * k, s.y + q.y * k, k, q);
  for (const q of found) cross(g, s.x + q.x * k, s.y + q.y * k, p * 1.12, false);
  for (const draw of nums) draw();
  g.restore();
}

/** 減少量が最も大きい交点。どこも触れていなければ null */
function peak(grid: Grid): readonly [number, number] | null {
  let best = 0.02,
    at: readonly [number, number] | null = null;
  for (let j = 0; j < grid.ny; j++)
    for (let i = 0; i < grid.nx; i++)
      if (grid.at(i, j) > best) {
        best = grid.at(i, j);
        at = [i, j];
      }
  return at;
}

/** 名前の幅。lib/ui/figure-notes.ts の計算と同じ */
const WIDTHS = { tx: 71, rx: 71, pos: 96, node: 121 } as const;

/** 解説の名前と目印の位置。hill は立体図の分 */
function marks(hill: Spot[], s: Glass, w: number, h: number, { area, grid, hold, found, notes }: PadOpts): Spot[] {
  const { nx, ny } = grid,
    { p } = s,
    k = p / PITCH,
    px = (i: number, j: number): Pt => [s.x + i * p, s.y + j * p],
    /* 名前を置ける上下の端。これより外では、ガラスの外の文字に重なる */
    [lo, hi] = [15 / p, ny - 15 / p],
    taken = digits(grid, s),
    line = (v: number): Pt[] => Array.from({ length: nx * 2 - 5 }, (_, i) => px(1.6 + i / 2, v)),
    /* 名前を隠しているときは、目印の丸だけなので動かさない */
    put = (id: keyof typeof WIDTHS, want: Pt, cands: readonly Pt[]): Pt => {
      if (!notes) return want;
      /* 名前は、図の端から 5 px 内側までに収まる（figure-notes.ts） */
      const m = WIDTHS[id] / 2 + 6,
        inside = ([x, y]: Pt): Pt => [
          Math.max(area.x + m, Math.min(area.x + area.w - m, x)),
          Math.max(s.y + lo * p, Math.min(s.y + hi * p, y)),
        ];
      return seat(inside(want), WIDTHS[id], cands.map(inside), taken);
    },
    e = found[0];
  /* 電極の名前は、その電極に沿って動かす */
  const tx = put('tx', px(nx - 2.2, ny - 1.1), line(ny - 1.1)),
    rx = put('rx', px(2.4, 0.9), [0.9, 2, 3, 4, 5].flatMap(line)),
    col = Math.max(0, Math.round((rx[0] - s.x) / p - 1.4)),
    txTo = (tx[0] - s.x) / p + (tx[0] < s.x + w / 2 ? 1.8 : -1.8);
  /* 位置の決まっている電極の目印を先に置き、ほかの目印がそれを避けるようにする */
  const out: Spot[] = [
    { id: 'tx', at: tx, to: px(txTo, ny - 1.5) },
    { id: 'rx', at: rx, to: [s.x + (col + 0.5) * p, rx[1] + 1.1 * p] },
    ...hill,
  ];
  const cands: Record<string, Pt[]> = {
    tx: [px(nx - 4, 0.5), px(3, ny - 1.5), px(3, 0.5)],
    rx: [px(col + 0.5, ny - 3), px(nx - 1.5, 2), px(nx - 1.5, ny - 3)],
  };
  const far = 10.5 * k,
    /* ガラスのどこでもよい。半マスおきに調べる */
    any = Array.from({ length: (nx * 2 - 3) * ny * 2 }, (_, i) =>
      px(2 + (i % (nx * 2 - 3)) / 2, 0.25 + Math.floor(i / (nx * 2 - 3)) / 2),
    ).filter(([, y]) => y >= s.y + lo * p && y <= s.y + hi * p);
  if (e) {
    const [x, y] = [e.x / PITCH, e.y / PITCH],
      at = put('pos', px(x + 2.2, y - 1.5), any),
      sx = at[0] < s.x + x * p ? -0.72 : 0.72,
      sy = at[1] < s.y + y * p ? -0.72 : 0.72;
    out.push({ id: 'pos', at, to: px(x + sx, y + sy), dot: px(x + 1.7, y - 1.6) });
    cands.pos = [far, far * 2].flatMap((d) => ring(...px(x, y), d));
  }
  const top = peak(grid);
  if (top) {
    const [i, j] = top,
      around = [
        [-3, 3.2],
        [3, 3.2],
        [-3.4, -2.4],
        [0, 4.4],
        [0, -3.4],
      ].map(([a, b]) =>
        px(Math.max(2.4, Math.min(nx - 2.4, i + 0.5 + a)), Math.max(0.8, Math.min(ny - 0.8, j + 0.5 + b))),
      ),
      avoid = [...hold.list.map((f) => px(f.x / PITCH, f.y / PITCH)), ...out.flatMap((q) => (q.at ? [q.at] : []))];
    out.push({
      id: 'node',
      at: put('node', apart(around, avoid), any),
      to: px(i + 0.5, j + 0.5),
      dot: px(Math.max(1, i - 1), Math.min(ny - 1, j + 2)),
    });
    cands.node = [far, far * 2].flatMap((d) => ring(...px(i + 0.5, j + 0.5), d));
  }
  const fingers = hold.list.flatMap((f) => body(s.x + f.x * k, s.y + f.y * k, k, f.kind));
  return spread(out, cands, fingers, { x: s.x, y: s.y, w, h });
}

/** 図に表示している数字の範囲 */
function digits(grid: Grid, s: Glass): Box[] {
  const out: Box[] = [],
    size = figure(s.p);
  for (let j = 0; j < grid.ny; j++)
    for (let i = 0; i < grid.nx; i++) {
      const n = percent(grid.at(i, j));
      if (!n) continue;
      const w = signed(n).length * size * 0.6;
      out.push({ x: s.x + (i + 0.5) * s.p, y: s.y + (j + 0.5) * s.p, w, h: size });
    }
  return out;
}
