/**
 * 洗濯機の絵: 縦型を斜め上から大きく（2026-11-28 の案 a、ユーザーの判断）。1 m = 290 px。
 * ふたのガラス越しに槽の中（水位・水流・脱水）を見せる。格子は X が左下へ（本体の正面が +X）、Y が右下へ、Z が上
 */

import { f1, f3, isoAt, type Pt, palette } from '@lib/gfx/iso';
import { clampLoWins } from '@lib/num/clamp';
import { type Kit, q, qa, type Scene } from './kit';

const P = '.sc-wash',
  ID = 'wash';
const S = 290;
const { pt, dd, qX, box, mX, mW, cyl } = isoAt(206, 404, S);
/** 上面に平らな絵を描く行列。u は +Y へ、v は +X へ（正面から読む向き） */
const mZ = (x: number, y: number, z: number): string => mW([x, y, z], [0, 1, 0], [1, 0, 0]);
/* 水平な円（半径 1 m）の楕円の半径 [px]。cyl と同じ係数（試作の 1.2247・0.7071 と描く値は変わらない） */
const RX = Math.sqrt(1.5) * S,
  RY = Math.SQRT1_2 * S;

/* 色。材質は 上・+X・+Y の 3 段（明るい / 暗い） */
const MAT: Record<string, readonly [string, string]> = {
  ap: ['#f7f7f4 #e2e2dd #c7c8c3', '#c9cbc8 #b1b3b0 #959794'],
  pn: ['#dfe2e2 #c9cdce #b0b5b7', '#a3a8ab #8d9295 #777c80'],
  wl: ['#e8e3d8 #ddd7ca #cfc8b9', '#3a3e44 #33373c #2b2e33'],
  po: ['#c6cbce #a6acb0 #878d92', '#7a8085 #646a6f #4f5459'],
  hs: ['#9aa1a6 #858c92 #6f767c', '#5d6369 #4b5156 #3a3f43'],
};
const ONE: Record<string, readonly [string, string]> = {
  rim: ['#5b6166', '#26292c'],
  wall: ['#b4bbc1', '#4f565c'],
  hole: ['#7c848b', '#2f3438'],
  wa: ['#86bde0', '#3f7397'],
  wa2: ['#a9d2ec', '#5a8fb3'],
  foam: ['#ffffff', '#c9d3d8'],
  gls: ['#ffffff', '#9fb0b9'],
  gl: ['#cfe6f2', '#7d9db0'],
  lcd: ['#263029', '#0d110f'],
  dig: ['#7ef2c6', '#5ff0bd'],
  led0: ['#a3aaae', '#596064'],
  ledg: ['#10c8a1', '#2ff0c4'],
  ledy: ['#ff9d1a', '#ffb33e'],
  txt: ['#4a5258', '#2c3236'],
  btn: ['#457bbb', '#3d6394'],
  btn2: ['#346097', '#304e77'],
  s0: ['#d9574a', '#a84a40'],
  s1: ['#3f7fc4', '#35679e'],
  s2: ['#e3a53a', '#b08434'],
  s3: ['#4f9a6b', '#3e7a55'],
  s4: ['#f1efe8', '#b9bab5'],
  s5: ['#8a6bb8', '#6c5690'],
};
/* style.css の古い場面の .lcd・.lock は縁の線を持ち、同じ class の表示に黒い縁が付くので消す。
   .sm-scn .hit:focus-visible>* の太い線も消し、試作と同じ縁（ボタンの下の段・ふたの枠）とガラスの光の線だけを残す */
