/**
 * ピアノの音を Web Audio API で鳴らす: 打鍵のモデルの計算（Worker、synth.ts）→ AudioWorklet（worklet.ts、ステレオと残響）
 * → 音量 → 出力。Worker の結果は MessagePort で AudioWorklet へ直接届く。
 * AudioContext は鍵を押した操作の中で作る（自動再生の制限）。計算の Worker は、響板の表を読み込んだらすぐに作り、
 * ピアノの準備（遅い機器では数秒かかる）を始めておく。鳴らしていない間は止めて CPU を休ませる
 */

import { makeContext, WorkletHost } from '@lib/audio/context';
import { IdleSuspend } from '@lib/audio/idle-suspend';
import { MasterOut } from '@lib/audio/master-out';
import type { ReverbSpec } from '@lib/audio/reverb';
import { steadyClock } from '@lib/audio/steady-clock';
import { nowS } from '@lib/num/clock';
import { handheld } from '@lib/ui/device';
import { hitBuffers } from './attack';
import { BoardSound } from './board';
import type { BoardData } from './board-data';
import { standardBoard, variedBoard } from './board-load';
import type { PianoSpec, StringView } from './model';
import { type Blow, Rig } from './rig';
import { sendSpec } from './send';
import type { SynthIn, SynthOut } from './synth';
import type { PnMsg } from './worklet';
import workletUrl from './worklet.ts?worker&url';

/** 最後の音から止めるまでの時間 [ms] */
const IDLE_MS = 60000;
/** 計算した音圧を、音量 0 dB でのほかのページの音とそろえる倍率 [dB] */
const LEVEL = -4;
/** リミッタの後ろで下げる量 [dB]（低音の ff が続いてもフルスケールを超えないように） */
const TRIM = -1;
/**
 * スマートフォンとタブレットでのサンプリング周波数 [Hz]。48 kHz では計算が間に合わない機器がある（Android の Chrome は
 * 遅れた分を後でまとめて計算し、時計だけが出力より先へ進んで、曲が音のないまま速く進む）。弦のモードは 12 kHz まで
 * （model.ts の F_MAX）なので、32 kHz でも同じモードを鳴らせる
 */
const FS_HANDHELD = 32000;
/** ほかの機器での標本化周波数の見込み [Hz]（AudioContext を作るまで、装置の値は分からない） */
const FS_USUAL = 48000;
/**
 * 弾き始めに待つ上限 [s]: 計算の Worker がピアノと初めの打鍵を用意するまでと、その後で音のスレッドの処理と時計が
 * 落ち着くまで。過ぎたら、そのまま始める。用意が終わるまでは始めても音が出ないので、PRIME_MAX は長くしてある
 */
const PRIME_MAX = 30;
const STEADY_MAX = 1;
/** 時計がすぐ落ち着いたとみなす時間 [s] */
const QUICK = 0.25;

const sleep = (s: number) => new Promise<void>((ok) => setTimeout(ok, s * 1000));

/** AudioContext を作る（スマートフォンとタブレットでは FS_HANDHELD。指定できないブラウザでは装置の値で） */
const newContext = (): AudioContext | null =>
  makeContext(handheld() ? { latencyHint: 'interactive', sampleRate: FS_HANDHELD } : { latencyHint: 'interactive' });

