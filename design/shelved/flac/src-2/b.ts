/** B 案: 書く側と読む側を同じ画面に置き、ビットの列だけが渡る */
import { COL, clearedSurface } from '@lib/gfx/wave-canvas';
import { $ } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';
import { bindStepTransport, StepClock } from '@lib/ui/step-player';
import { alphaOf } from './ink';
import { arrow, box, clamp, codeBits, dot, ease, extend, type Flow, flow, type G, halo, line, mix, mono, rawBits, rowsOf, sans, table, text, tile } from './kit';
import { detail, Real, wave } from './real';
import { build, DEMO, DEPTH6, num, sgn } from './small';

const cv = $<HTMLCanvasElement>('#fb-cv'),
  V: number[] = [...DEMO],
  N = V.length,
  K = 1,
  /** 1 つの値の段: 予測・差・符号・渡す・戻す */
  PH = 5,
  STEP = ['同じ予測をする', '差をとる', '符号にする', '渡す', '足して戻す'],
  TOTAL = (N - 2) * PH,
  LO = 28,
  HI = 63;
let pos = 0,
  /** 今の段の進み（0〜1） */
  p = 0,
  drag = -1,
  geo = { x0: 0, cw: 1, y0: 0, gh: 1, w: 1 };

function graph(g: G, x0: number, y0: number, w: number, gh: number, read: boolean, i: number, ph: number, u: number): void {
  const a = build(V, 2, K, DEPTH6),
    cw = w / N,
    X = (j: number) => x0 + (j + 0.5) * cw,
    Y = (v: number) => y0 + ((HI - clamp(v, LO - 2, HI + 2)) / (HI - LO)) * gh,
    it = a[i],
    vs = a.map((q) => q.v),
    done = pos >= TOTAL,
    last = done ? N : read ? i : N;
  if (!read) geo = { x0, cw, y0, gh, w };
  box(g, x0, y0 - 10, w, gh + 20, 7, alphaOf(COL.ink3, 0.06));
  if (read && !done) {
    /* まだ受け取っていない所 */
    g.save();
    g.beginPath();
    g.rect(X(i) + cw / 2, y0 - 10, x0 + w - X(i) - cw / 2, gh + 20);
    g.clip();
    g.strokeStyle = alphaOf(COL.ink3, 0.22);
    g.lineWidth = 1;
    g.beginPath();
    for (let q = -gh; q < w + gh; q += 9) {
      g.moveTo(x0 + q, y0 + gh + 10);
      g.lineTo(x0 + q + gh + 20, y0 - 10);
    }
    g.stroke();
    g.restore();
    if (i < N - 1) halo(g, 'まだ届いていない', X(i) + cw / 2 + (x0 + w - X(i) - cw / 2) / 2, y0 + gh - 4, sans(12), COL.ink2, 'center');
  }
  line(g, a.slice(0, last).map((q, j) => [X(j), Y(q.v)] as [number, number]), alphaOf(COL.ch2, read ? 0.45 : 0.25), 1.5);
  if (!done) box(g, X(i) - cw / 2 + 1, y0 - 10, cw - 2, gh + 20, 6, alphaOf(COL.accent, 0.1));
  a.forEach((q, j) => {
    if (j >= last && !(read && j === i && ph === 4 && u > 0.55)) return;
    const near = !done && j < i && j >= i - 2,
      past = done || j < i,
      now = !done && j === i;
    dot(g, X(j), Y(q.v), now ? 7 : near ? 6 : 4.5, past || now ? COL.ch2 : alphaOf(COL.ch2, 0.35), near || now ? COL.ink : undefined);
    if (near || past || (!read && !now && w > 420 && (j > i + 1 || i >= N - 3))) halo(g, num(q.v), X(j), Y(q.v) + (near ? -17 : j > 6 || !past ? 17 : -15), mono(near ? 14 : 12, near ? 700 : 500), near ? COL.ink : COL.ink2, 'center');
  });
  if (done || it.p === null || it.r === null) return;
  const e = ph === 0 ? u : 1;
  extend(g, X, Y, vs, i, 2, it.p, e, { steps: ph < 2 });
  const side = i < N - 3 ? 1 : -1,
    al: CanvasTextAlign = side > 0 ? 'left' : 'right',
    x = X(i),
    yp = Y(it.p),
    yv = Y(it.v),
    dirv = yp <= yv ? 1 : -1,
    f = sans(13.5, 700);
  const m = Math.max(16, Math.abs(yv - yp) / 2 + 6),
    c = (yp + yv) / 2;
  if (e > 0.75) halo(g, `予測 ${num(it.p)}`, x + side * 13, c - dirv * m, f, COL.ink, al);
  if (!read) {
    halo(g, `実際 ${num(it.v)}`, x + side * 13, c + dirv * m, f, COL.ch2, al);
    if (ph >= 1) {
      const q = ph === 1 ? ease(u * 2) : 1;
      line(g, [[x, yp], [x, mix(yp, yv, q)]], COL.ch1, 7);
      if (q > 0.9) halo(g, `残差 ${sgn(it.r)}`, x + side * 13, c, f, COL.ch1, al);
    }
  } else if (ph === 4) {
    const q = ease(u * 2);
    if (it.r) arrow(g, x, yp, x, mix(yp, yv, q), COL.ch1, 6, 8);
    if (q > 0.3) halo(g, `残差 ${sgn(it.r)}`, x + side * 13, c, f, COL.ch1, al);
    if (u > 0.55) {
      dot(g, x, yv, 7, COL.ch2, COL.ink);
      halo(g, `値 ${num(it.v)}`, x + side * 13, c + dirv * m, f, COL.ch2, al);
    }
  }
}
function formula(g: G, x: number, y: number, read: boolean, i: number, ph: number, u: number): void {
  const it = build(V, 2, K, DEPTH6)[i];
  if (pos >= TOTAL || it.p === null || it.r === null) return;
  const P = (n: string, v: string, c: string, on: boolean) => ({ n, v, c, on }),
    a = read
      ? [P('予測', num(it.p), COL.ink, ph > 0 || u > 0.75), P('＋ 残差', sgn(it.r), COL.ch1, ph > 3 || (ph === 3 && u > 0.85)), P('＝ 値', num(it.v), COL.ch2, ph === 4 && u > 0.55)]
      : [P('値', num(it.v), COL.ch2, true), P('− 予測', num(it.p), COL.ink, ph > 0 || u > 0.75), P('＝ 残差', sgn(it.r), COL.ch1, ph > 1 || (ph === 1 && u > 0.45))];
  let xx = x;
  for (const { n, v, c, on } of a) {
    xx += text(g, n, xx, y, sans(13), COL.ink2) + 6;
    g.font = mono(17, 700);
    const w = Math.max(30, g.measureText(v).width + 12);
    box(g, xx, y - 13, w, 26, 6, on ? alphaOf(COL.ink3, 0.1) : undefined, on ? undefined : alphaOf(COL.ink3, 0.5));
    text(g, on ? v : '?', xx + w / 2, y + 1, mono(17, 700), on ? c : COL.ink3, 'center');
    xx += w + 9;
  }
}
function draw(): void {
  const W = cv.getBoundingClientRect().width;
  if (!W) return;
  const wide = W >= 820,
    done = pos >= TOTAL,
    i = done ? N - 1 : 2 + Math.floor(pos / PH),
    ph = done ? 4 : pos % PH,
    u = done ? 1 : p,
    a = build(V, 2, K, DEPTH6),
    it = a[i],
    mid = 136,
    sw = wide ? (W - mid - 24) / 2 : W - 16,
    gh = wide ? 196 : 140,
    rx = wide ? W - sw - 12 : 8,
    lx = wide ? 12 : 8,
    f: Flow = wide ? { w: Math.floor(((W - 24) / 60) * 10) / 10, h: 22, per: 60, gap: 24 } : { w: Math.floor(((W - 16) / 24) * 10) / 10, h: 20, per: 24, gap: 24 },
    fc: Flow = { ...f, pack: true },
    rows = 7,
    rh = wide ? 24 : 23,
    yG = 44,
    yF = yG + gh + 32,
    yT = yF + 28,
    tH = 26 + rows * rh,
    yR = wide ? yG : yT + tH + 124,
    code = a.flatMap(codeBits),
    ends = a.map((_, j) => code.filter((b) => b.i <= j).length),
    yS = wide ? yT + tH + 36 : yR + gh + 74,
    yW = yS + 26 + rowsOf(code, fc) * (f.h + f.gap) + 10,
    H = yW + 18 + Math.ceil((N * DEPTH6) / f.per) * (f.h + f.gap) + 4;
  if (Math.abs(cv.offsetHeight - H) > 1) cv.style.height = `${H}px`;
  const s = clearedSurface(cv);
  if (!s) return;
  const g = s.g;
  g.fillStyle = COL.screen;
  g.fillRect(0, 0, W, H);
  text(g, '書く側', lx, 16, sans(15, 700), COL.ink);
  text(g, '読む側', rx, wide ? 16 : yR - 28, sans(15, 700), COL.ink);
  if (!wide && !done) {
    const n = `${ph + 1}  ${STEP[ph]}`;
    g.font = sans(13, 700);
    const w = g.measureText(n).width + 24;
    box(g, W - w - 8, 3, w, 26, 13, COL.ink);
    text(g, n, W - 8 - w / 2, 16.5, sans(13, 700), COL.screen, 'center');
  }
  if (wide) text(g, '元の値は見えない', rx + 58, 17, sans(12), COL.ink2);
  else text(g, '元の値は見えない', rx + 58, yR - 27, sans(12), COL.ink2);
  graph(g, lx, yG, sw, gh, false, i, ph, u);
  graph(g, rx, yR, sw, gh, true, i, ph, u);
  formula(g, lx + 2, yF, false, i, ph, u);
  formula(g, rx + 2, wide ? yF : yR + gh + 32, true, i, ph, u);
  /* 段の名前 */
  if (wide) {
    const cx = lx + sw + 14;
    STEP.forEach((n, j) => {
      const y = yG + 8 + j * 40,
        on = j === ph && !done;
      if (on) box(g, cx - 6, y - 15, mid - 16, 30, 7, COL.ink);
      dot(g, cx + 8, y, 9, on ? COL.accent : alphaOf(COL.ink3, 0.18));
      text(g, String(j + 1), cx + 8, y + 0.5, mono(12, 700), on ? COL.screen : COL.ink2, 'center');
      text(g, n, cx + 23, y + 0.5, sans(13, on ? 700 : 400), on ? COL.screen : COL.ink2);
    });
  }
  /* 符号の表は、両側が同じものを持つ */
  const wr = ph >= 2 && !done,
    rd = (ph === 3 && u > 0.55) || ph === 4,
    bits = codeBits(it, i),
    nb = bits.length,
    fl = ph === 3 ? ease(u / 0.5) : ph > 3 ? 1 : 0,
    rk = ph === 3 ? clamp((u - 0.55) / 0.35) * nb : nb,
    tw = wide ? Math.min(330, sw) : W - 28;
  const A = table(g, { x: lx + 6, y: yT, w: tw, rh, rows, k: K, sel: wr ? it.r : null, title: 'ライス符号の表', sub: wide ? '小さい順に 2 個ずつ組にする' : '2 個ずつ組にする。両方が同じ表を持つ' });
  if (wide) table(g, { x: rx + 6, y: yT, w: tw, rh, rows, k: K, sel: rd && !done ? it.r : null, title: '同じ表' });
  /* ビットの札が渡る */
  const ts = 20;
  if (wide) {
    const y = yT + 26 + (rows * rh) / 2,
      xa = lx + 6 + tw + 14,
      xb = rx - 12 - nb * ts;
    text(g, '渡るのは', W / 2, y - 52, sans(13, 700), COL.ink, 'center');
    text(g, 'ビットだけ', W / 2, y - 34, sans(13, 700), COL.ink, 'center');
    box(g, xa - 8, y - 18, rx - xa + 4, 36, 18, alphaOf(COL.ink3, 0.1));
    arrow(g, W / 2 - 40, y + 32, W / 2 + 40, y + 32, COL.ink3, 2, 7);
    if (wr && A) {
      const e = ph === 2 ? ease(u * 1.4) : 1;
      bits.forEach((b, j) => {
        const x1 = xa + j * ts,
          xx = fl ? mix(x1, xb + j * ts, fl) : mix(A.tx + j * A.tw, x1, e),
          yy = fl ? y : mix(A.y, y, e);
        tile(g, b.k, b.c, xx, yy - 12, ts, 24, ph === 4 ? 0.4 : 1);
        if (rd && ph === 3 && j < rk) line(g, [[xx + 2, yy + 16], [xx + ts - 2, yy + 16]], COL.accent, 3);
      });
    }
  } else {
    const y0 = yT + tH + 20,
      y1 = yT + tH + 50;
    text(g, '渡るのは', 12, y0 + 6, sans(13, 700), COL.ink);
    text(g, 'ビットだけ', 12, y0 + 23, sans(13, 700), COL.ink);
    arrow(g, W - 24, y0 - 4, W - 24, y1 - 8, COL.ink3, 2, 7);
    if (wr) bits.forEach((b, j) => {
      const xx = W / 2 - (nb * ts) / 2 + j * ts,
        yy = mix(y0 - 8, y1 - 22, fl);
      tile(g, b.k, b.c, xx, yy, ts, 24, ph === 2 ? ease(u * 1.6) : ph === 4 ? 0.4 : 1);
      if (rd && ph === 3 && j < rk) line(g, [[xx + 2, yy + 28], [xx + ts - 2, yy + 28]], COL.accent, 3);
    });
  }
  /* 読み方。読む側の表の右 */
  if (rd && !done) {
    const x = wide ? rx + 6 + tw + 14 : 12,
      say: [string, string][] = [[it.q ? `0 が ${it.q} 個` : '0 はない', `組 ${it.q}`], ['1 が来た', '区切り'], [`あと 1 桁は ${it.low}`, `${Number(it.low) + 1} 番目`]],
      n = ph === 4 ? 3 : rk <= it.q ? (it.q ? 1 : 0) : rk < it.q + 1.01 ? 2 : 3;
    if (wide && W - x > 130)
      say.slice(0, n).forEach(([m, r], j) => {
        const y = yT + 40 + j * 46;
        text(g, m, x, y, sans(13), COL.ink2);
        text(g, `→ ${r}`, x, y + 19, sans(14, 700), COL.ink);
      });
    else if (!wide) {
      let xx = 12;
      for (const [m, r] of say.slice(0, n)) {
        xx += text(g, m, xx, yT + tH + 70, sans(11.5), COL.ink2) + 3;
        xx += text(g, `→${r}`, xx, yT + tH + 70, sans(11.5, 700), COL.ink) + 8;
      }
    }
  }
  /* 渡したビットの列 */
  const got = done ? code.length : ph > 3 || (ph === 3 && fl >= 1) ? ends[i] : ends[i - 1],
    raw = done ? N * DEPTH6 : (ph > 3 || (ph === 3 && fl >= 1) ? i + 1 : i) * DEPTH6;
  const tt = text(g, '渡したビット', lx, yS, sans(13, 700), COL.ink);
  const tg = text(g, String(got), lx + tt + 12, yS, mono(16, 700), COL.ch1);
  text(g, 'はじめの 2 個はそのまま', lx + tt + tg + 28, yS, sans(12), COL.ink2);
  flow(g, code, lx, yS + 14, fc, { seen: got, sel: done ? undefined : got === ends[i] ? i : -1, under: true, name: (j) => (a[j].r === null ? num(V[j]) : sgn(a[j].r ?? 0)) });
  const t3 = text(g, '予測なしで渡すと', lx, yW, sans(13, 700), COL.ink),
    t4 = text(g, String(raw), lx + t3 + 12, yW, mono(16, 700), COL.ink2);
  tile(g, 'same', '0', lx + t3 + t4 + 34, yW - 8, 15, 16);
  text(g, '前の値と同じ桁', lx + t3 + t4 + 55, yW, sans(12), COL.ink2);
  flow(g, a.flatMap(rawBits), lx, yW + 14, f, { seen: raw, sel: done ? undefined : got === ends[i] ? i : -1, under: true, name: (j) => num(V[j]) });
}
const ck = new StepClock({
  frame(dt) {
    p += dt / (pos % PH === 3 ? 2.4 : pos % PH === 4 ? 1.8 : 1.4);
    if (p >= 1) {
      p = 0;
      pos++;
      if (pos >= TOTAL) {
        pos = TOTAL;
        ck.set(false);
      }
      bar.sync();
    }
    ck.dirty = true;
  },
  draw,
});
const bar = bindStepTransport(ck, {
  total: () => TOTAL,
  pos: () => pos,
  rate: () => 0.62,
  unit: '段',
  seek(q) {
    pos = clamp(Math.round(q), 0, TOTAL);
    p = 1;
    if (pos === 0) p = 0;
    bar.sync();
    ck.paint();
  },
  next() {
    /* 次の段まで動かして止める */
    ck.set(false);
    if (p < 1 && pos < TOTAL && !(pos === 0 && p === 0)) p = 1;
    else if (pos < TOTAL && !(pos === 0 && p === 0)) pos++;
    p = 1;
    bar.sync();
    ck.paint();
  },
  beforePlay() {
    if (pos >= TOTAL) {
      pos = 0;
      p = 0;
    } else if (p >= 1) {
      p = 0;
      pos = Math.min(TOTAL, pos + 1);
    }
  },
});
bar.sync();
const at = (e: PointerEvent): [number, number] => {
  const r = cv.getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
};
const hit = (x: number, y: number) => (x > geo.x0 && x < geo.x0 + geo.w && y > geo.y0 - 10 && y < geo.y0 + geo.gh + 10 ? clamp(Math.floor((x - geo.x0) / geo.cw), 0, N - 1) : -1);
cv.addEventListener('pointerdown', (e) => {
  drag = hit(...at(e));
  if (drag < 0) return;
  cv.setPointerCapture(e.pointerId);
  ck.set(false);
});
cv.addEventListener('pointermove', (e) => {
  const [x, y] = at(e);
  cv.style.cursor = hit(x, y) >= 0 ? 'ns-resize' : 'default';
  if (drag < 0) return;
  V[drag] = Math.round(clamp(HI - ((y - geo.y0) / geo.gh) * (HI - LO), 30, 62));
  /* 動かした点を渡す所を見せる */
  if (drag >= 2) pos = (drag - 2) * PH + 1;
  p = 1;
  bar.sync();
  ck.paint();
});
for (const n of ['pointerup', 'pointercancel']) cv.addEventListener(n, () => { drag = -1; });
new ResizeObserver(() => ck.paint()).observe(cv);
if (RM.matches) {
  p = 1;
  ck.paint();
} else ck.set(true);

