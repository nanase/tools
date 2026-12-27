/**
 * マクスウェルの悪魔の図: 温度の変化・エントロピーの収支・悪魔の記憶。2 つの部屋と扉の図は box.ts にある。
 * 色はページの CSS 変数から読む（readCols）。キャンバスの大きさは CSS に合わせる
 */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { cssVars } from '@lib/ui/theme';
import { type Demon, type Gas, K0, LN2 } from './gas';
import { ROOM_NAME } from './params';

export const COL = {
  screen: '',
  grid: '',
  grid2: '',
  ink: '',
  ink2: '',
  ink3: '',
  sink: '',
  ch1: '',
  ch2: '',
  warn: '',
  dm: '',
  line: '',
  mono: '',
  sans: '',
};
export function readCols(root: Element): void {
  const v = cssVars(root);
  COL.screen = v('--screen');
  COL.grid = v('--grid');
  COL.grid2 = v('--grid-2');
  COL.ink = v('--ink');
  COL.ink2 = v('--ink-2');
  COL.ink3 = v('--ink-3');
  COL.sink = v('--screen-ink');
  COL.ch1 = v('--ch1');
  COL.ch2 = v('--ch2');
  COL.warn = v('--warn');
  COL.dm = v('--mxd-dm');
  COL.line = v('--line');
  COL.mono = v('--mono');
  COL.sans = v('--sans');
}

/** 描く面を用意する（CSS の大きさに合わせる）。隠れていれば null */
export function surface(c: HTMLCanvasElement): { g: CanvasRenderingContext2D; w: number; h: number } | null {
  const w = c.clientWidth,
    h = c.clientHeight;
  if (!w || !h) return null;
  const g = fitContext(c, w, h, pixelRatio(2));
  if (!g) return null;
  g.clearRect(0, 0, w, h);
  return { g, w, h };
}
export const font = (wt: number, px: number, mono = false) => `${wt} ${px}px ${mono ? COL.mono : COL.sans}`;
/** 温度 [K] の表記 */
export const kelvin = (T: number): number => Math.round(T * K0);
/** 3.5 × 10⁻¹⁸ のような表記 */
export function sci(v: number): string {
  if (!v) return '0';
  let e = Math.floor(Math.log10(v));
  /* 丸めで仮数が 10 に上がったら、指数へ繰り上げる */
  if (Number((v / 10 ** e).toFixed(1)) >= 10) e++;
  const sup = String(e)
    .replace('-', '⁻')
    .replace(/\d/g, (d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+d]);
  return `${(v / 10 ** e).toFixed(1)} × 10${sup}`;
}

/* ---------- 温度の変化 ---------- */
const SPAN = 60;
export function drawTemp(c: HTMLCanvasElement, gas: Gas): void {
  const s0 = surface(c);
  if (!s0) return;
  const { g, w, h } = s0,
    L = 56,
    R = 76,
    T = 10,
    B = 26,
    pw = w - L - R,
    ph = h - T - B,
    sm = gas.samples,
    t1 = Math.max(SPAN, gas.t),
    t0 = t1 - SPAN;
  let lo = 250,
    hi = 350;
  for (const p of sm)
    if (p.t >= t0)
      for (const k of [0, 1])
        if (p.N[k]) {
          lo = Math.min(lo, p.T[k] * K0);
          hi = Math.max(hi, p.T[k] * K0);
        }
  lo = Math.max(0, Math.floor((lo - 10) / 50) * 50);
  hi = Math.ceil((hi + 10) / 50) * 50;
  const st = hi - lo > 8000 ? 5000 : hi - lo > 3500 ? 1000 : hi - lo > 1200 ? 500 : hi - lo > 500 ? 100 : 50,
    X = (t: number) => L + ((t - t0) / SPAN) * pw,
    Y = (k: number) => T + (1 - (k - lo) / (hi - lo)) * ph;
  g.fillStyle = COL.screen;
  g.fillRect(L, T, pw, ph);
  g.font = font(500, 13, true);
  g.fillStyle = COL.ink3;
  g.textAlign = 'right';
  g.textBaseline = 'middle';
  g.lineWidth = 1;
  for (let k = Math.ceil(lo / st) * st; k <= hi; k += st) {
    g.strokeStyle = COL.grid;
    g.beginPath();
    g.moveTo(L, Y(k));
    g.lineTo(L + pw, Y(k));
    g.stroke();
    g.fillText(k + st > hi ? `${k} K` : `${k}`, L - 6, Y(k));
  }
  g.textAlign = 'center';
  g.textBaseline = 'top';
  const ts = pw < 420 ? 20 : 10;
  for (let s = Math.ceil(t0 / ts) * ts; s <= t1 + 1e-9; s += ts)
    g.fillText(s + ts > t1 ? `${s} 秒` : `${s}`, X(s), T + ph + 6);
  g.setLineDash([4, 4]);
  g.strokeStyle = COL.grid2;
  g.beginPath();
  g.moveTo(L, Y(K0));
  g.lineTo(L + pw, Y(K0));
  g.stroke();
  g.setLineDash([]);
  const last = sm[sm.length - 1];
  const names = ROOM_NAME[gas.rooms.layout];
  for (const [k, cl] of [
    [0, COL.ch2],
    [1, COL.ch1],
  ] as const) {
    const nm = names[k];
    g.strokeStyle = cl;
    g.lineWidth = 2;
    g.beginPath();
    let pen = false,
      ly = Number.NaN;
    for (const p of sm) {
      if (p.t < t0) continue;
      if (!p.N[k]) {
        pen = false;
        continue;
      }
      const yy = Y(p.T[k] * K0);
      if (pen) g.lineTo(X(p.t), yy);
      else g.moveTo(X(p.t), yy);
      pen = true;
      ly = yy;
    }
    g.stroke();
    g.fillStyle = cl;
    g.font = font(700, 15, true);
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    const yy = Number.isNaN(ly) ? Y(K0) : ly,
      other = last.N[1 - k] ? Y(last.T[1 - k] * K0) : Number.NaN,
      nudge = Math.abs(yy - other) < 18 ? (yy <= other ? -9 : 9) : 0;
    g.fillText(`${nm} ${last.N[k] ? kelvin(last.T[k]) : '—'}`, L + pw + 6, yy + nudge);
  }
}