export class PianoAudio {
  private readonly wk = new WorkletHost({
    url: workletUrl,
    make: newContext,
    wake: true,
    build: (ac) => this.build(ac),
    resumed: () => this.idle.keep(),
  });
  private node: AudioWorkletNode | null = null;
  private out: MasterOut | null = null;
  private room: ReverbSpec | null = null;
  /** 頼まれているピアノの設定と、その響板の表の読み込み（読み込めなければ false。次に ready() で読み直す） */
  private spec: PianoSpec | null = null;
  private loading: Promise<boolean> | null = null;
  /** 響板を用意できた、今のピアノ */
  private piano: { spec: PianoSpec; board: BoardData } | null = null;
  /** 計算の Worker へ送ってあるピアノと標本化周波数 */
  private sent: { spec: PianoSpec; board: BoardData; fs: number } | null = null;
  /** ワークレットのファイルを先に読み込み始めたか */
  private fetched = false;
  /** 手の空いた間に計算しておく、曲の初めの打鍵 */
  private first: Blow[] = [];
  /** 今のピアノで settle() を済ませたか */
  private settled = false;
  /** 計算の Worker（primed）と音のスレッド（synced）の返事を待っているもの */
  private readonly primed = new Map<number, () => void>();
  private readonly synced = new Map<number, () => void>();
  /**
   * 頼んだピアノの響板を用意できたとき（setSpec のたびに 1 回。続けて頼んだら最後のものだけ）・読み込めなかったとき。
   * 厚さと木材を変えられなかったときは、標準の響板で鳴らし、fell が true になる
   */
  onBoard: ((spec: PianoSpec, board: BoardData, fell: boolean) => void) | null = null;
  onBoardFail: (() => void) | null = null;
  private db = -30;
  private readonly idle = new IdleSuspend({ ac: () => this.ac, busy: () => false, ms: IDLE_MS });
  /** AudioContext が止まったときに呼ぶ（ブラウザや OS が止めたとき。鳴らしていない間に止めたときも） */
  onLost: (() => void) | null = null;
  private synth: Worker | null = null;
  /** Worker を使えないときの、主スレッドのピアノ */
  private local: Rig | null = null;
  private seq = 0;
  /** 計算の Worker が壊れた（読み込めないなど）。もう鳴らせない */
  broken = false;
  /** 計算の Worker が壊れたとき */
  onBroken: (() => void) | null = null;
  /** 止めた回数 */
  private gen = 0;
  private readonly waits = new Map<number, (v: StringView) => void>();

  /** サンプリング周波数（AudioContext を作る前は 48 kHz とみなす） */
  get fs(): number {
    return this.ac?.sampleRate ?? 48000;
  }

  /** AudioContext を止める（次に鳴らすときに動かし直す） */
  suspend(): void {
    this.idle.stop();
    void this.ac?.suspend();
  }

  /** AudioContext の時刻 [s]（作る前・止めている間は null） */
  now(): number | null {
    return this.ac?.state === 'running' ? this.ac.currentTime : null;
  }

  private get ac(): AudioContext | null {
    return this.wk.ac;
  }

  /** 使える状態にする。鳴らせなければ false */
  async ready(): Promise<boolean> {
    const [on, loaded] = await Promise.all([this.wk.ready(), this.loading ?? this.load()]);
    return on && loaded && !this.broken;
  }

  /** ワークレットを読み込んだあとに、音の経路を作る */
  private build(ac: AudioContext): boolean {
    const node = new AudioWorkletNode(ac, 'piano-model', { numberOfInputs: 0, outputChannelCount: [2] });
    /* 音量とリミッタ（ff の和音で割れないように） */
    this.out = new MasterOut(ac, node, this.db + LEVEL, TRIM);
    this.node = node;
    /* ready() を通さずに動き直ることもある（指を離したときの resume など）ので、そのときも数え直す */
    ac.addEventListener('statechange', () => {
      if (ac.state === 'running') this.idle.keep();
      else this.onLost?.();
    });
    if (this.room) this.post({ type: 'room', r: this.room });
    node.port.onmessage = (e: MessageEvent<number>) => this.synced.get(e.data)?.();
    /* 見込みと違う標本化周波数なら、つなぐ前にピアノを作り直させる */
    this.make();
    this.link(node);
    return true;
  }

  /** 計算用の Worker を作る（作れなければ null のまま） */
  private startSynth(): void {
    try {
      const w = new Worker(new URL('./synth.ts', import.meta.url), { type: 'module' });
      w.onmessage = ({ data: m }: MessageEvent<SynthOut>) => {
        if (m.type === 'primed') {
          this.primed.get(m.id)?.();
          return;
        }
        const f = this.waits.get(m.id);
        this.waits.delete(m.id);
        f?.(m.view);
      };
      w.onerror = () => {
        /* 鳴らす操作の前に壊れたら、知らせずに捨てる。鳴らすときに作り直す */
        if (!this.node) {
          this.synth = null;
          this.sent = null;
          return;
        }
        this.broken = true;
        for (const f of this.primed.values()) f();
        this.onBroken?.();
      };
      this.synth = w;
      if (this.first.length) this.prime(this.first);
    } catch {
      this.synth = null;
    }
  }
  /** 計算用の Worker と AudioWorklet をつなぐ */
  private link(node: AudioWorkletNode): void {
    if (!this.synth) return;
    const ch = new MessageChannel();
    node.port.postMessage({ type: 'port', port: ch.port1 } satisfies PnMsg, [ch.port1]);
    this.synth.postMessage({ type: 'port', port: ch.port2 } satisfies SynthIn, [ch.port2]);
  }

