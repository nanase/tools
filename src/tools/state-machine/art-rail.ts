/**
 * 踏切の絵: 踏切を通りごと斜め上から（2026-11-29 の案 a、ユーザーの判断）。1 m = 15 px。
 * 複線で、警報機と遮断機は 2 組、車は停止線で一時停止する。
 * 格子は X が左下へ（線路に沿う）、Y が右下へ（道路に沿う）、Z が上。
 * 左側通行なので +X へ進む電車は手前の線路（Y +1.9）、−X へ進む電車は奥の線路（Y −1.9）を通る。
 * +Y へ進む車は X < 0 の車線、−Y へ進む車は X > 0 の車線を通る
 */
import { parkMillerStep } from '../../lib/rng';
import { f1, f3, isoAt, type Pt, palette, seg, type Vec3 } from './iso';
import { type Kit, q, qa, type Scene } from './kit';

const P = '.sc-rail';
const S = 15;
const { cx: CX, cy: CY, pt, pa, top, qY, qX, box, mX, mY, cyl } = isoAt(236, 132, S);

/* 色。材質は 上・+X・+Y の 3 段（明るい / 暗い） */
const MAT: Record<string, readonly [string, string]> = {
  hg: ['#8fb86b #74a052 #5c8541', '#35513b #2b4531 #223728'],
  wl: ['#efe9dc #ddd5c4 #c8bfac', '#4a4d52 #404348 #36393d'],
  rf: ['#7d8a96 #66737f #55616c', '#3d4650 #343c45 #2b323a'],
  po: ['#c6cbce #a6acb0 #878d92', '#7a8085 #646a6f #4f5459'],
  hs: ['#7d848a #636a70 #4c5258', '#5d6369 #4b5156 #3a3f43'],
  bl: ['#aaa49a #948e85 #7f7970', '#4b4a47 #41403d #373634'],
  sl: ['#d1ccc2 #b8b2a7 #9d978c', '#67645f #59564f #4b4843'],
  rl: ['#a2a8ad #737a80 #5b6166', '#8f959a #6d7378 #555a5f'],
  tb: ['#e6e9eb #ccd1d5 #b3b9bf', '#aab0b5 #93999f #7c8288'],
  uf: ['#4b5055 #3c4145 #2f3337', '#2d3135 #24282b #1c1f22'],
  yl: ['#f4c530 #dcab19 #ba8e10', '#cca62f #b08e26 #8f731d'],
  bk: ['#3a3d41 #2e3134 #232528', '#202225 #191b1d #121315'],
  k0: ['#f7f7f4 #e2e2dd #c7c8c3', '#c9cbc8 #b1b3b0 #959794'],
  k1: ['#ea6c5e #d14e41 #ae3b31', '#bb574c #a1453a #83362d'],
  k2: ['#6196d6 #457bbb #346097', '#4d7aaf #3d6394 #304e77'],
  k3: ['#d5dade #b9bfc4 #9aa1a7', '#9ca2a7 #868c91 #6f757a'],
  k4: ['#73937e #5b7a64 #475f4f', '#577260 #476150 #394d40'],
};
const ONE: Record<string, readonly [string, string]> = {
  gr: ['#b9cd9a', '#1f2a24'],
  rd: ['#72777c', '#2f3337'],
  rd2: ['#80858a', '#383c40'],
  sh: ['#5d6267', '#222528'],
  mk: ['#f3f3ed', '#a6abae'],
  gl: ['#a9c8d7', '#2c3b46'],
  gl2: ['#33404a', '#151b20'],
  win: ['#9fbdcc', '#d9b966'],
  ts: ['#2f9a63', '#2a7d53'],
  ty: ['#26292c', '#0e1012'],
  hub: ['#8e9499', '#555b60'],
  tl: ['#b8372e', '#7c2a23'],
  hl: ['#fff4cf', '#fff2b0'],
  lr0: ['#4a2a28', '#2c1918'],
  lr: ['#ff3b2f', '#ff5446'],
  hr2: ['#ffcbc4', '#7a231c'],
  bp: ['#24272a', '#0f1112'],
};
const CSS = `${palette(P, MAT, ONE)}${Object.keys(ONE)
  .map((k) => `${P} .${k}{fill:var(--${k})}`)
  .join('')}
${P} .rlx{stroke:var(--rl-t);stroke-width:1.3}
${P} .armw{stroke:var(--yl-t);stroke-width:3;stroke-linecap:round}${P} .armk{stroke:var(--bk-t);stroke-width:3;stroke-dasharray:7.5 7.5}
${P} .lp .ln{fill:var(--lr0)}${P} .lp .halo{display:none}${P} .lp.on .ln{fill:var(--lr)}${P} .lp.on .halo{display:inline;fill:var(--hr2)}
${P} .mgbg{fill:var(--gr)}${P} .mgr{fill:none;stroke:var(--ink-2);stroke-width:1.6}${P} .ld{stroke:var(--ink-2);stroke-width:1.2}
${P} .hit{cursor:pointer}${P} .hit:focus-visible{outline:none}`;

