/**
 * オルガンのページの演奏: 曲の選択と、演奏の開始・停止・一時停止・予約。鍵盤から鍵を押す・離す、消音とリリース。
 * 曲の演奏は先の音を少しずつ予約する。手で押した鍵と曲の鍵は、valves.ts で鍵ごとに押している数を数える
 */

import { autoPause } from '@lib/music/auto-pause';
import { barStarts } from '@lib/music/bars';
import { NO_PART } from '@lib/music/midi-file-box';
import { noteName } from '@lib/music/note';
import { PieceCache } from '@lib/music/piece';
import { PiecePlayer } from '@lib/music/piece-player';
import { PlayClock } from '@lib/music/play-clock';
import { scoreRetry } from '@lib/music/score-load';
import { type Line, Transport, tableLine } from '@lib/music/transport';
import { $, setText as txt } from '@lib/ui/dom';
import type { OrganAudio } from './audio';
import type { WindDesc } from './engine';
import { fileDefaults, fileSong } from './file';
import type { Coupler } from './registration';
import { type Div, type Piece, type PieceData, pieceOf, type Registration, type ScoreNote, TempoMap } from './score';
import { DIVS, divOf } from './stops';
import { type Held, keyOf, splitKey } from './valves';

/** 演奏が読むページの状態と、ほかの部分の操作（client.ts が渡す） */
export interface PlayCtx {
  S: { last: { stop: string; key: number } };
  V: { readonly tempo: number };
  audio: OrganAudio;
  nowS: () => number;
  /** 入っているストップとカプラー（ファイルの曲は、このレジストレーションで弾く） */
  on: ReadonlySet<string>;
  couplers: ReadonlySet<Coupler>;
  held: Map<string, Held>;
  pipes: Map<string, { n: number; at: number }>;
  openStop: (h: Held, id: string, at: number) => void;
  keyOn: (d: Div, k: number, at: number) => void;
  keyOff: (d: Div, k: number, at: number) => void;
  /** 鍵盤ごとの、図の列に描いているストップ */
  shown: Readonly<Record<Div, string>>;
  show: (d: Div, k: number, down: boolean, t: number) => void;
  clearShow: () => void;
  setRegistration: (r: Registration, at?: number) => void;
  retune: () => void;
  /** 調律したサンプリング周波数 */
  tunedFs: () => number;
  windDesc: () => WindDesc;
  results: () => void;
  renderOut: () => void;
}

