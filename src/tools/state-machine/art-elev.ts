/**
 * エレベータの絵: かごについていく視点（2026-11-28 の案 b、ユーザーの判断）。1 m = 50 px。
 * かごの手前の 2 面と天井を切って中を見せ、かごは画面に止めたまま昇降路の奥の壁と乗場の戸を上下に流す
 */
import { f1, f3, isoAt, type Pt, palette, seg } from './iso';
import { type Kit, q, qa, type Scene } from './kit';

const P = '.sc-elev',
  ID = 'elev-';
const S = 50;
const { pt, dd, top, qY, qX, box, mY } = isoAt(262, 172, S);
/* +Y を向く面に穴をあけた壁（evenodd） */
const wallY = (
  cls: string,
  y: number,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  holes: readonly (readonly [number, number, number, number])[],
): string => {
  let d = dd([pt(x0, y, z0), pt(x1, y, z0), pt(x1, y, z1), pt(x0, y, z1)]);
  for (const [a, b, h0, h1] of holes) d += dd([pt(a, y, h0), pt(b, y, h0), pt(b, y, h1), pt(a, y, h1)]);
  return `<path class="${cls}" fill-rule="evenodd" d="${d}"/>`;
};

const MAT: Record<string, readonly [string, string]> = {
  sh: ['#c9c4ba #b5afa3 #a39d90', '#34383c #2d3135 #26292c'],
  ct: ['#efe9dc #e2dccd #cfc7b4', '#4b4f55 #43474c #3a3e43'],
  st: ['#d5dade #c0c6cb #9aa1a7', '#8d949a #767d83 #62686e'],
  cw: ['#7d848a #636a70 #4c5258', '#5d6369 #4b5156 #3a3f43'],
  f1: ['#d9d3c6 #c9c2b3 #b5ad9c', '#45494f #3d4146 #34383c'],
  f2: ['#c9a77c #b79468 #9c7c53', '#5c4a35 #4f3f2d #423526'],
  hg: ['#8fb86b #74a052 #5c8541', '#35513b #2b4531 #223728'],
  pot: ['#c46c4a #ab5a3b #8e4a30', '#8a4c35 #75402c #603424'],
};
const ONE: Record<string, readonly [string, string]> = {
  cut: ['#8a8378', '#121416'],
  hw: ['#e9e4d8', '#3a3e44'],
  out: ['#b9cd9a', '#1f2a24'],
  gls: ['#a9c8d7', '#2c3b46'],
  wf: ['#8a9197', '#4f565c'],
  dr: ['#c3c9cd', '#737a80'],
  dr2: ['#adb4b9', '#61686e'],
  ldr: ['#9aa1a7', '#555c62'],
  ind: ['#1d2124', '#08090a'],
  led: ['#ff9a1f', '#ffb238'],
  led0: ['#4a3a26', '#2f261b'],
  btn: ['#e6e6e0', '#9da19e'],
  btnr: ['#8e9499', '#555b60'],
  btnp: ['#ffb21a', '#ffc33e'],
  sk: ['#efc6a0', '#b8957a'],
  hr: ['#3b2b22', '#1d1714'],
  pn: ['#3d4552', '#2a3039'],
  s1: ['#3f7fc4', '#35679e'],
  rail: ['#6f767c', '#7d858c'],
  rope: ['#3a3f44', '#a3aab0'],
};
/* style.css の .sm-scn .hit:focus-visible>* はボタンの g に太い線を付け、100 倍に拡げた丸の中の文字まで線が継がれる。
   ここで消し、試作と同じ縁の線だけを残す */