/* 場面の寸法 [m]: 線路は Y −4.2〜4.2（バラスト）、線路の中心 Y ±1.9。道路は X −3〜3。停止線 Y ±6.6 */
const TY = [-1.9, 1.9];
const RW = 3;
function ground(x0 = -40, x1 = 40, y0 = -40, y1 = 40): string {
  let s = '<rect class="gr" x="-20" y="-20" width="520" height="340"/>';
  /* 道路 */
  s += top('rd', -RW, y0, RW, y1);
  /* バラストと枕木（道路の部分は除く） */
  for (const [a, b] of [
    [x0, -RW - 0.2],
    [RW + 0.2, x1],
  ]) {
    s += top('bl ft', a, -4.2, b, 4.2, 0.12) + qY('bl fy', 4.2, a, b, 0, 0.12);
    for (const yc of TY)
      for (let x = Math.ceil(a / 0.65) * 0.65; x < b - 0.2; x += 0.65)
        s += box('sl', x, yc - 1.0, 0.12, x + 0.22, yc + 1.0, 0.2);
  }
  /* 踏切の床（道路より少し明るい）と、レール */
  s += top('rd2', -RW, -4.2, RW, 4.2);
  for (const yc of TY)
    for (const d of [-0.53, 0.53]) {
      s += top('rl ft', x0, yc + d - 0.04, x1, yc + d + 0.04, 0.34);
      s += qY('rl fy', yc + d + 0.04, x0, -RW - 0.2, 0.2, 0.34) + qY('rl fy', yc + d + 0.04, RW + 0.2, x1, 0.2, 0.34);
    }
  /* 中央線と停止線 */
  s += top('mk', -0.07, y0, 0.07, -7.4) + top('mk', -0.07, 7.4, 0.07, y1);
  s += top('mk', -RW + 0.2, -7.1, -0.15, -6.65) + top('mk', 0.15, 6.65, RW - 0.2, 7.1);
  return s;
}
/* 家（切妻屋根。棟は X に沿う） */
function house(x0: number, y0: number, x1: number, y1: number, h: number, r: number): string {
  const yc = (y0 + y1) / 2;
  let s = box('wl', x0, y0, 0, x1, y1, h);
  s += `<g transform="${mY(x1, y1, h)}">`;
  for (let u = 0.8; u < x1 - x0 - 0.8; u += 2.6)
    s += `<rect class="win" x="${f3(u)}" y="${f3(-h + 0.9)}" width="1.3" height="1.1"/>`;
  s += '</g>';
  s += pa('wl fx', [pt(x1, y0, h), pt(x1, y1, h), pt(x1, yc, h + r)]);
  s += pa('rf ft', [
    pt(x0 - 0.3, y0 - 0.3, h - 0.1),
    pt(x1 + 0.3, y0 - 0.3, h - 0.1),
    pt(x1 + 0.3, yc, h + r),
    pt(x0 - 0.3, yc, h + r),
  ]);
  s += pa('rf fy', [
    pt(x0 - 0.3, yc, h + r),
    pt(x1 + 0.3, yc, h + r),
    pt(x1 + 0.3, y1 + 0.3, h - 0.1),
    pt(x0 - 0.3, y1 + 0.3, h - 0.1),
  ]);
  return s;
}
const scenery = (): string =>
  house(-15, -16, -8, -10, 3, 1.4) + box('hg', -40, -6.2, 0, -5, -5.4, 0.8) + box('hg', 6, 5.4, 0, 40, 6.2, 0.8);

