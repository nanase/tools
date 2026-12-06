/**
 * 押しボタン式信号機の絵: 斜め上から見下ろした横断歩道（2026-11-28 の案 b、ユーザーの判断）。
 * 道路は Y 0〜7（左側通行の 2 車線）、歩道は Y −3〜0（奥）と 7〜10（手前、高さ 0.15）、横断歩道は X 0〜4 [m]。
 * 車は青の間だけ流れ、黄で止まりきれない車だけが通り抜ける。人は押しボタン箱の柱の脇で待ち、歩行者 青で渡る。
 * 人が横断歩道にいる間は、どの車も横断歩道に入らない
 */
import { parkMillerStep } from '../../lib/rng';
import { CX, CY, f1, f3, iso, type Pt, palette, seg } from './iso';
import type { Kit, Scene } from './kit';

const P = '.sc-xwalk';
const { pt, pa, top, qY, qX, box, mX, mY, cyl } = iso(200, 142);

/* 色。材質は 上・+X・+Y の 3 段（明るい / 暗い） */
const MAT: Record<string, readonly [string, string]> = {
  sw: ['#dfdbd1 #cfcabe #b7b0a2', '#4a4d50 #404346 #34373a'],
  hg: ['#8fb86b #74a052 #5c8541', '#35513b #2b4531 #223728'],
  bd: ['#d6d0c3 #c9c2b3 #bcb4a3', '#3a3e44 #33373c #2b2e33'],
  po: ['#c6cbce #a6acb0 #878d92', '#7a8085 #646a6f #4f5459'],
  hs: ['#7d848a #636a70 #4c5258', '#5d6369 #4b5156 #3a3f43'],
  pb: ['#f8da5e #ebc53c #cba522', '#c2a63f #a99031 #887326'],
  k0: ['#f7f7f4 #e2e2dd #c7c8c3', '#c9cbc8 #b1b3b0 #959794'],
  k1: ['#ea6c5e #d14e41 #ae3b31', '#bb574c #a1453a #83362d'],
  k2: ['#6196d6 #457bbb #346097', '#4d7aaf #3d6394 #304e77'],
  k3: ['#d5dade #b9bfc4 #9aa1a7', '#9ca2a7 #868c91 #6f757a'],
  k4: ['#73937e #5b7a64 #475f4f', '#577260 #476150 #394d40'],
};
const ONE: Record<string, readonly [string, string]> = {
  gr: ['#b9cd9a', '#1f2a24'],
  rd: ['#72777c', '#2f3337'],
  sh: ['#5d6267', '#222528'],
  mk: ['#f3f3ed', '#a6abae'],
  tc: ['#e8c136', '#8b7529'],
  jt: ['#cbc6ba', '#3e4144'],
  gl: ['#a9c8d7', '#2c3b46'],
  win: ['#9fbdcc', '#d9b966'],
  sign: ['#c8614a', '#8a4636'],
  door: ['#5e666d', '#2a2e33'],
  ty: ['#26292c', '#0e1012'],
  hub: ['#8e9499', '#555b60'],
  tl: ['#b8372e', '#7c2a23'],
  tlb: ['#ff4636', '#ff5a48'],
  hl: ['#fff4cf', '#fff2b0'],
  lg0: ['#27352f', '#17211d'],
  ly0: ['#3c3526', '#252017'],
  lr0: ['#3d2828', '#261919'],
  lg: ['#10c8a1', '#2ff0c4'],
  ly: ['#ffb21a', '#ffc33e'],
  lr: ['#ff3b2f', '#ff5446'],
  hg2: ['#c4f2e5', '#1f6b5a'],
  hy2: ['#ffe6a6', '#7a5b14'],
  hr2: ['#ffcbc4', '#7a231c'],
  lens: ['#1c2023', '#0c0e10'],
  pic0: ['#3b4146', '#24282b'],
  pw0: ['#2b2f33', '#17191b'],
  pw: ['#ff5a36', '#ff6c47'],
  plate: ['#f4f4ef', '#b5b8b4'],
  btn: ['#e6e6e0', '#9da19e'],
  btnp: ['#ffd84a', '#ffd84a'],
  sk: ['#efc6a0', '#b8957a'],
  hr: ['#3b2b22', '#1d1714'],
  pn: ['#3d4552', '#2a3039'],
  s0: ['#d9574a', '#a84a40'],
  s1: ['#3f7fc4', '#35679e'],
  s2: ['#e3a53a', '#b08434'],
  s3: ['#4f9a6b', '#3e7a55'],
};
const CSS = `${palette(P, MAT, ONE)}
${P} .gr{fill:var(--gr)}${P} .rd{fill:var(--rd)}${P} .sh{fill:var(--sh)}${P} .mk{fill:var(--mk)}${P} .tc{fill:var(--tc)}
${P} .jt{stroke:var(--jt);stroke-width:.7}${P} .gl{fill:var(--gl)}${P} .win{fill:var(--win)}${P} .sign{fill:var(--sign)}${P} .door{fill:var(--door)}
${P} .ty{fill:var(--ty)}${P} .hub{fill:var(--hub)}${P} .tl{fill:var(--tl)}${P} .brk .tl{fill:var(--tlb)}${P} .hl{fill:var(--hl)}
${P} .arm{fill:none;stroke:var(--po-y);stroke-width:3.2;stroke-linecap:round}${P} .hang{stroke:var(--po-y);stroke-width:2.2}${P} .hdr{fill:none;stroke:var(--hs-y);stroke-width:1;stroke-linejoin:round}
${P} .lamp .gl2,${P} .lamp .halo{display:none}${P} .lamp.on .gl2,${P} .lamp.on .halo{display:inline}${P} .gl2{fill:#fff}
${P} .lamp[data-l="g"] .ln{fill:var(--lg0)}${P} .lamp[data-l="y"] .ln{fill:var(--ly0)}${P} .lamp[data-l="r"] .ln{fill:var(--lr0)}
${P} .lamp.on[data-l="g"] .ln{fill:var(--lg)}${P} .lamp.on[data-l="y"] .ln{fill:var(--ly)}${P} .lamp.on[data-l="r"] .ln{fill:var(--lr)}
${P} .lamp[data-l="g"] .halo{fill:var(--hg2)}${P} .lamp[data-l="y"] .halo{fill:var(--hy2)}${P} .lamp[data-l="r"] .halo{fill:var(--hr2)}
${P} .lens{fill:var(--lens)}${P} .pfg{fill:var(--pic0)}${P} .pfg.on[data-l="pr"]{fill:var(--lr)}${P} .pfg.on[data-l="pg"]{fill:var(--lg)}
${P} .pbw{fill:var(--pw0)}${P} .pbw.on{fill:var(--pw)}${P} .plate{fill:var(--plate);stroke:none}${P} .pbr{fill:var(--pw0)}${P} .pbb{fill:var(--btn)}${P} .pbb.on{fill:var(--btnp)}
${P} .pl{stroke:var(--pn);stroke-width:3;stroke-linecap:round}${P} .pa{stroke-width:2.4;stroke-linecap:round}${P} .ps{fill:var(--sk)}${P} .ph,${P} .phb{fill:var(--hr)}
${P} .pp .phb{display:none}${P} .pp.bk .phb{display:inline}${P} .pp.bk .ph{display:none}
${[0, 1, 2, 3].map((i) => `${P} .pp.c${i} .pt{fill:var(--s${i})}${P} .pp.c${i} .pa{stroke:var(--s${i})}`).join('')}
${P} .mgbg{fill:var(--gr)}${P} .mgr{fill:none;stroke:var(--ink-2);stroke-width:1.6}${P} .ld{stroke:var(--ink-2);stroke-width:1.2}
${P} .hit:focus-visible>*{stroke:none}${P} .hit:focus-visible .mgr{stroke:var(--ink);stroke-width:2.6}`;

