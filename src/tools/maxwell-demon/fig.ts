/**
 * マクスウェルの悪魔の図: 2 つの部屋と扉・温度の変化・エントロピーの収支・悪魔の記憶。
 * 色はページの CSS 変数から読む（readCols）。キャンバスの大きさは CSS に合わせる
 */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { cssVars } from '@lib/ui/theme';
import { type Demon, type Gas, type Judge, K0, LN2, MS } from './gas';
import { ROOM_NAME } from './params';
import type { Door } from './rooms';

const COL = {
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
function surface(c: HTMLCanvasElement): { g: CanvasRenderingContext2D; w: number; h: number } | null {
  const w = c.clientWidth,
    h = c.clientHeight;
  if (!w || !h) return null;
  const g = fitContext(c, w, h, pixelRatio(2));
  if (!g) return null;
  g.clearRect(0, 0, w, h);
  return { g, w, h };
}
const font = (wt: number, px: number, mono = false) => `${wt} ${px}px ${mono ? COL.mono : COL.sans}`;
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

/* ---------- 2 つの部屋と扉 ---------- */
const BOX_TOP = 40;
/** 箱の高さを幅から決める（幅 : 高さ = 2 : 1、上に悪魔の欄） */
export function fitBox(c: HTMLCanvasElement, max: number): void {
  const want = Math.round(Math.min(max, (c.clientWidth - 20) / 2 + BOX_TOP + 12));
  if (want > 0 && Math.abs(c.clientHeight - want) > 1) c.style.height = `${want}px`;
}
/** 悪魔の顔。lx・ly は見ている向き（−1 左・上、0 正面、1 右・下）、k は大きさの倍率 */
function demon(g: CanvasRenderingContext2D, x: number, y: number, lx: number, ly = 0, k = 1): void {
  g.save();
  g.translate(x, y);
  if (k !== 1) g.scale(k, k);
  g.lineWidth = 2;
  g.lineJoin = 'round';
  g.strokeStyle = COL.dm;
  g.fillStyle = COL.screen;
  g.beginPath();
  g.moveTo(-7, -6);
  g.lineTo(-10, -15);
  g.lineTo(-3, -9);
  g.moveTo(7, -6);
  g.lineTo(10, -15);
  g.lineTo(3, -9);
  g.stroke();
  g.beginPath();
  g.arc(0, 0, 9.5, 0, 2 * Math.PI);
  g.fill();
  g.stroke();
  g.fillStyle = COL.dm;
  const e = lx * 2.6,
    ey = ly * 2.6 - 1;
  g.beginPath();
  g.arc(-3.4 + e, ey, 1.7, 0, 2 * Math.PI);
  g.arc(3.4 + e, ey, 1.7, 0, 2 * Math.PI);
  g.fill();
  g.beginPath();
  g.moveTo(-3.5, 4.2);
  g.quadraticCurveTo(0, 6.5, 3.5, 4.2);
  g.stroke();
  g.restore();
}
/** 今の判断を図に出しておく時間 */
const FRESH = 0.45;
const freshOf = (gas: Gas, d: Demon): Judge | null =>
  d.last && gas.policy() && gas.t - d.last.t < FRESH && d.last.i < gas.n ? d.last : null;
/** 判断の文字。右左だけで決める側では速さを書かない */
function verdict(gas: Gas, L: Judge): string {
  const p = gas.policy(),
    v = `${Math.round(L.v * MS)} m/s`,
    from = `${ROOM_NAME[gas.rooms.layout][L.s]}から`,
    ok = L.ok ? '通す' : '通さない',
    bySpeed = p && p[L.s][0] !== p[L.s][1],
    bySide = p && (p[0][0] !== p[1][0] || p[0][1] !== p[1][1]);
  if (gas.mode === 'rule' && bySpeed && bySide) return `${from} ${v} → ${ok}`;
  return bySpeed ? `${v} → ${ok}` : `${from} → ${ok}`;
}
type Map1 = (v: number) => number;
/** 厚みのある仕切り。縁を描いてから中を塗り、継ぎ目の線を消す */
function drawSolids(g: CanvasRenderingContext2D, gas: Gas, X: Map1, Y: Map1, s: number): void {
  const { solids, len } = gas.rooms;
  g.strokeStyle = COL.sink;
  g.lineWidth = 3;
  for (const q of solids) g.strokeRect(X(q.x0), Y(q.y0), (q.x1 - q.x0) * s, (q.y1 - q.y0) * s);
  g.fillStyle = len ? COL.line : COL.sink;
  for (const q of solids) g.fillRect(X(q.x0) - 0.3, Y(q.y0) - 0.3, (q.x1 - q.x0) * s + 0.6, (q.y1 - q.y0) * s + 0.6);
}
/** 扉。端を軸に、分子の進む向きへ開く。通路の中では壁に沿うまで開く */
function drawDoor(g: CanvasRenderingContext2D, gas: Gas, j: number, X: Map1, Y: Map1, s: number): void {
  const d = gas.rooms.list[j],
    L = gas.demons[j].last,
    dir = gas.policy() && L?.s === 1 ? -1 : 1,
    dl = 2 * d.hw * s,
    /* 扉に沿う向きは、横の壁の扉なら下、縦の壁の扉なら右 */
    tx = d.ny ? 1 : 0,
    ty = d.ny ? 0 : 1,
    hx = X(d.x) - tx * d.hw * s,
    hy = Y(d.y) - ty * d.hw * s,
    /* 扉が 1 枚だけの仕切りは上へ開く。ほかは箱と隣の扉にかからないよう、扉の幅の中で開く */
    alone = gas.rooms.layout === 'half' && gas.rooms.doors === 1,
    [a, b] = !gas.open(j)
      ? [0, dl]
      : gas.rooms.len
        ? [dir * dl * 0.96, 3]
        : alone
          ? [dir * dl * 0.3, -dl * 0.32]
          : [dir * dl * 0.8, dl * 0.45];
  g.strokeStyle = COL.ink3;
  g.lineWidth = 3;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(hx, hy);
  g.lineTo(hx + a * d.nx + b * tx, hy + a * d.ny + b * ty);
  g.stroke();
  g.lineCap = 'butt';
}
/** 悪魔の番号。扉のわきの悪魔・見ている分子・記憶の欄で対になる */
function tag(g: CanvasRenderingContext2D, j: number, x: number, y: number): void {
  g.save();
  g.font = font(700, 12, true);
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.lineWidth = 3;
  g.lineJoin = 'round';
  g.strokeStyle = COL.screen;
  g.strokeText(String(j + 1), x, y);
  g.fillStyle = COL.dm;
  g.fillText(String(j + 1), x, y);
  g.restore();
}
/** 悪魔の顔を置く所と大きさ。扉の端の壁に立たせ、壁のいちばん短い長さ tail に収まるまで縮める */
function perch(d: Door, tail: number, X: Map1, Y: Map1, s: number): { x: number; y: number; k: number } {
  const k = Math.min(1, Math.max(0.55, (tail * s) / 34)),
    off = d.hw * s + 17 * k;
  return d.ny ? { x: X(d.x) + off, y: Y(d.y) + 2 * k, k } : { x: X(d.x), y: Y(d.y) + off + 1, k };
}
export function drawBox(c: HTMLCanvasElement, gas: Gas): void {
  const s0 = surface(c);
  if (!s0) return;
  const { g, w, h } = s0,
    pad = 10,
    bw = Math.min(w - 2 * pad, (h - BOX_TOP - pad) * 2),
    bh = bw / 2,
    x0 = (w - bw) / 2,
    y0 = BOX_TOP,
    s = bw / 2,
    X = (v: number) => x0 + v * s,
    Y = (v: number) => y0 + v * s;
  g.fillStyle = COL.screen;
  g.fillRect(x0, y0, bw, bh);
  /* 分子。数が少ないときは大きく描く */
  const rr = Math.max(2.2, gas.r * s) * (gas.n <= 4 ? 2.2 : gas.n <= 20 ? 1.4 : 1),
    rw = Math.max(gas.r, rr / s);
  for (let i = 0; i < gas.n; i++) {
    /* 大きく描いた丸が壁と仕切りに食い込まないよう、描く位置だけ内側へ寄せる */
    const sd = gas.side[i],
      [lo, hi] = gas.rooms.solids.length ? [0, 2] : [sd, sd + 1],
      px = gas.pass[i] ? gas.x[i] : Math.min(hi - rw, Math.max(lo + rw, gas.x[i])),
      py = Math.min(1 - rw, Math.max(rw, gas.y[i]));
    g.fillStyle = gas.speed(i) > gas.vth ? COL.ch1 : COL.ch2;
    g.beginPath();
    g.arc(X(px), Y(py), rr, 0, 2 * Math.PI);
    g.fill();
  }
  /* 壁と仕切り */
  g.strokeStyle = COL.sink;
  g.lineWidth = 2;
  g.strokeRect(x0, y0, bw, bh);
  const { list, solids, layout, inner, half } = gas.rooms,
    mx = X(1),
    names = ROOM_NAME[layout];
  if (solids.length) drawSolids(g, gas, X, Y, s);
  else {
    g.lineWidth = 4;
    g.lineCap = 'butt';
    g.beginPath();
    let from = 0;
    for (const d of list) {
      g.moveTo(mx, Y(from));
      g.lineTo(mx, Y(d.y - d.hw));
      from = d.y + d.hw;
    }
    g.moveTo(mx, Y(from));
    g.lineTo(mx, Y(1));
    g.stroke();
  }
  for (let j = 0; j < list.length; j++) drawDoor(g, gas, j, X, Y, s);
  /* 悪魔と今の判断。左右の 2 部屋で扉が 1 枚なら箱の上、ほかは扉のわきの壁に立つ */
  const fresh = gas.demons.map((d) => freshOf(gas, d)),
    top = layout === 'half' && list.length === 1;
  g.strokeStyle = COL.ink;
  g.lineWidth = 2;
  fresh.forEach((L, j) => {
    if (!L) return;
    const x = X(gas.x[L.i]),
      y = Y(gas.y[L.i]);
    g.beginPath();
    g.arc(x, y, rr + 4, 0, 2 * Math.PI);
    g.stroke();
    if (list.length > 1) tag(g, j, x + rr + 7, y - rr - 5);
  });
  g.textBaseline = 'middle';
  const tail = Math.min(...list.map((d) => d.tail));
  list.forEach((d, j) => {
    const L = fresh[j],
      f = L ? (L.s === 0 ? -1 : 1) : 0;
    if (top) {
      demon(g, mx, 20, f);
      return;
    }
    /* 扉のわきの悪魔は、悪魔なしなら描かない */
    if (gas.mode === 'none') return;
    const q = perch(d, tail, X, Y, s);
    demon(g, q.x, q.y, f * d.nx, f * d.ny, q.k);
    if (list.length === 1) return;
    tag(g, j, q.x + 12 * q.k + 3, q.y);
  });
  g.font = font(700, 14);
  g.textAlign = top ? 'left' : 'center';
  const at = top ? mx + 18 : w / 2,
    j = gas.latest(),
    L = j < 0 ? null : fresh[j];
  if (gas.mode === 'none') {
    g.fillStyle = COL.ink3;
    g.fillText('扉は開いたまま', at, 20);
  } else if (gas.mode === 'hand') {
    g.fillStyle = gas.hand ? COL.ink : COL.ink3;
    g.fillText(gas.hand ? '開いている' : '閉じている', at, 20);
  } else if (L) {
    g.fillStyle = COL.ink;
    if (top && L.s === 0) g.textAlign = 'right';
    g.fillText(`${list.length > 1 ? `悪魔 ${j + 1}: ` : ''}${verdict(gas, L)}`, top && L.s === 0 ? mx - 18 : at, 20);
  }
  /* 部屋ごとの温度と分子の数 */
  const { N, T } = gas.stats();
  g.textAlign = 'left';
  g.textBaseline = 'top';
  if (inner) {
    /* 部屋の中に書くと分子が隠れるので、箱の上の左右に出す。狭い幅では上の数値の欄に任せる */
    if (bw < 480) return;
    for (const k of [0, 1] as const) {
      const x = k ? x0 + bw : x0;
      g.textAlign = k ? 'right' : 'left';
      g.font = font(700, 15, true);
      g.fillStyle = COL.ink;
      g.fillText(`${names[k]} ${N[k] ? `${kelvin(T[k])} K` : '—'}`, x, 2);
      g.font = font(500, 13);
      g.fillStyle = COL.ink2;
      g.fillText(`${N[k]} 個`, x, 20);
    }
    return;
  }
  for (const k of [0, 1] as const) {
    /* 仕切りに立つ悪魔の番号に重ねない */
    const no = k && list.length > 1 ? 18 : 0,
      tx = (k ? X(1 + half) : x0) + 10 + no,
      ty = y0 + 8,
      lab = `${names[k]} ${N[k] ? `${kelvin(T[k])} K` : '—'}`;
    g.font = font(700, 15, true);
    const tw = g.measureText(lab).width;
    g.fillStyle = COL.screen;
    g.globalAlpha = 0.82;
    g.fillRect(tx - 4, ty - 3, Math.max(tw, 52) + 8, 38);
    g.globalAlpha = 1;
    g.fillStyle = COL.ink;
    g.fillText(lab, tx, ty);
    g.font = font(500, 13);
    g.fillStyle = COL.ink2;
    g.fillText(`${N[k]} 個`, tx, ty + 19);
  }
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
 * 気体・消去の熱・その合計を棒で描く。記録は「消すときに払う熱」として、線を引いた下に点線の枠で描き、合計には入れない。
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
    /* 長い棒は数値を棒の中に書く。点線の枠は中が地の色なので文字は濃い色 */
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
 * 悪魔ごとに記憶の容量ぶんのマスを並べ、書いたビットを埋める。1 は濃い塗り、0 は枠だけ、空きは薄い塗り。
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
