/**
 * ウインカーとハザードの絵: 一時停止の標識のある T 字路の手前で止まった車を後ろ斜め上から（2026-11-29 の案 a、ユーザーの判断）。1 m = 36 px。
 * 運転席は拡大の丸に、運転する人の肩越しに前を見た絵で描く
 */
import { f1, f3, isoAt, type Pt, palette, seg, type Vec3 } from './iso';
import { type Kit, q, qa, type Scene } from './kit';

const P = '.sc-turn';
const ID = 'turn-';
/* 町（1 m = 36 px）。T 字路: 本線は X −9〜−2（Y に沿う 2 車線）。車は脇道（Y 0〜5）を −X へ進み、本線の手前の停止線で止まる */
const W = isoAt(252, 146, 36);

/* 色。材質は 上・+X・+Y の 3 段（明るい / 暗い） */
const MAT: Record<string, readonly [string, string]> = {
  sw: ['#dfdbd1 #cfcabe #b7b0a2', '#4a4d50 #404346 #34373a'],
  hg: ['#8fb86b #74a052 #5c8541', '#35513b #2b4531 #223728'],
  bd: ['#d6d0c3 #c9c2b3 #bcb4a3', '#3a3e44 #33373c #2b2e33'],
  wl: ['#c9c5bc #b3aea3 #9d978b', '#4d5054 #43464a #393c40'],
  k0: ['#f7f7f4 #e2e2dd #c7c8c3', '#c9cbc8 #b1b3b0 #959794'],
  k1: ['#ea6c5e #d14e41 #ae3b31', '#bb574c #a1453a #83362d'],
  k2: ['#6196d6 #457bbb #346097', '#4d7aaf #3d6394 #304e77'],
  bm: ['#4a5056 #3c4146 #30353a', '#33373b #2a2e32 #222528'],
  da: ['#bdb6a8 #a59e90 #8f887b', '#4a4f55 #3f444a #353a3f'],
  mh: ['#43484d #383d42 #2d3135', '#2e3236 #26292d #1e2124'],
  st: ['#50565c #42484e #353a3f', '#3d4247 #33383d #2a2e32'],
};
const ONE: Record<string, readonly [string, string]> = {
  gr: ['#b9cd9a', '#1f2a24'],
  rd: ['#72777c', '#2f3337'],
  sh: ['#5d6267', '#222528'],
  mk: ['#f3f3ed', '#a6abae'],
  jt: ['#cbc6ba', '#3e4144'],
  gl: ['#a9c8d7', '#2c3b46'],
  win: ['#9fbdcc', '#d9b966'],
  sign: ['#c8614a', '#8a4636'],
  door: ['#5e666d', '#2a2e33'],
  ty: ['#26292c', '#0e1012'],
  hub: ['#8e9499', '#555b60'],
  tl: ['#b8372e', '#7c2a23'],
  hl: ['#fff4cf', '#fff2b0'],
  pl: ['#f4f4ef', '#b5b8b4'],
  am0: ['#b98545', '#5e4529'],
  am: ['#ffa21a', '#ffb43a'],
  amh: ['#ffe2a6', '#8a6418'],
  ar0: ['#34433b', '#243029'],
  ar: ['#22d47c', '#3cf09a'],
  mp: ['#16191c', '#0b0c0e'],
  mn: ['#c9d0d6', '#9aa3aa'],
  hzr: ['#c9362c', '#b8362c'],
  hzl: ['#ff3d2b', '#ff5a48'],
  hzb: ['#e9e7e1', '#a5a9a6'],
  wh: ['#2a2f33', '#14171a'],
  spo: ['#9aa0a5', '#6d7378'],
  sgw: ['#f6f6f1', '#c9cbc8'],
  sgr: ['#d63a2f', '#b5352c'],
  scr: ['#22303a', '#0e1317'],
};
const CSS = `${palette(P, MAT, ONE)}
${P} .gr{fill:var(--gr)}${P} .rd{fill:var(--rd)}${P} .sh{fill:var(--sh)}${P} .mk{fill:var(--mk)}${P} .jt{stroke:var(--jt);stroke-width:.7}
${P} .gl{fill:var(--gl)}${P} .win{fill:var(--win)}${P} .sign{fill:var(--sign)}${P} .door{fill:var(--door)}${P} .ty{fill:var(--ty)}${P} .hub{fill:var(--hub)}
${P} .tl{fill:var(--tl)}${P} .hl{fill:var(--hl)}${P} .pl{fill:var(--pl)}
${P} .tn{fill:var(--am0)}${P} .tn.on{fill:var(--am)}${P} .tnh{fill:var(--amh);display:none}${P} .tnh.on{display:inline}
${P} .ar{fill:var(--ar0)}${P} .ar.on{fill:var(--ar)}${P} .mp{fill:var(--mp)}${P} .mn{fill:none;stroke:var(--mn);stroke-width:1.4}${P} .mnd{fill:var(--mn)}
${P} .hzt{fill:none;stroke:var(--hzr);stroke-width:1.5;stroke-linejoin:round}${P} .hzt.on{stroke:var(--hzl)}${P} .hzf{fill:var(--hzb)}${P} .hzf.on{fill:#fff1d6}
${P} .whl{fill:none;stroke:var(--wh);stroke-width:5.5;stroke-linejoin:round}${P} .whs{stroke:var(--wh);stroke-width:4;stroke-linecap:round}${P} .whc{fill:var(--wh)}
${P} .stk{stroke:var(--wh);stroke-width:4.5;stroke-linecap:round}${P} .stn{fill:var(--wh)}
${P} .spo{stroke:var(--spo);stroke-width:2.4}${P} .sgw{fill:var(--sgw)}${P} .sgr{fill:var(--sgr)}${P} .sgt{fill:var(--sgw);font-weight:700}${P} .cpn{fill:var(--mh-x)}${P} .vent{fill:var(--mp)}${P} .scr{fill:var(--scr)}${P} .whp{fill:var(--st-t)}
${P} .mgr{fill:none;stroke:var(--ink-2);stroke-width:1.6}${P} .ld{stroke:var(--ink-2);stroke-width:1.2}
${P} .hz0{fill:transparent}${P} .fr{fill:none;stroke:none}${P} .hit{cursor:pointer}${P} .hit:focus-visible{outline:none}${P} .hit:focus-visible .fr{stroke:var(--ink);stroke-width:2}`;