/* 警報機と遮断機。s −1 は奥（柱は X −4.6・Y −5）、+1 は手前（X 4.6・Y 5）。遮断機の箱は柱の道路の側。
   警報機は黄と黒の柱の上に × の踏切警標、その下に赤い警報灯 2 つ（左右に交互に点滅）。遮断機は箱と黄と黒の遮断桿 */
interface Eq {
  s: number;
  px: number;
  py: number;
  bx: number;
  by: number;
}
const EQ: readonly Eq[] = [
  { s: -1, px: -RW - 1.6, py: -5.0, bx: -RW - 0.6, by: -5.0 },
  { s: 1, px: RW + 1.6, py: 5.0, bx: RW + 0.6, by: 5.0 },
];
/** 遮断桿は道路の幅いっぱい（軸から向こうの端まで） */
const ARM = 2 * RW + 0.38;
/** 上がりきった遮断桿の角度 */
const AUP = 82;
/* +Y を向く面の上の絵（u は −X へ、v は下へ。原点は柱の中心、高さ 3.6 m） */
function lampHead(cls = ''): string {
  let s = '<rect class="bk ft" x="-0.62" y="-0.04" width="1.24" height="0.1"/>';
  for (const [i, u] of [
    [0, -0.45],
    [1, 0.45],
  ])
    s += `<g class="lp${cls}" data-k="${i}"><circle class="halo" cx="${u}" cy="0.05" r="0.33"/><circle class="bp" cx="${u}" cy="0.05" r="0.27"/><circle class="ln" cx="${u}" cy="0.05" r="0.17"/><path class="bk fx" d="M${u - 0.27} 0.05A0.27 0.27 0 0 1 ${u + 0.27} 0.05L${u + 0.22} -0.06A0.22 0.2 0 0 0 ${u - 0.22} -0.06Z"/></g>`;
  return s;
}
function crossbuck(): string {
  let s = '';
  for (const a of [35, -35]) {
    s += `<g transform="rotate(${a})"><rect class="yl ft" x="-0.62" y="-0.09" width="1.24" height="0.18"/>`;
    for (let u = -0.5; u < 0.6; u += 0.32)
      s += `<rect class="bk ft" x="${f3(u)}" y="-0.09" width="0.13" height="0.18"/>`;
    s += '</g>';
  }
  return s;
}
function eqSvg(E: Eq, i: number): string {
  let s = `<g data-eq="${i}">`;
  /* 遮断機の箱（柱の脇の土台の上） */
  s += box('hs', E.bx - 0.25, E.by - 0.22, 0, E.bx + 0.25, E.by + 0.22, 0.25);
  s += box('yl', E.bx - 0.2, E.by - 0.18, 0.25, E.bx + 0.2, E.by + 0.18, 1.15);
  s += `<g transform="${mY(E.bx + 0.2, E.by + 0.18, 1.15)}"><rect class="bk ft" x="0" y="0.62" width="0.4" height="0.28"/></g>`;
  s += qX('bk fx', E.bx + 0.2, E.by - 0.18, E.by + 0.18, 0.25, 0.53);
  /* 柱（黄と黒の縞） */
  s += cyl('yl', E.px, E.py, 0.09, 0, 4.2);
  for (let z = 0.15; z < 2.2; z += 0.6) s += cyl('bk', E.px, E.py, 0.09, z, z + 0.3);
  /* 警報灯と警標（+Y を向く面） */
  s += `<g transform="${mY(E.px, E.py + 0.12, 3.5)}">${lampHead()}</g>`;
  s += `<g transform="${mY(E.px, E.py + 0.12, 4.35)}">${crossbuck()}</g>`;
  /* 遮断桿（回る腕）。軸は箱の +Y の面の上の方 */
  s += '<g data-arm><line class="armw"/><line class="armk"/></g>';
  return `${s}</g>`;
}
/* 拡大の丸（手前の警報灯） */
const MG = { cx: 424, cy: 142, r: 46, k: 3.1 };
const LC = pt(EQ[1].px, EQ[1].py + 0.12, 3.75);
function mag(): string {
  const { cx, cy, r, k } = MG;
  const dx = LC[0] - cx,
    dy = LC[1] - cy,
    L = Math.hypot(dx, dy);
  const a: Pt = [cx + (dx / L) * r, cy + (dy / L) * r],
    b: Pt = [LC[0] - (dx / L) * 13, LC[1] - (dy / L) * 13];
  const E = EQ[1];
  let inner = `<rect class="gr" x="${f1(LC[0] - 60)}" y="${f1(LC[1] - 60)}" width="120" height="120"/>`;
  inner += cyl('yl', E.px, E.py, 0.09, 2.6, 4.2);
  inner += `<g transform="${mY(E.px, E.py + 0.12, 3.5)}">${lampHead()}</g><g transform="${mY(E.px, E.py + 0.12, 4.35)}">${crossbuck()}</g>`;
  return `<clipPath id="rail-mag"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath>${seg('ld', a, b)}<circle class="mgr" cx="${f1(LC[0])}" cy="${f1(LC[1] - 1)}" r="13"/>
<circle class="mgbg" cx="${cx}" cy="${cy}" r="${r}"/><g clip-path="url(#rail-mag)"><g data-mg transform="translate(${cx} ${cy}) scale(${k}) translate(${f1(-LC[0])} ${f1(-LC[1])})">${inner}</g></g><circle class="mgr" cx="${cx}" cy="${cy}" r="${r}"/>`;
}

