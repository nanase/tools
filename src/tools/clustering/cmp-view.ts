/** クラスタリングのページの比較の表示: 手法かデータを最大 9 個並べて同時に再生し、一致度の順位を出す */

import { comma } from '@lib/num/format';
import { Choice } from '@lib/ui/choice';
import { $ } from '@lib/ui/dom';
import { getData, hasDraw, paramsOf, request } from './compute';
import { frameAt, type Run } from './core';
import { dataOf } from './data';
import { drawRun } from './fig';
import { methodOf } from './methods';
import { setSay } from './one-view';
import type { Playback } from './playback';
import { type Axis, CMP_DATA, LIM_CMP, MIN_POINTS, S } from './state';

/** 比較の表示が読むページの状態と、ほかの部分の操作（client.ts が渡す） */
export interface CmpViewCtx {
  play: Playback;
  booted(): boolean;
  apply(restart: boolean): void;
  /** 押したマスの手法とデータを単独の表示にする */
  open(mid: string, did: string): void;
}

export function createCmpView(c: CmpViewCtx) {
  interface Cell {
    title: string;
    mid: string;
    did: string;
    run: Run | null;
    el: HTMLButtonElement;
    rank?: number;
  }
  let cells: Cell[] = [];
  let cmpTok = 0;
  const axisCh = new Choice<Axis>($('#cl-axis'), () => {
    if (c.booted()) c.apply(true);
  });
  const byData = (): boolean => axisCh.value === 'data';
  function buildCmp(): void {
    const host = $('#cl-cmp'),
      tok = ++cmpTok,
      items: [string, string, string][] = byData()
        ? [...CMP_DATA, ...(hasDraw() ? ['draw'] : [])].map((id) => [dataOf(id)?.name ?? '描画', S.m, id])
        : S.d === 'draw' && !hasDraw()
          ? []
          : S.sel.map((mid) => [methodOf(mid).name, mid, S.d]);
    host.style.setProperty('--cols', items.length > 6 ? '4' : '3');
    host.textContent = '';
    cells = items.map(([title, mid, did]) => {
      const el = document.createElement('button'),
        cv = document.createElement('canvas'),
        head = document.createElement('div'),
        nm = document.createElement('span'),
        em = document.createElement('em');
      el.type = 'button';
      el.className = 'cl-cell';
      head.className = 'cl-ch';
      nm.className = 'cl-cn';
      nm.textContent = title;
      head.append(nm, em);
      el.append(cv, head);
      host.append(el);
      const cell: Cell = { title, mid, did, run: null, el };
      el.addEventListener('click', () => c.open(cell.mid, cell.did));
      return cell;
    });
    $('#o-rt').textContent = '';
    for (const cell of cells) {
      const d = getData(cell.did, S.n, S.seed, S.out, LIM_CMP);
      request(cell.mid, d, paramsOf(cell.mid, d), 0, false, (r) => {
        if (tok !== cmpTok) return;
        cell.run = r;
        syncRanks();
        paintCmp(c.play.progress());
      });
    }
    setSay(items.length ? '' : `点を ${MIN_POINTS} 個以上描画`);
  }
  function syncRanks(): void {
    const done = cells.filter((cell) => cell.run),
      scored = done
        .filter((cell) => (cell.run as Run).ari !== null)
        .sort((a, b) => ((b.run as Run).ari as number) - ((a.run as Run).ari as number));
    let pv = '',
      pr = 0;
    scored.forEach((cell, i) => {
      const v = ((cell.run as Run).ari as number).toFixed(2);
      cell.rank = v === pv ? pr : i + 1;
      pv = v;
      pr = cell.rank;
    });
    for (const cell of cells) {
      const r = cell.run;
      if (!r) continue;
      $('em', cell.el).textContent = r.ari === null ? `${r.nc} 個` : r.ari.toFixed(2);
      let b = cell.el.querySelector<HTMLElement>('.cl-rk');
      if (cell.rank && !b) {
        b = document.createElement('span');
        b.className = 'cl-rk';
        $('.cl-ch', cell.el).prepend(b);
      }
      if (b && cell.rank) {
        b.textContent = String(cell.rank);
        b.classList.toggle('top', cell.rank === 1);
      }
    }
    const rows = done.slice().sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99));
    $('#o-rt').innerHTML =
      `<thead><tr><th>順位</th><th class="l">${byData() ? 'データ' : '手法'}</th><th>一致度</th><th>クラスタ数</th><th>ノイズ</th><th>反復回数</th><th>距離の計算</th></tr></thead><tbody>${rows
        .map((cell) => {
          const r = cell.run as Run;
          return `<tr><td>${cell.rank ?? '–'}</td><td class="l">${cell.title}</td><td>${r.ari === null ? '–' : r.ari.toFixed(2)}</td><td>${r.nc}</td><td>${r.noise}</td><td>${comma(r.iters)}</td><td>${comma(r.dist)}</td></tr>`;
        })
        .join('')}</tbody>`;
  }
  function paintCmp(u: number): void {
    for (const cell of cells) {
      if (cell.run)
        drawRun($<HTMLCanvasElement>('canvas', cell.el), cell.run, frameAt(cell.run, u * cell.run.T), {
          thumb: true,
          regions: S.regions,
        });
    }
  }

  return {
    axisCh,
    byData,
    build: buildCmp,
    paint: paintCmp,
    /** 計算の途中の結果を受け取らない */
    cancel(): void {
      cmpTok++;
    },
  };
}
