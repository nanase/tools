/**
 * ヴァイオリンの音を Web Audio API で鳴らす: 弓と弦と胴の計算（Worker、synth.ts）→ AudioWorklet（worklet.ts、残響）
 * → 音量 → リミッタ → 出力。Worker の音は MessagePort で AudioWorklet へ直接届く。
 * AudioContext は弾く操作の中で作る（自動再生の制限）。鳴らしていない間は止めて CPU を休ませる
 */

import { makeContext, WorkletHost } from '@lib/audio/context';
import { IdleSuspend } from '@lib/audio/idle-suspend';
import { MasterOut } from '@lib/audio/master-out';
import type { ReverbSpec } from '@lib/audio/reverb';
import type { BodySpec } from './body';
import type { Frame, Manual, PieceBow, Vib } from './player';
import type { Expr, Piece, PieceData } from './score';
import type { SynthIn, SynthOut } from './synth';
import type { PosMsg, VnMsg } from './worklet';
import workletUrl from './worklet.ts?worker&url';

export class ViolinAudio {
  private readonly wk = new WorkletHost({
    url: workletUrl,
    make: () => makeContext({ latencyHint: 'interactive' }),
    wake: true,
    build: (ac) => this.build(ac),
    resumed: () => this.idle.keep(),
  });
  private node: AudioWorkletNode | null = null;
  private out: MasterOut | null = null;
  private synth: Worker | null = null;
  private body: BodySpec | null = null;
  private vib: Vib | null = null;
  private room: ReverbSpec | null = null;
  private db = -10;
  /** しばらく鳴らさなければ止める（弓を当てている間と曲の間は止めない） */
  private readonly idle = new IdleSuspend({ ac: () => this.ac, busy: () => this.bowing || this.pieceId !== null });
  /** 最後に知らせてきた、鳴らしているサンプルの番号と AudioContext の時刻 */
  private pos: { at: number; t: number } | null = null;
  private bowing = false;
  /** 演奏中の曲の番号（演奏していなければ null）。Worker からのメッセージの番号が違えば、前の曲のものなので捨てる */
  private pieceId: number | null = null;
  /** 頼んだ曲の数（曲の番号に使う） */
  private seq = 0;
  /** 計算の Worker が壊れた（読み込めない、初期化できないなど）。もう鳴らせない */
  broken = false;
  private feelV = { fluct: 1, rough: 0.03, bow: { v: 1, f: 1, b: 1 } as PieceBow };
  private tuneV = [0, 0, 0, 0];
  private scopeOn = false;
  /** 直前の音が届いたとき（音の波形の表示） */
  onWave: ((y: Float32Array, fs: number) => void) | null = null;
  /** AudioContext が止まったときに呼ぶ（ブラウザや OS が止めたとき。鳴らしていない間に止めたときも） */
  onLost: (() => void) | null = null;
  /** 表示用の状態が届いたとき */
  onFrames: ((f: Frame[]) => void) | null = null;
  /** 曲を始めたとき（長さ [s]、最初と最後の拍）・曲が終わったとき・計算で困ったとき */
  onPiece: ((v: string, dur: number, b0: number, b1: number) => void) | null = null;
  onDone: (() => void) | null = null;
  onError: ((msg: string) => void) | null = null;
  /** 曲を始められなかったとき */
  onPieceFail: (() => void) | null = null;
  /** 計算の Worker が壊れたとき */
  onBroken: (() => void) | null = null;

  /** サンプリング周波数（AudioContext を作る前は 48 kHz とみなす） */
  get fs(): number {
    return this.ac?.sampleRate ?? 48000;
  }

  /** AudioContext を止める（次に鳴らすときに動かし直す） */
  suspend(): void {
    this.idle.stop();
    void this.ac?.suspend();
  }

  private get ac(): AudioContext | null {
    return this.wk.ac;
  }

  /** 使える状態にする。鳴らせなければ false */
  async ready(): Promise<boolean> {
    return (await this.wk.ready()) && !this.broken;
  }

  /** ワークレットを読み込んだあとに、音の経路を作る */
  private build(ac: AudioContext): boolean {
    const node = new AudioWorkletNode(ac, 'violin-model', { numberOfInputs: 0, outputChannelCount: [2] });
    this.out = new MasterOut(ac, node, this.db);
    node.port.onmessage = (e: MessageEvent<PosMsg>) => {
      if (e.data.type === 'pos' && e.data.at !== null) this.pos = { at: e.data.at, t: e.data.t };
    };
    this.node = node;
    /* ready() を通さずに動き直ることもある（指を離したときの resume など）ので、そのときも数え直す */
    ac.addEventListener('statechange', () => {
      if (ac.state === 'running') this.idle.keep();
      else this.onLost?.();
    });
    if (this.room) this.post({ type: 'room', r: this.room });
    return this.startSynth(ac.sampleRate);
  }

