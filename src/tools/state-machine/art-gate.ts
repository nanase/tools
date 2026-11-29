/**
 * 駅の改札の絵: コンコースから見た改札の列（2026-11-28 の案 a、ユーザーの判断）。1 m = 40 px で並ぶ人ごと見せる。
 * 格子は X が左下へ（通路に沿う。入口は +X 側）、Y が右下へ、Z が上
 */
import { f1, f3, isoAt, type Pt, palette, seg } from './iso';
import { type Kit, q, qa, type Scene } from './kit';

const P = '.sc-gate';
const S = 40;
const { pt, dd, pa, top, qX, box, mW } = isoAt(228, 119, S);

const MAT: Record<string, readonly [string, string]> = {
  cb: ['#eceae4 #d6d3cb #bdb9af', '#5c6168 #4e535a #41454b'],
  ct: ['#59636d #4a535c #3c444c', '#30363c #282d32 #212529'],
  rb: ['#3b434b #30373e #262c31', '#1f2327 #191c1f #131517'],
  fp: ['#e4813f #c9692b #a9561f', '#c06a33 #a65a2a #874921'],
  bd: ['#d9d4ca #c9c3b7 #b7b0a2', '#3a3e44 #33373c #2b2e33'],
  tm: ['#e9ecee #cfd4d8 #b4bac0', '#5b6168 #4d535a #40454b'],
};
const ONE: Record<string, readonly [string, string]> = {
  bg: ['#d9d6cf', '#24272a'],
  fl: ['#e3e0d8', '#34383c'],
  jt: ['#cfcbc1', '#2b2f33'],
  tc: ['#e8c136', '#8b7529'],
  tcd: ['#cda524', '#6f5d20'],
  ic: ['#2f74c0', '#2a5f9a'],
  icon: ['#8fd0ff', '#9fdcff'],
  icr: ['#e9f2fb', '#c9d8e8'],
  scr0: ['#1f3550', '#15253a'],
  scr1: ['#14a37f', '#1fc497'],
  scr2: ['#e0463a', '#f0564a'],
  ind: ['#1b1f22', '#0d0f10'],
  lg: ['#10c8a1', '#2ff0c4'],
  lr: ['#ff3b2f', '#ff5446'],
  wtx: ['#ffffff', '#ffffff'],
  tms: ['#2b4560', '#1d3044'],
  map: ['#f7f6f1', '#4a4f55'],
  m1: ['#d9574a', '#c4645a'],
  m2: ['#3f7fc4', '#5a8fca'],
  m3: ['#4f9a6b', '#5fa57b'],
  tmk: ['#5a636b', '#24282c'],
  sk: ['#efc6a0', '#b8957a'],
  hr: ['#3b2b22', '#1d1714'],
  pn: ['#3d4552', '#2a3039'],
  cd: ['#f6f6f2', '#d9dcd9'],
  s0: ['#d9574a', '#a84a40'],
  s1: ['#3f7fc4', '#35679e'],
  s2: ['#e3a53a', '#b08434'],
  s3: ['#4f9a6b', '#3e7a55'],
};
/* style.css の .sm-scn .hit:focus-visible>* は押せる部品の子に太い線を引き、拡大の丸の中の絵にまで線が継がれる。
   ここで消し、試作と同じ枠だけを残す */
