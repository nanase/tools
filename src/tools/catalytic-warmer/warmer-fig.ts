/**
 * 白金触媒カイロの図。実物の 68 × 101 mm を 220 × 327 の座標で描く（1 mm = 3.235）。
 * 断面と外観を切り替え、触媒の温度の色・分子の粒・点火の炎を毎フレーム合わせる。
 * フタの通気孔は単純な縦のスリットにしている。市販の製品の図柄や刻印は描かない（design/pages/catalytic-warmer.md）
 */
import { clamp } from '@lib/num/clamp';
import { perfNow } from '@lib/num/clock';
import { parkMiller } from '@lib/num/rng';
import { $$, svgEl } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';
import { catColor, f1, mix } from './paint';
import { Scene } from './scene';
import { FULL, FULL_Q, type Warmer } from './sim';

export type View = 'sec' | 'out';

/* ---------- 形 ---------- */
/** フタの輪郭。断面ではタンクの肩に触れないよう短くする */
const cap = (y: number): string =>
  `M1.5 ${y}V40C3 25 14 17 28 11C46 4 62 1.5 82 1.5H138C158 1.5 174 4 192 11C206 17 217 25 218.5 40V${y}`;
const CAP = cap(165);
const CAP_SEC = cap(161.5);
/** 口金の右から始めて、タンクを左回りに 1 周する */
const TANK_WALL =
  'C40 128 24 131 16 135.5Q8.5 139 8.5 147V167H1.5V300Q1.5 321 25 323.5Q110 328 195 323.5Q218.5 321 218.5 300V167H211.5V147Q211.5 139 204 135.5C196 131 180 128 156 126';
const TANK = `M64 126${TANK_WALL}`;
const TANK_FRONT = 'M1.5 165H218.5V300Q218.5 321 195 323.5Q110 328 25 323.5Q1.5 321 1.5 300Z';
/** フタの上の小さな孔の中心 */
const VENT = [58, 93, 127, 162];
/** フタの正面の通気孔（縦のスリット 9 本） */
const SLIT = Array.from({ length: 9 }, (_, i) => {
  const x = 38 + i * 18,
    a = x - 2.2,
    b = x + 2.2;
  return `<path d="M${a} 40.2A2.2 2.2 0 0 1 ${b} 40.2V65.8A2.2 2.2 0 0 1 ${a} 65.8Z"/>`;
}).join('');
/** 酸素の入ってくる位置（触媒の中央からのずれ） */
const INLET = [
  [-72, -59],
  [72, -59],
  [-54, -59],
  [54, -59],
];
/** 火口の金具の正面。中央の切り欠きと左右の窓がある */
const BURNER =
  'M52 122V90Q52 76 67 76H92L101.5 104H118.5L128 76H153Q168 76 168 90V122ZM63.5 86.5V102.5H95.5L89.5 86.5ZM156.5 86.5V102.5H124.5L130.5 86.5Z';
/** 火口を中央で切った断面。上は左右が開いている */
const BURNER_SEC = 'M50 125.5H53.5V92Q53.5 79 65 77.5M170 125.5H166.5V92Q166.5 79 155 77.5M87 77.5H92.5M133 77.5H127.5';
const CATALYST =
  'M57 108V95Q60 89 68 91Q76 86 84 90Q92 86 100 89Q110 85 119 89Q128 86 136 90Q145 86 152 91Q161 89 163 95V108Z';

/** 引き出し線の付く部品の名前: [x, y, 名前の y, 名前] */
const NAMES: Record<View, [number, number, number, string][]> = {
  sec: [
    [212, 24, -8, 'フタ'],
    [166, 88, 62, '火口'],
    [150, 99, 106, '触媒'],
    [186, 232, 232, '綿'],
  ],
  out: [
    [182, 56, 72, '通気孔'],
    [212, 24, -8, 'フタ'],
    [212, 240, 240, 'タンク'],
  ],
};

/* ---------- 塗り ---------- */
type Stop = [offset: number, color: string, opacity?: number];
const stops = (list: Stop[]): string =>
  list
    .map(
      ([o, c, a]) =>
        `<stop offset="${o}" stop-color="var(--cw-${c})"${a === undefined ? '' : ` stop-opacity="${a}"`}/>`,
    )
    .join('');