/* 場面の寸法 [m] */
const SWZ = 0.15;
function ground(): string {
  let s = '<rect class="gr" width="480" height="300"/>';
  /* 奥の建物（平屋根の店） */
  s += box('bd', -40, -18, 0, 12, -5.5, 3.6);
  s += `<g transform="${mY(12, -5.5, 3.6)}">`;
  s += '<rect class="sign" x="0" y="0.35" width="52" height="0.55"/>';
  for (let u = 1.5; u < 22; u += 3.2) s += `<rect class="win" x="${u}" y="1.25" width="2.8" height="1.75"/>`;
  s += '<rect class="door" x="11.1" y="1.25" width="1.4" height="2.35"/></g>';
  /* 植え込み（奥） */
  s += box('hg', -40, -3.8, 0, 40, -3.15, 0.7);
  /* 奥の歩道 */
  s += qY('sw fy', 0, -40, 40, 0, SWZ) + top('sw ft', -40, -3, 40, 0, SWZ);
  for (let x = -24; x <= 24; x++) s += seg('jt', pt(x, -3, SWZ), pt(x, 0, SWZ));
  /* 車道 */
  s += top('rd', -40, 0, 40, 7);
  /* 横断歩道: 縞は道路に沿う向き（幅 45 cm、間 50 cm、長さ 4 m） */
  for (let k = 0; k < 7; k++) s += top('mk', 0, 0.43 + k * 0.95, 4, 0.88 + k * 0.95);
  /* 停止線（奥の車線は X 6 の手前、手前の車線は X −2 の奥） */
  s += top('mk', 6, 0.15, 6.45, 3.38) + top('mk', -2.45, 3.62, -2, 6.85);
  /* 中央線と外側線 */
  s += top('mk', -40, 3.42, -2.45, 3.58) + top('mk', 6.45, 3.42, 40, 3.58);
  s +=
    top('mk', -40, 0.22, 0, 0.36) +
    top('mk', 4, 0.22, 40, 0.36) +
    top('mk', -40, 6.64, 0, 6.78) +
    top('mk', 4, 6.64, 40, 6.78);
  /* 手前の歩道（車道側の段の面は見えない） */
  s += top('sw ft', -40, 7, 40, 10, SWZ) + qY('sw fy', 10, -40, 40, 0, SWZ);
  for (let x = -24; x <= 24; x++) s += seg('jt', pt(x, 7, SWZ), pt(x, 10, SWZ));
  /* 点字ブロック（横断歩道の口） */
  s += top('tc', 0.2, 7.12, 3.8, 7.45, SWZ) + top('tc', 0.2, -0.45, 3.8, -0.12, SWZ);
  return s;
}

