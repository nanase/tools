/**
 * ストップウォッチの絵: 机に置いた電子式のストップウォッチを斜め上から大きく（2026-11-29 の案 c、ユーザーの判断）。
 * 右上の START/STOP でスタート・ストップ、左上の SPLIT/RESET でリセットする。止まっている間は液晶に STOP の印を出す。
 * 投影は押しボタン式信号機と同じアイソメトリック 30° を、本体の上の縁が奥を向くように 45° 回した向き。
 * 単位は mm で、u は右、v は手前（下）、z は上
 */
import { f1, f3, type Pt, palette } from './iso';
import { type Kit, q, qa, type Scene } from './kit';

const P = '.sc-sw';
/** 1 mm の大きさ [px] */
const K = 3.25;
const KU = 1.2247 * K,
  // biome-ignore lint/suspicious/noApproximativeNumericConstant: 試作と同じ丸めた係数で描く
  KV = 0.7071 * K;
const CXp = 240,
  CYp = 142;
/** 本体の厚み [mm] */
const H = 11;
const pt = (u: number, v: number, z = H): Pt => [CXp + u * KU, CYp + v * KV - (z - H) * K];
const dd = (ps: readonly Pt[]): string => `M${ps.map((p) => `${f1(p[0])} ${f1(p[1])}`).join('L')}Z`;
const pa = (cls: string, ps: readonly Pt[]): string => `<path class="${cls}" d="${dd(ps)}"/>`;
/* 点の集まりを囲む凸包（側面とボタンの胴を輪郭から描く） */
function hull(ps: readonly Pt[]): Pt[] {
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
/* 上の面（高さ z）に描く行列。中の単位は 0.1 mm */
function mTop(z: number): string {
  const [e, f] = pt(0, 0, z);
  return `matrix(${f3(KU / 10)} 0 0 ${f3(KV / 10)} ${f1(e)} ${f1(f)})`;
}
/* 横に寝た円柱（軸は水平の向き (du, dv)、中心 (u, v, z)、半径 r、長さ 0〜len） */
function hcyl(
  m: string,
  u: number,
  v: number,
  z: number,
  du: number,
  dv: number,
  r: number,
  len: number,
  n = 28,
): string {
  const nu = -dv,
    nv = du;
  const cap = (t: number): Pt[] =>
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * 2 * Math.PI;
      return pt(u + du * t + nu * r * Math.cos(a), v + dv * t + nv * r * Math.cos(a), z + r * Math.sin(a));
    });
  return pa(`${m} fx`, hull([...cap(0), ...cap(len)]));
}

/* 本体の輪郭（上から見た形）: 上が広く角の丸い盾の形。幅 66 mm・奥行き 78 mm */
const AW = 33,
  BH = 39;
const outline = (n = 96, shrink = 0): Pt[] =>
  Array.from({ length: n }, (_, i) => {
    const t = (i / n) * 2 * Math.PI;
    const c = Math.cos(t),
      s = Math.sin(t);
    const e = 2 / 2.7;
    let u = (AW - shrink) * Math.sign(c) * Math.abs(c) ** e;
    const v = (BH - shrink) * Math.sign(s) * Math.abs(s) ** e;
    if (v > 0) u *= 1 - 0.16 * (v / BH) ** 2;
    return [u, v];
  });

