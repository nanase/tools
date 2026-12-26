/** A 案: 点を動かすと、予測・残差・符号・ビットの列が全部つながって変わる */
import { COL, clearedSurface } from '@lib/gfx/wave-canvas';
import { Choice } from '@lib/ui/choice';
import { $ } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { PickMenu } from '@lib/ui/pick-menu';
import { alphaOf } from './ink';
import { arrow, box, clamp, codeBits, dot, ease, extend, type Flow, flow, type G, halo, line, mix, mono, rawBits, rowsOf, sans, table, text, tile, wire } from './kit';
import { blocks, detail, Real, wave } from './real';
import { bestK, build, DEMO, DEPTH6, type Item, num, sgn } from './small';

const cv = $<HTMLCanvasElement>('#fa-cv'),
  rd = $<HTMLCanvasElement>('#fa-rd'),
  N = DEMO.length;
let small: number[] = [...DEMO],
  big: number[] = [...DEMO],
  real = false,
  sel = 5,
  order = 2,
  k = 1,
  kr = 5,
  /** 選んだ列の作図の進み（0〜1） */
  p = 1,
  lo = 28,
  hi = 63,
  drag = false,
  touched = false,
  /** 開いた直後の案内（0〜4 秒ほど） */
  guide = 0,
  t = 0,
  dirty = true,
  X = (i: number) => i,
  toV = (y: number) => y,
  cw = 1;
const vals = () => (real ? big : small),
  depth = () => (real ? 16 : DEPTH6),
  curK = () => (real ? kr : k),
  items = (): Item[] => build(vals(), order, curK(), depth());

