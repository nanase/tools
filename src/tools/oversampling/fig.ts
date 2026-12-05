/**
 * オーバーサンプリングのページの図（canvas）: 工程ごとのスペクトルと波形。
 * スペクトルは 3 段（生成・ローパスフィルタ・間引き）を共通の対数の横軸に並べ、幅が足りれば左に角の拡大を置く。
 * 角の拡大と波形は、本来の角（三角波は頂点、正弦波は上がりの 0）を同じ位置に固定する（トリガ）。
 * fs / 2 は条件の線として引かず、各段で表せない周波数を灰色の地にする
 */
import { analyze, db, FS, hmag, renderHi, renderOut, type Setting, WAVES, wrap } from './dsp';
import type { Stage } from './params';

const TAU = 2 * Math.PI;

const COL = {
  screen: '',
  grid: '',
  grid2: '',
  sink: '',
  ink: '',
  g: '',
  r: '',
  a: '',
  i: '',
  k: '',
  mono: '',
  sans: '',
};
export function readCols(root: Element): void {
  const c = getComputedStyle(root),
    v = (k: string) => c.getPropertyValue(k).trim();
  Object.assign(COL, {
    screen: v('--screen'),
    grid: v('--grid'),
    grid2: v('--grid-2'),
    sink: v('--screen-ink'),
    ink: v('--ink'),
    g: v('--os-g'),
    r: v('--os-r'),
    a: v('--os-a'),
    i: v('--os-i'),
    k: v('--os-k'),
    mono: v('--mono') || 'monospace',
    sans: v('--sans') || 'sans-serif',
  });
}

type G = CanvasRenderingContext2D;
/** 描く面を用意する（CSS の大きさに合わせる）。隠れていれば null */
function surface(c: HTMLCanvasElement): { g: G; w: number; h: number } | null {
  const r = c.getBoundingClientRect(),
    d = Math.min(2, devicePixelRatio || 1),
    W = Math.round(r.width * d),
    H = Math.round(r.height * d);
  if (!W || !H) return null;
  if (c.width !== W || c.height !== H) {
    c.width = W;
    c.height = H;
  }
  const g = c.getContext('2d');
  if (!g) return null;
  g.setTransform(d, 0, 0, d, 0, 0);
  g.clearRect(0, 0, r.width, r.height);
  return { g, w: r.width, h: r.height };
}

/** 周波数の表記（有効数字 3 桁） */
export const hz = (f: number): string => (f < 1000 ? `${Math.round(f)} Hz` : `${(f / 1000).toPrecision(3)} kHz`);
/** dB の表記（負は −） */
export const dbText = (v: number): string =>
  !Number.isFinite(v) || v < -150 ? '−∞ dB' : `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)} dB`;

interface TxtOpt {
  px?: number;
  w?: number;
  al?: CanvasTextAlign;
  sans?: boolean;
}
/** 地の色で縁取った文字 */
function txt(g: G, s: string, x: number, y: number, col: string, o: TxtOpt = {}): void {
  g.font = `${o.w ?? 500} ${o.px ?? 13}px ${o.sans ? COL.sans : COL.mono}`;
  g.textAlign = o.al ?? 'left';
  g.textBaseline = 'alphabetic';
  g.lineJoin = 'round';
  g.strokeStyle = COL.screen;
  g.lineWidth = 4;
  g.strokeText(s, x, y);
  g.fillStyle = col;
  g.fillText(s, x, y);
}
function textW(g: G, s: string, px: number, w: number, sans = false): number {
  g.font = `${w} ${px}px ${sans ? COL.sans : COL.mono}`;
  return g.measureText(s).width;
}

/** 本来の角を時刻 tEdge に置く位相（トリガ） */
const trigPhase = (s: Setting, tEdge: number): number => wrap(WAVES[s.wave].edge - s.f0 * tEdge);

/* ---------- 工程ごとのスペクトル ---------- */
/** 横軸の範囲 [Hz] */
const AX_LO = 50,
  AX_HI = 400000;
