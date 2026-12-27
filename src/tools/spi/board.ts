/**
 * バスの図: 1 枚の基板に載った背の高い IC の、手前を切り落とした立体図（canvas）。
 * 上の面に名前を刷り、切り口の中にシフトレジスタを見せる。線は基板の奥を通る銅の配線
 */
import {
  CHIP,
  crystal,
  disc,
  fitText,
  type G,
  hole,
  ON,
  PAD,
  poly,
  round,
  seg,
  type View,
  viewOf,
} from '@lib/gfx/board-parts';
import { mix } from '@lib/gfx/color';
import type { Level } from './bus';
import { drawIcon } from './icons';
import { CELL_SHADE, IC } from './paint';
import {
  along,
  COL_W,
  type ColSpec,
  colPlan,
  type DevGeo,
  type P2,
  type Plan,
  type RowSpec,
  type Run,
  rowPlan,
  type Tap,
} from './plan';
import type { BusView, CellView, DevView, LineId, Theme } from './view';

const LINE: Record<LineId, string> = { sck: ON.ch1, mosi: ON.m, miso: ON.s, cs: ON.ch2 };
const DARK = '#10161d';
const MASK = '#25365a';
/** 使っていない線・選ばれていない機器の濃さ */
const DIM = 0.3;
/** 薄くした物の名前の濃さ。基板や IC の面とのコントラスト比を 4.5 以上に保つ */
const DIM_NAME = 0.82;
const wire = (v: Level, id: LineId) =>
  v === 'z' ? '#7b858d' : v === 'x' ? ON.warn : v === 1 ? LINE[id] : mix(LINE[id], DARK, 0.42);

/** IC の上の面の奥行き（画面での高さ） */
interface Cut {
  roof: number;
  /** 印刷の行（受信）と LED の行 */
  note: number;
  led: number;
}
function rowSpec(h: number, chain: boolean): RowSpec & Cut {
  const k = Math.max(0, Math.min(1, (h - 206) / 30)),
    at = (a: number, b: number) => a + (b - a) * k,
    chip = [at(88, 103), at(164, 191)] as const,
    lanes = chain
      ? [at(16, 18), at(34, 39), at(53, 60), at(71, 81)]
      : [at(13, 14), at(27, 31), at(44, 51), at(58, 67), at(68, 77), at(78, 87)];
  return {
    edge: 10,
    gap: k ? 15 : 10,
    lead: k ? 36 : 33,
    lanes,
    board: [0, h - 9],
    chip,
    pad: k ? 8 : 6,
    reg: chip[1] - at(24, 27),
    csMax: 15,
    roof: at(31, 34),
    note: at(181, 209),
    led: at(176, 204),
  };
}
function colSpec(w: number, h: number, chain: boolean): ColSpec & Cut {
  const s = chain ? 72 : 61,
    gap = 8,
    m = h - 11 - 3 * (s + gap);
  return {
    edge: 0,
    lanes: chain ? [10, 26, 42, 58] : [10, 24, 38, 51, 62, 73],
    link: 73,
    rows: [0, 1, 2, 3].map((k) => [k ? m + gap + (k - 1) * (s + gap) : 0, k ? s : m] as const),
    chip: [90, w - 9],
    top: [m - 62, 0, 0, 0],
    roof: 17,
    chipH: 60,
    inAt: 25,
    outAt: 32,
    reg: 37.5,
    stubs: [41, 55],
    stubsM: [39, 57],
    pad: 6,
    csMax: 16.5,
    note: 0,
    led: 65.5,
  };
}

interface Ctx {
  g: G;
  v: BusView;
  q: Plan;
  X: View;
  T: Theme;
  cut: Cut;
}
const to = ({ X }: Ctx, [u, v]: P2): P2 => [X(u, v), v];

