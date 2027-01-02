/** 層と発光層の図。分子は WebGL で描き、層の面・電極・電子と正孔・光をその前後に重ねる */
import { text } from '@lib/gfx/figure-marks';
import type { Rods, V3 } from '@lib/gfx/rods';
import { clamp } from '@lib/num/clamp';
import { mix, smooth } from '@lib/num/mix';
import type { Area, Pt, Spot } from '@lib/ui/figure-notes';
import { Cell, inkOf } from './cell';
import { ball, css, EL, fill, type G, glow, HO, photon, ring } from './draw';
import { LIGHT, type P2, type RGB } from './pixel';
import type { Box, Space } from './space';

const { lo: LO, e0: E0, e1: E1, hi: HI } = Cell.EDGE;
/** 電子も正孔もいない分子の色 */
const BASE: Record<'htl' | 'eml' | 'etl', RGB> = {
  htl: [0.125, 0.062, 0.026],
  eml: [0.085, 0.09, 0.1],
  etl: [0.022, 0.075, 0.12],
};
/** 電子か正孔がいる分子の色 */
const HOT: Record<'e' | 'h', RGB> = { e: [0.09, 0.62, 0.86], h: [1, 0.36, 0.07] };
/** 発光層まで拡大したときの、層の名前 */
const TITLES = [
  ['htl', '正孔輸送層', HO],
  ['eml', '発光層', '#e6e8e4'],
  ['etl', '電子輸送層', EL],
] as const;

const mean = (p: readonly P2[]): P2 => [
  p.reduce((a, q) => a + q[0] / p.length, 0),
  p.reduce((a, q) => a + q[1] / p.length, 0),
];
const xs = (p: readonly P2[]): number[] => p.map((q) => q[0]);
const ys = (p: readonly P2[]): number[] => p.map((q) => q[1]);

/** 分子の円柱。data は使い回す */
export function rodsOf(sp: Space, data: Float32Array): Rods {
  const { cell } = sp;
  const { full, dirs, heat, who } = cell;
  for (let s = 0; s < full.n; s++) {
    const p = sp.place(s);
    const ink = inkOf(cell.dyeOf(s));
    /* 奥の分子ほど暗くする */
    const dim = 0.5 + 0.5 * clamp((p[2] + 2.4) / 4, 0, 1);
    const base = full.dope[s] ? ink.map((v) => 0.03 + v * 0.3) : BASE[cell.layerOf(s)];
    const hot = who[s] === 2 ? ink.map((v) => v * 1.6 + 0.5) : who[s] < 0 ? HOT.e : HOT.h;
    const k = heat[s] * 0.85;
    /* 外し終えた層の分子は、図の外へ置く */
    data[s * 10] = cell.openOf(s) < 0.02 ? 9e4 : p[0];
    data[s * 10 + 1] = p[1];
    data[s * 10 + 2] = p[2];
    for (let i = 0; i < 3; i++) {
      data[s * 10 + 3 + i] = dirs[s * 3 + i];
      data[s * 10 + 6 + i] = mix(base[i] * dim, hot[i], k);
    }
    data[s * 10 + 9] = 1;
  }
  return { data, n: full.n, r: 0.27, l: 0.5, after: 99, gloss: 0.9, ink: 0.3 };
}

/** 名前を付ける部分。face は手前の面、lid は上（狭い画面では右）の面 */
interface Part extends Pick<Box, 'face' | 'lid'> {
  id: string;
}
/** 見る向きによって見える 2 つの面。角を越えて回すと、反対側の面が見える */
function sides(b: Box): readonly [P2[], P2[]] {
  /* 手前の面と同じ回り方に見える面が、こちらを向いている */
  const turn = (p: readonly P2[]): number =>
    p.reduce((a, q, i) => {
      const r = p[(i + 1) % p.length];
      return a + q[0] * r[1] - r[0] * q[1];
    }, 0);
  const s = Math.sign(turn(b.face));
  return [turn(b.end) * s > 0 ? b.end : b.back, turn(b.lid) * s > 0 ? b.lid : b.foot];
}

