/**
 * 場面の絵の共通の部品: 拡大の丸（虫眼鏡）・人・Y に沿って走る車。
 * 場面ごとに違う所（丸の中に何を描くか・印の形・当たり判定の包み方・原点と大きさ）は呼ぶ側に残し、
 * 同じ式で組んでいた所だけをここへまとめる。どの部品も、前の出力と一字も変えない
 */
import { f1, type Iso, type Pt, seg } from '@lib/gfx/iso';

/** 拡大の丸: 中心・半径・倍率（倍率は中身を拡大して見せる丸だけ） */
export interface Lens {
  cx: number;
  cy: number;
  r: number;
  k?: number;
}

/**
 * 拡大の丸と、丸から対象 at へ引く線（引き出し線）の部品。
 * 線は丸の縁から、対象の手前 gap [px] まで。zoom は倍率 k で at を丸の中心へ寄せる
 */
export function magnifier(m: Lens, id: string, at: Pt, gap: number) {
  const { cx, cy, r, k = 1 } = m;
  const dx = at[0] - cx,
    dy = at[1] - cy,
    L = Math.hypot(dx, dy);
  const a: Pt = [cx + (dx / L) * r, cy + (dy / L) * r],
    b: Pt = [at[0] - (dx / L) * gap, at[1] - (dy / L) * gap];
  return {
    /** 引き出し線の、対象の側の端 */
    b,
    clip: `<clipPath id="${id}"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath>`,
    lead: seg('ld', a, b),
    bg: `<circle class="mgbg" cx="${cx}" cy="${cy}" r="${r}"/>`,
    ring: `<circle class="mgr" cx="${cx}" cy="${cy}" r="${r}"/>`,
    /** 丸の形で切り抜く。attr は切り抜く g に足す属性 */
    cut: (s: string): string => `<g clip-path="url(#${id})">${s}</g>`,
    /** 倍率 k で at が丸の中心に来るように中身を動かす。attr は g に足す属性（先頭に空白） */
    zoom: (inner: string, attr = ''): string =>
      `<g${attr} transform="translate(${cx} ${cy}) scale(${k}) translate(${f1(-at[0])} ${f1(-at[1])})">${inner}</g>`,
  };
}

/** 拡大の丸の CSS。bg は丸の中の背景色の変数名（なければ背景を塗らない） */
export const magCss = (P: string, bg: string | null): string =>
  `${bg === null ? '' : `${P} .mgbg{fill:var(--${bg})}`}${P} .mgr{fill:none;stroke:var(--ink-2);stroke-width:1.6}${P} .ld{stroke:var(--ink-2);stroke-width:1.2}`;

/**
 * 歩く人（足もとを 0,0 とする。身長は約 1.7 m = 34 px）。i は服の色の番号（4 色の輪）と data-p。
 * mid は腕と頭の間に挟む部品（改札の人が持つカード）
 */
export const walker = (i: number, mid = ''): string =>
  `<g class="pp c${i % 4}" data-p="${i}" display="none"><line class="pl" data-k="l1"/><line class="pl" data-k="l2"/><line class="pa" data-k="a2"/><path class="pt" d="M-4 -28.6Q-4 -30.2 -2.4 -30.2H2.4Q4 -30.2 4 -28.6V-15H-4Z"/><line class="pa" data-k="a1"/>${mid}<circle class="ps" cy="-33.6" r="3.7"/><path class="ph" d="M-3.9 -33.4A3.9 3.9 0 0 1 3.9 -33.4Q0 -35.4 -3.9 -33.4Z"/><circle class="phb" cy="-33.8" r="3.8"/></g>`;

/**
 * 歩く人の CSS（脚・腕・肌・髪・後ろ向き・服の 4 色）。同じ行に続ける規則は tail で足す
 */
export const walkerCss = (P: string, tail = ''): string =>
  `${P} .pl{stroke:var(--pn);stroke-width:3;stroke-linecap:round}${P} .pa{stroke-width:2.4;stroke-linecap:round}${P} .ps{fill:var(--sk)}${P} .ph,${P} .phb{fill:var(--hr)}${tail}
${P} .pp .phb{display:none}${P} .pp.bk .phb{display:inline}${P} .pp.bk .ph{display:none}
${[0, 1, 2, 3].map((i) => `${P} .pp.c${i} .pt{fill:var(--s${i})}${P} .pp.c${i} .pa{stroke:var(--s${i})}`).join('')}`;

/**
 * Y に沿って走る車。x は中心の X、len は車の長さ [m]、cls は車体の色の材質、
 * cabin は窓の箱を Y の小さい側に寄せる（そうでなければ大きい側）、lamp は Y の大きい端の灯の材質（hl・tl）
 */
export function carAlongY(W: Iso, cls: string, x: number, len: number, cabin: boolean, lamp: string): string {
  const { top, qY, qX, box, mX } = W;
  const x0 = x - 0.85,
    x1 = x + 0.85;
  let s = top('sh', x0 - 0.05, -0.12, x1 + 0.1, len + 0.12);
  s += box(cls, x0, 0, 0.3, x1, len, 0.95);
  const c0 = cabin ? 0.75 : 1.45,
    c1 = c0 + 2.2;
  s += box(cls, x0 + 0.1, c0, 0.95, x1 - 0.1, c1, 1.52);
  s +=
    qX('gl', x1 - 0.1, c0 + 0.14, c1 - 0.14, 1.0, 1.44) +
    qX(`${cls} fx`, x1 - 0.1, (c0 + c1) / 2 - 0.06, (c0 + c1) / 2 + 0.06, 1.0, 1.44);
  s += qY('gl', c1, x0 + 0.22, x1 - 0.22, 1.0, 1.44);
  for (const wy of [0.85, len - 0.85])
    s += `<g transform="${mX(x1 + 0.01, wy, 0.33)}"><circle class="ty" r="0.33"/><circle class="hub" r="0.13"/></g>`;
  s += qY(lamp, len, x0 + 0.12, x0 + 0.45, 0.62, 0.8) + qY(lamp, len, x1 - 0.45, x1 - 0.12, 0.62, 0.8);
  return s;
}

/** 点の集まりを囲む凸包（側面とボタンの胴を輪郭から描く） */
export function hull(ps: readonly Pt[]): Pt[] {
  const p = ps.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o: Pt, a: Pt, b: Pt): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: Pt[] = [],
    up: Pt[] = [];
  for (const c of p) {
    while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], c) <= 0) lo.pop();
    lo.push(c);
  }
  for (const c of p.reverse()) {
    while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], c) <= 0) up.pop();
    up.push(c);
  }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

/** 奥行きで並べる絵の 1 つ: 要素・名前・床の上の広がり [m] */
export interface DepthItem {
  el: SVGGElement;
  k: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}
/** 奥行きの比べ方（重ならない向きでは位置、重なる向きでは中心の和） */
export function depthCmp(a: DepthItem, b: DepthItem): number {
  const ox = a.x0 < b.x1 && b.x0 < a.x1,
    oy = a.y0 < b.y1 && b.y0 < a.y1;
  if (oy && !ox) return a.x0 - b.x0;
  if (ox && !oy) return a.y0 - b.y0;
  return a.x0 + a.x1 + a.y0 + a.y1 - (b.x0 + b.x1 + b.y0 + b.y1);
}
