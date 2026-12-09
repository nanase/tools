/**
 * ピアノのページの図: 鍵盤と弦の図・弦の一覧とグラフ・計算結果・響板の応答・音の波形。
 * 鍵盤と弦の図・弦の一覧・弦のグラフの操作を受ける（鍵を押す・離すは play.ts へ渡す）
 */

import type { PianoAudio } from '@lib/acoustics/piano/audio';
import type { BoardDesc } from '@lib/acoustics/piano/engine';
import { damperRate, NO_DAMPER, type Piano, type Strike } from '@lib/acoustics/piano/model';
import { admittance, pressure, yMeanOf } from '@lib/acoustics/piano/soundboard';
import { inharm, KEY_LO, KEYS, keyString, noteHz, PIANO_TYPES, tuning } from '@lib/acoustics/piano/strings';
import { WaveJobs } from '@lib/acoustics/wave-job';
import { WaveView } from '@lib/acoustics/wave-view';
import { noteName } from '@lib/music/note';
import { C, cabs } from '@lib/num/complex';
import { ampDb } from '@lib/num/db';
import { fmt, fmtR, minus, plain, ro } from '@lib/num/format';
import type { Choice } from '@lib/ui/choice';
import { $, setHtml as html, setText as txt } from '@lib/ui/dom';
import { SW } from '@lib/ui/scope';
import { bindWindowCursor } from '@lib/ui/scope-input';
import { KbCanvas, type RollView } from './kbview';
import { type KbView, Keys } from './keys';
import { BH, boardPlot, fAtX, forcePlot, OH, Y1_TOP, Y2_TOP } from './plot';
import { type SgKind, StrGraph } from './strgraph';
import { type Job, renderStrike } from './worker';

/** 図が読むページの状態と、ほかの部分の操作（client.ts が渡す） */
export interface ViewCtx {
  S: { readonly type: string; last: number; readonly lastV: number | null };
  V: { readonly vel: number };
  audio: PianoAudio;
  /** 模型（設定を変えるたびに作り直す） */
  model: { readonly PM: Piano; readonly BD: BoardDesc };
  nowS: () => number;
  qv: (v: number) => number;
  strikeOf: (key: number, v: number) => Strike;
  press: (k: number) => void;
  lift: (k: number) => void;
  rollNow: () => RollView | null;
  kv: Choice<KbView>;
  sym: Choice<'on' | 'off'>;
  nv: Choice<'blur' | 'slow'>;
  ex: Choice<string>;
  sl: Choice<string>;
  sg: Choice<SgKind>;
  a4: Choice<string>;
  tun: Choice<'stretch' | 'equal'>;
}