const CSS = `${palette(P, MAT, ONE)}
${P} .bg{fill:var(--bg)}${P} .fl{fill:var(--fl)}${P} .jt{stroke:var(--jt);stroke-width:.8}${P} .tc{fill:var(--tc)}${P} .tcd{fill:var(--tcd)}
${P} .ic{fill:var(--ic)}${P} .icr{fill:none;stroke:var(--icr);stroke-width:.035}${P} .rd.on .ic{fill:var(--icon)}
${P} .scr,${P} .scrx{fill:var(--scr0)}${P} [data-st="g1"] .scr{fill:var(--scr1)}${P} [data-st="g2"] .scr{fill:var(--scr2)}
${P} .sm{display:none}${P} [data-st="g0"] .sm0,${P} [data-st="g1"] .sm1,${P} [data-st="g2"] .sm2{display:inline}
${P} .smk{fill:none;stroke:var(--wtx);stroke-width:.03;stroke-linecap:round;stroke-linejoin:round}${P} .smf{fill:var(--wtx)}
${P} .ind{fill:var(--ind)}${P} .iog{fill:none;stroke:var(--lg);stroke-width:.045;stroke-linecap:round;stroke-linejoin:round}${P} .ior{fill:none;stroke:var(--lr);stroke-width:.045;stroke-linecap:round}
${P} .tms{fill:var(--tms)}${P} .map{fill:var(--map)}${P} .ml1,${P} .ml2,${P} .ml3{fill:none;stroke-width:.05;stroke-linejoin:round}${P} .ml1{stroke:var(--m1)}${P} .ml2{stroke:var(--m2)}${P} .ml3{stroke:var(--m3)}${P} .tmk{fill:var(--tmk)}
${P} .pl{stroke:var(--pn);stroke-width:3;stroke-linecap:round}${P} .pa{stroke-width:2.4;stroke-linecap:round}${P} .ps{fill:var(--sk)}${P} .ph,${P} .phb{fill:var(--hr)}${P} .cd{fill:var(--cd)}
${P} .pp .phb{display:none}${P} .pp.bk .phb{display:inline}${P} .pp.bk .ph{display:none}
${[0, 1, 2, 3].map((i) => `${P} .pp.c${i} .pt{fill:var(--s${i})}${P} .pp.c${i} .pa{stroke:var(--s${i})}`).join('')}
${P} .mgbg{fill:var(--fl)}${P} .mgr{fill:none;stroke:var(--ink-2);stroke-width:1.6}${P} .ld{stroke:var(--ink-2);stroke-width:1.2}${P} .ldd{fill:var(--ink-2)}
${P} .hz{fill:transparent}${P} .hit:focus-visible{outline:none}${P} .hit:focus-visible>*{stroke:none}${P} .hit:focus-visible .hz{stroke:var(--ink);stroke-width:1.6;stroke-dasharray:4 3}${P} .hit:focus-visible .mgr{stroke:var(--ink);stroke-width:2.6}`;

/* 寸法 [m]: 筐体は X 0〜L、幅 W、高さ 1。通路の幅は 0.58 m、いちばん手前は車いすも通れる 0.9 m */
const L = 1.9,
  W = 0.32,
  H = 1.0;
const PW = [0.58, 0.58, 0.9];
const CAB: { y0: number; y1: number }[] = [];
{
  let y = 0;
  for (let k = 0; k < 4; k++) {
    CAB.push({ y0: y, y1: y + W });
    y += W + (PW[k] ?? 0);
  }
}
/* 動かす通路は 1 番（筐体 1 と 2 のあいだ）。読み取り部は通る人の右手側の筐体（2）の上 */
const AP = 1;
const PY0 = CAB[AP].y1,
  PY1 = CAB[AP + 1].y0,
  PYC = (PY0 + PY1) / 2;
/** 扉（フラップ）の位置 */
const FX = 0.42;
const RD = { x0: L - 0.36, x1: L - 0.05, z0: 1.15, z1: 1.04 };
const rdC = (k: number): Pt => pt((RD.x0 + RD.x1) / 2, (CAB[k].y0 + CAB[k].y1) / 2, 1.1);

