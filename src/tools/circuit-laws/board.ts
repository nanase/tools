/** 端子の格子に置いた回路の立体。描き方は共通の立体の回路図（design/circuit-board.md）に合わせる */
import { Kit, TAIL } from '@lib/circuit/board/kit';
import { type Frame, W } from '@lib/circuit/board/view';
import type { V3 } from '@lib/gfx/mesh';
import { hue, INK } from './draw';
import { EDGES, type Edge, partAt } from './edit';
import { at, type Geo, half, mid, NODES, type Pt, pads, vert } from './geo';
import { streams, tipColor } from './law-current';
import type { Part } from './net';
import { byId, degreeOf, S, target, visible, ways } from './state';

const NONE: V3 = [0, 0, 0];
const PLUS = '#ff9d86',
  MINUS = '#dfe7ee';

class Board extends Kit {
  constructor(
    frame: Frame,
    private readonly g: Geo,
  ) {
    super(frame);
    /* 部品が 1 つもない回路でも、形が変わったとみなされるようにする（Stage.set） */
    this.solid.tri(NONE, NONE, NONE, NONE, NONE, NONE, INK);
  }
  /** 線に沿った色の面。向きによらず、画面での幅が同じになる。round なら端と角を丸める */
  stroke(ps: readonly Pt[], w: number, c: string, m = this.under, round = true): this {
    const h = w / 2;
    m.gloss = 1;
    for (const [k, p] of ps.entries()) {
      if (round || (k && k < ps.length - 1))
        for (let i = 0; i < 16; i++) {
          const q = (j: number) => W(p[0] + h * Math.cos((j * Math.PI) / 8), p[1] + h * Math.sin((j * Math.PI) / 8));
          m.tri(W(...p), q(i), q(i + 1), NONE, NONE, NONE, c);
        }
      const q = ps[k + 1];
      if (!q) break;
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1,
        [ux, uy] = [(-(q[1] - p[1]) / l) * h, ((q[0] - p[0]) / l) * h],
        [A, B] = [W(p[0] - ux, p[1] - uy), W(q[0] - ux, q[1] - uy)],
        [C, D] = [W(q[0] + ux, q[1] + uy), W(p[0] + ux, p[1] + uy)];
      m.tri(A, B, C, NONE, NONE, NONE, c);
      m.tri(A, C, D, NONE, NONE, NONE, c);
    }
    return this;
  }
  /** 分岐点から出る矢印の先 */
  tip(a: Pt, b: Pt, c: Pt, color: string): void {
    this.silk.gloss = 1;
    this.silk.tri(W(...a), W(...b), W(...c), NONE, NONE, NONE, color);
  }
  /** 部品を置ける場所の破線 */
  slot([a, b]: Edge): void {
    const [p, q] = [at(this.g, a), at(this.g, b)],
      l = Math.hypot(q[0] - p[0], q[1] - p[1]),
      f = (t: number): Pt => [p[0] + ((q[0] - p[0]) * t) / l, p[1] + ((q[1] - p[1]) * t) / l];
    for (let s = 14; s < l - 14; s += 9)
      this.stroke([f(s), f(Math.min(s + 4.5, l - 12))], 1.6, '#5c7a9c', this.under, false);
  }
  /** 部品と、端子までの線。lit なら ＋ と − のマークを離し、周りの色の面や選択の線と重ねない */
  add(p: Part, lit: boolean): void {
    const { g } = this,
      line = (n: number, u: Pt, v: Pt) => this.wire(`n${n}`, `M${u.join(' ')}L${v.join(' ')}`);
    if (p.k === 'wire') {
      line(p.a, at(g, p.a), at(g, p.b));
      return;
    }
    const [pa, pb] = pads(p, g);
    line(p.a, at(g, p.a), pa);
    line(p.b, pb, at(g, p.b));
    const v = vert(p),
      dir = v ? 'v' : 'h',
      [x, y] = mid(g, p),
      h = half(p, g),
      /* 奥か左にあるのが a の側か */
      first = v ? pa[1] < pb[1] : pa[0] < pb[0],
      [n0, n1] = first ? [`n${p.a}`, `n${p.b}`] : [`n${p.b}`, `n${p.a}`];
    if (p.k === 'res') {
      if (!lit) this.face(dir, x, y, h + 9, 13, n0, n1);
      this.resistor(dir, x, y, h + TAIL, n0, n1, p.v * 1000, { bare: true, body: h, R: 9.2 });
      return;
    }
    const plus = first ? 1 : -1;
    this.battery(dir, x, y, h, plus, { marks: false });
    const [far, side] = [h + 9, (v ? 15 : 14) + (lit ? 9 : 0)];
    for (const s of [1, -1]) {
      const [cx, cy] = v ? [x + side, y + s * plus * far] : [x + s * plus * far, y + side],
        c = s > 0 ? PLUS : MINUS;
      const bar = (...ps: Pt[]) => this.stroke(ps, 2.4, c, this.silk);
      bar([cx - 5, cy], [cx + 5, cy]);
      if (s > 0) bar([cx, cy - 5], [cx, cy + 5]);
    }
  }
  /** 分岐点に入る電流と出る電流。幅が電流に比例する */
  arrows(n: number): void {
    const live = ways(n).filter((w) => Math.abs(w.i) > 5e-4),
      per =
        34 /
        Math.max(
          6,
          live.reduce((a, w) => a + Math.max(0, w.i), 0),
        ),
      c = at(this.g, n);
    const reach = new Map(
      live.map((w) => {
        const [a, b] = w.path,
          l = Math.hypot(b[0] - a[0], b[1] - a[1]) - 4,
          p = byId(w.id),
          near = p?.k !== 'wire' && (p?.a === n || p?.b === n);
        /* すぐ先が部品なら、部品の下まで伸ばす */
        return [w.d.join(), near && w.i > 0 ? Math.max(l, Math.min(38, l + 26)) : Math.max(Math.min(l, 74), 30)];
      }),
    );
    const long = (d: readonly number[]): number => reach.get(d.join()) ?? 30;
    for (const s of streams(c, live, per, (w) => long(w.d) - (w.i < 0 ? 12 : 0)))
      this.stroke(s.pts, Math.max(1.5, s.w), s.color, this.silk, false);
    for (const w of live) {
      if (w.i > 0) continue;
      const [t, e] = [long(w.d), (Math.abs(w.i) * per) / 2 + 5],
        q = (u: number, v: number): Pt => [c[0] + w.d[0] * u - w.d[1] * v, c[1] + w.d[1] * u + w.d[0] * v];
      this.tip(q(t - 13, e), q(t, 0), q(t - 13, -e), tipColor(live, w));
    }
  }
}

