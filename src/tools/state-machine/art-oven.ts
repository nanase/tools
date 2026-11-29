/**
 * 電子レンジの絵: 台所のラックの棚に置いた単機能レンジを、正面寄りの斜め上から大きく（2026-11-29 の案 a、ユーザーの判断）。1 m = 300 px。
 * 扉の窓から庫内の灯・ターンテーブル・マグ・湯気を、右の操作部に残り時間を見せる。
 * 投影は iso.ts のアイソメトリック（方位 45°・仰角 35°）ではなく、方位 26°（+X から +Y へ）・仰角 25° の平行投影にする。
 * アイソメトリックでは窓の上の枠と操作部に庫内の中央が隠れ、窓から中央のマグが見えないため。原点は本体の奥・左・下の角（棚板の上面）
 */
import { f1, f3, type Pt, palette, type Vec3 } from './iso';
import { type Kit, q, type Scene } from './kit';

const P = '.sc-oven',
  ID = 'oven';
const S = 300,
  OX = 212,
  OY = 150;
const TH = (26 * Math.PI) / 180,
  PH = (25 * Math.PI) / 180;
const SX = [-Math.sin(TH), Math.cos(TH)],
  SU = [-Math.cos(TH) * Math.sin(PH), -Math.sin(TH) * Math.sin(PH), Math.cos(PH)];
/** 視線（見る人の側へ）。マグの取っ手が奥か手前かの判定に使う */
const VD = [Math.cos(TH) * Math.cos(PH), Math.sin(TH) * Math.cos(PH), Math.sin(PH)];
const vec = (X: number, Y: number, Z: number): Pt => [
  S * (X * SX[0] + Y * SX[1]),
  -S * (X * SU[0] + Y * SU[1] + Z * SU[2]),
];
const pt = (X: number, Y: number, Z = 0): Pt => {
  const [a, b] = vec(X, Y, Z);
  return [OX + a, OY + b];
};
/* 水平な円（半径 1 m）の楕円の半径 [px] */
const EX = S,
  EY = S * Math.sin(PH);
const dd = (ps: readonly Pt[]): string => `M${ps.map((p) => `${f1(p[0])} ${f1(p[1])}`).join('L')}Z`;
const pa = (cls: string, ps: readonly Pt[]): string => `<path class="${cls}" d="${dd(ps)}"/>`;
const top = (cls: string, x0: number, y0: number, x1: number, y1: number, z = 0): string =>
  pa(cls, [pt(x0, y0, z), pt(x1, y0, z), pt(x1, y1, z), pt(x0, y1, z)]);
const qY = (cls: string, y: number, x0: number, x1: number, z0: number, z1: number): string =>
  pa(cls, [pt(x0, y, z0), pt(x1, y, z0), pt(x1, y, z1), pt(x0, y, z1)]);
const qX = (cls: string, x: number, y0: number, y1: number, z0: number, z1: number): string =>
  pa(cls, [pt(x, y0, z0), pt(x, y1, z0), pt(x, y1, z1), pt(x, y0, z1)]);
const box = (m: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): string =>
  qY(`${m} fy`, y1, x0, x1, z0, z1) + qX(`${m} fx`, x1, y0, y1, z0, z1) + top(`${m} ft`, x0, y0, x1, y1, z1);
/** 面の上に平らな絵を描く行列。o は原点、u・v は 1 単位ぶんの向き [m] */
const mat = (o: Vec3, u: Vec3, v: Vec3): string => {
  const [e, f] = pt(...o),
    a = vec(...u),
    c = vec(...v);
  return `matrix(${f3(a[0])} ${f3(a[1])} ${f3(c[0])} ${f3(c[1])} ${f1(e)} ${f1(f)})`;
};
/** 正面（+X を向く面）。u は +Y へ、v は下へ */
const mX = (x: number, y: number, z: number): string => mat([x, y, z], [0, 1, 0], [0, 0, -1]);
/** 右の側面（+Y を向く面）。u は −X へ、v は下へ */
const mYr = (x: number, y: number, z: number): string => mat([x, y, z], [-1, 0, 0], [0, 0, -1]);
const ell = (cls: string, x: number, y: number, z: number, r: number): string => {
  const [cx, cy] = pt(x, y, z);
  return `<ellipse class="${cls}"  cx="${f1(cx)}" cy="${f1(cy)}" rx="${f1(EX * r)}" ry="${f1(EY * r)}"/>`;
};