/** めっきの金属の横方向の映り込み */
const CHROME: Stop[] = [
  [0, 'cr3'],
  [0.05, 'cr2'],
  [0.16, 'cr0'],
  [0.34, 'cr1'],
  [0.62, 'cr0'],
  [0.86, 'cr1'],
  [0.95, 'cr2'],
  [1, 'cr3'],
];
const DEFS = `<defs>
<clipPath id="cw-tank"><path d="M66 128${TANK_WALL}L154 128Z"/></clipPath>
<clipPath id="cw-cap"><path d="${CAP}Z"/></clipPath>
<mask id="cw-vent" maskUnits="userSpaceOnUse" x="-20" y="-20" width="260" height="220"><rect x="-20" y="-20" width="260" height="220" fill="#fff"/>${VENT.map((x) => `<rect x="${x - 10}" y="-12" width="20" height="24" fill="#000"/>`).join('')}</mask>
<linearGradient id="cw-fuel" x1="0" y1="0" x2="0" y2="1"><stop data-k="fuelTop" offset="0" stop-color="var(--cw-bz)"/><stop data-k="fuelEnd" offset="1" stop-color="var(--cw-bz)"/></linearGradient>
<linearGradient id="cw-chrome" x1="0" y1="0" x2="1" y2="0">${stops(CHROME)}</linearGradient>
<linearGradient id="cw-lighter" x1="0" y1="0" x2="0" y2="1">${stops([
  [0, 'cr3'],
  [0.25, 'cr1'],
  [0.5, 'cr0'],
  [1, 'cr2'],
])}</linearGradient>
<linearGradient id="cw-inside" x1="0" y1="0" x2="1" y2="0">${stops([
  [0, 'cr3', 0.5],
  [0.12, 'cr2', 0.32],
  [0.5, 'cr1', 0.22],
  [0.88, 'cr2', 0.32],
  [1, 'cr3', 0.5],
])}</linearGradient>
<radialGradient id="cw-glow"><stop offset="0" stop-color="#ff8a2e"/><stop offset="1" stop-color="#ff8a2e" stop-opacity="0"/></radialGradient>
</defs>`;

/** 綿の繊維 */
function cotton(r: () => number): string {
  let d = '';
  for (let i = 0; i < 420; i++) {
    const x = 4 + r() * 212,
      y = 126 + r() * 200,
      a = r() * 6.3,
      l = 4 + r() * 7;
    d += `M${f1(x)} ${f1(y)}q${f1(Math.cos(a) * l)} ${f1(Math.sin(a) * l)} ${f1(Math.cos(a + 0.9) * l * 1.6)} ${f1(Math.sin(a + 0.9) * l * 1.6)}`;
  }
  return d;
}
/** 触媒のガラス繊維の毛羽 */
function fuzz(r: () => number, n: number): string {
  let d = '';
  for (let i = 0; i < n; i++) {
    const x = 58 + r() * 104,
      y = 90 + r() * 16,
      a = -0.5 - r() * 2.2,
      l = 4 + r() * 5,
      b = (r() - 0.5) * 8;
    d += `M${f1(x)} ${f1(y)}q${f1(b)} ${f1(-l * 0.4)} ${f1(Math.cos(a) * l * 1.5)} ${f1(Math.sin(a) * l)}`;
  }
  return d;
}
/** 断面の壁: 濃い輪郭の中に金属の色を重ねる */
const wall = (d: string, w: number, inner = d): string =>
  `<path d="${d}" fill="none" stroke="var(--ink)" stroke-width="${w}" stroke-linejoin="round"/><path data-wall d="${inner}" fill="none" stroke="var(--cw-metal)" stroke-width="${w === 4.8 ? 2.6 : 2.2}" stroke-linejoin="round"/>`;
const chrome = (d: string, w: number, more = ''): string =>
  `<path d="${d}" fill="url(#cw-chrome)" stroke="var(--cw-crl)" stroke-width="${w}" ${more}/>`;
const warmth = (d: string): string => `<path data-warm d="${d}" fill="#e8741e" opacity="0"/>`;

