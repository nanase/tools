/**
 * FM 音源のページの図: 波形・スペクトラム・時間変化とカーソルの読み値、代入した式、結線図の動き、エンベロープの小さな図。
 * 波形とスペクトラムは calc で 32 周期ぶんを計算し直す（エンベロープは掛けない）。時間変化は鍵を押して離す音をエンベロープ込みで計算する。
 * 状態（表示の設定・オペレータの値・鍵盤・強さ）は client.ts が持ち、initView に渡す
 */

import {
  ALGS,
  type Env,
  FB_LABEL,
  isCarrier,
  normGain,
  noteOf,
  type Patch,
  PTS,
  WAVES,
  waveOf,
} from '@lib/acoustics/fm/synth';
import { spectra } from '@lib/dsp/fft';
import { noteHz } from '@lib/music/note';
import { toDb } from '@lib/num/db';
import { fmt, fmtR, minus, plain } from '@lib/num/format';
import { DOT, symMn } from '@lib/page/mathml';
import { $, $$, setHtml as html, setText as txt } from '@lib/ui/dom';
import { DV } from '@lib/ui/scope';
import { svgPt } from '@lib/ui/svg-point';
import { cssVars } from '@lib/ui/theme';
import type { FmAudio } from './audio';
import { BOX_H, fillOf, modW } from './diagram';
import { OPS } from './params';

/* 表示窓: 10 × 4 div（400 × 160）。波形の振幅 0 は中央、スペクトラムは上端が 0 dBFS で 20 dB/div */
const W = 10 * DV,
  H = 4 * DV,
  MID = H / 2,
  DB_DIV = 20;
/** スペクトラムに使う周期の数（1 周期 PTS 点、計 16384 点） */
const SP_PER = 32,
  N = SP_PER * PTS;

export type View = 'yt' | 'sp' | 'tv';

const fmtI = (v: number) => `I ${plain(v, 3)}`;
const fmtL = (v: number) => `${minus(String(v))} dB`;

/** ADSR の小さな図（56 × 24）。時間は対数に近い幅、大きさは直線 */
const segW = (t: number) => 2 + (11 * Math.log10(1 + t * 100)) / Math.log10(1001);
export function envPath(e: Env): string {
  const s = e.sl / 100,
    y = (v: number) => (22 - 20 * v).toFixed(1),
    wa = segW(e.ar),
    wd = segW(e.dr),
    wr = segW(e.rr),
    k = 54 / (wa + wd + 10 + wr);
  /* 各段の始まりの x: アタック・ディケイ・サステイン（幅 10 で一定）・リリース */
  const x1 = 1 + wa * k,
    x2 = x1 + wd * k,
    x3 = x2 + 10 * k;
  let d = `M1 ${y(0)}L${x1.toFixed(1)} ${y(1)}`;
  for (let i = 1; i <= 8; i++)
    d += `L${(x1 + (i / 8) * wd * k).toFixed(1)} ${y(s + (1 - s) * Math.exp(-6.9 * (i / 8)))}`;
  d += `L${x3.toFixed(1)} ${y(s)}`;
  for (let i = 1; i <= 8; i++) d += `L${(x3 + (i / 8) * wr * k).toFixed(1)} ${y(s * Math.exp(-6.9 * (i / 8)))}`;
  return d;
}

const VIEW_NAME: Record<View, string> = { yt: '波形', sp: 'スペクトル', tv: '時間変化' };
const VIEW_ID: Record<View, string> = { yt: 'w', sp: 's', tv: 't' };

/** 図が読む状態（client.ts の持つもの） */
export interface ViewCtx {
  /** 表示の設定と、カーソルの位置（表示窓の x・y。外なら cur は null） */
  O: {
    alg: number;
    view: View;
    per: number;
    rng: number;
    hm: number;
    span: number;
    vh: number;
    cur: number | null;
    cy: number;
  };
  /** オペレータの値（周波数比・変調指数・出力レベル） */
  OV: { r: number[]; i: number[]; l: number[] };
  /** 鍵盤で選んでいる音（MIDI のノート番号） */
  KB: { n: number };
  /** 強さ（1〜127） */
  S: { vel: number };
  audio: FmAudio;
  patch: () => Patch;
  f0: () => number;
}