const MAT: Record<string, readonly [string, string]> = {
  mw: ['#f4f4f0 #dfdfd9 #c4c5bf', '#b9bcbb #a2a5a4 #8a8d8c'],
  ct: ['#d9c19a #c9ae84 #b39770', '#4a4036 #3f362d #342d26'],
  wl: ['#eeebe5 #e4e0d8 #d6d1c7', '#383c41 #31353a #2a2d31'],
  dk: ['#454c52 #394045 #2e3438', '#2a2f33 #22272a #1b1f22'],
  rk: ['#c9a57a #b38e63 #9a774f', '#5a4a3a #4d3f31 #403428'],
  pst: ['#5f666c #4c5257 #3d4247', '#7b8186 #676d72 #555b60'],
};
const ONE: Record<string, readonly [string, string]> = {
  grout: ['#d3cec4', '#2a2e32'],
  cv0: ['#4d5358', '#2a2e31'],
  cv1: ['#353a3e', '#1a1d20'],
  cv2: ['#2d3235', '#15181a'],
  lt0: ['#f6dfa0', '#e9c877'],
  lt1: ['#ecd08a', '#d8b465'],
  lt2: ['#dfc078', '#c6a056'],
  pl0: ['#6b7478', '#3d4448'],
  pl1: ['#eef3f2', '#d9e3e0'],
  pr0: ['#4b5357', '#2a2f32'],
  pr1: ['#c9d3d2', '#b2bebb'],
  mg0: ['#93554d', '#5e3833'],
  mg1: ['#d9574a', '#c95447'],
  mgt0: ['#74433d', '#4a2c29'],
  mgt1: ['#b5443a', '#a6443b'],
  milk0: ['#8b8780', '#4d4a46'],
  milk1: ['#fbf3e2', '#f2e6cc'],
  mesh: ['#22272a', '#0c0e10'],
  seal: ['#8d949a', '#5a6066'],
  lcd: ['#1d2621', '#0b0f0d'],
  dig: ['#7ef2c6', '#5ff0bd'],
  knob: ['#e6e7e3', '#9fa3a3'],
  knob2: ['#b8bbb8', '#6f7373'],
  btn: ['#e8813a', '#c9702f'],
  btn2: ['#b9622a', '#94531f'],
  btnp: ['#ffb35a', '#ffb35a'],
  sbtn: ['#cfd2d0', '#8c9090'],
  steam: ['#ffffff', '#d6dde0'],
  vent: ['#a9acab', '#6f7372'],
  plgv: ['#9fb0b3', '#4f5a5e'],
};
/* 庫内は灯の点いた色（.lit）と消えた色を持つ */
const TWO = (
  [
    ['cvb', 'cv0', 'lt0'],
    ['cvl', 'cv1', 'lt1'],
    ['cvf', 'cv2', 'lt2'],
    ['pl', 'pl0', 'pl1'],
    ['plr', 'pr0', 'pr1'],
    ['mg', 'mg0', 'mg1'],
    ['mgt', 'mgt0', 'mgt1'],
    ['milk', 'milk0', 'milk1'],
  ] as const
)
  .map(([c, a, b]) => `${P} .${c}{fill:var(--${a})}${P} .lit .${c}{fill:var(--${b})}`)
  .join('');
