/**
 * 扇風機の絵: 部屋の隅に立つリビング扇を斜め上から大きく（2026-11-28 の案 a、ユーザーの判断）。1 m = 250 px。
 * ベースの操作部は小さいので拡大の丸で見せ、押せるのも丸の中のボタンにする
 */
import { f1, f3, isoAt, type Pt, palette, seg } from './iso';
import { type Kit, q, qa, type Scene } from './kit';

const P = '.sc-fan';
const ID = 'fan-';
const S = 250;
const { cx: CX, cy: CY, pt, dd, pa, top, qY, qX, mX, cyl } = isoAt(196, 262, S);
/* 点の集まりを囲む凸包（モーターの胴を 2 つの輪から描く） */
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

/* 扇風機の向き: 前は +X から 62° だけ +Y へ回した向き（見る人のやや右手前を向く） */
const PHI = (62 * Math.PI) / 180;
const F = [Math.cos(PHI), Math.sin(PHI)],
  R = [-Math.sin(PHI), Math.cos(PHI)];
const FX = 0,
  FY = 0;
/* 扇風機の中の座標 a（右）・b（前）・z（上） [m] */
const L = (a: number, b: number, z: number): Pt => pt(FX + a * R[0] + b * F[0], FY + a * R[1] + b * F[1], z);
const vR = [-(R[0] - R[1]) * CX, (R[0] + R[1]) * CY];
/* 前を向く面（a を右、下を v）に平らな絵を描く行列 */
const mF = (a: number, b: number, z: number): string => {
  const [e, f] = L(a, b, z);
  return `matrix(${f3(vR[0])} ${f3(vR[1])} 0 ${S} ${f1(e)} ${f1(f)})`;
};
/* 見える面だけの箱（扇風機の座標）。上は ft、−a の面は fx、+b の面は fy */
const lbox = (m: string, a0: number, b0: number, z0: number, a1: number, b1: number, z1: number): string =>
  pa(`${m} fx`, [L(a0, b0, z0), L(a0, b1, z0), L(a0, b1, z1), L(a0, b0, z1)]) +
  pa(`${m} fy`, [L(a0, b1, z0), L(a1, b1, z0), L(a1, b1, z1), L(a0, b1, z1)]) +
  pa(`${m} ft`, [L(a0, b0, z1), L(a1, b0, z1), L(a1, b1, z1), L(a0, b1, z1)]);
/* 前後に向いた円（中心 a=0・z=zc、奥行き b、半径 r）の点 */
const ring = (b: number, zc: number, r: number, n = 48): Pt[] =>
  Array.from({ length: n }, (_, i) =>
    L(r * Math.cos((i / n) * 2 * Math.PI), b, zc + r * Math.sin((i / n) * 2 * Math.PI)),
  );

const MAT: Record<string, readonly [string, string]> = {
  fl: ['#dcc6a2 #c9b08a #b39a74', '#3d3830 #35302a #2c2823'],
  wl: ['#ece8df #dfd9cd #d2cbbd', '#2b2f34 #272a2f #222529'],
  bb: ['#c8bfae #b5ab99 #a39985', '#3f3a33 #37332d #2f2b26'],
  bo: ['#f6f6f2 #e2e2dc #c9c9c2', '#c4c7c5 #aeb1af #949795'],
  pl: ['#d9dcdc #bfc3c4 #a4a9ab', '#9aa0a3 #858b8e #6f7478'],
};
const ONE: Record<string, readonly [string, string]> = {
  jt: ['#c4ad88', '#2e2a24'],
  blade: ['#8fbfdc', '#5d8fae'],
  blg: ['#c9e0ee', '#3d5f74'],
  bled: ['#6aa5c9', '#4a7894'],
  wire: ['#8c9398', '#a4abb0'],
  wire2: ['#b0b6ba', '#6f767b'],
  emb: ['#f6f6f2', '#c4c7c5'],
  cord: ['#e9e9e4', '#8d918f'],
  sock: ['#f2f1ec', '#555a5e'],
  sockh: ['#8c8f8c', '#25282a'],
  lamp0: ['#c3c8c6', '#4a4f53'],
  lamp: ['#14b36b', '#38e08f'],
  halo: ['#b9ecd1', '#1d5a3d'],
  pnl: ['#3a4046', '#1c1f22'],
  btn: ['#eceeec', '#a9adab'],
  btne: ['#a9adab', '#6e7270'],
  btnd: ['#ffd84a', '#ffd84a'],
  btx: ['#2c3237', '#1b1f22'],
  ptx: ['#e6e8e4', '#d7dad6'],
};
/* .blade は style.css の古い場面にもあるが、塗り・線・太さをここですべて決めるので効かない。
   .sm-scn .hit:focus-visible>* はボタンの g に太い線を付け、文字と下の段に継がれるので消す */
