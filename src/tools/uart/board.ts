/**
 * UART のページの配線図: 送信側と受信側の基板を机に並べ、TX と RX を交差させてつないだ場面。
 * IC の窓にシフトレジスタを見せる。送信側は下のビットから右へ押し出し、受信側は左から入れる。部品の色はテーマで変えない
 */
import { type G, ON, viewOf } from '@lib/gfx/board-parts';
import { parseRgb } from '@lib/gfx/color';
import { chip, desk, slab, WIRE } from '@lib/gfx/desk-board';
import { surface } from '@lib/gfx/wave-canvas';
import { show } from './format';
import { COL, frame, text } from './paint';
import { type Got, rxAt, type Sim, txAt } from './sim';

/** 図の高さ（style.css の .uar-hB と同じ） */
export const BOARD_H = 214;
/** 机の上の線の色。Low の間は暗い */
const LOW = '#2a7288',
  DIM = '#98a2a9',
  WELL = '#0d1113',
  EMPTY = '#4a555c';
/** 基板の奥と手前の縁、IC の奥と手前の縁、端子の行、名前の行の中央 */
const Y = { back: 20, front: 194, chip: 95, chipFront: 150, pins: [41, 62, 83], name: 172 } as const;
/** つなぐ端子: 送信側の行 → 受信側の行（TX → RX、RX ← TX、GND） */
const CROSS = [1, 0, 2] as const;
const PIN = ['TX', 'RX', 'GND'] as const;
const same = (c: string) => c;

export interface Layout {
  narrow: boolean;
  /** 基板の幅と、送信側・受信側の左の縁 */
  w: number;
  l: number;
  r: number;
}
export function layout(w: number): Layout {
  const narrow = w < 520,
    bw = w * (narrow ? 0.43 : 0.37),
    l = narrow ? 8 : 18;
  return { narrow, w: bw, l, r: w - l - bw };
}

/** シフトレジスタの 1 マス。n はビットの番号で、マスと一緒に動く。v がなければ空のマス */
function cell(g: G, x: number, y: number, w: number, col: string, v?: number, n = 0): void {
  frame(g, x + 1, y, w - 2, 21, 2, v ? col : WELL, v === undefined ? EMPTY : col, 1);
  if (v === undefined) return;
  text(g, String(v), x + w / 2, y + 11, 13, v ? '#101315' : col, 'center', true);
  text(g, String(n), x + w / 2, y - 7, 10, DIM, 'center', true);
}
/** 始めの 1/4 ビットでマスを 1 つ動かす */
const slide = (u: number) => Math.min(1, Math.max(0, u * 4));

/** 送信側のマス。データのビットを送り始めるたびに、右端の 1 マスを押し出す */
function drawTxCells(g: G, s: Sim, pt: number, x0: number, y: number, cw: number): void {
  const x = txAt(s, pt),
    n = s.c.f.data;
  if (!x || pt >= x.end) return;
  /* スタートビットを送り終えてから何ビット進んだか */
  const u = Math.max(0, (pt - x.t0) / x.T - 1),
    k = Math.floor(u),
    shift = k + (pt - x.t0 < x.T ? 0 : slide(u - k));
  for (const b of x.bits)
    if (b.k === 'data' && b.i >= k) cell(g, x0 + (n - 1 - b.i + shift) * cw, y, cw, ON.m, b.v, b.i + 1);
}
/** 受信側のマス。読み取るたびに左端へ入れる */
function drawRxCells(g: G, r: Got | undefined, pt: number, x0: number, y: number, cw: number): void {
  const got = r?.reads.filter((q) => q.k === 'data' && q.t <= pt) ?? [],
    last = got.at(-1);
  if (!r || !last) return;
  const e = slide((pt - last.t) / r.T);
  for (const [i, q] of got.entries()) cell(g, x0 + (got.length - 2 - i + e) * cw, y, cw, ON.s, q.v, q.i + 1);
}

