/**
 * フォーカシングマスクのページの、入力で決まる図: マスクの正面、ピントの目盛りと値のボタン、読み値と HFD の
 * グラフ、横から見た光の通り道
 */

import type { Choice } from '@lib/ui/choice';
import { $, setHtml as html, setText as txt } from '@lib/ui/dom';
import { reserveHeight } from '@lib/ui/keep-height';
import { sectionAt, uppers } from './geometry';
import { beamsOf } from './light-path';
import { keyOf } from './mask';
import { keepLast } from './mask-plate';
import { maskView } from './mask-view';
import { MASKS, type ScopeKind, sig, TH0 } from './params';
import { type Curve, fscSvg, gpSvg, niceMax, sgn } from './plot';
import { rayView } from './scope-view';
import { readAt, V } from './state';
import { allMaskNotes, beamNames, GP_L1, maskNote, sg3 } from './text';

/** 入力で決まる図が読むページの状態と、ほかの部分の操作（client.ts が渡す） */
export interface PanelsCtx {
  gv$: Choice<'both' | 'one'>;
  /** 望遠鏡の形式 */
  form(): ScopeKind;
  /** 斜めの格子の角度（度） */
  th(): number;
  /** マスクにする画像を読み込んだか */
  hasMaskImage(): boolean;
}

export function createPanels(hooks: PanelsCtx) {
  const ray = rayView($<HTMLCanvasElement>('#ray')),
    fsc = $<SVGSVGElement>('#fsc'),
    focB = $('#foc-b'),
    mfc = $<HTMLCanvasElement>('#mf-c'),
    front = maskView(mfc);

  function drawMask(): void {
    front({ sc: V.C.sc, m: V.C.m, form: hooks.form() });
    html('#mf-d', maskNote(V.C.kind, hooks.hasMaskImage()));
    mfc.setAttribute('aria-label', `${MASKS.find((x) => x[0] === V.C.kind)?.[1] ?? ''}の正面`);
  }

  /** 入力だけで決まる表示（目盛り・グラフ・光の通り道・ラベル） */
  function drawStatic(): void {
    const c = V.C;
    txt(
      '#v-mask',
      (MASKS.find((x) => x[0] === c.kind)?.[1] ?? '') + (TH0[c.kind] != null ? ` ${sig(hooks.th(), 3)}°` : ''),
    );
    txt('#v-D', `${sig(c.D, 4)} mm`);
    txt('#v-f', `${sig(c.f, 4)} mm`);
    txt('#v-N', `F/${sig(c.N, 3)}`);
    txt('#v-dz', `${sgn(V.dz)} µm`);
    txt('#v-see', `${sig(c.cam.see, 2)}″`);
    txt('#dz-v', sgn(V.dz));
    fsc.innerHTML = fscSvg(c.R, c.cfz, V.dz);
    fsc.setAttribute('aria-valuemin', String(-c.R));
    fsc.setAttribute('aria-valuemax', String(c.R));
    fsc.setAttribute('aria-valuenow', String(V.dz));
    fsc.setAttribute('aria-valuetext', `${sgn(V.dz)} µm`);
    const pre = [-0.75, -0.5, -0.25, -0.125, 0, 0.125, 0.25, 0.5, 0.75].map((k) => Math.round(k * c.R)),
      chips = pre
        .map(
          (v) =>
            `<button type="button" class="chip" data-v="${v}" aria-pressed="${v === V.dz}">${v ? sgn(v) : '0'}</button>`,
        )
        .join('');
    if (focB.innerHTML !== chips) focB.innerHTML = chips;
    drawGraph();
    drawRay();
  }

  /* マスクの説明は折り返す。どの説明が高くなる幅もあるので、候補すべてを入れて測り、いちばん高い説明の高さを取っておく */
  reserveHeight($('#mf-d'), allMaskNotes(), { html: true });
  /* グラフの上の凡例は折り返す。CH1 の文はマスクで変わるので、いちばん高くなる文の高さを取っておく */
  reserveHeight(
    $('#gp-lg'),
    Object.values(GP_L1).map(
      (t) =>
        (t ? `<span class="stag"><i class="sw"></i><span>${t}</span></span>` : '') +
        '<span class="stag"><i class="sw c2"></i>CH2 星像の大きさ HFD（マスクなし）</span><span class="stag">X <b>1000 µm/div</b></span>',
    ),
    { html: true },
  );
  function drawGraph(): void {
    const c = V.C,
      n = 81,
      zs = Array.from({ length: n }, (_, i) => -c.R + (2 * c.R * i) / (n - 1)),
      vals = zs.map((z) => readAt(z)),
      h0 = V.ref?.hfd ?? 3 * c.cam.pitch,
      hz = (z: number) => Math.sqrt(h0 * h0 + (Math.abs(z) / (c.N * Math.SQRT2)) ** 2),
      curves: Curve[] = [];
    let y1 = 0;
    const k = vals[0]?.length ?? 0;
    for (let j = 0; j < k; j++) {
      for (const v of vals) y1 = Math.max(y1, Math.abs(v[j]));
      curves.push({
        cls: j === 0 ? 't1' : j === 1 ? 't1 t1b' : 't1 t1c',
        ax: 1,
        pts: zs.map((z, i) => [z, vals[i][j]]),
      });
    }
    const hs = zs.map(hz),
      y2 = niceMax(Math.max(...hs) * 1.05);
    curves.unshift({ cls: 't2', ax: 2, pts: zs.map((z, i) => [z, hs[i]]) });
    y1 = niceMax(y1 * 1.05 || 1);
    html('#gp', gpSvg(c.R, c.cfz, y1, y2, curves, V.dz));
    $('#gp').parentElement?.classList.toggle('one', hooks.gv$.value === 'one');
    txt('#gp-t1', GP_L1[c.kind]);
    $('#gp-l1').hidden = !GP_L1[c.kind];
    txt('#gp-x', `Δz ${sig(c.R / 4, 3)} µm/div`);
    const r = readAt(V.dz);
    txt(
      '#gp-rd',
      `Δz ${sgn(V.dz)} µm${r.length ? ` · ${r.map((v) => `${sg3(v)} µm`).join(' · ')}` : ''} · HFD ${sig(hz(V.dz), 3, true)} µm`,
    );
  }

  const topsOf = keepLast<boolean[]>();
  /** 横から見た光の通り道: 区画を重心の上下で 2 色に分け、縦の範囲を光束にする */
  function drawRay(): void {
    const c = V.C,
      part = sectionAt(c.sc, c.m),
      tops = topsOf(keyOf([c.sc, c.m]), () => uppers(c.sc, c.m));
    ray({
      form: hooks.form(),
      sc: c.sc,
      m: c.m,
      beams: beamsOf(V.S, tops),
      tops,
      upper: (x, y) => tops[part(x, y)],
      z: Math.max(-1, Math.min(1, V.dz / c.R)),
    });
    const [a, b] = beamNames(c.kind, tops);
    txt('#ray-t1', a);
    txt('#ray-t2', b);
    $('#ray-l2').hidden = !b;
  }

  return { drawMask, drawStatic, drawGraph };
}