const SWZ = 0.15;
function town(): string {
  const { top, qY, qX, box, mX, mY, pt } = W;
  let s = '<rect class="gr" width="480" height="300"/>';
  /* 本線の向こうの店と植え込み */
  s += box('bd', -30, -40, 0, -11.8, 40, 3.6);
  s += `<g transform="${mX(-11.8, -40, 3.6)}"><rect class="sign" x="30" y="0.35" width="80" height="0.55"/>`;
  for (let u = 31.5; u < 60; u += 3.2) s += `<rect class="win" x="${u}" y="1.25" width="2.8" height="1.75"/>`;
  s += '<rect class="door" x="44.3" y="1.25" width="1.4" height="2.35"/></g>';
  s += box('hg', -11.7, -40, 0, -11.1, 40, 0.7);
  /* 道路 */
  s += top('rd', -9, -40, -2, 40) + top('rd', -2, 0, 40, 5);
  /* 歩道（本線の両側。手前は脇道の口で切れる） */
  s += top('sw ft', -11, -40, -9, 40, SWZ) + qX('sw fx', -9, -40, 40, 0, SWZ);
  s +=
    top('sw ft', -2, -40, 0, 0, SWZ) +
    qY('sw fy', 0, -2, 0, 0, SWZ) +
    top('sw ft', -2, 5, 0, 40, SWZ) +
    qX('sw fx', 0, 5, 40, 0, SWZ);
  for (let y = -14; y <= 14; y++) {
    if (y < 0 || y > 5) s += seg('jt', pt(-2, y, SWZ), pt(0, y, SWZ));
    s += seg('jt', pt(-11, y, SWZ), pt(-9, y, SWZ));
  }
  /* 白線: 本線の中央線と外側線、脇道の停止線 */
  s += top('mk', -5.58, -40, -5.42, 40) + top('mk', -8.78, -40, -8.64, 40);
  s += top('mk', -2.36, -40, -2.22, -0.3) + top('mk', -2.36, 5.3, -2.22, 40);
  s += top('mk', 0.25, 0.15, 0.7, 2.5);
  /* 左の角の家（ブロック塀の奥） */
  s += box('bd', 2.6, -11, 0, 12, -2.4, 5.8);
  s += `<g transform="${mY(12, -2.4, 5.8)}">`;
  for (const u of [1.2, 4.2, 7.0])
    s += `<rect class="win" x="${u}" y="0.9" width="1.6" height="1.2"/><rect class="win" x="${u}" y="3.6" width="1.6" height="1.2"/>`;
  s += `</g><g transform="${mX(12, -11, 5.8)}">`;
  for (const u of [2.0, 5.5])
    s += `<rect class="win" x="${u}" y="0.9" width="1.6" height="1.2"/><rect class="win" x="${u}" y="3.6" width="1.6" height="1.2"/>`;
  s += '</g>';
  s += box('wl', 0.3, -40, 0, 0.5, -0.5, 0.9) + box('wl', 0.3, -0.5, 0, 40, -0.3, 0.9);
  /* 右の角の生け垣 */
  s += box('hg', 0.3, 5.3, 0, 40, 5.8, 0.9);
  return s;
}
/* 一時停止の標識（脇道の左の端、停止線の手前。脇道から来る車へ向ける）: 赤い逆三角に白い縁と「止まれ」 */
function stopSign(): string {
  const X = 0.12,
    Y = -0.12;
  const [x, y0] = W.pt(X, Y, 0),
    y1 = W.pt(X, Y, 2.55)[1];
  return `<line class="spo" x1="${f1(x)}" y1="${f1(y0)}" x2="${f1(x)}" y2="${f1(y1)}"/><g transform="${W.mX(X + 0.03, Y - 0.4, 2.62)}"><path class="sgw" d="M0 0H0.8L0.4 0.69Z"/><path class="sgr" d="M0.075 0.045H0.725L0.4 0.6Z"/><text class="sgt" x="0.4" y="0.24" text-anchor="middle" font-size="0.15">止まれ</text></g>`;
}

