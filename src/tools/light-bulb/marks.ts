/** 「電球の拡大」で見る位置と、図の中の名前の位置 */
import type { V3 } from '@lib/gfx/rods';
import { clamp } from '@lib/num/clamp';
import { mix } from '@lib/num/mix';
import type { Area, Pt, Spot } from '@lib/ui/figure-notes';
import { add, type Camera, type Pose, reach } from './camera';
import type { Kind } from './lamp';
import { type Curve, through } from './mesh';
import { shapeOf } from './shape';

/** 段ごとに図へ収める幅と高さ [mm]、「フィラメント」で見る点を下げる長さ [mm]、「表面」の手前での距離 [mm] */
const SIGHT: Record<Kind, { fil: [number, number]; coil: [number, number]; drop: number; near: number }> = {
  home: { fil: [25, 17], coil: [1.25, 0.95], drop: 1.2, near: 0.09 },
  mini: { fil: [4.2, 3], coil: [0.42, 0.34], drop: 0.35, near: 0.075 },
};
/** 目印のボタンどうしが重ならない間隔 [px] */
const TAP = 45;
const between = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/** 拡大の位置 z（0〜3）で見る点・距離・向き。A は解説の文を避けた範囲、full は図の高さ */
export function poseAt(
  kind: Kind,
  z: number,
  turn: { yaw: number; pitch: number },
  A: { w: number; h: number },
  full: number,
): Pose {
  const s = shapeOf(kind);
  const o = SIGHT[kind];
  const asp = A.w / A.h;
  const dist = [reach(s.h * 0.66, s.h * 1.12, asp), reach(...o.fil, asp), reach(...o.coil, asp), o.near];
  const look: V3[] = [[0, s.h * 0.5, 0], add(s.axis(0.5), [0, -o.drop, 0]), s.focus, s.focus];
  const i = clamp(Math.floor(z), 0, 2);
  const [near, far] = [dist[i + 1], dist[i]];
  const d = Math.exp(mix(Math.log(far), Math.log(near), z - i));
  /* 距離に合わせて見る点を動かすと、拡大する先が図の中でまっすぐ中央へ寄る */
  const k = Math.abs(far - near) < 1e-6 ? z - i : (far - d) / (far - near);
  /* 近づくほど正面を向ける */
  const turned = clamp(z - 1, 0, 1);
  return {
    to: between(look[i], look[i + 1], k),
    dist: (d * full) / A.h,
    yaw: mix(turn.yaw, turn.yaw * 0.5 - 0.1, turned),
    pitch: mix(turn.pitch, turn.pitch * 0.5, turned),
  };
}

/** 2 点を角とする四角を pad だけ広げた形 */
export function box(a: Pt, b: Pt, pad = 6): Pt[] {
  const [x0, x1] = [Math.min(a[0], b[0]) - pad, Math.max(a[0], b[0]) + pad];
  const [y0, y1] = [Math.min(a[1], b[1]) - pad, Math.max(a[1], b[1]) + pad];
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
}
/** 円 */
export const disc = ([x, y]: Pt, r: number, n = 12): Pt[] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * 2 * Math.PI;
    return [x + r * Math.cos(a), y + r * Math.sin(a)];
  });
/** 折れ線を、両側へ r だけ太らせた形 */
export function strip(p: readonly Pt[], r: number): Pt[] {
  const side = (s: 1 | -1): Pt[] =>
    p.map((q, i) => {
      const [a, b] = [p[Math.max(0, i - 1)], p[Math.min(p.length - 1, i + 1)]];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [q[0] - (s * r * (b[1] - a[1])) / l, q[1] + (s * r * (b[0] - a[0])) / l];
    });
  return [...side(1), ...side(-1).reverse()];
}

/** 部品の位置を図の上の位置にする */
class Plot {
  readonly s: ReturnType<typeof shapeOf>;
  constructor(
    kind: Kind,
    private readonly cam: Camera,
    private readonly A: Area,
  ) {
    this.s = shapeOf(kind);
  }
  at(p: V3): Pt {
    return this.cam.px(p);
  }
  /** 線の a から b までを 12 点で取る */
  along(f: Curve, a: number, b: number): Pt[] {
    return Array.from({ length: 12 }, (_, i) => this.at(f(mix(a, b, i / 11))));
  }
  lead(i: 0 | 1, a: number, b: number): Pt[] {
    return this.along(through(this.s.leads[i]), a, b);
  }
  /** フィラメントを囲む四角 */
  coil(pad: number): Pt[] {
    const q = this.along(this.s.axis, 0, 1);
    const [xs, ys] = [q.map((v) => v[0]), q.map((v) => v[1])];
    return box([Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)], pad);
  }
  /** 名前が図の端で切れない位置 */
  side(x: number): number {
    return clamp(x, this.A.x + 60, this.A.x + this.A.w - 60);
  }
}