function range(): void {
  if (!real) {
    lo = 28;
    hi = 63;
    return;
  }
  const a = items().flatMap((x) => (x.p === null ? [x.v] : [x.v, x.p])),
    m = Math.max(6, (Math.max(...a) - Math.min(...a)) * 0.12);
  lo = Math.min(...a) - m;
  hi = Math.max(...a) + m;
}
const HEAD = 24;
function draw(): void {
  const W = cv.getBoundingClientRect().width;
  if (!W) return;
  const wide = W >= 820,
    a = items(),
    D = depth(),
    /* 上段: 図と表 */
    gx = wide ? 16 : 8,
    gw = wide ? Math.round(W * 0.6) - 40 : W - 16,
    gh = wide ? 300 : 230,
    gy = HEAD + 14,
    ry = gy + gh + 20,
    tx = wide ? gx + gw + 74 : 14,
    tw = wide ? W - tx - 16 : W - 28,
    rh = wide ? 27 : 25,
    rows = wide ? 9 : 8,
    ty = wide ? 14 : ry + 64,
    /* 下段: ビットの列 */
    ly = (wide ? Math.max(ry + 50, ty + 26 + rows * rh + 66) : ty + 26 + rows * rh + 74) + 18,
    f: Flow = { w: wide ? Math.floor(((W - 32) / 60) * 10) / 10 : Math.floor(((W - 20) / 24) * 10) / 10, h: 20, per: wide ? 60 : 24, gap: wide ? 24 : 24 },
    fc: Flow = { ...f, pack: true },
    raw = a.flatMap(rawBits),
    code = a.flatMap(codeBits),
    rr = rowsOf(raw, f),
    ly2 = ly + 22 + rr * (f.h + f.gap) + 28,
    H = ly2 + 22 + rowsOf(code, fc) * (f.h + f.gap) + 8;
  if (Math.abs(cv.offsetHeight - H) > 1) cv.style.height = `${H}px`;
  const s = clearedSurface(cv);
  if (!s) return;
  const g = s.g;
  g.fillStyle = COL.screen;
  g.fillRect(0, 0, W, H);
  cw = gw / N;
  X = (i) => gx + (i + 0.5) * cw;
  const Y = (v: number) => gy + ((hi - v) / (hi - lo)) * gh,
    cl = (y: number) => clamp(y, gy - 12, gy + gh + 6);
  toV = (y) => hi - ((y - gy) / gh) * (hi - lo);
  const it = a[sel],
    x = X(sel);
  head(g, 1, real ? `次の値を予測（前の ${order} 個のとき）` : '次の値を予測', gx, 15);
  /* 列 */
  box(g, x - cw / 2 + 1, HEAD, cw - 2, ry + 12 - HEAD + 18, 7, alphaOf(COL.accent, 0.1));
  g.save();
  g.beginPath();
  g.rect(0, HEAD, wide ? gx + gw + 60 : W, gh + 34);
  g.clip();
  line(g, a.map((q, i) => [X(i), Y(q.v)] as [number, number]), alphaOf(COL.ch2, 0.3), 1.5);
  a.forEach((q, i) => {
    if (i === sel || q.p === null) return;
    line(g, [[X(i), cl(Y(q.p))], [X(i), Y(q.v)]], alphaOf(COL.ch1, 0.75), 4);
    dot(g, X(i), cl(Y(q.p)), 3.5, COL.screen, COL.ink3, 1.3);
  });
  if (it.p !== null) extend(g, X, Y, a.map((q) => q.v), sel, order, it.p, p, { steps: wide || !real });
  if (it.p !== null && it.r && p > 0.75) line(g, [[x, cl(Y(it.p))], [x, mix(cl(Y(it.p)), Y(it.v), ease((p - 0.75) * 4))]], COL.ch1, 7);
  a.forEach((q, i) => {
    const prev = it.p !== null && i < sel && i >= sel - order;
    dot(g, X(i), Y(q.v), i === sel ? 7.5 : prev ? 6 : 5, COL.ch2, i === sel || prev ? COL.ink : undefined, 2);
    if (i !== sel && (wide || !real || prev) && !(it.p !== null && p > 0.75 && (sel < N - 2 ? i > sel && i <= sel + (wide ? 1 : 3) : 0))) halo(g, num(q.v), X(i), Y(q.v) + (i < sel && prev ? (order === 2 && a[sel - 1].v < a[sel - 2].v ? 18 : -17) : i > 5 || Y(q.v) < gy + 30 ? 18 : -17), mono(prev ? 14 : 12, prev ? 700 : 500), prev ? COL.ink : COL.ink2, 'center');
  });
  /* 選んだ点の名前 */
  if (it.p !== null && p > 0.75) {
    const right = sel < N - 2,
      xx = x + (right ? 14 : -14),
      al: CanvasTextAlign = right ? 'left' : 'right',
      yp = cl(Y(it.p)),
      yv = Y(it.v),
      up = yp <= yv,
      mid = (yp + yv) / 2,
      gap = Math.max(17, Math.abs(yp - yv) / 2 + (it.r ? 6 : 0)),
      c = clamp(mid, gy + gap - 4, gy + gh - gap);
    halo(g, `予測 ${num(it.p)}`, xx, c + (up ? -gap : gap), sans(14, 700), COL.ink, al);
    halo(g, `残差 ${sgn(it.r ?? 0)}`, xx, c, sans(14, 700), COL.ch1, al);
    halo(g, `実際 ${num(it.v)}`, xx, c + (up ? gap : -gap), sans(14, 700), COL.ch2, al);
  } else if (it.p === null) halo(g, `実際 ${num(it.v)}`, x, Y(it.v) - 22, sans(14, 700), COL.ch2, 'center');
  /* つまみの合図 */
  if (!touched && !real) {
    const o = RM.matches ? 0 : Math.sin(t * 3) * 2;
    for (const d of [-1, 1]) arrow(g, x, Y(it.v) + d * (13 + o), x, Y(it.v) + d * (22 + o), COL.accent, 2.5, 6);
  }
  g.restore();
  /* 残差の行 */
  a.forEach((q, i) => {
    const w = Math.min(cw - 3, 58),
      on = i === sel;
    if (q.r === null) {
      box(g, X(i) - w / 2, ry, w, 26, 6, alphaOf(COL.ch2, on ? 0.3 : 0.16), on ? COL.accent : undefined, 2);
      text(g, num(q.v), X(i), ry + 13.5, mono(real && !wide ? 9.5 : 13.5), COL.ink, 'center');
    } else {
      box(g, X(i) - w / 2, ry, w, 26, 6, alphaOf(COL.ch1, on ? 0.3 : 0.14), on ? COL.accent : undefined, 2);
      text(g, sgn(q.r), X(i), ry + 13.5, mono(real && !wide ? 11 : 13.5, on ? 700 : 500), COL.ink, 'center');
    }
  });
  if (order && order < 3) {
    text(g, 'そのまま', (X(0) + X(order - 1)) / 2, ry + 37, sans(12), COL.ink2, 'center');
    text(g, '残差 = 実際 − 予測', wide ? X(order) - cw / 2 + 4 : W - 10, ry + 37, sans(12), COL.ink2, wide ? 'left' : 'right');
  }
  /* 表。開いた直後は、図・表・ビットの順に濃くして、見る順番を示す */
  g.globalAlpha = mix(0.22, 1, ease(guide - 1));
  const T = table(g, { x: tx, y: ty, w: tw, rh, rows, k: curK(), sel: it.r, title: '2  ライス符号の表', sub: real && curK() > 1 ? `小さい順に ${2 ** curK()} 個ずつ（${(it.r ?? 0) < 0 ? '−' : '+'} だけ表示）` : curK() ? `小さい順に ${2 ** curK()} 個ずつ組にする` : '小さい順に並べる' }),
    by = ty + 26 + rows * rh + 12;
  if (T && it.r !== null) {
    /* 選んだ行の読み方 */
    const z = it.q,
      ks = curK(),
      nn = it.low ? Number.parseInt(it.low, 2) : 0,
      list: [string, string, string][] = [
        ['z', z ? `0 が ${z} 個` : '0 なし', `→ 組 ${z}`],
        ['one', '1', '→ 区切り'],
      ];
    if (ks) list.push(['low', it.low, `→ 組の ${nn + 1} 番目`]);
    let xx = tx;
    const cy = by + 13;
    for (const [kd, s1, s2] of list) {
      tile(g, kd as 'z', kd === 'z' ? '0' : kd === 'one' ? '1' : '', xx, cy - 9, 16, 18);
      if (kd === 'low') text(g, s1.length > 1 ? '' : s1, xx + 8, cy + 0.5, mono(12.5), COL.screen, 'center');
      xx += 21;
      const m = kd === 'z' ? s1.replace('0 ', '') : '';
      if (m) xx += text(g, m, xx, cy, sans(13), COL.ink2) + 3;
      xx += text(g, s2, xx, cy, sans(13, 700), COL.ink) + (wide ? 14 : 9);
    }
    /* 残差 → 表の行 */
    const c = COL.accent;
    if (wide) wire(g, [[x, ry + 27], [x, ry + 46], [tx - 30, ry + 46], [tx - 30, T.y], [T.l - 1, T.y]], c, 2.5, 10);
    else wire(g, [[x, ry + 27], [x, ry + 48], [5, ry + 48], [5, T.y], [T.l - 1, T.y]], c, 2.5, 8);
  }
  g.globalAlpha = 1;
  /* ビットの列 */
  text(g, `そのまま（${D} 桁ずつ）`, gx, ly, sans(13, 700), COL.ink);
  text(g, `${raw.length} ビット`, W - gx, ly, mono(15, 700), COL.ink2, 'right');
  flow(g, raw, wide ? 16 : 10, ly + 14, f, { sel, under: true, name: (i) => num(a[i].v) });
  tile(g, 'same', '0', gx + (wide ? 160 : 142), ly - 8, 15, 16);
  text(g, wide ? '前の値と同じ桁' : '前と同じ桁', gx + (wide ? 181 : 162), ly, sans(12), COL.ink2);
  g.globalAlpha = mix(0.22, 1, ease(guide - 2.2));
  head(g, 3, '残差をつなげて書く', gx, ly2);
  text(g, `${code.length} ビット`, W - gx, ly2, mono(15, 700), COL.ch1, 'right');
  const at = flow(g, code, wide ? 16 : 10, ly2 + 14, fc, { sel, under: true, name: (i) => (a[i].r === null ? num(a[i].v) : sgn(a[i].r ?? 0)) }).get(sel);
  if (at && T && wide && at[0] > gx + 170) {
    const yy = ly2 - 15;
    wire(g, [[T.r + 6, T.y], [W - 5, T.y], [W - 5, yy], [at[0], yy], [at[0], at[1] - 3]], alphaOf(COL.accent, 0.6), 2, 9);
  }
  g.globalAlpha = 1;
  readSide();
}
function head(g: G, n: number, s: string, x: number, y: number): void {
  text(g, `${n}  ${s}`, x, y, sans(13, 700), COL.ink);
}

