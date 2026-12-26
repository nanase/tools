/** C 案: 10 個の値を 4 つの段で畳み、逆の順に開いて元へ戻す。本物の音も同じつまみで畳む */
import { COL, clearedSurface } from '@lib/gfx/wave-canvas';
import { $, setText as txt } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { alphaOf } from './ink';
import { arrow, box, cells, clamp, codeBits, dot, ease, extend, type Flow, flow, type G, halo, line, mix, mono, rawBits, rowsOf, sans, text, tile } from './kit';
import { blocks, detail, Real, wave } from './real';
import { build, DEMO, DEPTH6, type Item, num, sgn } from './small';

const cv = $<HTMLCanvasElement>('#fc-cv'),
  V: number[] = [...DEMO],
  N = V.length,
  K = 1,
  GO = ['予測を引く', '小さい順に番号を付ける', '2 個ずつ組にする', 'つなげる'],
  BACK = ['同じ予測を足す', '番号を残差に直す', '0 を数えて番号にする', '1 を目印に切り分ける'];
/** 0: 値、1: 残差、2: 番号、3: 組と余り、4: ビット */
let s = 0,
  goal = 0,
  dir = 1,
  sel = 6,
  run = false,
  hold = 1.2,
  drag = false,
  slide = false,
  touched = false,
  dirty = true,
  geo = { x: 0, cw: 1, base: 0, u: 1 };