export function drawBoard(g: G, w: number, h: number, v: BusView, T: Theme): void {
  const col = w < COL_W,
    R = rowSpec(h, v.chain),
    C = colSpec(w, h, v.chain),
    q = col ? colPlan(v, w, h, C) : rowPlan(v, w, h, R),
    X: View = col ? (u) => u : viewOf(w, 0, h, 0.03),
    c: Ctx = { g, v, q, X, T, cut: col ? C : R };
  base(c);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const i of q.order) shade(c, q.devs[i]);
  if (!col) {
    /* 水晶振動子と、マスタへの 2 本の線 */
    const { chip } = q.devs[0],
      x = chip.x - 20,
      y = chip.y + chip.h - 22;
    for (const e of [-5, 5]) seg(g, X(x, y), y + e, X(chip.x + 2, y), y + e, mix(MASK, '#ffffff', 0.3), 1.8);
    crystal(g, X(x, y), y + 4, (k) => k);
  }
  for (const t of q.taps) tap(c, t, q.devs[t.dev]);
  for (const r of q.runs) lane(c, r);
  for (const t of q.taps) {
    const [x, y] = to(c, col ? [t.run.at, t.at] : [t.at, t.run.at]);
    g.globalAlpha = t.on ? 1 : DIM;
    disc(g, x, y, 4, wire(t.run.v, t.run.id));
    disc(g, x, y, 1.5, DARK);
    g.globalAlpha = 1;
  }
  for (const i of q.order) ic(c, v.devs[i], q.devs[i]);
  for (const f of v.flows) {
    const S = q.devs[f.src].R,
      [x, y] = along(
        q.path(f.src, f.dst).map((p) => to(c, p)),
        f.u,
      );
    cell(g, x, y, S.cs, f.cell, T, true);
  }
}