export function initView(ctx: ViewCtx) {
  const { O, OV, KB, S, audio, patch, f0 } = ctx;
  /** 計算した 32 周期ぶんの出力と、そのスペクトラム（dB） */
  let wave = new Float64Array(N),
    spec = new Float32Array(N / 2 + 1);

  /** 結線図の箱の下に添える値 */
  const notes = () =>
    OPS.map((_, k) => `×${plain(OV.r[k], 3)} · ${isCarrier(O.alg, k) ? fmtL(OV.l[k]) : fmtI(OV.i[k])}`);

  /** 32 周期ぶんの出力とスペクトラムを計算し直す（時間変化は次に描くときに計算し直す） */
  function calc(p: Patch): void {
    wave = waveOf(p, SP_PER, S.vel / 127, f0());
    const px = new Float32Array(N / 2 + 1);
    spectra(wave, wave, N, 'bh', px, new Float32Array(N / 2 + 1));
    spec = px;
    tvKey = '';
  }

  /* ---------- 波形 ---------- */
  const vds = (v: number) => minus(String(Number(v.toPrecision(3))));
  const signed = (v: number, d = 3) => (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v).toFixed(d);
  const wy = (v: number) => MID - (v / O.rng) * MID;

  function drawWave(): void {
    const n = O.per * PTS,
      k = W / n,
      y = (v: number) => Math.max(-400, Math.min(H + 400, wy(v))).toFixed(1);
    let d = '';
    if (n <= 1600) for (let i = 0; i <= n; i++) d += `${i ? 'L' : 'M'}${(i * k).toFixed(2)} ${y(wave[i])}`;
    else
      for (let j = 0; j < 2 * W; j++) {
        const i0 = Math.floor(j / (2 * k)),
          i1 = Math.min(n, Math.floor((j + 1) / (2 * k)));
        let lo = Infinity,
          hi = -Infinity;
        for (let i = i0; i <= i1; i++) {
          lo = Math.min(lo, wave[i]);
          hi = Math.max(hi, wave[i]);
        }
        d += `${d ? 'L' : 'M'}${j / 2} ${y(hi)}L${j / 2} ${y(lo)}`;
      }
    $('#w-t1').setAttribute('d', d);
    const f0 = noteHz(KB.n),
      hd = O.per / f0 / 10,
      vd = O.rng / 2;
    let a = '';
    for (let i = 0; i <= 10; i += 2)
      a += `<text x="${i * DV}" y="${H + 17}" text-anchor="middle">${i ? fmt(i * hd, 's', 3) : '0'}</text>`;
    for (let j = 0; j <= 4; j++) {
      const v = (2 - j) * vd;
      a += `<text x="-10" y="${j * DV + 4}" text-anchor="end">${v === 0 ? '0' : (v > 0 ? '+' : '') + vds(v)}</text>`;
    }
    a += `<path class="mk1" d="M-8 ${MID - 5}L-1 ${MID}L-8 ${MID + 5}Z"/>`;
    html('#w-axes', a);
    txt('#w-vd', vds(vd));
    txt('#w-hd', fmt(hd, 's', 3));
    txt('#w-f0', fmt(f0, 'Hz', 4));
    let pk = 0;
    for (let i = 0; i <= n; i++) pk = Math.max(pk, Math.abs(wave[i]));
    $('#w-svg').setAttribute(
      'aria-label',
      `出力の波形。基本周波数 ${fmt(f0, 'Hz')} の ${O.per} 周期ぶん、ピーク ${plain(pk, 3)}。縦軸 ${vds(vd)}/div、横軸 ${fmt(hd, 's', 3)}/div。`,
    );
  }

  /* ---------- スペクトラム ---------- */
  /** 横軸の右端の bin（基本周波数の hm 倍） */
  const kMax = () => SP_PER * O.hm;
  const sy = (db: number) => Math.max(-4, Math.min(H + 4, (-db / DB_DIV) * DV));

  function drawSpec(): void {
    const km = kMax(),
      k = W / km;
    let d = '';
    for (let j = 0; j < 2 * W; j++) {
      const i0 = Math.ceil(j / (2 * k)),
        i1 = Math.min(km, Math.floor((j + 1) / (2 * k)));
      let hi = -Infinity;
      for (let i = i0; i <= i1; i++) hi = Math.max(hi, spec[i]);
      if (hi > -Infinity) d += `${d ? 'L' : 'M'}${j / 2} ${sy(toDb(hi)).toFixed(1)}`;
    }
    $('#s-t1').setAttribute('d', d);
    const f0 = noteHz(KB.n);
    let a = '';
    for (let i = 0; i <= 10; i += 2) {
      const f = (i / 10) * O.hm * f0;
      a += `<text x="${i * DV}" y="${H + 17}" text-anchor="middle">${i ? fmt(f, 'Hz', 3) : '0'}</text>`;
    }
    for (let j = 0; j <= 4; j++)
      a += `<text x="-10" y="${j * DV + 4}" text-anchor="end">${j ? minus(String(-j * DB_DIV)) : '0'}</text>`;
    html('#s-axes', a);
    txt('#s-x', `0–${fmt(O.hm * f0, 'Hz', 3)}`);
    $('#s-svg').setAttribute(
      'aria-label',
      `出力のスペクトル。横軸 0 から ${fmt(O.hm * f0, 'Hz', 3)}（基本周波数の ${O.hm} 倍）、縦軸 0 から −80 dBFS。`,
    );
  }

  /* ---------- 時間変化 ---------- */
  /** 時間変化の画像の大きさ（列 = 時間、行 = 周波数） */
  const TV_COLS = 200,
    TV_ROWS = 160,
    /** 下端の大きさ [dB] */
    TV_DB = -80;
  /** 計算した大きさ（dB、行 × 列。行 0 が上端）と、計算した条件 */
  let tvDb = new Float32Array(TV_COLS * TV_ROWS),
    tvKey = '';
  const tvCanvas = document.createElement('canvas');
  tvCanvas.width = TV_COLS;
  tvCanvas.height = TV_ROWS;
  /** 画面の色（#rrggbb）を [r, g, b] に */
  function rgbOf(name: string): [number, number, number] {
    const c = cssVars()(name),
      m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c);
    return m ? [Number.parseInt(m[1], 16), Number.parseInt(m[2], 16), Number.parseInt(m[3], 16)] : [242, 194, 48];
  }
  /** 鍵を押して span の 3/4 で離す音を、短い区間ごとの周波数の大きさにする */
  function calcTv(): void {
    const p = patch(),
      f = f0(),
      T = O.span,
      fmax = O.vh * f,
      sr = Math.min(96000, Math.max(16000, 4 * fmax));
    let M = 256;
    while (M < 8192 && sr / M > f / 8) M *= 2;
    const hop = (T * sr) / TV_COLS,
      len = Math.ceil(T * sr) + M,
      /* 窓の中心が列の時刻になるように、頭に M/2 の無音を置く */
      sig = new Float32Array(len + M / 2);
    sig.set(noteOf(p, f, sr, len, S.vel / 127, 0.75 * T), M / 2);
    const pa = new Float32Array(M / 2 + 1),
      pb = new Float32Array(M / 2 + 1),
      out = new Float32Array(TV_COLS * TV_ROWS),
      put = (col: number, pw: Float32Array) => {
        for (let r = 0; r < TV_ROWS; r++) {
          const lo = ((1 - (r + 1) / TV_ROWS) * fmax * M) / sr,
            hi = ((1 - r / TV_ROWS) * fmax * M) / sr;
          let m = 0;
          for (let b = Math.max(0, Math.floor(lo)); b <= Math.min(M / 2, Math.ceil(hi)); b++) m = Math.max(m, pw[b]);
          out[r * TV_COLS + col] = toDb(m);
        }
      };
    for (let c = 0; c < TV_COLS; c += 2) {
      const a = Math.round(c * hop),
        b = Math.round((c + 1) * hop);
      spectra(sig.subarray(a, a + M), sig.subarray(b, b + M), M, 'hann', pa, pb);
      put(c, pa);
      if (c + 1 < TV_COLS) put(c + 1, pb);
    }
    tvDb = out;
  }
  function drawTv(): void {
    const f = f0(),
      key = `${O.span}|${O.vh}|${f}|${S.vel}`;
    if (tvKey !== key) {
      calcTv();
      tvKey = key;
      const g = tvCanvas.getContext('2d');
      if (g) {
        const img = g.createImageData(TV_COLS, TV_ROWS),
          [r, gg, b] = rgbOf('--ch1');
        for (let i = 0; i < tvDb.length; i++) {
          const u = Math.max(0, Math.min(1, (tvDb[i] - TV_DB) / -TV_DB));
          img.data.set([r, gg, b, Math.round(255 * u)], i * 4);
        }
        g.putImageData(img, 0, 0);
        $('#t-img').setAttribute('href', tvCanvas.toDataURL());
      }
    }
    const fmax = O.vh * f;
    $('#t-off').setAttribute('d', `M${0.75 * W} 0V${H}`);
    let a = '';
    for (let i = 0; i <= 10; i += 2)
      a += `<text x="${i * DV}" y="${H + 17}" text-anchor="middle">${i ? fmt((i / 10) * O.span, 's', 3) : '0'}</text>`;
    for (let j = 0; j <= 4; j++)
      a += `<text x="-10" y="${j * DV + 4}" text-anchor="end">${j === 4 ? '0' : fmt(((4 - j) / 4) * fmax, 'Hz', 3)}</text>`;
    html('#t-axes', a);
    txt('#t-x', `0–${fmt(O.span, 's', 3)}`);
    txt('#t-y', `0–${fmt(fmax, 'Hz', 3)}`);
    $('#t-svg').setAttribute(
      'aria-label',
      `出力の時間変化。横軸 0 から ${fmt(O.span, 's', 3)}（${fmt(0.75 * O.span, 's', 3)} で鍵を離す）、縦軸 0 から ${fmt(fmax, 'Hz', 3)}。明るいほど大きい。`,
    );
  }

  function draw(): void {
    if (O.view === 'yt') drawWave();
    else if (O.view === 'sp') drawSpec();
    else drawTv();
    cursor();
  }

  function showView(): void {
    $('#v-yt').hidden = O.view !== 'yt';
    $('#v-sp').hidden = O.view !== 'sp';
    $('#v-tv').hidden = O.view !== 'tv';
    txt('#hd-wave', VIEW_NAME[O.view]);
    O.cur = null;
    draw();
  }

  /* ---------- カーソルの読み値 ---------- */
  function cursor(): void {
    const id = VIEW_ID[O.view],
      x = O.cur;
    for (const v of ['w', 's', 't']) if (v !== id) $(`#${v}-cur`).setAttribute('d', '');
    if (x === null) {
      $(`#${id}-cur`).setAttribute('d', '');
      txt(`#${id}-rd`, '');
      return;
    }
    if (O.view === 'sp') {
      /* 近くの山（±4 bin）に合わせる */
      const km = kMax(),
        c = Math.round((x / W) * km);
      let b = c;
      for (let i = Math.max(0, c - 4); i <= Math.min(km, c + 4); i++) if (spec[i] > spec[b]) b = i;
      const xb = (b / km) * W,
        db = toDb(spec[b]);
      $('#s-cur').setAttribute('d', `M${xb.toFixed(1)} 0V${H}`);
      txt(
        '#s-rd',
        `f ${b ? fmtR((b / SP_PER) * f0(), 'Hz', 4) : '0 Hz'}   CH1 ${db < -150 ? '−∞' : minus(db.toFixed(2))} dBFS`,
      );
    } else if (O.view === 'tv') {
      const col = Math.min(TV_COLS - 1, Math.floor((x / W) * TV_COLS)),
        row = Math.min(TV_ROWS - 1, Math.max(0, Math.floor((O.cy / H) * TV_ROWS))),
        db = tvDb[row * TV_COLS + col],
        f = (1 - (row + 0.5) / TV_ROWS) * O.vh * f0();
      $('#t-cur').setAttribute('d', `M${x.toFixed(1)} 0V${H}M0 ${O.cy.toFixed(1)}H${W}`);
      txt(
        '#t-rd',
        `t ${fmtR(((col + 0.5) / TV_COLS) * O.span, 's', 3)}   f ${fmtR(f, 'Hz', 3)}   ${db < -150 ? '−∞' : minus(db.toFixed(1))} dB`,
      );
    } else {
      const n = O.per * PTS,
        i = Math.round((x / W) * n),
        t = i / PTS / f0();
      $('#w-cur').setAttribute('d', `M${x.toFixed(1)} 0V${H}`);
      txt('#w-rd', `t ${i ? fmtR(t, 's', 4) : '0'}   CH1 ${signed(wave[i])}`);
    }
  }
  for (const svg of [$<SVGSVGElement>('#w-svg'), $<SVGSVGElement>('#s-svg'), $<SVGSVGElement>('#t-svg')]) {
    svg.addEventListener('pointermove', (e) => {
      const p = svgPt(svg, e);
      if (!p) return;
      O.cur = p.x >= 0 && p.x <= W && p.y >= 0 && p.y <= H ? p.x : null;
      O.cy = p.y;
      cursor();
    });
    svg.addEventListener('pointerleave', () => {
      O.cur = null;
      cursor();
    });
  }

  /* ---------- 代入した式 ---------- */
  const mn = (s: string) => `<mn>${s}</mn>`;
  const sOf = (k: number) => symMn('s', k + 1);
  function subst(p: Patch): void {
    const { e, c } = ALGS[p.alg];
    let h = '';
    for (let k = 0; k < 4; k++) {
      let m = '';
      for (const [j, t] of e) if (t === k) m += `<mo>+</mo>${mn(plain(p.a[j], 3))}${sOf(j)}`;
      if (k === 0 && p.fb)
        m += `<mo>+</mo><mrow>${mn(FB_LABEL[p.fb])}</mrow><msub><mover><mi>s</mi><mo>&#x2015;</mo></mover><mn>1</mn></msub>`;
      h += `<math display="block">${sOf(k)}<mo>=</mo><mi>${WAVES[p.w[k]][2]}</mi><mo>&#x2061;</mo><mrow><mo>(</mo><mn>2</mn><mi>π</mi>${DOT}${mn(plain(p.r[k] * f0() + (p.dt?.[k] ?? 0), 6))}<mi>t</mi>${m}<mo>)</mo></mrow></math>`;
    }
    const ng = normGain(p),
      sum = c.map((k) => `${mn(plain(p.a[k], 4, true))}${sOf(k)}`).join('<mo>+</mo>');
    h += `<math display="block"><mi>y</mi><mo>=</mo>${ng === 1 ? sum : `${mn(plain(ng, 4, true))}<mrow><mo>(</mo>${sum}<mo>)</mo></mrow>`}</math>`;
    html('#subst', h);
  }

  /* ---------- 結線図の動き ---------- */
  /* 鳴っている間は、最後に鳴り始めた音のエンベロープを掛けて、線の太さと塗りの高さだけを書き換える */
  let liveRaf = 0;
  function live(): void {
    cancelAnimationFrame(liveRaf);
    liveRaf = 0;
    const lv = audio.now() !== null ? audio.lv : null,
      a = patch().a,
      svg = $('#alg-svg');
    for (const el of $$<SVGPathElement>('.d-m', svg)) {
      const j = Number(el.dataset.j);
      el.style.strokeWidth = modW(a[j] * (lv?.[j] ?? 1)).toFixed(2);
    }
    for (const el of $$<SVGRectElement>('.d-lv', svg)) {
      const k = Number(el.dataset.k),
        h = (BOX_H - 2) * fillOf(a[k] * (lv?.[k] ?? 1));
      el.setAttribute('y', (Number(el.dataset.b) - h).toFixed(2));
      el.setAttribute('height', h.toFixed(2));
    }
    if (lv) liveRaf = requestAnimationFrame(live);
  }
  /** 音を鳴らし始めたら、少しあとから結線図を動かす（worklet からエンベロープの大きさが届くのを待つ） */
  const kick = () => {
    if (!liveRaf) setTimeout(live, 50);
  };

  return { notes, calc, draw, showView, subst, live, kick };
}
