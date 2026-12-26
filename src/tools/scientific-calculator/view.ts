/** 式の表示。部品は data-i、列は data-r に id を持つ。どの部品も上下の中心をそろえ、分数の線や根号の高さを合わせる */

import type { Val } from './calc';
import { constOf } from './consts';
import { closed, missing } from './edit';
import { html, show } from './format';
import { type Fn, type Item, isPost, type Row, unit } from './rows';

/** 上から 8 桁に切り詰める。「…」を付けて書くので、丸めない */
const cut = (v: Val): Val => {
  const n = `${v.b.m < 0n ? -v.b.m : v.b.m}`.length - 8;
  return n > 0 ? { x: null, b: { m: v.b.m / 10n ** BigInt(n), e: v.b.e + n } } : v;
};
interface Look {
  /** 押せる式にする。なければ見るだけの式 */
  live?: boolean;
  /** 文字と前の答えの表示 */
  label?: (k: string) => string | undefined;
}
const PAR = (d: 0 | 1): string =>
  `<svg class="sci-pr" viewBox="0 0 10 40" preserveAspectRatio="none" aria-hidden="true"><path d="${d ? 'M2.5 1.5C9.5 10 9.5 30 2.5 38.5' : 'M7.5 1.5C0.5 10 0.5 30 7.5 38.5'}"/></svg>`;
const RAD =
  '<svg class="sci-rd" viewBox="0 0 14 40" preserveAspectRatio="none" aria-hidden="true"><path d="M1 24l3-2 4 16L13.4 1"/></svg>';
const FACE: Partial<Record<Fn, string>> = {
  asin: 'sin<sup>−1</sup>',
  acos: 'cos<sup>−1</sup>',
  atan: 'tan<sup>−1</sup>',
  asinh: 'sinh<sup>−1</sup>',
  acosh: 'cosh<sup>−1</sup>',
  atanh: 'tanh<sup>−1</sup>',
  log: 'log<sub>10</sub>',
};
const OP = { '+': '+', '-': '−', '*': '×' } as const;

/** 省いた掛け算を × で補って見せるか。数が並ぶときと、帯分数に見えるとき */
function dot(p: Item, q: Item): boolean {
  if (q.t === 'd') return p.t !== 'd';
  if (p.t === 'v' || q.t === 'v') return true;
  const f = p.t === 'fn' && p.f === 'frac',
    g = q.t === 'fn' && q.f === 'frac';
  return (g && p.t !== 'op') || (f && q.t === 'k') || (q.t === 'fn' && (q.f === 'npr' || q.f === 'ncr'));
}

export function rowHtml(r: Row, o: Look = {}): string {
  const live = o.live,
    hole = (id: number, n: number): string => `<span class="sci-h"${live ? ` data-h="${id}:${n}"` : ''}></span>`,
    sub = (x: Row): string => rowHtml(x, o),
    at = (x: Item, h: string, c = ''): string =>
      `<span class="sci-u${c}"${live ? ` data-i="${x.id}"` : ''}>${h}</span>`,
    par = (h: string): string => PAR(0) + h + PAR(1);
  function body(x: Item): string {
    switch (x.t) {
      case 'd':
        return at(x, x.c);
      case 'op':
        return at(x, OP[x.c], ' sci-op');
      case 'fact':
        return at(x, '!', ' sci-f');
      case 'k':
        return at(x, o.label?.(x.k) ?? constOf(x.k)?.h ?? x.k, ' sci-k');
      case 'v':
        return at(x, html(show(cut(x.v), 8, 'std')) + (show(x.v, 8, 'std').eq ? '' : '<small>…</small>'), ' sci-v');
      case 'fn': {
        const [a, b] = x.a;
        switch (x.f) {
          case 'frac':
            return at(
              x,
              `<span class="sci-n">${sub(a)}</span><span class="sci-l"></span><span class="sci-d">${sub(b)}</span>`,
              ' sci-fr',
            );
          case 'sqrt':
            return at(x, `${RAD}<span class="sci-bar">${sub(a)}</span>`, ' sci-sq');
          case 'root':
            return at(
              x,
              `<span class="sci-ix">${sub(a)}</span>${RAD}<span class="sci-bar">${sub(b)}</span>`,
              ' sci-sq',
            );
          case 'sup':
            return at(x, sub(a), ' sci-sup');
          case 'par':
            return at(x, par(sub(a)));
          case 'abs':
            return at(x, `<span class="sci-ab"></span>${sub(a)}<span class="sci-ab"></span>`);
          case 'mod':
            return at(x, par(`${sub(a)}<span class="sci-nm sci-sp">mod</span>${sub(b)}`));
          case 'npr':
          case 'ncr':
            return at(
              x,
              `<span class="sci-low">${sub(a)}</span><span class="sci-nm">${x.f === 'npr' ? 'P' : 'C'}</span><span class="sci-low">${sub(b)}</span>`,
            );
          case 'logb':
            return at(x, `<span class="sci-nm">log</span><span class="sci-low">${sub(a)}</span>${par(sub(b))}`);
          case 'gcd':
          case 'lcm':
            return at(x, `<span class="sci-nm">${x.f}</span>${par(`${sub(a)}<span class="sci-cm">,</span>${sub(b)}`)}`);
          default:
            return at(x, `<span class="sci-nm">${FACE[x.f] ?? x.f}</span>${par(sub(a))}`);
        }
      }
    }
  }
  const q = r.i;
  let s = '';
  for (let n = 0; n < q.length; ) {
    const x = q[n];
    if (n && !isPost(x) && q[n - 1].t !== 'op' && x.t !== 'op' && dot(q[n - 1], x))
      s += '<span class="sci-im">×</span>';
    if (missing(q, n)) {
      s += isPost(x) ? '' : hole(r.id, n);
    }
    /* 土台と、その後ろに付く記号をまとめて組む */
    let g = '',
      e = n;
    if (isPost(x)) g = hole(r.id, n);
    else {
      const [, b] = unit(q, n);
      if (x.t === 'd') {
        /* 整数の部分を 3 けたごとに少し離す */
        const ds = q.slice(n, b),
          p = ds.findIndex((c) => c.t === 'd' && c.c === '.'),
          len = p < 0 ? ds.length : p;
        g = ds
          .map((c, i) => {
            const h = body(c);
            return i && i < len && len > 4 && (len - i) % 3 === 0 ? h.replace('sci-u', 'sci-u sci-g3') : h;
          })
          .join('');
        g = `<span class="sci-num">${g}</span>`;
      } else g = body(x);
      e = b;
    }
    let open = !isPost(x) && !closed(q[e - 1]);
    while (isPost(q[e])) {
      if (open) g = par(g);
      g = `<span class="sci-g"><span class="sci-gb">${g}</span>${body(q[e])}</span>`;
      open = true;
      e++;
    }
    s += g;
    n = e;
  }
  if (missing(q, q.length)) s += hole(r.id, q.length);
  return `<span class="sci-r"${live ? ` data-r="${r.id}"` : ''}>${s}</span>`;
}
/** 見るだけの式 */
export const math = (r: Row, label?: Look['label']): string => `<span class="sci-m">${rowHtml(r, { label })}</span>`;

