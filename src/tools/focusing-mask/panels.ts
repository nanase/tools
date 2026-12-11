/**
 * フォーカシングマスクのページの、入力で決まる図: マスクの正面、ピントの目盛りと値のボタン、読み値と HFD の
 * グラフ、横から見た光の通り道
 */

import { pixelRatio } from '@lib/gfx/canvas';
import type { Choice } from '@lib/ui/choice';
import { $, setHtml as html, setText as txt } from '@lib/ui/dom';
import { reserveHeight } from '@lib/ui/keep-height';
import { reading } from './geometry';
import { type MaskKind, rasterize } from './mask';
import { MASKS, sig, TH0 } from './params';
import { type Beam, type Curve, fscSvg, gpSvg, niceMax, raySvg, sgn } from './plot';
import { V } from './state';
import { GP_L1, sg3 } from './text';

/** 読み値（幾何光学）。トライは扇ごと、ほかは 1 つ */
export const readAt = (z: number) => reading(V.C.kind, V.S, V.C.D, V.C.f, z).v;

interface Hooks {
  gv$: Choice<'both' | 'one'>;
  /** 斜めの格子の角度（度） */
  th(): number;
  /** マスクにする画像を読み込んだか */
  hasMaskImage(): boolean;
}

export function createPanels(hooks: Hooks) {
  const fsc = $<SVGSVGElement>('#fsc'),
    focB = $('#foc-b'),
    mfc = $<HTMLCanvasElement>('#mf-c');

  /** マスクの正面（板は濃い灰色、開いた所は明るい灰色、外は透明） */
  function drawMask(): void {
    const whole = V.C.kind === 'image' && !!V.C.m.whole,
      n = Math.round(132 * pixelRatio(2)),
      a = rasterize(n, V.C.sc, V.C.m),
      ctx = mfc.getContext('2d');
    if (!ctx) return;
    mfc.width = mfc.height = n;
    const im = ctx.createImageData(n, n);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const x = -1 + ((i + 0.5) * 2) / n,
          y = 1 - ((j + 0.5) * 2) / n,
          /* 板: 円い口の外側の縁。開口全体として使う画像は正方形のまま */
          plate = whole ? 1 : Math.max(0, Math.min(1, (1.06 - Math.hypot(x, y)) * (n / 2) + 0.5)),
          t = a[j * n + i],
          q = (j * n + i) * 4;
        im.data[q] = 0x2b + (0xd5 - 0x2b) * t;
        im.data[q + 1] = 0x32 + (0xd9 - 0x32) * t;
        im.data[q + 2] = 0x37 + (0xd3 - 0x37) * t;
        im.data[q + 3] = 255 * plate;
      }
    ctx.putImageData(im, 0, 0);
    const D: Record<MaskKind, string> = {
      none: '<b>マスクなし</b>。星像の大きさだけが手がかりで、ピントの手前と奥で同じ形になります。',
      bahtinov:
        '<b>バーティノフマスク</b>（P. Bahtinov、2005）。半円の格子が中央の光条を、四分円 2 つの格子が X 字の光条を作ります。ピントが合うと中央の光条が X の交点を通ります。',
      tri: '<b>トライ・バーティノフマスク</b>（C. Y. Tan、2016）。120° ずつの扇 3 つにバーティノフの模様を置きます。光軸がずれていると 3 組が同時には合いません。',
      carey:
        '<b>キャリー・マスク</b>（2009）。四分円 4 つの斜めの格子が、開きの違う 2 つの X 字の光条を作ります。ピントが合うと 2 つの X が対称に重なります。',
      hartmann:
        '<b>ハルトマンマスク</b>。3 つの穴の像が、ピントが合うと 1 つに重なります。三角形の向きで手前か奥かが分かります。',
      scheiner: '<b>シャイナーの円板</b>（C. Scheiner、1619）。2 つの穴の像が、ピントが合うと 1 つに重なります。',
      jwst: '<b>JWST の主鏡</b>。六角形 18 枚の鏡の縁が 6 本の大きな光条を、副鏡の縦の支柱が横の細い光条を作ります。口径は外接円の径です。',
      image: hooks.hasMaskImage()
        ? '<b>画像のマスク</b>。白（または黒）の所が光を通します。'
        : '<b>画像のマスク</b>。画像を選ぶか、左の円にドロップしてください。白（または黒）の所が光を通します。',
    };
    html('#mf-d', D[V.C.kind]);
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

  /** 横から見た光の通り道: 区画を重心の上下で 2 つに分け、縦の範囲を合わせる */
  function drawRay(): void {
    const c = V.C,
      up: Beam = { cls: 'b1', y0: 1, y1: -1 },
      lo: Beam = { cls: 'b2', y0: 1, y1: -1 };
    /* 区画が 1 つ（マスクなし・JWST・画像）なら開口の全体を 1 つの光束にする */
    const one = V.S.length === 1;
    for (const s of V.S) {
      if (s.w <= 0) continue;
      const b = one || s.c[1] >= 0 ? up : lo;
      b.y0 = Math.min(b.y0, s.y0);
      b.y1 = Math.max(b.y1, s.y1);
    }
    const beams = [up, lo].filter((b) => b.y1 > b.y0);
    html('#ray', raySvg(beams, (V.dz / c.R) * 60));
    const T: Record<MaskKind, [string, string]> = {
      none: ['開口の全体', ''],
      bahtinov: ['上半分（X 字の光条）', '下半分（中央の光条）'],
      tri: ['上の区画', '下の区画'],
      carey: ['上の 2 区画', '下の 2 区画'],
      hartmann: ['上の穴', '下の 2 つの穴'],
      scheiner: ['上の穴', '下の穴'],
      jwst: ['開口の全体', ''],
      image: ['開口の全体', ''],
    };
    const [a, b] = T[c.kind];
    txt('#ray-t1', a);
    txt('#ray-t2', b);
    $('#ray-l2').hidden = !b;
  }

  return { drawMask, drawStatic, drawGraph };
}