export function createPlay(c: PlayCtx) {
  const {
    S,
    V,
    audio,
    nowS,
    on,
    couplers,
    held,
    pipes,
    openStop,
    keyOn,
    keyOff,
    shown,
    show,
    clearShow,
    setRegistration,
    retune,
    tunedFs,
    windDesc,
    results,
    renderOut,
  } = c;

  /* 曲（ドロップダウン）。選んだ曲は保存する。手持ちの MIDI ファイル: 曲の一覧の「MIDI ファイルを開く…」と、パートごとに鍵盤を選ぶ一覧。
   * ファイルの曲はレジストレーションを画面のままにする */
  const piece = $<HTMLSelectElement>('#piece');
  const player = new PiecePlayer({
    select: piece,
    pieceOf,
    pick: 'div',
    inst: 'オルガン',
    divs: DIVS.map((d) => [d.v, d.short] as const),
    range: (v) => {
      const d = divOf(v === true ? 'I' : (v as Div));
      return [d.lo, d.hi];
    },
    defaults: (ps) => fileDefaults(ps),
    fileSong: (smf, ps, box) => fileSong(smf, ps, box.choice as Map<string, Div>, box.shift, box.name),
    toPiece: (f) => ({ ...f.piece, stops: [...on], couplers: [...couplers] }),
    changed: () => {
      pending = 0;
      cache.dropFile();
      if (PL) stopPiece();
      void showLine();
    },
    say: (s) => sndMsg(s),
    ready: () => audio.ready(),
    playNew: () => transport.playNew(),
  });

  /** 手で押している鍵 */
  const hand = new Set<string>();

  /* ---------- 鍵盤 ---------- */
  const NO_SOUND = '音を出せませんでした';
  const sndMsg = (s: string) => txt('#snd-msg', s);
  /** 鍵盤 d の鍵 k を手で押す（曲の演奏中も、一時停止の間も弾ける） */
  async function press(d: Div, k: number): Promise<void> {
    const key = keyOf(d, k);
    if (hand.has(key)) return;
    hand.add(key);
    show(d, k, true, nowS());
    const ok = await audio.ready();
    sndMsg(ok ? '' : NO_SOUND);
    /* 音を出せないか、準備の間に離した */
    if (!ok || !hand.has(key)) return;
    if (audio.fs !== tunedFs()) retune();
    audio.setWind(windDesc());
    keyOn(d, k, 0);
    txt('#pp-live', `${divOf(d).short} ${noteName(k)}`);
    if (on.has(shown[d])) {
      S.last = { stop: shown[d], key: k };
      results();
      renderOut();
    }
  }
  function lift(d: Div, k: number): void {
    const key = keyOf(d, k);
    if (!hand.delete(key)) return;
    show(d, k, false, nowS());
    keyOff(d, k, 0);
  }

  /*
   * 消音: すべての弁を閉じる。演奏は続け、鳴っている曲の音は離したことにする。止めたときに消えた先の予約は、
   * 今から先の出来事として予約し直す（レジストレーションも、その位置のものに戻してから）
   */
  $('#muteBtn').addEventListener('click', () => {
    audio.stop();
    held.clear();
    pipes.clear();
    hand.clear();
    clearShow();
    const p = PL,
      an = audio.now();
    if (!p || an === null) return;
    for (const x of p.down) {
      x.st = 2;
      x.vis = 2;
    }
    p.down.clear();
    p.clock.rewind(an, (e) => {
      if (e.type === 'on') {
        e.n.st = 0;
        e.n.vis = 0;
      } else if (e.type === 'off') {
        e.n.st = 2;
        e.n.vis = 2;
      }
    });
    setRegistration(regAt(p.piece, p.clock.ev, p.clock.i));
    tick();
  });
  /**
   * リリース: いま押しているすべての鍵（手でも曲でも、すべての鍵盤）から手を離し、すべての弁を閉じる（管は自然に鳴り止む）。
   * 演奏は止めず、まだ鳴り始めていない曲の音は予定どおり鳴らす。離した曲の音は、あとで離す予定が来ても何もしない
   */
  $('#relBtn').addEventListener('click', () => {
    const now = audio.now() ?? 0,
      t = nowS();
    for (const key of hand) {
      const [d, k] = splitKey(key);
      show(d, k, false, t);
    }
    hand.clear();
    const p = PL,
      ahead: Note[] = [];
    if (p)
      for (const x of p.down) {
        if (x.at > now) {
          ahead.push(x);
          continue;
        }
        p.down.delete(x);
        x.st = 2;
        if (x.vis === 1) show(x.div, x.key, false, t);
        x.vis = 2;
      }
    for (const [key, h] of held) if (h.at <= now) held.delete(key);
    audio.release();
    /* 弁を数え直す: まだ先の鍵の弁を、その時刻に開き直す */
    pipes.clear();
    for (const h of held.values()) {
      const ids = [...h.ids.keys()];
      h.ids.clear();
      for (const id of ids) openStop(h, id, h.at);
    }
    /* 鳴り始めた鍵とまとめて数えていた、まだ先の曲の音は押し直す */
    for (const x of ahead) if (!held.has(keyOf(x.div, x.key))) keyOn(x.div, x.key, x.at);
  });

  /* ---------- 演奏 ---------- */
  /** 曲の音 1 つ。st は 0 = まだ・1 = 押している・2 = 離した、vis は図の鍵の印（0 = まだ・1 = 出している・2 = 消した） */
  interface Note {
    key: number;
    div: Div;
    /** 弁を開いた時刻（AudioContext の時刻） */
    at: number;
    st: 0 | 1 | 2;
    vis: 0 | 1 | 2;
  }
  type Ev = { b: number; type: 'on' | 'off'; n: Note } | { b: number; type: 'reg'; reg: number };
  interface Play {
    /** 拍と AudioContext の時刻の対応と、出来事の予約 */
    clock: PlayClock<Ev>;
    tm: TempoMap;
    last: number;
    timer: ReturnType<typeof setInterval>;
    piece: Piece;
    /** 予約した時点で押している曲の音 */
    down: Set<Note>;
  }
  let PL: Play | null = null;
  const retry = scoreRetry<PieceData>(
    () => new Worker(new URL('./score-worker.ts', import.meta.url), { type: 'module' }),
  );
  const cache = new PieceCache<Piece, PieceData>((pc) => retry(pc.load, pc.v));
  const spbOf = (pc: Piece) => 60 / (pc.bpm * (V.tempo / 100));
  /** 曲の出来事（音の始まりと終わり、レジストレーションの切り替え）。同じ拍では 終わり → 切り替え → 始まり の順 */
  function eventsOf(pc: Piece, notes: ScoreNote[], reg: readonly (readonly [number, number])[] = []): Ev[] {
    const ev: Ev[] = [],
      marks = reg.filter(([, r]) => pc.regs?.[r]).sort((a, b) => a[0] - b[0]);
    for (const [b, r] of marks) ev.push({ b, type: 'reg', reg: r });
    /* 譜表を弾く鍵盤は、音の始まりで入っているレジストレーションのもの（鍵盤の指定がなければ曲のもの） */
    const handsAt = (t: number) => {
      let h = pc.hands;
      for (const [b, r] of marks) if (b <= t) h = pc.regs?.[r]?.hands ?? pc.hands;
      return h;
    };
    for (const x of notes) {
      const n: Note = { key: x.n, div: handsAt(x.t)[x.h] ?? 'I', at: 0, st: 0, vis: 0 };
      ev.push({ b: x.t, type: 'on', n });
      /* 同じ鍵を続けて弾くときに弁が閉じる間をあける */
      ev.push({ b: x.t + Math.max(x.d * 0.95, x.d - 0.06), type: 'off', n });
    }
    return ev.sort(byBeat);
  }
  const rank = { off: 0, reg: 1, on: 2 };
  /** 拍の順。同じ拍では 終わり → 切り替え → 始まり の順 */
  const byBeat = (a: Ev, b: Ev) => a.b - b.b || rank[a.type] - rank[b.type];
  const endOf = (d: PieceData) => Math.max(...d.notes.map((x) => x.t + x.d));
  const firstOf = (d: PieceData) => Math.min(...d.notes.map((x) => x.t));
  const tempoOf = (pc: Piece, d: PieceData) => new TempoMap(pc.tempoMap.length ? pc.tempoMap : d.tempo);
  /** 出来事の列の i 番目の前で入っているレジストレーション（切り替えがまだなら曲の始めのもの） */
  function regAt(pc: Piece, ev: Ev[], i: number): Registration {
    for (let j = i - 1; j >= 0; j--) {
      const e = ev[j];
      if (e.type === 'reg') return pc.regs?.[e.reg] ?? pc;
    }
    return pc;
  }
  /** 曲の小節（拍子の変化に従う）。時間は、演奏と同じく最初の音の前の無音を飛ばして数える */
  function lineOf(pc: Piece, d: PieceData): Line {
    const tm = tempoOf(pc, d),
      t0 = tm.tau(firstOf(d)),
      end = endOf(d);
    return tableLine({
      starts: barStarts(d.meter ?? [[0, pc.bar]], pc.pickup, end),
      end,
      sec: (b) => (Math.max(0, tm.tau(b) - t0) * 60) / pc.bpm,
    });
  }
  /** 選んだ曲を読み込んで、演奏の位置の欄に小節を描く */
  async function showLine(): Promise<void> {
    const pc = player.current(),
      rev = player.revision;
    transport.setLine(null);
    if (!pc) return;
    const d = await cache.get(pc);
    if (player.revision !== rev) return;
    if (d) transport.setLine(lineOf(pc, d));
    else sndMsg('曲を読み込めませんでした');
  }
  function syncPlay(): void {
    transport.sync();
  }
  /**
   * 途中から弾くときに、弾き始める拍より前でも含める音の拍。演奏の記録（BWV 565）では、小節の頭の音が少し早く弾かれていることがある
   * （楽譜から変換した曲では、小節の頭の直前の短い音も 1/16 拍以上前にある）
   */
  const EARLY = 0.05;
  /** 弾き始めの通し番号と、音の準備と曲の読み込みを待っている弾き始めの番号（待っていなければ 0） */
  let startSeq = 0,
    pending = 0;
  /** 音の準備をして、選んでいる曲を読み込む。弾けなければ知らせて null。弾き始め id を取りやめたら、知らせずに null */
  async function loadPiece(id: number): Promise<{ pc: Piece; data: PieceData } | null> {
    const ok = await audio.ready();
    if (pending !== id) return null;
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
    if (audio.fs !== tunedFs()) retune();
    const data = await cache.get(pc);
    if (pending !== id) return null;
    if (!data) {
      sndMsg('曲を読み込めませんでした');
      return null;
    }
    return { pc, data };
  }
  /**
   * 演奏の位置の拍から演奏する。待つ間の操作は弾き始めたあとの同じ操作と同じにする: 押し直しと曲やパートの
   * 選び直し（ファイルを開くのも含む）は取りやめ、位置を動かしたら動かした先から弾く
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
    const { pc, data } = loaded,
      b0 = transport.at;
    /*
     * 途中から弾くときは、その拍より前の出来事を飛ばし、レジストレーションはその時点のものにする。その拍で伸ばしている音
     * （前に始まり、まだ終わらない音）は、その拍で弾き直す。曲の頭からなら、最初の音の前の無音は飛ばす
     * （演奏の記録は、始めに数秒の間があることがある）
     */
    const all = eventsOf(pc, data.notes, data.reg),
      i0 = all.findIndex((e) => e.b >= b0 - EARLY),
      i = i0 < 0 ? all.length : i0,
      rest = all.slice(i),
      ends = new Map<Note, number>(),
      now = audio.now() ?? 0,
      tm = tempoOf(pc, data);
    for (const e of rest) if (e.type === 'off') ends.set(e.n, e.b);
    for (const e of all.slice(0, i))
      if (e.type === 'on' && (ends.get(e.n) ?? 0) > b0 + 1e-6) rest.push({ ...e, b: b0 });
    /* 飛ばした出来事も残す（消音でレジストレーションを戻すときに、前の切り替えを探す） */
    const ev = [...all.slice(0, i), ...rest.sort(byBeat)];
    setRegistration(regAt(pc, ev, i));
    audio.setWind(windDesc());
    PL = {
      clock: new PlayClock({
        ev,
        i,
        tauOf: (b) => tm.tau(b),
        tau0: tm.tau(Math.max(b0, firstOf(data))),
        now,
        lead: 0.3,
        ahead: AHEAD,
        spb: spbOf(pc),
      }),
      tm,
      last: endOf(data),
      timer: setInterval(tick, 40),
      piece: pc,
      down: new Set(),
    };
    syncPlay();
    tick();
  }
  function stopPiece(): void {
    if (!PL) return;
    clearInterval(PL.timer);
    PL = null;
    audio.stop();
    held.clear();
    pipes.clear();
    hand.clear();
    clearShow();
    syncPlay();
  }
  /** 一時停止: 演奏を止めて、すべての弁を閉じる（管は自然に鳴り止み、その間も手で弾ける）。止めた拍を返す */
  function pausePiece(): number {
    const p = PL;
    if (!p) return 0;
    const beat = Math.min(p.last, beatOf(p, audio.now() ?? p.clock.at0));
    stopPiece();
    return beat;
  }
  /** AudioContext の時刻 an での曲の拍（鳴り始める前は、弾き始める位置） */
  const beatOf = (p: Play, an: number) => p.tm.beat(p.clock.tau(an));
  const later = (t: number, fn: () => void) => setTimeout(fn, Math.max(0, (t - nowS()) * 1000));
  const AHEAD = 0.4;
  function tick(): void {
    const p = PL;
    if (!p) return;
    const an = audio.now();
    if (an === null) return;
    p.clock.tick(an, spbOf(p.piece), (e, at, toPerf) => {
      const tp = toPerf(at);
      /* レジストレーションの切り替え: 押している鍵の管も、その時刻に開け閉めする */
      if (e.type === 'reg') {
        const r = p.piece.regs?.[e.reg];
        if (r) setRegistration(r, at);
        return;
      }
      const x = e.n;
      if (e.type === 'on') {
        x.st = 1;
        x.at = at;
        p.down.add(x);
        keyOn(x.div, x.key, at);
        later(tp, () => {
          if (PL !== p || x.vis) return;
          x.vis = 1;
          show(x.div, x.key, true, tp);
        });
      } else {
        /* リリースで離した音は何もしない */
        if (x.st !== 1) return;
        x.st = 2;
        p.down.delete(x);
        keyOff(x.div, x.key, at);
        later(tp, () => {
          if (PL !== p || x.vis !== 1) return;
          x.vis = 2;
          show(x.div, x.key, false, tp);
        });
      }
    });
    /* 鳴り始める前（予約の 0.3 秒）は、弾き始める位置に置く */
    const beat = beatOf(p, an);
    transport.setPos(Math.min(beat, p.last));
    if (p.clock.done && beat > p.last + 3) {
      clearInterval(p.timer);
      PL = null;
      transport.stopped(true);
      syncPlay();
    }
  }
  const transport = new Transport({
    active: () => !!PL,
    start: startPiece,
    stop: stopPiece,
    pause: pausePiece,
    tempo: () => V.tempo,
  });
  autoPause(audio, { pause: () => transport.pause(), hidden: tick });

  return { press, lift, showLine, transport };
}