const CSS = `${palette(P, MAT, ONE)}${TWO}
${P} .plg{fill:none;stroke:var(--plgv);stroke-width:1}${P} .grout{fill:none;stroke:var(--grout);stroke-width:0.004}${P} .meshd{fill:var(--mesh)}${P} .seal{fill:var(--seal)}${P} .ring{fill-rule:evenodd}
${P} .lcd{fill:var(--lcd)}${P} .dig{fill:var(--dig);font:700 0.034px ui-monospace,Consolas,monospace;text-anchor:middle}
${P} .knob{fill:var(--knob)}${P} .knob2{fill:var(--knob2)}${P} .kn{stroke:var(--knob2);stroke-width:0.006;stroke-linecap:round}
${P} .btn{fill:var(--btn)}${P} .btn2{fill:var(--btn2)}${P} .btn.on{fill:var(--btnp)}${P} .sbtn{fill:var(--sbtn)}${P} .bti{fill:#fff}${P} .sbi{fill:none;stroke:#fff;stroke-width:0.005;stroke-linecap:round}
${P} .vent{fill:none;stroke:var(--vent);stroke-width:0.008;stroke-linecap:round}
${P} .stm{fill:none;stroke:var(--steam);stroke-width:2.8;stroke-linecap:round}
${P} .hit{cursor:pointer}${P} .hit:focus-visible{outline:none}${P} .hit:focus-visible .fo{stroke:var(--ink);stroke-width:0.006}`;

/* 本体 [m]: 奥行 X 0〜0.37、幅 Y 0〜0.49、高さ Z 0.012〜0.28。扉は正面の左 u 0〜0.355、操作部は右 u 0.36〜0.49 */
const B = { x1: 0.37, y1: 0.49, z0: 0.012, h: 0.28 };
const DR = { w: 0.355, t: 0.035, win: [0.03, 0.03, 0.325, 0.24] as const };
/* 庫内 */
const CV = { x0: 0.025, x1: B.x1, y0: 0.022, y1: 0.335, z0: 0.03, z1: 0.255 };
/** ターンテーブル */
const TT = { x: 0.21, y: 0.165, r: 0.13, z: 0.045 };
/* 台所の壁（X −0.14、タイル）と、レンジを載せたラック。棚板の上面が Z 0。上の段は Z 0.6、下の段は画面の外 */
const RK = { x0: -0.1, x1: 0.47, y0: -0.07, y1: 0.62, t: 0.026, p: 0.026 };
function room(): string {
  let s = '<rect class="wl fx" width="480" height="300"/>';
  s += `<g transform="${mX(-0.14, -2, 1.3)}"><path class="grout" d="`;
  for (let v = 0.05; v < 3; v += 0.1) s += `M0 ${f3(v)}H5`;
  for (let u = 0.05; u < 5; u += 0.1) s += `M${f3(u)} 0V3`;
  s += '"/></g>';
  const { x0, x1, y0, y1, t, p } = RK;
  /* 奥の柱 2 本と棚板 2 枚（手前の柱 2 本はレンジの後に描く） */
  s += box('pst', x0, y0, -1.2, x0 + p, y0 + p, 0.72) + box('pst', x0, y1 - p, -1.2, x0 + p, y1, 0.72);
  s += box('rk', x0, y0, 0.6 - t, x1, y1, 0.6);
  s += box('rk', x0, y0, -t, x1, y1, 0);
  return s;
}
const posts = (): string =>
  box('pst', RK.x1 - RK.p, RK.y0, -1.2, RK.x1, RK.y0 + RK.p, 0.72) +
  box('pst', RK.x1 - RK.p, RK.y1 - RK.p, -1.2, RK.x1, RK.y1, 0.72);
