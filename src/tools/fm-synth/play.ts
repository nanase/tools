/**
 * FM 音源のページの演奏: 鍵盤（押している間だけ鳴らす）と再生ボタン、曲の演奏（PlayClock で予約し、すべての音を今の音色で弾く）、
 * 鳴っている鍵の印、パニック。状態（鍵盤・強さとトランスポーズ）は client.ts が持ち、initPlay に渡す
 */

import { autoPause } from '@lib/music/auto-pause';
import { NO_PART } from '@lib/music/midi-file-box';
import { noteHz } from '@lib/music/note';
import { PieceCache } from '@lib/music/piece';
import { PiecePlayer } from '@lib/music/piece-player';
import { PlayClock } from '@lib/music/play-clock';
import { type PlayKey, TEMPO } from '@lib/music/play-params';
import { scoreRetry } from '@lib/music/score-load';
import { TempoMap } from '@lib/music/tempo';
import { evenLine, type Line, Transport, tableLine } from '@lib/music/transport';
import { nowS } from '@lib/num/clock';
import { fmt, fmtR } from '@lib/num/format';
import { $, $$, setText as txt } from '@lib/ui/dom';
import { ParamGroup } from '@lib/ui/param';
import { store } from '@lib/ui/store';
import type { FmAudio } from './audio';
import { fileSong } from './file';
import { KEYS, noteName, OCT, TR } from './params';
import { type Piece, type PieceData, pieceOf } from './score';

export const NO_SOUND = '音を出せませんでした';
const later = (t: number, fn: () => void) => setTimeout(fn, Math.max(0, (t - nowS()) * 1000));

/** 鍵盤の音の id（曲の音は 0 以上、MIDI の音は −1〜−128） */
const KEY_ID = -1000;

/** 曲の音 1 つ。v はベロシティ（MIDI ファイルだけ）、m は鳴らした高さ（トランスポーズ後）、vis は鍵の印（0 = まだ・1 = 出している・2 = 消した） */
interface Note {
  id: number;
  n: number;
  v?: number;
  m: number;
  vis: 0 | 1 | 2;
}
interface Ev {
  b: number;
  on: boolean;
  x: Note;
}
interface Play {
  /** 拍と AudioContext の時刻の対応と、出来事の予約 */
  clock: PlayClock<Ev>;
  tm: TempoMap;
  last: number;
  timer: ReturnType<typeof setInterval>;
  piece: Piece;
}
const tempoOf = (d: PieceData) => new TempoMap(d.tempo);
const endOf = (d: PieceData) => Math.max(...d.notes.map((x) => x.t + x.d));
/** 拍の順。同じ拍では 終わり → 始まり の順 */
const byBeat = (a: Ev, b: Ev) => a.b - b.b || +a.on - +b.on;
/** 曲の出来事（音の始まりと終わり）。同じ高さの音を続けて弾くときに間があくよう、終わりを少し早める */
function eventsOf(d: PieceData): Ev[] {
  const ev: Ev[] = [];
  d.notes.forEach((y, id) => {
    const x: Note = { id, n: y.n, v: y.v, m: y.n, vis: 0 };
    ev.push({ b: y.t, on: true, x }, { b: y.t + Math.max(y.d * 0.95, y.d - 0.06), on: false, x });
  });
  return ev.sort(byBeat);
}
/** AudioContext の時刻 an での曲の拍（鳴り始める前は、弾き始める位置） */
const beatOf = (p: Play, an: number) => p.tm.beat(p.clock.tau(an));
function lineOf(pc: Piece, d: PieceData): Line {
  const tm = tempoOf(d),
    sec = (b: number) => (tm.tau(b) * 60) / pc.bpm;
  return d.starts
    ? tableLine({ starts: d.starts, end: endOf(d), sec })
    : evenLine({ bar: pc.bar, pickup: pc.pickup, end: endOf(d), sec });
}
/** 途中から弾くときに、弾き始める拍より前でも含める音の拍（小節の頭の直前の短い音） */
const EARLY = 0.05;
const AHEAD = 0.3;

