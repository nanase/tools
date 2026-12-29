/**
 * バスの図: 市販のセンサ基板を机に並べ、4 本組のケーブルで隣どうしをつないだ場面。
 * GND・VDD・SDA・SCL は左右の端子の間をまっすぐ通り、それぞれから分かれた配線が、手前の線の下をくぐって IC の端子まで届く。
 * 主役は SDA と SCL なので、電源とグランドは細く、くすんだ色にする
 */
import { type View, viewOf } from '@lib/gfx/board-parts';
import { mix } from '@lib/gfx/color';
import {
  chip,
  desk,
  deskColor,
  outlineStroke,
  ribbon,
  type Shape,
  slab,
  supply,
  tags,
  WIRE,
} from '@lib/gfx/desk-board';
import type { BusView, DevView } from './bus-view';
import { badge, type Fonts, face } from './face';
import { drawIcon } from './icons';
import {
  chipR,
  coin,
  crystal,
  disc,
  type G,
  groundRail,
  hole,
  jumpers,
  LOW,
  lid,
  lit,
  METAL,
  ON,
  openDrain,
  PAD,
  POWER,
  pad,
  resistorCode,
  seg,
  via,
} from './parts';

export interface SceneTheme extends Fonts {
  dark: boolean;
}
/** 基板の面の奥行きの位置。線は奥から GND・VDD・SDA・SCL */
const Y = { back: 31, gnd: 42, vdd: 53, sda: 67, scl: 81, dip: 87.5, pad: 93, chip: 97, chipF: 142, front: 230 };
const T = { icon: 163, bits: 203, mark: 151.5 };
/** 機器ごとの基板。どの色も、線の色（水色・黄）と役割の色（橙・緑・紫）から離してある */
const BOARDS: Record<'m' | 'tmp' | 'mem' | 'rtc', { mask: string; shape: Shape }> = {
  m: { mask: '#262b31', shape: 'square' },
  tmp: { mask: '#26375a', shape: 'round' },
  mem: { mask: '#3c3652', shape: 'notch' },
  rtc: { mask: '#2b4638', shape: 'cut' },
};
const boardOf = (d: DevView) => BOARDS[d.icon === 'tmp' || d.icon === 'mem' || d.icon === 'rtc' ? d.icon : 'm'];

/** 基板 1 枚の並べ方。x と w のほかは、基板の左の縁からの距離 */
export interface Place {
  x: number;
  w: number;
  /** IC の左の縁と幅 */
  ic: number;
  icw: number;
  /** IC へ下りる配線 */
  at: { gnd: number; sda: number; scl: number; vdd: number };
}
export interface Layout {
  narrow: boolean;
  /** 1 枚目の左: 電源とグランドの線と、プルアップ抵抗の右の端 */
  tv: number;
  tg: number;
  tr: number;
  /** 線の名前の文字の大きさ（電源とグランド・SDA と SCL）と、基板の右の縁との間 */
  small: number;
  large: number;
  margin: number;
  boards: Place[];
}
/** 等幅の文字 3 つの幅（文字の大きさに対する割合） */
const NAME = 1.8;
/**
 * 幅 w に n 枚の基板を並べる。1 枚目はプルアップ抵抗の右に、最後の 1 枚は線の名前の左に、IC へ下りる配線との間が空くまで広げる
 */
