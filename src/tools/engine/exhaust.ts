/**
 * マフラーの断面。入口（エキゾーストパイプの終わり）が原点で、u の向きに出口がある。
 * 長さと管の太さはモデルの区間（spec.ts の exhaust）から取る。内部の構造は公表されていないので、モデルの区間の順に
 * 排気が流れる形を仮定する
 */

import type { SegSpec } from '@lib/acoustics/engine/duct';
import { svgEl } from '@lib/ui/dom';
import type { Brush } from './brush';
import { num as n, type Pt, pathOf, radiusAt } from './geometry';

/** 部品の名前。u の位置の、殻の上（v = top）か下（v = bottom）に置く */
export interface PartLabel {
  text: string;
  u: number;
  top: number;
  bottom: number;
  side: 'top' | 'bottom';
  /** u を文字の右端にする（出口は図の端に近い） */
  end?: boolean;
  /** 引き出し線の先 */
  point?: Pt;
}
export interface Muffler {
  /** 入口から出口まで */
  len: number;
  labels: PartLabel[];
}
/** 縮尺: 長さ k・太さ w [px/m] と、入口の半径・殻の厚さ [px] */
export interface MufflerScale {
  k: number;
  w: number;
  inlet: number;
  skin: number;
}

/** 殻の輪郭（u, 半径）を、中心 c の上下に描く */
function shell(b: Brush, profile: readonly Pt[], c: number, t: number): void {
  b.skin(
    profile.map(([u, r]): Pt => [u, c + r]),
    t,
  );
  b.skin(profile.map(([u, r]): Pt => [u, c - r]).reverse(), t);
}

/**
 * 純正: 1 つの筒を 2 つの部屋に分け、管が折り返す形。排気は触媒を抜け、前の 2 室を管で通り過ぎて後ろの 1 室へ入り、
 * 仕切りの管で前の 2 室へ戻り、テールパイプで 1 室を貫いて外へ出る。1 室は往復するので、筒の長さは区間の半分にする
 */
export function stockMuffler(b: Brush, segs: readonly SegSpec[], { k, w, inlet, skin }: MufflerScale): Muffler {
  const [, cat, pass, room1, link, room2, tail] = segs,
    /* 触媒の前の端は、筒の外に出る */
    front = 0.03 * k,
    wall = front + room2.len * k,
    back = wall + (room1.len / 2) * k,
    /* テールパイプの入口は、触媒の円すいから離す */
    tail0 = (cat.len + 0.028) * k,
    end = tail0 + tail.len * k,
    R = 0.048 * w,
    c = -0.31 * R,
    /* 中の管は 3 本が筒に収まる太さにする（モデルの内径の半分ほど） */
    r = 0.0078 * w,
    tailV = -2 * r - 0.007 * w,
    linkV = 2 * tailV,
    profile: Pt[] = [
      [front, R * 0.82],
      [front + 6, R * 0.9],
      [front + 16, R * 0.97],
      [front + 28, R],
      [back - 34, R],
      [back - 16, R * 0.95],
      [back - 5, R * 0.86],
      [back, R * 0.76],
    ],
    radius = radiusAt(profile),
    top = (u: number) => c - radius(u),
    bottom = (u: number) => c + radius(u);
  b.gas(5, [front, wall], top, bottom, [1, 0], 16);
  /* 1 室は、下半分を行き、上半分を帰る */
  b.gas(3, [wall, back], tailV, bottom, [0, 0.5], 12);
  b.gas(3, [wall, back], top, tailV, [1, 0.5], 12);
  shell(b, profile, c, skin);
  b.rect(front - skin, front, c - R * 0.82 - skin, c + R * 0.82 + skin);
  b.rect(back, back + skin, c - R * 0.76 - skin, c + R * 0.76 + skin);
  b.rect(wall - skin / 2, wall + skin / 2, c - R, c + R, true);

  /* 触媒（細い通り道の束）と、1 室までの管 */
  const catEnd = cat.len * k,
    catR = (cat.d / 2) * w * 0.98,
    passEnd = Math.max(catEnd + pass.len * k, wall + 8),
    cone: Pt[] = [
      [0, inlet],
      [9, catR],
      [catEnd - 4, catR],
      [catEnd + 5, r],
    ],
    coneR = radiusAt(cone);
  b.gas(1, [0, catEnd + 5], (u) => -coneR(u), coneR, [0, 1], 10);
  const cells = Math.max(3, Math.round(catR / 2));
  let comb = '';
  for (let i = 1; i < cells; i++) comb += `M10 ${n(catR * ((2 * i) / cells - 1))}H${n(catEnd - 5)}`;
  b.path('en-comb', comb);
  b.path('en-line', `M10 ${n(-catR)}V${n(catR)}M${n(catEnd - 5)} ${n(-catR)}V${n(catR)}`);
  b.gas(2, [catEnd + 5, passEnd], -r, r, [0, 1], 12);
  for (const s of [-1, 1]) b.wall(pathOf([...cone.map(([u, v]): Pt => [u, s * v]), [passEnd, s * r]], false));

  /* 仕切りの管とテールパイプ */
  const link0 = wall - (link.len / 2) * k,
    link1 = wall + (link.len / 2) * k,
    mid = (wall + back) / 2,
    low = c + R * 0.42,
    turn = back - 8;
  /* 1 室で、テールパイプの奥を回って上へ折り返す流れ。テールパイプより先に描いて隠す */
  b.path(
    'en-flow',
    `M${n(turn - 7)} ${n(low)}Q${n(turn)} ${n(low)} ${n(turn)} ${n(low - 7)}V${n(linkV + 7)}Q${n(turn)} ${n(linkV)} ${n(turn - 7)} ${n(linkV)}`,
  );
  b.gas(4, [link0, link1], linkV - r, linkV + r, [1, 0], 6);
  b.gas(6, [tail0, end], tailV - r, tailV + r, [0, 1], 20);
  for (const s of [-1, 1]) {
    b.wall(`M${n(link0)} ${n(linkV + s * r)}H${n(link1)}`);
    b.wall(`M${n(tail0 - 3)} ${n(tailV + s * (r + 2.5))}L${n(tail0 + 2)} ${n(tailV + s * r)}H${n(end)}`);
  }
  b.arrow((catEnd + wall) / 2 + 6, 0);
  b.arrow(turn - 11, low);
  b.arrow(turn - 10, linkV, true);
  b.arrow((front + link0) / 2, linkV, true);
  b.arrow(mid - 2, tailV);
  b.arrow(end - 9, tailV);

  const edge = { top: c - R - skin, bottom: c + R + skin };
  return {
    len: end,
    labels: [
      { text: '第 2 室', u: (front + wall) / 2, side: 'top', ...edge },
      { text: '第 1 室', u: mid, side: 'top', ...edge },
      { text: '触媒', u: catEnd / 2 - 4, side: 'bottom', ...edge },
      { text: 'マフラー', u: (front + back) / 2, side: 'bottom', ...edge },
      { text: 'テールパイプ', u: end, side: 'bottom', end: true, point: [end - 6, tailV + r], ...edge },
    ],
  };
}