/* 本線を通る車（Y に沿って進む）。y は後ろの端 */
const CLN = 4.4;
function carY(k: string, xc: number, fwdMinusY: boolean): string {
  const { top, qY, qX, box, mX } = W;
  const x0 = xc - 0.85,
    x1 = xc + 0.85;
  let s = top('sh', x0 - 0.05, -0.12, x1 + 0.1, CLN + 0.12);
  s += box(k, x0, 0, 0.3, x1, CLN, 0.95);
  const c0 = fwdMinusY ? 0.75 : 1.45,
    c1 = c0 + 2.2;
  s += box(k, x0 + 0.1, c0, 0.95, x1 - 0.1, c1, 1.52);
  s +=
    qX('gl', x1 - 0.1, c0 + 0.14, c1 - 0.14, 1.0, 1.44) +
    qX(`${k} fx`, x1 - 0.1, (c0 + c1) / 2 - 0.06, (c0 + c1) / 2 + 0.06, 1.0, 1.44);
  s += qY('gl', c1, x0 + 0.22, x1 - 0.22, 1.0, 1.44);
  for (const wy of [0.85, CLN - 0.85])
    s += `<g transform="${mX(x1 + 0.01, wy, 0.33)}"><circle class="ty" r="0.33"/><circle class="hub" r="0.13"/></g>`;
  const lc = fwdMinusY ? 'tl' : 'hl';
  s += qY(lc, CLN, x0 + 0.12, x0 + 0.45, 0.62, 0.8) + qY(lc, CLN, x1 - 0.45, x1 - 0.12, 0.62, 0.8);
  return s;
}

