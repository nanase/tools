/** グラフ: 式の中の数を 1 つ選び、その数を変えたときの答えを描く。点を動かすと式の数も変わる */

import { Choice } from '@lib/ui/choice';
import { $ } from '@lib/ui/dom';
import { store, stored } from '@lib/ui/store';
import { type Ans, solve } from './answer';
import {
  type App,
  brief,
  dec,
  fastAt,
  type Knob,
  knobs,
  mainRow,
  nice,
  same,
  solveAt,
  type Target,
  type Tool,
  write,
} from './app';
import * as B from './big';
import { literal, type Val } from './calc';
import * as X from './exact';
import { numOf, whole1 } from './fast';
import { exactForm, html, show } from './format';
import { parse } from './parse';
import { type Row, row, unit } from './rows';
import { fromText } from './text';

type Mode = 'tab' | 'goal' | 'slope' | 'area';
/** 図の余白: 左。縦の数の長さで変わる */
let L = 46;
/** 図の高さと、右・上・下の余白 */
const H = 230,
  R = 10,
  T = 12,
  D = 24;
/** 縦の目盛りの数。長い数は 2×10⁶ の形にする */
const tick = (v: number): string => {
  const s = brief(v, 3);
  if (s.length < 7 && !s.includes('×')) return s;
  const [m, e] = v.toExponential(2).split('e');
  return `${String(Number(m)).replace('-', '−')}×10${[...String(Number(e))].map((c) => (c === '-' ? '⁻' : '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(c)])).join('')}`;
};
const exact = (s: string): Val => {
  const n = s[0] === '-',
    x = literal(n ? s.slice(1) : s);
  return { x: n ? X.neg(x) : x, b: X.toBig(n ? X.neg(x) : x, 60) };
};
const ok = (a: Ans): Val | null => (a.t === 'ok' ? a.v : null);