function body(): string {
  let s = '';
  for (const [x, y] of [
    [0.33, 0.04],
    [0.33, 0.45],
  ])
    s += box('dk', x - 0.02, y - 0.02, 0, x + 0.02, y + 0.02, B.z0);
  s += box('mw', 0, 0, B.z0, B.x1, B.y1, B.h);
  /* 右の側面の通気口 */
  s += `<g transform="${mYr(0.3, B.y1, 0.24)}"><path class="vent" d="`;
  for (let i = 0; i < 6; i++) s += `M${f3(0.03 + i * 0.022)} 0.0V0.06`;
  s += '"/></g>';
  return s;
}
/* 正面: 庫内の口のまわりの枠と操作部 */
function front(): string {
  let s = `<g transform="${mX(B.x1, 0, B.h)}">`;
  s += `<rect class="dk fx" x="${CV.y0}" y="${f3(B.h - CV.z1)}" width="${f3(CV.y1 - CV.y0)}" height="${f3(CV.z1 - CV.z0)}"/>`;
  /* 操作部 */
  s +=
    '<rect class="lcd" x="0.378" y="0.03" width="0.094" height="0.048" rx="0.005"/><text class="dig" data-k="dig" x="0.425" y="0.066">0:04</text>';
  s +=
    '<circle class="knob2" cx="0.425" cy="0.138" r="0.036"/><circle class="knob" cx="0.425" cy="0.134" r="0.033"/><path class="kn" d="M0.425 0.11V0.124"/>';
  s +=
    '<rect class="sbtn" x="0.385" y="0.184" width="0.08" height="0.024" rx="0.005"/><path class="sbi" d="M0.418 0.19L0.432 0.202M0.432 0.19L0.418 0.202"/>';
  s +=
    '<g class="hit" data-ev="start" role="button" tabindex="0" aria-label="スタート"><rect class="btn2" x="0.383" y="0.216" width="0.084" height="0.036" rx="0.007"/><rect class="btn fo" data-k="btn" x="0.383" y="0.213" width="0.084" height="0.034" rx="0.007"/><path class="bti" d="M0.418 0.221L0.418 0.239L0.433 0.23Z"/></g>';
  return `${s}</g>`;
}
/* 庫内（窓か口で切り抜く）。灯が点くと明るい色に替わる */
function inside(): string {
  const { x0, x1, y0, y1, z0, z1 } = CV;
  let s = '<g data-k="cav">';
  s += qX('cvb', x0, y0, y1, z0, z1) + qY('cvl', y0, x0, x1, z0, z1) + top('cvf', x0, y0, x1, y1, z0);
  /* ターンテーブル（受け皿・皿・皿の縁） */
  s +=
    ell('plr', TT.x, TT.y, TT.z - 0.008, TT.r * 0.82) +
    ell('pl', TT.x, TT.y, TT.z, TT.r) +
    ell('plr', TT.x, TT.y, TT.z + 0.001, TT.r * 0.86).replace('class="plr"', 'class="plg"');
  /* マグカップ（ターンテーブルの上で回る） */
  s +=
    '<g data-k="mug"><path class="mgt" data-k="mh"/><path class="mg" data-k="mb"/><ellipse class="mgt" data-k="mt"/><ellipse class="milk" data-k="mm"/><path class="mg" data-k="mh2"/></g>';
  s += '<g data-k="steam"><path class="stm"/><path class="stm"/><path class="stm"/></g>';
  return `${s}</g>`;
}
const meshPat = `<pattern id="${ID}-mesh" width="0.009" height="0.009" patternUnits="userSpaceOnUse"><circle class="meshd" cx="0.0045" cy="0.0045" r="0.0029"/></pattern>`;
/* 扉の絵（扉の面の座標。u は蝶番から、v は上から） */
const [wu0, wv0, wu1, wv1] = DR.win;
const doorOut = (): string =>
  `<path class="ring dk ft fo" d="M0 0H${DR.w}V0.268H0ZM${wu0} ${wv0}V${wv1}H${wu1}V${wv0}Z"/><rect fill="url(#${ID}-mesh)" data-k="dmesh" x="${wu0}" y="${wv0}" width="${f3(wu1 - wu0)}" height="${f3(wv1 - wv0)}"/><rect class="dk fy" data-k="dwin" x="${wu0}" y="${wv0}" width="${f3(wu1 - wu0)}" height="${f3(wv1 - wv0)}" display="none"/><rect class="mw fy" x="0.332" y="0.07" width="0.014" height="0.13" rx="0.005"/>`;
