/**
 * カメラのシャッターの絵: 机に置いたカメラで 32 cm 先の花を撮る（2026-11-29 の案 a、ユーザーの判断）。
 * 後ろ斜め上から見て（1 cm = 9 px）、シャッターボタンは拡大の丸（1 cm = 40 px）で見せる。
 * 単位は cm。X は左下へ、Y は右下へ、Z は上。レンズは −X（右上）へ向き、背面 +X に液晶、右手側 +Y にグリップがある
 */
import { f1, f3, isoAt, type Pt, palette, seg } from './iso';
import { type Kit, q, qa, type Scene } from './kit';

const P = '.sc-cam';
const ID = 'cam-';
type Iso = ReturnType<typeof isoAt>;
/* 点の集まりを囲む凸包（横に寝た円柱の外形を両端の円から描く） */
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
/* X に沿う円（中心 Y・Z、半径 r）の点 */
function ring(I: Iso, X: number, Y: number, Z: number, r: number): Pt[] {
  const a: Pt[] = [];
  for (let i = 0; i < 48; i++) {
    const t = (i / 48) * Math.PI * 2;
    a.push(I.pt(X, Y + r * Math.cos(t), Z + r * Math.sin(t)));
  }
  return a;
}
/* 横の円柱（X に沿う） */
const cylX = (I: Iso, cls: string, x0: number, x1: number, y: number, z: number, r: number): string =>
  I.pa(cls, hull([...ring(I, x0, y, z, r), ...ring(I, x1, y, z, r)]));

/* 色 */
const MAT: Record<string, readonly [string, string]> = {
  cb: ['#4b5157 #3a3f44 #2c3034', '#40454a #33373c #272a2e'],
  cr: ['#3a3f44 #2c3035 #212528', '#2f3337 #24272b #1b1d20'],
  mt: ['#c9ced2 #a9afb4 #8c9298', '#8e9499 #767c81 #62676c'],
  bt: ['#d7dbde #b6bcc0 #989ea3', '#a3a9ad #8a9094 #73797d'],
  tb: ['#e4d2b4 #d3bd99 #bea67f', '#4a4036 #3f362d #342d26'],
  vs: ['#e9eef0 #ccd5d9 #b2bec4', '#58646a #4b565c #3f494e'],
};
const ONE: Record<string, readonly [string, string]> = {
  bg: ['#ece6db', '#1b1f22'],
  sh: ['#cdb894', '#2c251f'],
  lcd: ['#101315', '#050607'],
  sky: ['#bcd9ea', '#3c5a6d'],
  far: ['#8db07a', '#36553f'],
  grn: ['#6f9a58', '#2f5a37'],
  stem: ['#4f7d3f', '#3d6a33'],
  pet: ['#f28bb0', '#e27aa0'],
  pet2: ['#e06a96', '#c85f86'],
  cen: ['#f6c945', '#e0b43a'],
  afw: ['#ffffff', '#ffffff'],
  afg: ['#33d17a', '#3cf09a'],
  lamp0: ['#3b2b27', '#2a201d'],
  lamp: ['#ff5a2e', '#ff6c47'],
  gls: ['#26333b', '#1a2329'],
  gl2: ['#5b7280', '#3d4f5a'],
  mk: ['#e9e9e4', '#b8bcbe'],
  rd: ['#c8362c', '#b03028'],
  leaf: ['#5f9a4a', '#3d6e35'],
  wall: ['#efe9df', '#3a3f44'],
  soil: ['#6b4e36', '#3e2e21'],
  rib: ['#1b1e21', '#121416'],
};
const CSS = `${palette(P, MAT, ONE)}
${P} .bg{fill:var(--bg)}${P} .sh{fill:var(--sh)}${P} .lcd{fill:var(--lcd)}${P} .sky{fill:var(--sky)}${P} .far{fill:var(--far)}${P} .grn{fill:var(--grn)}
${P} .stem{stroke:var(--stem);stroke-width:.35;stroke-linecap:round;fill:none}${P} .pet{fill:var(--pet)}${P} .pet2{fill:var(--pet2)}${P} .cen{fill:var(--cen)}${P} .leaf{fill:var(--leaf)}
${P} .stemw{stroke:var(--stem);stroke-width:3;fill:none;stroke-linecap:round}${P} .afr{fill:none;stroke:var(--afw);stroke-width:2.2;stroke-linecap:square}${P} .afr.ok{stroke:var(--afg)}${P} .afd{fill:var(--afg)}
${P} .wall{fill:var(--wall)}${P} .tbl{fill:var(--tb-t)}${P} .vase{fill:var(--vs-x)}${P} .vase2{fill:var(--vs-y)}${P} .rib{stroke:var(--rib);stroke-width:1.1}${P} .lamp{fill:var(--lamp0)}${P} .lamp.on{fill:var(--lamp)}${P} .gls{fill:var(--gls)}${P} .gl2{fill:var(--gl2)}${P} .mkl{stroke:var(--mk);stroke-width:1}${P} .rdl{fill:var(--rd)}
${P} .mgbg{fill:var(--bg)}${P} .mgr{fill:none;stroke:var(--ink-2);stroke-width:1.6}${P} .ld{stroke:var(--ink-2);stroke-width:1.2}
${P} .hz0{fill:transparent}${P} .hit{cursor:pointer}${P} .hit:focus-visible{outline:none}${P} .hit:focus-visible .fr{stroke:var(--ink);stroke-width:2}${P} .fr{fill:none;stroke:none}${P} .soil{fill:var(--soil)}`;

