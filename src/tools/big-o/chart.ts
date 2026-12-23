/** ステップの数のグラフ。縦の線を動かして n を変え、はめる前の式の線も重ねて見せる */
import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { $ } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { cssVars, onThemeChange } from '@lib/ui/theme';
import { type E, hasHole } from './expr';
import { type Area, type End, placeNames } from './names';
import { math } from './render';
import { nAt, nice, tick, topFor, type View, xOf, yOf } from './scale';
import { cur, type Item, S, select } from './state';
import { lval } from './value';

export interface Conditions {
  n: number;
  span: number;
  /** 計算の速さと制限時間の常用対数 */
  rate: number;
  limit: number;
  log: boolean;
}
const M = { l: 58, r: 92, t: 16, b: 32 };
/** 1 本の線を結ぶ点の数 */
const POINTS = 260;
/** 対数の目盛りに添える時間（秒の常用対数） */
const TIMES: readonly (readonly [number, string])[] = [
  [0, '1 秒'],
  [3.556, '1 時間'],
  [7.499, '1 年'],
  [17.64, '宇宙の年齢'],
];

export function mountChart(get: () => Conditions, setN: (n: number) => void): () => void {
  const box = $('#bo-plot'),
    cv = $<HTMLCanvasElement>('#bo-cv'),
    labs = $('#bo-labs'),
    css = cssVars();
  const v: View = { span: 0, top: 0, log: 0 };

  const target = (): { top: number; log: number } => {
    const { span, log } = get(),
      e = S.pv && !hasHole(S.pv) ? S.pv : cur().e;
    return { top: topFor(lval(e, Math.log10(span)), span, log), log: log ? 1 : 0 };
  };
  /** 軸を動かし終えたら false */
  const loop = frameLoop(
    (dt) => {
      const w = target(),
        k = RM.matches ? 1 : 1 - Math.exp(-dt * 13);
      v.top += (w.top - v.top) * k;
      v.log += (w.log - v.log) * k;
      if (Math.abs(w.top - v.top) < 0.002) v.top = w.top;
      if (Math.abs(w.log - v.log) < 0.004) v.log = w.log;
      draw();
      return v.top !== w.top || v.log !== w.log;
    },
    { maxDt: 0.05 },
  );

  function draw(): void {
    const { n, span, rate } = get(),
      W = box.clientWidth,
      H = box.clientHeight,
      g = fitContext(cv, W, H, pixelRatio(Infinity));
    if (!g || !W) return;
    v.span = span;
    const a: Area = { l: M.l, r: W - M.r, t: M.t, b: H - M.b, W },
      x = (u: number): number => a.l + u * (a.r - a.l),
      y = (u: number): number => a.b - u * (a.b - a.t),
      mono = css('--mono'),
      line = (x0: number, y0: number, x1: number, y1: number): void => {
        g.beginPath();
        g.moveTo(x0, y0);
        g.lineTo(x1, y1);
        g.stroke();
      };
    g.clearRect(0, 0, W, H);

    /* 横線と縦の目盛り */
    g.lineWidth = 1;
    g.font = `11px ${mono}`;
    const level = (L: number, t: string, alpha: number): void => {
      const u = yOf(v, L);
      if (u > 1.001 || alpha < 0.05) return;
      g.globalAlpha = alpha;
      g.strokeStyle = css(u ? '--grid' : '--grid-2');
      line(a.l, y(u), a.r, y(u));
      g.fillStyle = css('--screen-ink');
      g.textAlign = 'right';
      g.textBaseline = 'middle';
      const [b, p] = t.split('^');
      let at = a.l - 7;
      if (p) {
        /* 指数は小さく上に描く */
        g.font = `9px ${mono}`;
        g.fillText(p, at, y(u) - 4);
        at -= g.measureText(p).width + 1;
        g.font = `11px ${mono}`;
      }
      g.fillText(b, at, y(u));
    };
    level(-Infinity, v.log < 0.5 ? '0' : '1', 1);
    if (v.log < 1) {
      const s = nice(10 ** v.top / 5);
      for (let q = s; q <= 10 ** v.top * 1.001; q += s) level(Math.log10(q), tick(q), 1 - v.log);
    }
    if (v.log > 0) {
      const s = Math.max(1, Math.ceil(v.top / 7));
      for (let L = s; L <= v.top + 0.001; L += s) level(L, L < 5 ? tick(10 ** L) : `10^${L}`, v.log);
      g.globalAlpha = v.log;
      g.setLineDash([5, 4]);
      g.textAlign = 'left';
      for (const [s0, t] of TIMES) {
        const u = yOf(v, s0 + rate);
        if (u > 0.995) continue;
        g.strokeStyle = css('--ink-3');
        line(a.l, y(u), a.r, y(u));
        g.fillStyle = css('--ink-2');
        g.fillText(t, a.l + 8, y(u) - 8);
      }
      g.setLineDash([]);
    }
    /* 縦線と横の目盛り */
    const mark = (q: number, alpha: number): void => {
      if (alpha < 0.05) return;
      const p = x(xOf(v, q));
      g.globalAlpha = alpha;
      g.strokeStyle = css('--grid');
      line(p, a.b, p, a.t);
      g.fillStyle = css('--screen-ink');
      g.fillText(tick(q), p, a.b + 7);
    };
    g.textAlign = 'center';
    g.textBaseline = 'top';
    const s = nice(span / (W < 500 ? 4 : 8));
    for (let q = s; q <= span; q += s) mark(q, 1 - v.log);
    for (let q = 1; q <= span; q *= 10) mark(q, v.log);
    g.globalAlpha = 1;

    /* 式の線。図の上端へ抜けたら、抜けた所を端とする */
    const curve = (e: E, col: string, width: number, dash: boolean): readonly [number, number] => {
      let end: readonly [number, number] = [a.r, a.b],
        out = false;
      g.save();
      g.beginPath();
      g.rect(a.l, a.t, a.r - a.l + 1, H);
      g.clip();
      g.beginPath();
      for (let i = 0; i <= POINTS; i++) {
        const q = i / POINTS;
        if (xOf(v, 1) > q + 0.001) continue;
        const L = lval(e, Math.log10(nAt(v, q))),
          u = yOf(v, L);
        /* 対数の目盛りの下端は 1 なので、それより小さい所は描かない */
        if (v.log > 0.5 && L < 0) continue;
        if (!out) end = [x(q), y(Math.min(u, 1))];
        g.lineTo(x(q), y(Math.min(u, 1.6)));
        if (u > 1) out = true;
        if (u > 1.5) break;
      }
      g.lineJoin = 'round';
      if (dash) g.setLineDash([7, 5]);
      g.strokeStyle = col;
      g.lineWidth = width;
      g.stroke();
      g.restore();
      return end;
    };
    const ends: (Omit<End, 'w'> & { it: Item; e: E })[] = [],
      items = [...S.items].sort((p, q) => Number(p.id === S.sel) - Number(q.id === S.sel));
    for (const it of items) {
      const on = it.id === S.sel,
        pv = on ? S.pv : null,
        col = css(`--bo-s${it.c}`);
      let end: readonly [number, number] | null = null;
      if (!hasHole(it.e)) {
        g.globalAlpha = pv ? 0.3 : 1;
        end = curve(it.e, col, on ? 3.5 : 2, false);
        g.globalAlpha = 1;
      }
      if (pv) end = hasHole(pv) ? null : curve(pv, col, 3.5, true);
      if (end) ends.push({ id: it.id, x: end[0], y: end[1], it, e: pv ?? it.e });
    }

    /* n の線と、式ごとの点 */
    const nx = x(xOf(v, n)),
      t = `n = ${n.toLocaleString('en-US')}`;
    g.strokeStyle = g.fillStyle = css('--ink');
    g.lineWidth = 1.5;
    line(nx, a.t - 4, nx, a.b);
    g.font = `700 12px ${mono}`;
    const tw = g.measureText(t).width + 14,
      tx = Math.max(a.l, Math.min(a.r - tw, nx - tw / 2));
    g.beginPath();
    g.roundRect(tx, a.b + 3, tw, 20, 5);
    g.fill();
    g.fillStyle = css('--surface');
    g.textBaseline = 'middle';
    g.fillText(t, tx + tw / 2, a.b + 13.5);
    g.lineWidth = 2;
    g.strokeStyle = css('--screen');
    for (const { it, e } of ends) {
      const u = yOf(v, lval(e, Math.log10(n)));
      if (u > 1) continue;
      g.beginPath();
      g.arc(nx, y(u), it.id === S.sel ? 5.5 : 4.5, 0, 7);
      g.fillStyle = css(`--bo-s${it.c}`);
      g.fill();
      g.stroke();
    }
    names(ends, a, nx);
  }

  /** nx は n の縦線の位置 */
  function names(ends: readonly (Omit<End, 'w'> & { it: Item; e: E })[], a: Area, nx: number): void {
    const old = new Map([...labs.children].map((b) => [Number((b as HTMLElement).dataset.id), b as HTMLElement]));
    const els = ends.map(({ id, it, e }) => {
      let b = old.get(id);
      old.delete(id);
      if (!b) {
        b = document.createElement('button');
        (b as HTMLButtonElement).type = 'button';
        b.tabIndex = -1;
        b.dataset.id = String(id);
        labs.append(b);
      }
      const h = math(e, false);
      if (b.dataset.h !== h) b.innerHTML = b.dataset.h = h;
      b.style.setProperty('--c', `var(--bo-s${it.c})`);
      b.classList.toggle('on', id === S.sel);
      return b;
    });
    for (const b of old.values()) b.remove();
    const at = placeNames(
      ends.map((e, i) => ({ ...e, w: els[i].offsetWidth })),
      a,
      nx,
    );
    ends.forEach((e, i) => {
      const [x, y] = at.get(e.id) ?? [0, 0];
      els[i].style.transform = `translate(${x}px,${y}px) translateY(-50%)`;
    });
  }
  labs.addEventListener('click', (e) => {
    const id = Number((e.target as Element).closest<HTMLElement>('[data-id]')?.dataset.id ?? 0);
    if (id) select(id);
  });

  /* 図の上をドラッグして n を変える */
  const drag = (e: PointerEvent): void => {
    const r = box.getBoundingClientRect(),
      u = (e.clientX - r.left - M.l) / (r.width - M.l - M.r),
      q = nAt({ ...v, log: get().log ? 1 : 0 }, Math.max(0, Math.min(1, u)));
    setN(Math.min(get().span, Math.max(2, Math.round(q < 100 ? q : Number(q.toPrecision(3))))));
  };
  box.addEventListener('pointerdown', (e) => {
    if (e.button || !e.isPrimary || (e.target as Element).closest('button')) return;
    box.setPointerCapture(e.pointerId);
    drag(e);
  });
  box.addEventListener('pointermove', (e) => {
    if (box.hasPointerCapture(e.pointerId)) drag(e);
  });

  Object.assign(v, target());
  new ResizeObserver(draw).observe(box);
  onThemeChange(draw);
  document.fonts.ready.then(draw, draw);
  return () => {
    loop.resume();
  };
}