const CSS = `${palette(P, MAT, ONE)}
${P} .rim{fill:var(--rim)}${P} .wall{fill:var(--wall)}${P} .hole{fill:var(--hole)}${P} .wa{fill:var(--wa)}${P} .wa2{fill:var(--wa2)}
${P} .foam{fill:var(--foam)}${P} .spin{fill:none;stroke:var(--gls);stroke-width:2.4;stroke-linecap:round;stroke-dasharray:26 16}${P} .swl{fill:none;stroke:var(--wa2);stroke-width:2;stroke-linecap:round}
${P} .glass{fill:var(--gl);opacity:.3}${P} .gls{fill:none;stroke:var(--gls);stroke-width:2.2;stroke-linecap:round}${P} .lidfr{fill-rule:evenodd}${P} .lidfr.lo{fill:var(--ap-x)}
${P} .lcd{fill:var(--lcd);stroke:none}${P} .dig{fill:var(--dig);font:700 0.05px ui-monospace,Consolas,monospace;text-anchor:middle}
${P} .lbl{fill:var(--txt);font:700 0.028px system-ui,sans-serif;text-anchor:middle}
${P} .led{fill:var(--led0)}${P} .led.on{fill:var(--ledg)}${P} .lock{fill:var(--led0);stroke:none}${P} .lock.on{fill:var(--ledy)}${P} .lockb{fill:none;stroke:var(--led0);stroke-width:0.006}${P} .lock.on+.lockb,${P} .lockb.on{stroke:var(--ledy)}
${P} .btn{fill:var(--btn)}${P} .btn2{fill:var(--btn2)}${P} .btn.on{fill:var(--ledy)}${P} .bti{fill:#fff}
${P} .hose{fill:none;stroke:var(--hs-x);stroke-width:7;stroke-linecap:round}${P} .hose2{fill:none;stroke:var(--hs-t);stroke-width:2.4;stroke-linecap:round}
${P} .c0{fill:var(--s0)}${P} .c1{fill:var(--s1)}${P} .c2{fill:var(--s2)}${P} .c3{fill:var(--s3)}${P} .c4{fill:var(--s4)}${P} .c5{fill:var(--s5)}
${P} .cf{fill:none;stroke:rgba(0,0,0,.22);stroke-width:1.2;stroke-linecap:round}
${P} .hit{cursor:pointer}${P} .hit:focus-visible{outline:none}${P} .hit:focus-visible>*{stroke:none}${P} .hit:focus-visible>.gls{stroke:var(--gls);stroke-width:2.2}${P} .hit:focus-visible .btn2{stroke:var(--ink);stroke-width:0.008}${P} .hit:focus-visible .lidfr{stroke:var(--ink);stroke-width:1.5}`;

