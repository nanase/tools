/**
 * FMシンセサイザのページのパート: パートと行の形、ページで共有する状態、行の作成（ミュート・ソロ・名前）と並べ直し、GM の番号の切り替え。
 * 行を押したときの選択とサイドバー、行の鍵盤とバーの操作は、initParts に渡す関数で受ける
 */

import type { SynthAudio } from '@lib/acoustics/fm/audio';
import { DRUM_PART, REV0 } from '@lib/acoustics/fm/engine';
import { familyOf, GM_NAMES, PADS } from '@lib/music/gm';
import { $, $$ } from '@lib/ui/dom';
import { storedNumbers } from '@lib/ui/stored';
import type { AlgLive } from './draw';

export interface Part {
  ch: number;
  prog: number;
  /** 画面の音量 [dB]・定位（−1〜1）・残響へ送る量（0〜1）・ミュート */
  vol: number;
  pan: number;
  rev: number;
  mute: boolean;
  /** 押している音（ノート → ベロシティ 0〜1） */
  down: Map<number, number>;
  /** 離したがダンパーペダルで延ばしている音 */
  pend: Set<number>;
  /** 押している音の、受けたノート → 鳴らしている（移調した）ノート。down・pend・last は鳴らしているノートで持つ */
  shown: Map<number, number>;
  /** 最後に鳴り始めた音（t0 は鳴り始めた時刻、off は離した時刻 [s]、perfNow の秒） */
  last: { note: number; vel: number; t0: number; off: number } | null;
  /** パッドごとに最後に鳴った時刻 */
  hits: Float64Array;
  sus: boolean;
  /** MIDI の音量（7）・定位（10）・エクスプレッション（11）は 0〜127、ピッチベンドは −1〜1 */
  cc7: number;
  cc10: number;
  cc11: number;
  bend: number;
  row: Row;
}
export interface Row {
  el: HTMLElement;
  mute: HTMLButtonElement;
  nm: HTMLElement;
  sub: HTMLElement;
  kb: HTMLCanvasElement;
  ctl: HTMLElement[];
  wv: HTMLCanvasElement;
  alg: SVGSVGElement;
  ev: HTMLCanvasElement;
  vm: HTMLElement;
  /** 描いたアルゴリズムと、その動かす部品・描き直しが要るか */
  algDrawn: string;
  algLive: AlgLive | null;
  dirty: boolean;
}

/** ページで共有する状態 */
export interface State {
  /** 選んでいるパートのチャンネル */
  sel: number;
  /** 移調 [半音] */
  shift: number;
  /** 打楽器で直している音 */
  editNote: number;
  /** サイドバーの大きな波形を描き直すか */
  sideDirty: boolean;
}

export const partName = (p: Part) => (p.ch === DRUM_PART ? 'パーカッション' : GM_NAMES[p.prog]);

/** 保存したパートの音量・定位・残響へ送る量 */
function partStore(ch: number): [number, number, number] {
  const v = storedNumbers(`pt${ch}`);
  if (!v) return [0, 0, REV0];
  return [v[0] ?? 0, v[1] ?? 0, v[2] ?? REV0];
}

/** パートの行が使う状態と動き（client.ts と各ファイルの持つもの） */
export interface PartsCtx {
  audio: SynthAudio;
  parts: Map<number, Part>;
  rowsEl: HTMLElement;
  st: State;
  /** パートを選ぶ（side.ts） */
  select: (ch: number) => void;
  /** サイドバーを選んだパートに合わせる（side.ts） */
  side: () => void;
  /** 行の鍵盤とパッド・鍵盤の下のバーの操作を付ける（play.ts） */
  bindPlay: (p: Part) => void;
  bindCtl: (p: Part) => void;
}