/** スペクトルの図の配置（幅 w、高さ h） */
function specGeom(w: number, h: number) {
  const mini = w >= 560 ? 132 : 0,
    L = 10 + mini + (mini ? 24 : 4),
    R = 12,
    top = 10,
    axH = 44,
    gap = 14;
  return { mini, L, R, top, axH, gap, pw: w - L - R, rh: (h - top - axH - gap * 2) / 3 };
}
/** スペクトルの図で、左端からの位置 x [px] の周波数 */
export function fAtX(x: number, w: number, h: number): number {
  const { L, pw } = specGeom(w, h),
    lo = Math.log10(AX_LO),
    hi = Math.log10(AX_HI);
  return 10 ** (lo + ((x - L) / pw) * (hi - lo));
}

/** 縦線の束（1 px に 1 本、いちばん高いものだけ） */
function lines(
  g: G,
  list: [number, number][],
  xOf: (f: number) => number,
  yOf: (d: number) => number,
  yb: number,
  col: string,
): void {
  const m = new Map<number, number>();
  for (const [f, a] of list) {
    const x = Math.round(xOf(f)),
      d = db(a);
    if (d < -100 || !Number.isFinite(x)) continue;
    const o = m.get(x);
    if (o === undefined || o < d) m.set(x, d);
  }
  g.strokeStyle = col;
  g.lineWidth = 1.5;
  g.beginPath();
  for (const [x, d] of m) {
    g.moveTo(x + 0.5, yb);
    g.lineTo(x + 0.5, yOf(d));
  }
  g.stroke();
}

/** つまみ: 三角の印と、まだ動かしていなければ左右の矢じり */
function knob(g: G, x: number, y: number, hint: boolean): void {
  g.fillStyle = COL.g;
  g.beginPath();
  g.moveTo(x, y - 9);
  g.lineTo(x - 6, y + 1);
  g.lineTo(x + 6, y + 1);
  g.closePath();
  g.fill();
  if (!hint) return;
  g.fillStyle = COL.sink;
  for (const s of [-1, 1]) {
    const ax = x + s * 13;
    g.beginPath();
    g.moveTo(ax + s * 5, y - 4);
    g.lineTo(ax, y - 8);
    g.lineTo(ax, y);
    g.closePath();
    g.fill();
  }
}