/* 車両用灯器（奥の歩道の柱から腕で奥の車線の上へ張り出す。+X を向く。左から 青・黄・赤） */
const VH = { xb: -1.1, xf: -0.78, y0: 0.5, y1: 3.1, z0: 4.4, z1: 5.3 };
function vhead(): string {
  const { xb, xf, y0, y1, z0, z1 } = VH;
  let s = box('hs', xb, y0, z0, xf, y1, z1);
  s += `<g transform="${mX(xf, y0, z1)}">`;
  ['g', 'y', 'r'].forEach((c, i) => {
    const u = 0.45 + 0.85 * i;
    s += `<g class="lamp" data-l="${c}"><circle class="halo" cx="${f3(u)}" cy="0.45" r="0.41"/><circle class="ln" cx="${f3(u)}" cy="0.45" r="0.34"/><circle class="gl2" cx="${f3(u - 0.12)}" cy="0.33" r="0.07"/></g>`;
  });
  s += '</g>';
  /* フード: 灯の上半分を囲む庇。奥の縁と手前の縁の間を塗る */
  for (let i = 0; i < 3; i++) {
    const uc = 0.45 + 0.85 * i,
      vc = 0.45,
      R = 0.42,
      dep = 0.12;
    const bk: Pt[] = [],
      fr: Pt[] = [];
    for (let j = 0; j <= 16; j++) {
      const a = -0.25 + ((Math.PI + 0.5) * j) / 16;
      const u = uc - R * Math.cos(a),
        v = vc - R * Math.sin(a);
      bk.push(pt(xf, y0 + u, z1 - v));
      fr.push(pt(xf + dep, y0 + u, z1 - v));
    }
    s += pa('hs ft', [...bk, ...fr.slice().reverse()]);
    s += `<path class="hdr" d="M${fr.map((p) => `${f1(p[0])} ${f1(p[1])}`).join('L')}"/>`;
  }
  return s;
}
/* 歩行者用灯器の人形（0〜1 の枠） */
const STAND =
  '<circle cx="0.5" cy="0.17" r="0.1"/><path d="M0.36 0.31H0.64L0.67 0.62H0.6V0.94H0.52V0.66H0.48V0.94H0.4V0.62H0.33Z"/>';
const WALK =
  '<circle cx="0.56" cy="0.15" r="0.1"/><path d="M0.46 0.29L0.62 0.29L0.75 0.5L0.69 0.54L0.6 0.42L0.6 0.58L0.77 0.9L0.68 0.94L0.53 0.66L0.41 0.94L0.32 0.9L0.45 0.6L0.45 0.42L0.37 0.55L0.31 0.51Z"/>';
