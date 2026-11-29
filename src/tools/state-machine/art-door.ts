/**
 * 自動ドアの絵: 歩道から見た店の入口（2026-11-28 の案 a、ユーザーの判断）。1 m = 48 px で来る人ごと見せる。
 * 格子は X が左下へ（店の正面に沿う）、Y が右下へ（店から歩道へ）、Z が上。店の正面は Y = 0 の面
 */
import { f1, f3, isoAt, palette, seg } from './iso';
import { type Kit, q, qa, type Scene } from './kit';

const P = '.sc-door';
const S = 48;
const { cx: CX, cy: CY, pt, dd, top, box, mY: mF } = isoAt(222, 232, S);

const MAT: Record<string, readonly [string, string]> = {
  bd: ['#d6d0c3 #c9c2b3 #bcb4a3', '#3a3e44 #33373c #2b2e33'],
  mt: ['#c3c8cc #a9afb4 #8f969c', '#7d848a #6a7177 #575d62'],
  sw: ['#dfdbd1 #cfcabe #b7b0a2', '#4a4d50 #404346 #34373a'],
  pt: ['#8fb86b #74a052 #5c8541', '#35513b #2b4531 #223728'],
  sn: ['#3a4148 #2f353b #252a2f', '#272c31 #202428 #191c20'],
};
const ONE: Record<string, readonly [string, string]> = {
  bg: ['#dfdbd1', '#2c2f32'],
  jt: ['#cbc6ba', '#3e4144'],
  gl: ['#a9c8d7', '#2c3b46'],
  gls: ['#d6e7ef', '#3f5260'],
  fr: ['#a3aab0', '#80888e'],
  lfr: ['#5f676e', '#b4bbc1'],
  in: ['#4f565d', '#16191c'],
  inf: ['#8f8a80', '#24272a'],
  sh: ['#8e7a63', '#4a4036'],
  mat: ['#5d6267', '#1e2124'],
  sign: ['#c8614a', '#8a4636'],
  led0: ['#4a2a28', '#3a2220'],
  led: ['#ff4a3a', '#ff6a5c'],
  sk: ['#efc6a0', '#b8957a'],
  hr: ['#3b2b22', '#1d1714'],
  pn: ['#3d4552', '#2a3039'],
  s0: ['#d9574a', '#a84a40'],
  s1: ['#3f7fc4', '#35679e'],
  s2: ['#e3a53a', '#b08434'],
  s3: ['#4f9a6b', '#3e7a55'],
};
const CSS = `${palette(P, MAT, ONE)}
${P} .bg{fill:var(--bg)}${P} .jt{stroke:var(--jt);stroke-width:.8}${P} .gl{fill:var(--gl)}${P} .gls{fill:var(--gls)}${P} .fr{fill:var(--fr)}${P} .lfr{fill:var(--lfr)}
${P} .in{fill:var(--in)}${P} .inf{fill:var(--inf)}${P} .shf{fill:var(--sh)}${P} .mat{fill:var(--mat)}${P} .sign{fill:var(--sign)}
${P} .led{fill:var(--led0)}${P} .led.on{fill:var(--led)}
${P} .pl{stroke:var(--pn);stroke-width:3;stroke-linecap:round}${P} .pa{stroke-width:2.4;stroke-linecap:round}${P} .ps{fill:var(--sk)}${P} .ph,${P} .phb{fill:var(--hr)}
${P} .pp .phb{display:none}${P} .pp.bk .phb{display:inline}${P} .pp.bk .ph{display:none}
${[0, 1, 2, 3].map((i) => `${P} .pp.c${i} .pt{fill:var(--s${i})}${P} .pp.c${i} .pa{stroke:var(--s${i})}`).join('')}
${P} .hz{fill:transparent}${P} .hit:focus-visible{outline:none}${P} .hit:focus-visible .hz{stroke:var(--ink);stroke-width:1.6;stroke-dasharray:4 3}`;

/* 寸法 [m]: 開口は X −1〜1、高さ 2.1。扉は 2 枚の引き分けで、それぞれ 0.95 m 動く。両わきは固定のガラス（FIX） */
const DW = 1.0,
  DH = 2.1,
  TR = 0.95,
  LY = 0.05;
const WT = 7;

/* 扉 1 枚（幅 DW + 0.02、正面の座標で描く） */
function leaf(side: number): string {
  const w = DW + 0.02;
  return `<g data-lf="${side}"><rect class="lfr" width="${w}" height="${DH}"/><rect class="gl" x="0.06" y="0.08" width="${f3(w - 0.12)}" height="${f3(DH - 0.22)}"/><path class="gls" d="M0.2 0.5L0.5 0.2H0.62L0.2 0.62ZM0.2 0.86L0.82 0.24V0.34L0.2 0.96Z"/></g>`;
}

