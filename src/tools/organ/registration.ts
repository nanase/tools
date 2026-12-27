/**
 * オルガンのページのストップとカプラー: 入れる・切る、狭い画面での鍵盤の切り替え、曲の中のレジストレーションの切り替え。
 * 鍵を押している間に入れる・切ると、その鍵の管の弁も開く・閉じる
 */

import type { Choice } from '@lib/ui/choice';
import { $, $$, setText as txt } from '@lib/ui/dom';
import { store, stored } from '@lib/ui/store';
import type { OrganAudio } from './audio';
import type { Div, Registration } from './score';
import { divOf, STOPS, stopOf } from './stops';
import type { Held } from './valves';

/** カプラー: 第 2 手鍵盤を第 1 手鍵盤で、第 1・第 2 手鍵盤をペダルで鳴らす（同じ高さ） */
export type Coupler = Registration['couplers'][number];

/** ストップとカプラーが読むページの状態と、ほかの部分の操作（client.ts が渡す） */
export interface RegistrationCtx {
  choice: <V extends string>(k: string, fn: (v: V) => void) => Choice<V>;
  /** 入っているストップ */
  on: Set<string>;
  audio: OrganAudio;
  held: ReadonlyMap<string, Held>;
  openStop: (h: Held, id: string, at: number) => void;
  closeStop: (h: Held, id: string, at: number) => void;
  syncRanks: () => void;
}

export function createRegistration(c: RegistrationCtx) {
  const { choice, on, audio, held, openStop, closeStop, syncRanks } = c;

  const stopBtns = $$<HTMLButtonElement>('button.stop');
  function syncStops(): void {
    for (const b of stopBtns) b.setAttribute('aria-pressed', String(on.has(b.dataset.stop as string)));
    for (const b of cdBtns) {
      const d = b.dataset.v as Div,
        n = STOPS.filter((s) => s.div === d && on.has(s.id)).length,
        c = b.querySelector('.cd-n');
      if (c) c.textContent = String(n);
      b.setAttribute('aria-label', `${divOf(d).name}、オンのストップ ${n}`);
    }
  }
  /* 狭い画面では、ストップを 1 鍵盤ずつ出す */
  const cdivs = $('.cdivs');
  const cdBtns = $$<HTMLButtonElement>('#p-cd button');
  const cd = choice<Div>('cd', (v) => {
    cdivs.dataset.cd = v;
  });
  cdivs.dataset.cd = cd.value;
  const COUPLERS: readonly Coupler[] = ['II/I', 'I/P', 'II/P'];
  const couplers = new Set<Coupler>(
    (() => {
      const v = stored('couplers');
      return Array.isArray(v) ? (v as Coupler[]) : [];
    })().filter((c) => COUPLERS.includes(c)),
  );
  const cplBtns = $$<HTMLButtonElement>('button.cpl');
  function syncCouplers(): void {
    for (const b of cplBtns) b.setAttribute('aria-pressed', String(couplers.has(b.dataset.cpl as Coupler)));
  }
  /** 鍵盤 d の鍵で鳴る鍵盤（自分と、カプラーでつないだ鍵盤。カプラーはつながない: I/P は II/I を通さない） */
  function sourcesOf(d: Div): Div[] {
    if (d === 'I') return couplers.has('II/I') ? ['I', 'II'] : ['I'];
    if (d === 'P')
      return [
        'P',
        ...(couplers.has('I/P') ? (['I'] as const) : []),
        ...(couplers.has('II/P') ? (['II'] as const) : []),
      ];
    return ['II'];
  }
  /**
   * ストップを入れる・切る。鍵を押している間なら、実際のオルガンのスライダーと同じく、その鍵の管の弁も開く・閉じる
   * （カプラーでつないだ鍵盤の鍵も）。曲の先の音で、弁を開くのがまだ先の鍵は、その時刻に合わせる。
   * at（AudioContext の時刻）を渡すと、その時刻に切り替える（曲の中のレジストレーションの切り替え）
   */
  function setStop(id: string, v: boolean, at = 0): void {
    if (v === on.has(id)) return;
    if (v) on.add(id);
    else on.delete(id);
    syncStops();
    const s = stopOf(id),
      now = audio.now() ?? 0;
    for (const h of held.values()) {
      if (!sourcesOf(h.div).includes(s.div)) continue;
      const t = Math.max(at, h.at > now ? h.at : 0);
      if (v) openStop(h, id, t);
      else closeStop(h, id, t);
    }
    syncRanks();
  }
  /** カプラーを入れる・切る。鍵を押している間なら、つないだ鍵盤の入っているストップの弁も開く・閉じる（at は setStop と同じ） */
  function setCoupler(c: Coupler, v: boolean, at = 0): void {
    if (v === couplers.has(c)) return;
    const before = new Map([...held.values()].map((h) => [h, sourcesOf(h.div)] as const));
    if (v) couplers.add(c);
    else couplers.delete(c);
    syncCouplers();
    const now = audio.now() ?? 0;
    for (const [h, was] of before) {
      const t = Math.max(at, h.at > now ? h.at : 0),
        now2 = sourcesOf(h.div);
      for (const st of STOPS) {
        if (!on.has(st.id)) continue;
        const a = was.includes(st.div),
          b = now2.includes(st.div);
        if (!a && b) openStop(h, st.id, t);
        else if (a && !b) closeStop(h, st.id, t);
      }
    }
    syncRanks();
  }
  /** レジストレーションの切り替えの途中か（図を描き直さない） */
  let holdRanks = false;
  /** レジストレーションに切り替える（at は setStop と同じ）。図は切り替え終えてから 1 度だけ描き直す */
  function setRegistration(r: Registration, at = 0): void {
    holdRanks = true;
    for (const s of STOPS) setStop(s.id, r.stops.includes(s.id), at);
    for (const c of COUPLERS) setCoupler(c, r.couplers.includes(c), at);
    holdRanks = false;
    syncRanks();
    store('stops', [...on]);
    store('couplers', [...couplers]);
  }
  /** 計算が間に合わないときの、同時に鳴らす管の数の上限（AudioWorklet が知らせる） */
  audio.onBudget = (n) => txt('#pp-load', n ? `計算が重いので、同時に鳴る管を ${n} 本までにしました` : '');
  /** 弁の開いている管のストップのボタンを点ける（AudioWorklet が知らせる） */
  audio.onStops = (ids) => {
    for (const b of stopBtns) b.querySelector('.led')?.classList.toggle('on', ids.includes(b.dataset.stop as string));
  };

  return {
    couplers,
    syncStops,
    syncCouplers,
    sourcesOf,
    setStop,
    setCoupler,
    setRegistration,
    holding: () => holdRanks,
  };
}