export function drawBoard(cv: HTMLCanvasElement, s: Sim, pt: number): void {
  const sf = surface(cv);
  if (!sf) return;
  const { g, w, h } = sf,
    { narrow, w: bw, l, r: rx } = layout(w),
    X = viewOf(w, Y.back, Y.front),
    v = s.line.at(pt),
    sending = txAt(s, pt),
    getting = rxAt(s, pt);
  g.clearRect(0, 0, w, h);
  desk(g, w, h, parseRgb(COL.screen || '#000')[0] < 128);
  slab(g, X, { x: l, w: bw, back: Y.back, front: Y.front, shape: 'round', mask: '#2b3036' }, narrow, same);
  slab(g, X, { x: rx, w: bw, back: Y.back, front: Y.front, shape: 'cut', mask: '#2f3f6a' }, narrow, same);

  /* 線。送信側の TX から受信側の RX への 1 本を太くし、High の間は光らせる */
  const inset = narrow ? 5 : 10,
    ends = Y.pins.map((y) => [X(l + bw - inset, y), X(rx + inset, y)] as const);
  g.lineCap = 'round';
  for (const i of [2, 1, 0]) {
    const x0 = ends[i][0],
      j = CROSS[i],
      x1 = ends[j][1],
      m = (x0 + x1) / 2,
      main = i === 0,
      lw = main ? 7 : 4.5,
      path = (dy: number, col: string, width: number) => {
        g.beginPath();
        g.moveTo(x0, Y.pins[i] + dy);
        g.bezierCurveTo(m, Y.pins[i] + dy + 4, m, Y.pins[j] + dy + 4, x1, Y.pins[j] + dy);
        g.strokeStyle = col;
        g.lineWidth = width;
        g.stroke();
      };
    path(8, 'rgb(20 10 2 / .3)', 6);
    g.save();
    if (main && v) {
      g.shadowColor = ON.ch2;
      g.shadowBlur = 12;
    }
    /* 逆向きの線は使わず、待機中の High のまま */
    g.globalAlpha = i === 1 ? 0.55 : 1;
    path(0, i === 2 ? WIRE.gnd : i === 1 || v ? ON.ch2 : LOW, lw);
    g.restore();
    path(-lw * 0.2, 'rgb(255 255 255 / .26)', 1.2);
  }
  for (const [i, y] of Y.pins.entries())
    for (const side of [0, 1] as const) {
      const x = ends[i][side];
      g.fillStyle = '#d9b866';
      g.beginPath();
      g.roundRect(x - 6, y - 6, 12, 12, 2);
      g.fill();
      g.fillStyle = '#1a1d20';
      g.beginPath();
      g.arc(x, y, 2.6, 0, 2 * Math.PI);
      g.fill();
      const used = i === side;
      text(
        g,
        PIN[i],
        x + (side ? 11 : -11),
        y + 0.5,
        narrow ? 12 : 13,
        used ? (side ? ON.s : ON.m) : DIM,
        side ? 'left' : 'right',
        true,
      );
    }

  /* IC の窓のシフトレジスタ */
  const n = s.c.f.data,
    pad = narrow ? 8 : 22;
  for (const side of [0, 1] as const) {
    const x = side ? rx : l,
      box = chip(g, X, { x: x + pad, w: bw - 2 * pad, back: Y.chip, front: Y.chipFront, right: x + bw - 4 }, same),
      cw = Math.min(24, (box.w - 6) / n),
      x0 = box.x + (box.w - cw * n) / 2,
      y = box.y + box.h - 24;
    g.save();
    g.beginPath();
    g.rect(box.x, box.y, box.w, box.h);
    g.clip();
    for (let i = 0; i < n; i++) cell(g, x0 + i * cw, y, cw, '');
    if (side) drawRxCells(g, getting, pt, x0, y, cw);
    else drawTxCells(g, s, pt, x0, y, cw);
    g.restore();
  }

  /* 名前・速さ・文字 */
  const rate = [s.c.baud, Math.round(s.c.baud * (1 + s.c.err / 100))],
    done = !!getting && pt >= getting.end,
    letters = [sending && show(sending.byte), done && show(getting.byte)],
    cols = [ON.m, done && !getting.ok ? ON.warn : ON.s];
  for (const side of [0, 1] as const) {
    const x = side ? rx : l,
      sz = narrow ? 34 : 38,
      cx = X(x + bw - (narrow ? 28 : 42), Y.name),
      t = letters[side];
    text(g, side ? '受信側' : '送信側', X(x + 13, Y.name), Y.name - 9, 14, ON.ink, 'left');
    text(g, `${rate[side]} bps`, X(x + 13, Y.name), Y.name + 10, narrow ? 11 : 13, side ? ON.s : ON.m, 'left', true);
    frame(g, cx - sz / 2, Y.name - sz / 2, sz, sz, 4, WELL, cols[side], 1.5);
    if (t) text(g, t, cx, Y.name + 1, sz * (t.length > 1 ? 0.45 : 0.64), cols[side], 'center', true);
  }
}