/* 電車: 1 両 18 m・幅 2.9 m、3 両。+X へ進む電車は前の顔（窓と前照灯）、−X へ進む電車は後ろの顔（尾灯）が見える */
const CARL = 18,
  GAP = 0.7,
  NCAR = 3,
  TL = NCAR * CARL + (NCAR - 1) * GAP;
const W2 = 1.45;
function trainCar(yc: number, endFace: boolean, head: boolean): string {
  const y0 = yc - W2,
    y1 = yc + W2;
  let s = '';
  /* 台車と床下 */
  for (const bx of [2.2, CARL - 4.7]) s += box('uf', bx, yc - 1.1, 0.34, bx + 2.5, yc + 1.1, 1.0);
  s += box('uf', 4.8, yc - 1.25, 0.75, CARL - 4.8, yc + 1.25, 1.15);
  for (const bx of [2.2, CARL - 4.7])
    for (const w of [0.45, 2.05])
      s += `<g transform="${mY(bx + w, yc + 1.11, 0.72)}"><circle class="ty" r="0.38"/><circle class="hub" r="0.14"/></g>`;
  /* 車体 */
  s += box('tb', 0, y0, 1.15, CARL, y1, 3.75);
  /* 横の面: 帯・窓・扉 */
  s += `<g transform="${mY(CARL, y1, 3.75)}">`;
  s += `<rect class="ts" x="0" y="1.55" width="${CARL}" height="0.32"/>`;
  for (let j = 0; j < 4; j++) {
    const dx = 1.6 + j * 4.6;
    s += `<rect class="tb fx" x="${dx}" y="0.62" width="1.3" height="1.95"/><rect class="gl2" x="${dx + 0.18}" y="0.78" width="0.4" height="0.8"/><rect class="gl2" x="${dx + 0.72}" y="0.78" width="0.4" height="0.8"/>`;
    if (j < 3) s += `<rect class="gl2" x="${dx + 1.75}" y="0.78" width="2.4" height="0.72"/>`;
  }
  s += '</g>';
  /* 屋根の上の冷房装置 */
  for (const rx of [3, 8, 13]) s += box('tb', rx, yc - 0.8, 3.75, rx + 2.2, yc + 0.8, 4.05);
  /* +X の端 */
  if (endFace) {
    s += `<g transform="${mX(CARL, y0, 3.75)}"><rect class="gl2" x="0.25" y="0.45" width="2.4" height="0.95" rx="0.08"/><rect class="ts" x="0" y="1.55" width="2.9" height="0.32"/>`;
    s += head
      ? '<rect class="hl" x="0.3" y="1.95" width="0.42" height="0.2"/><rect class="hl" x="2.18" y="1.95" width="0.42" height="0.2"/>'
      : '<rect class="tl" x="0.3" y="1.95" width="0.42" height="0.2"/><rect class="tl" x="2.18" y="1.95" width="0.42" height="0.2"/>';
    s += '</g>';
  } else s += box('uf', CARL, yc - 0.6, 1.2, CARL + GAP, yc + 0.6, 3.3);
  return s;
}
/* 電車の組（各線路に 2 本まで）。車ごとに g を分け、奥行きの順に並べる */
function trainSvg(n: number, j: number): string {
  const plusX = n === 1;
  let s = '';
  for (let c = 0; c < NCAR; c++) {
    /* 車の局所の X は 0〜CARL。+X へ進む電車は c = 0 が先頭（いちばん +X） */
    const end = plusX ? c === 0 : c === NCAR - 1;
    s += `<g data-tc="${n}-${j}-${c}" class="hit" data-ev="pass" aria-hidden="true" display="none">${trainCar(TY[n], end, plusX)}</g>`;
  }
  return s;
}