export function drawSpec(cv: HTMLCanvasElement, s: Setting, dragged: boolean): void {
  const S = surface(cv);
  if (!S) return;
  const { g, w: W, h: H } = S,
    { mini, L, R, top, axH, gap, pw, rh } = specGeom(W, H),
    an = analyze(s),
    lo = Math.log10(AX_LO),
    hi = Math.log10(AX_HI),
    xOf = (f: number) => L + ((Math.log10(Math.max(f, AX_LO)) - lo) / (hi - lo)) * pw,
    NF = s.n * FS;
  const rows = [
    { t: '① 生成', v: s.n > 1 ? `${hz(NF)}（${s.n} 倍）` : hz(NF), lim: NF / 2 },
    { t: '② ローパスフィルタ', v: s.lpf ? `カットオフ ${hz(0.45 * FS)}` : 'なし', lim: NF / 2 },
    { t: s.n > 1 ? '③ 間引き' : '③ 間引きなし', v: s.n > 1 ? `${hz(FS)}（${s.n} 個に 1 個）` : hz(FS), lim: FS / 2 },
  ];
  /* 角の拡大: 出力の標本 11 個分。本来の角を 5 番と 6 番の間に置く */
  const nO = 11,
    ph = trigPhase(s, (5 + 0.35) / FS),
    gen = WAVES[s.wave].gen;
  rows.forEach((r, i) => {
    const y0 = top + i * (rh + gap),
      yb = y0 + rh,
      yd = (d: number) => y0 + 24 + (-d / 100) * (rh - 26);
    /* 枠と目盛りの線（10 倍ごと、20 dB ごと） */
    g.strokeStyle = COL.grid;
    g.lineWidth = 1;
    g.strokeRect(L + 0.5, y0 + 0.5, pw - 1, rh - 1);
    g.beginPath();
    for (const f of [1e2, 1e3, 1e4, 1e5]) {
      const x = Math.round(xOf(f)) + 0.5;
      g.moveTo(x, y0);
      g.lineTo(x, yb);
    }
    for (let d = -20; d >= -80; d -= 20) {
      const y = Math.round(yd(d)) + 0.5;
      g.moveTo(L, y);
      g.lineTo(L + pw, y);
    }
    g.stroke();
    /* 表せない周波数 */
    const xl = xOf(r.lim);
    if (xl < W - R) {
      g.fillStyle = COL.grid;
      g.fillRect(xl, y0 + 1, W - R - xl - 1, rh - 2);
    }
    const gl: [number, number][] = [],
      al: [number, number][] = [];
    for (let k = 0; k < an.k.length; k++) {
      if (i === 2) (an.gen[k] ? gl : al).push([an.f2[k], an.a1[k]]);
      else (an.gen1[k] ? gl : al).push([an.f1[k], i === 0 ? an.a0[k] : an.a1[k]]);
    }
    lines(g, al, xOf, yd, yb - 1, COL.a);
    lines(g, gl, xOf, yd, yb - 1, COL.g);
    if (i === 1 && s.lpf) {
      g.strokeStyle = COL.k;
      g.lineWidth = 2;
      g.setLineDash([5, 3]);
      g.beginPath();
      for (let j = 0; j <= 400; j++) {
        const f = 10 ** (lo + ((Math.log10(r.lim) - lo) * j) / 400),
          y = yd(Math.max(-100, db(hmag(s.n, f))));
        if (j) g.lineTo(xOf(f), y);
        else g.moveTo(xOf(f), y);
      }
      g.stroke();
      g.setLineDash([]);
    }
    if (i === 2)
      txt(g, `折り返し雑音 ${dbText(an.aliasDb)}`, W - R - 8, y0 + 42, COL.a, { px: 15, w: 700, al: 'right' });
    txt(g, r.t, L + 8, y0 + 18, COL.ink, { px: 14, w: 700, sans: true });
    txt(g, r.v, W - R - 8, y0 + 18, COL.ink, { px: 13, al: 'right' });
    if (!mini) return;

    /* 左: 角の拡大 */
    const mx = 10,
      mw = mini - 6,
      my = y0 + 6,
      mh = rh - 12,
      span = (nO - 1) / FS,
      ym = (v: number) => my + mh / 2 - v * (mh / 2 - 9),
      tx = (t: number) => mx + 6 + (t / span) * (mw - 12);
    g.strokeStyle = COL.grid2;
    g.lineWidth = 1;
    g.strokeRect(mx + 0.5, my + 0.5, mw, mh);
    /* 出力の標本の時刻（縦の細線）と、本来の角（破線） */
    g.strokeStyle = COL.grid;
    g.beginPath();
    for (let j = 0; j < nO; j++) {
      const x = Math.round(tx(j / FS)) + 0.5;
      g.moveTo(x, my + 1);
      g.lineTo(x, my + mh);
    }
    g.stroke();
    g.strokeStyle = COL.grid2;
    g.setLineDash([3, 3]);
    g.beginPath();
    g.moveTo(Math.round(tx(5.35 / FS)) + 0.5, my + 1);
    g.lineTo(Math.round(tx(5.35 / FS)) + 0.5, my + mh);
    g.moveTo(mx + 1, Math.round(ym(0)) + 0.5);
    g.lineTo(mx + mw, Math.round(ym(0)) + 0.5);
    g.stroke();
    g.setLineDash([]);
    /* 本来の波形 */
    g.strokeStyle = COL.i;
    g.lineWidth = 1.2;
    g.beginPath();
    for (let j = 0; j <= 120; j++) {
      const t = (j / 120) * span,
        v = gen(wrap(ph + s.f0 * t));
      if (j) g.lineTo(tx(t), ym(v));
      else g.moveTo(tx(t), ym(v));
    }
    g.stroke();
    /* 標本 */
    const vals = i === 2 ? renderOut(s, ph, 0, nO) : renderHi(s, ph, (nO - 1) * s.n + 1, i === 1),
      dt = i === 2 ? 1 / FS : 1 / (s.n * FS);
    g.strokeStyle = COL.r;
    g.lineWidth = 1.4;
    g.beginPath();
    for (let j = 0; j < vals.length; j++) {
      if (j) g.lineTo(tx(j * dt), ym(vals[j]));
      else g.moveTo(tx(j * dt), ym(vals[j]));
    }
    g.stroke();
    g.fillStyle = COL.r;
    const rr = vals.length > 60 ? 1.1 : vals.length > 30 ? 1.7 : 2.6;
    for (let j = 0; j < vals.length; j++) {
      g.beginPath();
      g.arc(tx(j * dt), ym(vals[j]), rr, 0, TAU);
      g.fill();
    }
    /* 次の工程への矢印 */
    if (i < 2) {
      const ax = mx + mw / 2,
        a0 = yb - 3,
        a1 = yb + gap + 3;
      g.strokeStyle = COL.sink;
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(ax, a0);
      g.lineTo(ax, a1);
      g.moveTo(ax - 4, a1 - 4);
      g.lineTo(ax, a1);
      g.lineTo(ax + 4, a1 - 4);
      g.stroke();
    }
  });

  /* 横軸と周波数のつまみ */
  const ay = H - axH + 15;
  for (const [f, l] of [
    [1e2, '100 Hz'],
    [1e3, '1k'],
    [1e4, '10k'],
    [1e5, '100k'],
  ] as const)
    txt(g, l, xOf(f), ay, COL.sink, { al: 'center' });
  const fx = xOf(s.f0),
    ky = ay + 18;
  knob(g, fx, ky, !dragged);
  const lab = `f ${hz(s.f0)}`,
    hint = dragged ? '' : 'ドラッグ',
    w1 = textW(g, lab, 14, 700),
    w2 = hint ? textW(g, hint, 13, 500, true) + 10 : 0;
  let lx = fx + 26;
  if (lx + w1 + w2 > W - R) lx = Math.max(4, fx - 26 - w1 - w2);
  txt(g, lab, lx, ky + 1, COL.g, { px: 14, w: 700 });
  if (hint) txt(g, hint, lx + w1 + 10, ky + 1, COL.sink, { sans: true });
}

