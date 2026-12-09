/**
 * FMシンセサイザのページのサイドバー（音色の編集）: 音色・アルゴリズム・オペレータ・LFO・パートのグループ、
 * スライダーの行、パートの選択、サイドバーの大きな波形・結線図・エンベロープ。直した音色はブラウザに保存する
 */

import type { SynthAudio } from '@lib/acoustics/fm/audio';
import { DRUM_PART, isCarrier, type Op, REV0, type Tone } from '@lib/acoustics/fm/engine';
import { DRUM_DEFAULT, DRUM_TONES, GM_TONES } from '@lib/acoustics/fm/tones';
import { DRUM_NAMES, GM_NAMES, PADS, padOf } from '@lib/music/gm';
import { perfNow } from '@lib/num/clock';
import { $, $$ } from '@lib/ui/dom';
import { addRow, mark } from '@lib/ui/reset';
import { forget, store, stored } from '@lib/ui/store';
import { cssVars } from '@lib/ui/theme';
import { type AlgLive, algSvg, bindAlg, drawEnv, envMini, fitCanvas, liveAlg } from './draw';
import { foldSide } from './fold';
import { PAD_ICONS } from './icons';
import { type Part, partName, type State } from './parts';
import { algWork } from './view';

const nowS = () => perfNow() / 1000;
const css = (el: Element, k: string) => cssVars(el)(k);
const minus = (s: string) => s.replace(/^-/, '−');
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const RATIOS = [0.5, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
/** スライダーの行: 値と位置（0〜1000）の行き来・表示・既定値 */
interface Sl {
  id: string;
  get: (t: Tone, o: Op, p: Part | undefined) => number;
  set: (v: number) => void;
  def: (d: Tone, o: Op) => number;
  toPos: (v: number) => number;
  fromPos: (x: number) => number;
  text: (v: number) => string;
  /** 打楽器のときは使わない */
  noDrum?: boolean;
}
const lin = (lo: number, hi: number, step: number) => ({
  toPos: (v: number) => ((v - lo) / (hi - lo)) * 1000,
  fromPos: (x: number) => Math.round((lo + (x / 1000) * (hi - lo)) / step) * step,
});
const logT = (lo: number, hi: number, zero = false) => ({
  toPos: (v: number) => (zero && v <= 0 ? 0 : (Math.log(Math.max(lo, v) / lo) / Math.log(hi / lo)) * 1000),
  fromPos: (x: number) => {
    if (zero && x <= 0) return 0;
    const v = lo * (hi / lo) ** (x / 1000);
    return Number(v.toPrecision(2));
  },
});
const sec = (v: number) => (v <= 0 ? '0 ms' : v < 1 ? `${Math.round(v * 1000)} ms` : `${Number(v.toPrecision(3))} s`);
const pct = (v: number) => `${Math.round(v * 100)} %`;
const panT = (v: number) => (Math.abs(v) < 0.005 ? '中央' : `${v < 0 ? '左' : '右'} ${Math.round(Math.abs(v) * 100)}`);
/** 省ける値（0 なら消して、音色の写しを既定値と比べられるようにする） */
function setOpt<T extends object>(o: T, k: keyof T, v: number): void {
  if (v === 0) delete o[k];
  else (o as Record<keyof T, number>)[k] = v;
}

/** サイドバーが使う状態と動き（client.ts と各ファイルの持つもの） */
export interface SideCtx {
  audio: SynthAudio;
  parts: Map<number, Part>;
  st: State;
  /** GM の音色の表・打楽器の音色の表と、打楽器の音の音色 */
  gm: Tone[];
  drums: Map<number, Tone>;
  drumTone: (n: number) => Tone;
  /** 次のフレームで描く（view.ts） */
  wake: () => void;
  /** パートの音量・定位・残響を音へ送る・GM の番号を替える（parts.ts） */
  sendPart: (p: Part) => void;
  setProg: (p: Part, prog: number) => void;
  /** パートの最後に鳴り始めた音の波形を描く（view.ts） */
  drawWave: (cv: HTMLCanvasElement, p: Part, t: number, grid: string, col: string, periods: number) => void;
}

export function initSide(ctx: SideCtx) {
  const { audio, parts, st, gm, drums, drumTone, wake, sendPart, setProg, drawWave } = ctx;
  const sideTitle = $('#hd-side');
  foldSide(sideTitle);
  const groups = new Map($$<HTMLElement>('.grp').map((g) => [g.dataset.g as string, g]));
  const sideOpen = (g: string) => !groups.get(g)?.classList.contains('shut');
  for (const [k, g] of groups) {
    const h = $<HTMLButtonElement>('.fy-gh', g),
      set = (open: boolean) => {
        g.classList.toggle('shut', !open);
        h.setAttribute('aria-expanded', String(open));
      };
    /* 初めは閉じ、開いたグループだけを覚える */
    set(stored(`g:${k}`) === true);
    h.addEventListener('click', () => {
      const open = g.classList.contains('shut');
      set(open);
      if (open) store(`g:${k}`, true);
      else forget(`g:${k}`);
      side();
    });
  }
  let selOp = 0;
  /** サイドバーの大きな結線図の動かす部品 */
  let sideAlg: AlgLive | null = null;
  /** サイドバーで直している音色と、その既定値 */
  function editing(): { tone: Tone; def: Tone; save: (t: Tone) => void } {
    const p = parts.get(st.sel);
    if (p && p.ch === DRUM_PART) {
      const n = st.editNote;
      return {
        tone: drumTone(n),
        def: DRUM_TONES[n] ?? DRUM_DEFAULT,
        save: (t) => {
          drums.set(n, t);
          audio.drum(n, t);
          if (same(t, DRUM_TONES[n])) forget(`dr${n}`);
          else store(`dr${n}`, t);
        },
      };
    }
    const prog = p?.prog ?? 0;
    return {
      tone: gm[prog],
      def: GM_TONES[prog],
      save: (t) => {
        gm[prog] = t;
        audio.gm(prog, t);
        if (same(t, GM_TONES[prog])) forget(`gm${prog}`);
        else store(`gm${prog}`, t);
      },
    };
  }
  /** 音色を直す（写しを fn で書き換えて保存し、音と図に送る） */
  type Editable = { alg: number; fb: number; fbv?: number; fbk?: number; ops: Op[]; lfo: Tone['lfo'] };
  function edit(fn: (t: Editable) => void): void {
    const e = editing(),
      t = structuredClone(e.tone) as unknown as Editable;
    fn(t);
    e.save(t as unknown as Tone);
    for (const p of parts.values()) p.row.dirty = true;
    wake();
    side();
  }

  const opOf = (t: Tone) => t.ops[selOp];
  /** 省ける値の 0〜100 % のスライダー（帰還量の効きとオペレータの効き） */
  const optPct = (id: string, k: 'fbv' | 'fbk' | 'ka' | 'va', op: boolean): Sl => ({
    id,
    get: (t, o) => (op ? (o[k as 'ka' | 'va'] ?? 0) : (t[k as 'fbv' | 'fbk'] ?? 0)),
    set: (v) =>
      edit((t) => {
        if (op) setOpt(t.ops[selOp], k as 'ka' | 'va', v);
        else setOpt(t, k as 'fbv' | 'fbk', v);
      }),
    def: (d, o) => (op ? (o[k as 'ka' | 'va'] ?? 0) : (d[k as 'fbv' | 'fbk'] ?? 0)),
    ...lin(0, 1, 0.01),
    text: pct,
  });
  const carSel = () => isCarrier(editing().tone.alg, selOp);
  const SL: Sl[] = [
    {
      id: 's-fb',
      get: (t) => t.fb,
      set: (v) =>
        edit((t) => {
          t.fb = v;
        }),
      def: (d) => d.fb,
      toPos: (v) => v,
      fromPos: (x) => Math.round(x),
      text: (v) => String(v),
    },
    optPct('s-fbv', 'fbv', false),
    optPct('s-fbk', 'fbk', false),
    {
      id: 's-r',
      get: (_t, o) => o.r,
      set: (v) =>
        edit((t) => {
          t.ops[selOp].r = v;
        }),
      def: (_d, o) => o.r,
      toPos: (v) => {
        let best = 0;
        for (const [i, r] of RATIOS.entries()) if (Math.abs(r - v) < Math.abs(RATIOS[best] - v)) best = i;
        return best;
      },
      fromPos: (x) => RATIOS[Math.round(x)],
      /* レビューで選んだ音色には範囲の外の比（0.0005 など）もあるので、有効数字 3 桁で出す */
      text: (v) => `×${Number(v.toPrecision(3))}`,
    },
    {
      id: 's-dt',
      get: (_t, o) => o.dt ?? 0,
      set: (v) =>
        edit((t) => {
          setOpt(t.ops[selOp], 'dt', v);
        }),
      def: (_d, o) => o.dt ?? 0,
      ...lin(-5, 5, 0.05),
      text: (v) => (v === 0 ? '0 Hz' : `${v > 0 ? '+' : '−'}${Number(Math.abs(v).toFixed(2))} Hz`),
    },
    {
      id: 's-a',
      get: (_t, o) => (carSel() ? o.l : o.i),
      set: (v) =>
        edit((t) => {
          if (carSel()) t.ops[selOp].l = v;
          else t.ops[selOp].i = v;
        }),
      def: (_d, o) => (carSel() ? o.l : o.i),
      toPos: (v) => (carSel() ? ((v + 48) / 48) * 1000 : (v / 12) * 1000),
      fromPos: (x) => (carSel() ? Math.round(-48 + (x / 1000) * 48) : Math.round((x / 1000) * 120) / 10),
      text: (v) => (carSel() ? `${minus(String(v))} dB` : v.toFixed(1)),
    },
    {
      id: 's-ar',
      get: (_t, o) => o.ar,
      set: (v) =>
        edit((t) => {
          t.ops[selOp].ar = v;
        }),
      def: (_d, o) => o.ar,
      ...logT(0.001, 5, true),
      text: sec,
    },
    {
      id: 's-dr',
      get: (_t, o) => o.dr,
      set: (v) =>
        edit((t) => {
          t.ops[selOp].dr = v;
        }),
      def: (_d, o) => o.dr,
      ...logT(0.005, 30),
      text: sec,
    },
    {
      id: 's-sl',
      get: (_t, o) => o.sl,
      set: (v) =>
        edit((t) => {
          t.ops[selOp].sl = v;
        }),
      def: (_d, o) => o.sl,
      ...lin(0, 1, 0.01),
      text: pct,
    },
    {
      id: 's-rr',
      get: (_t, o) => o.rr,
      set: (v) =>
        edit((t) => {
          t.ops[selOp].rr = v;
        }),
      def: (_d, o) => o.rr,
      ...logT(0.005, 30),
      text: sec,
    },
    {
      id: 's-vs',
      get: (_t, o) => o.vs,
      set: (v) =>
        edit((t) => {
          t.ops[selOp].vs = v;
        }),
      def: (_d, o) => o.vs,
      ...lin(0, 1, 0.01),
      text: pct,
    },
    optPct('s-va', 'va', true),
    optPct('s-ka', 'ka', true),
    {
      id: 's-ks',
      get: (_t, o) => o.ks,
      set: (v) =>
        edit((t) => {
          t.ops[selOp].ks = v;
        }),
      def: (_d, o) => o.ks,
      ...lin(0, 1, 0.01),
      text: pct,
    },
    {
      id: 's-lr',
      get: (t) => t.lfo.rate,
      set: (v) =>
        edit((t) => {
          t.lfo.rate = v;
        }),
      def: (d) => d.lfo.rate,
      ...lin(0, 12, 0.1),
      text: (v) => `${v.toFixed(1)} Hz`,
    },
    {
      id: 's-lv',
      get: (t) => t.lfo.vib,
      set: (v) =>
        edit((t) => {
          t.lfo.vib = v;
        }),
      def: (d) => d.lfo.vib,
      ...lin(0, 100, 1),
      text: (v) => `±${Math.round(v)} ¢`,
    },
    {
      id: 's-lt',
      get: (t) => t.lfo.trem,
      set: (v) =>
        edit((t) => {
          t.lfo.trem = v;
        }),
      def: (d) => d.lfo.trem,
      ...lin(0, 12, 0.5),
      text: (v) => `${v.toFixed(1)} dB`,
    },
    {
      id: 's-ld',
      get: (t) => t.lfo.delay,
      set: (v) =>
        edit((t) => {
          t.lfo.delay = v;
        }),
      def: (d) => d.lfo.delay,
      ...lin(0, 3, 0.05),
      text: sec,
    },
    {
      id: 's-pv',
      get: (_t, _o, p) => p?.vol ?? 0,
      set: (v) => partSet(v, null, null),
      def: () => 0,
      ...lin(-40, 6, 1),
      text: (v) => `${minus(String(v))} dB`,
    },
    {
      id: 's-pp',
      get: (_t, _o, p) => p?.pan ?? 0,
      set: (v) => partSet(null, v, null),
      def: () => 0,
      ...lin(-1, 1, 0.05),
      text: panT,
    },
    {
      id: 's-pr',
      get: (_t, _o, p) => p?.rev ?? REV0,
      set: (v) => partSet(null, null, v),
      def: () => REV0,
      ...lin(0, 1, 0.01),
      text: pct,
    },
  ];
  function partSet(vol: number | null, pan: number | null, rev: number | null): void {
    const p = parts.get(st.sel);
    if (!p) return;
    if (vol !== null) p.vol = vol;
    if (pan !== null) p.pan = Number(pan.toFixed(2));
    if (rev !== null) p.rev = Number(rev.toFixed(2));
    sendPart(p);
    if (p.vol || p.pan || p.rev !== REV0) store(`pt${p.ch}`, [p.vol, p.pan, p.rev]);
    else forget(`pt${p.ch}`);
    side();
  }
  const slEls = new Map<string, { row: HTMLElement; inp: HTMLInputElement; out: HTMLElement }>();
  for (const s of SL) {
    const inp = $<HTMLInputElement>(`#${s.id}`),
      row = inp.closest('.sl') as HTMLElement;
    if (s.id === 's-fb') {
      inp.min = '0';
      inp.max = '7';
    } else if (s.id === 's-r') {
      inp.min = '0';
      inp.max = String(RATIOS.length - 1);
    } else {
      inp.min = '0';
      inp.max = '1000';
    }
    inp.step = '1';
    slEls.set(s.id, { row, inp, out: $(`#${s.id}-v`) });
    inp.addEventListener('input', () => {
      const v = s.fromPos(Number(inp.value));
      if (v !== s.get(editing().tone, opOf(editing().tone), parts.get(st.sel))) s.set(v);
    });
    addRow(row, {
      isMod: () => {
        const e = editing();
        return !!parts.get(st.sel) && !same(s.get(e.tone, opOf(e.tone), parts.get(st.sel)), s.def(e.def, opOf(e.def)));
      },
      reset: () => s.set(s.def(editing().def, opOf(editing().def))),
    });
  }

  /** サイドバーを選んだパートに合わせる */
  function side(): void {
    const p = parts.get(st.sel),
      e = editing(),
      t = e.tone,
      drum = p?.ch === DRUM_PART,
      col = p ? css(p.row.el, '--pc') : 'var(--ink-3)';
    sideTitle.textContent = p ? `${p.ch + 1} ${partName(p)}` : '音色';
    /* 音色 */
    const gmSel = $<HTMLSelectElement>('#s-gm');
    gmSel.hidden = drum;
    ($('#s-gm').parentElement as HTMLElement).hidden = drum;
    $('#s-drum').hidden = !drum;
    if (p && !drum) gmSel.value = String(p.prog);
    if (drum) {
      const pad = Math.max(0, padOf(st.editNote));
      $('#s-pads').innerHTML = PADS.map(
        (x, i) =>
          `<button type="button" class="chip fy-pad" data-pad="${i}" aria-pressed="${i === pad}" title="${x.name}" aria-label="${x.name}"><svg viewBox="0 0 24 16" aria-hidden="true"><path d="${PAD_ICONS[i]}"/></svg></button>`,
      ).join('');
      $('#s-dl').innerHTML = PADS[pad].notes
        .map(
          (n) =>
            `<button type="button" data-n="${n}" aria-pressed="${n === st.editNote}" title="${DRUM_NAMES[n]}"><small>${n}</small>${DRUM_NAMES[n]}</button>`,
        )
        .join('');
    }
    $('#sum-tone').textContent = drum
      ? `${PADS[Math.max(0, padOf(st.editNote))].name}・${DRUM_NAMES[st.editNote]}`
      : p
        ? `${p.prog + 1} ${GM_NAMES[p.prog]}`
        : '';
    /* アルゴリズム */
    for (const b of $$<HTMLButtonElement>('#s-algc .chip'))
      b.setAttribute('aria-pressed', String(Number(b.dataset.a) === t.alg));
    $('#s-alg').innerHTML = algSvg(t.alg, col, 118, 64, true);
    sideAlg = bindAlg($<SVGSVGElement>('#s-alg'), true);
    $('#sum-alg').innerHTML =
      `<svg width="40" height="24" viewBox="0 0 72 44" aria-hidden="true">${algSvg(t.alg, col, 72, 44)}</svg>${t.alg}・帰還量 ${t.fb}`;
    /* オペレータ */
    for (const b of $$<HTMLButtonElement>('#s-opt button'))
      b.setAttribute('aria-pressed', String(Number(b.dataset.o) === selOp));
    const car = isCarrier(t.alg, selOp);
    $('#s-role').textContent = car ? 'キャリア' : 'モジュレータ';
    $('#s-a-l').textContent = car ? '出力レベル' : '変調指数';
    for (const b of $$<HTMLButtonElement>('#s-w button'))
      b.setAttribute('aria-pressed', String(Number(b.dataset.w) === (t.ops[selOp].w ?? 0)));
    $('#sum-op').innerHTML = t.ops.map((o, k) => envMini(o, isCarrier(t.alg, k) ? col : 'var(--ink-3)')).join('');
    $('#sum-lfo').textContent = `${t.lfo.rate.toFixed(1)} Hz・±${Math.round(t.lfo.vib)} ¢・${t.lfo.trem.toFixed(1)} dB`;
    $('#sum-part').textContent = p ? `${minus(String(p.vol))} dB・${panT(p.pan)}・残響 ${pct(p.rev)}` : '';
    for (const s of SL) {
      const x = slEls.get(s.id);
      if (!x) continue;
      const v = s.get(t, opOf(t), p);
      if (document.activeElement !== x.inp) x.inp.value = String(s.toPos(v));
      x.out.textContent = s.text(v);
    }
    mark();
    drawSideEnv(nowS());
  }
  function drawSideEnv(t: number): void {
    if (!sideOpen('op')) return;
    const p = parts.get(st.sel),
      tone = editing().tone,
      col = p ? css(p.row.el, '--pc') : '#888',
      grid = css(document.documentElement, '--grid-2') || '#999',
      [g, w, h] = fitCanvas($<HTMLCanvasElement>('#s-env'));
    const l = p?.last,
      drum = p?.ch === DRUM_PART,
      showDot = !!l && (!drum || l.note === st.editNote);
    drawEnv(
      g,
      w,
      h,
      tone.ops[selOp],
      col,
      2,
      showDot && l ? t - l.t0 : null,
      l && !drum ? l.off - l.t0 : Number.POSITIVE_INFINITY,
      tone.key ?? l?.note ?? 60,
      tone.ops.filter((_, k) => k !== selOp),
      grid,
      l?.vel ?? 1,
    );
  }
  function select(ch: number): void {
    st.sel = ch;
    st.sideDirty = true;
    wake();
    for (const p of parts.values()) p.row.el.setAttribute('aria-selected', String(p.ch === ch));
    const p = parts.get(ch);
    if (p?.ch === DRUM_PART && p.last) st.editNote = p.last.note;
    side();
  }
  $('#s-gm').addEventListener('change', (e) => {
    const p = parts.get(st.sel);
    if (p) setProg(p, Number((e.target as HTMLSelectElement).value));
  });
  $('#s-pads').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-pad]');
    if (!b) return;
    st.editNote = PADS[Number(b.dataset.pad)].notes[0];
    side();
  });
  $('#s-dl').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-n]');
    if (!b) return;
    st.editNote = Number(b.dataset.n);
    side();
  });
  $('#s-algc').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-a]');
    if (!b) return;
    edit((t) => {
      t.alg = Number(b.dataset.a);
    });
  });
  $('#s-w').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-w]');
    if (!b) return;
    const w = Number(b.dataset.w);
    edit((t) => {
      t.ops[selOp].w = w;
    });
  });
  /* 波形の行の ↺: 選んでいるオペレータの波形を既定値に戻す */
  addRow($('#s-w').closest('.sl') as HTMLElement, {
    isMod: () => !!parts.get(st.sel) && (editing().tone.ops[selOp].w ?? 0) !== (editing().def.ops[selOp].w ?? 0),
    reset: () => {
      const w = editing().def.ops[selOp].w ?? 0;
      edit((t) => {
        t.ops[selOp].w = w;
      });
    },
  });
  $('#s-opt').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-o]');
    if (!b) return;
    selOp = Number(b.dataset.o);
    side();
  });
  /** サイドバーの大きな結線図に、選んだパートの働きを重ねる（直している音色の図に、最後に鳴った音のエンベロープ） */
  function sideWork(t: number): void {
    const p = parts.get(st.sel);
    if (!p || !sideAlg) return;
    const l = p.last,
      drum = p.ch === DRUM_PART,
      tone = editing().tone,
      show = !!l && (!drum || l.note === st.editNote),
      [lv, mod] = algWork(
        tone,
        show && l ? t - l.t0 : null,
        l && !drum ? l.off - l.t0 : Number.POSITIVE_INFINITY,
        tone.key ?? l?.note ?? 60,
        l?.vel ?? 1,
      );
    liveAlg(sideAlg, lv, mod);
  }
  /** サイドバーの大きな波形（選んだパート） */
  function drawSideWave(t: number, grid: string): void {
    const p = parts.get(st.sel);
    if (p) drawWave($<HTMLCanvasElement>('#s-wave'), p, t, grid, css(p.row.el, '--pc') || '#888', 4);
  }

  return { side, select, sideOpen, drawSideEnv, drawSideWave, sideWork };
}