/** 層の面・電極・外へ出る光。名前の位置を返す。g は分子の後ろ、top は分子の手前の canvas */
export function drawSolid(
  g: G,
  top: G,
  sp: Space,
  o: { w: number; h: number; a: number; A: Area; width: (id: string) => number },
): Spot[] {
  const { cell, tall } = sp;
  const { w, h, a, A } = o;
  const b = cell.bright;
  const phone = cell.kind === 'phone';
  const col = LIGHT[cell.lamp];
  /** 発光層から出る光の色。テレビではカラーフィルターを通る前の白 */
  const own = phone ? col : LIGHT.w;
  const u0 = cell.deep(LO) - 0.6;
  const u1 = cell.deep(HI) - 0.3;
  const parts: Part[] = [];
  /** カラーフィルターのない白の副画素では、ガラスをその分だけ寄せる */
  const gap = cell.lamp === 'w' ? 1.6 : 0;
  const glass = [u0 - 5.4 + gap, u0 - 2.4 + gap] as const;

  g.globalAlpha = a;
  if (b > 0.004) {
    /* 外へ出る光 */
    const exit = (phone ? sp.box(u1, u1 + 0.5) : sp.box(...glass)).end;
    const c = mean(exit);
    const far = tall ? 240 : 430;
    glow(g, c[0] + (tall ? 0 : 20), c[1] - (tall ? 14 : 0), tall ? w * 0.9 : h * 0.8, col, 0.8 * b ** 0.5);
    const q = tall ? g.createLinearGradient(0, c[1], 0, c[1] - far) : g.createLinearGradient(c[0], 0, c[0] + far, 0);
    q.addColorStop(0, css(col, 0.75));
    q.addColorStop(0.4, css(col, 0.25));
    q.addColorStop(1, css(col, 0));
    const [p0, p1] = [exit[0], exit[3]];
    const wide = far * 0.45;
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = a * Math.min(1, b ** 0.5);
    fill(
      g,
      tall
        ? [p0, p1, [p1[0] + wide, p1[1] - far], [p0[0] - wide, p0[1] - far]]
        : [p0, p1, [p1[0] + far, p1[1] - wide], [p0[0] + far, p0[1] + wide]],
      q,
    );
    g.restore();
  }
  /** 板。k は手前・上・横の面の濃さ、rim は縁の濃さ */
  const slab = (
    id: string,
    x: number,
    y: number,
    c: readonly number[],
    k: readonly [number, number, number],
    rim: number,
  ): void => {
    const q = sp.box(x, y);
    const [end, lid] = sides(q);
    g.globalAlpha = a;
    fill(
      g,
      lid,
      css(
        c.map((n) => n * 1.25),
        k[1],
      ),
    );
    fill(
      g,
      end,
      css(
        c.map((n) => n * 0.9),
        k[2],
      ),
    );
    fill(
      g,
      q.face,
      css(c, k[0]),
      css(
        c.map((n) => n * 0.6 + 0.35),
        rim,
      ),
    );
    parts.push({ id, face: q.face, lid: q.lid });
  };
  /** 光を反射する金属の電極。分子の手前に描く */
  const metal = (id: string, x: number, y: number): void => {
    const q = sp.box(x, y);
    const [end, lid] = sides(q);
    const f = q.face;
    const m = tall
      ? top.createLinearGradient(f[0][0], 0, f[3][0], 0)
      : top.createLinearGradient(0, f[3][1], 0, f[0][1]);
    m.addColorStop(0, '#c9d1d8');
    m.addColorStop(0.3, '#8b96a0');
    m.addColorStop(0.55, '#aeb8c0');
    m.addColorStop(1, '#5a646e');
    top.globalAlpha = a;
    fill(top, end, '#77828c');
    fill(top, lid, '#dfe5ea');
    fill(top, f, m, 'rgb(255 255 255/.4)');
    parts.push({ id, face: f, lid: q.lid });
  };

  if (phone) {
    slab('glass', u0 - 5.2, u0 - 1.5, [0.05, 0.075, 0.095], [0.95, 0.95, 0.95], 0.6);
    metal('anode', u0 - 1.4, u0 - 0.15);
  } else metal('cathode', u1, u1 + 1.9);
  for (const [id, x, y, c] of [
    ['htl', cell.deep(LO) - 0.45, cell.deep(E0) - 0.5, [1, 0.45, 0.14]],
    ['eml', cell.deep(E0) - 0.5, cell.deep(E1) - 0.5, own.map((n) => n * 0.7 + 0.3)],
    ['etl', cell.deep(E1) - 0.5, cell.deep(HI) - 0.4, [0.12, 0.6, 0.9]],
  ] as const) {
    if (id !== 'eml' && cell.open[id] < 0.96) continue;
    const q = sp.box(x, y);
    g.globalAlpha = a;
    fill(g, sides(q)[1], css(c, 0.09));
    fill(g, q.face, css(c, id === 'eml' ? 0.13 : 0.08), css(c, 0.5));
    parts.push({ id, face: q.face, lid: q.lid });
    if (id === 'eml' && b > 0.004) glow(g, ...mean(q.face), (tall ? w : h) * 0.5, own, (phone ? 0.5 : 0.3) * b ** 0.5);
  }
  if (phone) {
    const c = [0.45, 0.5, 0.56].map((n, i) => n + own[i] * b * 0.25);
    slab('cathode', u1, u1 + 0.5, c, [0.55, 0.4, 0.22], 0.9);
  } else {
    slab('anode', u0 - 0.55, u0 - 0.1, [0.9, 0.55, 0.3], [0.42, 0.3, 0.12], 0.9);
    if (cell.lamp !== 'w')
      slab(
        'filter',
        u0 - 2.1,
        u0 - 0.75,
        col.map((n) => 0.02 + n * 0.5),
        [0.72, 0.6, 0.5],
        0.9,
      );
    const c = [0.25, 0.36, 0.44].map((n, i) => n + col[i] * b * 0.5);
    slab('glass', ...glass, c, [0.2, 0.22, 0.12], 0.6);
  }
  g.globalAlpha = 1;
  if (a < 0.98) return [];
  if (sp.z > 2.6) titles(top, sp, parts, A);
  return sp.z <= 2.08 ? names(parts, tall, o) : [];
}

