/**
 * アクションを横から見た製図風の図（SVG、単位は mm）。部品の外形は Hirschkorn (2004) の図 A.1 の線で、面にして塗る（parts.ts）。
 * 地面の座標は y が上向きなので、部品は scale(1,−1) の群の中に描く。固定の台・弦のブリッジ・ダンパーは論文のモデルになく、仮の形。
 * 整調の値は、弦と鍵の前に引いた寸法線でも示す。段階のコマの絵も同じ部品で描く
 */
import type { Body } from '@lib/cards/shared/piano-action-geom';
import { CONTACTS, PG2, PG3 } from '@lib/cards/shared/piano-action-geom';
import { gp, headGap, pose, type Reg, type Rig, touch } from './model';
import { CHECK_HEAD, type Face, SOLID } from './parts';

const MM = 1000;
const r2 = (v: number) => Math.round(v * 100) / 100;
const deg = (a: number) => r2((a * 180) / Math.PI);
/** 描く順（奥から） */
const PARTS: readonly Body[] = ['key', 'whippen', 'rep', 'jack', 'hammer'];
/**
 * 整調の値が関わる所。parts は塗って強調する部品で、台・ボタン・ねじ・バックチェック・弦は値の名前（on）で選ぶ。
 * 寸法線も同じ名前で選ぶ
 */
export type RegId = keyof Reg;
const REG_PARTS: Record<RegId, readonly string[]> = {
  dip: ['key'],
  blow: ['hammer'],
  letoff: ['jack'],
  drop: ['rep'],
  check: [],
  spring: ['rep'],
};
/** 値 k を強調しているときのクラス名 */
const hiOf = (k: RegId, on: RegId | null) => (k === on ? ' pa-hi' : '');
const faces = (l: readonly Face[]) => l.map(([c, d]) => `<path class="${c}" d="${d}"/>`).join('');
/** 表のバックチェックの点 [m]（鍵の座標） */
const CHECK0 = [-0.2192, 0.0817] as const;
/** 力をかける鍵の前の点・ハンマーの頭の先 [m]（部品の座標） */
const KEY_FRONT = [0.2278, 0.0261] as const,
  HEAD_TOP = [-0.1321, 0.0356] as const;

/* ---------- ダンパー（論文のモデルにない。仮の形） ---------- */
/** 鍵の後ろの端（ダンパーのてこのフェルトが載る点）[m]、てこの軸の x・針金の x [mm]、てこが鍵に触れるまでの隙間 [mm] */
const KEY_TAIL = [-0.233, 0.0167] as const;
/** ダンパーのてこのフェルトが鍵に載っている接触の番号（モデルの 13 か所の後） */
export const DAMPER_N = 14;
const DMP_PX = -300,
  DMP_WX = -262,
  DMP_GAP = 3.9;
/** ダンパーの持ち上がり [mm]。鍵の後ろが 3.9 mm 上がってから、その 0.56 倍で上がる */
export function damperLift(q: ArrayLike<number>, q0: ArrayLike<number>): number {
  const y = gp(pose(q), 'key', KEY_TAIL)[1],
    y0 = gp(pose(q0), 'key', KEY_TAIL)[1];
  return Math.max(0, 0.56 * (y - y0) * MM - 2.2);
}

/* ---------- 要素の文字列 ---------- */
const VB_WIDE = [-322, -208, 578, 242] as const,
  /** 狭い画面: 鍵の前の長い部分を切る */
  VB_NARROW = [-286, -204, 294, 238] as const,
  VB_THUMB = [-298, -206, 270, 226] as const;
/** 図の幅がこれより狭ければ VB_NARROW にする [px] */
const NARROW_W = 668;
/** 弦の左の端と、弦を押さえるブリッジの位置 [mm] */
const STR_X = [-322, -106] as const;

