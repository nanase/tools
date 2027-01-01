/** 「方式の比較」の図。抵抗膜・自己容量・相互容量のガラスを並べ、それぞれが検出した位置を描く */
import type { Area, Pt, Spot } from '@lib/ui/figure-notes';
import { C, cross, font, type G, ghost, lattice, ramp, rim, round, text } from './draw';
import { tip } from './finger-top';
import type { Hold } from './hold';
import type { Ink } from './ink';
import { body, ring, spread } from './marks';
import { DROP_MAX, type Grid, PITCH, SELF_MAX, SELF_THRESH } from './model';
import type { Glass } from './pad-view';
import type { Point, Sense } from './sense';

const WAYS = [
  { name: '抵抗膜方式', how: ['2 枚の膜が接触した', '位置の電圧を測定'] },
  { name: '自己容量方式', how: ['電極 1 本ごとの', '静電容量の増加を測定'] },
  { name: '相互容量方式', how: ['交点ごとの', '静電容量の減少を測定'] },
] as const;
/** 抵抗膜に加える電圧 [V] */
const VOLT = 3.3;

export interface CompareOpts {
  area: Area;
  wide: boolean;
  hold: Hold;
  grid: Grid;
  sense: Sense;
  /** 方式ごとの軌跡 */
  inks: readonly Ink[];
  /** 解説を表示しているか */
  notes: boolean;
}
/** 1 つの方式のガラス。w・h は大きさ、k は 1 mm の px */
interface Frame extends Glass {
  w: number;
  h: number;
  k: number;
}

/** 図を描き、ガラスの位置と解説の位置を返す。広い画面では横、狭い画面では縦に並べる */
export function drawCompare(g: G, o: CompareOpts): { box: Glass[]; spots: Spot[] } {
  const { area: a, wide, hold, grid, sense: s } = o,
    top = wide ? 52 : 56,
    cw = wide ? a.w / 3 : a.w,
    ch = wide ? a.h - top : (a.h - top) / 3,
    p = wide
      ? Math.min((cw - 74) / grid.nx, (ch - 130) / grid.ny)
      : Math.min((ch - 32) / grid.ny, (a.w - 190) / grid.nx),
    size = { p, w: grid.nx * p, h: grid.ny * p, k: p / PITCH };
  const box = WAYS.map((_, i): Frame => {
    const x = a.x + (wide ? i * cw : 0),
      y = a.y + top + (wide ? 0 : i * ch);
    return wide
      ? { ...size, x: x + (cw - size.w) / 2 + 18, y: y + 78 + (ch - 130 - size.h) / 2 }
      : { ...size, x: x + 52, y: y + 4 };
  });
  box.forEach((b, i) => {
    if (i) {
      g.fillStyle = '#26323c';
      if (wide) g.fillRect(a.x + i * cw, a.y, 1, a.h);
      else g.fillRect(a.x, a.y + top + i * ch - 5, a.w, 1);
    }
    rim(g, b.x, b.y, b.w, b.h, 6, 8);
    if (i === 0) drawFilm(g, b, grid, s.all[0][0]);
    else {
      lattice(g, b.x, b.y, grid.nx, grid.ny, p);
      if (i === 1) drawBars(g, b, s);
      else drawCells(g, b, grid);
    }
    g.save();
    g.beginPath();
    g.rect(b.x, b.y, b.w, b.h);
    g.clip();
    o.inks[i].draw(g, b.x, b.y, b.k);
    for (const f of hold.list) tip(g, b.x + f.x * b.k, b.y + f.y * b.k, b.k, f);
    for (const q of s.all[i]) (q.ghost ? ghost : cross)(g, b.x + q.x * b.k, b.y + q.y * b.k, p * 1.05);
    g.restore();
    caption(g, b, i, s.all[i], { wide, notes: o.notes, tight: wide && cw < 340, right: a.x + a.w });
  });
  return { box, spots: marks(box, o) };
}