/** 発光層まで拡大したときの、層の名前 */
function titles(g: G, sp: Space, parts: readonly Part[], A: Area): void {
  g.globalAlpha = smooth(2.6, 2.9, sp.z);
  for (const [id, s, c] of TITLES) {
    const f = parts.find((q) => q.id === id)?.face;
    if (!f) continue;
    if (sp.tall) {
      const y0 = Math.max(A.y + 20, Math.min(...ys(f)));
      const y1 = Math.min(A.y + A.h - 20, Math.max(...ys(f)));
      text(g, s, A.x + A.w - 12, (y0 + y1) / 2, 13, 'right', c);
      continue;
    }
    const y = clamp(Math.max(...ys(f)) - 20, 0, A.y + A.h - 22);
    const x0 = Math.max(A.x + 60, Math.min(...xs(f)));
    const x1 = Math.min(A.x + A.w - 60, Math.max(...xs(f)));
    text(g, s, id === 'eml' ? mean(f)[0] : (x0 + x1) / 2, y, 13.5, 'center', c);
  }
  g.globalAlpha = 1;
}
/** 「層」での名前の位置。狭い画面では右に縦に並べ、広い画面では下に 3 段まで重ねて並べる */
function names(
  parts: readonly Part[],
  tall: boolean,
  { w, A, width }: { w: number; A: Area; width: (id: string) => number },
): Spot[] {
  const shape = (p: Part): Pt[] => p.face;
  if (tall) {
    const list = parts
      .map((p) => {
        /* 右の端に見えている辺 */
        const e = p.face[2][0] > p.lid[2][0] ? [p.face[2], p.face[3]] : [p.lid[2], p.lid[3]];
        return { p, x: Math.max(...xs(e)), c: mean(e)[1] };
      })
      .sort((a, b) => a.c - b.c);
    const y = list.map((q) => q.c);
    for (let n = 0; n < 60; n++)
      for (let i = 1; i < y.length; i++) {
        const d = 35 - (y[i] - y[i - 1]);
        if (d <= 0) continue;
        y[i] += d / 2;
        y[i - 1] -= d / 2;
      }
    const off = Math.max(A.y + 20 - (y[0] ?? 0), Math.min(0, A.y + A.h - 22 - (y.at(-1) ?? 0)));
    return list.map(({ p, x, c }, i) => {
      const n = width(p.id);
      const to: Pt = [x - 3, c];
      const at: Pt = [Math.min(w - 8 - n / 2, x + 14 + n / 2), y[i] + off];
      return { id: p.id, at, to, dot: to, always: true, shape: shape(p) };
    });
  }
  const ends = [-1e9, -1e9, -1e9];
  return [...parts]
    .sort((a, b) => mean(a.face)[0] - mean(b.face)[0])
    .map((p) => {
      const c = mean(p.face);
      const lo = Math.max(...ys(p.face));
      const n = width(p.id);
      let r = ends.findIndex((e) => e + 6 < c[0] - n / 2);
      if (r < 0) r = 2;
      ends[r] = c[0] + n / 2;
      return { id: p.id, at: [c[0], lo + 26 + r * 36], to: [c[0], lo - 4], dot: c, always: true, shape: shape(p) };
    });
}