/* カメラの寸法 [cm] */
const B = { x0: 0, x1: 3.6, y0: -6.5, y1: 6.5, z1: 7.6 };
const LZ = 3.8,
  LY = -1.2,
  LR = 3.1;
/** シャッターボタンの位置 */
const SB = { x: -0.5, y: 5.0 };
/** ボタンの台の上面の高さと、ボタンの高さ */
const BZ = B.z1 + 0.28,
  BT = 0.36;
const W = isoAt(150, 250, 9);
/* 液晶の絵（u 0〜8.6、v 0〜5.8 cm）: 32 cm 先の鉢植えの花。壁と机を背に、花は画面の 3 割ほど */
const LW = 8.6,
  LH = 5.8;
const FL = { u: 4.3, v: 2.5 };
function flower(): string {
  let s = `<rect class="wall" width="${LW}" height="${LH}"/><rect class="tbl" y="4.5" width="${LW}" height="1.3"/>`;
  s += `<path class="stem" d="M${FL.u} ${FL.v}V3.9"/><path class="leaf" d="M${FL.u} 3.55Q${FL.u - 0.75} 3.15 ${FL.u - 1.0} 3.55Q${FL.u - 0.45} 3.8 ${FL.u} 3.7Z"/><path class="leaf" d="M${FL.u} 3.45Q${FL.u + 0.7} 3.05 ${FL.u + 0.95} 3.4Q${FL.u + 0.45} 3.7 ${FL.u} 3.6Z"/>`;
  s += `<path class="vase" d="M${FL.u - 0.8} 3.85H${FL.u + 0.8}L${FL.u + 0.62} 4.95H${FL.u - 0.62}Z"/><path class="vase2" d="M${FL.u + 0.3} 3.85H${FL.u + 0.8}L${FL.u + 0.62} 4.95H${FL.u + 0.22}Z"/><rect class="soil" x="${FL.u - 0.8}" y="3.78" width="1.6" height="0.12"/>`;
  s += `<g transform="translate(${FL.u} ${FL.v}) scale(0.62)">`;
  for (let i = 0; i < 8; i++)
    s += `<ellipse class="${i % 2 ? 'pet2' : 'pet'}" rx="0.38" ry="0.95" transform="rotate(${i * 45}) translate(0 -0.78)"/>`;
  s += '<circle class="cen" r="0.42"/></g>';
  return s;
}
/* 写す花: レンズの先 32 cm の机の上の鉢植え。花の高さはレンズの軸に近い */
const VZ = { x: -32, y: LY };
function vase(): string {
  const { top, cyl, mX, pt } = W;
  let s = top('sh', VZ.x - 2.4, VZ.y - 1.9, VZ.x + 2.3, VZ.y + 3.0);
  s += cyl('vs', VZ.x, VZ.y, 2.2, 0, 3.4);
  const sc = pt(VZ.x, VZ.y, 3.4);
  s += `<ellipse class="soil" cx="${f1(sc[0])}" cy="${f1(sc[1])}" rx="${f1(1.9 * Math.sqrt(1.5) * W.s)}" ry="${f1(1.9 * Math.SQRT1_2 * W.s)}"/>`;
  const c = pt(VZ.x + 0.2, VZ.y, 7.0);
  s += `<path class="stemw" d="M${f1(sc[0])} ${f1(sc[1])}L${f1(c[0])} ${f1(c[1])}"/>`;
  s += `<g transform="${mX(VZ.x + 0.25, VZ.y, 5.0)}"><path class="leaf" d="M0 0Q-1.2 -0.9 -1.9 -0.2Q-1 0.4 0 0.2Z"/><path class="leaf" d="M0 -0.3Q1.1 -1.2 1.8 -0.6Q1 0.1 0 -0.1Z"/></g>`;
  s += `<g transform="${mX(VZ.x + 0.3, VZ.y, 7.0)}">`;
  for (let i = 0; i < 8; i++)
    s += `<ellipse class="${i % 2 ? 'pet2' : 'pet'}" rx="0.6" ry="1.35" transform="rotate(${i * 45 + 8}) translate(0 -1.1)"/>`;
  s += '<circle class="cen" r="0.62"/></g>';
  return s;
}
/* カメラ（I は投影。本体と拡大の丸で同じものを描く）。lcd は液晶を描くか、k はボタンの高さの倍率 */
function camera(I: Iso, lcd: boolean, k = 1): string {
  const { top, box, mX, cyl, pt, pa } = I;
  let s = '';
  s += top('sh', -1.9, -6.7, 4.0, 6.9);
  /* レンズ: 奥（前の端）から手前へ。先の筒・ピントリング（溝）・銀の帯・根元の筒 */
  s += cylX(I, 'cr fy', -7.4, -6.9, LY, LZ, LR);
  s += cylX(I, 'cr fx', -6.9, -5.1, LY, LZ, LR + 0.1);
  for (let a = -35; a <= 125; a += 12) {
    const c = Math.cos((a * Math.PI) / 180) * (LR + 0.1),
      d = Math.sin((a * Math.PI) / 180) * (LR + 0.1);
    s += seg('rib', pt(-6.85, LY + c, LZ + d), pt(-5.15, LY + c, LZ + d));
  }
  s += cylX(I, 'cr fy', -5.1, -4.8, LY, LZ, LR);
  s += cylX(I, 'mt fy', -4.8, -4.4, LY, LZ, LR + 0.04);
  s += cylX(I, 'cr fy', -4.4, 0, LY, LZ, LR);
  s += box('cb', B.x0, B.y0, 0, B.x1, B.y1, B.z1);
  s += box('cb', -1.7, 3.7, 0, 0, B.y1, B.z1);
  s += pa('cb fy', [pt(0.4, 2.3, B.z1), pt(B.x1, 2.3, B.z1), pt(B.x1, 2.3, 9.9), pt(1.4, 2.3, 9.9)]);
  s += pa('cb ft', [pt(1.4, -2.3, 9.9), pt(B.x1, -2.3, 9.9), pt(B.x1, 2.3, 9.9), pt(1.4, 2.3, 9.9)]);
  s += pa('cb fx', [pt(B.x1, -2.3, B.z1), pt(B.x1, 2.3, B.z1), pt(B.x1, 2.3, 9.9), pt(B.x1, -2.3, 9.9)]);
  s += box('cr', B.x1, -1.7, 7.8, B.x1 + 0.9, 1.7, 9.6);
  s += `<g transform="${mX(B.x1 + 0.9, -1.7, 9.6)}"><rect class="gls" x="0.5" y="0.35" width="2.4" height="1.1" rx="0.2"/></g>`;
  s += cyl('mt', 2.0, 4.2, 1.15, B.z1, B.z1 + 0.75);
  s += cyl('mt', 1.9, -4.6, 0.95, B.z1, B.z1 + 0.6);
  if (lcd) {
    s += `<g transform="${mX(B.x1, B.y0, B.z1)}">`;
    s += `<rect class="lcd" x="0.35" y="0.9" width="${LW + 0.5}" height="${LH + 0.5}" rx="0.25"/>`;
    s += `<clipPath id="${ID}lc"><rect x="0.6" y="1.15" width="${LW}" height="${LH}"/></clipPath>`;
    s += `<g clip-path="url(#${ID}lc)"><g transform="translate(0.6 1.15)"><g data-img filter="url(#${ID}bl)">${flower()}</g>`;
    s += `<path class="afr" data-af vector-effect="non-scaling-stroke" d="M${FL.u - 0.75} ${FL.v - 0.45}V${FL.v - 0.75}H${FL.u - 0.45}M${FL.u + 0.45} ${FL.v - 0.75}H${FL.u + 0.75}V${FL.v - 0.45}M${FL.u + 0.75} ${FL.v + 0.45}V${FL.v + 0.75}H${FL.u + 0.45}M${FL.u - 0.45} ${FL.v + 0.75}H${FL.u - 0.75}V${FL.v + 0.45}"/>`;
    s += `<circle class="afd" data-ok cx="0.5" cy="${LH - 0.45}" r="0.24"/>`;
    s += `<rect class="lcd" data-bo width="${LW}" height="${LH}"/></g></g>`;
    s += '<circle class="cr fx" cx="11.0" cy="4.1" r="1.05"/><circle class="cb ft" cx="11.0" cy="4.1" r="0.42"/>';
    for (const v of [1.6, 6.3]) s += `<circle class="cr fx" cx="11.0" cy="${v}" r="0.42"/>`;
    s += '<rect class="lamp" data-lamp x="11.9" y="6.6" width="0.45" height="0.3" rx="0.08"/></g>';
  }
  /* シャッターボタン（グリップの上。電源の輪の中で上下に動く）。本体の絵では高さと沈みを 2 倍にして見せる */
  s += `${cyl('mt', SB.x, SB.y, 0.95, B.z1, BZ)}<g data-bt>${cyl('bt', SB.x, SB.y, 0.6, BZ, BZ + BT * k)}</g>`;
  return s;
}