/* 本体の寸法 [m]: 幅 Y 0〜0.56、奥行 X 0〜0.56、高さ 1.0。ふたは X 0.05〜0.43、操作パネルは手前の X 0.44〜0.545 */
const H = 1.0;
/** 槽の口（中心と半径） */
const TC = { x: 0.225, y: 0.28, r: 0.172 };
const LID = { h: 0.045, L: 0.365, y0: 0.035, y1: 0.525, T: 0.022, in: 0.042 };
const C0 = pt(TC.x, TC.y, H);
function room(): string {
  /* 奥の壁（X −0.06）と左の壁（Y −0.12）。床は画面の外 */
  let s = '<rect class="wl fx" width="480" height="300"/>';
  const a = pt(-0.06, -0.12, 0),
    b = pt(-0.06, -0.12, 3);
  s += `<path class="wl fy" d="M0 0H${f1(b[0])}V${f1(a[1])}L0 ${f1(a[1] + (b[0] - 0) * 0.5774)}Z"/>`;
  /* 洗濯機用の水栓（壁の座金から出る） */
  s += `<g transform="${mX(-0.06, 0.86, 1.32)}"><circle class="po fx" r="0.055"/><circle class="po ft" r="0.045"/></g>`;
  s += box('po', -0.06, 0.82, 1.3, 0.02, 0.9, 1.34);
  s += box('po', 0.0, 0.84, 1.19, 0.04, 0.88, 1.3);
  s += cyl('po', -0.02, 0.86, 0.04, 1.36, 1.38);
  return s;
}
function hose(): string {
  const a = pt(0.02, 0.86, 1.19),
    b = pt(0.02, 0.53, 1.04);
  const d = `M${f1(a[0])} ${f1(a[1])}C${f1(a[0])} ${f1(a[1] + 40)} ${f1(b[0] + 30)} ${f1(b[1] - 40)} ${f1(b[0])} ${f1(b[1] - 6)}`;
  return `<path class="hose" d="${d}"/><path class="hose2" d="${d}" transform="translate(-1.5 -1)"/>${box('po', 0.0, 0.505, H, 0.045, 0.555, H + 0.04)}`;
}
function body(): string {
  let s = box('ap', 0, 0, 0, 0.56, 0.56, H);
  /* 前の面の縁取り（上の段） */
  s += qX('ap fy', 0.56, 0, 0.56, H - 0.012, H);
  /* 蝶番 */
  for (const y of [0.1, 0.38]) s += box('hs', 0.015, y, H, 0.05, y + 0.06, H + 0.022);
  /* 槽の口のまわりの縁 */
  const [cx, cy] = C0;
  s += `<ellipse class="ap fx" cx="${f1(cx)}" cy="${f1(cy)}" rx="${f1((TC.r + 0.018) * RX)}" ry="${f1((TC.r + 0.018) * RY)}"/>`;
  return s;
}
/* 操作パネル（mZ の面。u は幅、v は奥行） */
function panel(): string {
  let s = box('pn', 0.42, 0.03, H, 0.545, 0.53, H + 0.012);
  s += `<g transform="${mZ(0.425, 0.03, H + 0.012)}">`;
  s +=
    '<rect class="lcd" x="0.018" y="0.02" width="0.11" height="0.08" rx="0.008"/><text class="dig" data-k="dig" x="0.073" y="0.078">11</text>';
  const steps: readonly (readonly [string, number])[] = [
    ['洗い', 0.175],
    ['すすぎ', 0.255],
    ['脱水', 0.33],
  ];
  steps.forEach(([t, u], i) => {
    s += `<circle class="led" data-led="${i}" cx="${u}" cy="0.036" r="0.011"/><text class="lbl" x="${u}" y="0.092">${t}</text>`;
  });
  /* ふたロックの表示（錠の形） */
  s +=
    '<rect class="lock" data-k="lock" x="0.382" y="0.05" width="0.034" height="0.03" rx="0.004"/><path class="lockb" data-k="lockb" d="M0.388 0.051V0.04A0.011 0.011 0 0 1 0.41 0.04V0.051"/>';
  s +=
    '<g class="hit" data-ev="start" role="button" tabindex="0" aria-label="スタート"><circle fill="transparent" cx="0.458" cy="0.06" r="0.06"/><circle class="btn2" cx="0.458" cy="0.065" r="0.031"/><circle class="btn" data-k="btn" cx="0.458" cy="0.06" r="0.029"/><path class="bti" d="M0.448 0.048L0.448 0.072L0.467 0.06Z"/></g>';
  return `${s}</g>`;
}
/* 槽の中（口の楕円で切り抜く）。壁の穴の段の高さ [m] と 1 段の穴の数 */
const ROWS = [0.948, 0.914, 0.88, 0.846, 0.812, 0.778, 0.744];
const NH = 20;
/** 衣類: [色, 中心からの距離, 角度, 乾いた山の高さ, 脱水で張りつく高さ, 幅, 高さ] */
type Cloth = readonly [number, number, number, number, number, number, number];
const CL: readonly Cloth[] = [
  [0, 0.07, 0.4, 0.915, 0.9, 15, 8],
  [4, 0.12, 1.4, 0.905, 0.86, 16, 8.5],
  [1, 0.05, 2.5, 0.925, 0.93, 14, 7.5],
  [2, 0.12, 3.3, 0.91, 0.84, 15, 8],
  [3, 0.1, 4.1, 0.92, 0.9, 14, 7.5],
  [5, 0.13, 4.9, 0.9, 0.88, 15, 7.5],
  [4, 0.03, 5.6, 0.93, 0.82, 13, 7],
  [1, 0.13, 6.0, 0.9, 0.87, 14, 7.5],
  [2, 0.02, 1.9, 0.935, 0.91, 12, 6.5],
];
function inside(): string {
  const [cx, cy] = C0,
    rx = TC.r * RX,
    ry = TC.r * RY;
  let s = `<clipPath id="${ID}-tub"><ellipse cx="${f1(cx)}" cy="${f1(cy)}" rx="${f1(rx)}" ry="${f1(ry)}"/></clipPath><g clip-path="url(#${ID}-tub)">`;
  s += `<ellipse class="rim" cx="${f1(cx)}" cy="${f1(cy)}" rx="${f1(rx)}" ry="${f1(ry)}"/>`;
  s += `<ellipse class="wall" cx="${f1(cx)}" cy="${f1(cy + 0.035 * S)}" rx="${f1(rx)}" ry="${f1(ry)}"/>`;
  s += '<g data-k="holes">';
  for (let r = 0; r < ROWS.length; r++) for (let i = 0; i < NH; i++) s += '<circle class="hole" r="1.5"/>';
  s += '</g><path class="spin" data-k="sp0"/><path class="spin" data-k="sp1"/>';
  s += `<g data-k="water" display="none"><ellipse class="wa" data-k="wsurf" rx="${f1(rx)}" ry="${f1(ry)}"/><path class="swl" data-k="sw0"/><path class="swl" data-k="sw1"/><path class="swl" data-k="sw2"/></g>`;
  s += '<g data-k="cls">';
  const cp = (w: number, h: number): string =>
    `M${-w} ${-0.2 * h}Q${-0.8 * w} ${-0.95 * h} ${-0.1 * w} ${-0.75 * h}Q${0.55 * w} ${-1.05 * h} ${0.95 * w} ${-0.45 * h}Q${1.15 * w} ${0.3 * h} ${0.5 * w} ${0.7 * h}Q${-0.2 * w} ${1.05 * h} ${-0.8 * w} ${0.6 * h}Q${-1.15 * w} ${0.2 * h} ${-w} ${-0.2 * h}Z`;
  for (const [c, , , , , w, h] of CL)
    s += `<g><path class="c${c}" d="${cp(w, h)}"/><path class="cf" d="M${-w * 0.6} ${h * 0.05}Q${-w * 0.1} ${-h * 0.45} ${w * 0.35} ${h * 0.1}M${w * 0.05} ${h * 0.55}Q${w * 0.4} ${h * 0.2} ${w * 0.7} ${h * 0.3}"/></g>`;
  s += '</g><g data-k="foam"></g>';
  /* 給水口（槽の口の奥の縁）と、落ちる水 */
  s += `${box('hs', TC.x - TC.r * 0.65 - 0.035, TC.y - TC.r * 0.65 - 0.035, H - 0.03, TC.x - TC.r * 0.65 + 0.015, TC.y - TC.r * 0.65 + 0.015, H - 0.01)}<g data-k="jet" display="none"><rect class="wa2" data-k="jr" width="6"/><ellipse class="foam" data-k="js" rx="7" ry="2.6"/></g>`;
  return `${s}</g>`;
}
/** 泡: [中心からの距離, 角度, 半径] */
const FOAM: readonly (readonly [number, number, number])[] = Array.from(
  { length: 16 },
  (_, i) => [0.03 + ((i * 37) % 13) / 100, i * 2.39, 2 + (i % 3) * 0.9] as const,
);
const lid = (): string =>
  '<g class="hit" data-ev="lid" role="button" tabindex="0" aria-label="ふたを開ける" data-k="lid"><path class="ap fy" data-k="le1"/><path class="ap fx" data-k="le2"/><path class="glass" data-k="lgl"/><path class="lidfr ap ft" data-k="lf"/><path class="gls" data-k="lg"/></g>';

