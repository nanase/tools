/**
 * 駐車場のゲートの絵: 入口と駐車場ごと斜め上から（2026-11-29 の案 b、ユーザーの判断）。1 m = 22 px。発券機の券は拡大の丸で見せる。
 * 格子は X が左下へ、Y が右下へ、Z が上。車は −Y へ（左上へ）進んで入る。運転席は右（−X の側）なので、
 * 発券機とゲートは車線の −X の側の島に置き、発券口は +X（車の側。こちらから見える）を向ける
 */
import { f1, isoAt, type Pt, palette, seg, type Vec3 } from './iso';
import { type Kit, q, qa, type Scene } from './kit';

const P = '.sc-park';
const S = 22;
const { cx: CX, cy: CY, pt, top, qY, qX, box, mX, mY, cyl } = isoAt(300, 285, S);

const MAT: Record<string, readonly [string, string]> = {
  sw: ['#dfdbd1 #cfcabe #b7b0a2', '#4a4d50 #404346 #34373a'],
  hg: ['#8fb86b #74a052 #5c8541', '#35513b #2b4531 #223728'],
  is: ['#d9d5cb #c4bfb3 #aaa497', '#55585b #4a4d50 #3f4245'],
  mc: ['#f1f2ef #d9dbd7 #bfc2bd', '#b9bcb8 #a2a5a1 #8a8d89'],
  mb: ['#3d78b8 #30659f #275383', '#36689c #2c5685 #23466c'],
  hs: ['#7d848a #636a70 #4c5258', '#5d6369 #4b5156 #3a3f43'],
  yl: ['#f4c530 #dcab19 #ba8e10', '#cca62f #b08e26 #8f731d'],
  bk: ['#3a3d41 #2e3134 #232528', '#202225 #191b1d #121315'],
  po: ['#c6cbce #a6acb0 #878d92', '#7a8085 #646a6f #4f5459'],
  tk: ['#ffffff #e8e8e2 #d0d0c8', '#e9e9e4 #d0d0ca #b7b7b1'],
  k0: ['#f7f7f4 #e2e2dd #c7c8c3', '#c9cbc8 #b1b3b0 #959794'],
  k1: ['#ea6c5e #d14e41 #ae3b31', '#bb574c #a1453a #83362d'],
  k2: ['#6196d6 #457bbb #346097', '#4d7aaf #3d6394 #304e77'],
  k3: ['#d5dade #b9bfc4 #9aa1a7', '#9ca2a7 #868c91 #6f757a'],
  k4: ['#73937e #5b7a64 #475f4f', '#577260 #476150 #394d40'],
};
const ONE: Record<string, readonly [string, string]> = {
  gr: ['#b9cd9a', '#1f2a24'],
  rd: ['#72777c', '#2f3337'],
  lt: ['#7b8085', '#35393d'],
  sh: ['#5d6267', '#222528'],
  mk: ['#f3f3ed', '#a6abae'],
  gl: ['#a9c8d7', '#2c3b46'],
  ty: ['#26292c', '#0e1012'],
  hub: ['#8e9499', '#555b60'],
  tl: ['#b8372e', '#7c2a23'],
  hl: ['#fff4cf', '#fff2b0'],
  lcd0: ['#2b3a33', '#18211c'],
  lcd: ['#7fe0b0', '#5fd39c'],
  led0: ['#4a3b22', '#2b2214'],
  led: ['#ffb21a', '#ffc33e'],
  slt: ['#1c1f22', '#0b0c0d'],
  sk: ['#efc6a0', '#b8957a'],
  sp: ['#2f8f5a', '#2a7a4f'],
  spt: ['#ffffff', '#e9ece9'],
};
const CSS = `${palette(P, MAT, ONE)}${Object.keys(ONE)
  .map((k) => `${P} .${k}{fill:var(--${k})}`)
  .join('')}
${P} .barw{stroke:var(--yl-t);stroke-width:4.6;stroke-linecap:round}${P} .bark{stroke:var(--bk-t);stroke-width:4.6;stroke-dasharray:11 11}
${P} .disp{fill:var(--lcd0)}${P} .disp.on{fill:var(--lcd)}${P} .led{fill:var(--led0)}${P} .led.on{fill:var(--led)}
${P} .arm{stroke:var(--sk);stroke-linecap:round}${P} .thd{stroke:var(--tk-t)}${P} .sptx{fill:var(--spt);font:700 0.62px/1 system-ui,sans-serif}
${P} .mgbg{fill:var(--gr)}${P} .mgr{fill:none;stroke:var(--ink-2);stroke-width:1.6}${P} .ld{stroke:var(--ink-2);stroke-width:1.2}
${P} .hit{cursor:pointer}${P} .hit:focus-visible{outline:none}${P} .hit:focus-visible .mgr{stroke:var(--ink);stroke-width:2.6}`;

