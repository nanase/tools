/**
 * ピアノのページの演奏: 曲の選択と、演奏の開始・停止・一時停止・予約。鍵盤から鍵を打つ・離す、リリースと消音。
 * 曲の演奏は先の音を少しずつ予約する。楽譜の図に出す中身も、演奏の位置から求める
 */

import type { PianoAudio } from '@lib/acoustics/piano/audio';
import { NO_DAMPER } from '@lib/acoustics/piano/model';
import type { Blow } from '@lib/acoustics/piano/rig';
import { KEY_HI, KEY_LO, KEYS } from '@lib/acoustics/piano/strings';
import { autoPause } from '@lib/music/auto-pause';
import { barStarts } from '@lib/music/bars';
import { NO_PART } from '@lib/music/midi-file-box';
import { noteName } from '@lib/music/note';
import { PieceCache } from '@lib/music/piece';
import { PiecePlayer } from '@lib/music/piece-player';
import { PlayClock } from '@lib/music/play-clock';
import { scoreRetry } from '@lib/music/score-load';
import { StartGate } from '@lib/music/start-gate';
import { evenLine, type Line, Transport, tableLine } from '@lib/music/transport';
import type { Choice } from '@lib/ui/choice';
import { $, setText as txt } from '@lib/ui/dom';
import { HI as FILE_HI, LO as FILE_LO, fileSong } from './file';
import { pedalSpans, type RollNote, type RollView, rollWindow } from './kbview';
import type { Keys } from './keys';
import { VEL } from './params';
import { eventsFrom, type Piece, type PieceData, type PlayEv, pieceOf, playEvents, TempoMap, tempoOf } from './score';
import { Strikes } from './strikes';

/** 演奏が読むページの状態と、ほかの部分の操作（client.ts が渡す） */
export interface PlayCtx {
  S: { last: number; lastV: number | null; held: Set<number> };
  V: { readonly vel: number; readonly tempo: number };
  audio: PianoAudio;
  keys: Keys;
  nowS: () => number;
  qv: (v: number) => number;
  ped: Choice<'auto' | 'on' | 'off'>;
  pv: Choice<'auto' | 'fix'>;
  thump: Choice<string>;
  livePedal: () => boolean;
  softOn: () => boolean;
  sdOf: (k: number) => number;
  table: () => void;
  results: () => void;
  boardView: () => void;
  renderOut: () => void;
}