const CSS = `${palette(P, MAT, ONE)}
${['cut', 'hw', 'out', 'gls', 'wf', 'dr', 'dr2', 'ldr', 'ind', 'btnr', 'sk', 'hr'].map((k) => `${P} .${k}{fill:var(--${k})}`).join('')}
${P} .rail{stroke:var(--rail);stroke-width:2.4}${P} .jt{stroke:var(--f1-y);stroke-width:.8}${P} .jt2{stroke:var(--f2-y);stroke-width:.7}${P} .bar{stroke:var(--st-y);stroke-width:2.6;stroke-linecap:round}${P} .rope{stroke:var(--rope);stroke-width:1.6}
${P} .led{fill:var(--led0)}${P} .led.on{fill:var(--led)}${P} .ledt{fill:var(--led);font-weight:700;font-family:var(--sans)}
${P} .fbr{fill:var(--btnr)}${P} .fbb{fill:var(--btn)}${P} .fbb.on{fill:var(--btnp)}${P} .fbt{fill:#15191c;font-weight:700;font-family:var(--sans)}${P} .wt{fill:#fff;font-weight:700;font-family:var(--sans)}
${P} .pl{stroke:var(--pn);stroke-width:3;stroke-linecap:round}${P} .pa{stroke:var(--s1);stroke-width:2.4;stroke-linecap:round}${P} .pt{fill:var(--s1)}${P} .ps{fill:var(--sk)}${P} .ph{fill:var(--hr)}
${P} .mgbg{fill:var(--ct-y)}${P} .mgr{fill:none;stroke:var(--ink-2);stroke-width:1.6}${P} .ld{stroke:var(--ink-2);stroke-width:1.2}
${P} .hit{cursor:pointer}${P} .hit:focus{outline:none}${P} .hit:focus-visible>*{stroke:none}${P} .hit:focus-visible .fbr{stroke:var(--ink);stroke-width:.03}${P} .hit:hover .fbr{fill:var(--ink-3)}`;

/* 寸法 [m]。かごの内側 X 0〜1.4・Y 0〜1.35・高さ 2.3（手前の +X・+Y の壁と天井を切った）。戸は −Y の壁（左上の奥） */
/** 階の高さ */
const FH = 3.6;
const CAR = { w: 1.4, d: 1.35, h: 2.3 };
const D = { a: 0.28, b: 1.08 },
  DH = 2.05;
const SY = -0.16,
  SX = -0.5;
const PANEL = { x0: 1.13, x1: 1.33, z0: 0.8, z1: 1.45 };
const FLOORS: readonly (readonly [number, number])[] = [
  [0, 1],
  [FH, 2],
];

/* 乗場（建物の側）。z0 は階の床。戸の穴から見えるのは乗場の床だけ（見下ろす向きのため）。1 階は石の床、2 階は木の床と鉢植え */
function hall(z0: number, k: number): string {
  let s = top(`${k === 1 ? 'f1' : 'f2'} ft`, -2.6, -2.8, 2, SY, z0);
  if (k === 1)
    for (let x = -2.2; x < 2; x += 0.6)
      s += seg('jt', pt(x, -2.8, z0), pt(x, SY, z0)) + seg('jt', pt(-2.6, x - 0.2, z0), pt(2, x - 0.2, z0));
  else {
    for (let x = -2.4; x < 2; x += 0.3) s += seg('jt2', pt(x, -2.8, z0), pt(x, SY, z0));
    s += box('pot', -0.9, -1.25, z0, -0.55, -0.9, z0 + 0.4) + box('hg', -0.95, -1.3, z0 + 0.4, -0.5, -0.85, z0 + 1.0);
  }
  return s;
}
/* 昇降路の奥の 2 面（乗場の戸の穴と戸の裏）。建物と一緒に動く */
function shaft(): string {
  let s = '';
  for (const [z0, k] of FLOORS) s += hall(z0, k);
  const holes = [0, FH].map((z0) => [D.a, D.b, z0, z0 + DH] as const);
  s += wallY('sh fy', SY, SX, 9, -4, FH + 14, holes);
  s += qX('sh fx', SX, SY, 9, -4, FH + 14);
  for (const [z0, k] of FLOORS) {
    /* 乗場の戸（昇降路の側から見た裏）と敷居 */
    s += `<g data-hd="${k}"><path class="ldr" data-k="l"/><path class="dr2" data-k="r"/></g>`;
    s +=
      top('st ft', D.a - 0.1, SY, D.b + 0.1, SY + 0.06, z0) +
      qY('st fy', SY + 0.06, D.a - 0.1, D.b + 0.1, z0 - 0.08, z0);
    s += qY('cw fy', SY + 0.01, D.a - 0.15, D.b + 0.15, z0 + DH, z0 + DH + 0.15);
  }
  /* レールと、レールを留める金具（1.2 m おき。流れて見える） */
  for (const y of [0.25, 1.1]) {
    s += seg('rail', pt(SX + 0.02, y, -3), pt(SX + 0.02, y, FH + 4));
    for (let z = -3; z < FH + 4; z += 1.2) s += qX('cw fx', SX + 0.06, y - 0.08, y + 0.08, z, z + 0.08);
  }
  return s;
}
const cwt = (): string =>
  box('cw', SX + 0.05, 0.35, 0, SX + 0.3, 1.0, 1.4) + top('cw ft', SX + 0.09, 0.4, SX + 0.26, 0.95, 1.42);