/* 止まった車（Y 0.4〜2.1、X 1.0〜5.4、−X へ進む。後ろの面 +X と右の側面 +Y が見える） */
const CAR = { x0: 1.0, x1: 5.4, y0: 0.4, y1: 2.1 };
function car(): string {
  const { top, qY, qX, box, mX, mY, pa, pt } = W;
  const { x0, x1, y0, y1 } = CAR;
  let s = top('sh', x0 - 0.1, y0 - 0.05, x1 + 0.12, y1 + 0.12);
  s += box('k2', x0, y0, 0.3, x1, y1, 0.95);
  /* キャビン（前の窓は傾く） */
  const c0 = x0 + 1.0,
    c1 = x0 + 3.25,
    cz = 1.5,
    sl = 0.45;
  s += box('k2', c0 + sl, y0 + 0.1, 0.95, c1, y1 - 0.1, cz);
  s += pa('gl', [pt(c0, y0 + 0.1, 0.95), pt(c0, y1 - 0.1, 0.95), pt(c0 + sl, y1 - 0.1, cz), pt(c0 + sl, y0 + 0.1, cz)]);
  s += pa('k2 fy', [pt(c0, y1 - 0.1, 0.95), pt(c0 + sl, y1 - 0.1, 0.95), pt(c0 + sl, y1 - 0.1, cz)]);
  s += qY('gl', y1 - 0.1, c0 + sl + 0.12, c1 - 0.16, 1.0, 1.44);
  s += qY('k2 fy', y1 - 0.1, c0 + 1.3, c0 + 1.4, 1.0, 1.44);
  s += qX('gl', c1, y0 + 0.24, y1 - 0.24, 1.02, 1.44);
  /* 右のドアミラー */
  s += box('k2', c0 + 0.15, y1, 0.98, c0 + 0.35, y1 + 0.2, 1.14);
  /* 車輪と右の側面の方向指示器（前のフェンダー） */
  for (const wx of [x0 + 0.85, x1 - 0.85])
    s += `<g transform="${mY(wx, y1 + 0.01, 0.33)}"><circle class="ty" r="0.33"/><circle class="hub" r="0.13"/></g>`;
  s += `<g transform="${mY(x0 + 1.45, y1 + 0.01, 0.78)}"><rect class="tnh" data-lp="R" x="-0.2" y="-0.08" width="0.4" height="0.22" rx="0.07"/><rect class="tn" data-lp="R" x="-0.12" y="-0.01" width="0.24" height="0.08" rx="0.03"/></g>`;
  /* 前のバンパーの角の方向指示器（右。左の角は車体の向こうで見えない） */
  s += `<g transform="${mY(x0 + 0.02, y1 + 0.01, 0.72)}"><rect class="bm fy" x="-0.45" y="0.16" width="0.45" height="0.2"/><rect class="tnh" data-lp="R" x="-0.37" y="-0.07" width="0.4" height="0.25" rx="0.07"/><rect class="tn" data-lp="R" x="-0.31" y="-0.01" width="0.29" height="0.12" rx="0.03"/></g>`;
  /* 後ろの面: 左右のコンビネーションランプ（外側の橙が方向指示器）、ナンバー、バンパー */
  s += `<g transform="${mX(x1, y0, 0.95)}">`;
  s +=
    '<rect class="bm fx" x="0" y="0.43" width="1.7" height="0.22"/><rect class="pl" x="0.62" y="0.2" width="0.46" height="0.2" rx="0.02"/>';
  for (const side of ['L', 'R']) {
    const ua = side === 'L' ? 0.03 : 1.29,
      ut = side === 'L' ? 0.41 : 1.05;
    s += `<rect class="tnh" data-lp="${side}" x="${f3(ua - 0.14)}" y="-0.1" width="0.66" height="0.46" rx="0.12"/>`;
    s += `<rect class="tl" x="${f3(ut)}" y="0.03" width="0.24" height="0.21" rx="0.02"/>`;
    s += `<rect class="tn" data-lp="${side}" x="${f3(ua)}" y="0.03" width="0.38" height="0.21" rx="0.02"/>`;
  }
  s += '</g>';
  return s;
}