  private post(m: PnMsg, tr?: Transferable[]): void {
    this.node?.port.postMessage(m, tr ?? []);
  }

  /** ピアノを替える。響板の表を読み込んでから、打鍵のモデルを作り直す */
  setSpec(spec: PianoSpec): void {
    this.spec = spec;
    void this.load();
  }
  private load(): Promise<boolean> {
    const { spec } = this;
    if (!spec) return Promise.resolve(true);
    if (!this.fetched) this.wk.prefetch();
    this.fetched = true;
    this.loading = this.prepare(spec).then(
      (p) => {
        /* 用意する間に別のピアノを頼まれたら、そちらに従う */
        if (this.spec !== spec) return this.loading ?? true;
        this.piano = p;
        this.make();
        this.onBoard?.(p.spec, p.board, p.spec !== spec);
        return true;
      },
      () => {
        if (this.spec !== spec) return this.loading ?? false;
        this.loading = null;
        this.onBoardFail?.();
        return false;
      },
    );
    return this.loading;
  }
  /** 響板を用意する。厚さと木材を変えられなければ、標準の響板にする */
  private async prepare(spec: PianoSpec): Promise<{ spec: PianoSpec; board: BoardData }> {
    const { type, board: v } = spec,
      std = await standardBoard(type.v);
    if (!v) return { spec, board: std };
    try {
      return { spec, board: await variedBoard(type.v, v, () => this.spec === spec) };
    } catch {
      return { spec: { ...spec, board: undefined }, board: std };
    }
  }
  /** 響板を用意できた、今のピアノ（用意できるまで null） */
  current(): { spec: PianoSpec; board: BoardData } | null {
    return this.piano;
  }
  /** 今のピアノを、計算の Worker に作らせる。AudioContext を作る前は、標本化周波数の見込みで作らせておく */
  private make(): void {
    if (!this.synth && !this.local) this.startSynth();
    const { piano: p, sent } = this;
    if (!p) return;
    if (this.synth) {
      const fs = this.ac?.sampleRate ?? (handheld() ? FS_HANDHELD : FS_USUAL),
        same = sent?.board === p.board && sent.fs === fs;
      if (same && sent?.spec === p.spec) return;
      this.synth.postMessage({ type: 'spec', spec: p.spec, board: same ? undefined : p.board, fs } satisfies SynthIn);
      this.sent = { ...p, fs };
    } else if (this.node) {
      const { fs } = this;
      this.local = new Rig(p.spec, new BoardSound(p.board, fs), (this.local?.engine.id ?? 0) + 1);
      this.post({ type: 'spec', q: this.local.engine, send: sendSpec(p.board.send, fs) });
    }
    this.settled = false;
  }