/** 抵抗膜。加えた電圧を色の濃さで表し、読み取った電圧の位置に破線を引く */
function drawFilm(g: G, b: Frame, grid: Grid, q: Point | undefined): void {
  const c = g.createLinearGradient(b.x, 0, b.x + b.w, 0);
  c.addColorStop(0, '#16222a');
  c.addColorStop(1, '#4b3b26');
  g.fillStyle = c;
  g.fillRect(b.x, b.y, b.w, b.h);
  if (!q) return;
  const x = b.x + q.x * b.k,
    y = b.y + q.y * b.k,
    volt = (r: number): string => `${(r * VOLT).toFixed(2)} V`;
  g.setLineDash([4, 4]);
  g.lineWidth = 1.5;
  g.strokeStyle = C.tx;
  g.beginPath();
  g.moveTo(x, b.y);
  g.lineTo(x, b.y + b.h + 7);
  g.moveTo(b.x - 5, y);
  g.lineTo(b.x + b.w, y);
  g.stroke();
  g.setLineDash([]);
  const tx = Math.max(b.x + 30, Math.min(b.x + b.w - 30, x)),
    ty = Math.max(b.y + 8, Math.min(b.y + b.h - 8, y));
  text(g, `横 ${volt(q.x / grid.w)}`, tx, b.y + b.h + 15, font(11.5), C.tx, 'center');
  text(g, '縦', b.x - 9, ty - 7, font(11.5), C.tx, 'right');
  text(g, volt(q.y / grid.h), b.x - 9, ty + 7, font(11), C.tx, 'right');
}

/** 自己容量の増加量のバー。小さい値も見えるように、長さは平方根に比例させる */
function drawBars(g: G, b: Frame, s: Sense): void {
  const len = (v: number): number => Math.min(1, Math.sqrt(v / SELF_MAX)),
    th = len(SELF_THRESH),
    deep = 14,
    long = 30,
    below = b.y + b.h + 8,
    { p } = b;
  /* 反応した電極は、ガラスの中も明るくする */
  const glow = (v: number): number => len(v) ** 2 * (v < SELF_THRESH ? 0.4 : 0.5),
    lit = (v: number): number => (v < SELF_THRESH ? glow(v) : Math.max(0.24, glow(v)));
  g.fillStyle = C.rx;
  s.cols.forEach((v, n) => {
    const x = b.x + n * p;
    g.globalAlpha = lit(v);
    g.fillRect(x, b.y, p, b.h);
    g.globalAlpha = v < SELF_THRESH ? 0.45 : 1;
    round(g, x + 1.5, below, p - 3, Math.max(1, len(v) * deep), 2);
    g.fill();
  });
  g.fillStyle = C.tx;
  s.rows.forEach((v, n) => {
    const y = b.y + n * p,
      w = Math.max(1, len(v) * long);
    g.globalAlpha = lit(v);
    g.fillRect(b.x, y, b.w, p);
    g.globalAlpha = v < SELF_THRESH ? 0.45 : 1;
    round(g, b.x - 8 - w, y + 1.5, w, p - 3, 2);
    g.fill();
  });
  g.globalAlpha = 1;
  g.strokeStyle = C.key;
  g.lineWidth = 1.3;
  g.beginPath();
  g.moveTo(b.x, below + th * deep);
  g.lineTo(b.x + b.w, below + th * deep);
  g.moveTo(b.x - 8 - th * long, b.y);
  g.lineTo(b.x - 8 - th * long, b.y + b.h);
  g.stroke();
}

/** 相互容量の、交点ごとの変化 */
function drawCells(g: G, b: Frame, grid: Grid): void {
  for (let j = 0; j < grid.ny; j++)
    for (let i = 0; i < grid.nx; i++) {
      const v = grid.at(i, j);
      if (Math.abs(v) < 0.002) continue;
      g.globalAlpha = Math.min(1, 0.35 + Math.abs(v) / 0.12);
      g.fillStyle = v < 0 ? '#7a55b4' : ramp(v / DROP_MAX);
      round(g, b.x + (i + 0.12) * b.p, b.y + (j + 0.12) * b.p, b.p * 0.76, b.p * 0.76, b.p * 0.16);
      g.fill();
    }
  g.globalAlpha = 1;
}