/** 段「全体」の名前の位置 */
function whole(q: Plot): Spot[] {
  const { s } = q;
  const { globe, stem, shell } = s.at;
  const c = q.at([0, globe.y, 0]);
  const R = Math.abs(q.at([0, globe.y + globe.r, 0])[1] - c[1]);
  const [right, left] = [q.side(c[0] + R + 62), q.side(c[0] - R - 62)];
  const [fa, fb] = [q.at(s.axis(0)), q.at(s.axis(1))];
  const lead = q.lead(1, 0.62, 0.97);
  const arm = s.anchor.length ? q.along(through(s.anchor), 0, 0.75) : null;
  /* 豆電球では、ガラスビーズの目印から離れた下の方に付ける */
  const knob = arm ? lead[3] : q.lead(1, 0.59, 0.97)[0];
  const st = q.at([0, stem.y, 0]);
  const sw = q.at([stem.r, stem.y, 0])[0] - st[0];
  const tp = q.at([0, s.at.tip, 0]);
  const [sl, sr] = [-shell.r, shell.r].map((x) => q.at([x, shell.y, 0])[0]);
  const [bottom, top] = shell.range.map((y) => q.at([0, y, 0])[1]);
  const my = (top + bottom) / 2;
  const [low, high] = stem.range ? stem.range.map((y) => q.at([0, y, 0])[1]) : [st[1] + 8, st[1] - 8];
  return [
    {
      id: 'fil',
      at: [right, fa[1] - 34],
      to: [mix(fa[0], fb[0], 0.8), fb[1]],
      dot: q.at(s.axis(0.24)),
      shape: q.coil(9),
    },
    ...(arm ? [{ id: 'anchor', at: [right, fa[1] + 52] as Pt, to: arm[5], dot: arm[1], shape: strip(arm, 7) }] : []),
    { id: 'lead', at: [left, fa[1] + 40], to: lead[7], dot: knob, shape: strip(lead, 8) },
    { id: 'lead', shape: strip(q.lead(0, 0.62, 0.97), 8) },
    {
      id: 'stem',
      at: [right, st[1] + (arm ? 8 : 0)],
      to: [st[0] + sw * 0.8, st[1]],
      dot: [st[0] + sw * 0.7, arm ? Math.max(st[1] + 14, knob[1] + TAP) : st[1]],
      shape: box([st[0] - sw, high], [st[0] + sw, low], 2),
    },
    {
      id: 'tip',
      at: [right, tp[1] - 4],
      to: [tp[0] + 8, tp[1]],
      dot: tp,
      shape: box([tp[0] - 18, tp[1] - 10], [tp[0] + 18, tp[1] + 6], 3),
    },
    { id: 'shell', at: [left, my], to: [sl + 4, my], dot: [sl + 9, my], shape: box([sl, top], [sr, bottom], 2) },
    {
      id: 'glass',
      at: [left, Math.max(84, c[1] - R * 0.62)],
      to: [c[0] - R * 0.8, c[1] - R * 0.6],
      dot: [c[0] - R * 0.72, c[1] - R * 0.5],
      shape: disc(c, R, 32),
    },
  ];
}
/** 段「フィラメント」の名前の位置 */
function filament(q: Plot, h: number): Spot[] {
  const { s } = q;
  const m = q.at(s.axis(0.68));
  const lead = q.lead(1, 0.75, 0.98);
  const spots: Spot[] = [
    { id: 'coil', at: [q.side(m[0] + 40), m[1] - 64], to: [m[0], m[1] - 4], dot: m, shape: q.coil(12) },
  ];
  if (s.anchor.length) {
    const arm = q.along(through(s.anchor), 0.2, 0.62);
    spots.push({
      id: 'anchor',
      at: [q.side(arm[5][0] + 90), arm[4][1] + 20],
      to: arm[5],
      dot: arm[2],
      shape: strip(arm, 8),
    });
  } else {
    const e = q.at(s.axis(0.03));
    spots.push({
      id: 'cool',
      at: [q.side(e[0] - 40), e[1] - 62],
      to: e,
      dot: e,
      shape: box(e, [e[0] + 14, e[1]], 12),
    });
  }
  /* 導入線の下の端は図からはみ出すので、左下の目盛りより上に付ける */
  const l = lead.slice(4).find((p) => p[1] < h - 66) ?? lead[4];
  spots.push({
    id: 'lead',
    at: [q.side(l[0] - 92), l[1]],
    to: l,
    dot: l,
    shape: strip(lead, 12),
  });
  return spots;
}
/** p を q から TAP 以上離す。もともと離れている向きへ動かす */
function apart(p: Pt, q: Pt): Pt {
  const [dx, dy] = [p[0] - q[0], p[1] - q[1]];
  if (Math.abs(dx) > Math.abs(dy)) return [q[0] + Math.sign(dx) * Math.max(TAP, Math.abs(dx)), p[1]];
  return [p[0], q[1] + Math.sign(dy) * Math.max(TAP, Math.abs(dy))];
}
/** 段「コイル」の名前の位置 */
function turns(q: Plot, h: number): Spot[] {
  const c = q.at(q.s.focus);
  const i = q.at(add(q.s.focus, q.s.at.inside));
  return [
    {
      id: 'wire',
      at: [q.side(c[0] + 110), c[1] - h * 0.32],
      to: [c[0] + 4, c[1] - 4],
      dot: apart(c, i),
    },
    { id: 'gap', at: [q.side(c[0] - 130), c[1] + h * 0.3], to: i, dot: i },
  ];
}
/** 段 n（0〜2）の名前の位置 */
export function spotsAt(n: number, kind: Kind, cam: Camera, A: Area): Spot[] {
  const q = new Plot(kind, cam, A);
  return n === 0 ? whole(q) : n === 1 ? filament(q, A.h) : turns(q, A.h);
}