/** 演奏が読み書きする状態（client.ts の持つもの） */
export interface PlayCtx {
  /** 鍵盤: 選んでいる音（MIDI のノート番号）と、左端の C のオクターブ */
  KB: { n: number; o: number };
  /** 強さ（1〜127）とトランスポーズ（半音） */
  S: { vel: number; tr: number };
  audio: FmAudio;
  f0: () => number;
  /** 音色を作り直して描く */
  update: () => void;
  /** 結線図を動かし始める */
  kick: () => void;
  /** MIDI 機器で押している鍵 → 鳴らした高さ（トランスポーズ後） */
  midiHeld: Map<number, number>;
}

export function initPlay(ctx: PlayCtx) {
  const { KB, S, audio, f0, update, kick, midiHeld } = ctx;
  /* ---------- 鍵盤と音 ---------- */
  const kb = $('#kb'),
    keys = $$<HTMLButtonElement>('.kk', kb),
    playBtn = $('#playBtn');
  function syncKb(): void {
    const c0 = 12 * (KB.o + 1);
    for (const b of keys) {
      const n = c0 + Number(b.dataset.i);
      b.setAttribute('aria-pressed', String(n === KB.n));
      b.setAttribute('aria-label', `${noteName(n)} ${fmt(noteHz(n), 'Hz', 5)}`);
      const lab = b.querySelector('span');
      if (lab) lab.textContent = n % 12 === 0 ? noteName(n) : '';
    }
    txt('#kb-rng', `${noteName(c0)}–${noteName(c0 + KEYS - 1)}`);
    txt('#kb-note', noteName(KB.n));
    txt('#kb-hz', fmtR(noteHz(KB.n), 'Hz', 5));
    $<HTMLButtonElement>('#octDn').disabled = KB.o <= OCT.min;
    $<HTMLButtonElement>('#octUp').disabled = KB.o >= OCT.max;
    litKeys();
  }
  function pick(n: number): void {
    if (n === KB.n) return;
    KB.n = n;
    store('kb:n', n);
    syncKb();
    update();
  }
  for (const [id, d] of [
    ['#octDn', -1],
    ['#octUp', 1],
  ] as const)
    $(id).addEventListener('click', () => {
      KB.o = Math.max(OCT.min, Math.min(OCT.max, KB.o + d));
      store('kb:o', KB.o);
      syncKb();
    });

  function syncSnd(err = ''): void {
    playBtn.setAttribute('aria-pressed', String(audio.latch));
    $('#sndLed').classList.toggle('on', audio.play);
    txt('#snd-msg', err);
  }
  playBtn.addEventListener('click', async () => {
    const ok = await audio.setLatch(!audio.latch);
    if (!ok) audio.latch = false;
    syncSnd(ok ? '' : NO_SOUND);
  });

  /*
   * 鍵盤: 押している間だけ、エンベロープを掛けて鳴らす（再生ボタンで鳴らしている間は音の高さだけ変える）。
   * 押したまま横へ動かすと、移った鍵の音を鳴らし直す
   */
  const keyAt = (e: Event) => (e.target as Element).closest<HTMLButtonElement>('.kk');
  const keyNote = (b: HTMLButtonElement) => 12 * (KB.o + 1) + Number(b.dataset.i);
  let down = false;
  function keyOn(): void {
    if (audio.latch || audio.now() === null) return;
    audio.on(KEY_ID, f0(), 0, S.vel / 127);
    kick();
  }
  async function hold(on: boolean): Promise<void> {
    if (down === on) return;
    down = on;
    if (!on) audio.off(KEY_ID, 0);
    const ok = await audio.setHold(on);
    syncSnd(ok ? '' : NO_SOUND);
    if (on && ok && down) keyOn();
  }
  kb.addEventListener('pointerdown', (e) => {
    const b = keyAt(e);
    if (!b || e.button !== 0) return;
    b.releasePointerCapture(e.pointerId);
    pick(keyNote(b));
    void hold(true);
  });
  kb.addEventListener('pointerover', (e) => {
    const b = keyAt(e);
    if (!b || !down || keyNote(b) === KB.n) return;
    pick(keyNote(b));
    keyOn();
  });
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => void hold(false));
  kb.addEventListener('click', (e) => {
    const b = keyAt(e);
    /* キーボードの Enter・Space は音の高さを選ぶだけ */
    if (b && e.detail === 0) pick(keyNote(b));
  });

  /* ---------- 曲の演奏 ---------- */
  /* 曲（ドロップダウン）。選んだ曲は保存する */
  const piece = $<HTMLSelectElement>('#piece');
  const plMsg = (s: string) => txt('#pl-msg', s);
  /* 手持ちの MIDI ファイル: 曲の一覧の「MIDI ファイルを開く…」と、パートの一覧（複数を選べる。どれも今の音色で弾く） */
  const player = new PiecePlayer({
    select: piece,
    pieceOf,
    pick: 'many',
    inst: 'FM音源',
    range: () => [0, 127],
    defaults: (ps) => new Map(ps.filter((p) => !p.drum).map((p) => [p.id, true])),
    fileSong: (smf, ps, box) => fileSong(smf, ps, box.name),
    changed: () => {
      pending = 0;
      cache.dropFile();
      if (PL) stopPiece();
      void showLine();
    },
    say: (s) => plMsg(s),
    ready: () => audio.ready(),
    playNew: () => transport.playNew(),
  });
  let tempo = TEMPO.v;

  /* 鳴っている鍵の印（鍵盤に見えている範囲だけ）。同じ高さの音が重なることがあるので数える */
  const lit = new Map<number, number>();
  function litKeys(): void {
    const c0 = 12 * (KB.o + 1);
    for (const b of keys) b.classList.toggle('on', (lit.get(c0 + Number(b.dataset.i)) ?? 0) > 0);
  }
  function light(n: number, on: boolean): void {
    const c = (lit.get(n) ?? 0) + (on ? 1 : -1);
    if (c > 0) lit.set(n, c);
    else lit.delete(n);
    keys.find((b) => keyNote(b) === n)?.classList.toggle('on', c > 0);
  }

  let PL: Play | null = null;
  const retry = scoreRetry<PieceData>(
    () => new Worker(new URL('./score-worker.ts', import.meta.url), { type: 'module' }),
  );
  const cache = new PieceCache<Piece, PieceData>((pc) => retry(pc.load, pc.v));
  const spbOf = (pc: Piece) => 60 / (pc.bpm * (tempo / 100));
  /** 選んだ曲を読み込んで、演奏の位置の欄に小節を描く */
  async function showLine(): Promise<void> {
    const pc = player.current(),
      rev = player.revision;
    transport.setLine(null);
    if (!pc) return;
    const d = await cache.get(pc);
    if (player.revision !== rev) return;
    if (d) transport.setLine(lineOf(pc, d));
    else plMsg('曲を読み込めませんでした');
  }
  /** 弾き始めの通し番号と、音の準備と曲の読み込みを待っている弾き始めの番号（待っていなければ 0） */
  let startSeq = 0,
    pending = 0;
  /** 音の準備をして、選んでいる曲を読み込む。弾けなければ知らせて null。弾き始め id を取りやめたら、知らせずに null */
  async function loadPiece(id: number): Promise<{ pc: Piece; d: PieceData } | null> {
    const pc = player.current();
    if (!pc) {
      plMsg(NO_PART);
      return null;
    }
    const ok = await audio.ready();
    if (pending !== id) return null;
    if (!ok) {
      plMsg(NO_SOUND);
      return null;
    }
    plMsg('');
    const d = await cache.get(pc);
    if (pending !== id) return null;
    if (!d) {
      plMsg('曲を読み込めませんでした');
      return null;
    }
    return { pc, d };
  }
  /**
   * 演奏の位置の拍から演奏する。その拍で伸ばしている音は、その拍で弾き直す。待つ間の操作は弾き始めたあとの同じ操作と
   * 同じにする: 押し直しと曲やパートの選び直し（ファイルを開くのも含む）は取りやめ、位置を動かしたら動かした先から弾く
   */
  async function startPiece(): Promise<void> {
    if (pending) {
      pending = 0;
      return;
    }
    const id = ++startSeq;
    pending = id;
    /* 例外になったときも、待ちを終える（終えないと、次の押し直しが取りやめになるだけで始まらない） */
    const loaded = await loadPiece(id).catch((e) => {
      if (pending === id) pending = 0;
      throw e;
    });
    if (pending !== id) return;
    pending = 0;
    if (!loaded || PL) return;
    const { pc, d } = loaded,
      b0 = transport.at;
    const all = eventsOf(d),
      i0 = all.findIndex((e) => e.b >= b0 - EARLY),
      i = i0 < 0 ? all.length : i0,
      rest = all.slice(i),
      ends = new Map<Note, number>(),
      now = audio.now() ?? 0,
      tm = tempoOf(d);
    for (const e of rest) if (!e.on) ends.set(e.x, e.b);
    for (const e of all.slice(0, i)) if (e.on && (ends.get(e.x) ?? 0) > b0 + 1e-6) rest.push({ ...e, b: b0 });
    audio.song = true;
    PL = {
      clock: new PlayClock({
        ev: rest.sort(byBeat),
        tauOf: (b) => tm.tau(b),
        tau0: tm.tau(b0),
        now,
        lead: 0.15,
        ahead: AHEAD,
        spb: spbOf(pc),
      }),
      tm,
      last: endOf(d),
      timer: setInterval(tick, 40),
      piece: pc,
    };
    transport.sync();
    tick();
  }
  function stopPiece(): void {
    if (!PL) return;
    clearInterval(PL.timer);
    PL = null;
    audio.stop();
    audio.song = false;
    audio.idle();
    lit.clear();
    /* MIDI で押している鍵の印は残す */
    for (const m of midiHeld.values()) lit.set(m, (lit.get(m) ?? 0) + 1);
    litKeys();
    transport.sync();
  }
  /** 一時停止: 演奏を止めて、鳴っている音を離す（その間も鍵盤で弾ける）。止めた拍を返す */
  function pausePiece(): number {
    const p = PL;
    if (!p) return 0;
    const beat = Math.min(p.last, beatOf(p, audio.now() ?? p.clock.at0));
    stopPiece();
    return beat;
  }
  /** トランスポーズした高さ（0〜127） */
  const shifted = (n: number) => Math.max(0, Math.min(127, n + S.tr));
  function tick(): void {
    const p = PL;
    if (!p) return;
    const an = audio.now();
    if (an === null) return;
    p.clock.tick(an, spbOf(p.piece), (e, at, toPerf) => {
      const x = e.x;
      if (e.on) {
        x.m = shifted(x.n);
        audio.on(x.id, noteHz(x.m), at, (x.v ?? S.vel) / 127);
        later(toPerf(at), () => {
          if (PL !== p || x.vis) return;
          x.vis = 1;
          light(x.m, true);
          kick();
        });
      } else {
        audio.off(x.id, at);
        later(toPerf(at), () => {
          if (PL !== p || x.vis !== 1) return;
          x.vis = 2;
          light(x.m, false);
        });
      }
    });
    const beat = beatOf(p, an);
    transport.setPos(Math.min(beat, p.last));
    if (p.clock.done && beat > p.last + 1) {
      stopPiece();
      transport.stopped(true);
    }
  }
  const transport = new Transport({
    active: () => !!PL,
    start: startPiece,
    stop: stopPiece,
    pause: pausePiece,
    tempo: () => tempo,
  });
  new ParamGroup<PlayKey>([TEMPO], (v, k) => {
    tempo = v.tempo;
    if (k) transport.refresh();
  });
  new ParamGroup<'tr'>([TR], (v) => {
    S.tr = v.tr;
  });
  autoPause(audio, { pause: () => transport.pause(), hidden: tick });
  /* ブラウザや OS が AudioContext を止めたら、再生ボタンの音も止める */
  {
    const lost = audio.onLost;
    audio.onLost = () => {
      lost?.();
      if (!audio.latch) return;
      audio.latch = false;
      syncSnd();
    };
  }
  /* 鳴っている音をすべて止める（曲の演奏は続ける。再生ボタンの音も止める） */
  $('#panicBtn').addEventListener('click', () => {
    audio.panic();
    midiHeld.clear();
    lit.clear();
    litKeys();
    if (audio.latch) void audio.setLatch(false).then(() => syncSnd());
  });

  return { syncKb, pick, syncSnd, light, shifted, showLine, playing: () => !!PL };
}