/** 今の状態の回路を組み立てる */
export function compose(frame: Frame): Board {
  const { geo, build, law, sol, drag } = S,
    b = new Board(frame, geo),
    now = visible(),
    ends = (p: { a: number; b: number }): Pt[] => [at(geo, p.a), at(geo, p.b)];
  if (build) {
    for (const e of EDGES) if (!partAt(now, e)) b.slot(e);
    for (const n of NODES) b.term(...at(geo, n));
  }
  for (const p of S.parts) if (p.id !== drag?.id && sol.hot.has(p.id)) b.stroke(ends(p), 15, '#e0452f');
  const steps = !build && law === 'kvl' ? (S.rings[S.ring]?.steps ?? []) : [];
  for (const s of steps) b.stroke(ends(s.p), 17, '#c3d0dc');
  for (const { p } of steps) if (p.k !== 'wire') b.stroke(pads(target(p), geo), 31, hue(p.id), b.under, false);
  const spot = build ? undefined : byId(S.spot);
  if (spot) b.stroke(ends(spot), 13, '#ffffff');
  const lit = new Set(steps.map((s) => s.p.id));
  /* 組み替えで選んだ電池には、周りに選択の線が付く */
  if (build && byId(S.cur)?.k === 'bat') lit.add(S.cur);
  for (const p of now) b.add(target(p), lit.has(p.id));
  const node = !build && law === 'kcl' ? S.node : -1;
  if (node >= 0) b.arrows(node);
  for (const n of NODES) if (degreeOf(n) > 2 && n !== node) b.jn(at(geo, n));
  b.flow(S.parts.filter((p) => p.id !== drag?.id).map((p) => ({ k: p.id, p: [ends(p)] })));
  return b;
}