/* ---------- 波形 ---------- */
/** 目盛りの間隔（span を 6 つほどに分けるきりのよい値） */
function niceStep(span: number): number {
  const raw = span / 6,
    p = 10 ** Math.floor(Math.log10(raw));
  for (const m of [1, 2, 5]) if (m * p >= raw) return m * p;
  return 10 * p;
}
const msText = (m: number): string => `${+m.toPrecision(4)}`;

/** 2 周期を描く。本来の角を左から 1/8 の位置に固定する */
export function drawWave(cv: HTMLCanvasElement, s: Setting, stage: Stage): void {
  const S = surface(cv);
  if (!S) return;
  const { g, w: W, h: H } = S,
    T = 1 / s.f0,
    span = 2 * T,
    L = 34,
    R = 12,
    top = 52,
    B = 30,
    pw = W - L - R,
    ph = H - top - B,
    xOf = (t: number) => L + (t / span) * pw,
    yOf = (v: number) => top + ph / 2 - (v * ph) / 2 / 1.15,
    tE = (Math.round(0.25 * T * FS) + 0.35) / FS,
    p0 = trigPhase(s, tE),
    gen = WAVES[s.wave].gen;

  /* 時間の目盛り */
  g.strokeStyle = COL.grid;
  g.lineWidth = 1;
  const stepMs = niceStep(span * 1000);
  g.beginPath();
  for (let m = 0; m <= span * 1000 + 1e-9; m += stepMs) {
    const x = Math.round(xOf(m / 1000)) + 0.5;
    g.moveTo(x, top);
    g.lineTo(x, top + ph);
  }
  /* 振幅の目盛り（±0.5） */
  for (const v of [0.5, -0.5]) {
    const y = Math.round(yOf(v)) + 0.5;
    g.moveTo(L, y);
    g.lineTo(W - R, y);
  }
  g.stroke();
  /* 単位は最後の目盛りにだけ付ける */
  const nT = Math.floor((span * 1000 + 1e-9) / stepMs);
  for (let i = 0; i <= nT; i++) {
    const x = xOf((i * stepMs) / 1000),
      lab = `${msText(i * stepMs)}${i === nT ? ' ms' : ''}`,
      al: CanvasTextAlign = i === 0 ? 'left' : x + textW(g, lab, 13, 500) / 2 > W - 2 ? 'right' : 'center';
    txt(g, lab, al === 'right' ? W - 2 : x, H - 9, COL.sink, { al });
  }
  /* 0 と ±1（文字の縁取りで線の太さが変わっているので戻す） */
  g.strokeStyle = COL.grid2;
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(L, Math.round(yOf(0)) + 0.5);
  g.lineTo(W - R, Math.round(yOf(0)) + 0.5);
  g.stroke();
  g.setLineDash([4, 4]);
  g.beginPath();
  for (const v of [1, -1]) {
    const y = Math.round(yOf(v)) + 0.5;
    g.moveTo(L, y);
    g.lineTo(W - R, y);
  }
  g.stroke();
  for (const [v, l] of [
    [1, '+1'],
    [0, '0'],
    [-1, '−1'],
  ] as const)
    txt(g, l, L - 6, yOf(v) + 4.5, COL.sink, { al: 'right' });
  /* 本来の角（周期ごと）と、1 周期の寸法線 */
  const edges = [tE, tE + T];
  g.lineWidth = 1;
  g.beginPath();
  for (const t of edges) {
    const x = Math.round(xOf(t)) + 0.5;
    g.moveTo(x, top - 14);
    g.lineTo(x, top + ph);
  }
  g.stroke();
  g.setLineDash([]);
  const xa = Math.round(xOf(edges[0])) + 0.5,
    xb = Math.round(xOf(edges[1])) + 0.5,
    yd = top - 10;
  /* 寸法線は文字の所で切る */
  const xm = (xa + xb) / 2,
    tw = textW(g, '1 周期', 13, 500, true) / 2 + 6;
  g.strokeStyle = COL.sink;
  g.beginPath();
  g.moveTo(xa, yd);
  g.lineTo(Math.max(xa, xm - tw), yd);
  g.moveTo(Math.min(xb, xm + tw), yd);
  g.lineTo(xb, yd);
  g.stroke();
  txt(g, '1 周期', xm, yd + 4.5, COL.sink, { al: 'center', sans: true });

  /* 本来の波形 */
  g.strokeStyle = COL.i;
  g.lineWidth = 1.5;
  g.beginPath();
  for (let j = 0; j <= 1000; j++) {
    const t = (j / 1000) * span,
      v = gen(wrap(p0 + s.f0 * t));
    if (j) g.lineTo(xOf(t), yOf(v));
    else g.moveTo(xOf(t), yOf(v));
  }
  g.stroke();

  /* 標本 */
  const rate = stage === 'out' ? FS : s.n * FS,
    nAll = Math.ceil(span * rate) + 1,
    step = stage === 'out' ? 1 : Math.max(1, Math.ceil(nAll / Math.max(400, 2 * pw))),
    n = Math.ceil(nAll / step),
    dt = step / rate,
    vals = stage === 'out' ? renderOut(s, p0, 0, nAll) : renderHi(s, p0, n, stage === 'flt', step);
  g.save();
  g.beginPath();
  g.rect(L, top - 4, pw, ph + 8);
  g.clip();
  g.strokeStyle = COL.r;
  g.lineWidth = 1.6;
  g.beginPath();
  for (let j = 0; j < vals.length; j++) {
    if (j) g.lineTo(xOf(j * dt), yOf(vals[j]));
    else g.moveTo(xOf(j * dt), yOf(vals[j]));
  }
  g.stroke();
  const gp = (pw / span) * dt;
  if (gp >= 5) {
    g.fillStyle = COL.r;
    for (let j = 0; j < vals.length; j++) {
      g.beginPath();
      g.arc(xOf(j * dt), yOf(vals[j]), gp >= 10 ? 2.8 : 2, 0, TAU);
      g.fill();
    }
  }
  g.restore();
  txt(g, `1 周期に ${(rate / s.f0).toFixed(1)} 個`, L, 20, COL.ink, { px: 15, w: 700 });
  txt(g, `f ${hz(s.f0)}`, W - R, 20, COL.g, { px: 14, w: 700, al: 'right' });
}