/* 本物の音: 1 ブロックを 1 つの荷物にして、書く側から読む側へ渡す */
new Real(
  (v) => {
    const { g, W, H, r, u } = v,
      wide = W >= 700,
      L = 8,
      w = W - 16,
      y1 = H - (wide ? 156 : 242),
      h2 = 30,
      yb = 104,
      ye = y1 - 86,
      n = r.enc.frames.length;
    wave(g, v.ex, L, w, 50, h2 - 2, v.peak, COL.ch2);
    r.enc.frames.forEach((_, i) => {
      const cw = w / n,
        x = L + i * cw,
        hh = ye - yb,
        gone = clamp((u * n - i) * 1.2),
        y = yb + hh * (1 - Math.min(1, v.bits[i] / 16));
      g.strokeStyle = alphaOf(COL.ink3, 0.55);
      g.lineWidth = 1;
      g.strokeRect(x + 1, yb, cw - 2, hh);
      g.fillStyle = i === v.sel ? COL.ch1 : alphaOf(COL.ch1, gone >= 1 ? 0.75 : 0.25);
      g.fillRect(x + 1, y, cw - 2, yb + hh - y);
    });
    line(g, [[L, ye + 54], [L + w, ye + 54]], alphaOf(COL.ink3, 0.5), 1);
    wave(g, v.ex, L, w, ye + 54, h2 - 2, v.peak, COL.ch2, 0, u);
    detail(v, L, w, 20, y1, H);
    g.fillStyle = COL.accent;
    g.fillRect(L + u * w - 1, 20, 2, y1 - 20);
    halo(g, '書く側', L, 12, sans(13, 700), COL.ink);
    halo(g, 'ブロックごとのビット', L, yb - 10, sans(12, 700), COL.ink2);
    halo(g, '外側の線はそのまま書く大きさ', W - L, yb - 10, sans(12), COL.ink2, 'right');
    halo(g, '読む側', L, ye + 18, sans(13, 700), COL.ink);
    halo(g, 'ビットから戻した波形', L + 52, ye + 18, sans(12), COL.ink2);
  },
  { l: 8, r: 8 },
);