/* 運転席（拡大の丸の中）: 運転する人の肩の後ろから前を見た絵（真後ろから 18° 見下ろす平行投影、1 m = 140 px）。
   国産の右ハンドル車: ハンドルは右の席の前（Y +0.37）で上の側を前へ 25° 傾ける。ハンドルの軸はカバーに包まれ、
   前へ下がりながらダッシュボードへ入る。ウインカーのレバーは軸の右から出る。メーターはハンドルの奥のひさしの下で、
   ハンドルの上半分の内側から見える。ハザードのスイッチは中央の 2 つの送風口の間 */
const MG = { cx: 404, cy: 228, r: 66 };
const CS = 140;
const EL = (18 * Math.PI) / 180;
const YC = 0.2,
  YOFF = 8;
const Q = (X: number, Y: number, Z: number): Pt => [
  MG.cx + (Y - YC) * CS,
  MG.cy + YOFF + (X * Math.sin(EL) - Z * Math.cos(EL)) * CS,
];
const qd = (cls: string, ps: readonly Pt[], ex = ''): string =>
  `<path class="${cls}"${ex} d="M${ps.map((p) => `${f1(p[0])} ${f1(p[1])}`).join('L')}Z"/>`;
/* X = x の面（運転する人へ向く）の長方形と、Z = z の面（上）の四角 */
const faceX = (cls: string, x: number, y0: number, y1: number, z0: number, z1: number, ex?: string): string =>
  qd(cls, [Q(x, y0, z0), Q(x, y1, z0), Q(x, y1, z1), Q(x, y0, z1)], ex);
const faceZ = (cls: string, z: number, x0: number, x1: number, y0: number, y1: number, ex?: string): string =>
  qd(cls, [Q(x0, y0, z), Q(x0, y1, z), Q(x1, y1, z), Q(x1, y0, z)], ex);