/* 寸法 [m]: 車線 X −1.3〜1.3（車の中心 X 0）。島 X −2.4〜−1.3。発券機の発券口は Y 0、ゲートの腕は Y −2.75。
   車は前の端が Y −1.9 で止まる（運転席の窓が発券口の前）。駐車場は Y < −3.3 */
const IS = { x0: -2.4, x1: -1.3, y0: -3.5, y1: 1.4, z: 0.15 };
const MC = { x0: -1.95, x1: -1.35, y0: -0.32, y1: 0.32, z1: 1.5 };
const GH = { x0: -2.05, x1: -1.65, y0: -2.95, y1: -2.55 };
const BAR = 3.05,
  BUP = 85;
const STOP = -1.9;
/** 発券口の高さ（地面から約 1.1 m） */
const ZS = 1.07;
const CL = 4.4;
/* 駐車区画: 幅 2.5 m・奥行き 5 m。2 列が Y −13.6 の線で背中合わせになる。入口からの通路（X −1.5〜1.5）には区画を置かない。
   手前の列は Y −13.6〜−8.6（前の通路から前向きに入る）、奥の列は Y −18.6〜−13.6（奥の通路から入り、前は +Y を向く） */
const SD = 5,
  YB = -13.6;
const SX = [1.5, 4, 6.5, 9, 11.5, 14];
/** 止まっている車 [区画の X の中心, 前の端の Y, 色, 前が +Y か]。車（1.7 × 4.4 m）は区画の中央に置く */
const PARKED: readonly (readonly [number, number, number, boolean])[] = (
  [
    [2.75, 0, 3],
    [7.75, 0, 0],
    [-5.25, 0, 4],
    [-10.25, 0, 1],
    [5.25, 1, 0],
    [-2.75, 1, 3],
  ] as const
).map(([xc, row, k]) => [xc, row ? YB - (SD + CL) / 2 : YB + (SD - CL) / 2, k, row === 1] as const);
function ground(): string {
  let s = '<rect class="gr" x="-20" y="-20" width="520" height="340"/>';
  /* 駐車場の舗装と区画線 */
  s += top('rd', -16, -30, 16, -2.75);
  for (const x of [...SX, ...SX.map((v) => -v)]) s += top('mk', x - 0.06, YB - SD, x + 0.06, YB + SD);
  s +=
    top('mk', SX[0], YB - 0.06, SX[SX.length - 1], YB + 0.06) +
    top('mk', -SX[SX.length - 1], YB - 0.06, -SX[0], YB + 0.06);
  /* 入口の通路（駐車場へ続く） */
  s += top('lt', -2.4, -2.75, 1.6, 30);
  /* 停止線の代わりにゲートの下の線 */
  s += top('mk', -1.3, -2.85, 1.3, -2.65);
  /* 生け垣（駐車場の囲い） */
  s += box('hg', 1.8, -3.3, 0, 30, -2.6, 0.9) + box('hg', -30, -3.3, 0, -2.6, -2.6, 0.9);
  s += box('hg', 1.8, -2.6, 0, 2.5, 30, 0.9);
  /* 島（縁石）。先端は黄 */
  s += box('is', IS.x0, IS.y0, 0, IS.x1, IS.y1, IS.z) + box('yl', IS.x0, IS.y1 - 0.5, 0, IS.x1, IS.y1, IS.z + 0.01);
  return s;
}
/* 発券機（+X の面: 上に表示窓、中ほどに発券口とランプ、下にボタン） */
function machine(): string {
  const { x0, x1, y0, y1, z1 } = MC;
  let s = box('mc', x0, y0, IS.z, x1, y1, z1) + box('mb', x0 - 0.02, y0 - 0.02, z1 - 0.18, x1 + 0.02, y1 + 0.02, z1);
  s += `<g transform="${mX(x1, y0, z1)}"><rect class="disp" data-l="d" x="0.1" y="0.22" width="0.44" height="0.14" rx="0.02"/>`;
  s +=
    '<rect class="slt" x="0.14" y="0.4" width="0.36" height="0.06" rx="0.02"/><circle class="led" data-l="l" cx="0.32" cy="0.54" r="0.035"/>';
  s += '<circle class="hs ft" cx="0.32" cy="0.76" r="0.07"/></g>';
  /* 券: 発券口から +X へ出る（幅 0.12 m） */
  s += `<g data-tk display="none">${box('tk', x1 - 0.1, -0.06, ZS - 0.005, x1 + 0.1, 0.06, ZS + 0.005)}</g>`;
  /* 券を取る運転手の腕と、手の中の券 */
  s += `<line class="arm" data-arm display="none" stroke-width="${f1(S * 0.09)}"/><line class="thd" data-th display="none" stroke-width="${f1(S * 0.06)}"/>`;
  return s;
}
const housing = (): string =>
  box('hs', GH.x0 - 0.05, GH.y0 - 0.05, IS.z, GH.x1 + 0.05, GH.y1 + 0.05, IS.z + 0.12) +
  box('yl', GH.x0, GH.y0, IS.z + 0.12, GH.x1, GH.y1, 1.2);