const CSS = `${palette(P, MAT, ONE)}
${P} .jt{stroke:var(--jt);stroke-width:.8}${P} .blade{fill:var(--blade);stroke:var(--bled);stroke-width:.8;vector-effect:non-scaling-stroke}${P} .blg{fill:var(--blg)}
${P} .wr{fill:none;stroke:var(--wire);stroke-width:1;vector-effect:non-scaling-stroke}${P} .wr2{fill:none;stroke:var(--wire2);stroke-width:.9}${P} .rim{fill:none;stroke:var(--bo-x);stroke-width:3.2;stroke-linejoin:round}
${P} .emb{fill:var(--emb);stroke:var(--bo-y);stroke-width:.8}${P} .cord{fill:none;stroke:var(--cord);stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
${P} .sock{fill:var(--sock);stroke:var(--bb-y);stroke-width:.8;vector-effect:non-scaling-stroke}${P} .sockh{fill:var(--sockh)}${P} .plug{fill:var(--cord);stroke:var(--bb-y);stroke-width:.8;vector-effect:non-scaling-stroke}
${P} .pnl{fill:var(--pnl)}${P} .ptx{fill:var(--ptx);font:700 16px/1 system-ui,sans-serif;text-anchor:middle}
${P} .lp{fill:var(--lamp0)}${P} .lp.on{fill:var(--lamp)}${P} .lh{fill:var(--halo);display:none}${P} .lh.on{display:inline}
${P} .bt{fill:var(--btn)}${P} .bte{fill:var(--btne)}${P} .dn .bt{fill:var(--btnd)}${P} .btx{fill:var(--btx);font:700 18px/1 system-ui,sans-serif;text-anchor:middle}
${P} .mgbg{fill:var(--fl-t)}${P} .mgr{fill:none;stroke:var(--ink-2);stroke-width:1.6}${P} .ld{stroke:var(--ink-2);stroke-width:1.2}
${P} .hit:focus-visible{outline:none}${P} .hit:focus-visible>*{stroke:none}${P} .hit:focus-visible .bt{stroke:var(--focus,#2a64b0);stroke-width:2.2;vector-effect:non-scaling-stroke}`;

/* 部屋の隅（奥の 2 枚の壁と床） */
const WX = -0.62,
  WY = -0.75;
function room(): string {
  let s = '<rect class="fl ft" width="480" height="300"/>';
  for (let k = -8; k <= 8; k++) s += seg('jt', pt(WX, WY + k * 0.12 + 0.06, 0), pt(WX + 3, WY + k * 0.12 + 0.06, 0));
  /* 左奥の壁（Y = WY）と右奥の壁（X = WX） */
  s += qY('wl fy', WY, WX, WX + 3, 0, 2) + qX('wl fx', WX, WY, WY + 3, 0, 2);
  s += qY('bb fy', WY, WX, WX + 3, 0, 0.07) + qX('bb fx', WX, WY, WY + 3, 0, 0.07);
  s += top('bb ft', WX, WY, WX + 3, WY + 0.012, 0.07) + top('bb ft', WX, WY, WX + 0.012, WY + 3, 0.07);
  /* 右奥の壁のコンセントと電源コード（ベースの後ろから床を這って壁へ） */
  const oy = 0.48,
    oz = 0.3;
  const sock = mX(WX, WY + oy, oz);
  s += `<g transform="${sock}"><rect class="sock" x="0" y="0" width="0.07" height="0.11" rx="0.006"/><rect class="sockh" x="0.024" y="0.03" width="0.005" height="0.016"/><rect class="sockh" x="0.041" y="0.03" width="0.005" height="0.016"/><rect class="sockh" x="0.024" y="0.07" width="0.005" height="0.016"/><rect class="sockh" x="0.041" y="0.07" width="0.005" height="0.016"/></g>`;
  const yc = WY + oy + 0.035;
  const c0 = L(0, -0.165, 0.01),
    c1 = pt(-0.3, -0.12, 0.004),
    c2 = pt(WX + 0.03, yc + 0.04, 0.004),
    c3 = pt(WX + 0.012, yc, 0.08),
    c4 = pt(WX + 0.012, yc, oz - 0.058);
  s += `<path class="cord" d="M${f1(c0[0])} ${f1(c0[1])}Q${f1(c1[0])} ${f1(c1[1])} ${f1((c1[0] + c2[0]) / 2)} ${f1((c1[1] + c2[1]) / 2)}Q${f1(c2[0])} ${f1(c2[1])} ${f1(c3[0])} ${f1(c3[1])}L${f1(c4[0])} ${f1(c4[1])}"/>`;
  /* 差し込んだプラグ（上の口） */
  s += `<g transform="${sock}"><rect class="plug" x="0.014" y="0.018" width="0.042" height="0.042" rx="0.006"/></g>`;
  return s;
}

