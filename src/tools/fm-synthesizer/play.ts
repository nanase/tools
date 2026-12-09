/**
 * FMシンセサイザのページの演奏: 行の鍵盤とパッドで弾く・鍵盤の下のバーを動かす、同梱の曲と MIDI ファイルの演奏
 * （PlayClock で予約し、一覧の図にも同じ時刻に知らせる）、テンポと移調
 */

import type { SynthAudio } from '@lib/acoustics/fm/audio';
import { DRUM_PART } from '@lib/acoustics/fm/engine';
import { PADS } from '@lib/music/gm';
import { PlayClock } from '@lib/music/play-clock';
import { type PlayKey, TEMPO } from '@lib/music/play-params';
import { BEND, CC, OFF, ON, PC, type Smf, type SmfEv } from '@lib/music/smf';
import { TempoMap } from '@lib/music/tempo';
import { type Line, Transport, tableLine } from '@lib/music/transport';
import { $, $$, setText } from '@lib/ui/dom';
import { ParamGroup } from '@lib/ui/param';
import { keyAt, padAt } from './draw';
import { TRANSPOSE } from './params';
import type { Part, State } from './parts';
import { type Notify, nowS } from './view';

export const NO_SOUND = '音を出せませんでした';
export const plMsg = (s: string) => setText('#pl-msg', s);
/** 曲のデータ: 出来事・ON の終わりの拍・テンポ・小節 */
export interface SongData {
  smf: Smf;
  /** ON の出来事の、対になる OFF の拍 */
  offB: Map<SmfEv, number>;
  tm: TempoMap;
  line: Line;
  progs: Map<number, number>;
}
export function prepare(smf: Smf): SongData {
  const offB = new Map<SmfEv, number>(),
    open = new Map<number, SmfEv[]>();
  for (const e of smf.ev) {
    const key = e.ch * 128 + e.a;
    if (e.k === ON) {
      const l = open.get(key) ?? [];
      l.push(e);
      open.set(key, l);
    } else if (e.k === OFF) {
      const on = open.get(key)?.shift();
      if (on) offB.set(on, e.b);
    }
  }
  const tm = new TempoMap(smf.tempo),
    progs = new Map<number, number>();
  for (const e of smf.ev) if (e.k === PC && !progs.has(e.ch)) progs.set(e.ch, e.a);
  return {
    smf,
    offB,
    tm,
    progs,
    line: tableLine({ starts: smf.starts, end: smf.end, sec: (b) => (tm.tau(b) * 60) / smf.bpm }),
  };
}

interface Play {
  d: SongData;
  /** 拍と AudioContext の時刻の対応と、出来事の予約 */
  clock: PlayClock<SmfEv>;
  timer: ReturnType<typeof setInterval>;
}
const beatOf = (p: Play, an: number) => p.d.tm.beat(p.clock.tau(an));
const AHEAD = 0.3;
const later = (t: number, fn: () => void) => setTimeout(fn, Math.max(0, (t - nowS()) * 1000));

/** 行の鍵盤とバーの操作が使う状態と動き */
export interface HandCtx extends Notify {
  audio: SynthAudio;
  st: State;
}

