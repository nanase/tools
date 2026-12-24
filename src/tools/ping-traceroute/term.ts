/** 端末の表示。行を押すと、その行のパケットを選ぶ */
import type { Line } from './core';
import type { Progress } from './player';

/** parts の at（core.ts の Line）の文字を、もう見せてよいか */
export const shown = (at: number, { sent, done, all }: Progress): boolean =>
  at < -1 || (at === -1 ? sent > 0 : Number.isInteger(at) ? done > at : all || sent > at + 0.5);

export class Term {
  private L: Line[] = [];
  private rows: HTMLElement[] = [];
  private spans: { el: HTMLElement; at: number }[] = [];
  /** @param pick 行を押したときに、その行の初めのパケットを渡す */
  constructor(
    private readonly root: HTMLElement,
    pick: (k: number) => void,
  ) {
    root.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('button[data-i]');
      if (b) pick(this.L[Number(b.dataset.i)].p[0]);
    });
  }
  load(L: Line[]): void {
    this.L = L;
    this.spans = [];
    this.root.textContent = '';
    this.rows = L.map((l, i) => {
      const r = document.createElement(l.p.length ? 'button' : 'div');
      r.className = 'pg-r';
      if (l.p.length) {
        (r as HTMLButtonElement).type = 'button';
        r.dataset.i = String(i);
      }
      for (const p of l.parts) {
        const s = document.createElement('span');
        /* 狭い画面で折り返すとき、数と単位を離さない */
        s.textContent = p.s.replaceAll(' ms', '\u00a0ms');
        r.append(s);
        this.spans.push({ el: s, at: p.at });
      }
      this.root.append(r);
      return r;
    });
  }
  /** on は今動いているパケット */
  draw(pr: Progress, on: readonly number[]): void {
    for (const s of this.spans) s.el.classList.toggle('pg-off', !shown(s.at, pr));
    this.L.forEach((l, i) => {
      const r = this.rows[i],
        live = l.p.some((k) => on.includes(k));
      r.classList.toggle('on', live);
      /* 送り直した行は文字が出る前も押せるままにして、フォーカスを保つ */
      if (r instanceof HTMLButtonElement) r.disabled = !live && !l.parts.some((p) => shown(p.at, pr));
    });
  }
}