/* 奥の柱: 歩行者用灯器（+Y を向く。上が赤、下が青）と、車両用灯器の腕 */
const FP = { x: -0.8, y: -0.75 };
const PH = { x0: -1.28, x1: -0.33, yb: -0.62, yf: -0.27 };
function farPole(): string {
  const { x0, x1, yb, yf } = PH;
  let s = cyl('po', FP.x, FP.y, 0.1, 0, 5.6);
  /* 腕は灯器の上を通し、2 本の吊り金具で灯器を下げる */
  s += vhead();
  s += seg('arm', pt(FP.x, FP.y, 5.5), pt(-0.94, 2.75, 5.5));
  for (const y of [1.0, 2.6]) s += seg('hang', pt(-0.94, y, 5.5), pt(-0.94, y, 5.3));
  const lv: readonly (readonly [number, number, string, string])[] = [
    [2.2, 3.15, 'g', WALK],
    [3.2, 4.15, 'r', STAND],
  ];
  for (const [zb, zt, c, fig] of lv) {
    s += box('hs', x0, yb, zb, x1, yf, zt);
    s += `<g transform="${mY(x1, yf, zt)}"><rect class="lens" x="0.08" y="0.08" width="0.79" height="0.79" rx="0.05"/><g class="pfg" data-l="p${c}" transform="translate(0.13 0.11) scale(0.7 0.72)">${fig}</g></g>`;
  }
  for (const [, zt] of lv) s += box('hs', x0 - 0.03, yf, zt - 0.05, x1 + 0.03, yf + 0.22, zt);
  return s;
}
/* 押しボタン箱（手前の柱、+X を向く。上に「おまちください」の表示、下に押しボタン） */
const PB = { xb: -0.72, xf: -0.5, y0: 7.35, y1: 7.85, z0: 0.95, z1: 1.65 };
function pbox(): string {
  const { xb, xf, y0, y1, z0, z1 } = PB;
  return (
    box('pb', xb, y0, z0, xf, y1, z1) +
    `<g transform="${mX(xf, y0, z1)}"><rect class="pbw" data-l="wt" x="0.07" y="0.08" width="0.36" height="0.14" rx="0.02"/><rect class="plate" x="0.08" y="0.3" width="0.34" height="0.32" rx="0.03"/><circle class="pbr" cx="0.25" cy="0.46" r="0.1"/><circle class="pbb" data-l="bt" cx="0.25" cy="0.46" r="0.07"/></g>`
  );
}
const NP = { x: -0.8, y: 7.6 };
const nearPole = (): string =>
  `${cyl('po', NP.x, NP.y, 0.1, 0, 3.2)}<g class="hit" data-ev="push" aria-hidden="true">${pbox()}</g>`;

/* 拡大の丸（押しボタン箱） */
const MG = { cx: 438, cy: 259, r: 37, k: 3.0 };
const BC = pt(PB.xf, (PB.y0 + PB.y1) / 2, (PB.z0 + PB.z1) / 2);
function mag(): string {
  const { cx, cy, r, k } = MG;
  const dx = BC[0] - cx,
    dy = BC[1] - cy,
    L = Math.hypot(dx, dy);
  const a: Pt = [cx + (dx / L) * r, cy + (dy / L) * r],
    b: Pt = [BC[0] - (dx / L) * 11, BC[1] - (dy / L) * 11];
  let inner = top('rd', -6, 0, 6, 7) + top('sw ft', -6, 7, 6, 10, SWZ) + top('tc', 0.2, 7.12, 3.8, 7.45, SWZ);
  for (let x = -4; x <= 3; x++) inner += seg('jt', pt(x, 7, SWZ), pt(x, 10, SWZ));
  inner += cyl('po', NP.x, NP.y, 0.1, 0, 3.2) + pbox();
  return `<clipPath id="xwalk-mag"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath>${seg('ld', a, b)}<circle class="mgr" cx="${f1(BC[0])}" cy="${f1(BC[1])}" r="11"/>
<g class="hit" data-ev="push" role="button" tabindex="0" aria-label="ボタンを押す"><circle class="mgbg" cx="${cx}" cy="${cy}" r="${r}"/><g clip-path="url(#xwalk-mag)"><g transform="translate(${cx} ${cy}) scale(${k}) translate(${f1(-BC[0])} ${f1(-BC[1])})">${inner}</g></g><circle class="mgr" cx="${cx}" cy="${cy}" r="${r}"/></g>`;
}

/* 車。奥の車線（Y 1.75、−X へ進む・後ろが見える）と手前の車線（Y 5.25、+X へ進む・前が見える） */
const CL = 4.4;
const LANES = [
  { yc: 1.75, fwdPlusX: false, slots: [0, 1, 2, 3, 4] },
  { yc: 5.25, fwdPlusX: true, slots: [3, 0, 4, 2, 1] },
];
function carSvg(k: number, yc: number, fwdPlusX: boolean): string {
  const y0 = yc - 0.85,
    y1 = yc + 0.85;
  let s = top('sh', -0.12, y0 - 0.05, CL + 0.12, y1 + 0.1);
  s += box(`k${k}`, 0, y0, 0.3, CL, y1, 0.95);
  const c0 = fwdPlusX ? 0.75 : 1.45,
    c1 = c0 + 2.2;
  s += box(`k${k}`, c0, y0 + 0.1, 0.95, c1, y1 - 0.1, 1.52);
  s += qY('gl', y1 - 0.1, c0 + 0.14, c1 - 0.14, 1.0, 1.44);
  s += qY(`k${k} fy`, y1 - 0.1, (c0 + c1) / 2 - 0.06, (c0 + c1) / 2 + 0.06, 1.0, 1.44);
  s += qX('gl', c1, y0 + 0.22, y1 - 0.22, 1.0, 1.44);
  for (const wx of [0.85, CL - 0.85])
    s += `<g transform="${mY(wx, y1 + 0.01, 0.33)}"><circle class="ty" r="0.33"/><circle class="hub" r="0.13"/></g>`;
  const lc = fwdPlusX ? 'hl' : 'tl';
  s += qX(lc, CL, y0 + 0.12, y0 + 0.45, 0.62, 0.8) + qX(lc, CL, y1 - 0.45, y1 - 0.12, 0.62, 0.8);
  return s;
}
/* 人（足もとを 0,0 とする。高さ約 1.7 m = 34 px） */
const person = (i: number): string =>
  `<g class="pp c${i % 4}" data-p="${i}" display="none"><line class="pl" data-k="l1"/><line class="pl" data-k="l2"/><line class="pa" data-k="a2"/><path class="pt" d="M-4 -28.6Q-4 -30.2 -2.4 -30.2H2.4Q4 -30.2 4 -28.6V-15H-4Z"/><line class="pa" data-k="a1"/><circle class="ps" cy="-33.6" r="3.7"/><path class="ph" d="M-3.9 -33.4A3.9 3.9 0 0 1 3.9 -33.4Q0 -35.4 -3.9 -33.4Z"/><circle class="phb" cy="-33.8" r="3.8"/></g>`;