/* 満空の看板（入口の脇） */
function sign(): string {
  let s = cyl('po', -3.4, 0.9, 0.05, 0, 2.6);
  s += box('sp', -3.85, 1.0, 2.0, -2.95, 1.12, 2.95);
  s += `<g transform="${mY(-2.95, 1.12, 2.95)}"><text class="sptx" x="0.45" y="0.62" text-anchor="middle">P</text><rect class="spt" x="0.22" y="0.68" width="0.46" height="0.2" rx="0.03"/><text x="0.45" y="0.84" text-anchor="middle" style="fill:var(--sp);font:700 0.17px/1 system-ui,sans-serif">空</text></g>`;
  return s;
}

/* 車（Y に沿う。fwdPlusY でなければ前は Y の小さい端） */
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

/* 拡大の丸（発券口と券） */
const MG = { cx: 400, cy: 84, r: 60, k: 4.2 };
const SC = pt(MC.x1, 0, ZS + 0.05);
/** 入ってくる車の色 */
const CC = [1, 2, 4];
function mag(): string {
  const { cx, cy, r, k } = MG;
  const dx = SC[0] - cx,
    dy = SC[1] - cy,
    L = Math.hypot(dx, dy);
  const a: Pt = [cx + (dx / L) * r, cy + (dy / L) * r],
    b: Pt = [SC[0] - (dx / L) * 13, SC[1] - (dy / L) * 13];
  /* 中身: 島・発券機・券と、券を取る腕。車の屋根は発券口を隠すので、丸の中では車を描かない */
  const inner = `<rect class="lt" x="${f1(SC[0] - 40)}" y="${f1(SC[1] - 40)}" width="80" height="80"/>${box('is', IS.x0, -1.5, 0, IS.x1, IS.y1, IS.z)}${machine()}`;
  return `<clipPath id="park-mag"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath>${seg('ld', a, b)}<circle class="mgr" cx="${f1(SC[0])}" cy="${f1(SC[1])}" r="13"/>
<g class="hit" data-ev="take" role="button" tabindex="0" aria-label="券を取る"><circle class="mgbg" cx="${cx}" cy="${cy}" r="${r}"/><g clip-path="url(#park-mag)"><g transform="translate(${cx} ${cy}) scale(${k}) translate(${f1(-SC[0])} ${f1(-SC[1])})">${inner}</g></g><circle class="mgr" cx="${cx}" cy="${cy}" r="${r}"/></g>`;
}

function svg(): string {
  let dyn = '';
  PARKED.forEach(([xc, yf, k, fw], i) => {
    dyn += `<g data-st="p${i}" data-bb='${JSON.stringify({ x0: xc - 0.85, x1: xc + 0.85, y0: yf, y1: yf + CL })}' transform="translate(${f1(yf * CX)} ${f1(yf * CY)})">${carY(k, xc, fw)}</g>`;
  });
  for (let j = 0; j < 3; j++) dyn += `<g data-car="${j}" display="none">${carY(CC[j], 0, false)}</g>`;
  dyn += `<g data-mc class="hit" data-ev="take" aria-hidden="true">${machine()}</g>`;
  dyn += `<g data-gh>${housing()}<line class="barw"/><line class="bark"/></g>`;
  dyn += `<g data-st="s" data-bb='${JSON.stringify({ x0: -3.9, x1: -2.9, y0: 0.8, y1: 1.2 })}'>${sign()}</g>`;
  /* 押せる所: 手前の通路（車が来る）と駐車場（車が通る）。塗らずに置く */
  const hitCar = `<g class="hit" data-ev="car" role="button" tabindex="0" aria-label="車が来る">${top('lt', -1.3, 2, 1.3, 30).replace('class="lt"', 'class="lt" fill-opacity="0"')}</g>`;
  const hitPass = `<g class="hit" data-ev="pass" role="button" tabindex="0" aria-label="車が通る">${top('rd', -1.8, -30, 1.8, -3.3).replace('class="rd"', 'class="rd" fill-opacity="0"')}</g>`;
  return `${ground()}${hitCar}${hitPass}<g data-dyn>${dyn}</g>${mag()}`;
}