/** 固定の台・レール・ブリッジ（斜線は切り口。整調で高さが変わるものは rig から） */
function fixed(rig: Rig, on: RegId | null = null): string {
  const f = rig.front * MM,
    b = rig.button * MM,
    s = rig.str * MM;
  const key =
    `<rect class="pa-cut" x="-340" y="-80" width="640" height="64.5"/><path class="pa-cut" d="M-15 -15.5L-10 -2.2L10 -2.2L15 -15.5Z"/><line class="pa-pin" x1="0" x2="0" y1="-2" y2="35"/>` +
    `</g><g class="pa-fx${hiOf('dip', on)}"><rect class="pa-cut" x="205" y="-15.5" width="24.4" height="${r2(f + 14.5)}"/><rect class="pa-felt" x="207.5" y="${r2(f - 1)}" width="19.4" height="6" rx="2"/></g><g class="pa-fx">` +
    `<rect class="pa-cut" x="-216" y="-15.5" width="25" height="4"/><rect class="pa-felt" x="-214" y="-11.5" width="21" height="6" rx="2"/>`;
  const rails =
    `<circle class="pa-felt" cx="-192.1" cy="76.6" r="5"/><circle class="pa-cut" cx="-192.1" cy="76.6" r="2.4"/>` +
    `<rect class="pa-cut" x="-190" y="31" width="27" height="12.5" rx="1"/><path class="pa-flg" d="M-187.5 43.5L-187 53C-187 60.5 -175 60.5 -175 53L-174.5 43.5Z"/>` +
    `<rect class="pa-cut" x="-73" y="${r2(b + 34)}" width="30" height="${r2(81 - b)}" rx="1"/><path class="pa-flg" d="M-95 116.6C-95 109 -82.5 108.5 -81 115L-43 115L-43 126L-90 126C-94 125 -95 121 -95 116.6Z"/>`;
  const bridge =
    `<path class="pa-cut" d="M-120 240L-120 ${r2(s + 9)}L-92 ${r2(s + 9)}L-92 240Z"/>` +
    `<path class="pa-flg" d="M-110 ${r2(s + 9)}L-110 ${r2(s - 2.5)}C-110 ${r2(s - 6)} -102 ${r2(s - 6)} -102 ${r2(s - 2.5)}L-102 ${r2(s + 9)}Z"/>`;
  return `<g><g class="pa-fx">${key}${rails}${bridge}</g></g>`;
}
/** レットオフボタンとドロップねじ（部品の手前に描く） */
function stops(rig: Rig, on: RegId | null = null): string {
  const b = rig.button * MM,
    d = r2(rig.dropY * MM),
    x = -84.3;
  return (
    `<g class="pa-fx${hiOf('letoff', on)}"><line class="pa-rod" x1="-58" x2="-58" y1="${r2(b + 5)}" y2="${r2(b + 36)}"/><rect class="pa-flg" x="-64" y="${r2(b + 1.6)}" width="12" height="4.4" rx="1"/><rect class="pa-felt" x="-64" y="${r2(b)}" width="12" height="1.8"/></g>` +
    `<g class="pa-fx${hiOf('drop', on)}"><line class="pa-rod" x1="${x}" x2="${x}" y1="${d}" y2="129.5"/><rect class="pa-flg" x="${x - 3}" y="128.6" width="6" height="2.6" rx=".6"/><circle class="pa-felt" cx="${x}" cy="${d}" r="3.3"/></g>`
  );
}
const tf = (o: readonly number[], a: number) => `translate(${r2(o[0] * MM)},${r2(o[1] * MM)}) rotate(${deg(a)})`;
type Cls = (b: string) => string;
/** 強調する部品（focus）は塗り、ほかは薄く。focus が空なら全部ふつう */
const clsOf =
  (focus: readonly string[]): Cls =>
  (b) =>
    focus.length ? (focus.includes(b) ? 'em' : 'dim') : '';
function bodies(q: ArrayLike<number>, rig: Rig, cls: Cls, on: RegId | null = null): string {
  const P = pose(q),
    dx = r2((rig.check[0] - CHECK0[0]) * MM),
    dy = r2((rig.check[1] - CHECK0[1]) * MM);
  /* バックチェック: 頭を整調の位置へ動かし、針金は根元を残して傾ける */
  const check = `<line class="pa-wire" x1="-208.3" y1="28" x2="${r2(-218 + dx)}" y2="${r2(61 + dy)}"/><g transform="translate(${dx},${dy})">${faces(CHECK_HEAD)}</g>`;
  let s = '';
  for (const b of PARTS) {
    const at = tf(P.o[b], P.a[b]);
    s += `<g class="pa-pt ${b} ${cls(b)}" transform="${at}">${faces(SOLID[b])}</g>`;
    /* バックチェックは鍵に立つが、整調の値を指したときは鍵と分けて強調する */
    if (b === 'key')
      s += `<g class="pa-pt key ${on === 'check' ? 'em pa-hi' : on ? 'dim' : cls(b)}" transform="${at}">${check}</g>`;
  }
  /* 回転の中心: 鍵・ウィッペン・ハンマー（動かない）と、ジャック・レペティションレバー（ウィッペンの上） */
  for (const [x, y] of [[0, 0], PG2, PG3, P.o.jack, P.o.rep])
    s += `<circle class="pv" cx="${r2(x * MM)}" cy="${r2(y * MM)}" r="1.7"/>`;
  return s;
}
/**
 * ダンパー: 頭は自分の重さで弦に載り、てこは針金で頭から下がる。てこの先のフェルトは、静止のとき
 * 鍵の後ろの端から DMP_GAP だけ上にあり、鍵がそれだけ上がると触れて持ち上がり始める（鍵の深さの途中から上がる）
 */