  /** 計算用の Worker を作り、AudioWorklet とつなぐ */
  private startSynth(fs: number): boolean {
    const node = this.node;
    if (!node) return false;
    try {
      const w = new Worker(new URL('./synth.ts', import.meta.url), { type: 'module' }),
        ch = new MessageChannel();
      node.port.postMessage({ type: 'port', port: ch.port1 } satisfies VnMsg, [ch.port1]);
      w.postMessage({ type: 'port', port: ch.port2 } satisfies SynthIn, [ch.port2]);
      w.onmessage = (e: MessageEvent<SynthOut>) => {
        const m = e.data;
        /* 壊れた後のメッセージは使わない（図を止めた状態のままにする） */
        if (this.broken) return;
        if (m.type === 'frames') this.onFrames?.(m.frames);
        else if (m.type === 'wave') this.onWave?.(m.y, m.fs);
        else if (m.type === 'piece') {
          if (m.id === this.pieceId) this.onPiece?.(m.v, m.dur, m.b0, m.b1);
        } else if (m.type === 'done') {
          if (m.id !== this.pieceId) return;
          this.pieceId = null;
          this.onDone?.();
        } else if (m.fatal) this.setBroken();
        else if (m.id === undefined) this.onError?.(m.msg);
        else if (m.id === this.pieceId) {
          /* 始められなかった曲には 'done' が来ないので、ここでフラグを下ろす */
          this.pieceId = null;
          this.onPieceFail?.();
        }
      };
      w.onerror = () => this.setBroken();
      this.synth = w;
      this.send({ type: 'feel', ...this.feelV });
      this.send({ type: 'tune', cent: this.tuneV });
      this.send({ type: 'scope', on: this.scopeOn });
      if (this.body && this.vib) this.send({ type: 'init', fs, body: this.body, vib: this.vib });
      return true;
    } catch {
      return false;
    }
  }

  /** もう鳴らせないことにして知らせる */
  private setBroken(): void {
    this.broken = true;
    this.bowing = false;
    this.pieceId = null;
    this.onBroken?.();
  }

  private post(m: VnMsg): void {
    this.node?.port.postMessage(m);
  }

  private send(m: SynthIn): void {
    this.synth?.postMessage(m);
  }

  /** 胴を入れ替える（最初の 1 回で Worker を初期化する） */
  setBody(b: BodySpec): void {
    const first = !this.body;
    this.body = b;
    if (!this.synth) return;
    if (first && this.vib) this.send({ type: 'init', fs: this.fs, body: b, vib: this.vib });
    else this.send({ type: 'body', body: b });
  }

  setVib(v: Vib): void {
    const first = !this.vib;
    this.vib = v;
    if (!this.synth) return;
    if (first && this.body) this.send({ type: 'init', fs: this.fs, body: this.body, vib: v });
    else this.send({ type: 'vib', vib: v });
  }

  /** 揺らぎの倍率・松脂のむら・曲の弓に掛ける倍率 */
  feel(fluct: number, rough: number, bow: PieceBow): void {
    this.feelV = { fluct, rough, bow };
    this.send({ type: 'feel', fluct, rough, bow });
  }

  /** 弦ごとの調弦のずれ [セント]（0 = E 線 … 3 = G 線） */
  tune(cent: readonly number[]): void {
    this.tuneV = [...cent];
    this.send({ type: 'tune', cent: this.tuneV });
  }

  /** 音の波形の表示に、直前の音を送ってもらうか */
  scope(on: boolean): void {
    this.scopeOn = on;
    this.send({ type: 'scope', on });
  }

  /** 部屋の残響を入れ替える */
  setRoom(r: ReverbSpec): void {
    this.room = r;
    this.post({ type: 'room', r });
  }

  /** 手で弾く弓と左手（弦が空なら弓を離す） */
  manual(m: Manual): void {
    this.idle.keep();
    this.bowing = m.strings.length > 0;
    if (this.bowing) this.pieceId = null;
    this.send({ type: 'manual', m });
  }

  /** 曲を始める（beat から。null なら先頭から） */
  playPiece(piece: Piece, data: PieceData, expr: Expr, tempo: number, beat: number | null): void {
    this.idle.keep();
    this.bowing = false;
    const id = ++this.seq;
    /* Worker の 'piece' のメッセージを待たない（遅れる間に AudioContext を止めないように） */
    this.pieceId = this.broken ? null : id;
    this.send({ type: 'piece', id, piece, data, expr, tempo, beat });
  }

  /** 演奏中の曲の表情とテンポを変える */
  retempo(expr: Expr, tempo: number): void {
    if (this.pieceId !== null) this.send({ type: 'retempo', expr, tempo });
  }

  /** 曲をやめる（弦は鳴り残る） */
  stopPiece(): void {
    this.pieceId = null;
    this.send({ type: 'stopPiece' });
    this.send({ type: 'flush' });
  }

  /** すべての弦を止める */
  mute(): void {
    this.pieceId = null;
    this.bowing = false;
    this.send({ type: 'mute' });
    this.send({ type: 'flush' });
  }

  /** いま聞こえているサンプルの番号の見積もり（出力の遅れを引く）。鳴らしていなければ null */
  heardAt(): number | null {
    const ac = this.ac,
      p = this.pos;
    if (!ac || !p || ac.state !== 'running') return p ? p.at : null;
    const lat = (ac.outputLatency || 0) + (ac.baseLatency || 0);
    return p.at + (ac.currentTime - p.t - lat) * ac.sampleRate;
  }

  vol(db: number): void {
    this.db = db;
    this.out?.vol(db);
  }
}