/* 読み取り部（傾いた台）と案内表示。筐体 k の上の入口の端 */
function reader(k: number): string {
  const y0 = CAB[k].y0 + 0.03,
    y1 = CAB[k].y1 - 0.03;
  const { x0, x1, z0, z1 } = RD;
  let s = '';
  s += pa('rb fy', [pt(x1, y1, H), pt(x0, y1, H), pt(x0, y1, z0), pt(x1, y1, z1)]);
  s += qX('rb fx', x1, y0, y1, H, z1);
  s += pa('rb ft', [pt(x1, y0, z1), pt(x1, y1, z1), pt(x0, y1, z0), pt(x0, y0, z0)]);
  /* 斜面の上: u は +Y へ、v は斜面を下る向き（+X） */
  const len = Math.hypot(x1 - x0, z0 - z1);
  const tf = mW([x0, y0, z0], [0, 1, 0], [(x1 - x0) / len, 0, (z1 - z0) / len]);
  const w = y1 - y0;
  s += `<g class="rd" data-l="rd" transform="${tf}"><rect class="ic" x="0.025" y="0.03" width="${f3(w - 0.05)}" height="${f3(len - 0.06)}" rx="0.03"/><ellipse class="icr" cx="${f3(w / 2)}" cy="${f3(len / 2)}" rx="${f3(w * 0.3)}" ry="${f3(len * 0.3)}"/></g>`;
  /* 案内表示（読み取り部の先、筐体の上に少し立てた画面） */
  const dx0 = L - 0.78,
    dx1 = L - 0.44;
  s += box('rb', dx0, y0 + 0.02, H, dx1, y1 - 0.02, H + 0.05);
  const tf2 = mW([dx0, y0 + 0.02, H + 0.05], [0, 1, 0], [1, 0, 0]);
  const w2 = w - 0.04,
    h2 = dx1 - dx0;
  s += `<g transform="${tf2}"><rect class="${k === AP + 1 ? 'scr' : 'scrx'}" x="0.02" y="0.02" width="${f3(w2 - 0.04)}" height="${f3(h2 - 0.04)}" rx="0.015"/>`;
  if (k === AP + 1) {
    const cx = w2 / 2,
      cy = h2 / 2;
    s += `<g class="sm sm0"><rect class="icr" x="${f3(cx - 0.07)}" y="${f3(cy - 0.05)}" width="0.14" height="0.1" rx="0.015"/></g>`;
    s += `<g class="sm sm1"><circle class="smk" cx="${f3(cx)}" cy="${f3(cy)}" r="0.075"/></g>`;
    s += `<g class="sm sm2"><path class="smk" d="M${f3(cx - 0.085)} ${f3(cy)}H${f3(cx + 0.085)}M${f3(cx)} ${f3(cy - 0.085)}V${f3(cy + 0.085)}"/></g>`;
  }
  s += '</g>';
  return s;
}
/* 筐体 k。入口の端の面に通行表示（緑の矢印か赤の ×） */
function cabinet(k: number): string {
  const { y0, y1 } = CAB[k];
  let s = box('cb', 0, y0, 0, L, y1, H - 0.06) + box('ct', 0, y0, H - 0.06, L, y1, H);
  if (k > 0) {
    s += reader(k);
    const tf = mW([L, y0, H - 0.12], [0, 1, 0], [0, 0, -1]);
    const w = y1 - y0,
      ok = k !== 1;
    s += `<g transform="${tf}"><rect class="ind" x="${f3(w / 2 - 0.1)}" y="0.03" width="0.2" height="0.2" rx="0.02"/>`;
    s += ok
      ? `<path class="iog" d="M${f3(w / 2)} 0.2V0.07M${f3(w / 2 - 0.05)} 0.12L${f3(w / 2)} 0.07L${f3(w / 2 + 0.05)} 0.12"/>`
      : `<path class="ior" d="M${f3(w / 2 - 0.05)} 0.08L${f3(w / 2 + 0.05)} 0.18M${f3(w / 2 + 0.05)} 0.08L${f3(w / 2 - 0.05)} 0.18"/>`;
    s += '</g>';
  }
  return s;
}
/* 扉。筐体の内側から通路へ出る板（X が一定の面）。o は出ている割合 */
const FZ0 = 0.45,
  FZ1 = 0.92,
  FT = 0.035;
const flap = (side: number): string =>
  `<g data-fl="${side}"><path class="fp fy"/><path class="fp fx"/><path class="fp ft"/></g>`;
function flapD(side: number, o: number): string[] {
  const out = (PY1 - PY0) / 2 - 0.01;
  const ya = side ? PY1 - out * o : PY0,
    yb = side ? PY1 : PY0 + out * o;
  const x0 = FX - FT,
    x1 = FX + FT;
  return [
    dd([pt(x0, yb, FZ0), pt(x1, yb, FZ0), pt(x1, yb, FZ1), pt(x0, yb, FZ1)]),
    dd([pt(x1, ya, FZ0), pt(x1, yb, FZ0), pt(x1, yb, FZ1 - 0.02), pt(x1, ya, FZ1)]),
    dd([pt(x0, ya, FZ1), pt(x1, ya, FZ1), pt(x1, yb, FZ1), pt(x0, yb, FZ1)]),
  ];
}