function damper(q: ArrayLike<number>, q0: ArrayLike<number>, rig: Rig, cls: string): string {
  const k0 = gp(pose(q0), 'key', KEY_TAIL),
    tx = k0[0] * MM,
    /* てこの軸の高さ（静止のとき） */
    py = k0[1] * MM + DMP_GAP + 4.5,
    dl = damperLift(q, q0),
    a = Math.atan2(dl, DMP_WX - DMP_PX),
    L = tx - DMP_PX + 8,
    hy = rig.str * MM + 0.6,
    y = (d: number) => r2(hy + d);
  return (
    `<g class="pa-pt damper ${cls}"><g transform="translate(${DMP_PX},${r2(py)}) rotate(${deg(a)})"><rect class="w" x="-5" y="-3" width="${r2(L + 5)}" height="6" rx="2"/><rect class="f" x="${r2(tx - DMP_PX - 4)}" y="-4.6" width="8" height="2"/><circle class="pv" cx="0" cy="0" r="1.7"/></g>` +
    `<g transform="translate(0,${r2(dl)})"><line class="pa-wire" x1="${DMP_WX}" x2="${DMP_WX}" y1="${r2(py + 1)}" y2="${y(5)}"/><rect class="f" x="-271" y="${y(0)}" width="18" height="5"/><path class="w" d="M-272.5 ${y(5)}L-251.5 ${y(5)}L-251.5 ${y(15)}C-251.5 ${y(18)} -272.5 ${y(18)} -272.5 ${y(15)}Z"/></g></g>`
  );
}

/** 段階のコマの絵（強調する部品のほかは薄く） */
export function thumbSvg(q: ArrayLike<number>, q0: ArrayLike<number>, rig: Rig, focus: readonly string[]): string {
  const c = clsOf(focus),
    y = r2(rig.str * MM);
  return `<svg class="pa-asv" viewBox="${VB_THUMB.join(' ')}" aria-hidden="true"><g transform="scale(1,-1)">${fixed(rig)}<line class="str" x1="${STR_X[0]}" x2="${STR_X[1]}" y1="${y}" y2="${y}"/>${damper(q, q0, rig, c('damper'))}${bodies(q, rig, c)}${stops(rig)}</g></svg>`;
}

/* ---------- 主の図 ---------- */
export interface Draw {
  q: ArrayLike<number>;
  /** 強調する部品（空なら全部ふつう） */
  focus: readonly string[];
  /** 力を伝えている接触の番号・図の上に輪を付ける接触の番号 */
  on: readonly number[];
  hl: number;
  /** 指している整調の値。関わる部品と寸法線を強調し、focus より優先する */
  reg: RegId | null;
  /** 鍵の前を押している・ハンマーの頭の速さ [m/s]（null なら出さない） */
  push: boolean;
  vel: number | null;
  /** 打弦の波紋（打った点 [mm]・打ってからの実時間 [s]・弦の振れの大きさ [mm]・減衰の時定数 [s]） */
  ripples: readonly Ripple[];
}
export interface Ripple {
  x: number;
  age: number;
  a: number;
  tau: number;
}
/** 波紋の速さ（見やすい速さ）[mm/s]: 弦を伝わる山・まわりへ広がる輪 */
const C_STR = 90,
  C_RING = 45;