function markup(): string {
  const r = parkMiller(7);
  const tankSec =
    `<g data-k="tankSec"><g clip-path="url(#cw-tank)"><rect y="124" width="220" height="206" fill="var(--cw-cot)"/>` +
    '<path d="M66 124L71 330H149L154 124Z" fill="var(--cw-cot2)"/><rect y="124" width="220" height="206" fill="url(#cw-fuel)"/>' +
    `<path d="${cotton(r)}" fill="none" stroke="var(--cw-cotl)" stroke-width=".7"/>` +
    '<path d="M66 124L71 330M154 124L149 330M88 330V139H132V330" fill="none" stroke="var(--cw-cote)" stroke-width="1.3"/></g>' +
    `${wall(TANK, 4.8)}</g>`;
  const tankOut =
    `<g data-k="tankOut">${chrome(`M52 127${TANK_WALL}Z`, 1.3)}` +
    '<path d="M52 127C40 128 24 131 16 135.5Q11 138 9 143Q110 128 211 143Q209 138 204 135.5C196 131 180 128 168 127Z" fill="var(--cw-cr3)" opacity=".55"/>' +
    chrome(TANK_FRONT, 1.3) +
    '<path d="M3 304Q6 317 27 319Q110 323 193 319Q214 317 217 304" fill="none" stroke="var(--cw-cr3)" stroke-width="4" opacity=".5"/>' +
    `<path d="M2 167H218" stroke="#fff" stroke-opacity=".7" stroke-width="1.2"/>${warmth(TANK_FRONT)}</g>`;
  const catalyst =
    '<ellipse data-k="glow" cx="110" cy="96" rx="78" ry="40" fill="url(#cw-glow)" opacity="0"/>' +
    `<path data-k="cat" d="${CATALYST}"/>` +
    `<path data-k="fuzz1" d="${fuzz(r, 150)}" fill="none" stroke-width="1" stroke-linecap="round"/>` +
    `<path data-k="fuzz2" d="${fuzz(r, 110)}" fill="none" stroke-width=".9" stroke-linecap="round"/>`;
  const burnerOut =
    `<g data-k="burnerOut">${chrome(BURNER, 1.4, 'fill-rule="evenodd" stroke-linejoin="round"')}` +
    '<path d="M73 102.5V97H82V102.5M138 102.5V97H147V102.5" fill="var(--cw-cr1)" stroke="var(--cw-crl)" stroke-width="1"/>' +
    `${chrome('M50 127Q50 122 54 122H102L104 124H116L118 122H166Q170 122 170 127Z', 1.3)}</g>`;
  const holes = VENT.map((x) => `M${x - 9} ${x < 60 || x > 160 ? 5.5 : 3}h18`).join('');
  const lid =
    `<g data-k="lid" class="cw-lid"><g data-k="lidSec" mask="url(#cw-vent)">${wall(CAP_SEC, 4.8)}</g>` +
    `<g data-k="lidOut"><path d="${CAP}Z" fill="url(#cw-chrome)"/><g clip-path="url(#cw-cap)" fill="none"><path d="${CAP}" stroke="var(--cw-cr3)" stroke-width="17" opacity=".6"/><path d="${CAP}" stroke="var(--cw-cr0)" stroke-width="5" transform="translate(0 3.5)" opacity=".8"/></g>${warmth(`${CAP}Z`)}` +
    `<path d="${holes}" stroke="var(--cw-crd)" stroke-width="2.2" stroke-linecap="round"/>` +
    `<g fill="#fff" opacity=".75" transform="translate(.8 .9)">${SLIT}</g><g fill="var(--cw-crd)">${SLIT}</g>` +
    `<path d="${CAP}Z" fill="none" stroke="var(--cw-crl)" stroke-width="1.3"/></g></g>`;
  const flame =
    '<g data-k="flame" opacity="0"><path data-k="flameOut" fill="#ffb02e" stroke="#e0661a" stroke-width="1.2"/><path data-k="flameIn" fill="#fff1b8"/>' +
    '<g transform="translate(122 83) rotate(-34)" stroke="var(--cw-crl)" stroke-width="1.2"><path d="M0 -3.5H52V3.5H0Z" fill="url(#cw-lighter)"/><path d="M4 -3.5V3.5M9 -3.5V3.5"/><path d="M52 -6Q52 -9 57 -9H190V11H57Q52 11 52 6Z" fill="var(--cw-lig)"/></g></g>';
  return (
    `${DEFS}<g data-k="back"></g><g data-k="bag"></g>` +
    `<g data-k="lidIn" class="cw-lid"><path d="${CAP}Z" fill="url(#cw-inside)"/><g fill="none" stroke="var(--ink-3)" stroke-width="1" opacity=".85">${SLIT}</g></g>` +
    tankSec +
    tankOut +
    '<path data-k="burnerDark" d="M56 122V92Q56 80 68 80H152Q164 80 164 92V122Z" fill="var(--cw-crd)"/>' +
    `<g data-k="burnerBack" opacity=".6">${chrome(BURNER, 1, 'fill-rule="evenodd"')}</g>` +
    `<g data-k="mouth">${wall('M64 127V109M156 127V109', 4.8, 'M64 127V110M156 127V110')}</g>` +
    catalyst +
    `<g data-k="parts"></g>` +
    `<g data-k="burnerSec"><path d="${BURNER}" fill="none" stroke="var(--ink-3)" stroke-width="1" opacity=".85"/>${wall(BURNER_SEC, 4.2)}</g>` +
    burnerOut +
    lid +
    flame +
    '<g data-k="names" font-size="14" fill="none" stroke="var(--ink-2)" stroke-width="1"></g>'
  );
}