function ground(): string {
  let s = `<rect class="bg" width="480" height="300"/>${top('fl', -30, -2, 30, 30)}`;
  for (let x = -14; x <= 16; x += 1) s += seg('jt', pt(x, -2), pt(x, 16));
  for (let y = -2; y <= 16; y += 1) s += seg('jt', pt(-14, y), pt(16, y));
  /* 奥の壁と、改札の上の案内の板 */
  s += box('bd', -30, -9, 0, 30, -0.25, 3.2);
  /* 券売機の上の運賃表（路線図） */
  s += `<g transform="${mW([6.05, -0.25, 2.75], [-1, 0, 0], [0, 0, -1])}"><rect class="map" width="2.7" height="0.85"/><path class="ml1" d="M0.2 0.3H1.2L1.5 0.55H2.5"/><path class="ml2" d="M0.3 0.65H1.1L1.4 0.25H2.45"/><path class="ml3" d="M0.9 0.12V0.75"/></g>`;
  /* 券売機（壁ぎわ、入口の側） */
  for (let i = 0; i < 3; i++) {
    const x0 = 3.5 + i * 0.85,
      x1 = x0 + 0.78;
    s += box('tm', x0, -0.25, 0, x1, 0.3, 1.62);
    s += `<g transform="${mW([x1, 0.3, 1.62], [-1, 0, 0], [0, 0, -1])}"><rect class="tms" x="0.08" y="0.12" width="0.62" height="0.48" rx="0.03"/><rect class="tmk" x="0.1" y="0.72" width="0.24" height="0.06"/><rect class="tmk" x="0.44" y="0.72" width="0.24" height="0.06"/></g>`;
  }
  /* 点字ブロック（いちばん広い通路へ導く） */
  const ty = (CAB[2].y1 + CAB[3].y0) / 2;
  s += top('tc', L + 0.4, ty - 0.15, 14, ty + 0.15) + top('tc', -14, ty - 0.15, -0.4, ty + 0.15);
  for (let x = L + 0.6; x < 14; x += 0.3) s += top('tcd', x, ty - 0.11, x + 0.1, ty + 0.11);
  for (let x = -14; x < -0.5; x += 0.3) s += top('tcd', x, ty - 0.11, x + 0.1, ty + 0.11);
  return s;
}

/* 人（足もとを 0,0。身長は約 1.7 m）。絵は 1 m = 22 px で描き、S / 22 倍する */
const SC_P = S / 22;
const figure = (i: number): string =>
  `<g class="pp c${i % 4}" data-p="${i}" display="none"><line class="pl" data-k="l1"/><line class="pl" data-k="l2"/><line class="pa" data-k="a2"/><path class="pt" d="M-4 -28.6Q-4 -30.2 -2.4 -30.2H2.4Q4 -30.2 4 -28.6V-15H-4Z"/><line class="pa" data-k="a1"/><rect class="cd" data-k="cd" width="3.6" height="2.6" rx=".4"/><circle class="ps" cy="-33.6" r="3.7"/><path class="ph" d="M-3.9 -33.4A3.9 3.9 0 0 1 3.9 -33.4Q0 -35.4 -3.9 -33.4Z"/><circle class="phb" cy="-33.8" r="3.8"/></g>`;
const NP = 6;

/* 拡大の丸（読み取り部と案内表示） */
const MG = { cx: 416, cy: 238, r: 50, k: 3.4 };
const MC = pt(L - 0.55, (CAB[AP + 1].y0 + CAB[AP + 1].y1) / 2, 1.05);
function mag(): string {
  const { cx, cy, r, k } = MG;
  const dx = MC[0] - cx,
    dy = MC[1] - cy,
    Ld = Math.hypot(dx, dy);
  const a: Pt = [cx + (dx / Ld) * r, cy + (dy / Ld) * r],
    b: Pt = [MC[0] - (dx / Ld) * 9, MC[1] - (dy / Ld) * 9];
  const inner = top('fl', -2, 0, 5, 6) + cabinet(AP + 1);
  return `<clipPath id="gate-mag"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath>${seg('ld', a, b)}<circle class="ldd" cx="${f1(b[0])}" cy="${f1(b[1])}" r="2"/>
<g class="hit" data-ev="touch" role="button" tabindex="0" aria-label="タッチ"><circle class="mgbg" cx="${cx}" cy="${cy}" r="${r}"/><g clip-path="url(#gate-mag)"><g transform="translate(${cx} ${cy}) scale(${k}) translate(${f1(-MC[0])} ${f1(-MC[1])})">${inner}</g></g><circle class="mgr" cx="${cx}" cy="${cy}" r="${r}"/></g>`;
}
/* 押せる所: 通路（通る）、通路の手前の床（戻る）、読み取り部（タッチ） */
function hits(): string {
  const pass = dd([pt(L, PY0, 0), pt(L, PY1, 0), pt(-0.2, PY1, 0), pt(-0.2, PY1, H), pt(-0.2, PY0, H), pt(L, PY0, H)]);
  const back = dd([
    pt(L + 2.6, PY0 - 0.1, 0),
    pt(L + 2.6, PY1 + 0.1, 0),
    pt(L + 0.15, PY1 + 0.1, 0),
    pt(L + 0.15, PY0 - 0.1, 0),
  ]);
  const c = rdC(AP + 1);
  return `<g class="hit" data-ev="pass" role="button" tabindex="0" aria-label="通る"><path class="hz" d="${pass}"/></g><g class="hit" data-ev="back" role="button" tabindex="0" aria-label="戻る"><path class="hz" d="${back}"/></g><g class="hit" data-ev="touch" aria-hidden="true"><ellipse class="hz" cx="${f1(c[0])}" cy="${f1(c[1])}" rx="12" ry="9"/></g>`;
}

