/** クラスタリングのページの単独の表示: 大きな図と凡例・しくみの絵・手法のパラメータの行と、計算の依頼 */

import { comma } from '@lib/num/format';
import { Choice } from '@lib/ui/choice';
import { $, $$, setText } from '@lib/ui/dom';
import { reserveHeight } from '@lib/ui/keep-height';
import { ParamGroup } from '@lib/ui/param';
import { curData, paramsOf, request } from './compute';
import { type Data, frameAt, type Run } from './core';
import { ctxOf } from './data';
import { drawCanvas, drawRun, prepare } from './fig';
import { methodOf } from './methods';
import { METHOD_PARAMS } from './params';
import type { Playback } from './playback';
import { syncResult, szRow } from './result';
import { draw, MAX_DRAW, MIN_POINTS, type Mode, S, T } from './state';

/** 単独の表示が読むページの状態と、ほかの部分の操作（client.ts が渡す） */
export interface OneViewCtx {
  mainCv: HTMLCanvasElement;
  play: Playback;
  booted(): boolean;
  mode(): Mode;
  isDrawing(): boolean;
  paint(): void;
}

export function setSay(s: string): void {
  setText('#cl-say', s);
}

export function createOneView(c: OneViewCtx) {
  let run: Run | null = null;
  function paintOne(): void {
    if (c.isDrawing()) {
      drawCanvas(c.mainCv, draw.x, draw.y, draw.t);
      const cnt = $('#cl-cnt');
      cnt.textContent = `${comma(draw.x.length)} / ${comma(MAX_DRAW)} 点`;
      cnt.classList.toggle('max', draw.x.length >= MAX_DRAW);
      setSay('');
      return;
    }
    if (!run) return;
    const fi = frameAt(run, T.ms),
      fr = run.frames[fi];
    drawRun(c.mainCv, run, fi, { regions: S.regions });
    setSay(fr.say);
    for (const b of $$('.cl-step')) b.setAttribute('aria-pressed', String(Number(b.dataset.st) === fr.st));
  }

  /* ---------- 単独: 計算結果としくみ ---------- */
  function syncLegend(): void {
    const host = $('#cl-lg');
    host.textContent = '';
    if (c.isDrawing()) {
      addKey(host, 'dot', '色ごとのまとまりが正解');
      return;
    }
    const M = methodOf(S.m);
    for (const [cls, t] of M.leg) addKey(host, cls, t);
  }
  function addKey(host: HTMLElement, cls: string, t: string): void {
    const s = document.createElement('span'),
      i = document.createElement('i');
    s.className = 'stag';
    i.className = `cl-k ${cls}`;
    i.setAttribute('aria-hidden', 'true');
    s.append(i, t);
    host.append(s);
  }
  /* 大きさの行の数はクラスタの数で変わり、下のパネルが動く。表示する最大（8 個とその他）の高さを取っておく */
  reserveHeight($('#o-sz'), [Array.from({ length: 9 }, (_, i) => szRow(i < 8 ? i : -1, 1, '100,000')).join('')], {
    html: true,
  });
  function syncSteps(r: Run): void {
    const host = $('#cl-steps'),
      steps = methodOf(S.m).steps,
      first = new Map<number, number>(),
      lastF = new Map<number, number>();
    r.frames.forEach((f, i) => {
      if (!first.has(f.st)) first.set(f.st, i);
      lastF.set(f.st, i);
    });
    host.textContent = '';
    steps.forEach(([h, t], st) => {
      const b = document.createElement('button'),
        cv = document.createElement('canvas'),
        tt = document.createElement('span'),
        no = document.createElement('b'),
        sp = document.createElement('span');
      b.type = 'button';
      b.className = 'how-c cl-step';
      b.dataset.st = String(st);
      b.setAttribute('aria-pressed', 'false');
      tt.className = 'how-h';
      no.className = 'how-n';
      no.textContent = String(st + 1);
      sp.className = 'how-p';
      tt.append(no, h);
      sp.textContent = t;
      b.append(cv, tt, sp);
      host.append(b);
    });
    /* 絵は全部のカードを並べて幅が決まってから描く */
    $$<HTMLButtonElement>('.cl-step', host).forEach((b, st) => {
      const cv = $<HTMLCanvasElement>('canvas', b),
        a = first.get(st);
      if (a === undefined) {
        /* その段階が起きなかったとき（ノイズなしなど）は最後の図を出す */
        b.disabled = true;
        drawRun(cv, r, r.frames.length - 1, { thumb: true });
        return;
      }
      const z = lastF.get(st) as number;
      drawRun(cv, r, st === 0 ? z : Math.round((a + z) / 2), { thumb: true });
      b.addEventListener('click', () => {
        c.play.setPlay(false);
        c.play.seek(a ? r.t[a - 1] + 0.01 : 0);
      });
    });
  }
  let wantOne = 0;
  function loadOne(restart: boolean): void {
    const d = curData(),
      tk = ++wantOne;
    if (d.n < MIN_POINTS) {
      run = null;
      c.play.setPlay(false);
      prepare(c.mainCv);
      setSay(`点を ${MIN_POINTS} 個以上描画`);
      c.paint();
      return;
    }
    run = runIfSame(run, d);
    request(S.m, d, paramsOf(S.m, d), 0, true, (r) => {
      if (tk !== wantOne || c.mode() !== 'one') return;
      const keepEnd = !restart;
      run = r;
      syncResult(r);
      syncSteps(r);
      if (keepEnd) {
        T.ms = r.T;
        c.paint();
      } else if (c.isDrawing()) c.paint();
      else c.play.autoStart();
    });
    c.play.syncStatus();
  }
  /* 切り替えの間は前の図を残すが、別のデータの図は残さない */
  const runIfSame = (r: Run | null, d: Data): Run | null => (r && r.d.id === d.id && r.d.n === d.n ? r : null);
  /** パラメータの変更は最後の結果をすぐ見せる */
  function afterParam(): void {
    c.play.setPlay(false);
    loadOne(false);
  }

  const METHOD_KEYS = METHOD_PARAMS.map((d) => d.k);
  let syncing = false;
  const pgM = new ParamGroup<string>(
    METHOD_PARAMS,
    (v, k) => {
      if (!c.booted() || !k || syncing) return;
      paramsOf(S.m, curData())[k] = v[k];
      afterParam();
    },
    null,
    { save: false },
  );
  const CHOICE_KEYS = ['init', 'cov'];
  const chs: Record<string, Choice<string>> = Object.fromEntries(
    CHOICE_KEYS.map((k) => [
      k,
      new Choice<string>($(`#p-${k}`), (v) => {
        if (!c.booted()) return;
        paramsOf(S.m, curData())[k] = Number(v);
        afterParam();
      }),
    ]),
  );
  function syncParams(): void {
    const d = curData(),
      keys = d.n >= MIN_POINTS && c.mode() === 'one' ? methodOf(S.m).keys : [],
      p = d.n >= MIN_POINTS ? paramsOf(S.m, d) : {},
      def = d.n >= MIN_POINTS ? methodOf(S.m).def(ctxOf(d)) : {};
    syncing = true;
    for (const k of METHOD_KEYS) {
      const on = keys.includes(k);
      $(`#p-${k}`).hidden = !on;
      if (on) {
        pgM.update(k, { v: def[k] });
        pgM.set(k, p[k], { silent: true });
      } else pgM.set(k, pgM.def(k).v, { silent: true });
    }
    for (const k of CHOICE_KEYS) {
      const on = keys.includes(k);
      $(`#p-${k}`).hidden = !on;
      if (on) chs[k].set(String(p[k]));
    }
    syncing = false;
    $('#cl-par').hidden = !keys.length;
  }
  /** 階層の切断線で選んだクラスタの数を、行と結果へ反映する */
  function setCut(k: number): void {
    const p = paramsOf(S.m, curData());
    if (p.k === k) return;
    p.k = k;
    syncing = true;
    pgM.set('k', k, { silent: true });
    syncing = false;
    afterParam();
  }

  return {
    run: (): Run | null => run,
    /** 前の図を捨てる */
    clear(): void {
      run = null;
    },
    /** 計算の途中の結果を受け取らない */
    cancel(): void {
      wantOne++;
    },
    paint: paintOne,
    load: loadOne,
    syncLegend,
    syncSteps,
    syncParams,
    setCut,
  };
}