  /**
   * 曲を弾き始める前に、ready() の後で呼ぶ。計算の Worker がピアノと初めの打鍵 blows を用意し、音のスレッドの処理と
   * 時計が落ち着くまで待つ（待たずに始めると、用意が間に合わない間の打鍵が、後でまとめて鳴る）。
   * 待つのは、ピアノを作ってから最初の 1 回だけ。待つ間にピアノを替えたら、替えたピアノの用意も待つ。
   * 上限を過ぎるか Worker が壊れたら、そこで終える。
   * again なら、用意が済んでいても、初めの打鍵 blows の用意をもう一度待つ（待つ間に弾き始める位置を動かしたとき）。
   * 待つ間に時計がすぐ落ち着いたか（鳴り始めるまでの待ちを短くしてよいか）を返す
   */
  async settle(blows: Blow[], again = false): Promise<boolean> {
    const { ac, synth } = this;
    if ((this.settled && !again) || !ac || !synth || this.broken) return false;
    const end = nowS() + PRIME_MAX;
    let id: number, sent: typeof this.sent, synced: Promise<boolean>;
    do {
      /* 響板を求め直している途中なら、その結果が Worker へ届いてから頼む */
      await Promise.race([this.loading, sleep(end - nowS())]);
      id = ++this.seq;
      sent = this.sent;
      synced = this.reply(this.synced, id, PRIME_MAX + STEADY_MAX);
      const primed = this.reply(this.primed, id, end - nowS());
      synth.postMessage({ type: 'prime', id, blows } satisfies SynthIn);
      if (!(await primed) || this.broken) return false;
    } while (this.sent !== sent);
    const t0 = nowS();
    await Promise.race([synced, sleep(STEADY_MAX)]);
    const took = await steadyClock(ac, STEADY_MAX - (nowS() - t0));
    /* 時計を見る間にピアノを替えたら、次の弾き始めでもう一度待つ */
    if (this.sent === sent) this.settled = true;
    return took !== null && took < QUICK;
  }
  /** 曲の初めの打鍵 blows を、手の空いた間に計算しておく（鳴らさない）。AudioContext を作る前でも呼べる */
  prime(blows: Blow[]): void {
    this.first = blows;
    this.synth?.postMessage({ type: 'first', blows } satisfies SynthIn);
  }
  /** id の返事を待つ。max [s] を過ぎたら、返事がなくても終える。返事があったかを返す */
  private async reply(from: Map<number, () => void>, id: number, max: number): Promise<boolean> {
    const got = await Promise.race([
      new Promise<true>((ok) => from.set(id, () => ok(true))),
      sleep(Math.max(0, max)).then(() => false),
    ]);
    from.delete(id);
    return got;
  }

  setRoom(r: ReverbSpec): void {
    this.room = r;
    this.post({ type: 'room', r });
  }

  /**
   * 鍵 key を速さ v [m/s] で打つ（at は AudioContext の時刻。0 ならすぐ）。free は鍵ごとに
   * ダンパーが上がっているか。弦の振動の表示に使う成分を返す
   */
  strike(key: number, v: number, soft: boolean, thump: number, free: Uint8Array, at = 0): Promise<StringView> {
    this.idle.keep();
    const id = ++this.seq,
      m: Extract<SynthIn, { type: 'strike' }> = { type: 'strike', id, key, v, soft, thump, free, at, gen: this.gen };
    if (this.synth) {
      this.synth.postMessage(m);
      return new Promise((res) => this.waits.set(id, res));
    }
    if (!this.local) return Promise.reject(new Error('no model'));
    const { strike, hit } = this.local.strike(m);
    this.post({ type: 'strike', at, h: hit, id: this.local.engine.id, gen: this.gen, n: id }, hitBuffers(hit));
    return Promise.resolve(strike.view);
  }

  /**
   * 鍵を離す。打ってすぐ離したときは、ダンパーが下りるまで少し待つ（engine.ts）。contact なら、ダンパーが弦に触れた時刻
   * として待たずに止める
   */
  release(key: number, at = 0, contact = false): void {
    this.post({ type: 'release', at, key, n: this.seq, contact });
  }

  /** 押しているすべての鍵とペダルを離す（予約した打鍵はそのまま） */
  releaseAll(at = 0): void {
    this.post({ type: 'releaseAll', at, n: this.seq });
  }

  pedal(on: boolean, at = 0): void {
    this.post({ type: 'pedal', at, on });
  }

  /** 一時停止: 予定を消して、押しているすべての鍵とペダルを離す（ダンパーが下り、鳴っている音は自然に減衰する） */
  pause(): void {
    this.post({ type: 'cancel', gen: ++this.gen });
    this.releaseAll();
  }

  /** 予定を消して、すべての音を止める */
  stop(tau = 0.08): void {
    this.post({ type: 'stop', tau, gen: ++this.gen });
  }

  vol(db: number): void {
    this.db = db;
    this.out?.vol(db + LEVEL);
  }
}