/* ---------- エントロピーの収支 ---------- */
export interface Ledger {
  /** 気体 */
  gas: number;
  /** 記憶にある記録（消すときに払う熱）。合計には入れない */
  mem: number;
  /** 消去で出した熱 */
  heat: number;
  /** 気体と消去の熱の合計。記録を消すまでの間は負になりうる */
  sum: number;
  /** 記録まで含めた合計。分子が少ないと、1 個の出入りで一時的に負になりうる */
  all: number;
}
export const ledger = (gas: Gas): Ledger => {
  const a = gas.entropy(),
    m = gas.memory(),
    q = gas.heat();
  return { gas: a, mem: m, heat: q, sum: a + q, all: a + m + q };
};
const signed = (v: number): string =>
  `${v > 0.005 ? '+' : v < -0.005 ? '−' : ''}${Math.abs(v).toFixed(Math.abs(v) < 10 ? 2 : 1)}`;
/**
 * 気体・消去の熱・その合計をバーで描く。記録は「消すときに払う熱」として、線を引いた下に点線の囲みで描き、合計には入れない。
 * 最後に記録まで含めた合計を小さく添える
 */
export function drawLedger(c: HTMLCanvasElement, gas: Gas): void {
  const s0 = surface(c);
  if (!s0) return;
  const { g, w, h } = s0,
    v = ledger(gas),
    rows: [string, number, string, boolean][] = [
      ['気体', v.gas, COL.ch2, false],
      ['消去の熱', v.heat, COL.warn, false],
      ['合計', v.sum, COL.ink2, false],
      ['記録', v.mem, COL.ch1, true],
    ],
    L = 80,
    R = 12,
    foot = 22,
    sep = 10,
    pw = w - L - R,
    rh = (h - foot - sep - 4) / rows.length;
  let m = 5;
  for (const r of rows) m = Math.max(m, Math.abs(r[1]));
  const low = Math.abs(Math.min(0, v.gas, v.sum)),
    neg = Math.min(0.5, Math.max(0.14, low / m / 1.1 + 0.1)),
    z0 = L + pw * neg,
    sc = (pw * (1 - neg) - 4) / m,
    rowY = (i: number) => 2 + i * rh + (i === 3 ? sep : 0);
  g.strokeStyle = COL.sink;
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(z0, 2);
  g.lineTo(z0, rowY(3) + rh - 2);
  g.stroke();
  /* 合計と記録の間の線 */
  g.strokeStyle = COL.grid2;
  g.beginPath();
  g.moveTo(2, rowY(3) - sep / 2);
  g.lineTo(w - R, rowY(3) - sep / 2);
  g.stroke();
  rows.forEach(([nm, val, cl, dash], i) => {
    const bh = Math.min(22, rh - 12),
      y = rowY(i) + (rh - bh) / 2;
    g.font = font(700, 14);
    g.fillStyle = COL.ink;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    if (dash) {
      g.fillText(nm, 2, y + bh / 2 - 7);
      g.font = font(500, 12);
      g.fillStyle = COL.ink3;
      g.fillText('消すときの熱', 2, y + bh / 2 + 9);
    } else g.fillText(nm, 2, y + bh / 2);
    const len = val === 0 ? 0 : Math.max(1.5, Math.abs(val) * sc),
      xa = val < 0 ? z0 - len : z0;
    if (dash) {
      if (len > 0) {
        g.setLineDash([4, 3]);
        g.strokeStyle = cl;
        g.lineWidth = 2;
        g.strokeRect(xa + 1, y + 1, Math.max(0, len - 2), bh - 2);
        g.setLineDash([]);
      }
    } else {
      g.fillStyle = cl;
      g.fillRect(xa, y, len, bh);
    }
    /* 長いバーは数値をバーの中に書く。点線の囲みは中が背景色なので文字は濃い色 */
    const inside = val > 0 && len > 80;
    g.font = font(700, 15, true);
    g.fillStyle = inside && !dash ? COL.screen : COL.ink;
    g.textAlign = inside ? 'right' : 'left';
    g.fillText(signed(val), val < 0 ? z0 + 6 : inside ? xa + len - 6 : xa + len + 6, y + bh / 2);
  });
  g.font = font(500, 13);
  g.fillStyle = COL.ink3;
  g.textAlign = 'right';
  g.textBaseline = 'bottom';
  g.fillText(`記録も含めた合計 ${signed(v.all)}`, w - R, h - 2);
}