/* 拡大の丸: シャッターボタンが丸の中央に来る（1 cm = 40 px） */
const MG = { cx: 404, cy: 226, r: 66 };
const MS = 40;
const M = (() => {
  const cx = MS * Math.cos(Math.PI / 6),
    cy = MS / 2;
  const tx = MG.cx,
    ty = MG.cy + 6;
  return isoAt(tx + (SB.x - SB.y) * cx, ty - (SB.x + SB.y) * cy + (BZ + BT) * MS, MS);
})();
/** ボタンの沈み [cm]: 待機 0、半押し 0.14、押し込み 0.3 */
const DEPTH: Record<string, number> = { id: 0, af: 0.14, ok: 0.14, sh: 0.3 };
function mag(): string {
  const { cx, cy, r } = MG;
  const D = W.pt(SB.x, SB.y, BZ + 0.4);
  const dx = D[0] - cx,
    dy = D[1] - cy,
    L = Math.hypot(dx, dy);
  const a: Pt = [cx + (dx / L) * r, cy + (dy / L) * r],
    b: Pt = [D[0] - (dx / L) * 9, D[1] - (dy / L) * 9];
  return (
    `<clipPath id="${ID}mag"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath>${seg('ld', a, b)}<circle class="mgr" cx="${f1(D[0])}" cy="${f1(D[1])}" r="9"/>` +
    `<g clip-path="url(#${ID}mag)"><g class="hit" data-ev="rel" role="button" tabindex="0" aria-label="離す"><circle class="mgbg" cx="${cx}" cy="${cy}" r="${r}"/>${M.top('tb ft', -60, -60, 60, 60)}${camera(M, false)}</g></g><circle class="mgr" cx="${cx}" cy="${cy}" r="${r}"/>`
  );
}
/* 押せる所: ボタン（本体と丸の中）は 1 段深く押す（待機なら半押し、ほかは押し込む）。丸の中のボタンの外は離す */
function btnHit(): string {
  const p = W.pt(SB.x, SB.y, BZ + 0.2),
    c = M.pt(SB.x, SB.y, BZ + 0.2);
  return `<g class="hit" data-ev="half" data-sb role="button" tabindex="0" aria-label="半押し"><circle class="hz0" cx="${f1(p[0])}" cy="${f1(p[1])}" r="8"/><circle class="hz0" cx="${f1(c[0])}" cy="${f1(c[1] + 6)}" r="30"/><circle class="fr" cx="${f1(c[0])}" cy="${f1(c[1] + 6)}" r="30"/></g>`;
}