/* ---------- 分子の粒 ---------- */
type Mol = 'bz' | 'o2' | 'h2o' | 'co2';
const COUNT: Record<Mol, number> = { bz: 9, o2: 10, h2o: 8, co2: 7 };
interface Part {
  mol: Mol;
  i: number;
  el: SVGElement;
  /** 1 周の中の初めの位置 */
  phase: number;
  side: 1 | -1;
}

/** 断面だけ・外観だけに出す部品 */
const ONLY: Record<View, string[]> = {
  sec: ['tankSec', 'lidIn', 'lidSec', 'burnerSec', 'burnerBack', 'mouth'],
  out: ['tankOut', 'lidOut', 'burnerDark', 'burnerOut'],
};

export class WarmerFig {
  private readonly el: Record<string, SVGElement> = {};
  private readonly walls: SVGElement[];
  private readonly warm: SVGElement[];
  private readonly parts: Part[] = [];
  private readonly scene: Scene;
  private view: View = 'sec';
  private phase = 0;
  private catKey = Number.NaN;

  constructor(private readonly root: SVGGElement) {
    root.innerHTML = markup();
    for (const e of $$<SVGElement>('[data-k]', root)) this.el[e.dataset.k ?? ''] = e;
    this.walls = $$<SVGElement>('[data-wall]', root);
    this.warm = $$<SVGElement>('[data-warm]', root);
    this.scene = new Scene(this.el.back, this.el.bag);
    for (const mol of Object.keys(COUNT) as Mol[])
      for (let i = 0; i < COUNT[mol]; i++) {
        const el = svgEl(
          'g',
          { fill: `var(--cw-${mol})`, stroke: 'var(--surface)', 'stroke-width': 0.7, opacity: 0 },
          this.el.parts,
        );
        if (mol === 'o2') for (const cx of [-3.3, 3.3]) svgEl('circle', { cx, r: 3.8 }, el);
        else svgEl('circle', { r: mol === 'bz' ? 4.3 : 4 }, el);
        this.parts.push({ mol, i, el, phase: (i * 0.618) % 1, side: i % 2 ? 1 : -1 });
      }
    this.setView('sec');
  }

  setView(v: View): void {
    this.view = v;
    for (const k of ['sec', 'out'] as const)
      for (const name of ONLY[k]) this.el[name].style.display = k === v ? '' : 'none';
    /* 断面では粒を火口の金具の奥に、外観ではフタの手前に描く */
    this.root.insertBefore(this.el.parts, v === 'sec' ? this.el.burnerSec : this.el.flame);
    this.el.names.innerHTML = NAMES[v]
      .map(
        ([x, y, ty, name]) =>
          `<circle cx="${x}" cy="${y}" r="2" fill="var(--ink)" stroke="none"/><path d="M${x} ${y}L227 ${ty}h4"/><text class="cw-halo" x="233" y="${ty + 5}">${name}</text>`,
      )
      .join('');
  }