const svg = (): string => `${room()}${body()}${panel()}<g data-k="in">${inside()}</g>${hose()}${lid()}`;

/* ふた: 角度 φ（0 で閉、開くと奥の蝶番を軸に立つ）。d は蝶番からの距離、t は厚み方向 */
const lidPt = (ph: number, d: number, y: number, t: number): Pt =>
  pt(LID.h + d * Math.cos(ph) - t * Math.sin(ph), y, H + 0.002 + d * Math.sin(ph) + t * Math.cos(ph));
interface LidD {
  fr: string;
  e1: string;
  e2: string;
  gl: string;
  up: boolean;
  win: string;
}
function lidD(ph: number): LidD {
  const { L, y0, y1, T, in: g } = LID;
  /* 45° を越えて立ったら裏が見えるので、厚みの側の面を描かない */
  const up = ph < Math.PI / 4,
    t = up ? T : 0;
  const quad = (a: number, b: number, c: number, e: number, tt: number): string =>
    dd([lidPt(ph, a, c, tt), lidPt(ph, b, c, tt), lidPt(ph, b, e, tt), lidPt(ph, a, e, tt)]);
  const fr = quad(0, L, y0, y1, t) + quad(g, L - g, y0 + g, y1 - g, t);
  const e1 = dd([lidPt(ph, 0, y1, 0), lidPt(ph, L, y1, 0), lidPt(ph, L, y1, T), lidPt(ph, 0, y1, T)]);
  const e2 = dd([lidPt(ph, L, y0, 0), lidPt(ph, L, y1, 0), lidPt(ph, L, y1, T), lidPt(ph, L, y0, T)]);
  const gl = [
    [0.3, 0.17, 0.2, 0.12],
    [0.32, 0.25, 0.27, 0.225],
  ]
    .map(([a, b, c, e]) => {
      const p = lidPt(ph, a, y0 + b, t),
        r = lidPt(ph, c, y0 + e, t);
      return `M${f1(p[0])} ${f1(p[1])}L${f1(r[0])} ${f1(r[1])}`;
    })
    .join('');
  return { fr, e1, e2, gl, up, win: quad(g, L - g, y0 + g, y1 - g, t) };
}