const doorIn = (): string =>
  `<rect class="mw ft" width="${DR.w}" height="0.268"/><rect class="seal" x="0.02" y="0.02" width="${f3(DR.w - 0.04)}" height="0.228" rx="0.008"/><rect class="dk fx" x="${f3(DR.w - wu1)}" y="${wv0}" width="${f3(wu1 - wu0)}" height="${f3(wv1 - wv0)}"/><rect fill="url(#${ID}-mesh)" x="${f3(DR.w - wu1)}" y="${wv0}" width="${f3(wu1 - wu0)}" height="${f3(wv1 - wv0)}"/>`;
const door = (): string =>
  `<g data-k="door"><path class="mw fy" data-k="dedge"/><g data-k="dout" class="hit" data-ev="open" role="button" tabindex="0" aria-label="扉を開ける">${doorOut()}</g><g data-k="din" class="hit" data-ev="close" role="button" tabindex="0" aria-label="扉を閉める" display="none">${doorIn()}</g></g>`;

const svg = (): string =>
  `<defs>${meshPat}<clipPath id="${ID}-cw"><path data-k="clip"/></clipPath></defs>${room()}${body()}${front()}<g clip-path="url(#${ID}-cw)">${inside()}</g>${posts()}${door()}`;

/* ---------- 動き ---------- */
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
/* 扉: 蝶番は正面の左の縁（X 0.37・Y 0）。φ だけ手前へ回る。外の面は 45° まで、その先は内の面が見える */
const dU = (ph: number): Vec3 => [Math.sin(ph), Math.cos(ph), 0];
const dN = (ph: number): Vec3 => [Math.cos(ph), -Math.sin(ph), 0];
const dP = (ph: number, u: number, z: number, t: number): Pt => {
  const a = dU(ph),
    n = dN(ph);
  return pt(B.x1 + a[0] * u + n[0] * t, a[1] * u + n[1] * t, z);
};
const doorTr = (ph: number, t: number): string => {
  const a = dU(ph),
    n = dN(ph);
  return mat([B.x1 + n[0] * t, n[1] * t, B.h - 0.006], a, [0, 0, -1]);
};
/* 内の面は裏から見るので u を逆に（蝶番が右） */
const doorTrIn = (ph: number): string => {
  const a = dU(ph);
  return mat([B.x1 + a[0] * DR.w, a[1] * DR.w, B.h - 0.006], [-a[0], -a[1], 0], [0, 0, -1]);
};
interface Refs {
  cav: SVGGElement;
  mh: SVGPathElement;
  mb: SVGPathElement;
  mt: SVGEllipseElement;
  mm: SVGEllipseElement;
  mh2: SVGPathElement;
  clip: SVGPathElement;
  dedge: SVGPathElement;
  dout: SVGGElement;
  din: SVGGElement;
  dwin: SVGRectElement;
  dig: SVGTextElement;
  btn: SVGRectElement;
  stm: SVGPathElement[];
  ph: number;
  sig: string;
  lit?: boolean;
}
const cache = new WeakMap<SVGSVGElement, Refs>();
function bind(svg: SVGSVGElement): Refs {
  const g = <T extends Element>(k: string): T => q<T>(svg, `[data-k="${k}"]`);
  const R: Refs = {
    cav: g('cav'),
    mh: g('mh'),
    mb: g('mb'),
    mt: g('mt'),
    mm: g('mm'),
    mh2: g('mh2'),
    clip: g('clip'),
    dedge: g('dedge'),
    dout: g('dout'),
    din: g('din'),
    dwin: g('dwin'),
    dig: g('dig'),
    btn: g('btn'),
    stm: [...g<SVGGElement>('steam').children] as SVGPathElement[],
    ph: -1,
    sig: '',
  };
  cache.set(svg, R);
  return R;
}
/* 窓の切り抜き（正面の面の上） */
const frontPoly = (u0: number, v0: number, u1: number, v1: number): string =>
  dd([pt(B.x1, u0, B.h - v0), pt(B.x1, u1, B.h - v0), pt(B.x1, u1, B.h - v1), pt(B.x1, u0, B.h - v1)]);