/** 下の図: 書く側と読む側で同じ作図をして、渡したビットから値を戻す */
function readSide(): void {
  const W = rd.getBoundingClientRect().width,
    wide = W >= 700,
    H = wide ? 214 : 456;
  if (Math.abs(rd.offsetHeight - H) > 1) rd.style.height = `${H}px`;
  const s = clearedSurface(rd);
  if (!s) return;
  const g = s.g,
    a = items(),
    i = Math.max(sel, order),
    it = a[i],
    q = clamp(p);
  g.fillStyle = COL.screen;
  g.fillRect(0, 0, W, H);
  if (it.p === null || it.r === null) return;
  const sw = wide ? Math.min(430, (W - 170) / 2) : W - 16,
    sh = wide ? 210 : 175;
  const side = (x0: number, y0: number, read: boolean) => {
    text(g, read ? '読む側' : '書く側', x0, y0 + 8, sans(13, 700), COL.ink);
    text(g, read ? 'もう戻した値から、同じ予測' : '前の値から予測', x0 + 54, y0 + 8, sans(12), COL.ink2);
    const yy = y0 + 22,
      hh = sh - 62,
      vs = Array.from({ length: order }, (_, j) => a[i - order + j].v),
      all = [...vs, it.p as number, it.v],
      mn = Math.min(...all),
      mx = Math.max(...all),
      m = Math.max(1, mx - mn),
      XX = (j: number) => x0 + sw * (order < 2 ? 0.2 + (0.4 * (j - i + order)) / Math.max(1, order) : 0.1 + (0.52 * (j - i + order)) / order),
      YY = (v: number) => yy + 22 + ((mx - v) / m) * (hh - 44);
    box(g, x0, yy, sw, hh, 6, alphaOf(COL.ink3, 0.06));
    extend(g, XX, YY, a.map((z) => z.v), i, order, it.p as number, q, { steps: true });
    for (let j = i - order; j < i; j++) {
      dot(g, XX(j), YY(a[j].v), 6, COL.ch2, COL.ink);
      halo(g, num(a[j].v), XX(j), YY(a[j].v) - 16, mono(13, 700), COL.ink, 'center');
    }
    const xx = XX(i),
      yp = YY(it.p as number),
      yv = YY(it.v);
    if (it.r) arrow(g, xx, yp, xx, yp + (yv - yp) * ease(q * 4 - 3), COL.ch1, 5, 8);
    if (q > 0.98 || !read) dot(g, xx, yv, 7.5, COL.ch2, COL.ink);
    if (yp !== yv || q < 0.98) dot(g, xx, yp, 6, COL.screen, COL.ink);
    /* 式 */
    const parts: [string, string, string][] = read
      ? [['予測', num(it.p as number), COL.ink], ['＋', '', ''], ['残差', sgn(it.r as number), COL.ch1], ['＝', '', ''], ['値', num(it.v), COL.ch2]]
      : [['値', num(it.v), COL.ch2], ['−', '', ''], ['予測', num(it.p as number), COL.ink], ['＝', '', ''], ['残差', sgn(it.r as number), COL.ch1]];
    let px = x0 + 6;
    const py = yy + hh + 20;
    for (const [n, v, c] of parts) {
      if (!v) px += text(g, n, px, py, sans(15, 700), COL.ink2) + 8;
      else {
        px += text(g, n, px, py, sans(12), COL.ink2) + 5;
        px += text(g, v, px, py, mono(17, 700), c) + 9;
      }
    }
  };
  const mid = wide ? W / 2 : W / 2;
  side(8, 8, false);
  side(wide ? W - sw - 8 : 8, wide ? 8 : H - sh - 6, true);
  /* 渡るビット */
  const bits = codeBits(it, i),
    n = Math.min(bits.length, 12),
    tw = wide ? Math.min(20, 118 / n) : 20,
    cy = wide ? 118 : 8 + sh + 38,
    x0 = mid - (n * tw) / 2;
  text(g, '渡すのはこれだけ', mid, cy - 26, sans(12.5, 700), COL.ink, 'center');
  bits.slice(0, n).forEach((b, j) => {
    tile(g, b.k, b.c, x0 + j * tw, cy - 12, tw, 24);
  });
  if (wide) arrow(g, mid - 52, cy + 28, mid + 52, cy + 28, COL.accent, 3, 9);
  else {
    arrow(g, mid + (n * tw) / 2 + 24, cy - 24, mid + (n * tw) / 2 + 24, cy + 24, COL.accent, 3, 9);
  }
}

