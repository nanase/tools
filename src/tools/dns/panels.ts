/** 図のほかに出す HTML: 開くサイトの欄のキャッシュの有無・キャッシュの一覧・結果の一覧 */

import { f1 } from '@lib/gfx/iso';
import { $, $$, setHtml, setText } from '@lib/ui/dom';
import { type Ask, type Home, homeName, ksName, ksOf, level, type Rec, type World } from './core';
import { COL } from './figure';
import { foundAt, left, outcome, type Tone, toneOf } from './story';

/** 開くサイトのボタンに出す、キャッシュの有無と残り時間 */
export function cacheState(w: World, h: Home, name: string): string {
  const own = w.live(w.homes[h], name),
    shared = w.live(w.ks[ksOf(h)], name),
    tag = (r: Rec, s: string): string => `<em style="--c:${COL[toneOf(w, r)]}">${s}</em>`,
    rest = (r: Rec): string => `<span>${w.stale(r) ? '古い・' : ''}${left(r.exp - w.now)}</span>`,
    a = own ? tag(own, homeName(h)) : '',
    b = shared ? tag(shared, ksName(ksOf(h))) : '';
  /* 残り時間が違うときだけ、別々に出す */
  if (own && shared && Math.abs(own.exp - shared.exp) > 60) return a + rest(own) + b + rest(shared);
  const r = own ?? shared;
  if (r) return a + b + rest(r);
  const n = w.need(h, name);
  return `<span>キャッシュなし（${n === undefined ? 'キャッシュサーバが停止中' : `開くと ${n} か所に問い合わせ`}）</span>`;
}

/** キャッシュの一覧。案内を先に、同じ種類では短い名前を先に並べる */
export function cached(w: World, m: ReadonlyMap<string, Rec>): Rec[] {
  const rank = (r: Rec): number => (r.kind === 'ns' ? 0 : 100) + r.key.length;
  return [...m.values()].filter((r) => r.exp > w.now).sort((a, b) => rank(a) - rank(b));
}
export class CacheList {
  /** 前に描いた並び。同じ間は削除のボタンを作り直さず、残り時間だけを書き換える */
  private sig = '';
  constructor(
    private readonly el: HTMLElement,
    onDelete: (key: string) => void,
  ) {
    el.addEventListener('click', (e) => {
      const k = (e.target as Element).closest<HTMLElement>('[data-k]')?.dataset.k;
      if (k) onDelete(k);
    });
  }
  draw(w: World, m: ReadonlyMap<string, Rec>, who: string): void {
    const rs = cached(w, m),
      sig = who + rs.map((r) => r.key + r.val + toneOf(w, r)).join();
    if (sig !== this.sig) {
      this.sig = sig;
      /* 作り直すと消えるので、同じ位置の削除のボタンへフォーカスを戻す */
      const at = $$('button', this.el).indexOf(document.activeElement as HTMLElement);
      this.el.innerHTML = rs.length
        ? rs
            .map(
              (r) =>
                `<div class="dn-m" style="--c:${COL[toneOf(w, r)]}"><b>${r.key}</b><i></i><button type="button" class="chip" data-k="${r.key}" aria-label="${r.key} を${who}のキャッシュから削除">削除</button><span>${r.val}</span><u><s></s></u></div>`,
            )
            .join('')
        : '<p class="dn-none">キャッシュは空です。</p>';
      if (at >= 0) ($$('button', this.el)[Math.min(at, rs.length - 1)] ?? this.el).focus({ preventScroll: true });
    }
    $$('.dn-m', this.el).forEach((d, i) => {
      const s = rs[i].exp - w.now;
      setText($('i', d), left(s));
      $('s', d).style.width = `${f1((s / rs[i].ttl) * 100)}%`;
    });
  }
}

/** 結果の 1 行。問い合わせたときの様子を残すので、描いた後は変えない */
export interface Row {
  a: Ask;
  text: string;
  tone: Tone;
}
export const rowOf = (w: World, a: Ask): Row => {
  const [text, tone] = outcome(w, a);
  return { a, text, tone };
};
export function drawRows(rows: readonly Row[]): void {
  const dots = (a: Ask): string =>
    [0, 1, 2]
      .map((l) => {
        const s = a.steps.find((x) => level(x.to) === l);
        return `<i class="${s ? (s.rec ? 'dn-hit' : 'dn-ng') : ''}"></i>`;
      })
      .join('');
  setHtml(
    '#dn-res',
    rows.length
      ? `${rows
          .map(
            ({ a, text, tone }) =>
              `<div class="dn-r"><b>${homeName(a.home)}<span>${a.name}</span></b><span class="dn-d" role="img" aria-label="ルート・TLD・権威のうち ${a.steps.length} か所に問い合わせ">${dots(a)}</span><em>${a.rec ? `${a.ms} ms` : 'タイムアウト'}</em><strong style="color:${COL[tone]}">${text}</strong><small>${foundAt(a)}</small></div>`,
          )
          .join(
            '',
          )}<p class="dn-rk"><i class="dn-hit"></i>問い合わせた<i class="dn-ng"></i>応答なし<span>左からルート・TLD・権威</span></p>`
      : '<p class="dn-none">結果はまだありません。</p>',
  );
}