const CLIP_WIN = frontPoly(wu0 + 0.0, wv0 + 0.006, wu1, wv1 + 0.006);
const CLIP_OPEN = frontPoly(CV.y0, B.h - CV.z1, CV.y1, B.h - CV.z0);
/* マグカップ（底の中心 x, y、取っ手の向き a） */
const MUG = { r: 0.034, h: 0.066 };
function mugD(x: number, y: number, a: number) {
  const z0 = TT.z + 0.002,
    z1 = z0 + MUG.h,
    r = MUG.r;
  const [cx, cb] = pt(x, y, z0),
    ct = pt(x, y, z1)[1],
    w = EX * r,
    h = EY * r;
  const body = `M${f1(cx - w)} ${f1(ct)}V${f1(cb)}A${f1(w)} ${f1(h)} 0 0 0 ${f1(cx + w)} ${f1(cb)}V${f1(ct)}Z`;
  /* 取っ手: カップの外へ出る輪。向きは回転とともに変わる */
  const hx = Math.cos(a),
    hy = Math.sin(a);
  const hp = (rr: number, zz: number): Pt => pt(x + hx * rr, y + hy * rr, zz);
  const p1 = hp(r, z1 - 0.016),
    p2 = hp(r + 0.026, z1 - 0.022),
    p3 = hp(r + 0.026, z0 + 0.022),
    p4 = hp(r, z0 + 0.018);
  const hd = `M${f1(p1[0])} ${f1(p1[1])}C${f1(p2[0])} ${f1(p2[1])} ${f1(p3[0])} ${f1(p3[1])} ${f1(p4[0])} ${f1(p4[1])}`;
  /* 取っ手が奥なら本体の後ろに描く */
  const back = hx * VD[0] + hy * VD[1] < 0;
  return { body, hd, back, cx, ct, w, h };
}
/** 場面の動きの値（an.oven に持つ） */
interface OvenState {
  T: number;
  /** ターンテーブルの角度 [rad] */
  ta: number;
  /** 温まり（0〜1。湯気の量） */
  hot: number;
  /** 扉の角度 [rad] */
  door: number;
  /** スタートを押した時刻 [s] */
  btn: number;
}
/* 初めの値は最初に見せる状態で決める（扉 開なら開いたまま） */
const st = (k: Kit, s: string): OvenState => {
  if (!k.an.oven) k.an.oven = { T: 0, ta: 0.6, hot: 0, door: s === 'op' ? 1.75 : 0, btn: -99 } satisfies OvenState;
  return k.an.oven as OvenState;
};