const svg = (): string =>
  `<defs><filter id="${ID}bl" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur data-blur stdDeviation="0.3"/></filter></defs>` +
  `<rect class="bg" width="480" height="300"/>${W.top('tb ft', -80, -80, 80, 80)}${vase()}${camera(W, true, 2)}${mag()}${btnHit()}`;

/* ---------- 動き ---------- */
/** 場面の動きの値（an.cam に持つ）。d はボタンの沈み [cm] */
interface CamState {
  d: number;
}
interface Refs {
  blur: Element;
  af: Element;
  ok: Element;
  bo: Element;
  lamp: Element;
  bt: SVGGElement[];
  sb: SVGGElement;
  /** 最後に書いた属性（変わったときだけ書く） */
  last: Record<string, string>;
}
const cache = new WeakMap<SVGSVGElement, Refs>();
function bind(svg: SVGSVGElement): Refs {
  const R: Refs = {
    blur: q(svg, '[data-blur]'),
    af: q(svg, '[data-af]'),
    ok: q(svg, '[data-ok]'),
    bo: q(svg, '[data-bo]'),
    lamp: q(svg, '[data-lamp]'),
    bt: qa<SVGGElement>(svg, '[data-bt]'),
    sb: q<SVGGElement>(svg, '[data-sb]'),
    last: {},
  };
  cache.set(svg, R);
  return R;
}
/* v は「属性の名前|値」 */
function set(R: Refs, el: Element, k: string, v: string): void {
  if (R.last[k] !== v) {
    R.last[k] = v;
    const [n, x] = v.split('|');
    el.setAttribute(n, x);
  }
}
const st = (k: Kit): CamState => {
  if (!k.an.cam) k.an.cam = { d: 0 } satisfies CamState;
  return k.an.cam as CamState;
};