/* ---------- 動き ---------- */
interface Box2 {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}
/* 車の道筋。p は前の端が進んだ量（前の端の Y は −p） */
function offscreen(p: number): boolean {
  let a = 1e9,
    c = 1e9;
  for (const X of [-0.85, 0.85])
    for (const Y of [-p, -p + CL])
      for (const Z of [0, 1.55]) {
        const [x, y] = pt(X, Y, Z);
        a = Math.min(a, x);
        c = Math.min(c, y);
      }
  return a > 482 || c > 302;
}
const PATH = {
  stop: -STOP,
  bar: (GH.y0 + GH.y1) / -2,
  end: 40,
  tf: (p: number): string => `translate(${f1(-p * CX)} ${f1(-p * CY)})`,
  bb: (p: number): Box2 => ({ x0: -0.85, x1: 0.85, y0: -p, y1: -p + CL }),
  /** 運転手の手の付け根（窓） */
  win: (p: number): Vec3 => [-0.8, -p + 1.75, 1.2],
  slot: [MC.x1 + 0.08, 0, ZS] as Vec3,
  /** 手の中の券の向き */
  tkd: [-0.12, 0, -0.02] as Vec3,
  tkOff: (o: number): string => `translate(${f1(-o * CX)} ${f1(o * CY)})`,
  /** ゲートの奥行きの範囲。下りた腕は車線を横切る */
  gbb: (ang: number): Box2 => ({ x0: GH.x0, x1: ang < 60 ? 1.3 : GH.x1, y0: GH.y0, y1: GH.y1 }),
};
function barPts(ang: number): [Pt, Pt] {
  const a = (ang * Math.PI) / 180;
  const p0: Vec3 = [GH.x1 + 0.02, (GH.y0 + GH.y1) / 2, 0.98];
  return [pt(...p0), pt(p0[0] + BAR * Math.cos(a), p0[1], p0[2] + BAR * Math.sin(a))];
}
/** 画面に入ってから発券口の前で止まるまでの時間 [s] */
const ARRIVE = 1.7;
/* 入ってくる所: 車が画面の外に隠れる p。そこから ARRIVE 秒で、一定の減速で止まる */
let P0 = PATH.stop;
while (!offscreen(P0)) P0 -= 0.25;
const V0 = (2 * (PATH.stop - P0)) / ARRIVE,
  DEC = (V0 * V0) / (2 * (PATH.stop - P0));