/** 基板: 面・手前の厚み・取り付けの穴 */
function base({ g, q, T }: Ctx): void {
  const { w, h } = q,
    front = h - 8;
  g.fillStyle = MASK;
  g.fillRect(0, 0, w, front);
  const sheen = g.createLinearGradient(0, 0, 0, front);
  sheen.addColorStop(0, 'rgb(0 0 0 / .22)');
  sheen.addColorStop(1, 'rgb(255 255 255 / .05)');
  g.fillStyle = sheen;
  g.fillRect(0, 0, w, front);
  /* 切り口: 銅の層をはさんだガラス繊維の板 */
  g.fillStyle = '#b3a26e';
  g.fillRect(0, front, w, h - front);
  g.fillStyle = '#c98b4e';
  g.fillRect(0, front, w, 1.2);
  g.fillRect(0, front + 3.6, w, 1);
  g.fillStyle = 'rgb(0 0 0 / .28)';
  g.fillRect(0, h - 2.4, w, 2.4);
  const under = T.dark ? '#0a0c0e' : '#8d9499';
  if (!q.col) for (const x of w < 678 ? [w - 12] : [12, w - 12]) hole(g, x, front - 11, under, (k) => k);
}
/** IC が基板へ落とす影 */
function shade({ g, X, q }: Ctx, { chip: C }: DevGeo): void {
  const f = C.y + C.h,
    z = C.x + C.w,
    s = q.col ? 5 : 8;
  poly(
    g,
    [
      [X(C.x + 4, f), C.y + 8],
      [X(z, f) + s, C.y + 8],
      [X(z, f) + s, f + 3],
      [X(C.x, f) + 5, f + 4],
    ],
    'rgb(0 0 0 / .34)',
  );
}
function lane(c: Ctx, r: Run): void {
  const { g, q, T } = c,
    col = wire(r.v, r.id),
    pt = (u: number): P2 => to(c, q.col ? [r.at, u] : [u, r.at]),
    line = (a: number, b: number, k: string, w: number, d = 0) => {
      const [p, z] = [pt(a), pt(b)];
      seg(g, p[0], p[1] + d, z[0], z[1] + d, k, w);
    },
    start = r.link ? r.a : q.col ? 38 : q.devs[0].board.x + 36,
    bg = mix(MASK, '#000000', 0.12);
  g.lineCap = 'butt';
  line(start, r.b, bg, 7);
  if (r.v === 'z') g.setLineDash([4, 3]);
  g.globalAlpha = DIM;
  line(start, r.b, col, 3.6);
  g.globalAlpha = 1;
  if (r.on) line(r.on[0], r.on[1], col, 3.6);
  g.setLineDash([]);
  g.lineCap = 'round';
  if (r.link) return;
  const [x, y] = pt(start);
  g.save();
  g.globalAlpha = r.on ? 1 : DIM_NAME;
  g.translate(x, y);
  disc(g, 0, 0, 3.8, PAD);
  disc(g, 0, 0, 1.6, DARK);
  g.font = `700 11px ${T.mono}`;
  g.textBaseline = 'middle';
  g.fillStyle = mix(LINE[r.id], '#ffffff', 0.12);
  if (q.col) g.rotate(-Math.PI / 2);
  g.textAlign = q.col ? 'left' : 'right';
  g.fillText(r.name, q.col ? 6 : -6.5, 0.5);
  g.restore();
}
/** 線から IC の足まで */
function tap(c: Ctx, t: Tap, { chip }: DevGeo): void {
  const { g, q } = c,
    col = wire(t.kind === 'out' && !t.live ? 'z' : t.run.v, t.run.id),
    ps = t.pts.slice(-2).map((p) => to(c, p)),
    [[ax, ay], [bx, by]] = ps,
    l = Math.hypot(bx - ax, by - ay),
    dx = (bx - ax) / l,
    dy = (by - ay) / l;
  g.globalAlpha = t.on ? 1 : DIM;
  seg(g, ax, ay, bx, by, col, 3);
  if (t.kind === 'out') arrow(g, bx - dx * 4, by - dy * 4, dx, dy, 7, col);
  g.globalAlpha = t.on ? 1 : 0.6;
  /* 足: 根元は IC に隠れ、先が基板に着く */
  g.fillStyle = CHIP.edge;
  if (q.col) g.fillRect(chip.x - 7, t.at - 1.2, 8, 4);
  else g.fillRect(ax - 3, chip.y - 7, 6, 9);
  g.fillStyle = CHIP.pin;
  if (q.col) g.fillRect(chip.x - 7, t.at - 2.4, 8, 3.4);
  else g.fillRect(ax - 3, chip.y - 7, 6, 6.6);
  g.globalAlpha = 1;
}
function arrow(g: G, x: number, y: number, dx: number, dy: number, s: number, col: string): void {
  poly(
    g,
    [
      [x, y],
      [x - dx * s - dy * s * 0.62, y - dy * s + dx * s * 0.62],
      [x - dx * s + dy * s * 0.62, y - dy * s - dx * s * 0.62],
    ],
    col,
  );
}
function cell(g: G, x: number, y: number, s: number, b: CellView, T: Theme, float = false): void {
  const l = x - s / 2,
    t = y - s / 2,
    col = b.k === 'm' ? ON.m : b.k === 's' ? ON.s : b.k === 'bad' ? '#a13a50' : '#59646c',
    big = s >= 10.5;
  if (float) round(g, l + 1.5, t + 3, s, s, 2, 'rgb(0 0 0 / .45)');
  round(g, l, t, s, s, 2, mix(col, '#000000', CELL_SHADE));
  if (big || b.one || b.k === 'bad') round(g, l, t, s, s - 2, 2, col);
  else round(g, l + 1.4, t + 1.4, s - 2.8, s - 4.4, 1, DARK);
  if (!big) return;
  g.font = `700 ${Math.min(14, Math.round(s * 0.76))}px ${T.mono}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = b.k === 'm' ? '#1a0d03' : b.k === 's' ? '#06140b' : ON.ink;
  g.fillText(b.t, x, y - 0.4);
}
const seat = (g: G, x: number, y: number, s: number) => {
  g.setLineDash([2, 2]);
  g.strokeStyle = '#7b8790';
  g.lineWidth = 1;
  g.strokeRect(x - s / 2 + 0.5, y - s / 2 + 0.5, s - 1, s - 1);
  g.setLineDash([]);
};
const METAL = '#d8dde0';

/** 手前を切り落とした IC。上の面に名前、切り口の中にマスの列 */
function ic(c: Ctx, d: DevView, G: DevGeo): void {
  const { g, q, X, T, cut } = c,
    { chip: C, R } = G,
    tone = (k: string) => (d.on ? k : mix(k, MASK, 0.55)),
    f = C.y + C.h,
    e = C.y + cut.roof,
    /* 縦の配置のマスタは、上の面を奥へ伸ばして受信の行も刷る */
    back = C.y - (q.col && d.master ? 16 : 0),
    /* 上の面は奥へ行くほど少し狭い */
    inset = q.col ? 5 : 6,
    x0 = X(C.x, f),
    x1 = X(C.x + C.w, f),
    b0 = q.col ? x0 + inset : X(C.x, C.y) + 2,
    b1 = q.col ? x1 - inset : X(C.x + C.w, C.y) - 2;
  poly(
    g,
    [
      [b0, back],
      [b1, back],
      [x1, e],
      [x0, e],
    ],
    tone(IC.roof),
  );
  round(g, x0, e, x1 - x0, f - e, [0, 0, 2, 2], tone(IC.front));
  g.fillStyle = tone(IC.rim);
  g.fillRect(x0, e, x1 - x0, 1.4);
  /* 切り口の中: 奥の壁と、明るい床 */
  const l = x0 + 4,
    r = x1 - 4,
    t = e + 5,
    bot = f - 4;
  round(g, l, t, r - l, bot - t, 2, tone(IC.well));
  poly(
    g,
    [
      [l + 5, bot - 6],
      [r - 5, bot - 6],
      [r, bot],
      [l, bot],
    ],
    tone(IC.floor),
  );
  if (d.on) {
    g.strokeStyle = d.master ? ON.m : ON.s;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(b0, back);
    g.lineTo(b1, back);
    g.lineTo(x1, e);
    g.lineTo(x1, f);
    g.lineTo(x0, f);
    g.lineTo(x0, e);
    g.closePath();
    g.stroke();
  }

  /* 足からマスまでの線。上の面では、埋まった金属が細く見える */
  g.globalAlpha = d.on ? 1 : DIM;
  const put = (u: number) => X(u, R.mid),
    s = R.cs;
  for (const k of q.taps) {
    if (k.dev !== d.i || k.kind === 'stub') continue;
    const col = wire(k.kind === 'out' && !k.live ? 'z' : k.run.v, k.run.id),
      u = put(k.kind === 'in' ? R.slot : R.out),
      y0 = q.col ? k.at : t;
    if (q.col) {
      seg(g, x0, k.at, l, k.at, col, 2.4);
    } else seg(g, X(k.at, C.y), C.y + 1, u, e, col, 2.4);
    if (k.kind === 'in') {
      if (q.col) seg(g, l, y0, u, y0, col, 2.4);
      seg(g, u, q.col ? y0 : e, u, R.y - 6, col, 2.4);
      arrow(g, u, R.y - 0.5, 0, 1, 6.5, col);
      continue;
    }
    if (d.master || k.live) {
      if (q.col) seg(g, l, y0, u, y0, col, 2.4);
      seg(g, u, q.col ? y0 : e, u, R.y - 1, col, 2.4);
      if (!d.master) disc(g, u, q.col ? y0 : R.y - 4, 2.7, col);
      continue;
    }
    /* 選ばれていない機器の出口は、開いたスイッチで線から離れている */
    if (q.col) {
      seg(g, u, R.y - 1, u, y0, col, 2.4);
      seg(g, u, y0, l + 15, y0, col, 2.4);
      seg(g, l + 15, y0, l + 4, y0 - 5.5, METAL, 2.4);
      disc(g, l + 15, y0, 2.6, METAL);
      disc(g, l + 1.5, y0, 2, col);
    } else {
      seg(g, u, R.y - 1, u, R.y - 4, col, 2.4);
      seg(g, u, R.y - 4, u + 7.5, t + 2.5, METAL, 2.4);
      disc(g, u, R.y - 4, 2.7, METAL);
      seg(g, u, e, u, t + 1, col, 2.4);
    }
  }
  seat(g, put(R.slot), R.mid, s);
  d.cells.forEach((b, k) => {
    if (k === 0 && d.sent) seat(g, put(R.out), R.mid, s);
    else cell(g, put(R.out + (k + d.off) * R.p), R.mid, s, b, T);
  });
  g.globalAlpha = 1;
  print(c, d, G, [b0, b1, x0, x1]);
}
const NOTE = '#c3ccd1';
function print(c: Ctx, d: DevView, { chip: C, R, board: B }: DevGeo, xs: readonly number[]): void {
  const { g, q, X, T, cut } = c,
    [, , x0, x1] = xs;
  g.globalAlpha = d.on ? 1 : DIM_NAME;
  const icon = d.master ? ON.m : ON.s,
    /* 薄くすると赤は沈むので、明るい赤にする */
    modeCol = !d.modeBad ? NOTE : d.on ? ON.warn : mix(ON.warn, '#ffffff', 0.5);
  if (q.col) {
    const y = C.y + cut.roof / 2 + (d.master ? -15 : 0.8);
    drawIcon(g, d.icon, x0 + 9, y - 7.5, 15, icon);
    g.font = `700 13px ${T.sans}`;
    g.fillStyle = ON.ink;
    fitText(g, d.name, x0 + 29, y, x1 - x0 - 100);
    g.font = `600 12px ${T.mono}`;
    g.fillStyle = modeCol;
    g.textAlign = 'right';
    g.fillText(`モード ${d.mode}`, x1 - 10, y);
  } else {
    /* 両端の金属の線の間に刷る */
    const l = X(R.out, C.y + 16) + 7,
      r = X(R.slot, C.y + 16) - 6,
      room = r - l,
      y = C.y + cut.roof * 0.29,
      name = (px: number) => {
        g.font = `700 ${px}px ${T.sans}`;
        return Math.max(...c.v.devs.map((e) => g.measureText(e.name).width));
      },
      /* 名前が 3/4 より細く縮むなら、どの機器も図柄を省いて幅を譲る */
      is = (room - 23) / name(13) < 0.75 ? 0 : 18,
      x = is ? l + is + 5 : l;
    if (is) drawIcon(g, d.icon, l, C.y + (cut.roof - is) / 2, is, icon);
    if (!is && name(13) > room) name(11);
    g.fillStyle = ON.ink;
    fitText(g, d.name, x, y, r - x);
    g.font = `600 12px ${T.mono}`;
    g.fillStyle = modeCol;
    fitText(g, `モード ${d.mode}`, x, C.y + cut.roof * 0.76, r - x);
  }
  if (d.master) {
    const tight = !q.col && q.w < 678,
      x = tight ? X(B.x, cut.note) + 2 : q.col ? x0 + 29 : x0 + 4,
      y = q.col ? C.y + cut.roof / 2 + 1 : cut.note,
      step = q.col ? 44 : Math.min(44, (x1 - x - 31) / (c.v.chain ? 3 : 2));
    g.font = `500 12px ${T.sans}`;
    g.fillStyle = NOTE;
    fitText(g, '受信', x, y, 40);
    g.font = `700 14px ${T.mono}`;
    d.got.forEach((b, n) => {
      g.fillStyle = b.bad ? ON.warn : ON.s;
      fitText(g, b.t, x + 31 + n * step, y, step - 5);
    });
  }
  g.globalAlpha = 1;
  if (!d.leds) return;
  const y = q.col ? C.y + cut.led : cut.led;
  d.leds.forEach((on, k) => {
    const x = X(R.out + k * R.p, y),
      r = Math.min(6, R.cs * 0.42);
    seg(g, x, C.y + C.h + 1, x, y - 3, mix(MASK, '#ffffff', 0.3), 1.6);
    if (on) disc(g, x, y, r * 1.75, 'rgb(242 194 48 / .28)');
    round(g, x - r, y - 4, 2 * r, 9, 1, '#a9aca6');
    round(g, x - r, y - 4, 2 * r, 7.5, 1, '#e6e4da');
    disc(g, x, y - 0.4, 2.9, on ? '#ffd84a' : '#77734f');
  });
}