/** 弦の線（打った点から左右へ山が伝わる）と、打った点から広がる輪。y は下向き */
function stringSvg(str: number, rs: readonly Ripple[]): string {
  const y0 = -str * MM;
  if (!rs.length) return `<line class="str" x1="${STR_X[0]}" x2="${STR_X[1]}" y1="${r2(y0)}" y2="${r2(y0)}"/>`;
  let d = '';
  for (let x = STR_X[0]; x <= STR_X[1]; x += 1) {
    let u = 0;
    for (const r of rs) {
      const A = r.a * Math.exp(-r.age / r.tau),
        s = r.age * C_STR,
        g = (z: number) => Math.exp(-(z * z) / 50);
      u += (A / 2) * (g(x - r.x - s) + g(x - r.x + s));
    }
    d += `${d ? 'L' : 'M'}${x} ${r2(y0 - u)}`;
  }
  let rings = '';
  for (const r of rs)
    for (let k = 0; k < 3; k++) {
      const a = r.age - 0.35 * k,
        o = (1 - r.age / 2.4) * Math.min(1, r.a / 3);
      if (a > 0 && o > 0)
        rings += `<circle class="rip" cx="${r2(r.x)}" cy="${r2(y0)}" r="${r2(a * C_RING)}" style="opacity:${r2(o)}"/>`;
    }
  return `${rings}<path class="str" d="${d}"/>`;
}
/** 名前と役割を出す部品 */
export type PartTip = 'button' | 'drop' | 'check';
export const PART_TIP: Record<PartTip, { name: string; role: string }> = {
  button: {
    name: 'レットオフボタン',
    role: 'ジャックのつま先が当たる止め。ジャックはナックルの下から抜け、ハンマーは自分の勢いで弦を打つ',
  },
  drop: {
    name: 'ドロップねじ',
    role: 'レペティションレバーの先が上がりすぎないよう止めるねじ。ハンマーが落ちてレバーに載る高さ（ドロップ）を決める',
  },
  check: {
    name: 'バックチェック',
    role: '鍵の後ろに立つ部品。落ちてきたハンマーの尾を受け止め、弦をもう一度打つのを防ぐ',
  },
};
/** 図の上で名前を出せる所（SVG の座標、y は下向き） */
export type Spot =
  | { kind: 'contact'; n: number; x: number; y: number; r: number }
  | { kind: 'part'; id: PartTip; x: number; y: number; r: number; y2?: number };

/** 図に寸法を書く整調の値 [mm] */
type Dims = Pick<Reg, 'letoff' | 'drop' | 'check' | 'dip'>;
/** 寸法線の矢じり（(x, y) が先。s が 1 なら下向き、−1 なら上向き） */
const arrow = (x: number, y: number, s: 1 | -1) =>
  `M${r2(x - 1.4)} ${r2(y - 5 * s)}L${r2(x)} ${r2(y)}L${r2(x + 1.4)} ${r2(y - 5 * s)}Z`;