const R = new Real(
  (v) => {
    const { g, W, H, u } = v,
      L = 8,
      w = W - 16,
      yb = 116,
      y1 = yb + 118;
    wave(g, v.ex, L, w, 58, 36, v.peak, COL.ch2);
    blocks(v, L, w, yb, y1);
    detail(v, L, w, 20, y1, H);
    g.fillStyle = COL.accent;
    g.fillRect(L + u * w - 1, 20, 2, y1 - 20);
    halo(g, '波形', L, 12, sans(12, 700), COL.ink2);
    halo(g, '1 つの値を書くビット数', L, yb - 10, sans(12, 700), COL.ink2);
    halo(g, '灰色はそのまま（16）', W - L, yb - 10, sans(12), COL.ink2, 'right');
  },
  { l: 8, r: 8 },
);
function take(): void {
  const r = R.res;
  if (!r) return;
  const c = r.ch[0],
    i = clamp(Math.floor(R.u * c.length), 0, c.length - N);
  big = Array.from(c.subarray(i, i + N));
  const o = Math.max(order, 1),
    s = Array.from({ length: 512 }, (_, j) => clamp(i - 256 + j, o, c.length - 1)),
    coef = [[], [1], [2, -1], [3, -3, 1], [4, -6, 4, -1]][order];
  kr = bestK(s.map((j) => c[j] - coef.reduce((q, m, h) => q + m * c[j - 1 - h], 0)));
  range();
  dirty = true;
}
R.onRes = take;
R.onSeek = () => {
  if (real) take();
};
new Choice($('#fa-src'), (v) => {
  real = v === 'real';
  $('#fa-kr').hidden = real;
  $('#fa-reset').hidden = real;
  if (real) take();
  range();
  p = 0;
  dirty = true;
});
const mo = new PickMenu<string>($('#fa-order'), (v) => {
    order = Number(v);
    mo.set(v);
    mo.btn.textContent = ['使わない', '前の 1 個', '前の 2 個', '前の 3 個', '前の 4 個'][order];
    sel = Math.max(sel, order);
    take();
    range();
    p = 0;
    dirty = true;
  }),
  mk = new PickMenu<string>($('#fa-k'), (v) => {
    k = Number(v);
    mk.set(v);
    mk.btn.textContent = `${2 ** k} 個ずつ`;
    dirty = true;
  });