/* 操作部: ベースの前に載る斜めの台。上の面に風量のランプ（弱・中・強）と 2 つのボタン（切・風量） */
const PN = { a0: -0.075, a1: 0.075, b0: 0.035, b1: 0.15, zb: 0.1, zf: 0.07, zs: 0.05 };
const SL = Math.hypot(PN.b1 - PN.b0, PN.zb - PN.zf);
function panelM(): string {
  const o = L(PN.a0, PN.b0, PN.zb),
    e = L(PN.a0, PN.b1, PN.zf);
  const vv = [(e[0] - o[0]) / SL, (e[1] - o[1]) / SL];
  return `matrix(${f3(vR[0])} ${f3(vR[1])} ${f3(vv[0])} ${f3(vv[1])} ${f1(o[0])} ${f1(o[1])})`;
}
const W = PN.a1 - PN.a0;
const BTN: readonly (readonly [string, string, number])[] = [
  ['off', '切', 0.04],
  ['spd', '風量', 0.11],
];
/* 操作部の面の絵は mm 単位（文字を小さな font-size で描かないため）。live は押せるもの（拡大の丸の中） */
function panelFace(live: boolean): string {
  const w = W * 1000;
  let s = `<g transform="scale(0.001)"><rect class="pnl" x="8" y="6" width="${w - 16}" height="50" rx="6"/>`;
  ['弱', '中', '強'].forEach((t, i) => {
    const u = 35 + i * 40;
    s += `<circle class="lh" data-lv="${i}" cx="${u}" cy="19" r="8.5"/><circle class="lp" data-lv="${i}" cx="${u}" cy="19" r="5.5"/><text class="ptx" x="${u}" y="48">${t}</text>`;
  });
  for (const [ev, t, u0] of BTN) {
    const u = u0 * 1000;
    const g = `<g data-b="${ev}"><rect class="bte" x="${u - 27}" y="67" width="54" height="40" rx="8"/><rect class="bt" x="${u - 27}" y="63" width="54" height="36" rx="8"/><text class="btx" x="${u}" y="88">${t}</text></g>`;
    s += `<g class="hit" data-ev="${ev}"${live ? ` role="button" tabindex="0" aria-label="${t}"` : ''}>${g}</g>`;
  }
  return `${s}</g>`;
}
function panel(live: boolean): string {
  const { a0, a1, b0, b1, zb, zf, zs } = PN;
  let s = pa('bo fx', [L(a0, b0, zs), L(a0, b1, zs), L(a0, b1, zf), L(a0, b0, zb)]);
  s += pa('bo fy', [L(a0, b1, zs), L(a1, b1, zs), L(a1, b1, zf), L(a0, b1, zf)]);
  s += pa('bo ft', [L(a0, b0, zb), L(a1, b0, zb), L(a1, b1, zf), L(a0, b1, zf)]);
  s += `<g transform="${panelM()}">${panelFace(live)}</g>`;
  return s;
}