interface CaptionOpts {
  wide: boolean;
  notes: boolean;
  /** 3 つを横に並べるには狭い幅か */
  tight: boolean;
  /** 図の右の端 */
  right: number;
}
/** 方式の名前・測り方・検出した点の数 */
function caption(g: G, b: Frame, i: number, ps: readonly Point[], o: CaptionOpts): void {
  const { name, how } = WAYS[i],
    bad = ps.filter((q) => q.ghost).length,
    some = bad > 0 && bad < ps.length,
    sum = !ps.length ? '検出なし' : bad === ps.length ? `${bad} 点（誤検出）` : `${ps.length} 点を検出`,
    more = some ? `うち ${bad} 点は誤検出` : '',
    all = some ? `${sum}（${more}）` : sum,
    brief = all.replace(' 点を検出', ' 点'),
    c = bad ? C.ghost : ps.length ? '#fff' : C.sub;
  if (o.wide) {
    const x = b.x - 6;
    text(g, name, x, b.y - 48, font(17, 700), '#fff');
    if (o.tight) text(g, all, x, b.y - 25, font(12.5, 700), c);
    else {
      text(g, how.join(''), x, b.y - 25, font(12.5), C.sub);
      text(g, some ? brief : all, b.x + b.w + 6, b.y - 48, font(14, 700), c, 'right');
    }
    return;
  }
  const x = b.x + b.w + 16;
  text(g, name, x, b.y + 6, font(15, 700), '#fff');
  if (o.notes) {
    /* 幅 360 px ほどの画面では右の端で切れるので、入る大きさまで縮める */
    g.font = font(12.5, 700);
    text(g, brief, x, b.y + 27, font(12.5 * Math.min(1, (o.right - 6 - x) / g.measureText(brief).width), 700), c);
    return;
  }
  for (const [n, h] of how.entries()) text(g, h, x, b.y + 29 + n * 17, font(11.5), C.sub);
  text(g, sum, x, b.y + 73, font(13.5, 700), c);
  if (more) text(g, more, x, b.y + 92, font(12), c);
}

/** 解説の名前と目印の位置。名前は、広い画面では図の上下、狭い画面では右の空きに置く */
function marks(box: readonly Frame[], { area, wide, hold, grid, sense: s }: CompareOpts): Spot[] {
  const [film, self, mutual] = box,
    { w, h, p, k } = film,
    spots: Spot[] = [],
    cands: Record<string, Pt[]> = {
      film: [
        [film.x + 14, film.y + 14],
        [film.x + w - 14, film.y + h - 14],
        [film.x + 14, film.y + h - 14],
      ],
      bar: [[self.x + 14, self.y + h + 4]],
    },
    tag = (b: Frame, n: number): Pt => [b.x + w + 74, b.y + 52 + n * 28];
  spots.push({
    id: 'film',
    at: wide ? [film.x + w * 0.5, film.y + 14] : tag(film, 0),
    to: wide ? [film.x + w * 0.5, film.y + 28] : [film.x + w - 8, film.y + h * 0.6],
    dot: [film.x + w - 14, film.y + 14],
  });
  /* 誤検出の解説は、自己容量方式にあればそちらに付ける */
  const lost = s.all[1].some((t) => t.ghost) ? self : film,
    bad = s.all[lost === self ? 1 : 0].find((t) => t.ghost);
  const wrong = (): void => {
    if (!bad) return;
    const x = lost.x + bad.x * k,
      y = lost.y + bad.y * k;
    spots.push({
      id: 'ghost',
      at: wide ? [Math.max(lost.x + 34, x - 20), lost.y + 14] : tag(lost, lost === self ? 0 : 1),
      to: [x, y - p * 0.8],
      dot: [x + p * 2.6, y],
    });
    cands.ghost = ring(x, y - p * 0.8, 9.5 * k);
  };
  if (lost === film) wrong();
  spots.push({
    id: 'bar',
    at: wide ? [self.x + w * 0.72, self.y + h + 32] : tag(self, 1),
    to: [self.x + w * (wide ? 0.72 : 0.98), self.y + h + 11],
    dot: [self.x + w - 14, self.y + h + 4],
  });
  if (lost === self) wrong();
  let best = 0.01,
    at = -1;
  grid.v.forEach((v, n) => {
    if (v <= best) return;
    best = v;
    at = n;
  });
  if (at >= 0) {
    const j = Math.floor(at / grid.nx),
      x = mutual.x + ((at % grid.nx) + 0.5) * p,
      y = mutual.y + (j + 0.5) * p,
      up = j > grid.ny / 2;
    spots.push({
      id: 'cell',
      at: wide
        ? [Math.min(mutual.x + w - 60, Math.max(mutual.x + 60, x)), up ? mutual.y + 14 : mutual.y + h - 14]
        : tag(mutual, 0),
      to: [x, y],
      dot: [x, y + (up ? -2 : 2) * p],
    });
    cands.cell = ring(x, y, 10 * k);
  }
  const fingers = box.flatMap((b) => hold.list.flatMap((f) => body(b.x + f.x * k, b.y + f.y * k, k, f.kind))),
    home: Record<string, Frame> = { film, ghost: lost, cell: mutual };
  return spread(spots, cands, fingers, (id) => home[id] ?? area);
}