/** 電子・正孔・励起子と、飛んでいく光。「発光層」での名前の位置を返す。all なら名前をすべて付ける */
export function drawActors(g: G, sp: Space, a: number, A: Area, all: boolean): Spot[] {
  const { cell, z, tall, axis } = sp;
  const { hop } = cell;
  const grow = z < 2 ? smooth(1.6, 2, z) : 1 + 0.45 * smooth(2, 3, z);
  const r = (tall ? 5.2 : 7.2) * clamp(grow, 0.3, 1.45);
  const { keep, inside } = sp.gate();
  const seen: Record<'electron' | 'hole' | 'pair', P2[]> = { electron: [], hole: [], pair: [] };
  g.globalAlpha = a;
  for (const c of hop.cs) {
    const b = sp.place(cell.toFull(c.s));
    const p: V3 = c.from >= 0 ? sp.place(cell.toFull(c.from)) : [...b];
    /* 入ってきたばかりの粒は、電極の内側の面から動き始め、少しずつ大きくなる */
    if (c.from < 0) p[axis] = c.q * sp.dir < 0 ? 1e6 : -1e6;
    const size = c.from >= 0 ? 1 : 0.35 + 0.65 * Math.min(1, c.t);
    const [p0, p1] = [keep(p, r * 1.25), keep(b, r * 1.25)];
    const at: V3 = [mix(p0[0], p1[0], c.t), mix(p0[1], p1[1], c.t), mix(p0[2], p1[2], c.t)];
    const [x, y] = inside(sp.px(at), r * 1.15);
    glow(g, x, y, r * 2.6, c.q < 0 ? [0.1, 0.6, 0.85] : [1, 0.4, 0.08], 0.5);
    ball(g, x, y, r * size, c.q);
    seen[c.q < 0 ? 'electron' : 'hole'].push([x, y]);
  }
  for (const x of hop.xs) {
    const f = cell.toFull(x.s);
    const p = inside(sp.px(keep(sp.place(f), r * 1.8)), r * 1.8);
    glow(g, ...p, r * 5, inkOf(cell.dyeOf(f)), 0.9);
    ring(g, ...p, r * 1.7);
    seen.pair.push(p);
  }
  drawBeams(g, sp);
  g.globalAlpha = 1;
  return z < 2.9 ? [] : moleculeNames(sp, A, seen, all);
}
function drawBeams(g: G, sp: Space): void {
  const { cell, axis } = sp;
  const lamp = cell.lamp;
  const filtered = cell.kind === 'tv' && lamp !== 'w';
  /** カラーフィルターの位置。通さない色の光は、そこで消える */
  const wall = filtered ? -(cell.deep(LO) - 1.6) * sp.unit : Number.POSITIVE_INFINITY;
  for (const b of cell.beams) {
    const p = sp.place(b.s);
    const d = sp.at(Math.cos(b.a), Math.sin(b.a), 0);
    const go = b.t * 34;
    const past = p[axis] + d[axis] * go > wall;
    if (past && (lamp === 'b' ? b.dye !== 'b' : b.dye !== 'y')) continue;
    const at = (n: number): P2 => sp.px([p[0] + d[0] * n, p[1] + d[1] * n, p[2]]);
    const [q, q0] = [at(go), at(go - 1)];
    const l = Math.hypot(q[0] - q0[0], q[1] - q0[1]) || 1;
    const c = past ? LIGHT[lamp] : inkOf(b.dye);
    photon(g, ...q, (q[0] - q0[0]) / l, (q[1] - q0[1]) / l, Math.min(go * l, 46), c, Math.min(1, 1.7 - b.t * 1.2));
  }
}
/** 「発光層」での名前。図の中央に近く、ほかの名前と重ならないものに 1 つずつ付ける */
function moleculeNames(sp: Space, A: Area, seen: Record<'electron' | 'hole' | 'pair', P2[]>, all: boolean): Spot[] {
  const { cell, tall } = sp;
  const out: Spot[] = [];
  const mid: P2 = [A.x + A.w / 2, A.y + A.h / 2];
  /** 置いた名前の中心 */
  const used: P2[] = [];
  const add = (id: string, list: readonly P2[], aim: P2, dy: number): void => {
    let [best, near]: [P2 | null, number] = [null, 900];
    for (const p of list) {
      if (p[0] < A.x + 50 || p[0] > A.x + A.w - 50 || p[1] < A.y + 56 || p[1] > A.y + A.h - 56) continue;
      const hit = used.some(([x, y]) => {
        const dx = Math.abs(x - p[0]);
        return (dx < 104 && Math.abs(y - p[1] - dy) < 34) || (dx < 52 && Math.abs(y - p[1]) < 24);
      });
      const d = Math.hypot(p[0] - aim[0], p[1] - aim[1]);
      if (!hit && d < near) [near, best] = [d, p];
    }
    if (!best) return;
    const p = best;
    used.push([p[0], p[1] + dy]);
    out.push({
      id,
      at: [clamp(p[0], A.x + 60, A.x + A.w - 60), clamp(p[1] + dy, A.y + 64, A.y + A.h - 52)],
      to: p,
      dot: p,
      shape: Array.from({ length: 16 }, (_, i): Pt => {
        const t = (i / 8) * Math.PI;
        return [p[0] + 18 * Math.cos(t), p[1] + 18 * Math.sin(t)];
      }),
    });
  };
  const dyes: P2[] = [];
  for (let s = 0; s < cell.full.n; s++) {
    if (!cell.full.dope[s]) continue;
    const q = sp.place(s);
    if (q[2] > 1.4) dyes.push(sp.px(q));
  }
  add('dye', dyes, [mid[0] - (tall ? 60 : 30), mid[1] - A.h * 0.14], 38);
  if (!all) return out;
  add('pair', seen.pair, mid, -44);
  add('electron', seen.electron, mid, -40);
  add('hole', seen.hole, mid, 40);
  return out;
}