interface Car {
  slot: number;
  p: number;
  v: number;
  /** 入ってくる（in）・発券口の前（at）・出ていく（out） */
  ph: 'in' | 'at' | 'out';
}
/** 場面の動きの値（an.park に持つ） */
interface ParkState {
  T: number;
  /** ゲートの腕の角度 [°] */
  bar: number;
  cars: Car[];
  nx: number;
  /** 券が出ている割合 */
  tkOut: number;
  /** 券を取る入力を受けて、まだ取っていない */
  want: boolean;
  /** 手をのばし始めた時刻 [s] */
  grab: number;
}
interface Refs {
  dyn: SVGGElement;
  cars: SVGGElement[];
  arm: SVGLineElement[];
  th: SVGLineElement[];
  st: { g: SVGGElement; k: string; b: Box2 }[];
  mc: SVGGElement;
  gh: SVGGElement;
  bar: SVGLineElement[];
  tk: SVGGElement[];
  disp: Element[];
  led: Element[];
  order: string;
  sig: string;
}
const cache = new WeakMap<SVGSVGElement, Refs>();
function bind(svg: SVGSVGElement): Refs {
  const R: Refs = {
    dyn: q<SVGGElement>(svg, '[data-dyn]'),
    cars: qa<SVGGElement>(svg, '[data-car]'),
    arm: qa<SVGLineElement>(svg, '[data-arm]'),
    th: qa<SVGLineElement>(svg, '[data-th]'),
    st: qa<SVGGElement>(svg, '[data-st]').map((g) => ({
      g,
      k: g.dataset.st ?? '',
      b: JSON.parse(g.dataset.bb ?? '{}') as Box2,
    })),
    mc: q<SVGGElement>(svg, '[data-mc]'),
    gh: q<SVGGElement>(svg, '[data-gh]'),
    bar: qa<SVGLineElement>(svg, '[data-gh] .barw, [data-gh] .bark'),
    tk: qa<SVGGElement>(svg, '[data-tk]'),
    disp: qa(svg, '[data-l="d"]'),
    led: qa(svg, '[data-l="l"]'),
    order: '',
    sig: '',
  };
  cache.set(svg, R);
  return R;
}
const st = (k: Kit): ParkState => {
  if (!k.an.park) k.an.park = { T: 0, bar: 0, cars: [], nx: 0, tkOut: 0, want: false, grab: -99 } satisfies ParkState;
  return k.an.park as ParkState;
};
function spawn(W: ParkState): void {
  const used = new Set(W.cars.map((c) => c.slot));
  let slot = W.nx % 3;
  while (used.has(slot) && used.size < 3) slot = ++W.nx % 3;
  if (used.has(slot)) return;
  W.nx++;
  W.cars.push({ slot, p: P0, v: V0, ph: 'in' });
}
interface Item extends Box2 {
  el: SVGGElement;
  k: string;
}
/* 奥行きの比べ方（重ならない向きでは位置、重なる向きでは中心の和） */
function cmp(a: Item, b: Item): number {
  const ox = a.x0 < b.x1 && b.x0 < a.x1,
    oy = a.y0 < b.y1 && b.y0 < a.y1;
  if (oy && !ox) return a.x0 - b.x0;
  if (ox && !oy) return a.y0 - b.y0;
  return a.x0 + a.x1 + a.y0 + a.y1 - (b.x0 + b.x1 + b.y0 + b.y1);
}
function setLine(l: Element, a: Pt, b: Pt): void {
  l.setAttribute('x1', f1(a[0]));
  l.setAttribute('y1', f1(a[1]));
  l.setAttribute('x2', f1(b[0]));
  l.setAttribute('y2', f1(b[1]));
}
const lerp3 = (a: Vec3, b: Vec3, e: number): Vec3 => [
  a[0] + (b[0] - a[0]) * e,
  a[1] + (b[1] - a[1]) * e,
  a[2] + (b[2] - a[2]) * e,
];