export function createView(c: ViewCtx) {
  const { S, V, audio, model: M, nowS, qv, strikeOf, press, lift, rollNow, kv, sym, nv, ex, sl, sg, a4, tun } = c;

  /* ---------- 鍵盤と弦 ---------- */
  const keys = new Keys($<SVGSVGElement>('#kbd'), {
    onKey: (k, down) => (down ? void press(k) : lift(k)),
    now: nowS,
    sd: (k) => sdOf(k),
  });
  keys.setMode(nv.value);
  keys.setExag(Number(ex.value));
  keys.setSlow(Number(sl.value));
  keys.setSym(sym.value === 'on');
  const kbc = new KbCanvas($<HTMLCanvasElement>('#kbc'), {
    vels: () => keys.vels(nowS()),
    roll: () => rollNow(),
  });
  function setKbView(v: KbView): void {
    keys.setView(v);
    kbc.setMode(v);
    kbBar();
  }
  function kbBar(): void {
    const v = kv.value;
    for (const el of document.querySelectorAll<HTMLElement>('.a-kb .sbar [class*="v-"]'))
      el.hidden = !el.classList.contains(`v-${v}`) || (el.classList.contains('v-sym') && sym.value !== 'on');
    $('#sl-row').hidden = nv.value !== 'slow';
    txt('#kb-ex', `×${ex.value}`);
    txt('#kb-tm', nv.value === 'slow' ? `スロー 1/${sl.value}` : '実時間（残像）');
  }

  /* ---------- 弦の一覧（C の鍵と A0） ---------- */
  const cents = (f: number, n: number) => 1200 * Math.log2(f / noteHz(n, Number(a4.value)));
  const signed = (v: number, d = 1) => (v >= 0.05 ? '+' : v <= -0.05 ? '−' : '±') + Math.abs(v).toFixed(d);
  function table(): void {
    let h = '';
    for (const k of [21, 24, 36, 48, 60, 72, 84, 96, 108]) {
      const km = M.PM.keys[k - KEY_LO],
        s = km.s;
      h += `<tr data-k="${k}" aria-selected="${k === S.last}"><td>${noteName(k)}</td><td>${(s.L * 1000).toFixed(0)} mm</td><td>${s.ns}</td><td>${(s.d * 1000).toFixed(2)}${s.wound ? ' 巻' : ''}</td><td>${s.T.toFixed(0)} N</td><td>${plain(inharm(s), 2, true)}</td><td>${signed(cents(M.PM.f1[k - KEY_LO], k))}</td></tr>`;
    }
    html('#stab tbody', h);
    graph.setSel(S.last);
    sgRead(null);
  }

  /* ---------- 弦のグラフ（3 つの大きさを重ね、選んでいる大きさを太く） ---------- */
  const graph = new StrGraph($<HTMLCanvasElement>('#sgc'), {
    cursor: (k) => sgRead(k),
    pick: (k) => {
      S.last = k;
      table();
      results();
      boardView();
      renderOut();
    },
  });
  graph.setKind(sg.value);
  /** 3 つの大きさのピアノの弦（今の基準の高さと調律で） */
  function graphData(): void {
    const A4 = Number(a4.value),
      st = tun.value === 'stretch';
    graph.setData(
      PIANO_TYPES.map((t) => {
        const f = t.v === S.type ? M.PM.f1 : tuning(t, A4, st),
          s = Array.from({ length: KEYS }, (_, i) =>
            t.v === S.type ? M.PM.keys[i].s : keyString(i + KEY_LO, t, f[i]),
          );
        return { name: TYPE_NAME[t.v] ?? t.name, s, cents: Float64Array.from(f, (x, i) => cents(x, i + KEY_LO)) };
      }),
      Math.max(
        0,
        PIANO_TYPES.findIndex((t) => t.v === S.type),
      ),
    );
    sgLegend();
  }
  const TYPE_NAME: Record<string, string> = { concert: 'コンサート', grand: 'グランド', upright: 'アップライト' };
  /** 凡例: 選んでいる大きさを太字に */
  const sgLegend = () => {
    for (const el of document.querySelectorAll<HTMLElement>('#sg-lg [data-t]'))
      el.classList.toggle('cur', el.dataset.t === S.type);
  };
  /** 指している鍵（なければ選んでいる鍵）の弦の値 */
  function sgRead(k: number | null): void {
    const key = k ?? S.last,
      s = M.PM.keys[key - KEY_LO].s,
      cell = (n: string, v: string) => `<span class="stag">${n}<b>${v}</b></span>`;
    html(
      '#sg-rd',
      cell('鍵', noteName(key)) +
        cell('弦長', `${(s.L * 1000).toFixed(0)} mm`) +
        cell('本数', String(s.ns)) +
        cell('外径', `${(s.d * 1000).toFixed(2)} mm${s.wound ? ' 巻' : ''}`) +
        cell('張力', `${s.T.toFixed(0)} N`) +
        cell('<i>B</i>', plain(inharm(s), 2, true)) +
        cell('調律', `${signed(cents(M.PM.f1[key - KEY_LO], key))}`),
    );
  }
  $('#stab').addEventListener('click', (e) => {
    const tr = (e.target as Element).closest<HTMLElement>('tr[data-k]');
    if (!tr) return;
    S.last = Number(tr.dataset.k);
    table();
    results();
    boardView();
    renderOut();
  });

  /* ---------- 計算結果 ---------- */
  const mn = (s: string) => `<mn>${s}</mn>`;
  const mexp = (v: number, d = 2) => {
    const e = Math.floor(Math.log10(Math.abs(v)));
    return `<mrow>${mn((v / 10 ** e).toFixed(d))}<mo>×</mo><msup><mn>10</mn><mn>${minus(String(e))}</mn></msup></mrow>`;
  };
  const t60 = (s: number) => Math.log(1000) / s;
  /**
   * 第 1 部分音の付近のモードから、初めと後の減衰時間を求める。初めは最も大きいモード（弦がそろって揺れる）、
   * 後は最大の 1/100 より大きいモードのうち最も遅く減るもの（弦が互い違いに揺れる、または水平の偏波）
   */
  function decays(st: Strike, km: Piano['keys'][number]): [number, number] {
    const w1 = km.w[0][0],
      m = st.msg,
      near: number[] = [];
    for (let i = 0; i < m.N; i++) if (Math.abs(m.w[i] - w1) < 0.02 * w1 && m.own[i] === km.s.key) near.push(i);
    if (!near.length) return [Number.NaN, Number.NaN];
    const amp = (i: number) => Math.hypot(m.fr[i], m.fi[i]),
      top = near.reduce((a, b) => (amp(b) > amp(a) ? b : a));
    let slow = m.s[top];
    for (const i of near) if (amp(i) > amp(top) / 100 && m.s[i] < slow) slow = m.s[i];
    return [t60(m.s[top]), t60(slow)];
  }
  let lastStrike: Strike | null = null;
  function results(): void {
    const k = S.last,
      km = M.PM.keys[k - KEY_LO],
      s = km.s,
      st = strikeOf(k, shownV()),
      f1 = M.PM.f1[k - KEY_LO],
      B = inharm(s),
      [ta, tb] = decays(st, km),
      hm = st.hammer,
      c = st.contact,
      ratio = km.x0 / s.L,
      y = admittance(M.PM.board, C.cx(km.w[0][0])),
      td = km.s.key < NO_DAMPER ? t60(damperRate(km, 1)) : 0;
    lastStrike = st;
    html('#o-f1', ro(f1, 'Hz', 5));
    txt('#o-f1s', `${noteName(k)}（平均律から ${signed(cents(f1, k))} セント）`);
    html('#o-l', ro(s.L * 1000, 'mm', 4).replace('kmm', 'm'));
    txt(
      '#o-ls',
      `${s.ns} 本、外径 ${(s.d * 1000).toFixed(2)} mm${s.wound ? `（芯線 ${(s.dc * 1000).toFixed(2)} mm の巻弦）` : ''}`,
    );
    html('#o-t', ro(s.T, 'N', 4));
    txt('#o-ts', `1 本あたり、線密度 ${(s.mu * 1000).toFixed(2)} g/m`);
    html('#o-z0', `${Math.sqrt(s.T * s.mu).toFixed(2)}<span class="u">N·s/m</span>`);
    html(
      '#o-b',
      `${(B / 10 ** Math.floor(Math.log10(B))).toFixed(2)}<span class="u">× 10<sup>${minus(String(Math.floor(Math.log10(B))))}</sup></span>`,
    );
    txt('#o-bs', `10 倍音が ${signed(1200 * Math.log2(Math.sqrt((1 + 100 * B) / (1 + B))), 1)} セント高い`);
    html('#o-mh', `${(hm.m * 1000).toFixed(1)}<span class="u">g</span>`);
    txt('#o-mhs', `速さ ${hm.v.toFixed(2)} m/s、p = ${hm.p.toFixed(2)}`);
    html('#o-tc', ro(c.tc, 's', 3));
    txt(
      '#o-tcs',
      `最大の力 ${fmtR(c.fmax * st.msg.att.length ? c.fmax : 0, 'N', 3)}（弦 1 本）、圧縮 ${(c.dmax * 1000).toFixed(2)} mm`,
    );
    html('#o-x0', `1/${(1 / ratio).toFixed(2)}`);
    txt('#o-x0s', `端から ${(km.x0 * 1000).toFixed(1)} mm`);
    html('#o-t1', ro(ta, 's', 3));
    txt('#o-t1s', s.ns > 1 ? '弦がそろった揺れ' : '第 1 部分音');
    html('#o-t2', ro(tb, 's', 3));
    txt('#o-t2s', s.ns > 1 ? '弦が互い違いの揺れ' : '水平の偏波');
    html('#o-td', td ? ro(td, 's', 3) : '—');
    txt('#o-tds', td ? '鍵を離したあとの第 1 部分音の T60' : 'ダンパーなし');
    html('#o-y', `${(cabs(y) * 1000).toFixed(3)}<span class="u">mm/(s·N)</span>`);
    txt('#o-ys', `第 1 部分音の周波数で、実部 ${(y.re * 1000).toFixed(3)} mm/(s·N)`);
    txt('#kb-note', `${noteName(k)}  ${fmtR(f1, 'Hz', 4)}`);
    /* 代入した式 */
    const f0 = Math.sqrt(s.T / s.mu) / (2 * s.L);
    let h = `<math display="block"><msub><mi>f</mi><mn>1</mn></msub><mo>=</mo><mfrac><mn>1</mn><mrow><mn>2</mn><mo>×</mo>${mn(s.L.toFixed(4))}</mrow></mfrac><msqrt><mfrac>${mn(s.T.toFixed(1))}${mexp(s.mu, 3)}</mfrac></msqrt><msqrt><mrow><mn>1</mn><mo>+</mo>${mexp(B, 2)}</mrow></msqrt><mo>=</mo>${mn((f0 * Math.sqrt(1 + B)).toFixed(2))}<mi mathvariant="normal">Hz</mi></math>`;
    h += `<math display="block"><msub><mi>t</mi><mi mathvariant="normal">c</mi></msub><mo>=</mo>${mn((c.tc * 1000).toFixed(2))}<mi mathvariant="normal">ms</mi><mo>,</mo><mspace width="1em"/><msub><mi>F</mi><mi>max</mi></msub><mo>=</mo>${mn(c.fmax.toFixed(1))}<mi mathvariant="normal">N</mi><mo>,</mo><mspace width="1em"/><msub><mi>T</mi><mn>60</mn></msub><mo>=</mo>${mn(ta.toFixed(2))}<mi mathvariant="normal">s</mi><mo>,</mo>${mn(tb.toFixed(1))}<mi mathvariant="normal">s</mi></math>`;
    html('#subst', h);
  }

  /* ---------- 響板 ---------- */
  let boardPartials: number[] = [];
  function boardView(): void {
    const b = M.PM.board,
      km = M.PM.keys[S.last - KEY_LO];
    html('#b-f1', ro(b.f1, 'Hz', 3));
    html('#b-df', ro(b.df, 'Hz', 3));
    html('#b-fc', ro(b.fc, 'Hz', 3));
    html('#b-y', `${(yMeanOf(b, 0) * 1000).toFixed(3)}<span class="u">mm/(s·N)</span>`);
    html('#b-a', `${b.spec.area.toFixed(1)}<span class="u">m²</span>`);
    html('#b-rh', `${b.rhoh.toFixed(2)}<span class="u">kg/m²</span>`);
    boardPartials = Array.from(km.w[0].subarray(0, Math.min(km.N, 60)), (w) => w / (2 * Math.PI));
    const pl = boardPlot(b, boardPartials);
    $('#b-t1').setAttribute('d', pl.y);
    $('#b-t2').setAttribute('d', pl.p);
    html('#b-pt', pl.partials);
    html('#b-axes', pl.axes);
    $('#b-svg').setAttribute(
      'aria-label',
      `響板の応答。横軸 20 Hz から 10 kHz の対数、CH1 は駒のアドミタンス（上端 ${minus(String(Y1_TOP))} dB）、CH2 は 1 m 先の音圧 ÷ 力（上端 ${Y2_TOP} dB）。下端の印は ${noteName(S.last)} の部分音`,
    );
  }
  bindWindowCursor($<SVGSVGElement>('#b-svg'), BH, (x) => {
    if (x === null) {
      $('#b-cur').setAttribute('d', '');
      txt('#b-rd', '');
      return;
    }
    const f = fAtX(x),
      y = cabs(admittance(M.PM.board, C.cx(2 * Math.PI * f))),
      p = cabs(pressure(M.PM.board, f));
    $('#b-cur').setAttribute('d', `M${x.toFixed(1)} 0V${BH}`);
    txt('#b-rd', `f ${fmtR(f, 'Hz', 4)}   CH1 ${minus(ampDb(y).toFixed(1))} dB   CH2 ${minus(ampDb(p).toFixed(1))} dB`);
  });

  /* ---------- 音の波形（Web Worker で計算） ---------- */
  const OUT_S = 2,
    NFFT = 65536;
  const wave = new WaveView({
    nfft: NFFT,
    label: (span, pk) => `1 m 先の音圧の波形。打ってから ${fmt(span, 's')} まで、ピーク ${fmt(pk, 'Pa', 3)}`,
    f1: () => boardPartials[0] ?? 0,
    extra: { v: 'hm', id: 'h', draw: drawForce, cursor: forceCursor },
  });
  const waveJobs = new WaveJobs<Job>({
    view: wave,
    spawn: () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
    job: (id) => {
      const st = strikeOf(S.last, shownV()),
        p = st.msg;
      lastStrike = st;
      return {
        id,
        board: M.BD,
        p: {
          ...p,
          w: p.w.slice(),
          s: p.s.slice(),
          fr: p.fr.slice(),
          fi: p.fi.slice(),
          own: p.own.slice(),
          sd: p.sd.slice(),
          att: p.att.slice(),
        },
        fs: audio.fs,
        dur: OUT_S,
      };
    },
    local: renderStrike,
  });
  const renderOut = () => waveJobs.render();
  /** ハンマーの力の表示（直前の打鍵の接触の計算から） */
  function drawForce(): boolean {
    const st = lastStrike;
    if (!st) return false;
    const c = st.contact,
      h = forcePlot(c.force, c.dtF);
    $('#h-t1').setAttribute('d', h.d);
    html('#h-axes', h.axes);
    txt('#h-vd', fmt(h.vd, 'N', 3));
    txt('#h-hd', fmt(h.hd, 's', 3));
    txt('#h-st', `PEAK ${fmtR(c.fmax, 'N', 3)}`);
    return true;
  }
  function forceCursor(x: number): void {
    const st = lastStrike;
    if (!st) return;
    const h = forcePlot(st.contact.force, st.contact.dtF),
      t = (x / SW) * 10 * h.hd,
      i = Math.min(st.contact.force.length - 1, Math.round(t / st.contact.dtF));
    $('#h-cur').setAttribute('d', `M${x.toFixed(1)} 0V${OH}`);
    txt('#h-rd', `t ${t ? fmtR(t, 's', 4) : '0'}   CH1 ${fmtR(st.contact.force[Math.max(0, i)] ?? 0, 'N', 4)}`);
  }

  /** 計算結果と音の波形に使うハンマーの速さ */
  const shownV = () => qv(S.lastV ?? V.vel);
  /** 表示用のダンパーの減衰率（第 1 部分音） */
  const sdOf = (k: number) => (k < NO_DAMPER ? damperRate(M.PM.keys[k - KEY_LO], 1) : 0);

  return { keys, setKbView, kbBar, graph, table, graphData, results, boardView, wave, renderOut, sdOf };
}