function svg(): string {
  let dyn = '';
  LANES.forEach((L, n) => {
    L.slots.forEach((k, j) => {
      dyn += `<g data-car="${n * 5 + j}" display="none">${carSvg(k, L.yc, L.fwdPlusX)}</g>`;
    });
  });
  for (let i = 0; i < 4; i++) dyn += person(i);
  dyn += `<g data-np>${nearPole()}</g><g data-fp>${farPole()}</g>`;
  return `${ground()}<g data-dyn>${dyn}</g>${box('hg', -40, 10.25, 0, 40, 10.85, 0.6)}${mag()}`;
}

/* ---------- 動き ---------- */
const VMAX = 8,
  DEC = 4.5,
  ACC = 2.6;
/** 人の道筋: [X, Y, 印]。c 待つ所・x 車道に出る所・y 車道を出る所・e 去る所 */
type Way = readonly [number, number, string?];
const PATH: Record<'N' | 'F', readonly Way[]> = {
  N: [
    [-9, 9.2],
    [-1.2, 9.2],
    [-0.4, 8.35, 'c'],
    [0.5, 7.45, 'x'],
    [0.9, -0.15, 'y'],
    [1.3, -1.9],
    [15, -1.9, 'e'],
  ],
  F: [
    [-14, -1.6],
    [2.4, -1.6],
    [3.5, -1.05, 'c'],
    [3.4, -0.2, 'x'],
    [3.1, 7.2, 'y'],
    [3.7, 8.3],
    [14, 8.3, 'e'],
  ],
};
/* 横断歩道に掛かる車の前の端の範囲 [m]（両車線とも同じ） */
const XW0 = 2.6,
  XW1 = 2.6 + 4 + CL;
/* 車線: s は停止位置からの進み [m]（負は手前）。x0 は車の後ろの端の X。s0・s1 は画面に入る前・出た後の s */
interface LaneGeo {
  x0: (s: number) => number;
  ys: readonly [number, number];
  s0: number;
  s1: number;
}
const LS: LaneGeo[] = [
  { x0: (s) => 6.6 - s, ys: [0.9, 2.6], s0: 0, s1: 0 },
  { x0: (s) => -2.6 + s - CL, ys: [4.4, 6.1], s0: 0, s1: 0 },
];
/* 画面の外に出る s を求める */
function offscreen(G: LaneGeo, s: number): boolean {
  const x0 = G.x0(s);
  let a = 1e9,
    b = -1e9,
    c = 1e9,
    d = -1e9;
  for (const X of [x0, x0 + CL])
    for (const Y of G.ys)
      for (const Z of [0, 1.6]) {
        const [x, y] = pt(X, Y, Z);
        a = Math.min(a, x);
        b = Math.max(b, x);
        c = Math.min(c, y);
        d = Math.max(d, y);
      }
  return b < -4 || a > 484 || d < -4 || c > 304;
}
for (const G of LS) {
  let s = 0;
  while (!offscreen(G, s)) s -= 0.5;
  G.s0 = s - 1;
  s = 0;
  while (!offscreen(G, s)) s += 0.5;
  G.s1 = s + 1;
}