$('#fa-reset').addEventListener('click', () => {
  small = [...DEMO];
  dirty = true;
});
const at = (e: PointerEvent): [number, number] => {
  const r = cv.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
};
const pick = (i: number) => {
  const n = clamp(i, 0, N - 1);
  if (n !== sel) p = RM.matches ? 1 : 0;
  sel = n;
  dirty = true;
};
const setV = (v: number) => {
  const [a, b] = real ? [-32768, 32767] : [30, 62];
  vals()[sel] = Math.round(clamp(v, a, b));
  dirty = true;
};
const inGraph = (x: number, y: number) => y > HEAD - 6 && y < toYmax() && Math.floor((x - X(0) + cw / 2) / cw) < N;
const toYmax = () => (cv.getBoundingClientRect().width >= 820 ? 380 : 320);
cv.addEventListener('pointerdown', (e) => {
  const [x, y] = at(e);
  if (!inGraph(x, y)) return;
  pick(Math.floor((x - X(0) + cw / 2) / cw));
  touched = true;
  drag = true;
  cv.setPointerCapture(e.pointerId);
});
cv.addEventListener('pointermove', (e) => {
  const [x, y] = at(e);
  cv.style.cursor = inGraph(x, y) ? 'ns-resize' : 'default';
  if (drag) {
    p = 1;
    setV(toV(y));
  }
});
for (const n of ['pointerup', 'pointercancel']) cv.addEventListener(n, () => { drag = false; });
cv.addEventListener('keydown', (e) => {
  const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key],
    u = { ArrowUp: 1, ArrowDown: -1 }[e.key];
  if (d) pick(sel + d);
  else if (u) setV(vals()[sel] + u);
  else return;
  touched = true;
  e.preventDefault();
});
$('#fa-prev').addEventListener('click', () => pick(sel - 1));
$('#fa-next').addEventListener('click', () => pick(sel + 1));
new ResizeObserver(() => { dirty = true; }).observe(cv);
frameLoop(
  (dt) => {
    t += dt;
    if (guide < 4) {
      guide = RM.matches || touched ? 4 : guide + dt / 1.1;
      dirty = true;
    }
    if (p < 1) {
      p = RM.matches ? 1 : Math.min(1, p + dt / 1.1);
      dirty = true;
    }
    if (!dirty && (touched || real || RM.matches)) return;
    if (!COL.screen) return;
    dirty = false;
    draw();
  },
  { maxDt: 0.1 },
).start();