export class ActionFig {
  /** 直前に描いた、名前を出せる所 */
  spots: Spot[] = [];
  private rig: Rig | null = null;
  private q0: ArrayLike<number> = [0, 0, 0, 0, 0];
  private dims: Dims = { letoff: 0, drop: 0, check: 0, dip: 0 };
  private readonly g: SVGGElement;
  private readonly top: SVGGElement;
  private readonly lab: HTMLElement;
  private vb: readonly number[] = VB_WIDE;
  /** 1 mm の幅 [px]。文字の間を空けるのに使う */
  private k = 2;
  private readonly svg: SVGSVGElement;
  constructor(svg: SVGSVGElement, lab: HTMLElement) {
    svg.setAttribute('viewBox', VB_WIDE.join(' '));
    this.svg = svg;
    svg.innerHTML = `<g transform="scale(1,-1)"></g><g></g>`;
    this.g = svg.firstElementChild as SVGGElement;
    this.top = svg.lastElementChild as SVGGElement;
    this.lab = lab;
  }
  /** 整調と静止の姿勢（弦・ボタン・ドロップねじ・フロントレール・バックチェックの位置と寸法）を変える */
  setRig(rig: Rig, q0: ArrayLike<number>, reg: Dims): void {
    this.rig = rig;
    this.q0 = q0;
    this.dims = reg;
  }
  /** 画面の点（client 座標）に近い、名前を出せる所（tol は許す距離 [px]） */
  hit(cx: number, cy: number, tol: number): Spot | null {
    const r = this.svg.getBoundingClientRect(),
      k = this.vb[2] / Math.max(1, r.width),
      x = this.vb[0] + (cx - r.left) * k,
      y = this.vb[1] + (cy - r.top) * k;
    let best: Spot | null = null,
      bd = Infinity;
    for (const s of this.spots) {
      /* ドロップねじは、ねじの棒も含める */
      const yy = s.kind === 'part' && s.y2 !== undefined ? Math.min(s.y, Math.max(s.y2, y)) : s.y;
      const d = Math.hypot(x - s.x, y - yy) - s.r;
      /* 接触の点を部品より先に選ぶ */
      const w = s.kind === 'contact' ? d - 2 * k : d;
      if (d < tol * k && w < bd) {
        bd = w;
        best = s;
      }
    }
    return best;
  }
  /** SVG の座標を、図の中の位置 [px] に */
  px(x: number, y: number): [number, number] {
    const r = this.svg.getBoundingClientRect(),
      k = r.width / this.vb[2];
    return [(x - this.vb[0]) * k, (y - this.vb[1]) * k];
  }
  /** 図の幅 w [px] に合わせる。狭ければ鍵の前を切って、機構を大きく見せる。切ったら true */
  setWidth(w: number): boolean {
    const narrow = w < NARROW_W;
    this.vb = narrow ? VB_NARROW : VB_WIDE;
    this.k = Math.max(0.5, w / this.vb[2]);
    this.svg.setAttribute('viewBox', this.vb.join(' '));
    return narrow;
  }
  /** SVG の座標（y は下向き）を、図に重ねる HTML の位置（%）にする */
  private pc(x: number, y: number): string {
    const v = this.vb;
    return `left:${r2(((x - v[0]) / v[2]) * 100)}%;top:${r2(((y - v[1]) / v[3]) * 100)}%`;
  }
  /**
   * 整調の寸法線と、静止のハンマーの点線。弦からの距離（打弦距離・レットオフ・ドロップ・バックチェック）は
   * ハンマーの頭の右に、鍵の深さは鍵の前に引く。[線, 名前]
   */
  private sizes(rig: Rig, on: RegId | null): [string, string] {
    const P0 = pose(this.q0),
      D = this.dims,
      str = -rig.str * MM,
      blow = headGap(P0, rig.str) * MM,
      x0 = -204,
      x1 = -191,
      xt = -179;
    let s = `<g class="pa-ghost" transform="scale(1,-1)"><path transform="${tf(P0.o.hammer, P0.a.hammer)}" d="${SOLID.hammer[1][1]}${SOLID.hammer[0][1]}"/></g>`,
      lab = '';
    s += `<g class="pa-sz${hiOf('blow', on)}"><line class="pa-dm" x1="${x0}" x2="${x0}" y1="${r2(str)}" y2="${r2(str + blow)}"/><path class="pa-dma" d="${arrow(x0, str + 0.4, -1)}${arrow(x0, str + blow, 1)}"/><line class="pa-dm2" x1="-222" x2="${x0 + 3}" y1="${r2(str + blow)}" y2="${r2(str + blow)}"/></g>`;
    /* 名前は弦に近い順に積み、文字の高さ（約 13 px）だけ離す */
    const gap = 13.2 / this.k,
      rows = (
        [
          ['letoff', 'レットオフ', D.letoff * MM],
          ['drop', 'ドロップ', D.drop * MM],
          ['check', 'バックチェック', D.check * MM],
          ['blow', '打弦距離', blow],
        ] as [RegId, string, number][]
      ).sort((a, b) => a[2] - b[2]);
    let yl = str - 0.2 * gap;
    for (const [k, nm, v] of rows) {
      const whole = k === 'blow',
        hi = hiOf(k, on);
      yl = Math.max(yl + gap, str + v + (whole ? -12 : 3));
      s += whole
        ? `<path class="pa-dm2 pa-sz${hi}" d="M${x0} ${r2(yl)}H${xt - 2}"/>`
        : `<path class="pa-dm2 pa-sz${hi}" d="M${x0 - 3} ${r2(str + v)}H${x1 - 5}L${x1 + 5} ${r2(yl)}H${xt - 2}"/>`;
      lab += `<span class="pa-dml${hi}" style="${this.pc(xt, yl)}">${nm} <b>${Number(v.toFixed(1))}</b></span>`;
    }
    if (this.vb === VB_WIDE) {
      const y = -gp(P0, 'key', KEY_FRONT)[1] * MM,
        dip = D.dip * MM,
        x = 247;
      s += `<g class="pa-sz${hiOf('dip', on)}"><path class="pa-dm2" d="M243 ${r2(y)}H${x + 3}M243 ${r2(y + dip)}H${x + 3}"/><path class="pa-dm" d="M${x} ${r2(y - 26)}V${r2(y)}M${x} ${r2(y + dip)}V${r2(y + dip + 9)}"/><path class="pa-dma" d="${arrow(x, y, 1)}${arrow(x, y + dip, -1)}"/></g>`;
      /* 名前は力の矢印の左（上に置くと、幅 1100 px 台で整調の欄に隠れる） */
      lab += `<span class="pa-dml r${hiOf('dip', on)}" style="${this.pc(221, y - 14)}">鍵の深さ <b>${Number(dip.toFixed(1))}</b></span>`;
    }
    return [s, lab];
  }
  draw(o: Draw): void {
    const rig = this.rig;
    if (!rig) return;
    const on = o.reg,
      /* 値を指している間は、関わらない部品を薄くする（空の並びでは全部ふつうになるので、当たらない名前を足す） */
      c = clsOf(on ? [...REG_PARTS[on], '-'] : o.focus),
      P = pose(o.q);
    this.g.innerHTML = `${fixed(rig, on)}<g class="pa-fx${hiOf('blow', on)}" transform="scale(1,-1)">${stringSvg(rig.str, o.ripples)}</g>${damper(o.q, this.q0, rig, c('damper'))}${bodies(o.q, rig, c, on)}${stops(rig, on)}`;
    /* 上に重ねるもの（y は下向き） */
    let s = '';
    const spots: Spot[] = [];
    const dot = (n: number, p: readonly number[]) => {
      const x = r2(p[0] * MM),
        y = r2(-p[1] * MM);
      s += `<circle class="pa-cglow" cx="${x}" cy="${y}" r="5"/><circle class="cdot" cx="${x}" cy="${y}" r="2.3"/>`;
      spots.push({ kind: 'contact', n, x, y, r: 2.3 });
    };
    for (const n of o.on) dot(n, touch(P, CONTACTS[n - 1], rig).x);
    /* ダンパーのてこのフェルトが鍵の後ろの端に載っている間 */
    if (damperLift(o.q, this.q0) > 0) dot(DAMPER_N, gp(P, 'key', KEY_TAIL));
    const h = spots.find((x) => x.kind === 'contact' && x.n === o.hl);
    if (h) s += `<circle class="chl" cx="${h.x}" cy="${h.y}" r="6.5"/>`;
    if (o.push) {
      const k = gp(P, 'key', KEY_FRONT),
        x = r2(k[0] * MM),
        y = r2(-k[1] * MM - 2);
      s += `<path class="pushh" d="M${r2(x - 1.2)} ${r2(y - 24)}h2.4v17h3.4L${x} ${y}L${r2(x - 4.6)} ${r2(y - 7)}h3.4Z"/>`;
    }
    const [lines, names] = this.sizes(rig, on);
    s += lines;
    if (o.vel !== null) {
      const p = gp(P, 'hammer', HEAD_TOP),
        x = r2(p[0] * MM - 21),
        y0 = r2(-p[1] * MM + 10),
        y1 = r2(y0 - Math.min(32, 8 + o.vel * 8));
      s += `<path class="velh" d="M${r2(x - 0.9)} ${y0}V${r2(y1 + 6)}h-2.7L${x} ${y1}l3.6 6h-2.7V${y0}Z"/>`;
    }
    this.top.innerHTML = s;
    /* 色のない小さな部品の名前（引き出し線なしで、すぐ横に）。狭い図では 2 行に折る */
    const b = rig.button * MM,
      d = rig.dropY * MM,
      ck = gp(P, 'key', [rig.check[0] - 0.006, rig.check[1] - 0.004]),
      tight = this.k < 1.6 || this.vb === VB_NARROW;
    spots.push(
      { kind: 'part', id: 'button', x: -58, y: -(b + 2.5), r: 6 },
      { kind: 'part', id: 'drop', x: -84.3, y: -d, r: 4, y2: -130 },
      { kind: 'part', id: 'check', x: ck[0] * MM, y: -ck[1] * MM, r: 11 },
    );
    this.spots = spots;
    const name = (id: PartTip, x: number, y: number, t: string, cls = '') =>
      `<span class="a-lab hv${cls}${(id === 'button' ? 'letoff' : id) === on ? ' pa-hi' : ''}" data-p="${id}" style="${this.pc(x, y)}">${t}</span>`;
    this.lab.innerHTML =
      names +
      `<span class="a-lab" style="${this.pc(-134, -rig.str * MM - (tight ? 9 : 6))}">弦</span>` +
      name('button', -50, -(b + 2.5), tight ? 'レットオフ<br>ボタン' : 'レットオフボタン') +
      name('drop', tight ? -74 : -78, tight ? -140 : -135, 'ドロップねじ') +
      (tight
        ? name('check', -217, -43, 'バック<br>チェック', ' r')
        : name('check', -233, -76, 'バック<br>チェック', ' r'));
  }
}