  draw(w: Warmer, dt: number, flame: boolean): void {
    const { el } = this;
    this.scene.draw(w.place, w.bag);
    const f = clamp(w.fuel / FULL, 0, 1);
    el.fuelTop.setAttribute('stop-opacity', (0.42 * f).toFixed(3));
    el.fuelEnd.setAttribute('stop-opacity', (0.62 * Math.sqrt(f)).toFixed(3));
    this.heat(w);
    el.names.style.display = w.bag || flame ? 'none' : '';
    el.lid.style.transform = flame ? 'translateY(-70px)' : '';
    el.lid.style.opacity = el.lidIn.style.opacity = flame ? '0' : '1';
    el.flame.setAttribute('opacity', flame ? '1' : '0');
    if (flame) {
      const j = RM.matches ? 0 : Math.sin(perfNow() / 60) * 3;
      el.flameOut.setAttribute(
        'd',
        `M121 84C112 96 92 92 95 74C97 56 ${108 + j} 46 ${106 + j} 12C${122 + j} 34 134 60 121 84Z`,
      );
      el.flameIn.setAttribute(
        'd',
        `M118 83C110 89 101 85 103 74C105 64 ${111 + j / 2} 60 ${110 + j / 2} 42C${120 + j / 2} 58 125 70 118 83Z`,
      );
    }
    this.flow(w, dt, flame);
  }

  /** 触媒と金属の、温度の色 */
  private heat(w: Warmer): void {
    const { el } = this,
      key = Math.round(w.T / 4);
    if (key !== this.catKey) {
      this.catKey = key;
      const c = catColor(w.T);
      el.cat.setAttribute('fill', mix(c, '#1c1410', 0.38));
      el.fuzz1.setAttribute('stroke', c);
      el.fuzz2.setAttribute('stroke', mix(c, '#fff4e0', 0.42));
    }
    el.glow.setAttribute('opacity', clamp((w.T - 120) / 700, 0, 0.5).toFixed(3));
    const body = clamp((w.Tb - 20) / 130, 0, 0.34),
      metal = mix('var(--cw-metal)', '#e0661a', body);
    for (const x of this.walls) x.setAttribute('stroke', metal);
    for (const x of this.warm) x.setAttribute('opacity', (body * 0.12).toFixed(3));
  }

  /** 分子の粒を動かす。数と速さは発熱に合わせる */
  private flow(w: Warmer, dt: number, flame: boolean): void {
    const r = clamp(w.q / FULL_Q, 0, 1.2),
      sec = this.view === 'sec',
      /* 外観でフタがある間は、中の粒を見せない */
      hidden = !sec && !flame;
    if (!RM.matches) this.phase += Math.min(dt, 0.05) * (0.12 + 0.5 * r);
    for (const p of this.parts) {
      const u = (this.phase + p.phase) % 1,
        show = (k: number) => clamp(k * COUNT[p.mol] - p.i, 0, 1);
      let x: number,
        y: number,
        o: number,
        s = 1;
      if (p.mol === 'bz') {
        x = 110 + Math.sin(p.i * 2.3 + u * 3) * 34;
        y = 148 - u * 46;
        o = w.fuel > 0.005 && sec ? show(0.35 + 0.65 * r) : 0;
      } else if (p.mol === 'o2') {
        const [dx, dy] = INLET[p.i % 4],
          top = 112 + dy;
        if (hidden) {
          x = 110 + dx + Math.sign(dx) * 30 * (1 - u);
          y = top + 16 * (1 - u);
          s = 1.5 - 0.9 * u;
        } else {
          x = 110 + dx * (flame ? 1.35 : 1) * (1 - u) + p.side * (14 + p.i * 2.5) * u;
          y = top + (96 - top) * u - 16 * Math.sin(u * 3.1);
        }
        o = show(r * 1.05);
      } else {
        const vent = VENT[(p.i + (p.mol === 'h2o' ? 0 : 2)) % 4],
          a = Math.min(1, u / 0.7),
          b = Math.max(0, (u - 0.7) / 0.3);
        x = 110 + (vent - 110) * (0.35 + 0.65 * a) + Math.sin(u * 9 + p.i) * 3;
        y = 88 - 86 * a - 30 * b;
        o = hidden && y > -3 ? 0 : show(r);
      }
      /* 出入りで薄くする */
      o *= clamp(u * 6, 0, 1) * clamp((1 - u) * 6, 0, 1) * (flame ? 0.4 : 1);
      p.el.setAttribute('transform', `translate(${f1(x)} ${f1(y)}) scale(${s.toFixed(2)})`);
      p.el.setAttribute('opacity', o.toFixed(2));
    }
  }
}
