/** SPI のページの配線図で共通の部品: 線・端子・機器の箱・配線の描き方 */

import { hex } from '@lib/bus/format';
import { mix } from '@lib/gfx/color';
import { type Level, type Mode, type Sim, stateAt, valAt } from './bus';
import { drawIcon, type IconId } from './icons';
import { bad, COL, font, type G, lineCol } from './paint';

function arrowHead(g: G, x: number, y: number, dx: number, dy: number, s = 5): void {
  const l = Math.hypot(dx, dy),
    ux = dx / l,
    uy = dy / l;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x - ux * s - uy * s * 0.6, y - uy * s + ux * s * 0.6);
  g.lineTo(x - ux * s + uy * s * 0.6, y - uy * s - ux * s * 0.6);
  g.closePath();
  g.fill();
}
const dot = (g: G, x: number, y: number) => {
  g.fillStyle = COL.sink;
  g.beginPath();
  g.arc(x, y, 2.4, 0, 7);
  g.fill();
};

type Pt = [number, number];
/** 線の色と太さ（High は明るく、Low は暗く、Z は破線、衝突は赤） */
function laneStroke(g: G, v: Level, col: string): void {
  g.setLineDash(v === 'z' ? [3, 3] : []);
  g.strokeStyle = v === 'z' ? COL.ink3 : v === 'x' ? COL.warn : v === 1 ? col : mix(col, COL.screen, 0.55);
  g.lineWidth = v === 'x' ? 3 : v === 1 ? 2.4 : v === 'z' ? 1.4 : 2;
}
/** 交わるだけの線の所で空ける幅の半分 [px] */
const CUT = 2.5;
/**
 * 縦か横の線分を引く。cuts（線分に沿った座標）の前後は空けて、交わるだけの線と区別する。
 * 端の点は空けない（つながる線の上で終わるため）
 */
function cutSeg(g: G, a: Pt, b: Pt, cuts: readonly number[]): void {
  const vert = Math.abs(a[0] - b[0]) < 0.01,
    p = vert ? 1 : 0,
    lo = Math.min(a[p], b[p]),
    hi = Math.max(a[p], b[p]),
    cs = cuts.filter((c) => c > lo + 0.5 && c < hi - 0.5).sort((x, y) => x - y),
    to = (u: number): Pt => (vert ? [a[0], u] : [u, a[1]]);
  g.beginPath();
  let s0 = lo;
  for (const c of [...cs, hi + CUT]) {
    const e = Math.min(hi, c - CUT);
    if (e > s0) {
      g.moveTo(...to(s0));
      g.lineTo(...to(e));
    }
    s0 = c + CUT;
  }
  g.stroke();
}
/** 折れ線の配線。縦の線分は cutsV（y）、横の線分は cutsH（x）の所を空ける。head なら終点に矢じり */
export function route(
  g: G,
  pts: Pt[],
  col: string,
  cutsV: readonly number[],
  cutsH: readonly number[],
  head: boolean,
  lw = 1.8,
): void {
  g.strokeStyle = col;
  g.lineWidth = lw;
  for (let i = 1; i < pts.length; i++) {
    const vert = Math.abs(pts[i - 1][0] - pts[i][0]) < 0.01;
    cutSeg(g, pts[i - 1], pts[i], vert ? cutsV : cutsH);
  }
  if (head) {
    const a = pts[pts.length - 2],
      b = pts[pts.length - 1];
    g.fillStyle = col;
    arrowHead(g, b[0], b[1], b[0] - a[0], b[1] - a[1], 5);
  }
}
export interface BoxOpt {
  on: boolean;
  col: string;
  icon: IconId;
  name: string;
  tag?: string;
  tagBad?: boolean;
  /** 図柄と名前の上端（箱の上からの距離） */
  ty: number;
}
export function devBox(g: G, x: number, y: number, w: number, h: number, o: BoxOpt): void {
  g.fillStyle = o.on ? mix(o.col, COL.screen, 0.86) : COL.screen;
  g.fillRect(x, y, w, h);
  g.strokeStyle = o.on ? o.col : COL.grid2;
  g.lineWidth = o.on ? 2 : 1;
  g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  const narrow = w < 100;
  drawIcon(g, o.icon, x + 7, y + o.ty + 4, 17, o.on ? o.col : COL.sink);
  if (!narrow) {
    font(g, 13, 700);
    g.fillStyle = o.on ? COL.ink : COL.sink;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    let name = o.name;
    while (g.measureText(name).width > w - 36 && name.length > 2) name = name.slice(0, -1);
    g.fillText(name === o.name ? name : `${name}…`, x + 29, y + o.ty + 13);
  }
  if (o.tag) {
    font(g, 12, 600, true);
    g.fillStyle = o.tagBad ? COL.warn : COL.ink3;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    if (narrow) g.fillText(o.tag, x + 28, y + o.ty + 13);
    else g.fillText(o.tag, x + 8, y + o.ty + 32);
  }
}
export const modeTag = (m: Mode, narrow: boolean) => (narrow ? `M${m}` : `モード ${m}`);
/** 通信に使っていない線と機器の濃さ */
export const DIM = 0.28;
/** on でなければ薄く描く */
export function faint(g: G, on: boolean, f: () => void): void {
  if (on) {
    f();
    return;
  }
  g.save();
  g.globalAlpha = DIM;
  f();
  g.restore();
}

