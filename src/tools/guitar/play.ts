/**
 * ギターのページの演奏: 曲の選択と、演奏の開始・停止・一時停止・予約。指板から弦を弾く・指を離す、リリースと消音。
 * 曲の演奏は先の音を少しずつ AudioWorklet へ予約する。押さえた旋律の長い音にはビブラートを掛ける
 */

import { rng } from '@lib/acoustics/guitar/body';
import type { BodyDesc, PluckMsg, VibSpec } from '@lib/acoustics/guitar/engine';
import { type Guitar, type Modes, type Pluck, type PluckSpec, pluckOf } from '@lib/acoustics/guitar/model';
import { fretX, tuningOf } from '@lib/acoustics/guitar/strings';
import { autoPause } from '@lib/music/auto-pause';
import { dynamics } from '@lib/music/expression';
import { NO_PART } from '@lib/music/midi-file-box';
import { fileBar } from '@lib/music/piece';
import { PiecePlayer } from '@lib/music/piece-player';
import { PlayClock } from '@lib/music/play-clock';
import { scoreRetry } from '@lib/music/score-load';
import { TempoMap } from '@lib/music/tempo';
import { evenLine, type Line, Transport } from '@lib/music/transport';
import type { Choice } from '@lib/ui/choice';
import { $, setText as txt } from '@lib/ui/dom';
import type { ParamGroup } from '@lib/ui/param';
import { store } from '@lib/ui/store';
import type { GuitarAudio } from './audio';
import { fileNotes, fileRange } from './file';
import type { Neck } from './neck';
import { slideNoise } from './noise';
import { AMP } from './params';
import { accents, finger, type Piece, type PieceData, parts, pieceOf } from './score';

/** 演奏が読むページの状態と、ほかの部分の操作（client.ts が渡す） */
export interface PlayCtx {
  S: { readonly set: 'nylon' | 'steel'; left: number[]; mute: boolean[]; last: { si: number; fret: number } };
  V: { readonly amp: number; readonly ang: number; readonly tempo: number };
  audio: GuitarAudio;
  nowS: () => number;
  /** 模型（設定を変えるたびに作り直す） */
  M: { readonly G: Guitar; readonly BD: BodyDesc };
  modes: (si: number, fret: number) => Modes;
  posOf: (si: number) => number;
  pluckSpec: (si: number, amp?: number) => PluckSpec;
  msgOf: (si: number, m: Modes, pl: Pluck, frets: readonly (number | null)[], vib?: VibSpec) => PluckMsg;
  handFrets: () => (number | null)[];
  panOf: (si: number, fret: number) => number;
  slidePan: (si: number, a: number, b: number) => number;
  retune: () => void;
  rebuild: () => void;
  neck: Neck;
  tun: Choice<string>;
  nz: Choice<string>;
  vib: Choice<string>;
  PV: ParamGroup<'vw' | 'vh'>;
  chordRetune: () => void;
  releaseChord: () => void;
  holdFret: (si: number, f: number) => void;
  estimate: () => void;
  results: () => void;
  bodyView: () => void;
  renderOut: () => void;
}

