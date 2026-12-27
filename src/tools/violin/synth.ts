/**
 * ヴァイオリンの音を作る Worker。player.ts で 512 サンプルずつ音を作り、AudioWorklet（worklet.ts）へ MessagePort で直接送る。
 * AudioWorklet が受け取った量と残っている量を知らせてくるので、先に作っておく量を一定に保つ（足りなくなったら増やす）。
 * 表示用の状態（弓速・弓圧・弦の振れなど）は、作った音のサンプルの番号を付けてメインスレッドへ送る
 */
import type { BodySpec } from './body';
import { type Frame, type Manual, type PieceBow, type Vib, ViolinPlayer } from './player';
import { type Expr, type Piece, type PieceData, performPiece } from './score';
import type { VnMsg } from './worklet';

/** 主スレッドから送るもの */
export type SynthIn =
  | { type: 'port'; port: MessagePort }
  | { type: 'init'; fs: number; body: BodySpec; vib: Vib }
  | { type: 'body'; body: BodySpec }
  | { type: 'vib'; vib: Vib }
  | { type: 'manual'; m: Manual }
  /*
   * 曲を始める（beat は始める拍。null なら先頭から）。id は頼むたびに変える番号で、この曲のメッセージに付けて返す。
   * 曲は手持ちの MIDI ファイルのこともあるので、曲の名前でなく曲そのものを送る
   */
  | { type: 'piece'; id: number; piece: Piece; data: PieceData; expr: Expr; tempo: number; beat: number | null }
  /* 演奏中の曲の表情とテンポを変える（いまの拍から続ける） */
  | { type: 'retempo'; expr: Expr; tempo: number }
  | { type: 'stopPiece' }
  | { type: 'mute' }
  /* 作っておいた音を捨てて、すぐ鳴らす（曲の開始・停止のとき） */
  | { type: 'flush' }
  /* 揺らぎの倍率・松脂のむら・曲の弓圧の倍率 */
  | { type: 'feel'; fluct: number; rough: number; bow: PieceBow }
  /* 弦ごとの調弦のずれ [セント]（0 = E 線 … 3 = G 線） */
  | { type: 'tune'; cent: number[] }
  /* 音の波形の表示に、直前の音を送るか */
  | { type: 'scope'; on: boolean };

/** 音の波形の表示に送る長さ [サンプル] */
export const SCOPE_N = 8192;

/** 主スレッドへ送るもの */
export type SynthOut =
  | { type: 'frames'; frames: Frame[] }
  /* 直前の音（1 m 先の音圧 [Pa]、残響なし。左右の平均） */
  | { type: 'wave'; y: Float32Array; fs: number }
  /* 曲を始めた: 長さ [s]、最初と最後の拍 */
  | { type: 'piece'; id: number; v: string; dur: number; b0: number; b1: number }
  | { type: 'done'; id: number }
  /* id は、曲を始められなかったときの、その曲の番号。fatal は、もう音を作れないとき */
  | { type: 'error'; msg: string; id?: number; fatal?: boolean };

/** AudioWorklet から送るもの: 区切りの番号、受け取ったサンプル数、残っているサンプル数、足りなかった回数 */
export interface UsedMsg {
  type: 'used';
  epoch: number;
  got: number;
  queued: number;
  under: number;
}

const BLOCK = 512;
/** 音を作るのが続けてこの回数失敗したら、もう作れないとみなす */
const FAILS = 3;
let port: MessagePort | null = null,
  pl: ViolinPlayer | null = null,
  /** 区切りの番号（作っておいた音を捨てるたびに増やす）と、その区切りで送ったサンプル数 */
  epoch = 0,
  made = 0,
  /** AudioWorklet が最後に知らせた、受け取った量と残っている量 */
  got = 0,
  queued = 0,
  under = 0,
  /** 先に作っておく量 [s] */
  lead = 0.15,
  frames: Frame[] = [],
  busy = false,
  /** 音を作るのが続けて失敗した回数 */
  fails = 0,
  /** 演奏中の曲（表情・テンポを変えるときに使う） */
  cur: { id: number; p: Piece; data: PieceData; perf: ReturnType<typeof performPiece>; seed: number } | null = null,
  /** 音の波形の表示: 送るか、直前の音の輪、書く位置、前に送ってからのサンプル数 */
  scopeOn = false,
  ringPos = 0,
  sinceWave = 0,
  feel = { fluct: 1, rough: 0.03, bow: { v: 1, f: 1, b: 1 } },
  tune = [0, 0, 0, 0],
  /** 初期化で出た例外（曲を始められない理由として返す） */
  initError = '';
const ring = new Float32Array(SCOPE_N);

const post = (m: SynthOut) => postMessage(m);