export function initHand(ctx: HandCtx) {
  const { audio, st, vOn, vOff, vCc, vBend } = ctx;
  /* ---------- 手で弾く（行の鍵盤とパッド） ---------- */
  function bindPlay(p: Part): void {
    const c = p.row.kb;
    /** 押している鍵の音として送ったノート。移調しても押した鍵の高さで鳴るよう、移調の分を戻して送る */
    let cur = -1;
    const unshift = (n: number) => (p.ch === DRUM_PART ? n : Math.max(0, Math.min(127, n - st.shift)));
    const up = () => {
      if (cur < 0) return;
      audio.ev({ k: OFF, ch: p.ch, a: cur, v: 0 }, 0, 1);
      vOff(p.ch, cur);
      cur = -1;
      audio.hand = false;
      audio.idle();
    };
    c.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const r = c.getBoundingClientRect(),
        x = e.clientX - r.left,
        y = e.clientY - r.top;
      let n: number;
      if (p.ch === DRUM_PART) {
        const i = padAt(x, y, r.width, r.height);
        if (i < 0) return;
        n = PADS[i].notes.includes(st.editNote) ? st.editNote : PADS[i].notes[PADS[i].notes.length > 1 ? 1 : 0];
        st.editNote = n;
      } else n = unshift(keyAt(x, y, r.width, r.height));
      c.setPointerCapture(e.pointerId);
      cur = n;
      audio.hand = true;
      void audio.ready().then((ok) => {
        if (!ok) plMsg(NO_SOUND);
        else if (cur === n) audio.ev({ k: ON, ch: p.ch, a: n, v: 100 }, 0, 1);
      });
      vOn(p.ch, n, 100 / 127);
    });
    /* 押したまま動かすと、別の鍵（パッド）に移ったところで前の音を離して新しい音を鳴らす */
    c.addEventListener('pointermove', (e) => {
      if (cur < 0 || !c.hasPointerCapture(e.pointerId)) return;
      const r = c.getBoundingClientRect(),
        x = e.clientX - r.left,
        y = Math.min(r.height - 1, Math.max(0, e.clientY - r.top));
      let n: number;
      if (p.ch === DRUM_PART) {
        const i = padAt(x, y, r.width, r.height);
        if (i < 0) return;
        n = PADS[i].notes.includes(st.editNote) ? st.editNote : PADS[i].notes[PADS[i].notes.length > 1 ? 1 : 0];
      } else n = unshift(keyAt(Math.min(r.width - 1, Math.max(0, x)), y, r.width, r.height));
      if (n === cur) return;
      audio.ev({ k: OFF, ch: p.ch, a: cur, v: 0 }, 0, 1);
      vOff(p.ch, cur);
      cur = n;
      if (p.ch === DRUM_PART) st.editNote = n;
      audio.ev({ k: ON, ch: p.ch, a: n, v: 100 }, 0, 1);
      vOn(p.ch, n, 100 / 127);
    });
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
  }

  /*
   * 鍵盤の下のバーを押して動かす: 音量（CC 7）・エクスプレッション（CC 11）・ピッチベンド・定位（CC 10）。
   * MIDI 機器のつまみと同じく送るので、曲がそのあとに送る値で上書きされる。ピッチベンドは離すと中央へ戻る
   */
  function bindCtl(p: Part): void {
    const box = $('.fy-ctl', p.row.el),
      bars = $$<HTMLElement>(':scope > span', box);
    let cur = -1;
    const put = (e: PointerEvent) => {
      const r = bars[cur].getBoundingClientRect(),
        x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      if (cur === 0 || cur === 1) {
        const num = cur === 0 ? 7 : 11,
          v = Math.round(x * 127);
        audio.cc(p.ch, num, v);
        vCc(p.ch, num, v);
      } else if (cur === 2) {
        audio.bend(p.ch, 2 * x - 1);
        vBend(p.ch, 2 * x - 1);
      } else {
        /* 表示の定位はパートの定位に CC 10 を足したものなので、押した位置になるように CC 10 を決める */
        const v = Math.max(0, Math.min(127, Math.round(64 + (2 * x - 1 - p.pan) * 63)));
        audio.cc(p.ch, 10, v);
        vCc(p.ch, 10, v);
      }
    };
    box.addEventListener('pointerdown', (e) => {
      /* 押した横位置のバー（バーの間の隙間は近い方） */
      let best = Number.POSITIVE_INFINITY;
      bars.forEach((b, i) => {
        const r = b.getBoundingClientRect(),
          d = Math.max(0, r.left - e.clientX, e.clientX - r.right);
        if (d < best) {
          best = d;
          cur = i;
        }
      });
      e.preventDefault();
      box.setPointerCapture(e.pointerId);
      put(e);
    });
    box.addEventListener('pointermove', (e) => {
      if (cur >= 0 && box.hasPointerCapture(e.pointerId)) put(e);
    });
    const up = () => {
      if (cur === 2) {
        audio.bend(p.ch, 0);
        vBend(p.ch, 0);
      }
      cur = -1;
    };
    box.addEventListener('pointerup', up);
    box.addEventListener('pointercancel', up);
  }

  return { bindPlay, bindCtl };
}

/** 曲の演奏が使う状態と動き（client.ts と各ファイルの持つもの） */
export interface PlayCtx extends Notify {
  audio: SynthAudio;
  parts: Map<number, Part>;
  st: State;
  /** 曲の選択 */
  songSel: HTMLSelectElement;
  /** 曲を読み込む（midi.ts） */
  loadSong: (v: string) => Promise<SongData | null>;
  /** 曲のチャンネルに合わせて行を並べ直す・パートの GM の番号を替える（parts.ts） */
  setRows: (chans: readonly number[], progs: Map<number, number>) => void;
  setProg: (p: Part, prog: number) => void;
  /** すべての音を離したことを知らせる・次のフレームで描く（view.ts） */
  vAll: () => void;
  wake: () => void;
}