function draw(): void {
  const W = cv.getBoundingClientRect().width;
  if (!W) return;
  const wide = W >= 820,
    a = build(V, 2, K, DEPTH6),
    L = wide ? 14 : 6,
    cw = (W - 2 * L) / N,
    X = (i: number) => L + (i + 0.5) * cw,
    top = 52,
    zh = wide ? 290 : 226,
    base = top + zh,
    vu = (zh - 34) / 63,
    f: Flow = wide ? { w: Math.floor(((W - 2 * L) / 60) * 10) / 10, h: 20, per: 60, gap: 24 } : { w: Math.floor(((W - 16) / 24) * 10) / 10, h: 20, per: 24, gap: 24 },
    fc: Flow = { ...f, pack: true },
    raw = a.flatMap(rawBits),
    code = a.flatMap(codeBits),
    cell = cells(code, fc),
    ly = base + 58,
    ly2 = ly + 24 + rowsOf(raw, f) * (f.h + f.gap) + 6,
    H = ly2 + 22 + rowsOf(code, fc) * (f.h + f.gap) + 4;
  if (Math.abs(cv.offsetHeight - H) > 1) cv.style.height = `${H}px`;
  const q = clearedSurface(cv);
  if (!q) return;
  const g = q.g;
  g.fillStyle = COL.screen;
  g.fillRect(0, 0, W, H);
  geo = { x: L, cw, base, u: vu };
  /* 今していること */
  const st = clamp(dir > 0 ? Math.ceil(s) - 1 : Math.floor(s), 0, 3),
    moving = Math.abs(s - Math.round(s)) > 0.01,
    nm = ['値', '残差', '番号', '組と余り', 'ビット'],
    r = Math.round(s);
  if (moving) {
    const w = text(g, dir > 0 ? `${nm[st]} → ${nm[st + 1]}` : `${nm[st + 1]} → ${nm[st]}`, L + 4, 18, sans(13), COL.ink2);
    const w2 = text(g, dir > 0 ? GO[st] : BACK[st], L + w + 16, 18, sans(16, 700), COL.accent);
    /* 今動いている列の計算 */
    if (s < 1) {
      const i = clamp(N - 1 - Math.floor(s * (N - 1.4) - 0.15), 2, N - 1),
        z = a[i],
        e = dir > 0 ? `${num(z.v)} − ${num(z.p ?? 0)} = ${sgn(z.r ?? 0)}` : `${num(z.p ?? 0)} + (${sgn(z.r ?? 0)}) = ${num(z.v)}`;
      text(g, e, wide ? L + w + w2 + 42 : W - L - 4, 18, mono(wide ? 17 : 14, 700), COL.ink, wide ? 'left' : 'right');
    }
  } else text(g, ['元の値', '残差 = 実際 − 予測', '番号（0 に近い順）', wide ? 'ライス符号: 組の数だけ 0・区切りの 1・余り' : '組の数だけ 0・1・余り', 'つないだビット'][r], L + 4, 18, sans(16, 700), COL.ink);
  {
    const n = dir < 0 && s < 3.99 ? '読む側' : '書く側';
    g.font = sans(13, 700);
    const w = g.measureText(n).width + 24;
    /* 狭い画面で上に計算の式が出るときは、1 段下げる */
    const py = wide || !moving || s >= 1 ? 5 : 38;
    box(g, W - L - w, py, w, 26, 13, dir < 0 && s < 3.99 ? COL.ch2 : COL.ink);
    text(g, n, W - L - w / 2, py + 13.5, sans(13, 700), COL.screen, 'center');
  }
  /* 選んだ列 */
  box(g, X(sel) - cw / 2 + 1, 92, cw - 2, base + 32 - 92, 7, alphaOf(COL.accent, 0.1));
  const num2 = a.map((x) => x.q * 2 + (x.low ? Number.parseInt(x.low, 2) : 0)),
    mx = Math.max(4, ...num2),
    cu = Math.min(wide ? 26 : 22, (zh - 60) / (mx + 1)),
    mid = base - Math.max(1, ...a.map((x) => -(x.r ?? 0))) * cu - 16,
    bw = Math.min(cw * 0.42, 40);
  const s1 = clamp(s),
    s2 = ease(clamp(s - 1)),
    s3 = clamp(s - 2),
    s4 = clamp(s - 3);
  if (s1 > 0.98 && s2 < 0.6) {
    g.globalAlpha = 1 - s2 / 0.6;
    line(g, [[X(1) + cw / 2, mid], [W - L, mid]], COL.ink3, 1);
    if (wide) text(g, '0', X(1) + cw / 2 - 5, mid, mono(12), COL.ink2, 'right');
    g.globalAlpha = 1;
  }
  /* 値の並びと番号の対応 */
  if (s > 1.02 && s < 3.6) {
    const o = clamp(Math.min((s - 1.02) * 3, (3.6 - s) * 3)),
      list = [0, -1, 1, -2, 2, -3, 3, -4],
      c = wide ? 46 : 33,
      x0 = W - L - list.length * c - (wide ? 4 : 0);
    g.globalAlpha = o;
    text(g, '残差', x0 - 8, 48, sans(12), COL.ink2, 'right');
    text(g, '番号', x0 - 8, 74, sans(12), COL.ink2, 'right');
    list.forEach((v, j) => {
      const on = a[sel].r === v;
      box(g, x0 + j * c + 1, 36, c - 2, 50, 5, on ? alphaOf(COL.accent, 0.18) : alphaOf(COL.ink3, 0.08), on ? COL.accent : undefined, 2);
      text(g, sgn(v), x0 + (j + 0.5) * c, 49, mono(13), COL.ink, 'center');
      text(g, String(j), x0 + (j + 0.5) * c, 74, mono(14, 700), COL.ch1, 'center');
    });
    g.globalAlpha = 1;
  }
  a.forEach((it, i) => column(g, it, i));
  /* つまみの合図 */
  if (!touched && s < 0.01) {
    const y = base - V[sel] * vu;
    arrow(g, X(sel), y - 22, X(sel), y - 32, COL.accent, 2.5, 6);
    arrow(g, X(sel), y + 9, X(sel), y + 19, COL.screen, 2.5, 6);
  }
  function column(g: G, it: Item, i: number): void {
    const x = X(i),
      Yv = (v: number) => base - v * vu,
      on = i === sel;
    if (it.p === null || it.r === null) {
      const o = 1 - s4 * 0.82;
      g.globalAlpha = o;
      box(g, x - bw / 2, Yv(it.v), bw, it.v * vu, 3, alphaOf(COL.ch2, 0.55));
      text(g, num(it.v), x, Yv(it.v) - 12, mono(wide ? 15 : 13, 700), COL.ink, 'center');
      if (s > 0.98 && i === 1) text(g, 'そのまま', (X(0) + X(1)) / 2, base + 14, sans(12), COL.ink2, 'center');
      g.globalAlpha = 1;
      return;
    }
    /* 右の列から畳む。逆に動かすと左の列から戻るので、直前の 2 つはいつもそろっている */
    const t = clamp((s1 * (N - 2 + 0.6) - (N - 1 - i)) / 1.6),
      tp = clamp(t / 0.45),
      tf = ease((t - 0.45) / 0.25),
      tm = ease((t - 0.62) / 0.38),
      lo = Math.min(it.p, it.v),
      hi = Math.max(it.p, it.v),
      n = Math.abs(it.r),
      up = it.r > 0;
    /* 予測で説明できた分 */
    if (tf < 1 && t >= 0.45) {
      g.globalAlpha = 1 - tf;
      box(g, x - bw / 2, Yv(lo), bw, lo * vu, 3, alphaOf(COL.ch2, on ? 0.8 : 0.55));
      g.globalAlpha = 1;
    }
    if (tp > 0 && tm < 1) {
      g.globalAlpha = 1 - tm;
      extend(g, X, Yv, V, i, 2, it.p, tp, { steps: t < 0.7 });
      if (tf > 0) box(g, x - bw / 2, Yv(lo), bw, lo * vu, 3, undefined, alphaOf(COL.ink3, 0.6), 1);
      if (tp > 0.8 && (wide || (t > 0 && t < 1))) halo(g, `予測 ${num(it.p)}`, x, Yv(hi) - 28, sans(wide ? 13 : 11.5, 700), COL.ink, 'center');
      g.globalAlpha = 1;
    }
    /* 残差の札。段が進むと、0 の線の上下 → 番号の数 → 組 */
    const m = num2[i],
      cnt = s2 > 0 ? Math.round(mix(n, m, s2)) : n,
      y0a = mix(up ? Yv(lo) : Yv(it.p), mid, tm),
      un = mix(vu, cu, tm);
    if (t < 0.45) {
      box(g, x - bw / 2, Yv(it.v), bw, it.v * vu, 3, alphaOf(COL.ch2, on ? 0.8 : 0.55));
      if (tp > 0) extend(g, X, Yv, V, i, 2, it.p, tp, { steps: true });
      if (tp > 0.8) halo(g, `予測 ${num(it.p)}`, x, Yv(hi) - 28, sans(wide ? 13 : 11.5, 700), COL.ink, 'center');
      if (t <= 0 || !tp) halo(g, num(it.v), x, Yv(it.v) - 12, mono(wide ? 15 : 13, 700), COL.ink, 'center');
      if (!tp || t < 0.45) dot(g, x, Yv(it.v), 4, COL.ch2, on ? COL.ink : undefined);
      return;
    }
    const ghost = 1 - s4 * 0.82,
      gap3 = ease(s3 * 1.5);
    g.globalAlpha = ghost;
    let topY = s2 > 0 ? mix(mid, base, s2) : y0a;
    for (let j = 0; j < cnt; j++) {
      let y: number;
      if (s2 <= 0) y = up ? y0a - (j + 1) * un : y0a + j * un;
      else {
        /* 下から積む。負の札は線の下から上へ移る */
        const from = up ? mid - (j + 1) * cu : mid + j * cu,
          pair = Math.floor(j / 2);
        y = mix(j < n ? from : base, base - (j + 1) * cu - gap3 * (pair * 5 + (pair >= it.q ? cu * 0.95 : 0)), s2);
      }
      box(g, x - bw / 2, y + 0.6, bw, un - 1.2, 3, alphaOf(COL.ch1, s3 > 0 && Math.floor(j / 2) >= it.q ? 1 : mix(0.85, s3 > 0 ? 0.45 : 0.85, gap3)));
      topY = Math.min(topY, y);
    }
    if (!cnt) line(g, [[x - bw / 2, s2 > 0 ? mix(mid, base, s2) : mid], [x + bw / 2, s2 > 0 ? mix(mid, base, s2) : mid]], COL.ch1, 4);
    /* 組の囲みと札 */
    if (gap3 > 0) {
      for (let c = 0; c < it.q; c++) box(g, x - bw / 2 - 3, base - (2 * c + 2) * cu - 5 * c - 2.5, bw + 6, 2 * cu + 4, 5, undefined, alphaOf(COL.ink, 0.75 * gap3), 1.6);
      /* 余りがない所は、空の札で示す */
      if (it.low === '0') {
        g.setLineDash([3, 3]);
        box(g, x - bw / 2, base - (2 * it.q + 1) * cu - 5 * it.q - cu * 0.95 + 1, bw, cu - 2, 3, undefined, alphaOf(COL.ch1, gap3), 1.5);
        g.setLineDash([]);
      }
    }
    g.globalAlpha = 1;
    /* 数 */
    const label = s2 < 0.5 ? sgn(it.r) : String(m);
    if (tm > 0.6 && s3 < 0.5) text(g, label, x, (s2 < 0.5 && !up && n ? mid - 13 : Math.min(topY, s2 > 0 ? base : mid) - 14), mono(wide ? 17 : 14, 700), COL.ink, 'center');
    if (s3 > 0.4 && s4 < 1) {
      const bits = codeBits(it, i),
        tw = wide ? 18 : 14,
        o = clamp((s3 - 0.4) * 2.5);
      bits.forEach((b, j) => {
        const zone = j < it.q ? base - (2 * j + 1) * cu - 5 * j : j === it.q ? base - 2 * it.q * cu - 5 * it.q - cu * 0.45 : base - (2 * it.q + 1.45) * cu - 5 * it.q,
          bx = j === it.q ? x - tw / 2 : wide ? x + bw / 2 + 8 : x - tw / 2,
          fly = ease(clamp(s4 * 1.6 - (i / N) * 0.6)),
          to = cellOf(starts[i] + j);
        const tx = mix(bx, to[0], fly),
          ty = mix(zone - 9, to[1], fly),
          ww = mix(tw, f.w, fly);
        box(g, tx + 0.7, ty, ww - 1.4, 18, 3, alphaOf(COL.screen, o));
        tile(g, b.k, b.c, tx, ty, ww, 18, o);
      });
    }
  }
  /* 下の 2 本の列 */
  /* 開くとき（読む側）は、ビットのほかに何も持っていない。戻した値だけが左から埋まる */
  const back = dir < 0 && s < 3.99,
    have = back ? (s < 1 ? a.filter((_, i) => i < 2 || s1 * (N - 2 + 0.6) - (N - 1 - i) < 0.35).length : 2) : N;
  if (s4 > 0 && s4 < 1) g.globalAlpha = 0.25;
  text(g, back ? '戻した値' : `そのまま（${DEPTH6} 桁ずつ）`, L + 2, ly, sans(13, 700), COL.ink);
  if (back) text(g, 'ビットだけから計算', L + 68, ly, sans(12), COL.ink2);
  else {
    tile(g, 'same', '0', L + (wide ? 146 : 134), ly - 8, 15, 16);
    text(g, wide ? '前の値と同じ桁' : '前と同じ桁', L + (wide ? 167 : 154), ly, sans(12), COL.ink2);
    text(g, `${raw.length} ビット`, W - L - 2, ly, mono(15, 700), COL.ink2, 'right');
  }
  if (back)
    raw.slice(have * DEPTH6).forEach((_, q) => {
      const n = q + have * DEPTH6;
      box(g, L + (n % f.per) * f.w + 1, ly + 14 + Math.floor(n / f.per) * (f.h + f.gap), f.w - 2, f.h, 3, undefined, alphaOf(COL.ink3, 0.28), 1);
    });
  flow(g, back ? raw.slice(0, have * DEPTH6) : raw, L, ly + 14, f, { sel: back ? undefined : sel, under: true, name: (i) => num(V[i]) });
  g.globalAlpha = 1;
  text(g, dir < 0 ? '受け取ったビット' : '畳んだビット', L + 2, ly2, sans(13, 700), COL.ink);
  if (s4 > 0.9 || back) text(g, `${code.length} ビット`, W - L - 2, ly2, mono(15, 700), COL.ch1, 'right');
  if (s4 >= 1) flow(g, code, L, ly2 + 14, fc, { sel, under: true, name: (i) => (a[i].r === null ? num(V[i]) : sgn(a[i].r ?? 0)) });
  else if (back) {
    /* 受け取ったビットは手元に残る */
    g.globalAlpha = 0.6;
    flow(g, code, L, ly2 + 14, fc, { sel, under: true, name: (i) => (a[i].r === null ? num(V[i]) : sgn(a[i].r ?? 0)) });
    g.globalAlpha = 1;
  } else
    for (let j = 0; j < code.length; j++) {
      const [x, y] = cellOf(j);
      box(g, x + 1, y, f.w - 2, f.h, 3, undefined, alphaOf(COL.ink3, 0.28), 1);
      if (j < 12 && s4 > 0) tile(g, code[j].k, code[j].c, x, y, f.w, f.h, ease(s4 * 2));
    }
  function cellOf(j: number): [number, number] {
    return [L + cell[j][0] * f.w, ly2 + 14 + cell[j][1] * (f.h + f.gap)];
  }
}
/** 値ごとの、列の中での始まり */
let starts: number[] = [];
function layout(): void {
  const a = build(V, 2, K, DEPTH6);
  let n = 0;
  starts = a.map((it, i) => {
    const k = n;
    n += codeBits(it, i).length;
    return k;
  });
}
layout();