interface Car {
  slot: number;
  s: number;
  v: number;
  commit: boolean;
  /** 止まるときの減速 [m/s²] */
  D?: number;
  /** ブレーキランプを点けているか */
  b?: boolean;
}
interface Lane {
  cars: Car[];
  t: number;
  nx: number;
}
interface Ped {
  side: 'N' | 'F';
  slot: number;
  x: number;
  y: number;
  i: number;
  wait: boolean;
  cross: boolean;
  road?: boolean;
  gone?: boolean;
  ph: number;
  ux: number;
  uy: number;
  col: number;
}
/** 場面の動きの値（an.xw に持つ） */
interface XwState {
  T: number;
  seed: number;
  pc: number;
  ls: string;
  /** 車両用の灯の前の色 */
  lc?: string;
  pgT: number;
  press: number;
  btn: number;
  /** 誘導音を次に鳴らす時刻 [ms] */
  nb: number;
  lanes: Lane[];
  ped: Ped[];
  q: { side: 'N' | 'F'; at: number }[];
}
interface Refs {
  dyn: SVGGElement;
  cars: SVGGElement[];
  pp: { g: SVGGElement; l1: SVGLineElement; l2: SVGLineElement; a1: SVGLineElement; a2: SVGLineElement; st: string }[];
  np: SVGGElement;
  fp: SVGGElement;
  lamps: SVGGElement[];
  pr: Element[];
  pg: Element[];
  wt: Element[];
  bt: Element[];
  order: string;
  sig: string;
}
const rnd = (W: XwState): number => {
  W.seed = parkMillerStep(W.seed);
  return (W.seed - 1) / 2147483646;
};
const cache = new WeakMap<SVGSVGElement, Refs>();
const one = <T extends Element>(r: ParentNode, s: string): T => r.querySelector(s) as T;
function bind(svg: SVGSVGElement): Refs {
  const R: Refs = {
    dyn: one(svg, '[data-dyn]'),
    cars: [...svg.querySelectorAll<SVGGElement>('[data-car]')],
    pp: [...svg.querySelectorAll<SVGGElement>('.pp')].map((g) => ({
      g,
      l1: one(g, '[data-k=l1]'),
      l2: one(g, '[data-k=l2]'),
      a1: one(g, '[data-k=a1]'),
      a2: one(g, '[data-k=a2]'),
      st: '',
    })),
    np: one(svg, '[data-np]'),
    fp: one(svg, '[data-fp]'),
    lamps: [...svg.querySelectorAll<SVGGElement>('.lamp')],
    pr: [...svg.querySelectorAll('[data-l="pr"]')],
    pg: [...svg.querySelectorAll('[data-l="pg"]')],
    wt: [...svg.querySelectorAll('[data-l="wt"]')],
    bt: [...svg.querySelectorAll('[data-l="bt"]')],
    order: '',
    sig: '',
  };
  cache.set(svg, R);
  return R;
}
function mkPed(W: XwState, side: 'N' | 'F', waiting: boolean): void {
  const pth = PATH[side];
  const ci = pth.findIndex((w) => w[2] === 'c');
  const used = new Set(W.ped.map((p) => p.slot));
  let slot = 0;
  while (used.has(slot)) slot++;
  if (slot > 3) return;
  const w = waiting ? pth[ci] : pth[0];
  W.ped.push({
    side,
    slot,
    x: w[0],
    y: w[1],
    i: waiting ? ci + 1 : 1,
    wait: waiting,
    cross: false,
    ph: 0,
    ux: 0,
    uy: 0,
    col: W.pc++ % 4,
  });
}
function init(): XwState {
  const W: XwState = {
    T: 0,
    seed: 12345,
    pc: 0,
    ls: '',
    pgT: -99,
    press: -99,
    btn: -99,
    nb: 0,
    lanes: [
      {
        cars: [
          { slot: 0, s: -9, v: VMAX, commit: false },
          { slot: 1, s: 5, v: VMAX, commit: false },
        ],
        t: 1.4,
        nx: 2,
      },
      {
        cars: [
          { slot: 0, s: -6, v: VMAX, commit: false },
          { slot: 1, s: 8, v: VMAX, commit: false },
        ],
        t: 2.2,
        nx: 2,
      },
    ],
    ped: [],
    q: [],
  };
  mkPed(W, 'N', true);
  mkPed(W, 'F', true);
  return W;
}
const st = (k: Kit): XwState => {
  if (!k.an.xw) k.an.xw = init();
  return k.an.xw as XwState;
};
const setCls = (els: readonly Element[], cls: string, on: boolean): void => {
  for (const e of els) e.classList.toggle(cls, on);
};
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

