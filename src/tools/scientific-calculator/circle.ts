/** 単位円: 三角関数の角度を円の上の点で示す。点を回すと、式の中の角度も変わる */
import { $ } from '@lib/ui/dom';
import { type Ans, solve, view } from './answer';
import { type App, bare, dec, digits, mainRow, type Tool, vars, write } from './app';
import { numOf } from './fast';
import { exactForm, html, show } from './format';
import { cst, fn, type Item, mapRows, num, op, type Row, row } from './rows';
import { math } from './view';

type Fn3 = 'sin' | 'cos' | 'tan';
const C = 130,
  R = 88;
interface Hit {
  f: string;
  id: number;
  arg: Row;
}
export function circle(app: App): Tool {
  const svg = $('#sci-c-plot'),
    out = $('#sci-c-out'),
    head = $('#sci-c-head');
  /** 式に三角関数がないときの角度 */
  let own = 30,
    hit: Hit | null = null,
    free = true,
    /** 描いている角度 [度] */
    now = 30;
  const angleOf = (r: Row): Ans => solve(r, { deg: app.deg, vars: vars(app) });
  function find(r: Row): Hit[] {
    return r.i.flatMap((x) =>
      x.t === 'fn'
        ? [...(/^(sin|cos|tan)$/.test(x.f) ? [{ f: x.f, id: x.id, arg: x.a[0] }] : []), ...x.a.flatMap(find)]
        : [],
    );
  }
  /** 点を回して書き換えてよい角度か。数だけか、π の分数だけの欄 */
  const plain = (r: Row): boolean => {
    const ok = (q: Row): boolean =>
      q.i.length > 0 &&
      q.i.every(
        (x) =>
          x.t === 'd' ||
          (x.t === 'k' && x.k === 'pi') ||
          (x.t === 'fn' && x.f === 'frac' && x.a.every(ok)) ||
          (x.t === 'op' && x.c === '-'),
      );
    return !r.i.length || bare(r) || ok(r);
  };
  function draw(): void {
    const all = find(mainRow(app)),
      row0 = app.desk.line.d.pos.row;
    hit = all.find((h) => h.arg.id === row0) ?? all.find((h) => h.id === hit?.id) ?? all[0] ?? null;
    const arg = hit?.arg ?? row(itemsOf(own)),
      a = angleOf(arg);
    const only = hit?.arg.i.length === 1 && hit.arg.i[0].t === 'k' ? hit.arg.i[0].k : null,
      def = only && app.desk.lines.get(only)?.d.root;
    free = !hit || plain(hit.arg) || !!(def && plain(def));
    head.innerHTML = hit
      ? `${math({ id: 0, i: mainRow(app).i.length ? [fnItem(hit.f as Fn3, arg)] : [] }, (k) => app.desk.label(k))}`
      : '角度';
    head.classList.toggle('sci-dim', !hit);
    /* 関数の名前を、図の線と同じ色にする */
    head.dataset.f = hit?.f ?? '';
    if (a.t !== 'ok') {
      out.innerHTML = '<p class="sci-msg">角度を入力すると、円の上に表示します。</p>';
      paint(null);
      return;
    }
    const v = numOf(a.v);
    now = app.deg ? v : (v * 180) / Math.PI;
    paint(now);
    const show1 = (f: Fn3, c: string): string => {
      const q = solve(row([fnItem(f, arg)]), { deg: app.deg, vars: vars(app) });
      if (q.t !== 'ok') return `<tr class="${c}"><th>${f}</th><td colspan="2"><small>定義なし</small></td></tr>`;
      const s = show(q.v, 9, 'std'),
        e = view(q.v, { digits: 9, mode: 'std' }).exact ? exactForm(q.v) : null,
        k = app.reg(`tri-${f}`, () => [fnItem(f, arg, true)]);
      return `<tr class="${c}${hit?.f === f ? ' on' : ''}"><th><button type="button" class="sci-t sci-ref" data-ref="${k}">${f}</button></th><td>${s.eq ? '' : '<i>≒</i>'}${html(s)}</td><td>${s.eq ? '' : (e ?? '')}</td></tr>`;
    };
    out.innerHTML = `<table class="sci-c-t">${show1('sin', 'sci-c-sin')}${show1('cos', 'sci-c-cos')}${show1('tan', 'sci-c-tan')}</table>`;
  }
  const fnItem = (f: Fn3, r: Row, fresh = false): Item => fn(f, fresh ? row(clone(r.i)) : r);
  const clone = (i: readonly Item[]): Item[] =>
    i.map((x) => ({ ...x, id: row().id, ...(x.t === 'fn' && { a: x.a.map((q) => row(clone(q.i))) }) }) as Item);
  function paint(deg: number | null): void {
    let s = `<circle class="sci-gr" cx="${C}" cy="${C}" r="${R}"/><path class="sci-ax" d="M8 ${C}H252M${C} 8V252"/>`;
    for (let i = 0; i < 24; i++) {
      const a = (i * Math.PI) / 12,
        r = i % 2 ? 3 : 6;
      s += `<path class="sci-tk" d="M${C + R * Math.cos(a)} ${C - R * Math.sin(a)}L${C + (R - r) * Math.cos(a)} ${C - (R - r) * Math.sin(a)}"/>`;
    }
    if (deg !== null) {
      const a = (deg * Math.PI) / 180,
        x = C + R * Math.cos(a),
        y = C - R * Math.sin(a),
        w = ((deg % 360) + 360) % 360,
        t = Math.tan(a),
        q = 24,
        turn = deg < 0 ? w - 360 : w,
        big = Math.abs(turn) > 180 ? 1 : 0;
      if (Math.abs(t) < 1.45 && Math.abs(Math.cos(a)) > 1e-9) {
        const X = C + R;
        s += `<path class="sci-te" d="M${X} ${C - R * 1.4}V${C + R * 1.4}"/><path class="sci-te" d="M${x} ${y}L${X} ${C - R * t}"/><path class="sci-vt" d="M${X} ${C}V${C - R * t}"/>`;
      }
      if (Math.abs(turn) > 0.5)
        s += `<path class="sci-an" d="M${C + q} ${C}A${q} ${q} 0 ${big} ${turn < 0 ? 1 : 0} ${C + q * Math.cos(a)} ${C - q * Math.sin(a)}"/>`;
      s += `<path class="sci-ra" d="M${C} ${C}L${x} ${y}"/><path class="sci-vs" d="M${x} ${C}V${y}"/><path class="sci-vc" d="M${C} ${C}H${x}"/>`;
      s += `<circle class="sci-dot${free ? '' : ' sci-fix'}" cx="${x}" cy="${y}" r="${free ? 7.5 : 5}"/>`;
      const m = (turn / 2) * (Math.PI / 180),
        k = q + 17;
      s += `<text x="${(C + k * Math.cos(m)).toFixed(1)}" y="${(C - k * Math.sin(m) + 4).toFixed(1)}" text-anchor="middle">${app.deg ? `${dec(deg, 0.01).replace('-', '−')}°` : `${dec((deg * Math.PI) / 180, 0.001).replace('-', '−')}`}</text>`;
    }
    svg.innerHTML = s;
    svg.style.cursor = free ? 'grab' : '';
    svg.setAttribute('aria-valuenow', String(Math.round(deg ?? 0)));
    svg.setAttribute('aria-disabled', String(!free));
  }
  /** 角度を d 度にする。ラジアンでは π/12 の倍数の分数で入れる */
  function itemsOf(d: number): Item[] {
    if (app.deg) return digits(dec(d, 1));
    const n = Math.round(d / 15),
      g = [12, 6, 4, 3, 2, 1].find((q) => n % q === 0 && 12 % q === 0) as number,
      p = Math.abs(n / g),
      q = 12 / g,
      top = [...(p === 1 ? [] : num(String(p))), cst('pi')];
    return n === 0
      ? num('0')
      : [...(n < 0 ? [op('-')] : []), ...(q === 1 ? top : [fn('frac', row(top), row(num(String(q))))])];
  }
  function turnTo(d: number): void {
    const items = itemsOf(d);
    if (!hit) {
      own = d;
      draw();
      return;
    }
    const only = hit.arg.i.length === 1 && hit.arg.i[0].t === 'k' && hit.arg.i[0].k[0] === '#' ? hit.arg.i[0].k : null,
      l = app.desk.lines.get(only ?? 'main');
    if (!l) return;
    if (only && app.deg) {
      write(app, { t: 'name', key: only }, dec(d, 1));
      return;
    }
    const id = only ? l.d.root.id : hit.arg.id,
      go = (r: Row): Row => (r.id === id ? { ...r, i: items } : mapRows(r, go)),
      root = go(l.d.root);
    l.d = { root, sel: null, pos: { row: id, at: items.length } };
    app.desk.fresh = false;
    app.desk.changed();
  }
  let grab = false;
  const aim = (e: PointerEvent): void => {
    const b = svg.getBoundingClientRect(),
      x = e.clientX - b.x - b.width / 2,
      y = b.y + b.height / 2 - e.clientY;
    if (Math.hypot(x, y) < 6) return;
    const step = app.deg ? 1 : 15,
      a = (Math.atan2(y, x) * 180) / Math.PI,
      /* 元の角度に近い回り方を選び、1 周を超えても続ける。何周もした角度は、1 周の中へ戻す */
      from = Math.abs(now) > 1800 ? 0 : now,
      z = from + ((((a - from) % 360) + 540) % 360) - 180,
      f = Math.round(z / 15) * 15,
      d = Math.abs(z - f) < 1.6 ? f : Math.round(z / step) * step;
    if (Math.abs(d - now) < 1e-9) return;
    app.desk.still = true;
    turnTo(d);
    app.desk.still = false;
  };
  svg.addEventListener('pointerdown', (e) => {
    if (e.button || !free) return;
    e.stopPropagation();
    grab = true;
    svg.setPointerCapture(e.pointerId);
    if (hit) app.keep();
    aim(e);
  });
  svg.addEventListener('pointermove', (e) => {
    if (grab) aim(e);
  });
  for (const t of ['pointerup', 'pointercancel']) svg.addEventListener(t, () => (grab = false));
  svg.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: 1, ArrowUp: 1, ArrowRight: -1, ArrowDown: -1 }[e.key];
    if (!d || !free) return;
    e.preventDefault();
    if (hit && !e.repeat) app.keep();
    const step = app.deg && !e.shiftKey ? 1 : 15;
    turnTo((Math.round(now / step) + d) * step);
  });
  return { draw };
}
