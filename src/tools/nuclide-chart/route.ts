/**
 * 崩壊系列の路線図。系列の核種を駅にして深さの順に左から並べ、分岐を路線でつなぐ。
 * 並べ方（layoutRoute）と SVG の文字列（routeSvg）は DOM を使わない。文字の幅は呼び出し側が測る
 */
import { deep } from './colors';
import { type Group, grp, type Nuclide } from './data';
import type { Edge, GNode, Graph } from './decay';
import { elab, hlS, pct, sym } from './format';

/** 1 段の高さ px */
export const RH = 98;

interface Link {
  e?: Edge;
  target?: Cell;
  label: string;
  /** 系列の外で止まる分岐（自発核分裂・行き先を追えない分岐・省略） */
  stop?: boolean;
  other?: boolean;
  omitted?: boolean;
  width: number;
  x: number;
  y: number;
  bend: number;
}
interface Cell {
  n?: GNode;
  /** 段を飛ばす分岐の、途中の列の通り道 */
  pass?: boolean;
  edges: Link[];
  p: number;
  rank: number;
  parent?: number;
  x: number;
  y: number;
  row: number;
}
export interface Span {
  l: number;
  r: number;
  row: number;
}
export interface RouteLayout {
  layers: Cell[][];
  width: number;
  height: number;
  spans: Span[];
}

/**
 * 駅と分岐の位置を決める。measure は太さ 700・11 px の文字の幅、viewW は路線図の見える幅、rare は「まれな分岐」を出すか
 */
export function layoutRoute(g: Graph, measure: (s: string) => number, viewW: number, rare: boolean): RouteLayout {
  const layers: Cell[][] = Array.from({ length: 1 + Math.max(...g.nodes.map((n) => n.depth)) }, () => []);
  const by = new Map<Nuclide, Cell>(g.nodes.map((n) => [n.r, { n, edges: [], p: n.p, rank: 0, x: 0, y: 0, row: 0 }]));
  const cellOf = (r: Nuclide): Cell => {
    const c = by.get(r);
    if (!c) throw new Error('系列にない核種');
    return c;
  };
  for (const n of g.nodes) {
    const source = cellOf(n.r);
    layers[n.depth].push(source);
    for (const e of n.out) {
      let prev = source;
      const target = cellOf(e.to),
        td = target.n?.depth ?? 0;
      /* 合流までに空く列には、通り道だけの段を置く */
      for (let d = n.depth + 1; d < td; d++) {
        const pass: Cell = { edges: [], p: e.q, pass: true, rank: 0, x: 0, y: 0, row: 0 };
        layers[d].push(pass);
        prev.edges.push({ e, target: pass, label: prev === source ? elab(e) : '', width: 0, x: 0, y: 0, bend: 0 });
        prev = pass;
      }
      prev.edges.push({ e, target, label: prev === source ? elab(e) : '', width: 0, x: 0, y: 0, bend: 0 });
    }
    /* 系列の外へ出る割合を、止まる理由ごとに出す。系列の中へ続く分岐があれば、1 % 未満は「まれな分岐」のときだけ */
    for (const [p, nm, other] of [
      [n.fission, n.fissionName, false],
      [n.untracked, '崩壊先を追えない分岐', true],
    ] as const) {
      if (!p || (p < 0.01 && n.out.length && !rare)) continue;
      source.edges.push({ label: nm + (p < 1 ? ` ${pct(p)}` : ''), stop: true, other, width: 0, x: 0, y: 0, bend: 0 });
    }
    if (n.omitted && !n.out.length)
      source.edges.push({ label: '以降は省略', stop: true, omitted: true, width: 0, x: 0, y: 0, bend: 0 });
  }
  let x = 65,
    height = 1;
  const spans: Span[] = [];
  for (const [depth, layer] of layers.entries()) {
    layer.sort(
      (a, b) =>
        Number(!!a.pass) - Number(!!b.pass) ||
        Number(!!b.n?.main) - Number(!!a.n?.main) ||
        (a.rank ?? 0) - (b.rank ?? 0) ||
        b.p - a.p,
    );
    let row = 0,
      widest = 0,
      any = false,
      passIndex = 0;
    for (const cell of layer) {
      cell.x = x;
      if (cell.pass) {
        cell.row = passIndex++;
        cell.y = cell.row * RH + 93;
        row = Math.max(row, passIndex);
      } else {
        cell.row = row;
        cell.y = row * RH + 38;
        row += Math.max(1, Math.ceil(cell.edges.length / 3));
      }
      spans.push({ l: x - 44, r: x + 44, row });
      for (const [i, link] of cell.edges.entries()) {
        any = true;
        const dest = link.target;
        if (dest && link.e && (!dest.parent || dest.parent < link.e.q)) {
          dest.rank = cell.row + i * 0.1;
          dest.parent = link.e.q;
        }
        link.width = link.label ? Math.ceil(measure(link.label)) + 16 : 0;
        widest = Math.max(widest, link.width);
      }
    }
    height = Math.max(height, row);
    const branching = layer.some((cell) => cell.edges.length > 1 || cell.pass),
      gap = branching ? 62 : 45,
      width = Math.max(
        142,
        widest + gap + (branching ? 106 : 66),
        Math.min(246, (viewW - 130) / Math.max(1, layers.length - 1)),
      );
    for (const cell of layer)
      for (const [i, link] of cell.edges.entries()) {
        link.x = x + gap + widest / 2;
        if (!branching && widest < width - 145) link.x = x + width * 0.45;
        link.y = cell.y + (cell.edges.length === 2 ? i * 35 : cell.edges.length > 2 ? i * 26 - 4 : 0);
        link.bend = link.stop ? link.x : link.x + widest / 2 + 3;
      }
    if (depth < layers.length - 1 || any) x += width;
  }
  return { layers, width: x + 65, height: height * RH, spans };
}