function frame(svg: SVGSVGElement, s: string, now: number, k: Kit): void {
  const W = st(k);
  const R = cache.get(svg) ?? bind(svg);
  const dt = Math.min(60, k.dt || 16) / 1000;
  W.T += dt;
  if (W.ls !== s) {
    if (s === 'pg') W.pgT = W.T;
    W.ls = s;
  }
  /* 歩行者 青の間は誘導音 */
  if (s === 'pg' && now > W.nb) {
    k.sfx.piyo();
    W.nb = now + 700;
  }
  /* 灯 */
  const cs = s === 'cg' || s === 'cw' ? 'g' : s === 'cy' ? 'y' : 'r';
  const pw = s === 'pg' || s === 'pf';
  const pgOn = s === 'pg' || (s === 'pf' && Math.floor(now / 400) % 2 === 0);
  const wOn = s === 'cw' || s === 'cy';
  const bOn = W.T - W.btn < 0.3;
  const sig = `${cs}${pw}${pgOn}${wOn}${bOn}`;
  if (sig !== R.sig) {
    R.sig = sig;
    for (const l of R.lamps) l.classList.toggle('on', l.dataset.l === cs);
    setCls(R.pr, 'on', !pw);
    setCls(R.pg, 'on', pgOn);
    setCls(R.wt, 'on', wOn);
    setCls(R.bt, 'on', bOn);
  }
  /* 車: 青のあいだ流れる。青から変わった時点で停止線の直前を速く走っている車だけ通り抜ける。
     通り抜けの判定は青から変わるときだけ行う（黄から赤で判定し直すと、停止線で止まった車が赤で走り出す） */
  if (W.lc !== cs) {
    for (const L of W.lanes)
      for (const c of L.cars) {
        if (cs === 'g') {
          c.commit = false;
          c.D = DEC;
        } else if (W.lc === 'g' || W.lc === undefined) {
          c.commit = c.s < 0 && -c.s < 1.2 && c.v > 3;
          c.D = c.s < 0 && !c.commit ? Math.min(9, Math.max(DEC, (c.v * c.v) / (2 * -c.s))) : DEC;
        }
      }
    W.lc = cs;
  }
  /* 横断歩道を渡っている人（歩き出してから向こうの歩道に着くまで）がいれば、どの車も横断歩道に入らない */
  const pedOn = W.ped.some((p) => p.cross);
  const items: Item[] = [];
  W.lanes.forEach((L, n) => {
    const G = LS[n];
    L.cars.sort((a, b) => b.s - a.s);
    L.cars.forEach((c, i) => {
      let lim = Number.POSITIVE_INFINITY;
      if (i > 0) lim = L.cars[i - 1].s - CL - 1.8 - c.s;
      /* 止まる位置は停止線の 0.1 m 手前（速さの刻みで線をわずかに越えないように） */
      if (cs !== 'g' && c.s <= 0 && !c.commit) lim = Math.min(lim, -0.1 - c.s);
      if (pedOn && c.s < XW0) lim = Math.min(lim, c.s <= 0 ? -0.1 - c.s : XW0 - 0.15 - c.s);
      const vt = Math.min(VMAX, Math.sqrt(2 * (c.D || DEC) * Math.max(0, lim)));
      c.v = vt < c.v ? vt : Math.min(vt, c.v + ACC * dt);
      c.s += c.v * dt;
    });
    L.cars = L.cars.filter((c) => c.s < G.s1);
    L.t -= dt;
    if (L.t <= 0) {
      const last = L.cars[L.cars.length - 1];
      const used = new Set(L.cars.map((c) => c.slot));
      if ((!last || last.s - CL - 4 > G.s0) && used.size < 5) {
        while (used.has(L.nx % 5)) L.nx++;
        const v = last ? Math.min(VMAX, Math.max(0, last.v + 2)) : VMAX;
        L.cars.push({ slot: L.nx % 5, s: G.s0, v, commit: false });
        L.nx++;
        L.t = 1.6 + rnd(W) * 2.4;
      } else L.t = 0.3;
    }
    const on = new Set<number>();
    for (const c of L.cars) {
      const el = R.cars[n * 5 + c.slot];
      on.add(c.slot);
      const x0 = G.x0(c.s);
      el.setAttribute('transform', `translate(${f1(-x0 * CX)} ${f1(x0 * CY)})`);
      if (el.getAttribute('display')) el.removeAttribute('display');
      const brk = n === 0 && c.v < VMAX - 0.5;
      if (c.b !== brk) {
        c.b = brk;
        el.classList.toggle('brk', brk);
      }
      items.push({ el, k: `c${n * 5 + c.slot}`, x0, x1: x0 + CL, y0: G.ys[0], y1: G.ys[1] });
    }
    for (let j = 0; j < 5; j++) if (!on.has(j)) R.cars[n * 5 + j].setAttribute('display', 'none');
  });
  /* 人: 押しボタン箱の柱の脇で待ち、歩行者 青で横断歩道の端まで歩いてから渡る（点滅では渡り始めない、渡っている人は急ぐ）。
     停止線を越えた車が横断歩道を出るまでは渡り始めない */
  const carIn = W.lanes.some((L) => L.cars.some((c) => c.s > 0 && c.s < XW1));
  for (const q of W.q) if (W.T >= q.at) mkPed(W, q.side, false);
  W.q = W.q.filter((q) => W.T < q.at);
  for (const p of W.ped) {
    const pth = PATH[p.side];
    let moved = 0;
    if (p.wait) {
      if (s === 'pg' && W.T - W.pgT > 0.15 && W.T - W.pgT < 2.4 && !carIn) {
        p.wait = false;
        p.cross = true;
        W.q.push({ side: p.side, at: W.T + (p.side === 'N' ? 1.0 : 2.4) });
      }
    } else {
      const w = pth[p.i];
      const sp = p.cross ? (s === 'pf' || s === 'cg' ? 2.4 : p.road ? 1.35 : 1.4) : 1.4;
      const dx = w[0] - p.x,
        dy = w[1] - p.y,
        L = Math.hypot(dx, dy),
        step = sp * dt;
      const sx = -(dx - dy) * CX,
        sy = (dx + dy) * CY,
        sl = Math.hypot(sx, sy) || 1;
      p.ux = sx / sl;
      p.uy = sy / sl;
      if (L <= step) {
        p.x = w[0];
        p.y = w[1];
        moved = L;
        if (w[2] === 'x') p.road = true;
        if (w[2] === 'y') p.road = p.cross = false;
        if (w[2] === 'c') p.wait = true;
        if (w[2] === 'e') p.gone = true;
        p.i++;
      } else {
        p.x += (dx / L) * step;
        p.y += (dy / L) * step;
        moved = step;
      }
    }
    p.ph += (moved / 1.25) * Math.PI * 2;
  }
  W.ped = W.ped.filter((p) => !p.gone);
  const usedP = new Set<number>();
  for (const p of W.ped) {
    const V = R.pp[p.slot];
    usedP.add(p.slot);
    const g = V.g;
    const [px, py] = pt(p.x, p.y, p.y < -0.1 || p.y > 7.1 ? SWZ : 0);
    g.setAttribute('transform', `translate(${f1(px)} ${f1(py)}) scale(1.1)`);
    const back = p.wait ? p.side === 'N' : p.uy < -0.05;
    const cls = `pp c${p.col}${back ? ' bk' : ''}`;
    if (V.st !== cls) {
      V.st = cls;
      g.setAttribute('class', cls);
    }
    if (g.getAttribute('display')) g.removeAttribute('display');
    const sw = p.wait ? 0 : 3.2 * Math.sin(p.ph);
    const fx = p.ux * sw,
      fy = p.uy * sw * 0.5;
    const line = (el: SVGLineElement, x1: number, y1: number, x2: number, y2: number) => {
      el.setAttribute('x1', f1(x1));
      el.setAttribute('y1', f1(y1));
      el.setAttribute('x2', f1(x2));
      el.setAttribute('y2', f1(y2));
    };
    line(V.l1, -1.3, -15.5, -1.3 + fx, -1.5 + fy);
    line(V.l2, 1.3, -15.5, 1.3 - fx, -1.5 - fy);
    /* 腕。押した直後は箱の側の腕をボタンへのばす */
    const hand: [number, number][] = [
      [-4.4 - fx * 0.6, -19 - fy * 0.6],
      [4.4 + fx * 0.6, -19 + fy * 0.6],
    ];
    const pr = W.T - W.press;
    if (p.side === 'N' && p.wait && pr < 0.9) {
      const side = BC[0] > px ? 1 : 0,
        sh = side ? 3.6 : -3.6;
      const vx = (BC[0] - px) / 1.1 - sh,
        vy = (BC[1] + 2 - py) / 1.1 + 28,
        vl = Math.hypot(vx, vy),
        e = Math.sin(Math.min(1, pr / 0.9) * Math.PI);
      const reach = Math.min(vl, 13);
      const hx = sh + (vx / vl) * reach,
        hy = -28 + (vy / vl) * reach;
      hand[side] = [hand[side][0] + (hx - hand[side][0]) * e, hand[side][1] + (hy - hand[side][1]) * e];
    }
    line(V.a1, -3.6, -28, hand[0][0], hand[0][1]);
    line(V.a2, 3.6, -28, hand[1][0], hand[1][1]);
    items.push({ el: g, k: `p${p.slot}`, x0: p.x - 0.2, x1: p.x + 0.2, y0: p.y - 0.2, y1: p.y + 0.2 });
  }
  for (let j = 0; j < 4; j++) if (!usedP.has(j)) R.pp[j].g.setAttribute('display', 'none');
  /* 奥行きの順に並べ直す（変わったときだけ） */
  items.push({ el: R.np, k: 'n', x0: -0.9, x1: -0.5, y0: 7.35, y1: 7.85 });
  items.push({ el: R.fp, k: 'f', x0: -1.2, x1: -0.4, y0: -0.85, y1: -0.05 });
  items.sort(cmp);
  const key = items.map((it) => it.k).join(',');
  if (key !== R.order) {
    R.order = key;
    for (const it of items) R.dyn.append(it.el);
  }
}

export const XWALK_ART: Pick<Scene, 'svg' | 'css' | 'event' | 'frame'> = {
  svg,
  css: CSS,
  event(ev, t, k) {
    if (ev !== 'push') return;
    const W = st(k);
    k.sfx.click();
    W.btn = W.T;
    if (t) W.press = W.T;
  },
  frame,
};