const WC = { x: 0.3, y: 0.37, z: 0.0, r: 0.19 };
const TL = (25 * Math.PI) / 180;
const NV = [Math.cos(TL), 0, Math.sin(TL)];
const UV = [-Math.sin(TL), 0, Math.cos(TL)];
/* ハンドルの面の上の点（rr: 中心からの距離、th: 0 が右・90° が上、d: 運転する人の側への出） */
const onW = (rr: number, th: number, d = 0): Vec3 => [
  WC.x + UV[0] * rr * Math.sin(th) + NV[0] * d,
  WC.y + rr * Math.cos(th),
  WC.z + UV[2] * rr * Math.sin(th) + NV[2] * d,
];
/* 軸の中心線の上の点（d: ハンドルの中心から前へ） */
const onA = (d: number): Vec3 => [WC.x - NV[0] * d, WC.y, WC.z - NV[2] * d];
const DX = -0.12;
const MT = { y0: 0.2, y1: 0.54, z0: 0.02, z1: 0.15 };
/** レバーの付け根 */
const SB0: Vec3 = (() => {
  const p = onA(0.11);
  return [p[0], p[1] + 0.05, p[2] - 0.01];
})();
/* レバーの先（a は倒す角度 [rad]。左は上、右は下） */
function stalk3(a: number): Vec3 {
  const L = 0.21;
  const d = [0.12, Math.cos(a), Math.sin(a) - 0.08];
  const n = Math.hypot(d[0], d[1], d[2]);
  return [SB0[0] + (L * d[0]) / n, SB0[1] + (L * d[1]) / n, SB0[2] + (L * d[2]) / n];
}
function ringW(rr: number, d = 0, n = 48): Pt[] {
  const a: Pt[] = [];
  for (let i = 0; i < n; i++) a.push(Q(...onW(rr, (i / n) * Math.PI * 2, d)));
  return a;
}
function cockpit(): string {
  let s = `<circle class="rd" cx="${MG.cx}" cy="${MG.cy}" r="${MG.r}"/>`;
  /* 前の窓の向こうのボンネット */
  s += faceZ('k2 ft', 0.06, -2.2, -0.72, -0.85, 0.95);
  /* ダッシュボード: 上の面と、運転する人へ向く面（X = −0.12） */
  s += faceZ('da ft', 0.16, -0.72, DX, -0.8, 0.95) + faceX('da fx', DX, -0.8, 0.95, -0.6, 0.16);
  /* 中央のパネル: 2 つの送風口の間にハザードのスイッチ、その下に画面 */
  s += faceX('cpn', DX + 0.003, -0.19, 0.19, -0.24, 0.14);
  s += faceX('vent', DX + 0.006, -0.165, -0.055, 0.05, 0.12) + faceX('vent', DX + 0.006, 0.055, 0.165, 0.05, 0.12);
  s += faceX('scr', DX + 0.006, -0.15, 0.15, -0.19, -0.01);
  s += '<g class="hit" data-ev="haz" role="button" tabindex="0" aria-label="ハザード">';
  s +=
    faceZ('mh ft', 0.125, DX, DX + 0.03, -0.038, 0.038) +
    faceX('hzf', DX + 0.03, -0.038, 0.038, 0.04, 0.125, ' data-hz');
  const t = (y: number, z: number): Pt => Q(DX + 0.032, y, z);
  s +=
    qd('hzt', [t(0, 0.112), t(0.026, 0.056), t(-0.026, 0.056)], ' data-hz') +
    qd('hzt', [t(0, 0.094), t(0.013, 0.066), t(-0.013, 0.066)], ' data-hz');
  const h0 = Q(DX, -0.06, 0.14),
    h1 = Q(DX, 0.06, 0.02);
  s += `<rect class="fr" x="${f1(h0[0])}" y="${f1(h0[1])}" width="${f1(h1[0] - h0[0])}" height="${f1(h1[1] - h0[1])}" rx="3"/></g>`;
  /* メーター: 右の席の前、ひさしの下。速度計と左右の矢印 */
  s += faceX('mp', DX + 0.002, MT.y0, MT.y1, MT.z0, MT.z1);
  const m = (y: number, z: number): Pt => Q(DX + 0.004, y, z);
  const mc = m(0.37, 0.085);
  s += `<circle class="mn" cx="${f1(mc[0])}" cy="${f1(mc[1])}" r="${f1(0.048 * CS)}"/>`;
  s += qd('mnd', [mc, m(0.335, 0.11), m(0.34, 0.116)]);
  s += qd(
    'ar',
    [
      m(0.215, 0.085),
      m(0.255, 0.115),
      m(0.255, 0.098),
      m(0.285, 0.098),
      m(0.285, 0.072),
      m(0.255, 0.072),
      m(0.255, 0.055),
    ],
    ' data-ar="L"',
  );
  s += qd(
    'ar',
    [
      m(0.525, 0.085),
      m(0.485, 0.115),
      m(0.485, 0.098),
      m(0.455, 0.098),
      m(0.455, 0.072),
      m(0.485, 0.072),
      m(0.485, 0.055),
    ],
    ' data-ar="R"',
  );
  s +=
    faceZ('mh ft', 0.2, DX - 0.1, DX + 0.05, MT.y0 - 0.03, MT.y1 + 0.03) +
    faceX('mh fx', DX + 0.05, MT.y0 - 0.03, MT.y1 + 0.03, 0.17, 0.2);
  /* ハンドルの軸のカバー（ダッシュボードからハンドルの奥まで） */
  const a0 = onA(0.47),
    a1 = onA(0.07);
  const hw = 0.05,
    hu = 0.05;
  s += qd('st ft', [
    Q(a0[0], WC.y - hw, a0[2] + hu),
    Q(a0[0], WC.y + hw, a0[2] + hu),
    Q(a1[0], WC.y + hw, a1[2] + hu),
    Q(a1[0], WC.y - hw, a1[2] + hu),
  ]);
  s += faceX('st fx', a1[0], WC.y - hw, WC.y + hw, a1[2] - hu, a1[2] + hu);
  /* ウインカーのレバー（軸の右から出る。左は上、右は下へ倒す） */
  const b = Q(...SB0);
  s += `<g data-stk><line class="stk" data-s x1="${f1(b[0])}" y1="${f1(b[1])}"/><circle class="stn" data-n r="4.2"/></g>`;
  /* ハンドル: 輪・3 本のスポーク・中央のパッド */
  const rim = ringW(WC.r);
  s += `<path class="whl" d="M${rim.map((p) => `${f1(p[0])} ${f1(p[1])}`).join('L')}Z"/>`;
  for (const th of [0, Math.PI, -Math.PI / 2]) {
    const p = Q(...onW(0.06, th, 0.01)),
      e = Q(...onW(WC.r, th));
    s += `<line class="whs" x1="${f1(p[0])}" y1="${f1(p[1])}" x2="${f1(e[0])}" y2="${f1(e[1])}"/>`;
  }
  s += qd('whc', ringW(0.068, 0.02, 24)) + qd('whp', ringW(0.046, 0.03, 24));
  return s;
}
/* レバーの元と先（画面の座標） */
const stalk = (a: number): [Pt, Pt] => [Q(...SB0), Q(...stalk3(a))];
/* 押せる所: レバーの先の上（左）・下（右）・付け根（戻す） */
function hitZ(): string {
  const up = stalk(0.4)[1],
    dn = stalk(-0.4)[1],
    md = stalk(0)[1];
  const c = (ev: string, lb: string, p: Pt, r: number): string =>
    `<g class="hit" data-ev="${ev}" role="button" tabindex="0" aria-label="${lb}"><circle class="hz0" cx="${f1(p[0])}" cy="${f1(p[1])}" r="${r}"/><circle class="fr" cx="${f1(p[0])}" cy="${f1(p[1])}" r="${r}"/></g>`;
  return (
    c('left', 'レバー 左', [up[0] + 2, up[1] - 7], 9) +
    c('right', 'レバー 右', [dn[0] + 2, dn[1] + 7], 9) +
    c('back', '戻す', md, 6)
  );
}
function mag(): string {
  const { cx, cy, r } = MG;
  const D = W.pt(CAR.x0 + 1.6, CAR.y1 - 0.5, 1.2);
  const dx = D[0] - cx,
    dy = D[1] - cy,
    L = Math.hypot(dx, dy);
  const a: Pt = [cx + (dx / L) * r, cy + (dy / L) * r],
    b: Pt = [D[0] - (dx / L) * 9, D[1] - (dy / L) * 9];
  return `<clipPath id="${ID}mag"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath>${seg('ld', a, b)}<circle class="mgr" cx="${f1(D[0])}" cy="${f1(D[1])}" r="9"/><g clip-path="url(#${ID}mag)">${cockpit()}</g><circle class="mgr" cx="${cx}" cy="${cy}" r="${r}"/>${hitZ()}`;
}