const MAT: Record<string, readonly [string, string]> = {
  bd: ['#46505c #363e48 #2a3139', '#3d4650 #313942 #262c33'],
  bt: ['#e3e6e8 #c0c6ca #9ea5ab', '#9aa1a7 #80878d #676d73'],
  bs: ['#e14b3c #c23a2e #9f2f25', '#c9463a #a93a30 #8a3027'],
};
const ONE: Record<string, readonly [string, string]> = {
  desk: ['#c9a57a', '#3a3128'],
  grain: ['#bb966a', '#332b23'],
  shd: ['#a98861', '#2a231c'],
  face: ['#d3d7da', '#8d949a'],
  face2: ['#bfc4c8', '#7a8187'],
  frame: ['#20262c', '#181c21'],
  lcd: ['#c5ccb4', '#a9b39a'],
  lcd0: ['#b6bea4', '#9aa48c'],
  seg: ['#1d231f', '#141915'],
  lab: ['#2a3036', '#1c2024'],
  lan: ['#2f5f8f', '#2b4f72'],
  lan2: ['#264e77', '#203d5a'],
  ring: ['#c3c8cc', '#80878d'],
  btnd: ['#ffd84a', '#ffd84a'],
};
const CSS = `${palette(P, MAT, ONE)}
${P} .desk{fill:var(--desk)}${P} .grain{fill:none;stroke:var(--grain);stroke-width:1.4}${P} .shd{fill:var(--shd)}
${P} .face{fill:var(--face)}${P} .face2{fill:var(--face2)}${P} .frame{fill:var(--frame)}${P} .lcd{fill:var(--lcd)}
${P} .sg{fill:var(--seg);display:none}${P} .sg.on{display:inline}${P} .sgo{fill:var(--seg)}
${P} .mk{fill:var(--seg);font:800 54px/1 system-ui,sans-serif;letter-spacing:4px}${P} .mk[data-stop]{display:none}${P} .stopped .mk[data-stop]{display:inline}
${P} .lab{fill:var(--lab);font:700 34px/1 system-ui,sans-serif;text-anchor:middle}
${P} .lan{fill:none;stroke:var(--lan);stroke-width:9;stroke-linejoin:round;stroke-linecap:round}${P} .lan2{fill:none;stroke:var(--lan2);stroke-width:1.2;stroke-dasharray:3 4}
${P} .ring{fill:none;stroke:var(--ring);stroke-width:3.4}
${P} .dn .bs.fx,${P} .dn .bt.fx{fill:var(--btnd)}${P} .hz{fill:transparent}
${P} .hit:focus-visible{outline:none}${P} .hit:focus-visible .fx{stroke:var(--focus,#2a64b0);stroke-width:2}`;