function frame(svg: SVGSVGElement, s: string, now: number, k: Kit): void {
  const W = st(k, s);
  const R = cache.get(svg) ?? bind(svg);
  const dt = Math.min(60, k.dt || 16) / 1000;
  W.T += dt;
  const t = now - k.t0;
  /* 扉 */
  const tg = s === 'op' ? 1.75 : 0;
  W.door += clamp(tg - W.door, -4 * dt, 4 * dt);
  if (Math.abs(W.door - R.ph) > 1e-4) {
    const ph = W.door;
    R.ph = ph;
    const out = ph < Math.PI / 2 - TH;
    R.dout.setAttribute('display', out ? 'inline' : 'none');
    R.din.setAttribute('display', out ? 'none' : 'inline');
    R.dout.setAttribute('transform', doorTr(ph, 0));
    R.din.setAttribute('transform', doorTrIn(ph));
    /* 開いた扉の窓は奥が透けない（暗い） */
    R.dwin.setAttribute('display', ph > 0.02 ? 'inline' : 'none');
    /* 扉の自由な縁（厚み） */
    const e = [
      dP(ph, DR.w, B.h - 0.006, 0),
      dP(ph, DR.w, B.h - 0.006, -DR.t),
      dP(ph, DR.w, B.z0 + 0.006, -DR.t),
      dP(ph, DR.w, B.z0 + 0.006, 0),
    ];
    R.dedge.setAttribute('d', ph > 0.02 ? dd(e) : '');
    R.clip.setAttribute('d', ph > 0.02 ? CLIP_OPEN : CLIP_WIN);
  }
  /* 灯: 加熱中と扉が開いているあいだ点く */
  const lit = s === 'ht' || s === 'op';
  if (R.lit !== lit) {
    R.lit = lit;
    R.cav.classList.toggle('lit', lit);
  }
  /* ターンテーブル: 加熱中だけ回る（10 秒で 1 回り）。マグは中央に置き、取っ手の向きで回転が分かる */
  if (s === 'ht') W.ta += ((Math.PI * 2) / 10) * dt;
  const M = mugD(TT.x, TT.y, W.ta);
  R.mb.setAttribute('d', M.body);
  R.mt.setAttribute('cx', f1(M.cx));
  R.mt.setAttribute('cy', f1(M.ct));
  R.mt.setAttribute('rx', f1(M.w));
  R.mt.setAttribute('ry', f1(M.h));
  R.mm.setAttribute('cx', f1(M.cx));
  R.mm.setAttribute('cy', f1(M.ct + 1.2));
  R.mm.setAttribute('rx', f1(M.w * 0.84));
  R.mm.setAttribute('ry', f1(M.h * 0.84));
  R.mh.setAttribute('d', M.back ? M.hd : '');
  R.mh2.setAttribute('d', M.back ? '' : M.hd);
  /* 取っ手は線で描き、灯の色に合わせる */
  R.mh2.setAttribute('class', 'mgt');
  R.mh2.style.fill = 'none';
  R.mh2.style.stroke = `var(--${R.lit ? 'mg1' : 'mg0'})`;
  R.mh2.style.strokeWidth = '4.5';
  R.mh.style.fill = 'none';
  R.mh.style.stroke = `var(--${R.lit ? 'mgt1' : 'mgt0'})`;
  R.mh.style.strokeWidth = '4.5';
  /* 湯気: 温まった後、しばらく立つ（加熱の後半から） */
  if (s === 'ht') W.hot = Math.max(W.hot, clamp((t - 2000) / 2000, 0, 1));
  else if (s !== 'dn') W.hot = Math.max(0, W.hot - dt / 9);
  const hv = W.hot;
  R.stm.forEach((e, i) => {
    if (hv < 0.05) {
      e.setAttribute('d', '');
      return;
    }
    const ph = (W.T * 0.7 + i / 3) % 1;
    const x0 = M.cx + (i - 1) * M.w * 0.5,
      y0 = M.ct - 4 - ph * 26;
    const len = 26 * hv;
    e.setAttribute('d', `M${f1(x0)} ${f1(y0)}c${f1(-4)} ${f1(-len * 0.3)} ${f1(4)} ${f1(-len * 0.6)} 0 ${f1(-len)}`);
    e.setAttribute('opacity', f3(Math.sin(ph * Math.PI)));
  });
  /* 表示 */
  const tx = s === 'ht' ? `0:0${Math.max(0, Math.ceil((4000 - t) / 1000))}` : s === 'dn' ? '0:00' : '0:04';
  const bOn = W.T - W.btn < 0.25;
  if (tx + bOn !== R.sig) {
    R.sig = tx + bOn;
    R.dig.textContent = tx;
    R.btn.classList.toggle('on', bOn);
  }
}

export const OVEN_ART: Pick<Scene, 'svg' | 'css' | 'enter' | 'event' | 'frame'> = {
  svg,
  css: CSS,
  enter(s, _t, k) {
    const W = st(k, s);
    if (s === 'dn') W.hot = 1;
    /* うなりは加熱のあいだだけ。humOff は鳴らしたい音を消すので、加熱以外に入るたびに呼ぶ */
    if (s === 'ht') k.sfx.humOn(100, 0.04);
    else k.sfx.humOff();
    if (s === 'dn') k.sfx.chin();
  },
  event(ev, _t, k) {
    if (ev !== 'start') return;
    const W = st(k, 'cl');
    W.btn = W.T;
  },
  frame,
};