/* 本線の車: 手前の車線（X −5.4〜−2）は −Y へ、奥の車線は +Y へ。止まった車の動きとは関係なく流れる */
const MC = [
  { k: 'k0', xc: -3.7, dir: -1, y0: 16, y1: -18, v: 7, off: 0 },
  { k: 'k1', xc: -7.3, dir: 1, y0: -22, y1: 14, v: 7, off: 2.6 },
];
const svg = (): string =>
  `${town()}${MC.map((m) => `<g data-mc>${carY(m.k, m.xc, m.dir < 0)}</g>`).join('')}${stopSign()}${car()}${mag()}`;

/* ---------- 動き ---------- */
/** 場面の動きの値（an.turn に持つ） */
interface TurnState {
  /** レバーを倒しておく角度（ハザードの間は前のまま） */
  hold: number;
  /** レバーの今の角度と、最後に描いた角度 */
  a: number;
  da: number;
  /** 前のコマの点滅の位相（消灯では null）。変わったときにカチと鳴らす */
  lastPh: boolean | null;
}
interface Refs {
  L: Element[];
  R: Element[];
  aL: SVGPathElement;
  aR: SVGPathElement;
  hz: Element[];
  mc: SVGGElement[];
  s: SVGLineElement;
  n: SVGCircleElement;
  sig: string;
}
const cache = new WeakMap<SVGSVGElement, Refs>();
function bind(svg: SVGSVGElement): Refs {
  const R: Refs = {
    L: qa(svg, '[data-lp="L"]'),
    R: qa(svg, '[data-lp="R"]'),
    aL: q<SVGPathElement>(svg, '[data-ar="L"]'),
    aR: q<SVGPathElement>(svg, '[data-ar="R"]'),
    hz: qa(svg, '[data-hz]'),
    mc: qa<SVGGElement>(svg, '[data-mc]'),
    s: q<SVGLineElement>(svg, '[data-s]'),
    n: q<SVGCircleElement>(svg, '[data-n]'),
    sig: '',
  };
  cache.set(svg, R);
  return R;
}
const st = (k: Kit): TurnState => {
  if (!k.an.turn) k.an.turn = { hold: 0, a: 0, da: 9, lastPh: null } satisfies TurnState;
  return k.an.turn as TurnState;
};

