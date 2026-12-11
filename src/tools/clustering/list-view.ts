/** クラスタリングのページの一覧の表示: 手法 × データの格子。見えているマスだけ計算する */

import { Choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { dropQueue, getData, hasDraw, paramsOf, request } from './compute';
import { type Data, frameAt, type Run } from './core';
import { DATA, dataOf } from './data';
import { drawRun, drawTruth } from './fig';
import { METHODS } from './methods';
import type { Playback } from './playback';
import { LIM_LIST, LIST_FRAMES, LIST_N, type Mode, S } from './state';

/** 一覧の表示が読むページの状態と、ほかの部分の操作（client.ts が渡す） */
export interface ListViewCtx {
  play: Playback;
  booted(): boolean;
  mode(): Mode;
}

export function createListView(c: ListViewCtx) {
  const famCh = new Choice<string>($('#cl-fam'), () => {
    if (c.booted() && c.mode() === 'list') buildList();
  });
  const cellRun = new WeakMap<Element, Run>(),
    cellFi = new WeakMap<Element, number>();
  let listObs: IntersectionObserver | null = null,
    listLeft = 0,
    listTok = 0;
  const listDatas = (): Data[] => [
    ...DATA.map((D) => getData(D.id, LIST_N, S.seed)),
    ...(hasDraw() ? [getData('draw', LIST_N, S.seed, 0, LIM_LIST)] : []),
  ];
  function buildList(): void {
    const ds = listDatas(),
      fam = famCh.value,
      ms = METHODS.filter((m) => fam === 'all' || m.g === fam),
      head = `<thead><tr><th scope="col"></th>${ds
        .map(
          (d) =>
            `<th scope="col"><button type="button" data-col="${d.id}" title="このデータの上位 6 種を比較"><canvas data-truth="${d.id}"></canvas>${dataOf(d.id)?.name ?? '描画'}</button></th>`,
        )
        .join('')}</tr></thead>`;
    let body = '',
      g0 = '';
    for (const m of ms) {
      if (m.g !== g0) {
        g0 = m.g;
        body += `<tr class="grp"><th colspan="${ds.length + 1}" scope="colgroup">${g0}</th></tr>`;
      }
      body += `<tr><th scope="row"><button type="button" data-row="${m.id}" title="この手法を全データで比較">${m.name}</button></th>${ds
        .map(
          (d) =>
            `<td><button type="button" class="cl-c1" data-m="${m.id}" data-d="${d.id}" title="${m.name}・${dataOf(d.id)?.name ?? '描画'}"><canvas></canvas><small></small></button></td>`,
        )
        .join('')}</tr>`;
    }
    const tb = $('#cl-g');
    tb.innerHTML = `${head}<tbody>${body}</tbody>`;
    for (const cv of $$<HTMLCanvasElement>('[data-truth]', tb)) {
      const d = ds.find((x) => x.id === cv.dataset.truth);
      if (d) drawTruth(cv, d);
    }
    listObs?.disconnect();
    dropQueue();
    listLeft = 0;
    listTok++;
    syncListSay();
    listObs = new IntersectionObserver(
      (es) => {
        for (const e of es) {
          if (!e.isIntersecting || e.target.hasAttribute('data-req')) continue;
          e.target.setAttribute('data-req', '');
          listObs?.unobserve(e.target);
          requestCell(e.target as HTMLElement);
        }
      },
      { root: $('#cl-gw'), rootMargin: '160px' },
    );
    for (const b of $$('.cl-c1', tb)) listObs.observe(b);
  }
  function requestCell(b: HTMLElement): void {
    const d = getData(b.dataset.d as string, LIST_N, S.seed, 0, LIM_LIST),
      mid = b.dataset.m as string,
      p = paramsOf(mid, d),
      tok = listTok;
    listLeft++;
    syncListSay();
    /* 手法の比べ方が初期配置の運に左右されないように、k-means は k-means++ にする */
    request(mid, d, mid === 'kmeans' ? { ...p, init: 1 } : p, LIST_FRAMES, false, (r) => {
      if (tok !== listTok) return;
      listLeft--;
      syncListSay();
      if (!b.isConnected) return;
      cellRun.set(b, r);
      const s = $('small', b);
      s.textContent = r.ari === null ? `${r.nc} 個` : r.ari.toFixed(2);
      s.classList.toggle('lo', r.ari !== null && r.ari < 0.6);
      b.title = `${b.title}　${r.nc} 個${r.noise ? `　ノイズ ${r.noise} 点` : ''}`;
      paintCell(b, c.play.progress());
    });
  }
  function syncListSay(): void {
    setText('#cl-lsay', listLeft > 0 ? `計算中　残り ${listLeft} マス` : '');
  }
  function paintCell(b: HTMLElement, u: number): void {
    const r = cellRun.get(b);
    if (!r) return;
    const fi = frameAt(r, u * r.T);
    if (cellFi.get(b) === fi) return;
    cellFi.set(b, fi);
    drawRun($<HTMLCanvasElement>('canvas', b), r, fi, { thumb: true });
  }
  function paintList(u: number): void {
    const gw = $('#cl-gw').getBoundingClientRect();
    for (const b of $$('#cl-g .cl-c1')) {
      const q = b.getBoundingClientRect();
      if (q.bottom < gw.top - 60 || q.top > gw.bottom + 60) continue;
      paintCell(b, u);
    }
  }

  /** 次の描画で全部のマスを描き直す */
  function forgetFrames(): void {
    for (const b of $$('#cl-g .cl-c1')) cellFi.delete(b);
  }
  return {
    build: buildList,
    paint: paintList,
    forgetFrames,
    /** 配色が変わったときに、マスと見出しの正解の図を描き直せるようにする */
    recolor(): void {
      forgetFrames();
      for (const cv of $$<HTMLCanvasElement>('[data-truth]')) {
        const d = listDatas().find((x) => x.id === cv.dataset.truth);
        if (d) drawTruth(cv, d);
      }
    },
    disconnect(): void {
      listObs?.disconnect();
    },
    /** データ did の、計算を終えたマスの [手法, 一致度]。一致度の高い順 */
    scores: (did: string): (readonly [string, number])[] =>
      $$(`.cl-c1[data-d="${did}"]`)
        .flatMap((b) => {
          const r = cellRun.get(b);
          return r ? [[b.dataset.m as string, r.ari ?? 0] as const] : [];
        })
        .sort((a, b) => b[1] - a[1]),
  };
}