/* 頭（モーター・ガード・羽根）。中心の高さ ZC、ガードの半径 RG。BR・BB・BF は後ろのガード・羽根・前のガードの縁の奥行き */
const ZC = 0.76,
  RG = 0.2;
const BR = 0.075,
  BB = 0.1,
  BF = 0.125;
/* 前のガードは中ほどが前へふくらむ */
const dome = (r: number): number => BF + 0.05 * (1 - (r / RG) ** 2);
const BLADE =
  'M0.028 -0.014C0.06 -0.05 0.125 -0.075 0.158 -0.04C0.176 -0.012 0.16 0.03 0.12 0.038C0.085 0.044 0.05 0.03 0.028 0.014Z';
function head(): string {
  let s = '';
  /* 支柱（2 段）とベース */
  s += cyl('bo', 0, 0, 0.17, 0, 0.045);
  s += cyl('pl', 0, 0, 0.019, 0.045, 0.42) + cyl('pl', 0, 0, 0.013, 0.42, 0.66);
  s += cyl('bo', 0, 0, 0.026, 0.4, 0.43);
  /* 首とモーター */
  s += lbox('bo', -0.03, -0.05, 0.64, 0.03, 0.02, 0.7);
  const mot = [...ring(-0.11, ZC, 0.074, 32), ...ring(BR, ZC, 0.074, 32)];
  s += pa('bo fx', hull(mot));
  s += pa('bo ft', hull([...ring(-0.11, ZC + 0.01, 0.06, 24), ...ring(0.02, ZC + 0.03, 0.05, 24)]));
  /* 後ろのガード */
  s += `<g transform="${mF(0, BR + 0.01, ZC)}">`;
  for (const r of [0.19, 0.145, 0.1]) s += `<circle class="wr" r="${r}"/>`;
  for (let i = 0; i < 24; i++) {
    const t = (i / 24) * 2 * Math.PI;
    s += `<line class="wr" x1="${f3(0.075 * Math.cos(t))}" y1="${f3(0.075 * Math.sin(t))}" x2="${f3(0.19 * Math.cos(t))}" y2="${f3(0.19 * Math.sin(t))}"/>`;
  }
  s += '</g>';
  /* 羽根（5 枚）。回っている間は後ろに薄い色の残像を 2 組 */
  const set = (cls: string): string =>
    [0, 72, 144, 216, 288].map((a) => `<path class="${cls}" transform="rotate(${a})" d="${BLADE}"/>`).join('');
  s += `<g transform="${mF(0, BB, ZC)}"><g data-gh="0">${set('blg')}</g><g data-gh="1">${set('blg')}</g><g data-bl>${set('blade')}<circle class="bo ft" r="0.03"/><circle class="bo fx" r="0.017"/></g></g>`;
  /* 前のガード: 縁の輪、同心の線、放射の線、中心の飾り */
  for (const r of [0.155, 0.115, 0.078]) s += `<path class="wr" d="${dd(ring(dome(r), ZC, r, 56))}"/>`;
  for (let i = 0; i < 40; i++) {
    const t = (i / 40) * 2 * Math.PI;
    const ps = [0.2, 0.17, 0.13, 0.09, 0.05].map((r) => L(r * Math.cos(t), dome(r), ZC + r * Math.sin(t)));
    s += `<path class="wr" d="M${ps.map((p) => `${f1(p[0])} ${f1(p[1])}`).join('L')}"/>`;
  }
  s += `<path class="rim" d="${dd(ring(BF, ZC, RG, 64))}"/>`;
  s += `<path class="emb" d="${dd(ring(dome(0.04) + 0.004, ZC, 0.042, 32))}"/>`;
  return s;
}