export function layout(w: number, n: number): Layout {
  const narrow = w < 598,
    tight = n > 4,
    gap = narrow ? 12 : tight ? 22 : 30,
    edge = narrow ? 10 : 14,
    left = narrow ? 4 : tight ? 13 : 20,
    right = narrow ? 4 : 22,
    margin = narrow ? 4 : tight ? 5 : 9,
    small = narrow ? 9.5 : 10,
    large = narrow ? 11 : 13,
    tv = narrow ? 5 : 11,
    tg = tv + (narrow ? 8 : 10),
    tr = tv + (narrow ? (tight ? 20 : 24) : 42),
    icOf = (u: number) => (narrow ? Math.min(u - 8, 52) : Math.min(u - 28, 76)),
    room = w - 2 * edge - gap * (n - 1);
  let u = room / n,
    a = 0,
    z = 0;
  /* 両端の広げる分は中の基板の幅で決まるので、繰り返し計算して合わせる（数回で動かなくなる） */
  for (let i = 0; i < 12; i++) {
    a = Math.max(narrow ? 0 : 40, tr + 6 + 0.94 * icOf(u) + right - u);
    z = Math.max(0, left + 0.94 * icOf(u) + 5 + NAME * large + margin - u);
    u = (room - a - z) / n;
  }
  const icw = icOf(u);
  let x = edge;
  const boards = Array.from({ length: n }, (_, k): Place => {
    const bw = u + (k === 0 ? a : k === n - 1 ? z : 0),
      ic = k === 0 ? bw - icw - right : k === n - 1 ? left : narrow || tight ? (bw - icw) / 2 : left,
      p = {
        x,
        w: bw,
        ic,
        icw,
        at: { gnd: ic + icw * 0.06, sda: ic + icw * 0.28, scl: ic + icw * 0.68, vdd: ic + icw * 0.94 },
      };
    x += bw + gap;
    return p;
  });
  return { narrow, tv, tg, tr, small, large, margin, boards };
}

interface Ctx {
  g: G;
  b: BusView;
  /** 今の SDA・SCL の色 */
  cA: string;
  cC: string;
  L: Layout;
  F: SceneTheme;
  X: View;
}

export function drawScene(g: G, w: number, h: number, b: BusView, F: SceneTheme): void {
  const { vdd } = b,
    n = b.devs.length,
    L = layout(w, n),
    { narrow, boards } = L,
    cA = lit(b.vSda, vdd, LOW.sda, ON.ch2),
    cC = lit(b.vScl, vdd, LOW.scl, ON.ch1),
    X = viewOf(w, Y.back, Y.front),
    ctx: Ctx = { g, b, cA, cC, L, F, X };
  desk(g, w, h, F.dark);
  b.devs.forEach((d, k) => {
    board(ctx, boards[k], d, k);
  });
  const thin = narrow ? 2.8 : 3.6,
    bold = narrow ? 4.8 : 6.6;
  for (let k = 0; k + 1 < n; k++)
    ribbon(
      g,
      X,
      boards[k].x + boards[k].w,
      boards[k + 1].x,
      [
        { v: Y.gnd, col: WIRE.gnd, w: thin },
        { v: Y.vdd, col: WIRE.vdd, w: thin },
        { v: Y.sda, col: cA, w: bold },
        { v: Y.scl, col: cC, w: bold },
      ],
      narrow,
    );
  b.devs.forEach((d, k) => {
    const m = d.badge;
    if (!m) return;
    const { x, w: bw } = boards[k],
      l = X(x, T.icon);
    badge(
      g,
      l,
      X(x + bw, T.icon) - l - 1,
      T,
      (c, px, py, s, col) => drawIcon(c, m.icon, px, py, s, col, m.icon === 'hold' ? 1.5 : 2.2),
      m.bad ? ON.warn : ON[d.role],
      bw < 100,
    );
  });
  tags(g, w - 12, 8, w - 18 - boards[0].x - L.tg - 6, narrow ? 12 : 12.5, F.mono, [
    { text: `VDD ${vdd} V`, ink: '#9c2329', wire: WIRE.vdd },
    { text: `SDA ${b.vSda.toFixed(2)} V`, ink: '#085a72', wire: cA },
    { text: `SCL ${b.vScl.toFixed(2)} V`, ink: '#735100', wire: cC },
  ]);
}

