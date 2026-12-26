/** 途中の値: 式の各部分の値を、その部分の下に線を引いて示す。内側の部分から順に下へ積む */
import { $ } from '@lib/ui/dom';
import { type App, mainRow, type Tool, vars } from './app';
import { CalcError, calc, type Val } from './calc';
import { html, show } from './format';
import { type Ast, hasHole, kids, parse, type Span } from './parse';
import { findRow } from './rows';
import { box, math } from './view';

interface Step {
  sp: Span;
  v: Val | null;
  /** 中の部分より下に置くための段 */
  deep: number;
  k: 'fn' | 'k' | 'op';
}
/** 一度に示す数 */
const MAX = 24;
/** 1 段の高さ */
const ROW = 27;

export function parts(app: App): Tool {
  const el = $('#sci-parts'),
    line = $('#sci-line');
  let steps: Step[] = [];
  function collect(): void {
    const r = mainRow(app),
      a = parse(r);
    steps = [];
    if (!r.i.length || hasHole(a)) return;
    const env = { deg: app.deg, vars: vars(app) },
      val = (q: Ast): Val | null => {
        try {
          return calc(q, env);
        } catch (e) {
          if (e instanceof CalcError) return null;
          throw e;
        }
      },
      /** q とその中の部分を加え、使った段の数を返す。top なら、同じ種類の計算の続きの途中 */
      go = (q: Ast, link: 'sum' | 'mul' | null): number => {
        const kind = q.t === 'add' || q.t === 'sub' ? 'sum' : q.t === 'mul' ? 'mul' : null,
          n = kids(q).map((c, i) => go(c, i === 0 ? kind : null)),
          deep = Math.max(0, ...n);
        /* 続けて足す・掛ける式は、全部まとめた 1 つだけを示す */
        if (!q.sp || (kind && kind === link)) return deep;
        if (q.t === 'num' || q.t === 'v' || (q.t === 'fn' && q.f === 'par') || (q.t === 'neg' && q.x.t === 'num'))
          return deep;
        steps.push({ sp: q.sp, v: val(q), deep, k: q.t === 'k' ? 'k' : q.t === 'fn' && q.f !== 'frac' ? 'fn' : 'op' });
        return deep + 1;
      };
    go(a, null);
    /* 式の全体の値は、答えとして出ている */
    const last = steps[steps.length - 1];
    if (last && last.sp[0] === r.id && last.sp[1] === 0 && last.sp[2] === r.i.length) steps.pop();
    steps = steps.slice(0, MAX);
  }
  const text = (s: Step): string => {
    if (!s.v) return '計算できない';
    const q = show(s.v, 6, app.fmt.mode === 'std' ? 'std' : app.fmt.mode);
    /* 式と値を並べたときは、続けて読み違えないように = も付ける */
    return `${q.eq ? (el.classList.contains('sci-flow') ? '<i>=</i>' : '') : '<i>≒</i>'}${html(q)}`;
  };
  function place(): void {
    el.classList.toggle('sci-flow', line.classList.contains('sci-wrap'));
    if (!steps.length) {
      el.innerHTML = mainRow(app).i.length
        ? '<p class="sci-msg">計算を 2 つ以上含む式を入力すると、各部分の値を表示します。</p>'
        : '';
      el.style.height = '';
      return;
    }
    const r = mainRow(app),
      tag = (s: Step, n: number, st = ''): string =>
        `<button type="button" class="sci-step-bar sci-ref sci-k-${s.k}" data-s="${n}"${s.v ? ` data-ref="${app.reg(`part${n}`, s.v)}"` : ' disabled'}${st}><b>${text(s)}</b></button>`;
    if (el.classList.contains('sci-flow')) {
      /* 折り返した式では、部分の式と値を並べる */
      el.style.height = '';
      el.innerHTML = steps
        .map(
          (s, n) =>
            `<span class="sci-step">${math({ id: 0, i: findRow(r, s.sp[0])?.i.slice(s.sp[1], s.sp[2]) ?? [] }, (k) => app.desk.label(k))}${tag(s, n)}</span>`,
        )
        .join('');
      return;
    }
    el.innerHTML = steps.map((s, n) => tag(s, n)).join('');
    const o = el.getBoundingClientRect(),
      used: [number, number][][] = [],
      floor = new Map<number, number>();
    let rows = 0;
    [...el.children].forEach((b, n) => {
      const s = steps[n],
        q = findRow(r, s.sp[0]),
        c = q && box(line, q, s.sp[1], s.sp[2]);
      if (!c) return;
      const min = (b.firstElementChild as HTMLElement).offsetWidth + 10,
        w = Math.max(c.width, min),
        x = Math.max(0, Math.min(o.width - w, c.x + c.width / 2 - w / 2 - o.x));
      let y = 0;
      for (const [m, t] of floor) if (inside(m, n, r)) y = Math.max(y, t + 1);
      while (used[y]?.some(([a, d]) => x < d + 3 && x + w > a - 3)) y++;
      used[y] = [...(used[y] ?? []), [x, x + w]];
      floor.set(n, y);
      rows = Math.max(rows, y + 1);
      (b as HTMLElement).style.cssText =
        `left:${x}px;top:${y * ROW}px;width:${w}px;--a:${c.x - o.x - x}px;--w:${c.width}px;--d:${Math.min(y, 6) * 35}ms`;
    });
    el.style.height = `${rows * ROW}px`;
  }
  /** 部分 m が、部分 n の中にあるか */
  const inside = (m: number, n: number, r: ReturnType<typeof mainRow>): boolean => {
    const a = steps[m].sp,
      b = steps[n].sp;
    if (a[0] === b[0]) return a[1] >= b[1] && a[2] <= b[2];
    return !!findRow({ id: 0, i: findRow(r, b[0])?.i.slice(b[1], b[2]) ?? [] }, a[0]);
  };
  const mark = (n: number | null): void => {
    for (const x of line.querySelectorAll('.sci-hit')) x.classList.remove('sci-hit');
    if (n === null || !steps[n]) return;
    const s = steps[n].sp;
    for (const x of findRow(mainRow(app), s[0])?.i.slice(s[1], s[2]) ?? [])
      line.querySelector(`[data-i="${x.id}"]`)?.classList.add('sci-hit');
  };
  el.addEventListener('pointerover', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-s]');
    mark(b ? Number(b.dataset.s) : null);
  });
  el.addEventListener('pointerleave', () => mark(null));
  return { draw: collect, place };
}