/* 車 */
const CL = 4.4;
function carY(k: number, xc: number, fwdPlusY: boolean): string {
  const x0 = xc - 0.85,
    x1 = xc + 0.85;
  let s = top('sh', x0 - 0.05, -0.12, x1 + 0.1, CL + 0.12);
  s += box(`k${k}`, x0, 0, 0.3, x1, CL, 0.95);
  const c0 = fwdPlusY ? 0.75 : 1.45,
    c1 = c0 + 2.2;
  s += box(`k${k}`, x0 + 0.1, c0, 0.95, x1 - 0.1, c1, 1.52);
  s += qX('gl', x1 - 0.1, c0 + 0.14, c1 - 0.14, 1.0, 1.44);
  s += qX(`k${k} fx`, x1 - 0.1, (c0 + c1) / 2 - 0.06, (c0 + c1) / 2 + 0.06, 1.0, 1.44);
  s += qY('gl', c1, x0 + 0.22, x1 - 0.22, 1.0, 1.44);
  for (const wy of [0.85, CL - 0.85])
    s += `<g transform="${mX(x1 + 0.01, wy, 0.33)}"><circle class="ty" r="0.33"/><circle class="hub" r="0.13"/></g>`;
  const lc = fwdPlusY ? 'hl' : 'tl';
  s += qY(lc, CL, x0 + 0.12, x0 + 0.45, 0.62, 0.8) + qY(lc, CL, x1 - 0.45, x1 - 0.12, 0.62, 0.8);
  return s;
}
/* 車線: 0 は +Y へ（X −1.5）、1 は −Y へ（X 1.5）。s は停止線からの進み [m]、y0 は車の Y の小さい端 */
interface LaneGeo {
  xc: number;
  plus: boolean;
  y0: (s: number) => number;
  slots: readonly number[];
}
const LN: readonly LaneGeo[] = [
  { xc: -1.5, plus: true, y0: (s) => -7.2 + s - CL, slots: [2, 0, 4] },
  { xc: 1.5, plus: false, y0: (s) => 7.2 - s, slots: [1, 3, 0] },
];