function board({ g, b, cA, cC, L, F, X }: Ctx, p: Place, d: DevView, k: number): void {
  const { narrow } = L,
    { x, w, icw: cw } = p,
    rc = ON[d.role],
    first = k === 0,
    last = k === b.devs.length - 1,
    tight = b.devs.length > 4,
    { mask, shape } = boardOf(d),
    sink = deskColor(F.dark),
    tone = (c: string) => (d.off ? mix(c, sink, 0.42) : c),
    pts = slab(g, X, { x, w, back: Y.back, front: Y.front, shape, mask }, narrow, tone);

  /* ---- 配線 ---- */
  const cx = x + p.ic,
    at = { gnd: x + p.at.gnd, sda: x + p.at.sda, scl: x + p.at.scl, vdd: x + p.at.vdd },
    tv = x + L.tv,
    tg = x + L.tg,
    tr = x + L.tr,
    bold = narrow ? 3.8 : 5,
    thin = narrow ? 1.8 : 2.4,
    l = first ? tg : x + 2,
    r = x + w - 2,
    run = (v: number, from: number, to: number, c: string, lw: number) => seg(g, X(from, v), v, X(to, v), v, c, lw),
    drop = (u: number, v: number, to: number, c: string, lw: number) => seg(g, X(u, v), v, X(u, to), to, c, lw),
    /** 手前の線の下をくぐり、穴で表に戻って IC の端子へ着く配線 */
    dive = (u: number, v: number, c: string, lw: number) => {
      drop(u, v, Y.dip, mix(tone(mask), c, 0.55), lw * 0.85);
      drop(u, Y.dip, Y.pad + 1, c, lw);
    },
    cSda = d.sda ? rc : cA,
    cScl = d.scl ? rc : cC;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  /* 閉じたスイッチへ続く配線を、機器の色で包む */
  if (d.sda) drop(at.sda, Y.sda, Y.pad + 1, `${rc}59`, 14);
  if (d.scl) drop(at.scl, Y.scl, Y.pad + 1, `${rc}59`, 14);
  dive(at.gnd, Y.gnd, POWER.gnd, thin);
  dive(at.vdd, Y.vdd, POWER.vdd, thin);
  dive(at.sda, Y.sda, cSda, bold * 0.85);
  run(Y.gnd, l, last ? at.gnd : r, POWER.gnd, thin);
  run(Y.vdd, first ? tv : l, last ? at.vdd : r, POWER.vdd, thin);
  run(Y.sda, first ? tr : l, last ? at.sda : r, cA, bold);
  run(Y.scl, first ? tr : l, last ? at.scl : r, cC, bold);
  if (first) {
    drop(tv, Y.back + 4, Y.scl, POWER.vdd, thin);
    drop(tg, Y.back + 4, Y.gnd, POWER.gnd, thin);
    for (const v of [Y.sda, Y.scl]) run(v, tv, tv + 6, POWER.vdd, thin);
  }
  drop(at.scl, Y.scl, Y.pad + 1, cScl, bold * 0.85);
  const vr = narrow ? 3.4 : 4.4,
    pr = narrow ? 2.2 : 2.8;
  via(g, X(at.gnd, Y.gnd), Y.gnd, POWER.gnd, pr);
  via(g, X(at.vdd, Y.vdd), Y.vdd, POWER.vdd, pr);
  via(g, X(at.sda, Y.sda), Y.sda, cSda, d.sda ? vr + 1.4 : vr);
  disc(g, X(at.scl, Y.scl), Y.scl, d.scl ? vr + 1.4 : vr, cScl);
  for (const u of [at.gnd, at.vdd, at.sda]) via(g, X(u, Y.dip), Y.dip, tone(PAD), narrow ? 2.4 : 3);

  /* 線の名前。端の基板の、線が終わった先に刷る。SDA と SCL は線と同じ色で大きく */
  if (last) {
    g.textAlign = 'right';
    g.textBaseline = 'middle';
    for (const [t, v, col, px] of [
      ['GND', Y.gnd, '#b3bdbe', L.small],
      ['VDD', Y.vdd, '#b3bdbe', L.small],
      ['SDA', Y.sda, ON.ch2, L.large],
      ['SCL', Y.scl, ON.ch1, L.large],
    ] as const) {
      g.font = `700 ${px}px ${F.mono}`;
      g.fillStyle = col;
      g.fillText(t, X(x + w, v) - L.margin, v + 0.5);
    }
  }
  if (!narrow && (first || !tight)) for (const u of [x + 10, x + w - 10]) hole(g, X(u, 140), 140, sink, tone);

  /* ---- 機器の種類が分かる部品 ---- */
  const pl = first ? tg + 6 : cx + cw + 4,
    pr0 = first ? cx - 4 : x + w - 4,
    part = !narrow && pr0 - pl > 26,
    pu = (pl + pr0) / 2,
    pv = 114;
  if (part) {
    const dir = first ? -1 : 1;
    for (const v of d.icon === 'mem' ? [pv - 11, pv, pv + 11] : [pv - 6, pv + 6])
      run(v, first ? cx : cx + cw, pu - dir * 5, tone(mix(mask, '#ffffff', 0.38)), 2.4);
  }

  /* ---- IC と、窓の中のスイッチ ---- */
  for (const u of [at.gnd, at.sda, at.scl, at.vdd]) pad(g, X(u, Y.pad), Y.pad - 1, narrow ? 4.8 : 7.2, 8, tone);
  const win = chip(g, X, { x: cx, w: cw, back: Y.chip, front: Y.chipF, right: x + w }, tone),
    len = narrow ? 12 : 14,
    top = win.y + 7,
    ps = [X(at.sda, 112), X(at.scl, 112)] as const;
  groundRail(
    g,
    ps,
    top + len,
    { x: Math.max(X(at.gnd, 112), win.x + 2.5), y: win.y },
    [d.sda, d.scl],
    tone(METAL.gnd),
    rc,
  );
  for (const [px, on, open] of [
    [ps[0], d.sda, d.oSda],
    [ps[1], d.scl, d.oScl],
  ] as const) {
    g.lineCap = 'butt';
    if (on) seg(g, px, Y.chip - 3, px, top + len, `${rc}59`, 14);
    openDrain(g, px, top, 8, len, open * (narrow ? 0.85 : 1), on, {
      on: rc,
      ...METAL,
      tone,
      w: 4.4,
      gw: narrow ? 0.7 : 0.9,
    });
  }
  if (part) {
    const px = X(pu, pv);
    if (d.icon === 'tmp') lid(g, px, pv, tone);
    else if (d.icon === 'mem') jumpers(g, px, pv, tone);
    else if (d.icon === 'rtc') coin(g, px, pv - 2, Math.min(18, (pr0 - pl) / 2 - 1), tone);
    else crystal(g, px, pv + 5, tone);
  }
  if (first)
    for (const v of [Y.sda, Y.scl]) chipR(g, X(tv + 5, v), X(tr, v), v, narrow ? '' : resistorCode(b.rp), F.mono);

  /* ---- 状態の縁取りと、手前の印刷 ---- */
  if (d.hot) outlineStroke(g, pts, rc, 2.8);
  else if (d.skip) outlineStroke(g, pts, 'rgb(255 255 255 / .6)', 1.2, [4, 3]);
  if (first) supply(g, X(tv, Y.back), X(tg, Y.back), Y.back);
  const fx = X(x, 190);
  face(
    g,
    fx + 1,
    X(x + w, 190) - fx - 2,
    T,
    {
      icon: (c, u, v, s, col) => drawIcon(c, d.icon, u, v, s, col),
      no: d.no,
      label: d.label,
      name: d.name,
      ink: d.master ? (d.off ? mix(rc, '#ffffff', 0.35) : rc) : ON.ink,
      bits: d.bits,
      dim: d.off,
    },
    narrow,
    F,
  );
}