/** 足りない分の音を作って送る */
function pump(): void {
  if (!pl || !port || busy) return;
  busy = true;
  const fs = pl.fs;
  /* 例外は外へ出さない（出すと Worker が壊れたとみなされ、busy も戻らない）。次に呼ばれたときに作り直す */
  try {
    /* まだ届いていない分と、AudioWorklet に残っている分 */
    while (made - got + queued < lead * fs) {
      const L = new Float32Array(BLOCK),
        R = new Float32Array(BLOCK),
        at = pl.count;
      const fr = pl.render(L, R, 0, BLOCK);
      if (scopeOn) {
        for (let i = 0; i < BLOCK; i++) {
          ring[ringPos] = 0.5 * (L[i] + R[i]);
          ringPos = (ringPos + 1) % SCOPE_N;
        }
        sinceWave += BLOCK;
        /* 約 0.2 s ごとに送る */
        if (sinceWave >= 0.2 * fs) {
          sinceWave = 0;
          const y = new Float32Array(SCOPE_N);
          y.set(ring.subarray(ringPos), 0);
          y.set(ring.subarray(0, ringPos), SCOPE_N - ringPos);
          postMessage({ type: 'wave', y, fs } satisfies SynthOut, { transfer: [y.buffer] });
        }
      }
      port.postMessage({ type: 'audio', epoch, at, L, R } satisfies VnMsg, [L.buffer, R.buffer]);
      made += BLOCK;
      frames.push(fr);
      if (fr.done && cur) {
        post({ type: 'done', id: cur.id });
        cur = null;
      }
      /* 先の量を見積もり直すまで、一度に作るのは 0.1 s まで */
      if (made - got > 0.1 * fs + lead * fs) break;
    }
    fails = 0;
  } catch (err) {
    const fatal = ++fails >= FAILS;
    /* もう作れないときは、使うのをやめる（呼ばれるたびに失敗し続けないように） */
    if (fatal) pl = null;
    post({ type: 'error', msg: String(err), fatal });
  }
  if (frames.length) {
    post({ type: 'frames', frames });
    frames = [];
  }
  busy = false;
}

function flush(): void {
  epoch++;
  made = 0;
  got = 0;
  queued = 0;
  port?.postMessage({ type: 'flush', epoch } satisfies VnMsg);
}

self.onmessage = (e: MessageEvent<SynthIn>) => {
  const m = e.data;
  try {
    if (m.type === 'port') {
      port = m.port;
      port.onmessage = (ev: MessageEvent<UsedMsg>) => {
        const u = ev.data;
        if (u.type !== 'used' || u.epoch !== epoch) return;
        got = u.got;
        queued = u.queued;
        /* 足りなくなったら、先に作っておく量を増やす（0.6 s まで） */
        if (u.under > under) lead = Math.min(0.6, lead + 0.05);
        under = u.under;
        pump();
      };
    } else if (m.type === 'feel') {
      feel = { fluct: m.fluct, rough: m.rough, bow: m.bow };
      pl?.setFeel(m.fluct, m.rough, m.bow);
    } else if (m.type === 'tune') {
      tune = [...m.cent];
      pl?.setTune(tune);
    } else if (m.type === 'scope') {
      scopeOn = m.on;
      sinceWave = 1e9;
    } else if (m.type === 'init') {
      /* 設定まで済んでから使う（途中で例外になったら、初期化していないままにする） */
      const p = new ViolinPlayer(m.fs, m.body);
      p.setVib(m.vib);
      p.setFeel(feel.fluct, feel.rough, feel.bow);
      p.setTune(tune);
      pl = p;
      pump();
    } else if (!pl) {
      /* 初期化の前は何もしない。曲は始められないので知らせる（受け手が演奏中のフラグを下ろす） */
      if (m.type === 'piece') post({ type: 'error', msg: initError || '初期化できていません', id: m.id });
    } else if (m.type === 'body') pl.setBody(m.body);
    else if (m.type === 'vib') pl.setVib(m.vib);
    else if (m.type === 'manual') {
      if (m.m.strings.length) cur = null;
      pl.setManual(m.m);
    } else if (m.type === 'piece') {
      const p = m.piece,
        perf = performPiece(p, m.data, m.expr, m.tempo),
        seed = 5;
      cur = { id: m.id, p, data: m.data, perf, seed };
      flush();
      pl.play(perf, seed, m.beat === null ? 0 : perf.sec(m.beat));
      post({ type: 'piece', id: m.id, v: p.v, dur: perf.end, b0: perf.beat(0), b1: perf.beat(perf.end) });
    } else if (m.type === 'retempo') {
      const t = pl.pieceTime();
      if (!cur || t === null) return;
      const p = cur.p,
        b = cur.perf.beat(t),
        perf = performPiece(p, cur.data, m.expr, m.tempo);
      cur = { ...cur, perf, seed: cur.seed + 1 };
      pl.play(perf, cur.seed, perf.sec(b));
      post({ type: 'piece', id: cur.id, v: p.v, dur: perf.end, b0: perf.beat(0), b1: perf.beat(perf.end) });
    } else if (m.type === 'stopPiece') {
      cur = null;
      pl.stopPiece();
    } else if (m.type === 'mute') {
      cur = null;
      pl.muteAll();
    } else if (m.type === 'flush') flush();
    pump();
  } catch (err) {
    const fatal = m.type === 'init';
    if (fatal) initError = String(err);
    post({ type: 'error', msg: String(err), id: m.type === 'piece' ? m.id : undefined, fatal });
  }
};