/* ---------- 位置を測る ---------- */
interface Spot {
  x: number;
  /** 中心の高さ */
  y: number;
  h: number;
  /** 空きの上なら、その大きさ */
  box: DOMRect | null;
}
const q1 = (el: HTMLElement, a: string, v: string | number): HTMLElement | null =>
  el.querySelector<HTMLElement>(`[data-${a}="${v}"]`);
/** 列 r の番号 n の位置 */
export function spot(el: HTMLElement, r: Row, n: number): Spot | null {
  const R = q1(el, 'r', r.id);
  if (!R) return null;
  const c = R.getBoundingClientRect(),
    fs = Number.parseFloat(getComputedStyle(R).fontSize),
    h = fs * 1.15,
    b = q1(el, 'h', `${r.id}:${n}`)?.getBoundingClientRect() ?? null;
  if (b) return { x: b.x + b.width / 2, y: b.y + b.height / 2, h, box: b };
  const L = r.i[n - 1] && q1(el, 'i', r.i[n - 1].id)?.getBoundingClientRect(),
    X = r.i[n] && q1(el, 'i', r.i[n].id)?.getBoundingClientRect();
  /* 折り返した行では、手前の部品の行に合わせる */
  const ref = L ?? X,
    multi = c.height > 0 && getComputedStyle(R).flexWrap === 'wrap',
    y = multi && ref ? ref.y + ref.height / 2 : c.y + c.height / 2;
  if (L && X && Math.abs(L.y + L.height / 2 - (X.y + X.height / 2)) < fs * 1.2 && !isPost(r.i[n]))
    return { x: (L.right + X.x) / 2, y, h, box: null };
  if (L) return { x: L.right + 1, y, h, box: null };
  if (X) return { x: X.x - 1, y, h, box: null };
  return { x: c.x, y, h, box: null };
}
/** 範囲 [a, b) を囲む四角 */
export function box(el: HTMLElement, r: Row, a: number, b: number): DOMRect | null {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const x of r.i.slice(a, b)) {
    const c = q1(el, 'i', x.id)?.getBoundingClientRect();
    if (!c) continue;
    x0 = Math.min(x0, c.x);
    y0 = Math.min(y0, c.y);
    x1 = Math.max(x1, c.right);
    y1 = Math.max(y1, c.bottom);
  }
  return x1 > x0 ? new DOMRect(x0, y0, x1 - x0, y1 - y0) : null;
}

const LEAF = ':scope *:not(path):not(:has(>:not(path)))';
/**
 * 分数や根号の中の余白を詰める。どの部品も中心をそろえるために上下を同じ高さにしているので、
 * 片側だけが高い式では、もう片側が空く。内側の列から順に、描いた範囲の外を負の余白で消す
 */
export function trim(el: ParentNode): void {
  for (const r of [...el.querySelectorAll<HTMLElement>('.sci-r')].reverse()) {
    if (!r.querySelector('.sci-fr,.sci-sup')) continue;
    const o = r.getBoundingClientRect(),
      q = [...r.querySelectorAll(LEAF)].map((x) => x.getBoundingClientRect()).filter((c) => c.height > 0),
      em = Number.parseFloat(getComputedStyle(r).fontSize) || 1,
      a = Math.min(...q.map((c) => c.top)) - o.top,
      b = o.bottom - Math.max(...q.map((c) => c.bottom));
    if (a > 1) r.style.marginTop = `${(-a / em).toFixed(3)}em`;
    if (b > 1) r.style.marginBottom = `${(-b / em).toFixed(3)}em`;
  }
}