/* つまみ */
const trk = $('#fc-trk'),
  th = $('#tp-th'),
  fill = $('#tp-fill'),
  pp = $('#fc-pp');
function sync(): void {
  const pc = `${(s / 4) * 100}%`;
  th.style.left = pc;
  fill.style.width = pc;
  trk.setAttribute('aria-valuenow', s.toFixed(1));
  const st = Math.round(s);
  document.querySelectorAll<HTMLElement>('#fc-names [data-i]').forEach((b) => b.toggleAttribute('data-on', Number(b.dataset.i) === st));
  const n = clamp(Math.floor(s + 0.001), 0, 3),
    m = clamp(Math.ceil(s - 0.001) - 1, 0, 3);
  txt('#fc-go', s > 3.99 ? '' : GO[n]);
  txt('#fc-ba', s < 0.01 ? '' : BACK[m]);
  $<HTMLButtonElement>('#fc-next').disabled = s > 3.99;
  $<HTMLButtonElement>('#fc-prev').disabled = s < 0.01;
}
const play = (on: boolean) => {
  run = on;
  pp.classList.toggle('on', on);
  pp.setAttribute('aria-label', on ? '一時停止' : '再生');
  pp.title = on ? '一時停止' : '再生';
};
const to = (v: number) => {
  play(false);
  goal = clamp(v, 0, 4);
  dir = goal >= s ? 1 : -1;
  if (RM.matches) s = goal;
  dirty = true;
};
$('#fc-next').addEventListener('click', () => to(Math.floor(s + 0.01) + 1));
$('#fc-prev').addEventListener('click', () => to(Math.ceil(s - 0.01) - 1));
pp.addEventListener('click', () => {
  play(!run);
  hold = 0;
  goal = run ? goal : s;
});
const trkAt = (e: PointerEvent) => {
  const r = trk.getBoundingClientRect(),
    v = clamp((e.clientX - r.left) / r.width) * 4,
    n = Math.abs(v - Math.round(v)) < 0.06 ? Math.round(v) : v;
  if (n !== s) dir = n > s ? 1 : -1;
  s = goal = n;
  dirty = true;
};
trk.addEventListener('pointerdown', (e) => {
  trk.setPointerCapture(e.pointerId);
  slide = true;
  play(false);
  trkAt(e);
});
trk.addEventListener('pointermove', (e) => {
  if (slide) trkAt(e);
});
for (const n of ['pointerup', 'pointercancel']) trk.addEventListener(n, () => { slide = false; });
trk.addEventListener('keydown', (e) => {
  const d = { ArrowRight: 0.1, ArrowUp: 0.1, ArrowLeft: -0.1, ArrowDown: -0.1, PageUp: 1, PageDown: -1 }[e.key];
  if (!d) return;
  e.preventDefault();
  to(goal + d);
});
$('#fc-names').addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('[data-i]');
  if (b) to(Number(b.dataset.i));
});