const colorOf = (link: Link): Group =>
  link.omitted || link.other ? 'U' : link.stop ? 'F' : link.e ? grp(link.e.m) : 'U';

/** 路線図の SVG。駅は data-k に核種の番号を持ち、扇形（.nc-sec）と割合（.nc-share）は時間を動かすたびに書き替える */
export function routeSvg(L: RouteLayout, dark: boolean, cur: Nuclide | null): string {
  let a = '',
    b = '';
  for (const layer of L.layers)
    for (const cell of layer) {
      const { x, y, n } = cell;
      for (const link of cell.edges) {
        const { target, label: tx, x: mx, y: my, width: w, bend } = link,
          col = deep(colorOf(link), dark),
          start = cell.pass ? `M${x - 32} ${y}H${x}` : `M${x} ${y}`;
        let path = link === cell.edges[0] ? start : `M${x + 32} ${y}`;
        if (my !== y) path += ` H${x + 32} C${x + 52} ${y} ${x + 42} ${my} ${x + 61} ${my}`;
        path += ` H${bend}`;
        if (target) {
          const end = target.x - (target.pass ? 30 : 0),
            right = target.x - 40,
            mid = (bend + right) / 2;
          path += ` C${mid} ${my} ${mid} ${target.y} ${right} ${target.y} H${end}`;
          if (target.row !== cell.row) L.spans.push({ l: bend, r: end, row: Math.max(cell.row, target.row) + 1 });
        }
        const lw = link.stop || (link.e?.q ?? 0) < 0.02 ? 2.5 : 5;
        a += `<path class="nc-rail" d="${path}" style="stroke:var(--surface);stroke-width:${lw + 3}"/>`;
        a += `<path class="nc-rail${link.stop || link.e?.g ? ' nc-gap' : ''}" d="${path}" stroke="${col}" style="stroke-width:${lw}"/>`;
        if (tx)
          b += `<g class="nc-ml"><rect x="${mx - w / 2}" y="${my - 10}" width="${w}" height="20" rx="10" stroke="${col}"/><text x="${mx}" y="${my + 4}" fill="${col}">${tx}</text></g>`;
      }
      if (!n) continue;
      b += `<g class="nc-st${n.r === cur ? ' nc-cur' : ''}" data-k="${n.r.i}" tabindex="0" role="button" aria-pressed="${n.r === cur}"><rect x="${x - 44}" y="${y - 37}" width="88" height="87" fill="transparent"/><g transform="translate(${x} ${y})"><circle class="nc-hi" r="16"/><circle class="nc-rim" r="12.5" stroke="${deep(n.r.g, dark)}"/><path class="nc-sec"/><text class="nc-s1" y="-22">${sym(n.r)}</text><text class="nc-s2" y="29">${hlS(n.r)}</text><text class="nc-share" y="46"></text></g></g>`;
    }
  return `<svg width="${L.width}" height="${L.height}">${a}${b}</svg>`;
}

/** 駅の扇形。12 時から時計回りに p（0〜1）だけ開く。満ちた円は始点と終点が重なるので半円を 2 つ描く */
export function sectorPath(p: number): string {
  if (p <= 0) return '';
  if (p >= 1) return 'M0 -10 A10 10 0 1 1 0 10 A10 10 0 1 1 0 -10 Z';
  const angle = 2 * Math.PI * p;
  return `M0 0 V-10 A10 10 0 ${p > 0.5 ? 1 : 0} 1 ${10 * Math.sin(angle)} ${-10 * Math.cos(angle)} Z`;
}
