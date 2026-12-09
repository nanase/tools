/**
 * ギターのページの図: 指板の図・弦の一覧・計算結果・胴の応答・音の波形。
 * 指板の図で弦を弾く・押さえ直す・弾く位置を動かす操作と、弦の一覧の操作を受ける（弾くのは play.ts へ渡す）
 */

import { admittance, pressure } from '@lib/acoustics/guitar/body';
import type { BodyDesc, PluckMsg, VibSpec } from '@lib/acoustics/guitar/engine';
import type { Pluck } from '@lib/acoustics/guitar/model';
import { bendRatio, type Guitar, type Modes, type PluckSpec, pluckOf, t60 } from '@lib/acoustics/guitar/model';
import { betaOf, f1Of, matOf, type StringSpec, tuningOf } from '@lib/acoustics/guitar/strings';
import { WaveJobs } from '@lib/acoustics/wave-job';
import { WaveView } from '@lib/acoustics/wave-view';
import { noteHz, noteName } from '@lib/music/note';
import { C, cabs } from '@lib/num/complex';
import { ampDb } from '@lib/num/db';
import { fmt, fmtR, minus, plain, ro } from '@lib/num/format';
import type { Choice } from '@lib/ui/choice';
import { $, esc, setHtml as html, setText as txt } from '@lib/ui/dom';
import type { ParamGroup } from '@lib/ui/param';
import { bindWindowCursor } from '@lib/ui/scope-input';
import type { GuitarAudio } from './audio';
import { Neck } from './neck';
import { POS } from './params';
import { BH, bodyPlot, fAtX, Y1_TOP, Y2_TOP } from './plot';
import { type Job, renderPluck } from './worker';

/** 図が読むページの状態と、ほかの部分の操作（client.ts が渡す） */
export interface ViewCtx {
  S: { readonly last: { readonly si: number; readonly fret: number } };
  specs: () => StringSpec[];
  audio: GuitarAudio;
  /** 模型（設定を変えるたびに作り直す） */
  M: { readonly G: Guitar; readonly BD: BodyDesc };
  modes: (si: number, fret: number) => Modes;
  posOf: (si: number) => number;
  pluckSpec: (si: number, amp?: number) => PluckSpec;
  msgOf: (si: number, m: Modes, pl: Pluck, frets: readonly (number | null)[], vib?: VibSpec) => PluckMsg;
  handFrets: () => (number | null)[];
  nowS: () => number;
  P1: ParamGroup<string>;
  syncStrRows: () => void;
  selI: () => number;
  pluck: (si: number, fret: number | null, gain?: number) => void;
  tun: Choice<string>;
  sel: Choice<string>;
  nv: Choice<'blur' | 'slow'>;
  ex: Choice<string>;
  sl: Choice<string>;
}