function facade(): string {
  let s = '';
  /* 壁の正面（開口の左右と上） */
  s += box('bd', -9, -0.3, 0, 9, 0, WT);
  /* 開口の奥: 店の中の床と、奥の暗がり（開口の形で切り抜く） */
  const op = dd([pt(DW, 0, 0), pt(-DW, 0, 0), pt(-DW, 0, DH), pt(DW, 0, DH)]);
  s += `<clipPath id="door-op"><path d="${op}"/></clipPath><g clip-path="url(#door-op)"><path class="in" d="${op}"/>${top('inf', -3, -4, 3, 0)}${box('shf', -0.8, -3.6, 0, 0.9, -3.1, 1.5)}<g data-in></g></g>`;
  /* 固定のガラス（FIX）と、その外側の飾り窓 */
  for (const b of [DW + 1.15, -DW]) {
    s += `<g transform="${mF(b, 0, DH)}"><rect class="fr" width="1.15" height="${DH}"/><rect class="gl" x="0.06" y="0.08" width="1.03" height="${f3(DH - 0.22)}"/></g>`;
  }
  for (const x of [DW + 1.6, -DW - 1.6 - 2.2]) {
    s += `<g transform="${mF(x + 2.2, 0, DH)}"><rect class="fr" width="2.2" height="1.5"/><rect class="gl" x="0.06" y="0.06" width="2.08" height="1.38"/><path class="gls" d="M0.3 0.7L0.8 0.2H0.95L0.3 0.85Z"/></g>`;
  }
  /* 床のマット（外） */
  s += top('mat', -DW - 0.15, LY + 0.04, DW + 0.15, 0.95, 0.01);
  return s;
}
/* 無目（扉の上の箱。中に駆動部）と、起動センサ */
function header(): string {
  let s = box('mt', -DW - 1.2, 0, DH, DW + 1.2, 0.16, DH + 0.32);
  s += box('sn', -0.2, 0.16, DH + 0.06, 0.2, 0.24, DH + 0.24);
  s += `<g transform="${mF(0.2, 0.24, DH + 0.24)}"><rect class="sn ft" x="0.04" y="0.04" width="0.32" height="0.06" rx="0.02"/><circle class="led" data-led cx="0.31" cy="0.14" r="0.04"/></g>`;
  /* 店の看板の帯と、2 階の窓 */
  s += `<g transform="${mF(9, 0, 3.15)}"><rect class="sign" width="18" height="0.5"/></g>`;
  for (let x = 7; x > -9; x -= 3.2)
    s += `<g transform="${mF(x, 0, 5.3)}"><rect class="fr" width="2.2" height="1.4"/><rect class="gl" x="0.06" y="0.06" width="2.08" height="1.28"/></g>`;
  return s;
}

function ground(): string {
  let s = `<rect class="bg" width="480" height="300"/>${top('sw ft', -12, 0, 12, 8)}`;
  for (let x = -10; x <= 10; x++) s += seg('jt', pt(x, 0), pt(x, 8));
  for (let y = 1; y <= 8; y++) s += seg('jt', pt(-12, y), pt(12, y));
  /* 植え込み（店の右わき） */
  s += box('pt', -6.2, 0, 0, -4.4, 0.8, 0.55);
  return s;
}

/* 人（足もとを 0,0）。絵は 1 m = 22 px で描き、S / 22 倍する */
const SC_P = S / 22;
const figure = (i: number): string =>
  `<g class="pp c${i % 4}" data-p="${i}" display="none"><line class="pl" data-k="l1"/><line class="pl" data-k="l2"/><line class="pa" data-k="a2"/><path class="pt" d="M-4 -28.6Q-4 -30.2 -2.4 -30.2H2.4Q4 -30.2 4 -28.6V-15H-4Z"/><line class="pa" data-k="a1"/><circle class="ps" cy="-33.6" r="3.7"/><path class="ph" d="M-3.9 -33.4A3.9 3.9 0 0 1 3.9 -33.4Q0 -35.4 -3.9 -33.4Z"/><circle class="phb" cy="-33.8" r="3.8"/></g>`;
const NP = 3;

function hits(): string {
  const z = dd([pt(DW + 0.2, 0.1), pt(-DW - 0.2, 0.1), pt(-DW - 0.2, 2.6), pt(DW + 0.2, 2.6)]);
  const sn = pt(0, 0.24, DH + 0.15);
  return `<g class="hit" data-ev="sense" role="button" tabindex="0" aria-label="人が来る"><path class="hz" d="${z}"/><circle class="hz" cx="${f1(sn[0])}" cy="${f1(sn[1])}" r="14"/></g>`;
}