/* ボタン: 上の縁の左右の肩から外へ向く。右上は START/STOP（大きい）、左上は SPLIT/RESET */
const ZB = H * 0.62;
interface Btn {
  u: number;
  v: number;
  du: number;
  dv: number;
  r: number;
  len: number;
}
/* 輪郭の上で、中心からの向き ang（0 が奥、時計回り）にある点と、外へ向く向き */
function onEdge(ang: number): Omit<Btn, 'r' | 'len'> {
  const ps = outline(360);
  let best = ps[0],
    bd = 9;
  for (const p of ps) {
    const a = Math.atan2(p[0], -p[1]);
    const d = Math.abs(a - ang);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  const L = Math.hypot(best[0], best[1]);
  return { u: best[0], v: best[1], du: best[0] / L, dv: best[1] / L };
}
const BS: Btn = { ...onEdge((47 * Math.PI) / 180), r: 4.4, len: 6.2 };
const BR: Btn = { ...onEdge((-47 * Math.PI) / 180), r: 3.6, len: 5.4 };
const button = (b: Btn, m: string): string =>
  hcyl('bd', b.u - b.du * 1.5, b.v - b.dv * 1.5, ZB, b.du, b.dv, b.r + 1.4, 2.4) +
  hcyl(m, b.u + b.du * 0.6, b.v + b.dv * 0.6, ZB, b.du, b.dv, b.r, b.len, 32);
function hitAt(b: Btn): string {
  const [x, y] = pt(b.u + b.du * 3, b.v + b.dv * 3, ZB);
  return `<circle class="hz" cx="${f1(x)}" cy="${f1(y)}" r="20"/>`;
}

/* ひもを通す輪（上の縁の中央の耳）とひも */
function lug(): string {
  const [x, y] = pt(0, -BH - 5, ZB + 1);
  return `<ellipse class="ring" cx="${f1(x)}" cy="${f1(y)}" rx="${f1(4.5 * KU)}" ry="${f1(4.5 * KV)}"/>`;
}
function lanyard(): string {
  const a = pt(-2, -BH - 9, 0.5),
    b = pt(-26, -BH - 34, 0.5),
    c = pt(-58, -BH - 18, 0.5),
    d = pt(-100, -BH - 50, 0.5);
  const p = `M${f1(a[0])} ${f1(a[1])}C${f1(b[0])} ${f1(b[1])} ${f1(c[0])} ${f1(c[1])} ${f1(d[0])} ${f1(d[1])}`;
  return `<path class="lan" d="${p}"/><path class="lan2" d="${p}"/>`;
}

/* 7 セグメントの数字（0.1 mm 単位）。左下を (x, y)、幅 w・高さ h・太さ t。少し右へ傾ける */
const SEGS = 'abcdefg';
const DIG = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg'];
function digit(id: string, x: number, y: number, w: number, h: number, t: number): string {
  const g = 3,
    m = y - h / 2;
  const H2 = (y0: number): string =>
    `M${x + g + t / 2} ${y0}L${x + t} ${y0 - t / 2}H${x + w - t}L${x + w - g - t / 2} ${y0}L${x + w - t} ${y0 + t / 2}H${x + t}Z`;
  const V = (x0: number, y0: number, y1: number): string =>
    `M${x0} ${y0 + g}L${x0 + t / 2} ${y0 + t}V${y1 - t}L${x0} ${y1 - g}L${x0 - t / 2} ${y1 - t}V${y0 + t}Z`;
  const d: Record<string, string> = {
    a: H2(y - h + t / 2),
    b: V(x + w - t / 2, y - h + t / 2, m),
    c: V(x + w - t / 2, m, y - t / 2),
    d: H2(y - t / 2),
    e: V(x + t / 2, m, y - t / 2),
    f: V(x + t / 2, y - h + t / 2, m),
    g: H2(m),
  };
  return `<g data-dg="${id}" transform="translate(${x} ${y}) skewX(-7) translate(${-x} ${-y})">${[...SEGS].map((k) => `<path class="sg" data-s="${k}" d="${d[k]}"/>`).join('')}</g>`;
}
/* 表示 h:mm'ss"cc の桁の位置（1/100 秒の 2 桁は小さい） */
const BIG = { y: 90, w: 50, h: 172, t: 14 },
  SML = { y: 90, w: 32, h: 104, t: 10 };
const DPOS: readonly (readonly [string, number, typeof BIG])[] = [
  ['h', -234, BIG],
  ['m1', -150, BIG],
  ['m2', -86, BIG],
  ['s1', -6, BIG],
  ['s2', 58, BIG],
  ['c1', 154, SML],
  ['c2', 194, SML],
];
/* 区切りの位置も数字と同じだけ傾ける */
const SK = Math.tan((7 * Math.PI) / 180);
const sx = (x: number, y: number): number => Math.round((x + (BIG.y - y) * SK) * 10) / 10;
function face(): string {
  const top = outline(96, 2.2).map(([u, v]): Pt => [u * 10, v * 10]);
  let s = `<path class="face" d="${dd(top)}"/>`;
  s += '<rect class="frame" x="-268" y="-140" width="536" height="316" rx="34"/>';
  s += '<rect class="lcd" x="-246" y="-118" width="492" height="272" rx="18"/>';
  for (const [id, x, g] of DPOS) s += digit(id, x, g.y, g.w, g.h, g.t);
  /* 区切り: 時と分は :、分と秒は '、秒と 1/100 秒は " */
  const dot = (x: number, y: number): string => `<rect x="${sx(x, y) - 7}" y="${y - 12}" width="14" height="24"/>`;
  const tick = (x: number): string => `<path d="M${sx(x, -82)} -82h12L${sx(x, -44) + 3} -44h-9z"/>`;
  s += `<g class="sgo">${dot(-170, -22)}${dot(-170, 40)}${tick(-28)}${tick(116)}${tick(132)}</g>`;
  s += '<text class="mk" data-stop x="-20" y="146">STOP</text>';
  s += '<text class="lab" x="-170" y="-196">SPLIT/RESET</text><text class="lab" x="170" y="-196">START/STOP</text>';
  return s;
}

function svg(): string {
  let s = '<rect class="desk" width="480" height="300"/>';
  for (let k = -6; k < 12; k++) s += `<path class="grain" d="M${-40 + k * 48} 300L${180 + k * 48} -40"/>`;
  const so = outline(64).map(([u, v]) => pt(u + 4, v + 6, 0));
  s += pa('shd', so);
  s += lanyard() + lug();
  s += `<g class="hit" data-ev="reset" role="button" tabindex="0" aria-label="リセット"><g data-br>${button(BR, 'bt')}</g>${hitAt(BR)}</g>`;
  s += `<g class="hit" data-ev="ss" role="button" tabindex="0" aria-label="スタート・ストップ"><g data-bs>${button(BS, 'bt')}</g>${hitAt(BS)}</g>`;
  /* 本体: 側面（上と下の輪郭を包む形）と上の面 */
  const ol = outline(96);
  s += pa('bd fy', hull([...ol.map(([u, v]) => pt(u, v, 0)), ...ol.map(([u, v]) => pt(u, v, H))]));
  const left = ol.filter(([u]) => u < 0);
  s += pa(
    'bd fx',
    hull([
      ...left.map(([u, v]) => pt(u, v, 0)),
      ...left.map(([u, v]) => pt(u, v, H)),
      pt(0, BH, 0),
      pt(0, BH, H),
      pt(0, -BH, H),
    ]),
  );
  s += pa(
    'bd ft',
    ol.map(([u, v]) => pt(u, v, H)),
  );
  s += `<g data-fc transform="${mTop(H)}">${face()}</g>`;
  return s;
}

/* ---------- 動き ---------- */
/* 経過時間 [s] → 7 桁（h, m1, m2, s1, s2, c1, c2） */
function digits(t: number): number[] {
  const cs = Math.floor(t * 100 + 1e-6),
    sec = Math.floor(cs / 100);
  const mm = Math.floor(sec / 60) % 60,
    ss = sec % 60,
    c = cs % 100;
  return [
    Math.floor(sec / 3600) % 10,
    Math.floor(mm / 10),
    mm % 10,
    Math.floor(ss / 10),
    ss % 10,
    Math.floor(c / 10),
    c % 10,
  ];
}
/** 場面の動きの値（an.sw に持つ） */
interface SwState {
  T: number;
  /** 経過時間 [s]: 計測のあいだだけ進む */
  el: number;
  /** 押したボタンと、その時刻 [s] */
  pb?: string;
  pt?: number;
}
interface Refs {
  dg: SVGPathElement[][];
  cur: number[];
  fc: SVGGElement;
  bs: SVGGElement;
  br: SVGGElement;
  st: boolean | null;
  push: string;
}
const cache = new WeakMap<SVGSVGElement, Refs>();
function bind(svg: SVGSVGElement): Refs {
  const R: Refs = {
    dg: qa<SVGGElement>(svg, '[data-dg]').map((g) => qa<SVGPathElement>(g, '.sg')),
    cur: [],
    fc: q<SVGGElement>(svg, '[data-fc]'),
    bs: q<SVGGElement>(svg, '[data-bs]'),
    br: q<SVGGElement>(svg, '[data-br]'),
    st: null,
    push: '',
  };
  cache.set(svg, R);
  return R;
}
const st = (k: Kit): SwState => {
  if (!k.an.sw) k.an.sw = { T: 0, el: 0 } satisfies SwState;
  return k.an.sw as SwState;
};
/* 押したボタンを奥へずらす（b の外へ向く向きの逆へ d mm） */
const mv = (b: Btn, d: number): string => `translate(${f1(-b.du * d * KU)} ${f1(-b.dv * d * KV)})`;

function frame(svg: SVGSVGElement, s: string, _now: number, k: Kit): void {
  const W = st(k);
  const R = cache.get(svg) ?? bind(svg);
  const dt = Math.min(60, k.dt || 16) / 1000;
  W.T += dt;
  /* ゼロで 0 に戻る */
  if (s === 'z0') W.el = 0;
  else if (s === 'run') W.el += dt;
  digits(W.el).forEach((n, i) => {
    if (R.cur[i] === n) return;
    R.cur[i] = n;
    for (const p of R.dg[i]) p.classList.toggle('on', DIG[n].includes(p.dataset.s ?? ''));
  });
  const stopped = s !== 'run';
  if (stopped !== R.st) {
    R.st = stopped;
    R.fc.classList.toggle('stopped', stopped);
  }
  /* 押したボタンを 0.18 秒だけ押し込む */
  const pd = W.T - (W.pt ?? -9) < 0.18 ? (W.pb ?? '') : '';
  if (pd !== R.push) {
    R.push = pd;
    R.bs.setAttribute('transform', pd === 'ss' ? mv(BS, 1.8) : '');
    R.br.setAttribute('transform', pd === 'reset' ? mv(BR, 1.6) : '');
    R.bs.classList.toggle('dn', pd === 'ss');
    R.br.classList.toggle('dn', pd === 'reset');
  }
}

export const SW_ART: Pick<Scene, 'svg' | 'css' | 'event' | 'frame'> = {
  svg,
  css: CSS,
  event(ev, _t, k) {
    const W = st(k);
    k.sfx.tick(true);
    W.pb = ev;
    W.pt = W.T;
  },
  frame,
};