/* かご（画面に止まる） */
function rider(): string {
  const [px, py] = pt(0.75, 0.85, 0);
  return `<g transform="translate(${f1(px)} ${f1(py)}) scale(${f3((S / 22) * 1.1)})"><line class="pl" x1="-1.3" y1="-15.5" x2="-1.3" y2="-1.5"/><line class="pl" x1="1.3" y1="-15.5" x2="1.3" y2="-1.5"/><line class="pa" x1="3.6" y1="-28" x2="4.4" y2="-19"/><path class="pt" d="M-4 -28.6Q-4 -30.2 -2.4 -30.2H2.4Q4 -30.2 4 -28.6V-15H-4Z"/><line class="pa" x1="-3.6" y1="-28" x2="-4.4" y2="-19"/><circle class="ph" cy="-33.8" r="3.8"/></g>`;
}
function car(): string {
  const { w, d, h } = CAR;
  let s = '';
  /* 戸の壁（−Y、穴あき）と、もう 1 枚の奥の壁（X 0）。床 */
  s += '<g data-cd><path class="dr" data-k="l"/><path class="dr2" data-k="r"/></g>';
  s += wallY('ct fy', 0, 0, w, 0, h, [[D.a, D.b, 0, DH]]);
  s += qX('ct fx', 0, 0, d, 0, h);
  s += top('ct ft', 0, 0, w, d, 0);
  s += qY('st fy', 0.005, D.a - 0.05, D.b + 0.05, DH, DH + 0.05);
  /* 階の表示（戸の上） */
  s += qY('ind', 0.005, D.a + 0.12, D.b - 0.12, DH + 0.07, DH + 0.23);
  s += `<g transform="${mY(D.b - 0.12, 0.005, DH + 0.23)}"><text class="ledt" data-ind x="0.17" y="0.14" text-anchor="middle" font-size="0.15">1</text><path class="led" data-ar="u" d="M0.32 0.07L0.37 0.025L0.42 0.07Z"/><path class="led" data-ar="d" d="M0.32 0.09L0.37 0.135L0.42 0.09Z"/></g>`;
  /* 操作盤（戸の左下の袖） */
  s += qY('st fy', 0.01, PANEL.x0, PANEL.x1, PANEL.z0, PANEL.z1);
  s += `<g transform="${mY(PANEL.x1, 0.01, PANEL.z1)}"><circle class="fbb" data-fb="b2" cx="0.1" cy="0.2" r="0.035"/><circle class="fbb" data-fb="b1" cx="0.1" cy="0.32" r="0.035"/></g>`;
  /* 手すり（X 0 の壁） */
  s += seg('bar', pt(0.05, 0.2, 0.85), pt(0.05, 1.15, 0.85));
  s += rider();
  /* 切り口（壁の上の端と、床の手前の端） */
  s += top('cut', 0, -0.06, w, 0, h) + top('cut', -0.06, -0.06, 0, d, h);
  s += qY('cw fy', d, -0.06, w, -0.25, 0) + qX('cw fx', w, -0.06, d, -0.25, 0);
  /* かごの上の枠とロープ */
  s += seg('rope', pt(w / 2, d / 2, h), pt(w / 2, d / 2, h + 3));
  return s;
}

