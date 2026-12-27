/**
 * 図の上の設定のバーの小さな部品（prism-lens の ctxbar.ts と同じ形）。
 * 数値の欄は横にドラッグ・‹ ›・矢印キーで変え、押すと入力欄になる。値の幅は決めておき、桁が変わっても欄の幅を変えない
 */

export interface ScrubOpt {
  label?: string;
  aria?: string;
  unit?: string;
  /** 値の欄の幅（CSS の長さ） */
  w?: string;
  /** 今の値（対象がなければ undefined） */
  get: () => number | undefined;
  set: (v: number) => void;
  fmt: (v: number) => string;
  /** v から k 段（big は大きな段） */
  step: (v: number, k: number, big: boolean) => number;
  /** 下の細い線の位置（0〜1） */
  pos: (v: number) => number;
  min?: number;
  max?: number;
  clamp?: (v: number) => number;
}

/** 数値の欄 1 つ */
export class Scrub {
  readonly el: HTMLElement;
  private readonly box: HTMLElement;
  private readonly val: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly unitEl: HTMLElement;
  constructor(readonly o: ScrubOpt) {
    this.el = document.createElement('span');
    this.el.className = 'nb-cf';
    const lab = o.label ? `<span class="nb-cl" aria-hidden="true">${o.label}</span>` : '';
    this.el.innerHTML = `${lab}<span class="nb-sf" tabindex="0" role="slider" aria-label="${o.aria ?? o.label ?? ''}"><button type="button" class="nb-sa" data-d="-1" tabindex="-1" aria-hidden="true">‹</button><span class="nb-sv" style="--w:${o.w ?? '4.2em'}"></span><span class="nb-su">${o.unit ?? ''}</span><button type="button" class="nb-sa" data-d="1" tabindex="-1" aria-hidden="true">›</button><i class="nb-sb" aria-hidden="true"></i></span>`;
    this.box = this.el.querySelector('.nb-sf') as HTMLElement;
    this.val = this.el.querySelector('.nb-sv') as HTMLElement;
    this.bar = this.el.querySelector('.nb-sb') as HTMLElement;
    this.unitEl = this.el.querySelector('.nb-su') as HTMLElement;
    this.bind();
    this.sync();
  }
  /** 単位の文字を替える */
  setUnit(u: string): void {
    this.o.unit = u;
    this.unitEl.textContent = u;
  }
  sync(): void {
    const v = this.o.get();
    if (v === undefined) return;
    const t = this.o.fmt(v);
    if (this.val.textContent !== t) this.val.textContent = t;
    this.box.setAttribute('aria-valuetext', `${t} ${this.o.unit ?? ''}`.trim());
    this.bar.style.setProperty('--p', `${Math.max(0, Math.min(1, this.o.pos(v))) * 100}%`);
  }
  private put(v: number): void {
    this.o.set(v);
    this.sync();
  }
  private cur(): number {
    return this.o.get() ?? 0;
  }
  private bind(): void {
    const b = this.box;
    for (const a of b.querySelectorAll<HTMLElement>('.nb-sa'))
      a.addEventListener('click', (e) => {
        this.put(this.o.step(this.cur(), Number(a.dataset.d), e.shiftKey));
        b.focus({ preventScroll: true });
      });
    b.addEventListener('pointerdown', (e) => {
      if ((e.target as Element).closest('.nb-sa, input')) return;
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      b.focus({ preventScroll: true });
      const x0 = e.clientX,
        v0 = this.cur();
      let moved = false,
        last = 0;
      const mv = (ev: PointerEvent): void => {
        const dx = ev.clientX - x0;
        if (Math.abs(dx) > 3) moved = true;
        if (!moved) return;
        const k = Math.round(dx / 6);
        if (k !== last) {
          last = k;
          this.put(this.o.step(v0, k, ev.shiftKey));
        }
      };
      const up = (): void => {
        b.removeEventListener('pointermove', mv);
        b.removeEventListener('pointerup', up);
        b.removeEventListener('pointercancel', up);
        b.classList.remove('nb-drag');
        if (!moved) this.edit();
      };
      b.classList.add('nb-drag');
      b.addEventListener('pointermove', mv);
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
    });
    b.addEventListener('keydown', (e) => {
      if (e.target !== b) return;
      const m: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 };
      const { min, max } = this.o;
      if (e.key in m) this.put(this.o.step(this.cur(), m[e.key], e.shiftKey));
      else if (e.key === 'PageDown') this.put(this.o.step(this.cur(), -1, true));
      else if (e.key === 'PageUp') this.put(this.o.step(this.cur(), 1, true));
      else if (e.key === 'Home' && min !== undefined) this.put(min);
      else if (e.key === 'End' && max !== undefined) this.put(max);
      else if (e.key === 'Enter') this.edit();
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
  }
  /** 押して入力。入れた文字を変えずに閉じたときは、元の値をそのまま残す（丸めた値で上書きしない） */
  private edit(): void {
    if (this.box.querySelector('input')) return;
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.inputMode = 'decimal';
    inp.className = 'nb-si';
    const init = String(+this.cur().toPrecision(6));
    inp.value = init;
    inp.setAttribute('aria-label', this.o.aria ?? this.o.label ?? '');
    this.val.hidden = true;
    this.val.after(inp);
    inp.focus();
    inp.select();
    let done = false;
    const end = (ok: boolean): void => {
      if (done) return;
      done = true;
      const raw = inp.value,
        n = Number.parseFloat(
          raw
            .normalize('NFKC')
            .replace(/[−‒–]/g, '-')
            .replace(/[^\d.eE+-]/g, ''),
        );
      inp.remove();
      this.val.hidden = false;
      if (ok && raw.trim() !== init && Number.isFinite(n)) this.put(this.o.clamp ? this.o.clamp(n) : n);
      this.box.focus({ preventScroll: true });
    };
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') end(true);
      else if (e.key === 'Escape') end(false);
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    inp.addEventListener('blur', () => end(true));
  }
}

/** 決まった並びの上を動く欄（太さ・星の数） */
export function listScrub(o: {
  label: string;
  unit: string;
  list: readonly number[];
  get: () => number;
  set: (v: number) => void;
  w?: string;
}): Scrub {
  const L = o.list,
    at = (v: number) => L.findIndex((x) => x >= v * (1 - 1e-9));
  return new Scrub({
    label: o.label,
    unit: o.unit,
    w: o.w ?? '3.4em',
    get: o.get,
    set: o.set,
    fmt: (v) => Math.round(v).toLocaleString('en-US'),
    step: (v, k, big) => {
      let i = at(v);
      if (i < 0) i = L.length - 1;
      return L[Math.max(0, Math.min(L.length - 1, i + k * (big ? 2 : 1)))];
    },
    pos: (v) => Math.max(0, at(v)) / (L.length - 1),
    clamp: (v) => Math.max(L[0], Math.min(L[L.length - 1], v)),
  });
}

/** 図の上の小さな区切りボタン */
export function dseg<V>(choices: readonly (readonly [V, string])[], get: () => V, set: (v: V) => void): HTMLElement {
  const g = document.createElement('span');
  g.className = 'nb-dseg';
  g.setAttribute('role', 'group');
  for (const [v, l] of choices) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = l;
    b.setAttribute('aria-pressed', String(get() === v));
    b.addEventListener('click', () => {
      set(v);
      for (const x of g.children) x.setAttribute('aria-pressed', String(x === b));
    });
    g.append(b);
  }
  return g;
}

/** 項目名を前に付ける */
export function labeled(l: string, el: HTMLElement): HTMLElement {
  const f = document.createElement('span');
  f.className = 'nb-cf';
  const s = document.createElement('span');
  s.className = 'nb-cl';
  s.textContent = l;
  f.append(s, el);
  return f;
}

const ICON = {
  back: '<path d="M14.5 5.5L8 12l6.5 6.5"/>',
  dup: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/>',
  del: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5M10.2 10.5v6M13.8 10.5v6"/>',
};
/** バーの小さなアイコン（戻る・複製・削除） */
export const icon = (k: keyof typeof ICON): string => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