function svg(): string {
  let dyn = '';
  for (let k = 0; k < CAB.length; k++) dyn += `<g data-cab="${k}">${cabinet(k)}</g>`;
  dyn += flap(0) + flap(1);
  for (let i = 0; i < NP; i++) dyn += figure(i);
  return `<g data-st="g0">${ground()}<g data-dyn>${dyn}</g>${hits()}${mag()}</g>`;
}

/* ---------- 動き ---------- */
/** 並ぶ位置 [m] */
const XQ = [L + 0.5, L + 1.3, L + 2.1];
/** 現れる位置（画面の外） */
const XS = 9.5;
/** 人の動き: 並ぶ（q）・扉の手前まで入って止まる（in）・後ずさりで戻る（out）・通り抜ける（go） */
type Mode = 'q' | 'in' | 'out' | 'go';
interface Ped {
  slot: number;
  x: number;
  y: number;
  m: Mode;
  ph: number;
  col: number;
  mv?: boolean;
  gone?: boolean;
}
/** 場面の動きの値（an.gate に持つ） */
interface GateState {
  T: number;
  pc: number;
  P: Ped[];
  /** 扉の出ている割合 */
  fo: number;
  touch: number;
  flash: number;
}
interface PedRefs {
  g: SVGGElement;
  l1: SVGLineElement;
  l2: SVGLineElement;
  a1: SVGLineElement;
  a2: SVGLineElement;
  cd: SVGRectElement;
  st: string;
}
interface Refs {
  root: SVGGElement;
  dyn: SVGGElement;
  cabs: SVGGElement[];
  fl: SVGPathElement[][];
  flg: SVGGElement[];
  pp: PedRefs[];
  rd: Element[];
  order: string;
  fo: number;
  fl0: boolean | null;
}
const cache = new WeakMap<SVGSVGElement, Refs>();
function bind(svg: SVGSVGElement): Refs {
  const R: Refs = {
    root: q<SVGGElement>(svg, '[data-st]'),
    dyn: q<SVGGElement>(svg, '[data-dyn]'),
    cabs: qa<SVGGElement>(svg, '[data-cab]'),
    fl: [0, 1].map((i) => qa<SVGPathElement>(svg, `[data-fl="${i}"] path`)),
    flg: [0, 1].map((i) => q<SVGGElement>(svg, `[data-fl="${i}"]`)),
    pp: qa<SVGGElement>(svg, '.pp').map((g) => ({
      g,
      l1: q<SVGLineElement>(g, '[data-k=l1]'),
      l2: q<SVGLineElement>(g, '[data-k=l2]'),
      a1: q<SVGLineElement>(g, '[data-k=a1]'),
      a2: q<SVGLineElement>(g, '[data-k=a2]'),
      cd: q<SVGRectElement>(g, '[data-k=cd]'),
      st: '',
    })),
    rd: qa(svg, '[data-l="rd"]'),
    order: '',
    fo: -1,
    fl0: null,
  };
  cache.set(svg, R);
  return R;
}
function spawn(W: GateState, x: number): void {
  const used = new Set(W.P.map((p) => p.slot));
  let slot = 0;
  while (used.has(slot)) slot++;
  if (slot >= NP) return;
  W.P.push({ slot, x, y: PYC + ((W.pc % 3) - 1) * 0.04, m: 'q', ph: 0, col: W.pc++ % 4 });
}
function init(): GateState {
  const W: GateState = { T: 0, pc: 0, P: [], fo: 0, touch: -99, flash: -99 };
  for (const x of XQ) spawn(W, x);
  return W;
}
const st = (k: Kit): GateState => {
  if (!k.an.gate) k.an.gate = init();
  return k.an.gate as GateState;
};
const front = (W: GateState): Ped | undefined => W.P.find((p) => p.m !== 'go');
interface Item {
  el: SVGGElement;
  k: string;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}