export function createView(c: ViewCtx) {
  const {
    S,
    specs,
    audio,
    M,
    modes,
    posOf,
    pluckSpec,
    msgOf,
    handFrets,
    nowS,
    P1,
    syncStrRows,
    selI,
    pluck,
    tun,
    sel,
    nv,
    ex,
    sl,
  } = c;

  /* ---------- 指板 ---------- */
  const neck = new Neck($<SVGSVGElement>('#neck'), {
    onPluck: (si, fret, gain) => void pluck(si, fret, gain),
    onBend: (si, fret, delta, u) => {
      const r = bendRatio(M.G.str[si], M.G.L, fret, delta, u);
      audio.bend(si, r);
      return 1200 * Math.log2(r);
    },
    /* 弾く位置を図の上で動かす（数値の行と同じく保存する） */
    onPos: (mm) => P1.set('pos', Math.round(Math.min(POS.max, Math.max(POS.min, mm)))),
    now: nowS,
  });
  neck.setMode(nv.value);
  neck.setExag(Number(ex.value));
  neck.setSlow(Number(sl.value));
  function neckBar(): void {
    $('#sl-row').hidden = nv.value !== 'slow';
    txt('#nk-ex', `×${ex.value}`);
    txt('#nk-tm', nv.value === 'slow' ? `スロー 1/${sl.value}` : '実時間（残像）');
  }

  /* ---------- 弦の一覧 ---------- */
  const cents = (f: number, n: number) => 1200 * Math.log2(f / noteHz(n));
  const signed = (v: number, d = 1) => (v >= 0.05 ? '+' : v <= -0.05 ? '−' : '±') + Math.abs(v).toFixed(d);
  function table(): void {
    const notes = tuningOf(tun.value).notes;
    let h = '';
    for (let i = 0; i < 6; i++) {
      const sp = specs()[i],
        /* 胴と結合したあとの第 1 部分音（垂直の偏波） */
        f = modes(i, 0).w[0] / (2 * Math.PI),
        c = cents(f, notes[i]);
      h += `<tr data-i="${i}" aria-selected="${i === selI()}"><td>${i + 1}</td><td>${noteName(notes[i])}</td><td>${esc(matOf(sp.m).name)}</td><td>${(sp.d * 1000).toFixed(3)}</td><td>${sp.T.toFixed(1)} N</td><td>${fmtR(f, 'Hz', 4)}</td><td class="${Math.abs(c) > 5 ? 'off' : ''}">${signed(c)}</td></tr>`;
    }
    html('#stab tbody', h);
  }
  $('#stab').addEventListener('click', (e) => {
    const tr = (e.target as Element).closest<HTMLElement>('tr[data-i]');
    if (!tr) return;
    sel.set(tr.dataset.i as string);
    syncStrRows();
    table();
  });
  sel.root.addEventListener('click', () => queueMicrotask(table));

  /* ---------- 計算結果 ---------- */
  const sci = (v: number) => {
    const e = Math.floor(Math.log10(Math.abs(v)));
    return `${(v / 10 ** e).toFixed(2)}<span class="u">× 10<sup>${minus(String(e))}</sup></span>`;
  };
  const mn = (s: string) => `<mn>${s}</mn>`;
  /** 指数表記の数（3.80 × 10⁻⁴）の MathML */
  const mexp = (v: number, d = 2) => {
    const e = Math.floor(Math.log10(Math.abs(v)));
    return `<mrow>${mn((v / 10 ** e).toFixed(d))}<mo>×</mo><msup><mn>10</mn><mn>${minus(String(e))}</mn></msup></mrow>`;
  };
  function results(): void {
    const { si, fret } = S.last,
      m = modes(si, fret),
      p = M.G.str[si],
      pl = pluckOf(M.G, si, m, pluckSpec(si)),
      N = m.N,
      f1 = m.w[0] / (2 * Math.PI),
      n0 = Math.round(69 + 12 * Math.log2(f1 / 440)),
      Lv = m.L,
      beta = betaOf(p, Lv),
      c = Math.sqrt(p.T / p.mu),
      tv = t60(m.s[0]),
      th = t60(m.s[N]),
      t0 = t60(m.s0[0]),
      eb = (m.s[0] - m.s0[0]) / m.s[0],
      ratio = Lv / posOf(si),
      k = Math.round(ratio);
    html('#o-f1', ro(f1, 'Hz', 5));
    txt(
      '#o-f1s',
      `${noteName(n0)} ${signed(cents(f1, n0))} セント（${si + 1} 弦・${fret ? `${fret} フレット` : '開放'}）`,
    );
    html('#o-lv', ro(Lv * 1000, 'mm', 4).replace('kmm', 'm'));
    html('#o-mu', `${(p.mu * 1000).toFixed(3)}<span class="u">g/m</span>`);
    html('#o-c', `${c.toFixed(1)}<span class="u">m/s</span>`);
    html('#o-z0', `${Math.sqrt(p.T * p.mu).toFixed(3)}<span class="u">N·s/m</span>`);
    html('#o-b', sci(beta));
    html(
      '#o-b10',
      `${signed(1200 * Math.log2(Math.sqrt(1 + 100 * beta) / Math.sqrt(1 + beta)), 2)}<span class="u">セント</span>`,
    );
    html('#o-tv', ro(tv, 's', 3));
    txt('#o-tvs', `弦だけなら ${fmtR(t0, 's', 3)}`);
    html('#o-th', ro(th, 's', 3));
    txt('#o-ths', '表板と平行に振れる偏波');
    html('#o-eb', `${(eb * 100).toFixed(1)}<span class="u">%</span>`);
    txt('#o-ebs', `第 1 部分音の損失のうち胴の分（η = ${plain((2 * m.s[0]) / m.w[0], 3, true)}）`);
    html('#o-xp', `1/${ratio.toFixed(2)}`);
    txt('#o-xps', ratio > 1.5 && Math.abs(ratio - k) < 0.15 ? `${k} の倍数の部分音が弱い` : '');
    html('#o-f0', ro(Math.hypot(pl.f0[0], pl.f0[1]), 'N', 3));
    txt('#nk-note', `${si + 1} 弦 ${fret ? `${fret} フレット` : '開放'}  ${noteName(n0)}  ${fmtR(f1, 'Hz', 4)}`);
    /* 代入した式 */
    const eta = (2 * m.s0[0]) / m.w[0];
    let h = `<math display="block"><msub><mi>f</mi><mn>1</mn></msub><mo>=</mo><mfrac><mn>1</mn><mrow><mn>2</mn><mo>×</mo>${mn(Lv.toFixed(4))}</mrow></mfrac><msqrt><mfrac>${mn(p.T.toFixed(1))}${mexp(p.mu, 3)}</mfrac></msqrt><msqrt><mrow><mn>1</mn><mo>+</mo>${mexp(beta, 2)}</mrow></msqrt><mo>=</mo>${mn(f1Of(p, Lv).toFixed(2))}<mi mathvariant="normal">Hz</mi><mtext>（弦だけ。胴と結合して ${fmtR(f1, 'Hz', 5)}）</mtext></math>`;
    h += `<math display="block"><msub><mi>η</mi><mn>1</mn></msub><mo>=</mo>${mexp(eta, 2)}<mtext>（弦）</mtext><mo>+</mo>${mexp((2 * m.s[0]) / m.w[0] - eta, 2)}<mtext>（胴）</mtext><mo>,</mo><mspace width="1em"/><msub><mi>T</mi><mn>60</mn></msub><mo>=</mo><mfrac><mrow><mn>2</mn><mi>ln</mi><mo>⁡</mo><mn>1000</mn></mrow><mrow><msub><mi>η</mi><mn>1</mn></msub><msub><mi>ω</mi><mn>1</mn></msub></mrow></mfrac><mo>=</mo>${mn(tv.toFixed(2))}<mi mathvariant="normal">s</mi></math>`;
    html('#subst', h);
  }

  /* ---------- 胴 ---------- */
  let bodyPartials: number[] = [];
  function bodyView(): void {
    const b = M.G.body;
    html('#b-fm', ro(b.fm, 'Hz', 4));
    html('#b-fh', ro(b.fh, 'Hz', 4));
    html('#b-fp', ro(b.fpl, 'Hz', 4));
    html('#b-f0', ro(b.fp0, 'Hz', 4));
    html('#b-mp', `${(b.mp * 1000).toFixed(1)}<span class="u">g</span>`);
    html('#b-df', ro(b.df, 'Hz', 3));
    const m = modes(S.last.si, S.last.fret);
    bodyPartials = Array.from(m.w.subarray(0, Math.min(m.N, 60)), (w) => w / (2 * Math.PI));
    const pl = bodyPlot(b, bodyPartials);
    $('#b-t1').setAttribute('d', pl.y);
    $('#b-t2').setAttribute('d', pl.p);
    html('#b-mk', pl.marks);
    html('#b-pt', pl.partials);
    html('#b-axes', pl.axes);
    $('#b-svg').setAttribute(
      'aria-label',
      `胴の応答。第 1 共振 ${fmt(b.fm, 'Hz', 4)}、ヘルムホルツ共振 ${fmt(b.fh, 'Hz', 4)}、第 2 共振 ${fmt(b.fpl, 'Hz', 4)}。横軸 50 Hz から 5 kHz の対数、CH1 は駒のアドミタンス（上端 ${Y1_TOP} dB）、CH2 は 1 m 先の音圧 ÷ 力（上端 +${Y2_TOP} dB）`,
    );
  }
  bindWindowCursor($<SVGSVGElement>('#b-svg'), BH, (x) => {
    if (x === null) {
      $('#b-cur').setAttribute('d', '');
      txt('#b-rd', '');
      return;
    }
    const f = fAtX(x),
      y = cabs(admittance(M.G.body, C.cx(2 * Math.PI * f), 0)),
      p = cabs(pressure(M.G.body, f));
    $('#b-cur').setAttribute('d', `M${x.toFixed(1)} 0V${BH}`);
    txt('#b-rd', `f ${fmtR(f, 'Hz', 4)}   CH1 ${minus(ampDb(y).toFixed(1))} dB   CH2 ${minus(ampDb(p).toFixed(1))} dB`);
  });

  /* ---------- 音の波形（Web Worker で計算） ---------- */
  const OUT_S = 2,
    NFFT = 65536;
  const wave = new WaveView({
    nfft: NFFT,
    label: (span, pk) => `1 m 先の音圧の波形。弾いてから ${fmt(span, 's')} まで、ピーク ${fmt(pk, 'Pa', 3)}`,
    f1: () => bodyPartials[0] ?? 0,
  });
  /** 音の波形の枠（閉じている間は計算しない） */
  const waveJobs = new WaveJobs<Job>({
    view: wave,
    spawn: () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
    job: (id) => {
      const { si, fret } = S.last,
        m = modes(si, fret),
        pl = pluckOf(M.G, si, m, pluckSpec(si));
      return { id, body: M.BD, p: msgOf(si, m, pl, handFrets()), noise: null, fs: audio.fs, dur: OUT_S };
    },
    local: renderPluck,
  });
  const renderOut = () => waveJobs.render();

  return { neck, neckBar, table, results, bodyView, wave, renderOut };
}