export function createPlay(c: PlayCtx) {
  const {
    S,
    V,
    audio,
    nowS,
    M,
    modes,
    posOf,
    pluckSpec,
    msgOf,
    handFrets,
    panOf,
    slidePan,
    retune,
    rebuild,
    neck,
    tun,
    nz,
    vib,
    PV,
    chordRetune,
    releaseChord,
    holdFret,
    estimate,
    results,
    bodyView,
    renderOut,
  } = c;

  /* 曲（ドロップダウン）。選んだ曲は保存する。手持ちの MIDI ファイル: 曲の一覧の「MIDI ファイルを開く…」と、パートの一覧（複数を選べる）。
   * 音域は調弦とフレットの数で決まる。ファイルの曲は今の調弦で弾くので、調弦かフレットの数が変わったら作り直す */
  const piece = $<HTMLSelectElement>('#piece');
  const player = new PiecePlayer({
    select: piece,
    pieceOf,
    pick: 'many',
    inst: 'ギター',
    range: () => fileRange(tuningOf(tun.value).notes, M.G.frets),
    defaults: (ps) => new Map(ps.filter((p) => !p.drum).map((p) => [p.id, true])),
    key: () => `${tun.value}|${M.G.frets}`,
    fileSong: (smf, ps, box) => {
      const tuning = tun.value,
        open = tuningOf(tuning).notes,
        frets = M.G.frets,
        [lo, hi] = fileRange(open, frets),
        notes = fileNotes(ps, box.shift, lo, hi);
      return {
        piece: {
          v: 'file',
          name: box.name,
          by: '',
          tuning,
          bpm: smf.bpm,
          beat: '4 分音符',
          bar: fileBar(smf),
          pickup: 0,
          notes,
          load: async () => ({ notes: finger(notes, open, frets), tempo: smf.tempo }),
        },
      };
    },
    changed: () => {
      pending = 0;
      for (const k of fingerCache.keys()) if (k.startsWith('file|')) fingerCache.delete(k);
      if (P) stopPiece();
      void showLine();
    },
    say: (s) => sndMsg(s),
    ready: () => audio.ready(),
    playNew: () => transport.playNew(),
  });

  /* ---------- 弾く ---------- */
  const NO_SOUND = '音を出せませんでした';
  const sndMsg = (s: string) => txt('#snd-msg', s);
  const nzLevel = () => Number(nz.value);

  /** 指が巻弦の上をすべる音（前に押さえていたフレット a から b へ）。巻弦でなければ弱い雑音 */
  function slideOf(si: number, a: number, b: number, dur: number, seed: number): Float32Array | null {
    const lv = nzLevel();
    if (!lv || a === b || a === 0 || b === 0) return null;
    const p = M.G.str[si],
      cl = Math.sqrt((p.mat.Eax * Math.PI * p.dc * p.dc) / 4 / p.mu);
    return slideNoise(
      {
        wound: p.mat.wound,
        pw: Math.max(5e-5, p.pw),
        fL: cl / (2 * M.G.L),
        dist: Math.abs(fretX(M.G.L, b) - fretX(M.G.L, a)),
        dur,
        level: lv,
        seed,
      },
      audio.fs,
    );
  }

  let seedN = 1;
  /**
   * 弦を弾く（曲の演奏中も、一時停止の間も弾ける）。
   * gain は弾く強さの倍率（弦をなでた速さから）
   */
  async function pluck(si: number, fret: number | null, gain = 1): Promise<void> {
    /* コードの形で鳴らさない弦は、右手で弾いても鳴らない。押さえ直せば鳴る */
    if (fret === null && S.mute[si]) return;
    const f = fret ?? S.left[si],
      prev = S.left[si],
      held = neck.get(si);
    S.left[si] = f;
    if (fret !== null) {
      S.mute[si] = false;
      holdFret(si, f);
    }
    const ok = await audio.ready();
    sndMsg(ok ? '' : NO_SOUND);
    const m = modes(si, f),
      pl = pluckOf(M.G, si, m, pluckSpec(si, Math.min(AMP.max, Math.max(AMP.min, V.amp * gain)))),
      t = nowS();
    let delay = 0;
    /* 押さえたまま別のフレットへ動いたら、すべる音を先に鳴らす */
    if (held && held.damp === Infinity && held.fret > 0 && f > 0 && prev !== f) {
      const dur = Math.min(0.18, 0.05 + 0.012 * Math.abs(f - prev)),
        buf = slideOf(si, prev, f, dur, seedN++);
      if (buf) {
        audio.noise(si, buf, 0, slidePan(si, prev, f));
        delay = dur * 0.85;
      }
    }
    const an = audio.now();
    audio.pluck(msgOf(si, m, pl, handFrets()), delay && an !== null ? an + delay : 0, panOf(si, f));
    neck.set(si, { pl, t0: t + delay, damp: Infinity, fret: f, dir: (V.ang * Math.PI) / 180, xb: posOf(si) });
    txt('#nk-live', `${si + 1} 弦 ${f ? `${f} フレット` : '開放'}`);
    if (P) return;
    if (S.last.si !== si || S.last.fret !== f) {
      S.last = { si, fret: f };
      results();
      bodyView();
    }
    renderOut();
  }

  /** 弦 si の指を、今の押さえ方から変えるなら離す（鳴っている音を止める） */
  function lift(si: number, f: number, mute: boolean): void {
    const s = neck.get(si),
      t = nowS();
    if (s && s.damp > t && (mute || s.fret !== f)) {
      audio.damp(si, 0, 0, 0.06);
      neck.set(si, { ...s, damp: t });
    }
  }

  /** 指板の図の、鳴っている弦を今止める（予定した撥弦はそのまま） */
  function dampNeck(): void {
    const t = nowS();
    for (let si = 0; si < 6; si++) {
      const s = neck.get(si);
      if (s && s.damp > t) neck.set(si, { ...s, damp: t });
    }
  }
  /* リリース: 鳴っている弦をすべて止めるが、演奏は続ける */
  $('#relBtn').addEventListener('click', () => {
    for (let si = 0; si < 6; si++) audio.damp(si, 0, 0, 0.06);
    dampNeck();
  });
  /* 消音: 鳴っている弦をすべて止める（手のひらで弦に触れる）。演奏は続け、止めたときに消えた先の予約は、今から先の出来事として予約し直す */
  $('#muteBtn').addEventListener('click', () => {
    audio.stop(0.06);
    dampNeck();
    const p = P,
      an = audio.now();
    if (!p || an === null) return;
    p.clock.rewind(an);
    neck.clearPending();
    tick();
  });

  /* ---------- 演奏 ---------- */
  /**
   * 演奏の出来事。時刻は拍で持ち、予約するときに今のテンポで秒に直す（演奏中にテンポを変えられる）。
   * 拍は、曲の途中のテンポの変化を織り込んで、標準のテンポでの拍の長さに直したもの（TempoMap の τ）
   */
  interface Ev {
    /** 曲の初めからの拍 */
    b: number;
    /** 時刻の揺らぎ [s] */
    jit: number;
    si: number;
    f: number;
    amp: number;
    /** 指を離す拍（開放弦・同じ弦をすぐ弾き直すときは null） */
    off: number | null;
    /** すべる音の、前のフレットと、前の音からの拍（その半分の時間ですべる） */
    slide: { from: number; gap: number } | null;
    /** 音の終わりの拍と、旋律（鳴り始めに最も高い音）か（ビブラートを掛ける音を選ぶ） */
    end: number;
    top: boolean;
    /** ビブラートの速さの揺らぎ（−1〜1） */
    vr: number;
  }
  interface Play {
    /** 拍（τ）と AudioContext の時刻の対応と、出来事の予約 */
    clock: PlayClock<Ev>;
    /** 最後の音の拍（τ）と、曲の終わりの拍（楽譜の拍。演奏の位置の表示の上限） */
    last: number;
    end: number;
    timer: ReturnType<typeof setInterval>;
    piece: Piece;
    /** 曲の途中のテンポの変化（小節の表示で、拍へ戻すのに使う） */
    tm: TempoMap;
    /** 弦ごとの最後の音のフレットと、指を離す時刻（弦の共鳴の相手の押さえ方） */
    fr: number[];
    offAt: number[];
  }
  let P: Play | null = null;
  const fingerCache = new Map<string, PieceData>();
  const spbOf = (pc: Piece) => 60 / (pc.bpm * (V.tempo / 100));
  const retry = scoreRetry<PieceData>(
    () => new Worker(new URL('./score-worker.ts', import.meta.url), { type: 'module' }),
  );
  /**
   * 曲の音符と運指（読み込む曲は読み込み、ほかは運指を求める）と、テンポの変化。
   * ファイルの曲は、読み込みの途中で曲が替わったら、結果を呼んだ側には返すが覚えない
   */
  async function placedOf(pc: Piece): Promise<PieceData> {
    const open = tuningOf(pc.tuning).notes,
      key = `${pc.v}|${open.join(',')}|${M.G.frets}`;
    let pl = fingerCache.get(key);
    if (!pl) {
      const rev = player.revision;
      pl = pc.load ? await retry(pc.load, pc.v) : { notes: finger(pc.notes, open, M.G.frets), tempo: [] };
      if (pc.v !== 'file' || player.revision === rev) fingerCache.set(key, pl);
    }
    return pl;
  }
  function eventsOf(data: PieceData, pc: Piece, tmap: TempoMap): Ev[] {
    const r = rng(7),
      notes = data.notes.filter((x) => x.s >= 0).sort((a, b) => a.t - b.t || a.s - b.s),
      /* MIDI のベロシティがある曲はそれを、ない曲は拍子と声部から決めた強弱を、弾く強さに掛ける（強さの入力の範囲に収める） */
      dy = dynamics(notes) ?? accents(notes, pc.bar, pc.pickup),
      pt = parts(notes),
      last = Math.max(...notes.map((x) => x.t + x.d)),
      ev: Ev[] = [];
    let rollJit = 0;
    notes.forEach((x, i) => {
      const next = notes.slice(i + 1).find((y) => y.s === x.s),
        prev = [...notes.slice(0, i)].reverse().find((y) => y.s === x.s),
        end = x.t + x.d,
        /* 少し揺らす（時刻 ±6 ms、強さ ±6%）。低い弦は少し強く。
           少しずらして弾く和音（前の音から 0.1 拍未満）は、ずらし方を崩さないよう最初の音と同じだけ動かす */
        dt = i ? x.t - notes[i - 1].t : 1,
        rj = (r() - 0.5) * 0.012,
        jit = dt > 1e-6 && dt < 0.1 ? rollJit : rj,
        amp = Math.min(AMP.max, V.amp * dy[i] * (0.94 + 0.12 * r()) * (x.s >= 3 ? 1.1 : 1)),
        /* 最後の和音は響かせたままにする */
        off = x.f > 0 && end < last - 1e-6 && (!next || next.t > end + 1e-6) ? tmap.tau(end) : null;
      let slide: Ev['slide'] = null;
      if (prev && prev.f > 0 && x.f > 0 && prev.f !== x.f && x.t - (prev.t + prev.d) < 0.6 && r() < 0.7)
        slide = { from: prev.f, gap: tmap.tau(x.t) - tmap.tau(prev.t) };
      rollJit = jit;
      ev.push({
        b: tmap.tau(x.t),
        jit,
        si: x.s,
        f: x.f,
        amp,
        off,
        slide,
        end: tmap.tau(end),
        /* 鳴っている間にほかの音を弾かない旋律の音（左手が空く） */
        top: pt[i] === 'top' && !notes.some((y) => y.t > x.t + 0.1 && y.t < end - 1e-6),
        vr: 2 * r() - 1,
      });
    });
    return ev;
  }
  const endOf = (d: PieceData) => Math.max(...d.notes.map((n) => n.t + n.d));
  const lineOf = (pc: Piece, d: PieceData): Line => {
    const tmap = new TempoMap(d.tempo);
    return evenLine({ bar: pc.bar, pickup: pc.pickup, end: endOf(d), sec: (b) => (tmap.tau(b) * 60) / pc.bpm });
  };
  /** 選んだ曲を読み込んで、演奏の位置の欄に小節を描く */
  async function showLine(): Promise<void> {
    const pc = player.current(),
      rev = player.revision;
    transport.setLine(null);
    if (!pc) return;
    let pl: PieceData;
    try {
      pl = await placedOf(pc);
    } catch {
      if (player.revision === rev) sndMsg('曲を読み込めませんでした');
      return;
    }
    if (player.revision === rev) transport.setLine(lineOf(pc, pl));
  }
  function syncPlay(): void {
    transport.sync();
  }
  /** 弾き始めの通し番号と、音の準備と曲の読み込みを待っている弾き始めの番号（待っていなければ 0） */
  let startSeq = 0,
    pending = 0;
  /** 音の準備をして、選んでいる曲を読み込む。弾けなければ知らせて null。弾き始め id を取りやめたら、知らせずに null */
  async function loadPiece(id: number): Promise<{ pc: Piece; pl: PieceData } | null> {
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
    if (tun.value !== pc.tuning) {
      tun.set(pc.tuning);
      store('c:p-tun', pc.tuning);
      retune();
      rebuild();
      chordRetune();
    }
    let pl: PieceData;
    try {
      pl = await placedOf(pc);
    } catch {
      if (pending === id) sndMsg('曲を読み込めませんでした');
      return null;
    }
    return pending === id ? { pc, pl } : null;
  }
  /**
   * 演奏の位置の拍（楽譜の拍）から演奏する。待つ間の操作は弾き始めたあとの同じ操作と同じにする: 押し直しと曲やパートの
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
    if (!loaded || P) return;
    const { pc, pl } = loaded,
      from = transport.at;
    /* 押さえていたコードは離す（左手は曲の運指で動く） */
    releaseChord();
    const tmap = new TempoMap(pl.tempo),
      all = eventsOf(pl, pc, tmap),
      /* 途中から弾くときは、その拍より前の音を飛ばす（運指は曲の全体で決めてあるので、そのまま使える） */
      b0 = tmap.tau(from),
      i0 = all.findIndex((e) => e.b >= b0 - 1e-6),
      i = i0 < 0 ? all.length : i0,
      /* その拍で鳴っている音（弦ごとに、その前に最後に弾いた音がまだ終わらないとき）は、その拍で弾き直す */
      again = [0, 1, 2, 3, 4, 5].flatMap((si) => {
        const e = all.slice(0, i).findLast((x) => x.si === si);
        return e && e.end > b0 + 1e-6 ? [{ ...e, b: b0, jit: 0, slide: null }] : [];
      }),
      ev = [...again, ...all.slice(i)];
    /* 飛ばした音からすべる音は鳴らさない */
    for (const e of ev) if (e.slide && e.b - e.slide.gap < b0 - 1e-6) e.slide = null;
    /* 使うモードを先に求める */
    for (const e of ev) modes(e.si, e.f);
    const now = audio.now() ?? 0;
    P = {
      clock: new PlayClock({
        ev,
        tauOf: (b) => b,
        tau0: b0,
        now,
        lead: 0.15,
        ahead: AHEAD,
        spb: spbOf(pc),
        jit: (e) => e.jit,
        jitDue: true,
      }),
      last: Math.max(...ev.map((e) => e.b)),
      end: endOf(pl),
      timer: setInterval(tick, 40),
      piece: pc,
      tm: tmap,
      fr: [0, 0, 0, 0, 0, 0],
      offAt: [0, 0, 0, 0, 0, 0],
    };
    syncPlay();
    tick();
  }
  function stopPiece(): void {
    if (!P) return;
    clearInterval(P.timer);
    P = null;
    audio.stop(0.08);
    neck.clearPending();
    const t = nowS();
    for (let si = 0; si < 6; si++) {
      const s = neck.get(si);
      if (s && s.damp > t) neck.set(si, { ...s, damp: t });
    }
    syncPlay();
    estimate();
  }
  /** 一時停止: 予約を消す（指を離す予定も消すので、鳴っている弦は自然に減衰し、その間も手で弾ける）。止めた拍を返す */
  function pausePiece(): number {
    const p = P;
    if (!p) return 0;
    const beat = Math.min(p.end, p.tm.beat(p.clock.tau(audio.now() ?? p.clock.at0)));
    clearInterval(p.timer);
    P = null;
    audio.pause();
    neck.clearPending();
    const t = nowS();
    for (let si = 0; si < 6; si++) {
      const s = neck.get(si);
      if (s && s.damp > t) neck.set(si, { ...s, damp: Infinity });
    }
    syncPlay();
    estimate();
    return beat;
  }
  /** 先に予約する時間 [s] */
  const AHEAD = 0.3;
  /** ビブラートを掛ける音の長さの下限と、掛け始めるまでの時間 [s] */
  const VIB_MIN = 0.45,
    VIB_DELAY = 0.15;
  /**
   * 曲の音のビブラート: 押さえた旋律の音のうち、長さ dur [s] が長いものにだけ、少し遅れてから掛ける。
   * ナイロン弦は指を弦の向きに揺らし（上下に揺れる）、スチール弦は弦を押し上げる（高い側だけに揺れる）
   */
  function vibOf(e: Ev, dur: number): VibSpec | undefined {
    if (vib.value !== '1' || e.f <= 0 || !e.top || dur < VIB_MIN || PV.get('vw') <= 0) return undefined;
    return {
      t0: VIB_DELAY,
      t1: dur,
      hz: PV.get('vh') * (1 + 0.04 * e.vr),
      cent: PV.get('vw'),
      up: S.set === 'steel',
    };
  }
  function tick(): void {
    const p = P;
    if (!p) return;
    const an = audio.now();
    if (an === null) return;
    const c = p.clock;
    c.tick(an, spbOf(p.piece), (e, at, toPerf) => {
      const m = modes(e.si, e.f),
        pl = pluckOf(M.G, e.si, m, pluckSpec(e.si, e.amp));
      if (e.slide) {
        const dur = Math.min(0.12, Math.max(0.04, e.slide.gap * c.spb * 0.5)),
          buf = slideOf(e.si, e.slide.from, e.f, dur, c.i);
        if (buf) audio.noise(e.si, buf, at - dur, slidePan(e.si, e.slide.from, e.f));
      }
      /* 指を離すのは、この音だけ（離す前に同じ弦をずらした和音で弾き直していても、その音は止めない） */
      const off = e.off !== null ? c.at(e.off) + 0.02 : null,
        /* ほかの弦は、指を離す前なら最後の音のフレット、離したあとは開放弦 */
        frets = p.fr.map((f, j) => (p.offAt[j] > at ? f : 0)),
        id = audio.pluck(msgOf(e.si, m, pl, frets, vibOf(e, c.at(e.end) - at)), at, panOf(e.si, e.f));
      p.fr[e.si] = e.f;
      p.offAt[e.si] = off ?? Infinity;
      if (off !== null) audio.damp(e.si, off, id);
      neck.set(e.si, {
        pl,
        t0: toPerf(at),
        damp: off !== null ? toPerf(off) : Infinity,
        fret: e.f,
        dir: (V.ang * Math.PI) / 180,
        xb: posOf(e.si),
      });
    });
    /* 鳴り始める前（予約の 0.15 秒）は、弾き始める位置に置く */
    const beat = c.tau(an);
    transport.setPos(Math.min(p.tm.beat(beat), p.end));
    if (c.done && beat > p.last + 2) {
      clearInterval(p.timer);
      P = null;
      transport.stopped(true);
      syncPlay();
    }
    estimate();
  }
  const transport = new Transport({
    active: () => !!P,
    start: startPiece,
    stop: stopPiece,
    pause: pausePiece,
    tempo: () => V.tempo,
  });
  autoPause(audio, { pause: () => transport.pause(), hidden: tick });

  return { player, pluck, lift, showLine, transport, playing: () => !!P };
}