export function initParts(ctx: PartsCtx) {
  const { audio, parts, rowsEl, st, select, side, bindPlay, bindCtl } = ctx;
  const sendPart = (p: Part) => audio.part(p.ch, p.vol, p.pan, p.mute, p.rev);

  function ensure(ch: number): Part {
    const had = parts.get(ch);
    if (had) return had;
    const el = document.createElement('div');
    el.className = `fy-row${ch === DRUM_PART ? '' : ` c${ch % 8}`}`;
    el.setAttribute('role', 'option');
    el.tabIndex = -1;
    el.dataset.ch = String(ch);
    el.innerHTML =
      '<button type="button" class="fy-mute" aria-pressed="false"></button>' +
      '<div class="fy-nm"><b><i></i><em></em><span></span></b><small></small></div>' +
      '<div class="fy-kbw"><canvas class="kb"></canvas><div class="fy-ctl">' +
      '<span title="ボリューム"><i></i></span><span title="エクスプレッション"><i></i></span>' +
      '<span class="bd" title="ピッチベンド"><i></i></span><span class="bd" title="定位"><i></i></span></div></div>' +
      '<div class="fy-vm" title="音量"><i></i></div><canvas class="cv c-w"></canvas>' +
      '<svg class="alg" viewBox="0 0 72 44" aria-hidden="true"></svg><canvas class="cv c-e"></canvas>';
    const row: Row = {
      el,
      mute: $<HTMLButtonElement>('.fy-mute', el),
      nm: $('b span', el),
      sub: $('small', el),
      kb: $<HTMLCanvasElement>('.kb', el),
      ctl: $$<HTMLElement>('.fy-ctl i', el),
      wv: $<HTMLCanvasElement>('.c-w', el),
      alg: $<SVGSVGElement>('svg.alg', el),
      ev: $<HTMLCanvasElement>('.c-e', el),
      vm: $('.fy-vm i', el),
      algDrawn: '',
      algLive: null,
      dirty: true,
    };
    $('b em', el).textContent = String(ch + 1);
    const [vol, pan, rev] = partStore(ch);
    const p: Part = {
      ch,
      prog: 0,
      vol,
      pan,
      rev,
      mute: false,
      down: new Map(),
      pend: new Set(),
      shown: new Map(),
      last: null,
      hits: new Float64Array(PADS.length).fill(-1e9),
      sus: false,
      cc7: 100,
      cc10: 64,
      cc11: 127,
      bend: 0,
      row,
    };
    parts.set(ch, p);
    sendPart(p);
    /* チャンネルの順に並べる */
    const after = [...rowsEl.children].find((c) => Number((c as HTMLElement).dataset.ch) > ch);
    rowsEl.insertBefore(el, after ?? null);
    /* 選んでいるパートを押すとサイドバーを開閉し、ほかのパートを押すと選ぶだけ（鍵盤とパッドを押したときは開閉しない） */
    el.addEventListener('click', (e) => {
      if (ch === st.sel && !(e.target as Element).closest('.kb, .fy-ctl')) $('#hd-side').click();
      else if (ch !== st.sel) select(ch);
    });
    row.mute.addEventListener('click', (e) => {
      e.stopPropagation();
      p.mute = !p.mute;
      sendPart(p);
      syncMute(p);
    });
    /* 右クリック: そのパートだけを鳴らす（ソロ）。すでにそのパートだけが鳴っていれば、全パートのミュートを解く */
    row.mute.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const alone = !p.mute && [...parts.values()].every((q) => q === p || q.mute);
      for (const q of parts.values()) {
        const m = alone ? false : q !== p;
        if (q.mute === m) continue;
        q.mute = m;
        sendPart(q);
        syncMute(q);
      }
    });
    syncMute(p);
    bindPlay(p);
    bindCtl(p);
    label(p);
    return p;
  }
  function syncMute(p: Part): void {
    const b = p.row.mute,
      t = `${p.ch + 1} チャンネル: ${p.mute ? 'オフ（押すとオン' : 'オン（押すとオフ'}、右クリックでこのパートだけオン）`;
    b.setAttribute('aria-pressed', String(p.mute));
    b.title = t;
    b.setAttribute('aria-label', t);
    p.row.el.classList.toggle('muted', p.mute);
  }

  /** 行の名前と、GM の番号と系統 */
  function label(p: Part): void {
    p.row.nm.textContent = partName(p);
    p.row.sub.textContent = p.ch === DRUM_PART ? 'GM のパーカッション' : `GM ${p.prog + 1}・${familyOf(p.prog)}`;
    p.row.dirty = true;
  }

  /** 曲のチャンネルに合わせて行を並べ直す（MIDI 機器で足した行も消す） */
  function setRows(chans: readonly number[], progs: Map<number, number>): void {
    for (const [ch, p] of parts)
      if (!chans.includes(ch)) {
        p.row.el.remove();
        parts.delete(ch);
      }
    for (const ch of chans) {
      const p = ensure(ch);
      setProg(p, progs.get(ch) ?? 0);
    }
    if (!parts.has(st.sel)) st.sel = chans[0] ?? 0;
    select(st.sel);
  }

  /** パートの GM の番号を替える（音にも送る） */
  function setProg(p: Part, prog: number): void {
    if (p.ch === DRUM_PART) return;
    p.prog = prog;
    audio.prog(p.ch, prog);
    label(p);
    if (p.ch === st.sel) side();
  }

  return { sendPart, ensure, setRows, setProg };
}