function frame(svg: SVGSVGElement, s: string, now: number, k: Kit): void {
  const R = cache.get(svg) ?? bind(svg);
  const V = st(k);
  const t = now - k.t0;
  /* ぼけ [cm]: 待機は大きくぼけ、ピント合わせで 0.8 秒かけて揺れながら合う */
  const B0 = 0.32;
  const bl = s === 'id' ? B0 : s === 'af' ? B0 * Math.max(0, 1 - t / 760) * (0.75 + 0.25 * Math.cos(t / 70)) : 0;
  set(R, R.blur, 'b', `stdDeviation|${bl < 0.01 ? 0 : f3(bl)}`);
  /* ピントの枠: 合わせる間は白で点滅、合ったら緑 */
  const afOn = s === 'ok' || (s === 'af' && Math.floor(t / 130) % 2 === 0) || (s === 'sh' && t > 160);
  set(R, R.af, 'a', `display|${afOn ? 'inline' : 'none'}`);
  set(R, R.af, 'c', `class|afr${s === 'ok' || s === 'sh' ? ' ok' : ''}`);
  set(R, R.ok, 'o', `display|${s === 'ok' || (s === 'sh' && t > 160) ? 'inline' : 'none'}`);
  /* 撮影: 画面が一瞬暗くなり、アクセスランプが点く */
  set(R, R.bo, 'k', `display|${s === 'sh' && t < 160 ? 'inline' : 'none'}`);
  set(R, R.lamp, 'l', `class|lamp${s === 'sh' ? ' on' : ''}`);
  /* ボタンの沈み */
  const dt = k.dt || 16;
  const goal = DEPTH[s] ?? 0;
  V.d += (goal - V.d) * Math.min(1, dt / 45);
  const key = f3(V.d);
  if (R.last.fk !== key) {
    R.last.fk = key;
    R.bt[0].setAttribute('transform', `translate(0 ${f1(2 * V.d * W.s)})`);
    R.bt[1].setAttribute('transform', `translate(0 ${f1(V.d * M.s)})`);
  }
  /* ボタンを押すと 1 段深く（待機は半押し、ほかは押し込む）。ページは押した時点の data-ev で入力を出す */
  const ev = s === 'id' ? 'half' : 'full';
  if (R.sb.dataset.ev !== ev) {
    R.sb.dataset.ev = ev;
    R.sb.setAttribute('aria-label', ev === 'half' ? '半押し' : '押し込む');
  }
}

export const CAM_ART: Pick<Scene, 'svg' | 'css' | 'enter' | 'frame'> = {
  svg,
  css: CSS,
  enter(s, _t, k) {
    if (s === 'ok') k.sfx.pipi();
    if (s === 'sh') k.sfx.shutter();
  },
  frame,
};