export function graph(app: App): Tool & { show(a: number, b: number): void } {
  const svg = $('#sci-g-plot'),
    pick = $('#sci-g-pick'),
    body = $('#sci-g-body'),
    none = $('#sci-g-none'),
    out = $('#sci-g-out'),
    goal = $<HTMLInputElement>('#sci-g-goal');
  const s0 = stored('graph') as { goal?: string; from?: number } | undefined;
  goal.value = s0?.goal ?? '';
  let from = s0?.from ?? 0,
    t: Target | null = null,
    knob: Knob | null = null,
    /** 見えている範囲 */
    win: [number, number] = [-5, 5],
    ys: [number, number] = [0, 1],
    W = 360,
    f: (x: number) => number = () => Number.NaN,
    /** 整数だけで計算できる式か */
    ints = false,
    cur = 0,
    timer = 0,
    /** 式の中にあった名前と、動かす数を自分で選んだか */
    had = new Set<string>(),
    picked = false,
    hold = false,
    /** 範囲を決め直す */
    again = false;
  const mode = new Choice<Mode>($('#sci-g-mode'), () => draw());
  const px = (x: number): number => L + ((x - win[0]) / (win[1] - win[0])) * (W - L - R),
    py = (y: number): number => H - D - ((y - ys[0]) / (ys[1] - ys[0])) * (H - T - D),
    ux = (p: number): number => win[0] + ((p - L) / (W - L - R)) * (win[1] - win[0]);
  const save = (): void => store('graph', { goal: goal.value, from });

  /** 今の値のまわりの、見やすい範囲 */
  const home = (k: Knob): [number, number] => {
    if (k.neg && Math.abs(k.v) <= 8 && (Math.abs(k.v) >= 1 || !k.v))
      return ints ? [0, 10] : Math.abs(k.v) > 4 ? [-10, 10] : [-5, 5];
    if (k.neg && Math.abs(k.v) < 1) {
      const r = nice(2 * Math.abs(k.v));
      return k.v < 0 ? [-r, 0] : [0, r];
    }
    const r = nice(Math.abs(k.v) || 5) * (Math.abs(k.v) > 0.8 * nice(Math.abs(k.v) || 5) ? 2 : 1);
    return k.v < 0 ? [-r, 0] : [0, r];
  };
  /** 決めていなければ、今の答えに近いきりのよい数にする */
  const goalText = (): string => goal.value || goal.placeholder;
  const goalVal = (): Val | null => {
    const i = fromText(goalText());
    return i && ok(solve(row(i), { deg: app.deg }));
  };

  function draw(): void {
    const was = t,
      ks = knobs(app).slice(0, 10),
      keys = ks.flatMap((q) => (q.t.t === 'name' ? [q.t.key] : [])),
      /* 式に入れたばかりの名前は、すぐに動かす数にする */
      nw = ks.find((q) => q.t.t === 'name' && !had.has(q.t.key));
    had = new Set(keys);
    if (nw) t = nw.t;
    else if (!picked) t = ks[0]?.t ?? null;
    const k = ks.find((q) => same(q.t, t)) ?? ks[0];
    none.hidden = !!k;
    body.hidden = !k;
    if (!k) {
      t = knob = null;
      picked = false;
      return;
    }
    const fresh = again || !same(k.t, was);
    again = false;
    t = k.t;
    knob = k;
    cur = k.v;
    const a = parse(mainRow(app)),
      hit = (q: { t: string; at: number; k?: string }): boolean =>
        k.t.t === 'name' ? q.t === 'k' && q.k === k.t.key : (q.t === 'num' || q.t === 'v') && q.at === k.t.id;
    ints = whole1(a, hit as never);
    if (fresh || (!hold && (cur < win[0] || cur > win[1]))) win = home(k);
    let x = 0;
    const g = fastAt(app, t, () => x);
    f = (v) => {
      x = v;
      return g();
    };
    /* 階乗のように急に増える式は、今の値のすぐ先までにする */
    if (fresh && ints && f(cur) && Math.abs(f(win[1])) > 200 * Math.abs(f(cur))) win = [win[0], cur + 2];
    pick.innerHTML = ks
      .map((q, n) => `<button type="button" class="chip" data-n="${n}" aria-pressed="${q === k}">${q.h}</button>`)
      .join('');
    W = svg.clientWidth || W;
    const y0 = f(cur);
    if (!hold && Number.isFinite(y0))
      goal.placeholder = y0
        ? dec(
            Math.round(y0 / 10 ** Math.floor(Math.log10(Math.abs(y0)))) * 10 ** Math.floor(Math.log10(Math.abs(y0))),
            10 ** Math.floor(Math.log10(Math.abs(y0))),
          )
        : '0';
    paint();
    clearTimeout(timer);
    timer = window.setTimeout(detail, hold ? 30 : 60);
  }
  function samples(): [number, number][] {
    if (ints) {
      const a = Math.ceil(win[0]),
        n = Math.min(300, Math.floor(win[1]) - a + 1),
        by = Math.max(1, Math.ceil((Math.floor(win[1]) - a + 1) / 300));
      return Array.from({ length: Math.max(0, n) }, (_, i) => [a + i * by, f(a + i * by)]);
    }
    const N = Math.max(160, Math.round(W * 0.9));
    return Array.from({ length: N + 1 }, (_, i) => {
      const v = win[0] + ((win[1] - win[0]) * i) / N;
      return [v, f(v)];
    });
  }
  function range(p: readonly [number, number][]): void {
    const q = p
      .map((c) => c[1])
      .filter(Number.isFinite)
      .sort((a, b) => a - b);
    if (!q.length) {
      ys = [-1, 1];
      return;
    }
    let lo = q[0],
      hi = q[q.length - 1];
    /* 一部だけが極端に大きい線は、大半が見える高さに切る */
    const a = q[Math.floor(q.length * 0.06)],
      b = q[Math.floor(q.length * 0.94)];
    if (hi - lo > 8 * (b - a) && b > a) [lo, hi] = [Math.max(lo, a - (b - a)), Math.min(hi, b + (b - a))];
    const c = f(cur),
      g = mode.value === 'goal' ? goalVal() : null;
    for (const v of [
      Number.isFinite(c) && Math.abs(c) < 20 * Math.max(Math.abs(lo), Math.abs(hi), 1e-300) ? c : lo,
      g ? numOf(g) : lo,
    ])
      if (g || v === c) [lo, hi] = [Math.min(lo, v), Math.max(hi, v)];
    if (lo > 0 && (lo < 0.5 * hi || mode.value === 'area')) lo = 0;
    if (hi < 0 && (hi > 0.5 * lo || mode.value === 'area')) hi = 0;
    if (hi - lo < 1e-12 * Math.max(Math.abs(hi), Math.abs(lo)) || hi === lo) {
      const e = Math.abs(hi) || 1;
      [lo, hi] = [lo - e, hi + e];
    }
    const m = (hi - lo) * 0.06;
    ys = [lo === 0 ? 0 : lo - m, hi === 0 ? 0 : hi + m];
  }
  const ticks = (a: number, b: number, n: number): number[] => {
    const s = nice((b - a) / n),
      o: number[] = [];
    for (let i = Math.ceil(a / s - 1e-9); i * s <= b + s * 1e-9; i++) o.push(i * s);
    return o;
  };
  /** 線の道筋。計算できない所と、離れた値へ飛ぶ所で切る */
  function trace(p: readonly [number, number][]): string {
    let s = '',
      pen = false;
    const far = 3 * (ys[1] - ys[0]),
      cl = (y: number): number => Math.max(-4 * H, Math.min(5 * H, py(y)));
    p.forEach(([x, y], n) => {
      if (!Number.isFinite(y)) {
        pen = false;
        return;
      }
      const o = p[n - 1]?.[1];
      if (pen && Math.abs(y - o) > 0.35 * (ys[1] - ys[0])) {
        const m = f((x + p[n - 1][0]) / 2);
        if (!Number.isFinite(m) || Math.abs(y - o) > far || m < Math.min(o, y) - 1e-9 || m > Math.max(o, y) + 1e-9)
          pen = false;
        else {
          /* 段になって飛ぶ線は、間を狭めても差が縮まらない */
          let a = p[n - 1][0],
            b = x;
          for (let i = 0; i < 12; i++) {
            const c = (a + b) / 2;
            if (Math.abs(f(c) - f(a)) > Math.abs(f(b) - f(c))) b = c;
            else a = c;
          }
          if (Math.abs(f(b) - f(a)) > 0.5 * Math.abs(y - o)) pen = false;
        }
      }
      s += `${pen ? 'L' : 'M'}${px(x).toFixed(1)} ${cl(y).toFixed(1)}`;
      pen = true;
    });
    return s;
  }
  let extra = '';
  function paint(): void {
    if (!knob) return;
    const p = samples();
    range(p);
    /* 縦の数の長さに合わせて、左の余白を決める */
    L = Math.max(40, 14 + 6.8 * Math.max(...ticks(ys[0], ys[1], 4).map((v) => tick(v).length)));
    const y = f(cur),
      X0 = px(cur),
      Y0 = py(y),
      seen = Number.isFinite(y) && Y0 > -20 && Y0 < H + 20,
      xs = ticks(win[0], win[1], W < 420 ? 4 : 6),
      yt = ticks(ys[0], ys[1], 4);
    let s = `<defs><clipPath id="sci-g-c"><rect x="${L}" y="${T - 6}" width="${W - L - R}" height="${H - D - T + 6}"/></clipPath></defs>`;
    s += `<path class="sci-gr" d="${xs.map((x) => `M${px(x).toFixed(1)} ${T}V${H - D}`).join('')}${yt.map((v) => `M${L} ${py(v).toFixed(1)}H${W - R}`).join('')}"/>`;
    s += `<path class="sci-ax" d="${ys[0] <= 0 && ys[1] >= 0 ? `M${L} ${py(0).toFixed(1)}H${W - R}` : ''}${win[0] <= 0 && win[1] >= 0 ? `M${px(0).toFixed(1)} ${T}V${H - D}` : ''}"/>`;
    s += yt.map((v) => `<text x="${L - 6}" y="${(py(v) + 4).toFixed(1)}" text-anchor="end">${tick(v)}</text>`).join('');
    s += xs
      .map((v) => {
        /* 右の端に掛かる数は、右にそろえる */
        const b = brief(v),
          e = px(v) + b.length * 3.4 > W - 2;
        return `<text x="${(e ? W - 2 : px(v)).toFixed(1)}" y="${H - 7}" text-anchor="${e ? 'end' : 'middle'}">${b}</text>`;
      })
      .join('');
    s += `<g clip-path="url(#sci-g-c)">${mode.value === 'area' ? shade(p) : ''}`;
    s += ints
      ? p
          .filter((q) => Number.isFinite(q[1]))
          .map(
            (q) =>
              `<circle class="sci-pt" cx="${px(q[0]).toFixed(1)}" cy="${py(q[1]).toFixed(1)}" r="${p.length > 60 ? 1.6 : 3}"/>`,
          )
          .join('')
      : `<path class="sci-cv" d="${trace(p)}"/>`;
    s += `${extra}</g>`;
    if (mode.value === 'goal') {
      const g = goalVal();
      if (g) s += `<path class="sci-gl" d="M${L} ${py(numOf(g)).toFixed(1)}H${W - R}"/>`;
    }
    s += `<path class="sci-cu" d="M${X0.toFixed(1)} ${T}V${H - D}"/>`;
    if (mode.value === 'area' && !ints)
      s += `<g class="sci-hd2" data-from><path class="sci-cu" d="M${px(from).toFixed(1)} ${T}V${H - D}"/><rect x="${(px(from) - 5).toFixed(1)}" y="${H - D - 9}" width="10" height="18" rx="3"/></g>`;
    if (seen) s += `<circle class="sci-dot" cx="${X0.toFixed(1)}" cy="${Y0.toFixed(1)}" r="7"/>`;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = s;
    svg.setAttribute('aria-valuenow', String(cur));
    svg.setAttribute('aria-valuetext', `${dec(cur, 1e-6)} のとき ${brief(y, 6)}`);
  }
  const shade = (p: readonly [number, number][]): string => {
    if (ints) return '';
    const [a, b] = [Math.min(from, cur), Math.max(from, cur)],
      z = py(Math.max(ys[0], Math.min(ys[1], 0))),
      q = [
        [a, f(a)] as [number, number],
        ...p.filter((c) => c[0] > a && c[0] < b),
        [b, f(b)] as [number, number],
      ].filter((c) => Number.isFinite(c[1]));
    return q.length > 1
      ? `<path class="sci-ar" d="M${px(q[0][0]).toFixed(1)} ${z}${q.map((c) => `L${px(c[0]).toFixed(1)} ${Math.max(-H, Math.min(2 * H, py(c[1]))).toFixed(1)}`).join('')}L${px(q[q.length - 1][0]).toFixed(1)} ${z}Z"/>`
      : '';
  };

  /* ---------- 読み取り ---------- */
  const digitsOf = (): number => Math.min(10, app.fmt.digits);
  const sign = (v: Val, n: number): string =>
    show(v, n, app.fmt.mode).eq || !B.cmp(B.round(v.b, n), B.round(v.b, 18)) ? '' : '<i>≒</i>';
  const num = (v: Val, n = digitsOf()): string => html(show(v, n, app.fmt.mode));
  function detail(): void {
    if (!knob || !t) return;
    const m = mode.value;
    $('#sci-g-goalrow').hidden = m !== 'goal';
    extra = '';
    if (m === 'tab') table();
    else if (m === 'goal') solveGoal();
    else if (m === 'slope') slope();
    else area();
    paint();
  }
  function table(): void {
    const k = knob as Knob,
      s = Math.max(nice((win[1] - win[0]) / 10), ints ? 1 : 0),
      xs: string[] = [];
    for (let i = Math.ceil(win[0] / s - 1e-9); i * s <= win[1] + s * 1e-9; i++) xs.push(dec(i * s, s));
    const me = dec(cur, s * 1e-6);
    out.innerHTML = `<div class="sci-g-tab"><table><thead><tr><th>${k.t.t === 'name' ? k.h : '<span class="sci-g-th">変える数</span>'}</th><th>答え</th></tr></thead><tbody>${xs
      .map((x) => {
        const v = ok(solveAt(app, k.t, exact(x)));
        return `<tr data-x="${x}"${x === me ? ' class="on"' : ''}><td>${html(show(exact(x), 12, 'std'))}</td><td>${v ? num(v, Math.min(9, digitsOf())) : '<small>計算できない</small>'}</td></tr>`;
      })
      .join('')}</tbody></table></div>`;
  }
  /** 答えが g になる所を、範囲 [a, b] から探す */
  function roots(g: number, a: number, b: number): number[] {
    const N = 1200,
      h = (x: number): number => f(x) - g,
      o: number[] = [];
    const add = (x: number): void => {
      if (!o.some((q) => Math.abs(q - x) < (b - a) * 1e-7)) o.push(x);
    };
    if (ints) {
      for (let x = Math.ceil(a); x <= Math.min(b, a + 4000) && o.length < 12; x++)
        if (Math.abs(h(x)) <= 1e-12 * Math.max(1, Math.abs(g))) o.push(x);
      return o;
    }
    let p = a,
      q = h(a),
      w = Number.NaN;
    if (q === 0) add(a);
    for (let i = 1; i <= N && o.length < 12; i++) {
      const x = a + ((b - a) * i) / N,
        y = h(x);
      if (y === 0) add(x);
      else if (q * y < 0) {
        let [l, r, u] = [p, x, q];
        for (let n = 0; n < 80 && l !== r; n++) {
          const c = (l + r) / 2,
            z = h(c);
          if (u * z <= 0) r = c;
          else [l, u] = [c, z];
        }
        /* 符号が替わっても、値が 0 に近づかない所は答えではない */
        if (Math.min(Math.abs(h(l)), Math.abs(h(r))) < 1e-5 * Math.min(Math.abs(q), Math.abs(y)) + 1e-300)
          add((l + r) / 2);
      } else if (Number.isFinite(w) && Math.abs(q) < Math.abs(w) && Math.abs(q) < Math.abs(y) && q * w > 0) {
        /* 触れるだけで替わらない所 */
        let [l, r] = [p - (b - a) / N, x];
        for (let n = 0; n < 90; n++) {
          const c = l + (r - l) / 3,
            d = r - (r - l) / 3;
          if (Math.abs(h(c)) < Math.abs(h(d))) r = d;
          else l = c;
        }
        if (Math.abs(h((l + r) / 2)) < 1e-9 * Math.max(Math.abs(w), Math.abs(y))) add((l + r) / 2);
      }
      [w, p, q] = [q, x, y];
    }
    return o;
  }
  /** 倍精度で見つけた答えを、桁数を増やして詰める。きりのよい数で確かめられれば、その数にする */
  function polish(x: number, g: Val): { v: Val; eq: boolean } {
    const k = knob as Knob,
      at = (v: Val): B.Big | null => {
        const a = ok(solveAt(app, k.t, v));
        return a && B.sub(a.b, g.b, 60);
      },
      hit = (v: Val): boolean => {
        const a = ok(solveAt(app, k.t, v));
        return !!a?.x && !!g.x && X.same(a.x, g.x);
      };
    for (let d = 1n; d <= 12n; d++) {
      const n = Math.round(x * Number(d));
      if (Math.abs(n) < 1e15 && Math.abs(x * Number(d) - n) < 1e-7 * Math.max(1, Math.abs(n))) {
        const e = X.rat(BigInt(n), d),
          v = { x: e, b: X.toBig(e, 60) };
        if (hit(v)) return { v, eq: true };
      }
    }
    /* 根号や π を使って書ける答え */
    for (const p of [X.PI, null])
      for (let d = 1n; d <= 12n; d++) {
        const w = (p ? x / Math.PI : x * x) * Number(d),
          n = BigInt(Math.abs(w) < 1e15 ? Math.round(w) : 0);
        if (!n || Math.abs(w - Number(n)) > 1e-8 * Math.abs(w)) continue;
        const e = p ? X.mul(X.rat(n, d), p) : X.sqrt(X.rat(n, d)),
          q = e && !p && x < 0 ? X.neg(e) : e,
          v = q && { x: q, b: X.toBig(q, 60) };
        if (v && hit(v)) return { v, eq: true };
      }
    const r = exact(dec(x, 10 ** (Math.floor(Math.log10(Math.abs(x) || 1)) - 9)));
    if (hit(r)) return { v: r, eq: true };
    const big = (v: number): B.Big => {
      const [m, e] = v.toExponential(16).split('e'),
        [i, q] = m.replace('-', '').split('.');
      return B.big(BigInt(i + q) * (v < 0 ? -1n : 1n), Number(e) - q.length);
    };
    let a = big(x),
      b = big(x + (Math.abs(x) || 1) * 1e-9),
      fa = at({ x: null, b: a }),
      fb = at({ x: null, b });
    for (let n = 0; n < 8 && fa && fb && !B.isZero(fa); n++) {
      const d = B.sub(fb, fa, 60);
      if (B.isZero(d)) break;
      const c = B.sub(a, B.div(B.mul(fa, B.sub(b, a, 60), 60), d, 60), 50),
        fc = at({ x: null, b: c });
      if (!fc || Math.abs(Number(`${c.m}e${c.e}`) - x) > 1e-6 * (Math.abs(x) || 1)) break;
      if (B.cmp(B.absB(fc), B.absB(fa)) >= 0) break;
      [b, fb, a, fa] = [a, fa, c, fc];
    }
    return { v: { x: null, b: a }, eq: false };
  }
  let found: Val[] = [];
  function solveGoal(): void {
    const g = goalVal(),
      k = knob as Knob;
    goal.setAttribute('aria-invalid', String(!g));
    found = [];
    if (!g) {
      out.innerHTML = '<p class="sci-msg">目標にする答えを入力してください。</p>';
      return;
    }
    const G = numOf(g),
      lo = k.neg ? Number.NEGATIVE_INFINITY : 0;
    let r = roots(G, Math.max(lo, win[0]), win[1]),
      wide = false;
    for (let m = 4; !r.length && m <= 4096; m *= 8) {
      const c = Math.max(Math.abs(win[0]), Math.abs(win[1])) * m;
      r = roots(G, k.neg ? -c : 0, c);
      wide = true;
    }
    const q = r.map((x) => polish(x, g));
    found = q.map((z) => z.v);
    extra = wide
      ? ''
      : r.map((x) => `<circle class="sci-rt" cx="${px(x).toFixed(1)}" cy="${py(G).toFixed(1)}" r="5"/>`).join('');
    out.innerHTML = r.length
      ? `<p class="sci-msg">${wide ? 'グラフの表示範囲の外で見つかりました。' : ''}押すと、${k.t.t === 'item' ? `式の ${k.h} が` : `${k.h} が`}この値に替わります。</p><div class="sci-g-roots">${q.map((z, n) => `<button type="button" class="tg" data-root="${n}">${k.h} ${k.t.t === 'item' ? '→' : z.eq ? '=' : '≒'} <b>${(z.eq && exactForm(z.v)) || num(z.v)}</b></button>`).join('')}</div>`
      : `<p class="sci-msg">答えが ${num(g)} になる値は見つかりませんでした。</p>`;
  }
  function slope(): void {
    if (ints) {
      out.innerHTML = '<p class="sci-msg">整数だけを使う計算のため、傾きは求められません。</p>';
      return;
    }
    const k = knob as Knob,
      x = B.round(exact(dec(cur, 10 ** (Math.floor(Math.log10(Math.abs(cur) || 1)) - 14))).b, 30),
      e = Math.min(0, B.isZero(x) ? 0 : B.lead(x)) - 12,
      h = B.big(1n, e),
      at = (b: B.Big): B.Big | null =>
        ok(solveAt(app, k.t, { x: X.rat(b.m * B.p10(Math.max(0, b.e)), B.p10(Math.max(0, -b.e))), b }))?.b ?? null,
      a = at(B.sub(x, h, 60)),
      m = at(x),
      b = at(B.add(x, h, 60));
    if (!a || !b || !m) {
      out.innerHTML = '<p class="sci-msg">この点の傾きは計算できません。</p>';
      return;
    }
    const l = B.div(B.sub(m, a, 60), h, 40),
      r = B.div(B.sub(b, m, 60), h, 40),
      s = B.div(B.sub(b, a, 60), B.mul(B.big(2n), h, 60), 40),
      n = (v: B.Big): number => Number(`${v.m}e${v.e}`),
      /* 図の縦横の比から見た、傾きの大きさの目安。山や谷の頂上では、左右の傾きの差がこれに比べてごく小さい */
      unit = (ys[1] - ys[0]) / (win[1] - win[0]);
    if (Math.abs(n(l) - n(r)) > Math.max(1e-5 * Math.max(Math.abs(n(l)), Math.abs(n(r))), 1e-8 * unit)) {
      out.innerHTML = '<p class="sci-msg">グラフがこの点で折れているため、傾きは求められません。</p>';
      return;
    }
    const v = { x: null, b: Math.abs(n(s)) < 1e-10 * unit ? B.ZERO : B.round(s, 20) },
      y = f(cur),
      d = win[1] - win[0];
    extra = `<path class="sci-tn" d="M${px(cur - d).toFixed(1)} ${py(y - n(s) * d).toFixed(1)}L${px(cur + d).toFixed(1)} ${py(y + n(s) * d).toFixed(1)}"/>`;
    out.innerHTML = `<p class="sci-g-read"><span>傾き</span><b class="sci-ref sci-drag" data-new data-ref="${app.reg('slope', v)}">${sign(v, digitsOf())}${num(v)}</b></p>`;
  }
  /** 区間 [a, b] の面積。半分に分けた結果と比べ、差が小さくなるまで分ける */
  function area(): void {
    if (ints) {
      out.innerHTML = '<p class="sci-msg">整数だけを使う計算のため、面積は求められません。</p>';
      return;
    }
    const [a, b] = [Math.min(from, cur), Math.max(from, cur)];
    let left = 20000,
      bad = false;
    const gx = [0.1488743389816312, 0.4333953941292472, 0.6794095682990244, 0.8650633666889845, 0.9739065285171717],
      gw = [0.2955242247147529, 0.2692667193099963, 0.2190863625159821, 0.1494513491505806, 0.0666713443086881],
      gauss = (l: number, r: number): number => {
        const c = (l + r) / 2,
          h = (r - l) / 2;
        let s = 0;
        for (let i = 0; i < 5; i++) s += gw[i] * (f(c - h * gx[i]) + f(c + h * gx[i]));
        left -= 10;
        return s * h;
      },
      go = (l: number, r: number, s: number, tol: number, n: number): number => {
        const c = (l + r) / 2,
          p = gauss(l, c),
          q = gauss(c, r);
        if (!Number.isFinite(p + q)) {
          bad = true;
          return 0;
        }
        if (Math.abs(p + q - s) <= tol) return p + q;
        if (n > 40 || left < 0) {
          bad = true;
          return p + q;
        }
        return go(l, c, p, tol / 2, n + 1) + go(c, r, q, tol / 2, n + 1);
      };
    const s0 = a === b ? 0 : gauss(a, b),
      rough =
        samples()
          .filter((q) => q[0] >= a && q[0] <= b && Number.isFinite(q[1]))
          .reduce((m, q) => Math.max(m, Math.abs(q[1])), 0) *
        (b - a),
      s = a === b ? 0 : go(a, b, s0, 1e-12 * Math.max(rough, 1e-300), 0) * (cur < from ? -1 : 1);
    if (bad || !Number.isFinite(s0)) {
      out.innerHTML = '<p class="sci-msg">この範囲には計算できない値が含まれています。</p>';
      return;
    }
    const v = exact(dec(+s.toPrecision(10), 10 ** (Math.floor(Math.log10(Math.abs(s) || 1)) - 10)) || '0');
    out.innerHTML = `<p class="sci-g-read"><span>${brief(from, 6)} から ${brief(cur, 6)} までの面積</span><b class="sci-ref sci-drag" data-new data-ref="${app.reg('area', { x: null, b: v.b })}">${sign(v, 9)}${num(v, 9)}</b></p>`;
  }

  /* ---------- 操作 ---------- */
  const step = (): number => (ints ? 1 : nice((win[1] - win[0]) / 400));
  const move = (x: number): void => {
    if (!t || !knob) return;
    const lo = knob.neg ? win[0] : Math.max(0, win[0]),
      s = step(),
      v = dec(Math.round(Math.max(lo, Math.min(win[1], x)) / s) * s, s);
    if (Number(v) !== cur) write(app, t, v);
  };
  const zoom = (k: number, c = (win[0] + win[1]) / 2): void => {
    const w = (win[1] - win[0]) * k;
    if (w < 1e-9 * Math.max(1e-3, Math.abs(c)) || w > 1e15) return;
    win = [c - (c - win[0]) * k, c + (win[1] - c) * k];
    clampWin();
    hold = true;
    draw();
    hold = false;
  };
  const clampWin = (): void => {
    if (knob && !knob.neg && win[0] < 0) win = [0, win[1] - win[0]];
  };
  const at = new Map<number, number>();
  let drag: { k: 'dot' | 'from' | 'pan'; x: number; w: [number, number]; moved: boolean } | null = null,
    pinch = 0;
  const local = (e: PointerEvent): number =>
    ((e.clientX - svg.getBoundingClientRect().left) / svg.getBoundingClientRect().width) * W;
  svg.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    e.stopPropagation();
    const p = local(e);
    at.set(e.pointerId, p);
    svg.setPointerCapture(e.pointerId);
    if (at.size === 2) {
      const q = [...at.values()];
      pinch = Math.abs(q[0] - q[1]);
      drag = null;
      return;
    }
    const k =
      mode.value === 'area' && Math.abs(p - px(from)) < 16 && Math.abs(p - px(cur)) > Math.abs(p - px(from))
        ? 'from'
        : Math.abs(p - px(cur)) < 22
          ? 'dot'
          : 'pan';
    if (k === 'dot') app.keep();
    drag = { k, x: p, w: win, moved: false };
  });
  svg.addEventListener('pointermove', (e) => {
    if (!at.has(e.pointerId)) {
      const p = local(e);
      svg.style.cursor =
        Math.abs(p - px(cur)) < 22 || (mode.value === 'area' && Math.abs(p - px(from)) < 16) ? 'ew-resize' : 'grab';
      return;
    }
    const p = local(e);
    at.set(e.pointerId, p);
    if (at.size === 2) {
      const q = [...at.values()],
        d = Math.max(8, Math.abs(q[0] - q[1]));
      zoom(pinch / d, ux((q[0] + q[1]) / 2));
      pinch = d;
      return;
    }
    if (!drag) return;
    if (Math.abs(p - drag.x) > 4) drag.moved = true;
    if (!drag.moved) return;
    hold = true;
    app.desk.still = true;
    if (drag.k === 'dot') move(ux(p));
    else if (drag.k === 'from') {
      const s = step();
      from = Number(dec(Math.round(Math.max(win[0], Math.min(win[1], ux(p))) / s) * s, s));
      save();
      draw();
    } else {
      const d = ((p - drag.x) / (W - L - R)) * (drag.w[1] - drag.w[0]);
      win = [drag.w[0] - d, drag.w[1] - d];
      clampWin();
      draw();
    }
    app.desk.still = false;
    hold = false;
  });
  const up = (e: PointerEvent): void => {
    if (!at.delete(e.pointerId)) return;
    if (drag?.k === 'pan' && !drag.moved && e.type === 'pointerup') {
      app.keep();
      move(ux(local(e)));
    }
    drag = null;
  };
  svg.addEventListener('pointerup', up);
  svg.addEventListener('pointercancel', up);
  svg.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoom(
        Math.exp(e.deltaY / 200),
        ux(((e.clientX - svg.getBoundingClientRect().left) / svg.getBoundingClientRect().width) * W),
      );
    },
    { passive: false },
  );
  svg.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
    if (!d) return;
    e.preventDefault();
    if (!e.repeat) app.keep();
    move(cur + d * step() * (e.shiftKey ? 1 : 4));
  });
  pick.addEventListener('click', (e) => {
    const n = (e.target as Element).closest<HTMLElement>('[data-n]')?.dataset.n;
    if (n === undefined) return;
    t = knobs(app)[Number(n)].t;
    picked = true;
    again = true;
    draw();
    place();
  });
  for (const [id, k] of [
    ['#sci-g-in', 0.5],
    ['#sci-g-wide', 2],
  ] as const)
    $(id).addEventListener('click', () => zoom(k, cur >= win[0] && cur <= win[1] ? cur : undefined));
  $('#sci-g-home').addEventListener('click', () => {
    if (!knob) return;
    win = home(knob);
    draw();
  });
  goal.addEventListener('input', () => {
    save();
    draw();
  });
  out.addEventListener('click', (e) => {
    const q = (e.target as Element).closest<HTMLElement>('[data-root],[data-x]');
    if (!q || !t) return;
    app.keep();
    if (q.dataset.x !== undefined) write(app, t, q.dataset.x);
    else {
      const v = found[Number(q.dataset.root)],
        s = show(v, 15, 'std');
      write(app, t, s.eq && s.e === null ? s.s.replaceAll(',', '').replace('−', '-') : v);
    }
  });
  new ResizeObserver(() => {
    if (svg.clientWidth && svg.clientWidth !== W) draw();
  }).observe(svg);
  /** 動かす数に、式の中で印を付ける */
  function place(): void {
    if (!t || body.hidden) return;
    for (const q of document.querySelectorAll('#sci-line .sci-knob')) q.classList.remove('sci-knob');
    const el = $('#sci-line'),
      r = mainRow(app),
      go = (q: Row): number[] =>
        q.i.flatMap((x, n) => {
          if (x.t === 'fn') return x.a.flatMap(go);
          if (t?.t === 'name') return x.t === 'k' && x.k === t.key ? [x.id] : [];
          return x.id === t?.id ? q.i.slice(...unit(q.i, n)).map((c) => c.id) : [];
        });
    for (const id of go(r)) el.querySelector(`[data-i="${id}"]`)?.classList.add('sci-knob');
  }
  return {
    draw,
    place,
    /** 見る範囲を決めて描き直す */
    show(a: number, b: number): void {
      win = [a, b];
      draw();
    },
  };
}