/* 拡大の丸: 操作盤（正面から見た盤を 1 m = 100 px で描く） */
const MG = { cx: 76, cy: 228, r: 58 };
function mag(): string {
  const { cx, cy, r } = MG;
  const k = 100,
    c6 = Math.cos(Math.PI / 6);
  const M = (u: number, v: number): Pt => [cx + (u - 0.3) * c6 * k, cy + (v - 0.48) * k - (u - 0.3) * 0.5 * k];
  const face = (u0: number, v0: number, u1: number, v1: number): string =>
    dd([M(u0, v0), M(u1, v0), M(u1, v1), M(u0, v1)]);
  const mat = (u: number, v: number): string => {
    const [e, f] = M(u, v);
    return `matrix(${f3(c6 * k)} ${f3(-0.5 * k)} 0 ${k} ${f1(e)} ${f1(f)})`;
  };
  let s = `<clipPath id="${ID}mag"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath>`;
  const pc = pt((PANEL.x0 + PANEL.x1) / 2, 0.01, (PANEL.z0 + PANEL.z1) / 2);
  const dx = pc[0] - cx,
    dy = pc[1] - cy,
    L = Math.hypot(dx, dy);
  s += `${seg('ld', [cx + (dx / L) * r, cy + (dy / L) * r], [pc[0] - (dx / L) * 14, pc[1] - (dy / L) * 14])}<circle class="mgr" cx="${f1(pc[0])}" cy="${f1(pc[1])}" r="14"/>`;
  s += `<circle class="mgbg" cx="${cx}" cy="${cy}" r="${r}"/><g clip-path="url(#${ID}mag)">`;
  s += `<path class="ct fy" d="${face(-0.6, -0.5, 1.2, 1.6)}"/>`;
  s += `<path class="st fy" d="${face(0, 0, 0.6, 1.1)}"/>`;
  s += `<path class="ind" d="${face(0.1, 0.07, 0.5, 0.27)}"/>`;
  s += `<g transform="${mat(0.1, 0.07)}"><text class="ledt" data-ind x="0.13" y="0.165" text-anchor="middle" font-size="0.16">1</text><path class="led" data-ar="u" d="M0.25 0.09L0.3 0.04L0.35 0.09Z"/><path class="led" data-ar="d" d="M0.25 0.11L0.3 0.16L0.35 0.11Z"/></g>`;
  const btn = (ev: string, lb: string, u: number, v: number): string =>
    `<g class="hit" data-ev="${ev}" role="button" tabindex="0" aria-label="${lb} 階を押す"><g transform="${mat(u, v)}"><circle class="fbr" r="0.1"/><circle class="fbb" data-fb="${ev}" r="0.075"/><text class="fbt" y="0.036" text-anchor="middle" font-size="0.1">${lb}</text></g></g>`;
  s += btn('b2', '2', 0.3, 0.44);
  s += btn('b1', '1', 0.3, 0.68);
  s += `<g transform="${mat(0.17, 0.9)}"><circle class="btnr" r="0.06"/><text class="wt" y="0.024" text-anchor="middle" font-size="0.065">開</text></g>`;
  s += `<g transform="${mat(0.43, 0.9)}"><circle class="btnr" r="0.06"/><text class="wt" y="0.024" text-anchor="middle" font-size="0.065">閉</text></g>`;
  s += `</g><circle class="mgr" cx="${cx}" cy="${cy}" r="${r}"/>`;
  return s;
}

const svg = (): string =>
  `<rect class="cut" width="480" height="300"/><g data-bld>${shaft()}</g><g data-cwt>${cwt()}</g><line class="rope" data-cr/>${car()}${mag()}`;

/* ---------- 動き ---------- */
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
const ease = (p: number): number => (p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) * (1 - p));
/** 場面の動きの値（an.elev に持つ） */
interface ElevState {
  T: number;
  /** 戸の開き（0〜1） */
  o: number;
  /** 動く状態で戸が閉じきった時刻 [s]（状態に入ってから）。かごはそこから動き出す */
  tc: number | null;
  /** 押したボタンと、その時刻 */
  fb?: string;
  fbT?: number;
}
interface Refs {
  bld: SVGGElement;
  cwt: SVGGElement;
  cr: SVGLineElement;
  cd: SVGGElement;
  hd: SVGGElement[];
  ind: SVGTextElement[];
  au: Element[];
  ad: Element[];
  fb: SVGElement[];
  sig: string;
}
const cache = new WeakMap<SVGSVGElement, Refs>();
function bind(svg: SVGSVGElement): Refs {
  const R: Refs = {
    bld: q<SVGGElement>(svg, '[data-bld]'),
    cwt: q<SVGGElement>(svg, '[data-cwt]'),
    cr: q<SVGLineElement>(svg, '[data-cr]'),
    cd: q<SVGGElement>(svg, '[data-cd]'),
    hd: [q<SVGGElement>(svg, '[data-hd="1"]'), q<SVGGElement>(svg, '[data-hd="2"]')],
    ind: qa<SVGTextElement>(svg, '[data-ind]'),
    au: qa(svg, '[data-ar="u"]'),
    ad: qa(svg, '[data-ar="d"]'),
    fb: qa(svg, '[data-fb]'),
    sig: '',
  };
  cache.set(svg, R);
  return R;
}
const st = (k: Kit): ElevState => {
  if (!k.an.elev) k.an.elev = { T: 0, o: 0, tc: null } satisfies ElevState;
  return k.an.elev as ElevState;
};
/* 戸の片側の面。o は開き（1 で戸袋に収まって見えない） */
function leaf(o: number, side: string | undefined, plane: (a: number, b: number) => string): string {
  const c = (D.a + D.b) / 2,
    w = (c - D.a) * (1 - o);
  if (w < 0.005) return '';
  return side === 'l' ? plane(D.a, D.a + w) : plane(D.b - w, D.b);
}
function setDoor(g: SVGGElement, o: number, plane: (a: number, b: number) => string): void {
  for (const el of g.children) el.setAttribute('d', leaf(o, (el as SVGElement).dataset.k, plane));
}