function svg(): string {
  let s = ground() + facade();
  s += `<g data-lv>${leaf(0)}${leaf(1)}</g>${header()}`;
  s += '<g data-out></g>';
  for (let i = 0; i < NP; i++) s += figure(i);
  return s + hits();
}

/* ---------- 動き ---------- */
/** 人が現れる位置（足もとが画面の下の端） */
const Y0 = 2.75;
/** 扉が開ききらないときに待つ位置 */
const YW = 0.5;
/** 中に入って向きを変える位置（頭が扉の上の壁に隠れない深さ） */
const YI = -0.32;
interface Ped {
  slot: number;
  x: number;
  y: number;
  ph: number;
  ux: number;
  uy: number;
  dir: number;
  col: number;
  mv?: boolean;
  gone?: boolean;
}
/** 場面の動きの値（an.door に持つ） */
interface DoorState {
  T: number;
  /** 扉の開き（0〜1） */
  o: number;
  /** 今の状態に入ったときの開き（閉まる途中から開き直すときはその位置から動かす） */
  o0?: number;
  pc: number;
  P: Ped[];
  sn: number;
}
interface PedRefs {
  g: SVGGElement;
  l1: SVGLineElement;
  l2: SVGLineElement;
  a1: SVGLineElement;
  a2: SVGLineElement;
  st: string;
  lay: string;
}
interface Refs {
  lf: SVGGElement[];
  inn: SVGGElement;
  out: SVGGElement;
  led: SVGCircleElement;
  pp: PedRefs[];
  o: number;
  ledOn?: boolean;
  ok?: string;
}
const cache = new WeakMap<SVGSVGElement, Refs>();
function bind(svg: SVGSVGElement): Refs {
  const R: Refs = {
    lf: [0, 1].map((i) => q<SVGGElement>(svg, `[data-lf="${i}"]`)),
    inn: q<SVGGElement>(svg, '[data-in]'),
    out: q<SVGGElement>(svg, '[data-out]'),
    led: q<SVGCircleElement>(svg, '[data-led]'),
    pp: qa<SVGGElement>(svg, '.pp').map((g) => ({
      g,
      l1: q<SVGLineElement>(g, '[data-k=l1]'),
      l2: q<SVGLineElement>(g, '[data-k=l2]'),
      a1: q<SVGLineElement>(g, '[data-k=a1]'),
      a2: q<SVGLineElement>(g, '[data-k=a2]'),
      st: '',
      lay: '',
    })),
    o: -1,
  };
  cache.set(svg, R);
  return R;
}
const st = (k: Kit): DoorState => {
  if (!k.an.door) k.an.door = { T: 0, o: 0, pc: 0, P: [], sn: -99 } satisfies DoorState;
  return k.an.door as DoorState;
};
function spawn(W: DoorState): void {
  const last = W.P[W.P.length - 1];
  if (last && last.y > Y0 - 0.9) return;
  const used = new Set(W.P.map((p) => p.slot));
  let slot = 0;
  while (used.has(slot)) slot++;
  if (slot >= NP) return;
  W.P.push({
    slot,
    x: [0.1, -0.25, 0.3][W.pc % 3],
    y: Y0,
    ph: 0,
    ux: -0.866,
    uy: -0.5,
    dir: W.pc % 2 ? 1 : -1,
    col: W.pc++ % 4,
  });
}