/* 奥行きの比べ方（重ならない向きでは位置、重なる向きでは中心の和） */
function cmp(a: Item, b: Item): number {
  const ox = a.x0 < b.x1 && b.x0 < a.x1,
    oy = a.y0 < b.y1 && b.y0 < a.y1;
  if (oy && !ox) return a.x0 - b.x0;
  if (ox && !oy) return a.y0 - b.y0;
  return a.x0 + a.x1 + a.y0 + a.y1 - (b.x0 + b.x1 + b.y0 + b.y1);
}

function frame(svg: SVGSVGElement, s: string, _now: number, k: Kit): void {
  const W = st(k);
  const R = cache.get(svg) ?? bind(svg);
  const dt = Math.min(60, k.dt || 16) / 1000;
  W.T += dt;
  if (R.root.dataset.st !== s) R.root.dataset.st = s;
  /* 読み取り部はタッチした直後だけ明るく */
  const fl = W.T - W.flash > 0.1 && W.T - W.flash < 0.5;
  if (R.fl0 !== fl) {
    R.fl0 = fl;
    for (const e of R.rd) e.classList.toggle('on', fl);
  }
  /* 扉: 通行止めで 0.3 秒で閉じ、ほかは開いたまま */
  const ft = s === 'g2' ? 1 : 0;
  W.fo += Math.sign(ft - W.fo) * Math.min(Math.abs(ft - W.fo), dt / 0.3);
  if (R.fo !== W.fo) {
    R.fo = W.fo;
    for (const i of [0, 1]) {
      const ds = flapD(i, W.fo);
      R.fl[i].forEach((p, j) => {
        p.setAttribute('d', ds[j]);
      });
      R.flg[i].setAttribute('display', W.fo < 0.02 ? 'none' : 'inline');
    }
  }
  /* 人 */
  let rank = 0;
  for (const p of W.P) {
    let tx: number,
      sp = 1.3,
      back = false;
    if (p.m === 'go') {
      tx = -7;
      sp = 1.35;
    } else {
      if (p.m === 'in') {
        tx = FX + 0.85;
        sp = 1.1;
      } else if (p.m === 'out') {
        tx = XQ[0];
        sp = 0.75;
        back = true;
      } else tx = XQ[Math.min(rank, XQ.length - 1)] + Math.max(0, rank - 2) * 0.8;
      rank++;
    }
    const d = tx - p.x;
    const stp = Math.min(Math.abs(d), sp * dt);
    p.x += Math.sign(d) * stp;
    if (p.m === 'out' && Math.abs(tx - p.x) < 0.01) p.m = 'q';
    p.ph += (stp / 1.25) * Math.PI * 2 * (back ? -1 : 1);
    p.mv = stp > 1e-4;
    if (p.m === 'go' && p.x < -6.5) p.gone = true;
  }
  W.P = W.P.filter((p) => !p.gone);
  if (W.P.filter((p) => p.m !== 'go').length < 3) spawn(W, XS);
  /* 描く */
  const items: Item[] = [];
  const used = new Set<number>();
  const fr = front(W);
  for (const p of W.P) {
    const V = R.pp[p.slot];
    used.add(p.slot);
    const g = V.g;
    const [px, py] = pt(p.x, p.y);
    g.setAttribute('transform', `translate(${f1(px)} ${f1(py)}) scale(${SC_P})`);
    const cls = `pp c${p.col} bk`;
    if (V.st !== cls) {
      V.st = cls;
      g.setAttribute('class', cls);
    }
    if (g.getAttribute('display')) g.removeAttribute('display');
    const sw = p.mv ? 3.0 * Math.sin(p.ph) : 0;
    /* 進む向き（−X）は画面の右上。足の振りもその向き */
    const ux = 0.866,
      uy = -0.5;
    const fx = ux * sw,
      fy = uy * sw * 0.5;
    V.l1.setAttribute('x1', '-1.3');
    V.l1.setAttribute('y1', '-15.5');
    V.l1.setAttribute('x2', f1(-1.3 + fx));
    V.l1.setAttribute('y2', f1(-1.5 + fy));
    V.l2.setAttribute('x1', '1.3');
    V.l2.setAttribute('y1', '-15.5');
    V.l2.setAttribute('x2', f1(1.3 - fx));
    V.l2.setAttribute('y2', f1(-1.5 - fy));
    const hand: [number, number][] = [
      [-4.4 - fx * 0.5, -18.5 - fy * 0.5],
      [4.4 + fx * 0.5, -18.5 + fy * 0.5],
    ];
    /* タッチ: 右手（背中から見て右）を読み取り部へのばす */
    const pr = W.T - W.touch;
    if (p === fr && pr < 0.75) {
      const c = rdC(AP + 1);
      const vx = (c[0] - px) / SC_P - 3.6,
        vy = (c[1] - py) / SC_P + 28,
        vl = Math.hypot(vx, vy),
        e = pr < 0.12 ? pr / 0.12 : pr < 0.45 ? 1 : 1 - (pr - 0.45) / 0.3;
      const reach = Math.min(vl, 14);
      const hx = 3.6 + (vx / vl) * reach,
        hy = -28 + (vy / vl) * reach;
      hand[1] = [hand[1][0] + (hx - hand[1][0]) * e, hand[1][1] + (hy - hand[1][1]) * e];
    }
    V.a1.setAttribute('x1', '-3.6');
    V.a1.setAttribute('y1', '-28');
    V.a1.setAttribute('x2', f1(hand[0][0]));
    V.a1.setAttribute('y2', f1(hand[0][1]));
    V.a2.setAttribute('x1', '3.6');
    V.a2.setAttribute('y1', '-28');
    V.a2.setAttribute('x2', f1(hand[1][0]));
    V.a2.setAttribute('y2', f1(hand[1][1]));
    V.cd.setAttribute('x', f1(hand[1][0] - 1.4));
    V.cd.setAttribute('y', f1(hand[1][1] - 2.2));
    items.push({ el: g, k: `p${p.slot}`, x0: p.x - 0.2, x1: p.x + 0.2, y0: p.y - 0.2, y1: p.y + 0.2 });
  }
  for (let j = 0; j < NP; j++) if (!used.has(j)) R.pp[j].g.setAttribute('display', 'none');
  CAB.forEach((c, i) => {
    items.push({ el: R.cabs[i], k: `c${i}`, x0: 0, x1: L, y0: c.y0, y1: c.y1 });
  });
  const mid = (PY0 + PY1) / 2;
  items.push({ el: R.flg[0], k: 'f0', x0: FX - FT, x1: FX + FT, y0: PY0, y1: mid });
  items.push({ el: R.flg[1], k: 'f1', x0: FX - FT, x1: FX + FT, y0: mid, y1: PY1 });
  items.sort(cmp);
  const key = items.map((it) => it.k).join(',');
  if (key !== R.order) {
    R.order = key;
    for (const it of items) R.dyn.append(it.el);
  }
}

export const GATE_ART: Pick<Scene, 'svg' | 'css' | 'enter' | 'event' | 'frame'> = {
  svg,
  css: CSS,
  enter(s, _t, k) {
    st(k);
    if (s === 'g1') k.sfx.beep();
    if (s === 'g2') k.sfx.chime();
  },
  event(ev, t, k) {
    const W = st(k);
    const f = front(W);
    if (ev === 'touch') {
      if (f && f.m === 'q' && Math.abs(f.x - XQ[0]) < 0.2) W.touch = W.flash = W.T;
      else if (t) W.flash = W.T - 0.1;
    }
    if (!t || !f) return;
    if (ev === 'pass') f.m = t[2] === 'g2' ? 'in' : 'go';
    if (ev === 'back') f.m = 'out';
  },
  frame,
};
