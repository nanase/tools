/** 統計: 並べた数の平均や標準偏差を求め、式の中で使えるようにする */
import { $ } from '@lib/ui/dom';
import { store, stored } from '@lib/ui/store';
import { toast } from '@lib/ui/toast';
import { type App, brief, nice, type Tool } from './app';
import * as B from './big';
import { calc, literal, type Val } from './calc';
import type { Exact } from './exact';
import * as X from './exact';
import { html, plainText, show } from './format';
import { cst } from './rows';

/** 式の中での名前（%で始まる）・見た目・意味 */
export const STATS: readonly [string, string, string][] = [
  ['%n', '𝑛', '個数'],
  ['%sum', 'Σ𝑥', '合計'],
  ['%mean', '𝑥̄', '平均'],
  ['%med', 'Med', '中央値'],
  ['%sd', '𝜎', '標準偏差（母集団）'],
  ['%s', '𝑠', '標準偏差（標本）'],
];
const LIMIT = 2000;
/** 空白・改行・読点・カンマで区切った数を読む */
export function readData(s: string): { x: Exact[]; bad: string[] } {
  const x: Exact[] = [],
    bad: string[] = [];
  for (const w of s
    .normalize('NFKC')
    .replace(/[−–—]/g, '-')
    .split(/[\s,、;]+/)) {
    if (!w) continue;
    const m = /^([+-]?)(\d+\.?\d*|\.\d+)(e[+-]?\d{1,3})?$/i.exec(w);
    if (!m) bad.push(w);
    else {
      const v = literal(m[2] + (m[3] ?? '').toLowerCase());
      x.push(m[1] === '-' ? X.neg(v) : v);
    }
  }
  return { x: x.slice(0, LIMIT), bad };
}
const val = (x: Exact): Val => ({ x, b: X.toBig(x, 140) });
export function statsOf(x: readonly Exact[]): Map<string, Val> {
  const m = new Map<string, Val>(),
    n = BigInt(x.length);
  if (!n) return m;
  const sum = (a: readonly Exact[]): Exact => a.reduce((s, v) => X.add(s, v) as Exact, X.ZERO),
    t = sum(x),
    mean = X.mul(t, X.rat(1n, n)) as Exact,
    q = sum(
      x.map((v) => {
        const d = X.add(v, X.neg(mean)) as Exact;
        return X.mul(d, d) as Exact;
      }),
    ),
    o = x.map((v) => ({ v, b: X.toBig(v, 40) })).sort((a, b) => B.cmp(a.b, b.b)),
    h = x.length >> 1,
    root = (k: bigint): Val => {
      const v = X.mul(q, X.rat(1n, k)) as Exact;
      return calc({ t: 'fn', f: 'sqrt', a: [{ t: 'v', v: val(v), at: 0 }], at: 0 }, { deg: true });
    };
  m.set('%n', val(X.rat(n)));
  m.set('%sum', val(t));
  m.set('%mean', val(mean));
  m.set('%med', val(x.length % 2 ? o[h].v : (X.mul(X.add(o[h - 1].v, o[h].v) as Exact, X.rat(1n, 2n)) as Exact)));
  m.set('%sd', root(n));
  if (n > 1n) m.set('%s', root(n - 1n));
  return m;
}
export function stat(app: App, set: (m: Map<string, Val>) => void): Tool & { load(): void } {
  const inp = $<HTMLTextAreaElement>('#sci-s-data'),
    svg = $('#sci-s-plot'),
    el = $('#sci-s-list');
  const s = stored('data');
  if (typeof s === 'string') inp.value = s;
  let data = readData(inp.value),
    m = statsOf(data.x);
  const load = (): void => {
    data = readData(inp.value);
    m = statsOf(data.x);
    set(m);
  };
  set(m);
  const change = (): void => {
    store('data', inp.value);
    load();
    app.desk.changed();
  };
  inp.addEventListener('input', change);
  $('#sci-s-add').addEventListener('click', () => {
    if (app.ans.t !== 'ok') {
      toast('式を入力してください。');
      return;
    }
    inp.value = `${inp.value.trim()}${inp.value.trim() ? '\n' : ''}${plainText(show(app.ans.v, 15, 'std'))}`;
    inp.scrollTop = inp.scrollHeight;
    change();
  });
  $('#sci-s-eg').addEventListener('click', () => {
    inp.value = '62 71 58 80 75 66 91 69 74 68 77 85';
    change();
  });
  function draw(): void {
    $('#sci-s-eg').hidden = !!inp.value.trim();
    $('#sci-s-bad').textContent = data.bad.length ? `「${data.bad[0].slice(0, 12)}」は数値ではありません。` : '';
    el.innerHTML = STATS.map(([k, h, nm]) => {
      const v = m.get(k),
        t = v && show(v, Math.min(9, app.fmt.digits), 'std');
      app.reg(k, () => [cst(k)]);
      return `<li><button type="button" class="sci-t sci-ref" data-ref="${k}"${v ? '' : ' disabled'}>${h}</button><span>${nm}</span><b>${t ? `${t.eq ? '' : '<i>≒</i>'}${html(t)}` : '−'}</b></li>`;
    }).join('');
    plot();
  }
  function plot(): void {
    const W = svg.clientWidth || 340,
      xs = data.x.map((x) => Number(((b) => `${b.m}e${b.e}`)(X.toBig(x, 20)))),
      f = (k: string): number => {
        const v = m.get(k);
        return v ? Number(`${v.b.m}e${v.b.e}`) : Number.NaN;
      };
    svg.toggleAttribute('hidden', !xs.length);
    if (!xs.length) return;
    const lo = Math.min(...xs),
      hi = Math.max(...xs),
      e = hi > lo ? (hi - lo) * 0.06 : Math.abs(hi) * 0.1 || 1,
      a = lo - e,
      b = hi + e,
      px = (v: number): number => 10 + ((v - a) / (b - a)) * (W - 20),
      r = xs.length > 80 ? 2.2 : 4,
      up = new Map<number, number>();
    const mean = f('%mean'),
      sd = f('%sd'),
      st = nice((b - a) / 5);
    let t = '';
    for (let i = Math.ceil(a / st); i * st <= b; i++)
      t += `<path class="sci-gr" d="M${px(i * st).toFixed(1)} 6V72"/><text x="${px(i * st).toFixed(1)}" y="88" text-anchor="middle">${brief(i * st)}</text>`;
    /* 近い値は上へ積む */
    const dots = [...xs]
      .sort((p, q) => p - q)
      .map((v) => {
        const c = Math.round(px(v) / (2 * r)),
          n = up.get(c) ?? 0;
        up.set(c, n + 1);
        return [c * 2 * r, n];
      });
    const top = Math.max(...up.values()),
      g = Math.min(2 * r, 60 / top);
    svg.setAttribute('viewBox', `0 0 ${W} 92`);
    svg.innerHTML = `${t}<rect class="sci-sd1" x="${px(mean - sd).toFixed(1)}" y="6" width="${Math.max(0, px(mean + sd) - px(mean - sd)).toFixed(1)}" height="66"/>${dots.map(([x, n]) => `<circle class="sci-pt" cx="${x}" cy="${(72 - r - n * g).toFixed(1)}" r="${r - 0.4}"/>`).join('')}<path class="sci-ax" d="M6 72H${W - 6}"/><path class="sci-mn" d="M${px(mean).toFixed(1)} 6V72"/>`;
  }
  return { draw, load };
}
