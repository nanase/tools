/**
 * 1 つのバージョンの音: 当時の計算の Worker → AudioWorklet → 切り替えのフェード→ 音量とリミッタ。
 * 使っていない間は出力から外し、戻すときに残響の残りを消す
 */
import { MasterOut } from '@lib/audio/master-out';
import type { PlayEv } from '../score';
import type { Version } from './versions';

/** 固めたコードの、主スレッド側の窓口（host.js） */
export interface Host {
  WAIT: number;
  NO_DAMPER: number;
  TempoMap: new (t: readonly (readonly [number, number])[]) => { tau(b: number): number; beat(t: number): number };
  room(v: string, dist: number): object;
  piano(type: string, fs: number, bin?: ArrayBuffer): { node: object[]; synth: object[] };
  song(id: string, d: object): { ev: PlayEv[]; tempo: readonly (readonly [number, number])[] } | null;
  midi(vel: number): number;
}
/** 部屋と、聴く位置 [m] */
export interface Room {
  v: string;
  dist: number;
}
const BASE = import.meta.env.BASE_URL;
const fileUrl = (id: string, f: string) => new URL(`${BASE}piano-history/${id}/${f}.js`, location.href).href;

const hosts = new Map<string, Promise<Host>>();
/** 主スレッド側の窓口を読む（失敗は覚えない） */
export function loadHost(id: string): Promise<Host> {
  let p = hosts.get(id);
  if (!p) {
    p = import(/* @vite-ignore */ fileUrl(id, 'host')) as Promise<Host>;
    hosts.set(id, p);
    p.catch(() => hosts.delete(id));
  }
  return p;
}
const bins = new Map<string, Promise<ArrayBuffer>>();
/** 響板の表（3 つの大きさ） */
export function loadBin(type: string): Promise<ArrayBuffer> {
  let p = bins.get(type);
  if (!p) {
    p = fetch(`${BASE}piano/${type}.bin`).then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.arrayBuffer();
    });
    bins.set(type, p);
    p.catch(() => bins.delete(type));
  }
  return p;
}

const KEY_LO = 21,
  KEYS = 88,
  /** 音量の予定を置く、今からの最短の時間 [s] */
  SAFE = 0.02,
  sleep = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

export class Voice {
  private readonly node: AudioWorkletNode;
  private readonly fade: GainNode;
  private readonly out: MasterOut;
  private readonly synth: Worker;
  private seq = 0;
  private gen = 0;
  /** 合わせ終えたピアノの大きさ */
  size = '';
  /** 前に頼まれた準備の終わり */
  private queue: Promise<unknown> = Promise.resolve();
  private room: Room = { v: 'off', dist: 1 };
  private readonly waits = new Map<number, () => void>();
  /** 出ていく途中（フェードと停止が終わるまで） */
  private leaving: Promise<void> | null = null;
  private on = false;
  /** 鳴り始めるときに音量を上げる区間 [s]（まだ決まっていなければ無限大） */
  private up: [number, number] = [Infinity, Infinity];
  /** 打った鍵と時刻（離しても、ダンパーがまだ下りない鍵） */
  private hits: { key: number; t: number }[] = [];
  broken = false;

  private constructor(
    readonly v: Version,
    readonly host: Host,
    private readonly ac: AudioContext,
    db: number,
  ) {
    this.node = new AudioWorkletNode(ac, `piano-${v.id}`, { numberOfInputs: 0, outputChannelCount: [2] });
    this.fade = ac.createGain();
    this.fade.gain.value = 0;
    this.out = new MasterOut(ac, this.fade, db + v.level, v.trim);
    this.synth = new Worker(fileUrl(v.id, 'synth'), { type: 'module' });
    const ch = new MessageChannel();
    this.node.port.postMessage({ type: 'port', port: ch.port1 }, [ch.port1]);
    this.synth.postMessage({ type: 'port', port: ch.port2 }, [ch.port2]);
    this.synth.onmessage = (e: MessageEvent<{ id: number }>) => {
      this.waits.get(e.data.id)?.();
      this.waits.delete(e.data.id);
    };
    this.synth.onerror = () => {
      this.broken = true;
      for (const f of this.waits.values()) f();
    };
  }
  static async open(v: Version, ac: AudioContext, db: number): Promise<Voice> {
    const [host] = await Promise.all([loadHost(v.id), ac.audioWorklet.addModule(fileUrl(v.id, 'worklet'))]);
    return new Voice(v, host, ac, db);
  }