export function initPlay(ctx: PlayCtx) {
  const { audio, parts, st, songSel, loadSong, setRows, setProg, vOn, vOff, vCc, vBend, vAll, wake } = ctx;
  /** 選んだ曲を読み込み、行と演奏の位置の欄を合わせる */
  async function showSong(): Promise<void> {
    const v = songSel.value;
    transport.setLine(null);
    const d = await loadSong(v);
    if (songSel.value !== v) return;
    if (!d) {
      plMsg('曲を読み込めませんでした');
      return;
    }
    plMsg('');
    transport.setLine(d.line);
    setRows(d.smf.chans, d.progs);
  }

  let PL: Play | null = null;
  let tempo = 100;
  const spbOf = (d: SongData) => 60 / (d.smf.bpm * (tempo / 100));

  async function startSong(b0: number): Promise<void> {
    if (!(await audio.ready())) {
      plMsg(NO_SOUND);
      return;
    }
    const v = songSel.value,
      d = await loadSong(v);
    if (!d) {
      plMsg('曲を読み込めませんでした');
      return;
    }
    if (PL || songSel.value !== v) return;
    plMsg('');
    const now = audio.now() ?? 0,
      rest: SmfEv[] = [];
    /* 弾き始める拍より前の音色とコントローラはすぐ送り、伸ばしている音はその拍から弾く */
    for (let k = 0; k < 16; k++) {
      audio.ev({ k: CC, ch: k, a: 121, v: 0 }, 0, 0);
      vCc(k, 121, 0);
    }
    for (const e of d.smf.ev) {
      if (e.b >= b0 - 1e-6) rest.push(e);
      else if (e.k === PC || e.k === CC || e.k === BEND) {
        audio.ev(e, 0, 0);
        if (e.k === CC) vCc(e.ch, e.a, e.v);
        else if (e.k === BEND) vBend(e.ch, e.v);
        if (e.k === PC) {
          const p = parts.get(e.ch);
          if (p) setProg(p, e.a);
        }
      } else if (e.k === ON && (d.offB.get(e) ?? 0) > b0 + 1e-6)
        rest.push({ ...e, b: b0 }, { ...e, k: OFF, b: d.offB.get(e) ?? b0 });
    }
    rest.sort((x, y) => x.b - y.b || +(x.k === ON) - +(y.k === ON));
    audio.song = true;
    PL = {
      d,
      clock: new PlayClock({
        ev: rest,
        tauOf: (b) => d.tm.tau(b),
        tau0: d.tm.tau(b0),
        now,
        lead: 0.15,
        ahead: AHEAD,
        spb: spbOf(d),
      }),
      timer: setInterval(tick, 40),
    };
    transport.sync();
    tick();
    wake();
  }
  function stopSong(): void {
    if (!PL) return;
    clearInterval(PL.timer);
    PL = null;
    audio.stop();
    audio.song = false;
    audio.idle();
    vAll();
    transport.sync();
  }
  function pauseSong(): number {
    const p = PL;
    if (!p) return 0;
    const b = Math.min(p.d.smf.end, beatOf(p, audio.now() ?? p.clock.at0));
    stopSong();
    return b;
  }
  function tick(): void {
    const p = PL;
    if (!p) return;
    const an = audio.now();
    if (an === null) return;
    p.clock.tick(an, spbOf(p.d), (e, at, toPerf) => {
      audio.ev(e, at, 0);
      later(toPerf(at), () => {
        if (PL !== p) return;
        if (e.k === ON) vOn(e.ch, e.a, e.v / 127);
        else if (e.k === OFF) vOff(e.ch, e.a);
        else if (e.k === CC) vCc(e.ch, e.a, e.v);
        else if (e.k === BEND) vBend(e.ch, e.v);
        else if (e.k === PC) {
          const q = parts.get(e.ch);
          if (q && q.prog !== e.a) setProg(q, e.a);
        }
      });
    });
    const beat = beatOf(p, an);
    transport.setPos(Math.min(beat, p.d.smf.end));
    if (p.clock.done && beat > p.d.smf.end + 1) {
      stopSong();
      transport.stopped(true);
    }
  }
  const transport = new Transport({
    active: () => !!PL,
    start: startSong,
    stop: stopSong,
    pause: pauseSong,
    tempo: () => tempo,
  });
  new ParamGroup<PlayKey>([TEMPO], (v, k) => {
    tempo = v.tempo;
    if (k) transport.refresh();
  });
  new ParamGroup<'tr'>([TRANSPOSE], (v) => {
    st.shift = v.tr;
    audio.transpose(v.tr);
  });

  return { transport, stopSong, showSong, tick, playing: () => !!PL };
}
