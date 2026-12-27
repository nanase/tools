/** 組み合わせの回路の図（SVG の文字列。DOM に依存しない）: 基板に差し込んだ部品を斜め上から見た立体 */
import { f1, type Pt } from '@lib/gfx/iso';
import { fmt, fmtR } from '@lib/num/format';
import { esc } from '@lib/ui/dom';
import { canK, type Item, type Kind, kindOf, type Plan, planOf } from './layout';
import { type Cand, codeOf, leaves } from './model';
import { TY, type Ty } from './params';
import { draw, P, PLANE, xAt } from './parts';

/* 図の領域（縦横比を固定する）の幅・高さと、拡大の上限 */
export const BOX_W = 462,
  BOX_H = 200;
const MAX_S = 1.75,
  /** 図の左右・上下に空ける長さ。左右には端子が入る */
  MX = 28,
  MY = 4,
  /** 端子の中心の、領域の端からの距離 */
  TX = 12;

/* 基板・配線・はんだの色。テーマで変えない */
const MASK = '#1f6447',
  TRACE = '#58b78c',
  JOINT = '#c4f0da',
  PAD = '#cfd4d7',
  HOLE = '#0e2c1e',
  SHADE = '#04180f',
  INK = '#f1f6f1';

/** 値の文字の大きさ（.s-v と同じ） */
const FS = 11.5;
/** 値の文字の、足の線からの手前への距離 */
const LAB: Partial<Record<Kind, number>> = { coin: 27.5, toroid: 29, film: 19, disc: 17 };
const labY = (it: Item): number => LAB[it.k] ?? (it.k === 'can' ? 10.5 + 13.5 * canK(it.v) : 18.5);

const circle = (q: Pt, r: number, fill: string) =>
  `<circle cx="${f1(q[0])}" cy="${f1(q[1])}" r="${r}" fill="${fill}"/>`;

/** 図の範囲を画面に移して、領域に収まる倍率と、原点の位置を求める */
function fitBox(p: Plan) {
  const cs = [P(0, 0), P(p.w, 0), P(0, -p.h), P(p.w, -p.h)],
    us = cs.map((q) => q[0]),
    vs = cs.map((q) => q[1]),
    x0 = Math.min(...us),
    x1 = Math.max(...us),
    y0 = Math.min(...vs),
    y1 = Math.max(...vs),
    s = Math.min(BOX_W / (x1 - x0 + 2 * MX), BOX_H / (y1 - y0 + 2 * MY), MAX_S),
    vw = BOX_W / s,
    vh = BOX_H / s;
  return { s, vw, vh, ox: (vw - x0 - x1) / 2, oy: (vh - y0 - y1) / 2 };
}

/** 図の説明。色の線のある部品は、値ごとに色の並びを添える */
function labelOf(c: Cand, ty: Ty): string {
  const T = TY[ty],
    codes = [...new Set(leaves(c.tr))].map((v) => {
      const b = kindOf(v, ty) === 'toroid' ? null : codeOf(v, ty);
      return `${fmt(v, T.u, 3)} ${b ? b.map((x) => x[0]).join('') : 'なし'}`;
    });
  return `${c.n} 本の${T.nm}の回路: ${c.x}（+ は直列、∥ は並列）。合成値 ${fmtR(c.v, T.u, 6)}${ty === 'C' ? '' : `。カラーコード: ${codes.join('、')}`}`;
}

/**
 * 候補 c の回路の図。領域の縦横比は本数・つなぎ方によらず同じで、図は領域に収まるように拡大・縮小して中央に置く。
 * 両端の端子は領域の左右に置く
 */
export function circuitSvg(c: Cand, ty: Ty): string {
  const p = planOf(c, ty),
    { s, vw, vh, ox, oy } = fitBox(p),
    ends: Pt[] = [
      [xAt(TX - ox, p.y), p.y],
      [xAt(vw - TX - ox, p.y), p.y],
    ],
    wires = [[ends[0], [0, p.y] as Pt], ...p.wires, [[p.w, p.y] as Pt, ends[1]]],
    /* 奥の部品から描く */
    items = [...p.items].sort((a, b) => b.y - a.y || b.x - a.x),
    drawn = items.map(draw),
    pads = p.items.flatMap((it): Pt[] => [
      [it.x - it.pad, it.y],
      [it.x + it.pad, it.y],
    ]);
  /* 段が多くて縮むときは、値の文字だけ少し大きくして読める大きさを保つ */
  const fs = FS * Math.min(1.25, Math.max(1, 0.86 / s));
  const plane =
    `<path d="${wires.map((w) => `M${w.map((q) => `${f1(q[0])} ${f1(q[1])}`).join('L')}`).join('')}" fill="none" stroke="${TRACE}" stroke-width="4.6" stroke-linejoin="round" stroke-linecap="round"/>` +
    ends.map((q) => circle(q, 8.4, TRACE) + circle(q, 7, PAD) + circle(q, 3.4, HOLE)).join('') +
    pads.map((q) => circle(q, 5.4, TRACE) + circle(q, 4.4, PAD)).join('') +
    p.joints.map((q) => circle(q, 6.6, TRACE) + circle(q, 5, JOINT)).join('') +
    `<g fill="${SHADE}" stroke="${SHADE}" opacity=".5">${drawn.map((d) => d.sh).join('')}</g>` +
    items
      .map(
        (it) =>
          `<text class="s-v" style="fill:${INK};font-size:${f1(fs)}px" transform="translate(${f1(it.x)} ${f1(it.y - labY(it) - (fs - FS) * 0.9)}) scale(1 -1.2)" text-anchor="middle">${esc(fmt(it.v, TY[ty].u, 3))}</text>`,
      )
      .join('');
  return (
    `<svg class="sch" viewBox="0 0 ${f1(vw)} ${f1(vh)}" role="img" aria-label="${esc(labelOf(c, ty))}">` +
    `<rect width="${f1(vw)}" height="${f1(vh)}" rx="${f1(6 / s)}" fill="${MASK}"/>` +
    `<g transform="translate(${f1(ox)} ${f1(oy)})"><g transform="${PLANE}">${plane}</g>${drawn.map((d) => `<g>${d.b}</g>`).join('')}</g></svg>`
  );
}