/* 拡大の丸（操作部） */
const PC = L(0, (PN.b0 + PN.b1) / 2, (PN.zb + PN.zf) / 2);
const MG = { cx: 402, cy: 214, r: 68, k: 3.4 };
function mag(): string {
  const { cx, cy, r, k } = MG;
  const dx = PC[0] - cx,
    dy = PC[1] - cy,
    Ln = Math.hypot(dx, dy);
  const a: Pt = [cx + (dx / Ln) * r, cy + (dy / Ln) * r],
    b: Pt = [PC[0] - (dx / Ln) * 27, PC[1] - (dy / Ln) * 27];
  const inner = cyl('bo', 0, 0, 0.17, 0, 0.045) + cyl('pl', 0, 0, 0.019, 0.045, 0.42) + panel(true);
  return `<clipPath id="${ID}mag"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath>${seg('ld', a, b)}<ellipse class="mgr" cx="${f1(PC[0])}" cy="${f1(PC[1])}" rx="27" ry="18"/>
<circle class="mgbg" cx="${cx}" cy="${cy}" r="${r}"/><g clip-path="url(#${ID}mag)"><g transform="translate(${cx} ${cy}) scale(${k}) translate(${f1(-PC[0])} ${f1(-PC[1])})">${inner}</g></g><circle class="mgr" cx="${cx}" cy="${cy}" r="${r}"/>`;
}

const svg = (): string => `${room()}${head()}<g aria-hidden="true">${panel(false)}</g>${mag()}`;

/* ---------- 動き ---------- */
/** 回転の速さ [回/秒] */
const SPD: Record<string, number> = { off: 0, lo: 0.8, md: 1.5, hi: 2.3 };
const LV: Record<string, number> = { lo: 0, md: 1, hi: 2 };
/** 場面の動きの値（an.fan に持つ） */
interface FanState {
  T: number;
  /** 回転の速さ [回/秒] */
  v: number;
  /** 羽根の角度 [°] */
  a: number;
  /** 押したボタンと、その時刻 [s] */
  pb?: string;
  pt?: number;
}
interface Refs {
  bl: SVGGElement;
  gh: SVGGElement[];
  lp: SVGElement[];
  bt: SVGElement[];
  sig: string;
}
const cache = new WeakMap<SVGSVGElement, Refs>();
function bind(svg: SVGSVGElement): Refs {
  const Rf: Refs = {
    bl: q<SVGGElement>(svg, '[data-bl]'),
    gh: qa<SVGGElement>(svg, '[data-gh]'),
    lp: qa(svg, '[data-lv]'),
    bt: qa(svg, '[data-b]'),
    sig: '',
  };
  cache.set(svg, Rf);
  return Rf;
}
const st = (k: Kit): FanState => {
  if (!k.an.fan) k.an.fan = { T: 0, v: 0, a: 12 } satisfies FanState;
  return k.an.fan as FanState;
};

function frame(svg: SVGSVGElement, s: string, _now: number, k: Kit): void {
  const Wn = st(k);
  const Rf = cache.get(svg) ?? bind(svg);
  const dt = Math.min(60, k.dt || 16) / 1000;
  Wn.T += dt;
  /* 上がるときは速く、切では惰性でゆっくり止まる */
  const tg = SPD[s] ?? 0,
    v = Wn.v;
  Wn.v = v + (tg - v) * Math.min(1, dt / (tg < v ? (tg === 0 ? 0.9 : 0.5) : 0.35));
  if (Wn.v < 0.01 && tg === 0) Wn.v = 0;
  Wn.a = (Wn.a + Wn.v * 360 * dt) % 360;
  Rf.bl.setAttribute('transform', `rotate(${f1(Wn.a)})`);
  /* 残像: 速いほど後ろへ離れ、止まると羽根に重なって消える */
  Rf.gh.forEach((g, i) => {
    g.setAttribute('transform', `rotate(${f1(Wn.a - Wn.v * (i + 1) * 9)})`);
  });
  const lv = LV[s] ?? -1;
  const dn = Wn.T - (Wn.pt ?? -9) < 0.25 ? Wn.pb : '';
  const sig = `${lv}${dn}`;
  if (sig !== Rf.sig) {
    Rf.sig = sig;
    for (const l of Rf.lp) l.classList.toggle('on', Number(l.dataset.lv) === lv);
    for (const b of Rf.bt) b.classList.toggle('dn', b.dataset.b === dn);
  }
}

export const FAN_ART: Pick<Scene, 'svg' | 'css' | 'event' | 'frame'> = {
  svg,
  css: CSS,
  event(ev, _t, k) {
    const Wn = st(k);
    k.sfx.click();
    Wn.pb = ev;
    Wn.pt = Wn.T;
  },
  frame,
};