/** 社外品: まっすぐな吸音型。穴のあいた芯のまわりにグラスウールを詰める。wool はグラスウールの模様の id */
export function sportsMuffler(
  b: Brush,
  segs: readonly SegSpec[],
  { k, w, inlet, skin }: MufflerScale,
  wool: string,
): Muffler {
  const [, core, outlet] = segs,
    /* エキゾーストパイプとの継ぎ手 */
    joint = 16,
    a = joint + 14,
    z = a + core.len * k,
    end = z + outlet.len * k,
    R = 0.042 * w,
    r = (core.d / 2) * w,
    rOut = (outlet.d / 2) * w,
    profile: Pt[] = [
      [a, r + 3],
      [a + 26, R],
      [z - 18, R],
      [z, R * 0.8],
    ],
    jointR = radiusAt([
      [0, inlet],
      [joint, r],
    ]),
    outR = radiusAt([
      [z, r],
      [end, rOut],
    ]);
  for (const s of [-1, 1]) {
    const d = pathOf([...profile.map(([u, v]): Pt => [u, s * v]), [z, s * r], [a, s * r]]);
    svgEl('path', { d, fill: `url(#${wool})` }, b.g);
  }
  b.gas(0, [0, joint], (u) => -jointR(u), jointR, [1, 1], 2);
  b.gas(1, [joint, z], -r, r, [0, 1], 24);
  b.gas(2, [z, end], (u) => -outR(u), outR, [0, 1], 10);
  shell(b, profile, 0, skin);
  for (const s of [-1, 1]) {
    b.wall(`M0 ${n(s * inlet)}L${joint} ${n(s * r)}H${a}`);
    b.path('en-perf', `M${a} ${n(s * r)}H${n(z)}`);
    b.wall(`M${n(z)} ${n(s * r)}L${n(end)} ${n(s * rOut)}`);
    b.rect(a - skin, a, s * (r + 1), s * (r + 3 + skin));
    b.rect(z, z + skin, s * (r + 1), s * (R * 0.8 + skin));
  }
  /* 継ぎ手を締めるバンド */
  const band = (inlet + r) / 2 + 2.5;
  b.path('en-part', `M4 ${n(-band)}H11V${n(band)}H4Z`);
  b.path('en-part', `M3 ${n(band)}H12V${n(band + 5)}H3Z`);
  const mid = (a + z) / 2,
    edge = { top: -R - skin, bottom: R + skin };
  b.arrow(mid, 0);
  b.arrow(end - 12, 0);
  return {
    len: end,
    labels: [
      { text: 'サイレンサー', u: mid, side: 'top', ...edge },
      { text: 'グラスウール', u: mid, side: 'bottom', point: [mid, (R + r) / 2], ...edge },
      { text: '出口', u: end, side: 'bottom', end: true, point: [end - 6, rOut], ...edge },
    ],
  };
}