function svg(): string {
  let dyn = '';
  for (let n = 0; n < 2; n++) for (let j = 0; j < 2; j++) dyn += trainSvg(n, j);
  LN.forEach((L, n) => {
    L.slots.forEach((k, j) => {
      dyn += `<g data-car="${n * 3 + j}" display="none">${carY(k, L.xc, L.plus)}</g>`;
    });
  });
  EQ.forEach((E, i) => {
    dyn += eqSvg(E, i);
  });
  /* 押せる所: 左の線路（電車が近づく）。塗らずに置く */
  const hitC = `<g class="hit" data-ev="come" role="button" tabindex="0" aria-label="電車が近づく">${top('bl ft', -40, -4.2, -RW - 0.2, 4.2, 0.12).replace('bl ft', 'bl ft" fill-opacity="0')}</g>`;
  return `${ground()}${scenery()}${hitC}<g data-dyn>${dyn}</g>${mag()}`;
}

/* ---------- 動き ---------- */
/** 電車の速さ・車の最高速度 [m/s] と加速・減速 [m/s²] */
const VT = 18,
  VMAX = 9,
  ACC = 3,
  DEC = 5;
interface Train {
  /** 線路（0 は奥、1 は手前）と、同じ線路の中の組 */
  n: number;
  j: number;
  /** 先頭から道路の手前の端までの残り [m] */
  d: number;
  v: number;
}
interface Car {
  slot: number;
  s: number;
  v: number;
  /** 停止線で止まっていた時間 [s] */
  w: number;
}
interface Lane {
  cars: Car[];
  t: number;
  nx: number;
}
/** 場面の動きの値（an.rail に持つ） */
interface RailState {
  T: number;
  seed: number;
  armE: number[];
  trains: Train[];
  next: number;
  ls: string;
  sT: number;
  lanes: Lane[];
  /** 警報の音を次に鳴らす時刻 [ms] */
  nk: number;
}
interface Refs {
  dyn: SVGGElement;
  tc: SVGGElement[][][];
  cars: SVGGElement[];
  eq: { g: SVGGElement; w: SVGLineElement; k: SVGLineElement }[];
  lp: SVGGElement[];
  order: string;
  sig: string;
}
const cache = new WeakMap<SVGSVGElement, Refs>();
function bind(svg: SVGSVGElement): Refs {
  const R: Refs = {
    dyn: q<SVGGElement>(svg, '[data-dyn]'),
    tc: [0, 1].map((n) => [0, 1].map((j) => [0, 1, 2].map((c) => q<SVGGElement>(svg, `[data-tc="${n}-${j}-${c}"]`)))),
    cars: qa<SVGGElement>(svg, '[data-car]'),
    eq: qa<SVGGElement>(svg, '[data-eq]').map((g) => ({
      g,
      w: q<SVGLineElement>(g, '.armw'),
      k: q<SVGLineElement>(g, '.armk'),
    })),
    lp: qa<SVGGElement>(svg, '.lp'),
    order: '',
    sig: '',
  };
  cache.set(svg, R);
  return R;
}
const rnd = (W: RailState): number => {
  W.seed = parkMillerStep(W.seed);
  return (W.seed - 1) / 2147483646;
};
const st = (k: Kit): RailState => {
  if (!k.an.rail)
    k.an.rail = {
      T: 0,
      seed: 777,
      armE: [AUP, AUP],
      trains: [],
      next: 1,
      ls: '',
      sT: 0,
      lanes: [
        { cars: [{ slot: 0, s: -14, v: VMAX, w: 0 }], t: 2.5, nx: 1 },
        { cars: [{ slot: 0, s: 3, v: 6, w: 1 }], t: 1.2, nx: 1 },
      ],
      nk: 0,
    } satisfies RailState;
  return k.an.rail as RailState;
};
/* 電車を出す。先頭が道路の手前の端に着くのは arr 秒後。線路は来るたびに入れ替える */
function spawn(W: RailState, arr: number): void {
  const n = W.next;
  W.next = 1 - n;
  const used = new Set(W.trains.filter((t) => t.n === n).map((t) => t.j));
  const j = used.has(0) ? 1 : 0;
  if (used.has(j)) return;
  W.trains.push({ n, j, d: VT * arr, v: VT });
}
/** 電車の後ろの端が踏切を抜けたか */
const cleared = (t: Train): boolean => t.d < -(2 * RW + 0.4 + TL);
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
/* 遮断桿の角度（AUP は上がりきり、0 は下りきり）と線の端 */
function armPts(E: Eq, ang: number): [Pt, Pt] {
  const a = (ang * Math.PI) / 180;
  const dir = -E.s;
  const p0: Vec3 = [E.bx + 0.12 * dir, E.by + 0.2, 0.95];
  const p1: Vec3 = [p0[0] + dir * ARM * Math.cos(a), p0[1], p0[2] + ARM * Math.sin(a)];
  return [pt(...p0), pt(...p1)];
}