function frame(svg: SVGSVGElement, s: string, now: number, k: Kit): void {
  const W = st(k);
  const R = cache.get(svg) ?? bind(svg);
  const dt = Math.min(60, k.dt || 16) / 1000;
  W.T += dt;
  const t = (now - k.t0) / 1000;
  const moving = s === 'up' || s === 'dn';
  const want = moving ? 0 : t > 0.3 ? 1 : W.o;
  W.o = want > W.o ? Math.min(want, W.o + dt / 0.6) : Math.max(want, W.o - dt / 0.5);
  let z: number;
  if (moving) {
    /* 戸が閉じきってから動き出し、2.5 秒の状態の終わりに合わせて着く */
    if (W.o > 0) W.tc = null;
    else if (W.tc === null) W.tc = t;
    const from = s === 'up' ? 0 : FH,
      to = s === 'up' ? FH : 0;
    const p = W.tc === null ? 0 : clamp((t - W.tc) / Math.max(0.6, 2.42 - W.tc), 0, 1);
    z = from + (to - from) * ease(p);
  } else {
    z = s === 'f2' ? FH : 0;
    W.tc = null;
  }
  /* かごは止めたまま、建物を −z だけ動かす。おもりはかごと逆に動くので、かごから見ると 2 倍の速さ */
  R.bld.setAttribute('transform', `translate(0 ${f1(z * S)})`);
  const zc = 4.6 - 2 * z;
  R.cwt.setAttribute('transform', `translate(0 ${f1(-zc * S)})`);
  const [rx, ry] = pt(SX + 0.175, 0.675, zc + 1.42);
  R.cr.setAttribute('x1', f1(rx));
  R.cr.setAttribute('x2', f1(rx));
  R.cr.setAttribute('y1', '-10');
  R.cr.setAttribute('y2', f1(ry));
  const o = moving ? 0 : W.o;
  setDoor(R.cd, o, (a, b) => dd([pt(a, -0.01, 0), pt(b, -0.01, 0), pt(b, -0.01, DH), pt(a, -0.01, DH)]));
  R.hd.forEach((g, i) => {
    const z0 = i ? FH : 0,
      oo = !moving && (s === 'f2') === (i === 1) ? W.o : 0;
    setDoor(g, oo, (a, b) =>
      dd([pt(a, SY + 0.02, z0), pt(b, SY + 0.02, z0), pt(b, SY + 0.02, z0 + DH), pt(a, SY + 0.02, z0 + DH)]),
    );
  });
  const num = z > FH / 2 ? '2' : '1';
  const fresh = W.T - (W.fbT ?? -99) < 0.3;
  const sig = `${num}${s}${fresh ? W.fb : ''}`;
  if (sig !== R.sig) {
    R.sig = sig;
    for (const e of R.ind) e.textContent = num;
    for (const e of R.au) e.classList.toggle('on', s === 'up');
    for (const e of R.ad) e.classList.toggle('on', s === 'dn');
    for (const e of R.fb)
      e.classList.toggle(
        'on',
        (e.dataset.fb === 'b2' && s === 'up') ||
          (e.dataset.fb === 'b1' && s === 'dn') ||
          (fresh && W.fb === e.dataset.fb),
      );
  }
}

export const ELEV_ART: Pick<Scene, 'svg' | 'css' | 'enter' | 'event' | 'frame'> = {
  svg,
  css: CSS,
  enter(s, _t, k) {
    if (s === 'f1' || s === 'f2') k.sfx.pon();
  },
  event(ev, _t, k) {
    const W = st(k);
    W.fb = ev;
    W.fbT = W.T;
  },
  frame,
};