function frame(svg: SVGSVGElement, s: string, now: number, k: Kit): void {
  const W = st(k);
  const R = cache.get(svg) ?? bind(svg);
  const dt = Math.min(60, k.dt || 16) / 1000;
  W.T += dt;
  /* 扉の開き（0〜1）。開く途中・閉まる途中は 1 秒。閉まる途中から開き直すときは、その位置から */
  const t = (now - k.t0) / 1000;
  const o0 = W.o0 ?? W.o;
  if (s === 'op') W.o = Math.min(1, o0 + (1 - o0) * Math.min(1, t / 1));
  else if (s === 'on') W.o = 1;
  else if (s === 'cs') W.o = Math.max(0, o0 * (1 - Math.min(1, t / 1)));
  else W.o = 0;
  /* 動きの途中はゆっくり始まりゆっくり止まる */
  const e = W.o < 0.5 ? 2 * W.o * W.o : 1 - 2 * (1 - W.o) * (1 - W.o);
  if (R.o !== e) {
    R.o = e;
    R.lf[0].setAttribute('transform', mF(DW + TR * e, LY, DH));
    R.lf[1].setAttribute('transform', mF(0.02 - TR * e, LY, DH));
  }
  const ledOn = W.T - W.sn < 0.6;
  if (R.ledOn !== ledOn) {
    R.ledOn = ledOn;
    R.led.classList.toggle('on', ledOn);
  }
  /* 人: 扉の前まで歩き、すき間が 0.9 m に満たないうちは待つ。入ったら奥へ */
  const gap = 2 * TR * e;
  for (const p of W.P) {
    let mx = 0,
      my = 0;
    if (p.y > YI) {
      let ny = p.y - 1.3 * dt;
      if (p.y >= YW && ny < YW && gap < 0.9) ny = YW;
      ny = Math.max(YI, ny);
      my = ny - p.y;
      p.y = ny;
    } else {
      /* 中に入ったら向きを変え、開口のわきへ（固定のガラスの陰に入って見えなくなる） */
      const nx = p.x + p.dir * 1.2 * dt;
      mx = nx - p.x;
      p.x = nx;
      if (Math.abs(p.x) > 1.75) p.gone = true;
    }
    const stp = Math.hypot(mx, my);
    if (stp > 1e-5) {
      const sx = -(mx - my) * CX,
        sy = (mx + my) * CY,
        sl = Math.hypot(sx, sy);
      p.ux = sx / sl;
      p.uy = sy / sl;
    }
    p.ph += (stp / 1.2) * Math.PI * 2;
    p.mv = stp > 1e-4;
  }
  W.P = W.P.filter((p) => !p.gone);
  const used = new Set<number>();
  for (const p of W.P) {
    const V = R.pp[p.slot];
    used.add(p.slot);
    const g = V.g;
    /* 開口を越えた人は店の中の層へ移し、開口の形で切り抜く */
    const lay = p.y < 0.04 ? 'in' : 'out';
    if (V.lay !== lay) {
      V.lay = lay;
      (lay === 'in' ? R.inn : R.out).append(g);
    }
    const [px, py] = pt(p.x, p.y);
    g.setAttribute('transform', `translate(${f1(px)} ${f1(py)}) scale(${f3(SC_P)})`);
    const cls = `pp c${p.col}${p.uy < 0 ? ' bk' : ''}`;
    if (V.st !== cls) {
      V.st = cls;
      g.setAttribute('class', cls);
    }
    if (g.getAttribute('display')) g.removeAttribute('display');
    const sw = p.mv ? 3.0 * Math.sin(p.ph) : 0;
    /* 進む向き（−Y）は画面の左上 */
    const fx = p.ux * sw,
      fy = p.uy * sw * 0.5;
    V.l1.setAttribute('x1', '-1.3');
    V.l1.setAttribute('y1', '-15.5');
    V.l1.setAttribute('x2', f1(-1.3 + fx));
    V.l1.setAttribute('y2', f1(-1.5 + fy));
    V.l2.setAttribute('x1', '1.3');
    V.l2.setAttribute('y1', '-15.5');
    V.l2.setAttribute('x2', f1(1.3 - fx));
    V.l2.setAttribute('y2', f1(-1.5 - fy));
    V.a1.setAttribute('x1', '-3.6');
    V.a1.setAttribute('y1', '-28');
    V.a1.setAttribute('x2', f1(-4.4 - fx * 0.5));
    V.a1.setAttribute('y2', f1(-18.5 - fy * 0.5));
    V.a2.setAttribute('x1', '3.6');
    V.a2.setAttribute('y1', '-28');
    V.a2.setAttribute('x2', f1(4.4 + fx * 0.5));
    V.a2.setAttribute('y2', f1(-18.5 + fy * 0.5));
  }
  for (let j = 0; j < NP; j++) if (!used.has(j)) R.pp[j].g.setAttribute('display', 'none');
  /* 外の人は手前（Y が大きい）ほど後に描く */
  const outs = W.P.filter((p) => p.y >= 0.04).sort((a, b) => a.y - b.y);
  const ok = outs.map((p) => p.slot).join(',');
  if (R.ok !== ok) {
    R.ok = ok;
    for (const p of outs) R.out.append(R.pp[p.slot].g);
  }
}

export const DOOR_ART: Pick<Scene, 'svg' | 'css' | 'enter' | 'event' | 'frame'> = {
  svg,
  css: CSS,
  enter(s, _t, k) {
    const W = st(k);
    W.o0 = W.o;
    if (s === 'op') k.sfx.whir(true);
    if (s === 'cs') k.sfx.whir(false);
  },
  event(_ev, _t, k) {
    const W = st(k);
    W.sn = W.T;
    spawn(W);
  },
  frame,
};