/** 線（バス）の 1 本 */
export interface Lane {
  name: string;
  col: string;
  v: Level;
}
/**
 * 機器の端子。lane へつながる。at は線に沿った座標、on は通信に使っているか。
 * kind: stub は SCK・CS（箱の縁まで）、in は線から入口へ、out は出口から線へ、cut は線から切り離された出口
 */
export interface Pin {
  lane: number;
  at: number;
  on: boolean;
  kind: 'stub' | 'in' | 'out' | 'cut';
  dev: number;
}
/** 線を描く。始点から最後の端子までは薄く、使っている端子の間だけ濃く */
export function drawLanes(
  g: G,
  lanes: Lane[],
  pins: Pin[],
  pos: (k: number) => number,
  start: number,
  horiz: boolean,
): void {
  lanes.forEach((L, k) => {
    const js = pins.filter((p) => p.lane === k),
      on = js.filter((p) => p.on).map((p) => p.at),
      end = Math.max(...js.map((p) => p.at)),
      seg = (a: number, b: number) => {
        g.beginPath();
        if (horiz) {
          g.moveTo(a, pos(k));
          g.lineTo(b, pos(k));
        } else {
          g.moveTo(pos(k), a);
          g.lineTo(pos(k), b);
        }
        g.stroke();
      };
    laneStroke(g, L.v, L.col);
    faint(g, false, () => seg(start, end));
    if (on.length >= 2) seg(Math.min(...on), Math.max(...on));
    g.setLineDash([]);
  });
}
/** 線が通信に使われているか（使っている端子が 2 つ以上） */
export const laneUsed = (pins: Pin[], k: number) => pins.filter((p) => p.lane === k && p.on).length >= 2;
/** つながる点の印 */
export function drawJoints(g: G, pins: Pin[], at: (p: Pin) => Pt): void {
  for (const p of pins) if (p.kind !== 'cut') faint(g, p.on, () => dot(g, ...at(p)));
}

export function masterInfo(g: G, s: Sim, pt: number, x: number, y: number): void {
  const st = stateAt(s.devs[0], pt);
  font(g, 12, 500);
  g.fillStyle = COL.ink3;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText('受信', x, y);
  font(g, 14, 700, true);
  s.devs[0].got.slice(0, Math.floor(st.cnt / 8)).forEach((v, n) => {
    /* 値が同じでも、不定のビットがあれば結果の欄と同じく赤 */
    g.fillStyle = s.devs[0].gotBits[n].some(bad) ? COL.warn : COL.s;
    g.fillText(hex(v), x + 32 + n * 46, y);
  });
}
/** マスタの端子: 出口から MOSI、SCK と CS、MISO から入口 */
export function masterPins(
  s: Sim,
  csLanes: number[],
  mosiAt: number,
  misoAt: number,
  stubAt: (j: number, n: number) => number,
): Pin[] {
  const taps = [0, ...csLanes];
  return [
    { lane: 1, at: mosiAt, on: true, kind: 'out', dev: 0 },
    ...taps.map(
      (l, j): Pin => ({
        lane: l,
        at: stubAt(j, taps.length),
        on: l === 0 || s.chain || s.sel.includes(l - 3),
        kind: 'stub',
        dev: 0,
      }),
    ),
    { lane: 2, at: misoAt, on: true, kind: 'in', dev: 0 },
  ];
}
export function lanesOf(s: Sim, pt: number): Lane[] {
  const LC = lineCol(),
    base: Lane[] = [
      { name: 'SCK', col: LC.sck, v: valAt(s.lines.sck, pt).v },
      { name: 'MOSI', col: LC.mosi, v: valAt(s.lines.mosi, pt).v },
      { name: 'MISO', col: LC.miso, v: valAt(s.lines.miso, pt).v },
    ];
  return s.chain
    ? [...base, { name: 'CS', col: LC.cs, v: valAt(s.lines.cs[0], pt).v }]
    : [...base, ...[0, 1, 2].map((k): Lane => ({ name: `CS${k + 1}`, col: LC.cs, v: valAt(s.lines.cs[k], pt).v }))];
}
/** 選ばれた機器の出口が線につながっているか（CS が Low の間） */
export const driving = (s: Sim, pt: number, i: number) => !!stateAt(s.devs[i], pt).o;