function frame(svg: SVGSVGElement, s: string, now: number, k: Kit): void {
  const W = st(k);
  const R = cache.get(svg) ?? bind(svg);
  const dt = Math.min(60, k.dt || 16) / 1000;
  W.T += dt;
  if (W.ls !== s) {
    W.ls = s;
    W.sT = W.T;
  }
  const sT = W.T - W.sT;
  /* 警報灯: 警報と閉のあいだ、左右を 0.45 秒ずつ交互に。音も同じ間で鳴らす */
  const ring = s === 'al' || s === 'cl';
  const ph = Math.floor(now / 450) % 2;
  if (ring && now > W.nk) {
    k.sfx.kan();
    W.nk = now + 450;
  }
  const sig = ring ? `r${ph}` : 'o';
  if (sig !== R.sig) {
    R.sig = sig;
    for (const l of R.lp) l.classList.toggle('on', ring && Number(l.dataset.k) === ph);
  }
  /* 電車 */
  for (const x of W.trains) x.d -= x.v * dt;
  W.trains = W.trains.filter((x) => x.d > -(2 * RW + TL + 60));
  const onX = W.trains.some((x) => !cleared(x) && x.d < 2 * RW + 30);
  /* 遮断桿: 警報の 0.8 秒後から 2.2 秒で下りる。上げるのは電車が踏切を抜けてから 1.6 秒で。
     腕の下を車が通っているあいだは、その側の腕は下ろさずに待つ */
  let tgt: number | null = null;
  if ((s === 'al' && sT > 0.8) || s === 'cl') tgt = 0;
  if ((s === 'up' && !W.trains.some((x) => !cleared(x) && x.d < 2 * RW)) || s === 'op') tgt = AUP;
  EQ.forEach((E, i) => {
    const a = W.armE[i];
    const under = W.lanes.some((L, n) =>
      L.cars.some((c) => c.s > 0 && LN[n].y0(c.s) < E.by + 0.6 && LN[n].y0(c.s) + CL > E.by - 0.4),
    );
    if (tgt === 0 && !under) W.armE[i] = Math.max(0, a - (AUP / 2.2) * dt);
    else if (tgt === AUP) W.armE[i] = Math.min(AUP, a + (AUP / 1.6) * dt);
  });
  const items: Item[] = [];
  for (const x of W.trains) {
    /* 先頭の X。+X へ進む電車は道路の手前の端が X −RW−0.2、−X へ進む電車は X RW+0.2 */
    const plusX = x.n === 1;
    for (let c = 0; c < NCAR; c++) {
      const el = R.tc[x.n][x.j][c];
      const off = c * (CARL + GAP);
      const x0 = plusX ? -RW - 0.2 - x.d - off - CARL : RW + 0.2 + x.d + off;
      el.setAttribute('transform', `translate(${f1(-x0 * CX)} ${f1(x0 * CY)})`);
      if (el.getAttribute('display')) el.removeAttribute('display');
      items.push({ el, k: `t${x.n}${x.j}${c}`, x0, x1: x0 + CARL + (c ? GAP : 0), y0: TY[x.n] - W2, y1: TY[x.n] + W2 });
    }
  }
  for (let n = 0; n < 2; n++)
    for (let j = 0; j < 2; j++)
      if (!W.trains.some((x) => x.n === n && x.j === j))
        for (const el of R.tc[n][j]) el.setAttribute('display', 'none');
  /* 車: 停止線で一時停止し、開のときだけ渡る。渡り始めた車は止まらない */
  W.lanes.forEach((L, n) => {
    const G = LN[n];
    L.cars.sort((a, b) => b.s - a.s);
    L.cars.forEach((c, i) => {
      let lim = Number.POSITIVE_INFINITY;
      if (i > 0) lim = L.cars[i - 1].s - CL - 1.6 - c.s;
      if (c.s <= 0.05) {
        /* 停止線の前 */
        const go = c.w >= 0.8 && s === 'op' && !onX && Math.min(...W.armE) >= AUP - 1;
        if (!go) lim = Math.min(lim, -c.s);
        if (Math.abs(c.s) < 0.12 && c.v < 0.3) c.w += dt;
      }
      const vt = Math.min(VMAX, Math.sqrt(2 * DEC * Math.max(0, lim)));
      c.v = vt < c.v ? vt : Math.min(vt, c.v + ACC * dt);
      c.s += c.v * dt;
    });
    L.cars = L.cars.filter((c) => c.s < 40);
    L.t -= dt;
    if (L.t <= 0) {
      const last = L.cars[L.cars.length - 1];
      const used = new Set(L.cars.map((c) => c.slot));
      if ((!last || last.s > -30) && used.size < 3) {
        while (used.has(L.nx % 3)) L.nx++;
        L.cars.push({ slot: L.nx % 3, s: -40, v: VMAX, w: 0 });
        L.nx++;
        L.t = 3 + rnd(W) * 4;
      } else L.t = 0.5;
    }
    const on = new Set<number>();
    for (const c of L.cars) {
      const el = R.cars[n * 3 + c.slot];
      on.add(c.slot);
      const y0 = G.y0(c.s);
      el.setAttribute('transform', `translate(${f1(y0 * CX)} ${f1(y0 * CY)})`);
      if (el.getAttribute('display')) el.removeAttribute('display');
      items.push({ el, k: `c${n}${c.slot}`, x0: G.xc - 0.85, x1: G.xc + 0.85, y0, y1: y0 + CL });
    }
    for (let j = 0; j < 3; j++) if (!on.has(j)) R.cars[n * 3 + j].setAttribute('display', 'none');
  });
  /* 警報機と遮断機 */
  EQ.forEach((E, i) => {
    const V = R.eq[i];
    const [a, b] = armPts(E, W.armE[i]);
    for (const l of [V.w, V.k]) {
      l.setAttribute('x1', f1(a[0]));
      l.setAttribute('y1', f1(a[1]));
      l.setAttribute('x2', f1(b[0]));
      l.setAttribute('y2', f1(b[1]));
    }
    /* 下りた腕は道路の幅いっぱいに掛かる */
    const down = W.armE[i] < 60;
    const xa = Math.min(E.bx, E.px) - 0.3,
      xb = Math.max(E.bx, E.px) + 0.3;
    items.push({
      el: V.g,
      k: `e${i}`,
      x0: down ? Math.min(xa, -RW - 0.1) : xa,
      x1: down ? Math.max(xb, RW + 0.1) : xb,
      y0: Math.min(E.by, E.py) - 0.25,
      y1: Math.max(E.by, E.py) + 0.25,
    });
  });
  items.sort(cmp);
  const key = items.map((it) => it.k).join(',');
  if (key !== R.order) {
    R.order = key;
    for (const it of items) R.dyn.append(it.el);
  }
}

export const RAIL_ART: Pick<Scene, 'svg' | 'css' | 'enter' | 'frame'> = {
  svg,
  css: CSS,
  enter(s, _t, k) {
    const W = st(k);
    if (s === 'al') spawn(W, 3.8);
    if (s === 'cl' && !W.trains.some((x) => x.d > 0)) spawn(W, 0.8);
    if (s === 'up' || s === 'op')
      for (const x of W.trains) {
        /* 後ろの端がまだ踏切にあれば、0.5 秒で抜ける速さにする */
        const rem = x.d + 2 * RW + 0.4 + TL;
        if (rem > 0) x.v = Math.max(x.v, rem / 0.5);
      }
  },
  frame,
};