export function createPlay(c: PlayCtx) {
  const { S, V, audio, keys, nowS, qv, ped, pv, thump, livePedal, softOn, sdOf, table, results, boardView, renderOut } =
    c;

  /* 曲（ドロップダウン）。選んだ曲は保存する。手持ちの MIDI ファイル: 曲の一覧の「MIDI ファイルを開く…」と、パートの一覧（複数を選べる） */
  const piece = $<HTMLSelectElement>('#piece');
  const player = new PiecePlayer({
    select: piece,
    pieceOf,
    pick: 'many',
    inst: 'ピアノ',
    range: () => [FILE_LO, FILE_HI],
    defaults: (ps) => new Map(ps.filter((p) => !p.drum).map((p) => [p.id, true])),
    fileSong: (smf, ps, box) => fileSong(smf, ps, box.shift, box.name),
    changed: () => {
      gate.cancel();
      noteCache.dropFile();
      if (PL) stopPiece();
      void showLine();
    },
    say: (s) => sndMsg(s),
    ready: () => audio.ready(),
    playNew: () => transport.playNew(),
  });

  /* ---------- 打鍵（鍵盤） ---------- */
  const NO_SOUND = '音を出せませんでした。';
  const sndMsg = (s: string) => txt('#snd-msg', s);
  const strikes = new Strikes();
  /**
   * 時刻 at に、鍵ごとにダンパーが上がっているか（held は押している鍵、pedal はペダル）。打ってすぐ離した鍵は、
   * ダンパーが下りるまで上がっている（engine.ts の release）
   */
  function freeOf(held: Set<number>, pedal: boolean, at: number): Uint8Array {
    const f = new Uint8Array(KEYS),
      wait = strikes.waiting(at);
    for (let k = KEY_LO; k <= KEY_HI; k++) f[k - KEY_LO] = +(pedal || held.has(k) || k >= NO_DAMPER || wait.has(k));
    return f;
  }
  function syncPedal(): void {
    if (PL) return;
    const on = livePedal();
    audio.pedal(on);
    keys.setPedal(on);
    $('#pedLed').classList.toggle('on', on);
  }

  /**
   * 鍵 k を打つ。vel は MIDI で打つときのハンマーの速さ [m/s]（なければ「打鍵」のベロシティ）。
   * 曲の演奏中は、MIDI の鍵だけ曲に重ねて弾ける。曲の準備を待つ間も、演奏中と同じく画面の鍵は受け付けない
   * （受け付けると、弾き始めた曲の先頭にその音が重なる）
   */
  async function press(k: number, vel?: number): Promise<void> {
    const midi = vel !== undefined;
    if ((PL || gate.waiting) && !midi) return;
    S.held.add(k);
    keys.setDown(k, true);
    const ok = await audio.ready();
    sndMsg(ok ? '' : NO_SOUND);
    if (!ok) return;
    /*
     * 準備の間に離したときも打ち、すぐダンパーを下ろす。指で押したときは、離すまで AudioContext が動かない
     * （ブラウザは指の pointerdown を利用者の操作として扱わない。lib/audio/gesture.ts の wakeOnRelease）
     */
    const gone = !S.held.has(k);
    /* AudioWorklet を作った直後や、リリースでペダルを離したあとでも、ペダルの状態をそろえる（曲の演奏中は曲のペダル） */
    syncPedal();
    const p = PL,
      an = audio.now() ?? 0,
      free = p
        ? freeOf(new Set([...S.held, ...p.held.keys()]), p.pedal || livePedal(), an)
        : freeOf(S.held, livePedal(), an),
      t = nowS(),
      v = qv(vel ?? V.vel),
      view = audio.strike(k, v, softOn(), Number(thump.value), free);
    strikes.add(k, an, an);
    if (gone) audio.release(k);
    S.lastV = midi ? v : null;
    txt('#kb-live', noteName(k));
    /* ダンパーは図が鍵とペダルの状態から決める（表示が届く前に離していても、離した時刻から止める） */
    void view.then((vw) => keys.set(k, { view: vw, t0: t, v, damp: Infinity, sd: sdOf(k) }));
    S.last = k;
    showLastSoon();
  }
  /** 最後に打った鍵の表・計算結果・響板・音の波形（グリッサンドで続けて打つときは、まとめて 1 回描く） */
  let shown = -1,
    showTimer: ReturnType<typeof setTimeout> | undefined;
  function showLastSoon(): void {
    clearTimeout(showTimer);
    showTimer = setTimeout(() => {
      if (shown !== S.last) {
        shown = S.last;
        table();
        results();
        boardView();
      }
      renderOut();
    }, 60);
  }
  /** 鍵 k から手を離す。midi なら曲の演奏中も離す */
  function lift(k: number, midi = false): void {
    if (PL && !midi) return;
    if (midi && !S.held.has(k)) return;
    S.held.delete(k);
    keys.setDown(k, false);
    audio.release(k);
  }

  /* リリース: 押しているすべての鍵（手でも曲でも）から手を離し、ペダルで上がっているダンパーも下ろす。
     演奏は続け、曲なら次の打鍵・ペダルからまた効く。曲があとで離す鍵は、もう離れていても問題ない */
  $('#relBtn').addEventListener('click', () => {
    const an = audio.now() ?? 0;
    S.held.clear();
    audio.releaseAll(an);
    keys.upAll();
    keys.setPedal(false);
    $('#pedLed').classList.remove('on');
    const p = PL;
    if (!p) return;
    /* 予約済みのイベントのうち、今より前に打った鍵とペダルを離したことにする（今より後の予約はそのまま） */
    for (const k of [...p.held.keys()]) if ((p.lastOn.get(k) ?? 0) <= an) p.held.delete(k);
    if (p.pedalAt <= an) p.pedal = false;
  });

  /* 消音: 鳴っている弦をすべて止める。演奏は続け、止めたときに消えた先の予約は、今から先のイベントとして予約し直す */
  $('#muteBtn').addEventListener('click', () => {
    audio.stop(0.06);
    strikes.clear();
    const t = nowS();
    for (const k of keys.sounding()) keys.dampAt(k, t, 40);
    const p = PL,
      an = audio.now();
    if (!p || an === null) return;
    p.clock.rewind(an);
    p.held.clear();
    keys.upAll();
    tick();
  });

  /* ---------- 演奏 ---------- */
  type Ev = PlayEv;
  interface Play {
    /** 拍と AudioContext の時刻の対応と、イベントの予約 */
    clock: PlayClock<Ev>;
    /** テンポの比の表（τ を拍へ戻す） */
    tm: TempoMap;
    last: number;
    timer: ReturnType<typeof setInterval>;
    piece: Piece;
    /** 予約した時点での、押している鍵とペダル（共鳴する弦を決める） */
    held: Map<number, number>;
    pedal: boolean;
    /** 鍵ごとの最後に打った時刻と、最後のペダルのイベントの時刻（AudioContext の時刻。リリースで使う） */
    lastOn: Map<number, number>;
    pedalAt: number;
  }
  let PL: Play | null = null;
  const retry = scoreRetry<PieceData>(
    () => new Worker(new URL('./score-worker.ts', import.meta.url), { type: 'module' }),
  );
  const noteCache = new PieceCache<Piece, PieceData>((pc) => retry(pc.load, pc.v));
  const spbOf = (pc: Piece) => 60 / (pc.bpm * (V.tempo / 100));
  const endOf = (d: PieceData) => Math.max(...d.notes.map((x) => x.t + x.d));
  /** 曲の小節（拍子の変わる曲は、拍子の変化に従う） */
  const lineOf = (pc: Piece, d: PieceData): Line => {
    const tm = new TempoMap(tempoOf(pc, d)),
      end = endOf(d),
      sec = (b: number) => (tm.tau(b) * 60) / pc.bpm;
    return d.meter
      ? tableLine({ starts: barStarts(d.meter, pc.pickup, end), end, sec })
      : evenLine({ bar: pc.bar, pickup: pc.pickup, end, sec });
  };
  /** 選んだ曲を読み込んで、演奏の位置の欄に小節を描く */
  async function showLine(): Promise<void> {
    const pc = player.current(),
      rev = player.revision;
    transport.setLine(null);
    if (!pc) return;
    const d = await noteCache.get(pc);
    if (player.revision !== rev) return;
    if (d) {
      transport.setLine(lineOf(pc, d));
      audio.prime(firstBlows(pc, d));
    } else sndMsg('曲を読み込めませんでした。');
  }
  function syncPlay(): void {
    transport.sync();
  }
  /** 音の準備と曲の読み込みを待っている弾き始め */
  const gate = new StartGate();
  interface Loaded {
    pc: Piece;
    data: PieceData;
    /** 音の準備の間に時計がすぐ落ち着いて、鳴り始めるまでの待ちを短くしてよいか */
    quick: boolean;
  }
  /** 音の準備をして、選んでいる曲を読み込む。弾けなければ知らせて null。弾き始めを中止したら（live が false）、知らせずに null */
  async function loadPiece(live: () => boolean): Promise<Loaded | null> {
    const ok = await audio.ready();
    if (!live()) return null;
    if (!ok) {
      sndMsg(NO_SOUND);
      return null;
    }
    const pc = player.current();
    if (!pc) {
      sndMsg(NO_PART);
      return null;
    }
    sndMsg('');
    const data = await noteCache.get(pc);
    if (!live()) return null;
    if (!data) {
      sndMsg('曲を読み込めませんでした。');
      return null;
    }
    let at = transport.at,
      quick = await audio.settle(firstBlows(pc, data));
    /* 待つ間に位置を動かしたら、動かした先の打鍵も用意する */
    while (live() && at !== transport.at) {
      at = transport.at;
      quick = await audio.settle(firstBlows(pc, data), true);
    }
    return live() ? { pc, data, quick } : null;
  }
  /** 今の位置から弾くときの、初めのいくつかの打鍵（音の準備で、先に計算しておく） */
  function firstBlows(pc: Piece, data: PieceData): Blow[] {
    return eventsFrom(playEvents(pc, data.notes, VEL.v, ped.value, data.pedal), transport.at)
      .ev.filter((e) => e.type === 'on')
      .slice(0, PRIME)
      .map((e) => ({ key: e.key, ...blowOf(e), free: new Uint8Array(KEYS) }));
  }
  /** 曲の打鍵の、鍵のほかの指定 */
  const blowOf = (e: { v: number }) => ({
    v: qv(pv.value === 'fix' ? V.vel : e.v),
    soft: softOn(),
    thump: Number(thump.value),
  });
  /**
   * 演奏の位置の拍から演奏する。待つ間の操作は弾き始めたあとの同じ操作と同じにする: 押し直しと曲やパートの
   * 選び直しは中止し、位置を動かしたら動かした先から弾く（手で打つ鍵は、演奏中も曲を止めないので中止しない）
   */
  async function startPiece(): Promise<void> {
    /* 待つ間に押し直したときと中止したときは始めない */
    const loaded = await gate.start(loadPiece);
    /* 曲を読み込む間に計算の Worker が壊れたら、始めない（メッセージは onBroken が出している） */
    if (!loaded || PL || audio.broken) return;
    const { pc, data, quick } = loaded,
      b0 = transport.at;
    /* 鍵盤で押している鍵とペダルを離す */
    for (const k of S.held) lift(k);
    audio.pedal(false);
    keys.setPedal(false);
    /* 途中から弾くときは、その拍より前のイベントを飛ばし、押している鍵は打ち直す。ペダルはその時点の状態にする */
    const { ev, pedal } = eventsFrom(playEvents(pc, data.notes, VEL.v, ped.value, data.pedal), b0),
      now = audio.now() ?? 0,
      tm = new TempoMap(tempoOf(pc, data));
    PL = {
      clock: new PlayClock({
        ev,
        tauOf: (b) => tm.tau(b),
        tau0: tm.tau(b0),
        now,
        lead: quick ? LEAD_QUICK : LEAD,
        ahead: AHEAD,
        spb: spbOf(pc),
        jit: (e) => (e.type === 'on' ? e.jit : 0),
      }),
      tm,
      last: endOf(data),
      timer: setInterval(tick, 40),
      piece: pc,
      held: new Map(),
      pedal,
      lastOn: new Map(),
      pedalAt: now,
    };
    if (pedal) {
      audio.pedal(true, now);
      keys.setPedal(true);
      $('#pedLed').classList.add('on');
    }
    syncPlay();
    tick();
  }
  function stopPiece(): void {
    if (!PL) return;
    clearInterval(PL.timer);
    PL = null;
    audio.stop(0.08);
    strikes.clear();
    keys.clear();
    keys.upAll();
    keys.setPedal(false);
    $('#pedLed').classList.remove('on');
    syncPlay();
    syncPedal();
  }
  /**
   * 一時停止: 予約を消して、押している鍵とペダルを離す（鳴っている音は自然に減衰し、その間も手で弾ける）。止めた拍を返す
   */
  function pausePiece(): number {
    const p = PL;
    if (!p) return 0;
    const beat = Math.min(p.last, beatOf(p, audio.now() ?? p.clock.at0));
    clearInterval(p.timer);
    PL = null;
    audio.pause();
    strikes.cancel(audio.now() ?? 0);
    keys.clearPending();
    keys.upAll();
    keys.setPedal(false);
    $('#pedLed').classList.remove('on');
    syncPlay();
    syncPedal();
    return beat;
  }
  /** AudioContext の時刻 an での曲の拍（鳴り始める前は、弾き始める位置） */
  const beatOf = (p: Play, an: number) => p.tm.beat(p.clock.tau(an));
  /** 時刻 t（表示の時計の秒）に表示を変える（止めたあとの、予約済みの表示は捨てる） */
  const later = (p: Play, t: number, fn: () => void) =>
    setTimeout(() => PL === p && fn(), Math.max(0, (t - nowS()) * 1000));
  /**
   * 鳴り始めるまでの待ち [s]（LEAD_QUICK は、準備で時計を見ていた時間の分だけ短い）・先に予約する時間 [s]・
   * 弾き始める前に計算しておく打鍵の数
   */
  const LEAD = 0.25,
    LEAD_QUICK = 0.15,
    AHEAD = 0.5,
    PRIME = 8;
  function tick(): void {
    const p = PL;
    if (!p) return;
    const an = audio.now();
    if (an === null) return;
    p.clock.tick(an, spbOf(p.piece), (e, at, toPerf) => {
      const tp = toPerf(at);
      if (e.type === 'pedal') {
        p.pedal = e.on;
        p.pedalAt = at;
        audio.pedal(e.on, at);
        later(p, tp, () => {
          keys.setPedal(e.on);
          $('#pedLed').classList.toggle('on', e.on);
        });
      } else if (e.type === 'off') {
        const n = (p.held.get(e.key) ?? 1) - 1;
        if (n > 0) p.held.set(e.key, n);
        else p.held.delete(e.key);
        if (n > 0) return;
        audio.release(e.key, at);
        later(p, tp, () => keys.setDown(e.key, false));
      } else {
        p.held.set(e.key, (p.held.get(e.key) ?? 0) + 1);
        p.lastOn.set(e.key, at);
        const free = freeOf(new Set(p.held.keys()), p.pedal, at),
          key = e.key,
          { v, soft, thump } = blowOf(e);
        strikes.add(key, at, an);
        void audio.strike(key, v, soft, thump, free, at).then((view) => {
          if (PL !== p) return;
          keys.set(key, { view, t0: tp, v, damp: Infinity, sd: sdOf(key) });
        });
        later(p, tp, () => keys.setDown(key, true));
      }
    });
    /* 鳴り始める前（弾き始めの待ちの間）は、弾き始める位置に置く */
    const beat = beatOf(p, an);
    transport.setPos(Math.min(beat, p.last));
    if (p.clock.done && beat > p.last + 3) {
      clearInterval(p.timer);
      PL = null;
      transport.stopped(true);
      syncPlay();
      syncPedal();
    }
  }
  /* ---------- 楽譜の図 ---------- */
  /** 楽譜の図に使う、曲ごとの音符・小節の先頭・ペダルの区間（曲かペダルの設定が変わったら作り直す） */
  let rollCache: {
    data: PieceData;
    ped: string;
    notes: RollNote[];
    starts: number[];
    maxD: number;
    spans: [number, number][];
    tm: TempoMap;
  } | null = null;
  /** 楽譜の図の中身（曲を読み込んでいなければ null）。演奏中は今の音の時刻から、止まっていれば次に弾き始める拍から */
  function rollNow(): RollView | null {
    const pc = player.current(),
      data = pc ? noteCache.peek(pc) : undefined;
    if (!pc || !data) return null;
    if (rollCache?.data !== data || rollCache.ped !== ped.value) {
      const notes = data.notes.map((x) => ({ n: x.n, t: x.t, d: x.d })).sort((a, b) => a.t - b.t),
        line = lineOf(pc, data),
        end = endOf(data),
        pev = playEvents(pc, data.notes, VEL.v, ped.value, data.pedal).flatMap((e) =>
          e.type === 'pedal' ? [{ b: e.b, on: e.on }] : [],
        );
      rollCache = {
        data,
        ped: ped.value,
        notes,
        starts: Array.from({ length: line.bars }, (_, i) => line.start(i + 1)),
        maxD: Math.max(0, ...notes.map((x) => x.d)),
        spans: pedalSpans(pev, end + 2),
        tm: new TempoMap(tempoOf(pc, data)),
      };
    }
    const c = rollCache,
      p = PL && PL.piece === pc ? PL : null;
    let beat: number, sec: (b: number) => number;
    if (p) {
      /* 鳴り始める前（弾き始めの待ちの間）は、その分だけ先にずらす */
      const an = audio.now() ?? p.clock.at0,
        wait = Math.max(0, p.clock.at0 - an);
      beat = beatOf(p, an);
      const tau = p.tm.tau(beat);
      sec = (b) => wait + (p.tm.tau(b) - tau) * p.clock.spb;
    } else {
      beat = transport.at;
      const tau = c.tm.tau(beat),
        spb = spbOf(pc);
      sec = (b) => (c.tm.tau(b) - tau) * spb;
    }
    return rollWindow(c.notes, c.starts, c.maxD, c.spans, beat, sec);
  }

  const transport = new Transport({
    active: () => !!PL,
    start: startPiece,
    stop: stopPiece,
    pause: pausePiece,
    tempo: () => V.tempo,
  });
  autoPause(audio, {
    pause: () => {
      /* 弾き始めを待つ間に画面を隠したか、音を止められたら、始めない（戻った後に急に鳴り始めないように） */
      gate.cancel();
      transport.pause();
    },
    hidden: tick,
  });
  /* 計算の Worker が壊れたら、曲をやめて知らせる */
  audio.onBroken = () => {
    if (PL) {
      stopPiece();
      transport.stopped(false);
    }
    sndMsg(NO_SOUND);
  };

  return { press, lift, syncPedal, showLine, rollNow, transport, playing: () => !!PL };
}