/* ---------- 動き ---------- */
const sm = (x: number): number => {
  const c = clampLoWins(x, 0, 1);
  return c * c * (3 - 2 * c);
};
/** 水位 [m]（槽の口は H） */
const LV = { empty: 0.55, full: 0.93, low: 0.79 };
/** ふたが閉まりきるまでの時間 [ms]。給水はその後に始める */
const LID_MS = 500;
function level(s: string, t: number): number {
  if (s === 'w1') return LV.empty + (LV.full - LV.empty) * clampLoWins((t - LID_MS) / (2000 - LID_MS), 0, 1);
  if (s === 'w2') return LV.full;
  if (s === 'w3') {
    if (t < 1000) return LV.full - (LV.full - LV.low) * sm(t / 1000);
    return LV.low + (LV.full - LV.low) * clampLoWins((t - 1400) / 1600, 0, 1);
  }
  if (s === 'w4') return LV.full - (LV.full - LV.empty) * clampLoWins(t / 800, 0, 1) * 1.2;
  return 0;
}
/** 各状態に入るまでの時間 [ms]（残りの秒の表示に使う。全部で 11 秒） */
const OFS: Record<string, number> = { w1: 0, w2: 2000, w3: 5000, w4: 8000 };
/** 場面の動きの値（an.wash に持つ） */
interface WashState {
  T: number;
  /** 水流の角度 [rad] */
  wa: number;
  /** 槽の角度 [rad] */
  ta: number;
  /** 槽の回る速さ [rad/s] */
  tw: number;
  /** 衣類が壁に張りつく割合（0〜1） */
  cm: number;
  /** ふたの角度 [rad] */
  lid: number;
  /** スタートを押した時刻 [s] */
  btn: number;
}
interface Refs {
  holes: Element[];
  sp: SVGPathElement[];
  water: SVGGElement;
  wsurf: SVGEllipseElement;
  sw: SVGPathElement[];
  cls: Element[];
  jet: SVGGElement;
  jr: SVGRectElement;
  js: SVGEllipseElement;
  foam: SVGGElement;
  fo: Element[];
  dig: SVGTextElement;
  leds: Element[];
  lock: SVGElement;
  lockb: SVGElement;
  btn: SVGElement;
  lf: SVGPathElement;
  le1: SVGPathElement;
  le2: SVGPathElement;
  lg: SVGPathElement;
  lgl: SVGPathElement;
  sig: string;
  ph: number;
}
const cache = new WeakMap<SVGSVGElement, Refs>();
function bind(svg: SVGSVGElement): Refs {
  const g = <T extends Element = SVGElement>(k: string): T => q<T>(svg, `[data-k="${k}"]`);
  const foam = g<SVGGElement>('foam');
  foam.innerHTML = FOAM.map(() => '<circle class="foam"/>').join('');
  const R: Refs = {
    holes: [...g('holes').children],
    sp: [g<SVGPathElement>('sp0'), g<SVGPathElement>('sp1')],
    water: g<SVGGElement>('water'),
    wsurf: g<SVGEllipseElement>('wsurf'),
    sw: [g<SVGPathElement>('sw0'), g<SVGPathElement>('sw1'), g<SVGPathElement>('sw2')],
    cls: [...g('cls').children],
    jet: g<SVGGElement>('jet'),
    jr: g<SVGRectElement>('jr'),
    js: g<SVGEllipseElement>('js'),
    foam,
    fo: [...foam.children],
    dig: g<SVGTextElement>('dig'),
    leds: qa(svg, '[data-led]'),
    lock: g('lock'),
    lockb: g('lockb'),
    btn: g('btn'),
    lf: g<SVGPathElement>('lf'),
    le1: g<SVGPathElement>('le1'),
    le2: g<SVGPathElement>('le2'),
    lg: g<SVGPathElement>('lg'),
    lgl: g<SVGPathElement>('lgl'),
    sig: '',
    ph: -1,
  };
  cache.set(svg, R);
  return R;
}
/* 初めの値は最初に見せる状態で決める（待機ならふたは開いたまま、脱水のあとなら衣類は壁に張りついたまま） */
const st = (k: Kit, s: string): WashState => {
  if (!k.an.wash)
    k.an.wash = {
      T: 0,
      wa: 0,
      ta: 0,
      tw: 0,
      cm: s === 'w4' || s === 'w5' ? 1 : 0,
      lid: s === 'w0' ? 1.62 : 0,
      btn: -99,
    } satisfies WashState;
  return k.an.wash as WashState;
};
const P3 = (x: number, y: number, z: number): Pt => pt(TC.x + x, TC.y + y, z);
const hide = (el: Element): void => {
  if (el.getAttribute('display') !== 'none') el.setAttribute('display', 'none');
};