function frame(svg: SVGSVGElement, s: string, now: number, k: Kit): void {
  const W = st(k);
  const R = cache.get(svg) ?? bind(svg);
  const dt = Math.min(60, k.dt || 16) / 1000;
  W.T += dt;
  const cur = W.cars.find((c) => c.ph !== 'out');
  /* 券: 車が止まりかけたら 0.35 秒で出てくる */
  if ((s === 'tk' || W.want) && cur && cur.p > PATH.stop - 0.6) W.tkOut = Math.min(1, W.tkOut + dt / 0.35);
  /* 手: 券が出きって取る入力があれば、0.2 秒でのばし、券を持って 0.35 秒で戻す */
  if (W.want && cur && cur.ph === 'at' && W.tkOut >= 1 && W.T - W.grab > 1) W.grab = W.T;
  const g = W.T - W.grab;
  const reach = g < 0.2 ? g / 0.2 : g < 0.55 ? 1 - (g - 0.2) / 0.35 : 0;
  if (g >= 0.2 && W.want) {
    W.want = false;
    W.tkOut = 0;
  }
  /* ゲートの腕: 開で 0.9 秒で上がる。閉まる途中でも、車が残っているあいだは上げたまま。抜けてから 1.5 秒で下りる */
  const under = W.cars.some((c) => c.p > PATH.bar - 0.4 && c.p - CL < PATH.bar + 0.15);
  const tgt = s === 'op' || under || (s === 'dn' && cur) ? BUP : 0;
  if (tgt > W.bar) W.bar = Math.min(tgt, W.bar + (BUP / 0.9) * dt);
  else if (tgt < W.bar) W.bar = Math.max(tgt, W.bar - (BUP / 1.5) * dt);
  /* 車: 発券口の前で止まり、券を手にして腕が 70° を越えたら走り出す */
  for (const c of W.cars) {
    if (c.ph === 'in') {
      c.v = Math.min(c.v, Math.sqrt(2 * DEC * Math.max(0, PATH.stop - c.p)));
      c.p += Math.max(c.v, 0.3) * dt;
      if (c.p >= PATH.stop) {
        c.p = PATH.stop;
        c.v = 0;
        c.ph = 'at';
      }
    } else if (c.ph === 'at') {
      if ((s === 'op' || s === 'dn') && W.bar > 70 && !W.want && g >= 0.55) c.ph = 'out';
    } else {
      c.v = Math.min(6.5, c.v + 5.5 * dt);
      c.p += c.v * dt;
    }
  }
  W.cars = W.cars.filter((c) => c.p < PATH.end);
  /* 表示窓と券のランプ（変わったときだけ） */
  const blink = Math.floor(now / 300) % 2 === 0;
  const dOn = s === 'tk' || W.want;
  const lOn = W.tkOut > 0.6 && blink;
  const sig = `${dOn}${lOn}${W.tkOut > 0}`;
  if (sig !== R.sig) {
    R.sig = sig;
    for (const e of R.disp) e.classList.toggle('on', dOn);
    for (const e of R.led) e.classList.toggle('on', lOn);
    for (const e of R.tk) {
      if (W.tkOut > 0) e.removeAttribute('display');
      else e.setAttribute('display', 'none');
    }
  }
  if (W.tkOut > 0) for (const e of R.tk) e.setAttribute('transform', PATH.tkOff((W.tkOut - 1) * 0.1));
  const [b0, b1] = barPts(W.bar);
  for (const l of R.bar) setLine(l, b0, b1);
  /* 腕と、手の中の券 */
  if (reach > 0 && cur) {
    const wp = PATH.win(cur.p),
      hp = lerp3(wp, PATH.slot, reach);
    const a = pt(...wp),
      b = pt(...hp);
    for (const l of R.arm) {
      setLine(l, a, b);
      l.removeAttribute('display');
    }
    for (const l of R.th) {
      if (g >= 0.2) {
        setLine(l, b, pt(hp[0] + PATH.tkd[0], hp[1] + PATH.tkd[1], hp[2] + PATH.tkd[2]));
        l.removeAttribute('display');
      } else l.setAttribute('display', 'none');
    }
  } else for (const l of [...R.arm, ...R.th]) l.setAttribute('display', 'none');
  /* 車と、奥行きの順 */
  const items: Item[] = [];
  const on = new Set<number>();
  for (const c of W.cars) {
    const V = R.cars[c.slot];
    on.add(c.slot);
    V.setAttribute('transform', PATH.tf(c.p));
    if (V.getAttribute('display')) V.removeAttribute('display');
    items.push({ el: V, k: `c${c.slot}`, ...PATH.bb(c.p) });
  }
  for (let j = 0; j < 3; j++) if (!on.has(j)) R.cars[j].setAttribute('display', 'none');
  for (const x of R.st) items.push({ el: x.g, k: x.k, ...x.b });
  items.push({ el: R.mc, k: 'm', x0: MC.x0, x1: MC.x1, y0: MC.y0, y1: MC.y1 });
  items.push({ el: R.gh, k: 'g', ...PATH.gbb(W.bar) });
  items.sort(cmp);
  const key = items.map((it) => it.k).join(',');
  if (key !== R.order) {
    R.order = key;
    for (const it of items) R.dyn.append(it.el);
  }
}

export const PARK_ART: Pick<Scene, 'svg' | 'css' | 'enter' | 'event' | 'frame'> = {
  svg,
  css: CSS,
  enter(s, _t, k) {
    const W = st(k);
    /* 待機へ（遷移の図から直に）入ったとき、発券口の前に残った車は消す */
    if (s === 'wt') {
      W.cars = W.cars.filter((c) => c.ph === 'out');
      W.want = false;
      W.tkOut = 0;
    }
    if (s === 'tk') {
      k.sfx.beep();
      k.sfx.print();
      if (!W.cars.some((c) => c.ph !== 'out')) spawn(W);
    }
  },
  event(ev, t, k) {
    const W = st(k);
    /* 券を取る: 車が発券口の前に着いていれば、すぐに手をのばす（着く前なら着いてから） */
    if (ev === 'take' && t) W.want = true;
  },
  frame,
};