  /** ピアノの大きさと部屋を合わせ、計算の準備が終わるまで待つ。続けて頼まれたら、頼まれた順に済ませる */
  prepare(type: string, room: () => Room): Promise<boolean> {
    const p = this.queue.then(() => this.apply(type, room));
    this.queue = p.catch(() => undefined);
    return p;
  }
  private async apply(type: string, room: () => Room): Promise<boolean> {
    /* 消えかけている音に設定を送ると、音が跳ぶ */
    await this.leaving;
    if (type !== this.size) {
      const bin = this.v.bin ? await loadBin(type) : undefined;
      const { node, synth } = this.host.piano(type, this.ac.sampleRate, bin);
      for (const m of node) this.node.port.postMessage(m);
      for (const m of synth) this.synth.postMessage(m);
      this.size = type;
    }
    this.setRoom(room());
    await this.ping();
    return !this.broken;
  }
  setRoom(room: Room): void {
    const same = room.v === this.room.v && room.dist === this.room.dist;
    this.room = room;
    /* 出力につないでいない間は enter が送る。同じ値でも送ると、鳴っている残響が途切れる */
    if (this.on && !same) this.sendRoom();
  }
  private sendRoom(): void {
    this.node.port.postMessage(this.host.room(this.room.v, this.room.dist));
  }
  /** 計算の Worker がここまでの指示を終えるのを待つ（gen −1 の打鍵は鳴らない） */
  private ping(): Promise<void> {
    if (this.broken) return Promise.resolve();
    const id = ++this.seq;
    this.synth.postMessage({
      type: 'strike',
      id,
      key: 60,
      v: 2.5,
      soft: false,
      thump: 0,
      free: new Uint8Array(KEYS),
      at: 0,
      gen: -1,
    });
    return new Promise((ok) => this.waits.set(id, ok));
  }

  /** 出力につなぐ。前に出ていくところなら、終わるまで待つ */
  async enter(): Promise<void> {
    await this.leaving;
    if (this.on) return;
    this.on = true;
    this.node.connect(this.fade);
    this.sendRoom();
  }
  /** 時刻 t に鳴り始める。currentTime は出力より遅れて進むので、少し先の時刻から始める */
  open(t: number): void {
    const g = this.fade.gain,
      a = Math.max(this.ac.currentTime + SAFE, t - 0.03);
    this.up = [a, a + 0.02];
    g.cancelScheduledValues(0);
    g.setValueAtTime(0, a);
    g.linearRampToValueAtTime(1, a + 0.02);
  }
  /** 時刻 t までに小さくして止め、出力から外す */
  leave(t: number, len = 0.05): Promise<void> {
    if (!this.on) return this.leaving ?? Promise.resolve();
    const g = this.fade.gain,
      a = Math.max(this.ac.currentTime + SAFE, t - len),
      [u0, u1] = this.up;
    /* 鳴り始める前や途中で止めるときは、そのときの大きさから小さくする */
    g.cancelScheduledValues(a);
    if (a > u0 && a < u1) g.linearRampToValueAtTime((a - u0) / (u1 - u0), a);
    else g.setValueAtTime(a >= u1 ? 1 : 0, a);
    this.up = [Infinity, Infinity];
    g.linearRampToValueAtTime(0, a + len);
    this.on = false;
    this.leaving = (async () => {
      while (this.ac.currentTime < a + len + 0.02) {
        if (this.ac.state !== 'running') break;
        await sleep(Math.max(10, (a + len + 0.02 - this.ac.currentTime) * 1000));
      }
      this.stop(0.005);
      await sleep(60);
      this.node.disconnect();
      this.leaving = null;
    })();
    return this.leaving;
  }

  /** 壊れた計算の Worker を捨てる */
  close(): void {
    this.synth.terminate();
    this.node.disconnect();
  }

  vol(db: number): void {
    this.out.vol(db + this.v.level);
  }
  /** 鍵ごとに、ダンパーが上がっているか */
  private free(held: Iterable<number>, pedal: boolean, at: number): Uint8Array {
    const f = new Uint8Array(KEYS),
      { WAIT, NO_DAMPER } = this.host;
    if (pedal) return f.fill(1);
    for (const k of held) f[k - KEY_LO] = 1;
    for (const h of this.hits) if (at >= h.t && at - h.t < WAIT) f[h.key - KEY_LO] = 1;
    f.fill(1, NO_DAMPER - KEY_LO);
    return f;
  }
  strike(key: number, v: number, held: Iterable<number>, pedal: boolean, at = 0): void {
    const t = at || this.ac.currentTime,
      free = this.free(held, pedal, t);
    this.hits = this.hits.filter((h) => this.ac.currentTime - h.t < this.host.WAIT);
    this.hits.push({ key, t });
    this.synth.postMessage({
      type: 'strike',
      id: ++this.seq,
      key,
      v: Math.max(0.05, Math.round(v / 0.05) * 0.05),
      soft: false,
      thump: 1,
      free,
      at,
      gen: this.gen,
    });
  }
  private post(m: object): void {
    this.node.port.postMessage(m);
  }
  release(key: number, at = 0): void {
    this.post({ type: 'release', at, key, n: this.seq, contact: false });
  }
  pedal(on: boolean, at = 0): void {
    this.post({ type: 'pedal', at, on });
  }
  /** 一時停止: 予定を消し、鍵とペダルを離す */
  pause(): void {
    const now = this.ac.currentTime;
    this.hits = this.hits.filter((h) => h.t <= now);
    if (this.v.cancel) {
      this.post({ type: 'cancel', gen: ++this.gen });
      this.post({ type: 'releaseAll', at: 0, n: this.seq });
      this.pedal(false);
    } else this.stop(0.15);
  }
  stop(tau = 0.08): void {
    this.hits = [];
    this.post({ type: 'stop', tau, gen: ++this.gen });
    this.pedal(false);
  }
}