/* 値を動かす・列を選ぶ */
cv.addEventListener('pointerdown', (e) => {
  const r = cv.getBoundingClientRect(),
    y = e.clientY - r.top;
  if (y > geo.base + 30) return;
  sel = clamp(Math.floor((e.clientX - r.left - geo.x) / geo.cw), 0, N - 1);
  play(false);
  goal = s;
  if (s < 0.3 && y > 40) {
    drag = touched = true;
    s = goal = 0;
    cv.setPointerCapture(e.pointerId);
  }
  dirty = true;
});
cv.addEventListener('pointermove', (e) => {
  cv.style.cursor = s < 0.3 ? 'ns-resize' : 'pointer';
  if (!drag) return;
  V[sel] = Math.round(clamp((geo.base - (e.clientY - cv.getBoundingClientRect().top)) / geo.u, 10, 62));
  layout();
  dirty = true;
});
for (const n of ['pointerup', 'pointercancel']) cv.addEventListener(n, () => { drag = false; });
new ResizeObserver(() => { dirty = true; }).observe(cv);

/* 本物の音。つまみの段に合わせて、波形とビットの面を畳む */
const R = new Real(
  (v) => {
    const { g, W, H, u } = v,
      L = 8,
      w = W - 16,
      yb = 126,
      y1 = yb + 118,
      c = 1 - clamp(s),
      f4 = ease(clamp((s - 1) / 3));
    /* 右から残差へ */
    wave(g, v.ex, L, w, 62, 42, v.peak, COL.ch2, 0, c);
    wave(g, v.er, L, w, 62, 42, v.peak, COL.ch1, c, 1);
    if (c < 1) wave(g, v.ex, L, w, 62, 42, v.peak, alphaOf(COL.ch2, 0.13), c, 1);
    const now = { ...v, bits: v.bits.map((b) => mix(16, b, f4)) };
    blocks(now, L, w, yb, y1, clamp(f4 * 5));
    detail(now, L, w, 20, y1, H);
    g.fillStyle = COL.accent;
    g.fillRect(L + u * w - 1, 20, 2, y1 - 20);
    halo(g, c > 0.5 ? '元の波形' : '残差の波形', L, 12, sans(12, 700), COL.ink2);
    halo(g, '1 つの値を書くビット数', L, yb - 10, sans(12, 700), COL.ink2);
    halo(g, '灰色はそのまま（16）', W - L, yb - 10, sans(12), COL.ink2, 'right');
  },
  { l: 8, r: 8 },
);
/* 鳴らしている間は、段に合わせて聴く音を替える */
let zone = 0;
function ear(): void {
  const z = s < 0.5 ? (dir < 0 ? 2 : 0) : 1;
  if (z === zone || (z !== 1 && zone !== 1)) return;
  zone = z;
  if (R.en.deck.playing) document.querySelector<HTMLButtonElement>(`#ls-keys [data-i="${z}"]`)?.click();
}
frameLoop(
  (dt) => {
    if (run) {
      if (Math.abs(goal - s) < 1e-3) {
        hold -= dt;
        if (hold <= 0) {
          if (s >= 4) dir = -1;
          else if (s <= 0) dir = 1;
          goal = Math.round(s) + dir;
          hold = 1.6;
        }
      }
    }
    if (Math.abs(goal - s) > 1e-3) {
      const v = dt / ((dir > 0 ? Math.floor(s + 1e-4) : Math.ceil(s - 1e-4) - 1) === 0 ? 7 : 1.8);
      s = goal > s ? Math.min(goal, s + v) : Math.max(goal, s - v);
      dirty = true;
    }
    if (!dirty || !COL.screen) return;
    dirty = false;
    draw();
    sync();
    ear();
    R.dirty = true;
  },
  { maxDt: 0.1 },
).start();
play(!RM.matches);