function frame(svg: SVGSVGElement, s: string, now: number, k: Kit): void {
  const R = cache.get(svg) ?? bind(svg);
  const V = st(k);
  /* 0.38 秒ごとに点けて消す（状態に入った時から点く）。切り替わるたびにカチ */
  const ph = Math.floor((now - k.t0) / 380) % 2 === 0;
  if (s !== 'off' && ph !== V.lastPh) k.sfx.tick(ph);
  V.lastPh = s !== 'off' ? ph : null;
  const l = (s === 'L' || s === 'hz') && ph,
    r = (s === 'R' || s === 'hz') && ph,
    h = s === 'hz' && ph;
  const sig = `${l}${r}${h}`;
  if (sig !== R.sig) {
    R.sig = sig;
    for (const e of R.L) e.classList.toggle('on', l);
    for (const e of R.R) e.classList.toggle('on', r);
    R.aL.classList.toggle('on', l);
    R.aR.classList.toggle('on', r);
    for (const e of R.hz) e.classList.toggle('on', h);
  }
  /* レバー: 左は上、右は下へ倒れる。ハザードの間は倒れたまま、消灯で真ん中へ */
  if (s !== 'hz') V.hold = s === 'L' ? 0.4 : s === 'R' ? -0.4 : 0;
  const a = V.a + (V.hold - V.a) * Math.min(1, (k.dt || 16) / 50);
  V.a = a;
  if (Math.abs(a - V.da) > 0.002) {
    V.da = a;
    const [b, e] = stalk(a);
    R.s.setAttribute('x1', f1(b[0]));
    R.s.setAttribute('y1', f1(b[1]));
    R.s.setAttribute('x2', f1(e[0]));
    R.s.setAttribute('y2', f1(e[1]));
    R.n.setAttribute('cx', f1(e[0]));
    R.n.setAttribute('cy', f1(e[1]));
  }
  /* 本線の車 */
  const T = now / 1000;
  MC.forEach((m, i) => {
    const span = Math.abs(m.y1 - m.y0) / m.v + 3;
    const u = ((T + m.off) % span) / (span - 3);
    const el = R.mc[i];
    if (u > 1) {
      el.setAttribute('display', 'none');
      return;
    }
    el.removeAttribute('display');
    const y = m.y0 + (m.y1 - m.y0) * u;
    el.setAttribute('transform', `translate(${f1(y * W.cx)} ${f1(y * W.cy)})`);
  });
}

export const TURN_ART: Pick<Scene, 'svg' | 'css' | 'frame'> = {
  svg,
  css: CSS,
  frame,
};