function frame(svg: SVGSVGElement, s: string, now: number, k: Kit): void {
  const W = st(k, s);
  const R = cache.get(svg) ?? bind(svg);
  const dt = Math.min(60, k.dt || 16) / 1000;
  W.T += dt;
  const t = now - k.t0;
  /* ふた */
  const lt = s === 'w0' ? 1.62 : 0;
  W.lid += clampLoWins(lt - W.lid, -3.2 * dt, 3.2 * dt);
  if (Math.abs(W.lid - R.ph) > 1e-4) {
    R.ph = W.lid;
    const L = lidD(W.lid);
    R.lf.setAttribute('d', L.fr);
    R.lf.setAttribute('class', `lidfr ap ${L.up ? 'ft' : 'fx lo'}`);
    R.le1.setAttribute('d', L.e1);
    R.le2.setAttribute('d', L.e2);
    R.lg.setAttribute('d', L.gl);
    R.lgl.setAttribute('d', L.win);
  }
  /* 水位と回転 */
  const w = level(s, t);
  let wv = 0,
    tv = 0;
  if (s === 'w2') wv = 2.4 * Math.sin((Math.PI * t) / 1000);
  if (s === 'w3' && (t < 900 || t > 1500)) wv = 2.0 * Math.sin((Math.PI * t) / 1000) * (t < 900 ? 1 - t / 900 : 1);
  if (s === 'w4') tv = 11 * sm((t - 500) / 1200);
  if (s === 'w5') tv = W.tw * Math.max(0, 1 - dt * 2.5);
  W.tw = tv;
  W.wa += wv * dt;
  W.ta += tv * dt;
  const cmT = s === 'w5' || (s === 'w4' && t > 600) ? 1 : 0;
  W.cm += clampLoWins(cmT - W.cm, -2.2 * dt, 2.2 * dt);
  /* 槽の壁の穴（脱水で回る）。奥の半分だけ描き、水に沈んだ段は隠す */
  let hi = 0;
  ROWS.forEach((z, r) => {
    for (let i = 0; i < NH; i++) {
      const el = R.holes[hi++];
      const th = W.ta + ((i + (r % 2) * 0.5) / NH) * Math.PI * 2;
      const c = Math.cos(th),
        sn = Math.sin(th);
      const far = c + sn < -0.25;
      if (!far || (w > 0 && z < w + 0.004)) {
        hide(el);
        continue;
      }
      const [x, y] = P3(TC.r * c, TC.r * sn, z);
      el.setAttribute('cx', f1(x));
      el.setAttribute('cy', f1(y));
      el.setAttribute('r', f1(1.5 * Math.min(1, -(c + sn) / 1.2) + 0.3));
      if (el.getAttribute('display')) el.removeAttribute('display');
    }
  });
  /* 脱水の速さを示す筋（壁に沿って流れる） */
  R.sp.forEach((el, i) => {
    if (tv < 3) {
      hide(el);
      return;
    }
    const z = i ? 0.8 : 0.875,
      ps: Pt[] = [];
    for (let j = 0; j <= 24; j++) {
      const a = Math.PI * 0.62 + (j / 24) * Math.PI * 1.26;
      ps.push(P3(TC.r * 0.99 * Math.cos(a), TC.r * 0.99 * Math.sin(a), z));
    }
    el.setAttribute('d', `M${ps.map((p) => `${f1(p[0])} ${f1(p[1])}`).join('L')}`);
    el.setAttribute('stroke-dashoffset', f1(-W.ta * 30));
    el.removeAttribute('display');
  });
  /* 水面 */
  const wet = w > 0.7;
  R.water.setAttribute('display', wet ? 'inline' : 'none');
  if (wet) {
    const [x, y] = P3(0, 0, w);
    R.wsurf.setAttribute('cx', f1(x));
    R.wsurf.setAttribute('cy', f1(y));
    /* 水流の筋: 水面の円弧が水と同じ向きに回る */
    R.sw.forEach((el, i) => {
      const r = 0.06 + i * 0.04,
        a0 = W.wa * 1.0 + i * 2.1;
      const ps: Pt[] = [];
      for (let j = 0; j <= 6; j++) {
        const a = a0 + (j / 6) * 1.1;
        ps.push(P3(r * Math.cos(a), r * Math.sin(a), w));
      }
      el.setAttribute('d', `M${ps.map((p) => `${f1(p[0])} ${f1(p[1])}`).join('L')}`);
      el.setAttribute('display', Math.abs(wv) > 0.3 ? 'inline' : 'none');
    });
  }
  /* 衣類: 乾いた山 → 水面に浮く → 脱水で壁に張りつく */
  CL.forEach(([, r, th, hz, wz], i) => {
    const g = R.cls[i];
    const a = th + W.wa,
      b = th + W.ta;
    const zs = Math.max(hz, wet ? w + 0.004 : 0) + (Math.abs(wv) > 0.3 ? 0.006 * Math.sin(W.T * 5 + i) : 0);
    const p0 = P3(r * Math.cos(a), r * Math.sin(a), zs);
    const p1 = P3(TC.r * 0.97 * Math.cos(b), TC.r * 0.97 * Math.sin(b), wz);
    const m = W.cm;
    const x = p0[0] + (p1[0] - p0[0]) * m,
      y = p0[1] + (p1[1] - p0[1]) * m;
    const rot = m > 0.5 ? 0 : ((a * 57) % 180) - 90;
    g.setAttribute(
      'transform',
      `translate(${f1(x)} ${f1(y)}) rotate(${f1(rot * (1 - m) * 0.4)}) scale(${f3(1 + 0.1 * m)} ${f3(1 + 0.15 * m)})`,
    );
  });
  /* 泡（洗いのあいだだけ） */
  const foamOn = wet && (s === 'w2' || (s === 'w3' && t < 700));
  R.foam.setAttribute('display', foamOn ? 'inline' : 'none');
  if (foamOn)
    FOAM.forEach(([r, a, rr], i) => {
      const p = P3((0.05 + r) * Math.cos(a + W.wa), (0.05 + r) * Math.sin(a + W.wa), w);
      const el = R.fo[i];
      el.setAttribute('cx', f1(p[0]));
      el.setAttribute('cy', f1(p[1]));
      el.setAttribute('r', String(rr));
    });
  /* 給水口からの水 */
  const jet = (s === 'w1' && t > LID_MS) || (s === 'w3' && t > 1400);
  R.jet.setAttribute('display', jet ? 'inline' : 'none');
  if (jet) {
    const a = (-3 * Math.PI) / 4;
    const p0 = P3(TC.r * 0.92 * Math.cos(a), TC.r * 0.92 * Math.sin(a), H - 0.02),
      p1 = P3(TC.r * 0.92 * Math.cos(a), TC.r * 0.92 * Math.sin(a), Math.max(w, 0.6));
    R.jr.setAttribute('x', f1(p0[0] - 3));
    R.jr.setAttribute('y', f1(p0[1]));
    R.jr.setAttribute('height', f1(p1[1] - p0[1]));
    R.js.setAttribute('cx', f1(p1[0]));
    R.js.setAttribute('cy', f1(p1[1]));
  }
  /* 表示とランプ */
  const rem = s in OFS ? Math.max(0, Math.ceil((11000 - OFS[s] - t) / 1000)) : s === 'w0' ? 11 : -1;
  const step = s === 'w1' || s === 'w2' ? 0 : s === 'w3' ? 1 : s === 'w4' ? 2 : -1;
  const lock = s !== 'w0' && s !== 'w5';
  const bOn = W.T - W.btn < 0.25;
  const sig = `${rem}|${step}|${lock}|${bOn}`;
  if (sig !== R.sig) {
    R.sig = sig;
    R.dig.textContent = rem < 0 ? '' : String(rem);
    R.leds.forEach((l, i) => {
      l.classList.toggle('on', i === step);
    });
    R.lock.classList.toggle('on', lock);
    R.lockb.classList.toggle('on', lock);
    R.btn.classList.toggle('on', bOn);
  }
}

export const WASH_ART: Pick<Scene, 'svg' | 'css' | 'enter' | 'event' | 'frame'> = {
  svg,
  css: CSS,
  enter(s, _t, k) {
    st(k, s);
    if (s === 'w5') k.sfx.end3();
    if (s === 'w1') k.sfx.pipi();
  },
  event(ev, _t, k) {
    if (ev !== 'start') return;
    /* 場面を選ぶと enter が先に呼ばれるので、ここでの初めの値は使われない */
    const W = st(k, 'w0');
    W.btn = W.T;
  },
  frame,
};