/* ---------- 悪魔の記憶 ---------- */
/** 記憶の欄の高さの上限 [px]。マスの大きさはこの高さで決め、欄の高さはマスの段数に合わせて縮める */
const TAPE_H = 120;
/** 悪魔が 2 匹以上のときの、1 匹ぶんの高さの上限・間・番号の幅 */
const TAPE_EACH = 60;
const TAPE_GAP = 8;
const TAPE_NO = 18;
/**
 * 悪魔ごとに記憶の容量ぶんのマスを並べ、書いたビットを埋める。1 は濃い塗り、0 は輪郭だけ、空きは薄い塗り。
 * 消した直後は熱の色で光る
 */
export function drawTape(c: HTMLCanvasElement, gas: Gas): void {
  const cap = gas.cap,
    w0 = c.clientWidth,
    nd = gas.demons.length,
    left = nd > 1 ? TAPE_NO : 0,
    wd = w0 - left,
    max = nd > 1 ? TAPE_EACH : TAPE_H;
  if (!w0) return;
  /* 容量が小さいときもマスは 28 px まで。悪魔が多ければ小さくする */
  let cs = Math.max(1, Math.min(nd > 1 ? 20 : 28, Math.floor(Math.sqrt((wd * max) / cap))));
  let cols = 0;
  for (; cs > 2; cs--) {
    cols = Math.floor((wd + 1) / cs);
    if (cols * Math.floor((max + 1) / cs) >= cap) break;
  }
  cols = Math.max(1, Math.floor((wd + 1) / cs));
  const each = Math.ceil(cap / cols) * cs,
    want = nd * each + (nd - 1) * TAPE_GAP;
  if (Math.abs(c.clientHeight - want) > 0.5) c.style.height = `${want}px`;
  const s0 = surface(c);
  if (!s0) return;
  const { g } = s0;
  gas.demons.forEach((d, j) => {
    const y0 = j * (each + TAPE_GAP);
    if (left) {
      g.font = font(700, 12, true);
      g.fillStyle = COL.dm;
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText(String(j + 1), 2, y0 + Math.min(each, 20) / 2);
    }
    drawCells(g, gas, d, left, y0, cs, cols);
  });
}
function drawCells(
  g: CanvasRenderingContext2D,
  gas: Gas,
  d: Demon,
  x0: number,
  y0: number,
  cs: number,
  cols: number,
): void {
  const { cap } = gas,
    gapPx = cs > 6 ? 2 : cs > 1 ? 1 : 0,
    flash = Math.max(0, 1 - (gas.t - d.erasedAt) / 0.5),
    line = cs > 6;
  for (let k = 0; k < cap; k++) {
    const x = x0 + (k % cols) * cs,
      y = y0 + Math.floor(k / cols) * cs,
      b = d.tape[k],
      a = cs - gapPx;
    if (b === 0 && line) {
      g.strokeStyle = COL.ink2;
      g.lineWidth = 1.5;
      g.strokeRect(x + 0.75, y + 0.75, a - 1.5, a - 1.5);
      continue;
    }
    g.fillStyle = b === undefined ? COL.line : b ? COL.ink : COL.ink3;
    g.fillRect(x, y, a, a);
  }
  if (flash > 0) {
    g.globalAlpha = 0.5 * flash;
    g.fillStyle = COL.warn;
    g.fillRect(x0, y0, Math.min(cap, cols) * cs, Math.ceil(cap / cols) * cs);
    g.globalAlpha = 1;
  }
}
/** 1 ビットあたりの消去の熱 [J]（300 K） */
export const J_PER_BIT = 1.380649e-23 * K0 * LN2;
