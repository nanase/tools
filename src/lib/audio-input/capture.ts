/**
 * 音の入力（マイク・ファイル・テスト信号）と、モニタ（スピーカへ出す音）。
 * 表示は毎フレーム pull() で直近 NB 点（CH1 = L、CH2 = R）を受け取る。
 * マイクとファイルは AnalyserNode から、テスト信号はこの端末の中で作って輪のバッファから取り出す。
 * 初めはマイクを止めた状態で開く
 */
import { audioCtor } from '@lib/audio/context';
import { perfNow } from '@lib/num/clock';
import { dbToAmp } from '@lib/num/db';
import { mod } from '@lib/num/mod';
import { advance } from './advance';
import { fileRate } from './file-rate';
import { micErrorMessage } from './mic-error';
import { genTest, type TestParams } from './signal';
import type { TestMsg } from './worklet';
import workletUrl from './worklet.ts?worker&url';

export type Src = 'mic' | 'file' | 'test';
/** 表示に渡す点数（AnalyserNode の最大の長さ） */
export const NB = 32768;
/** テスト信号の標本化周波数 */
const TFS = 48000;
/** 読み込んだあと、AudioContext の再開を待つ上限 [ms] */
const WAKE_MS = 500;

const AC = audioCtor();
/** マイクを使えない環境（AudioContext かマイクの取得の口が無い） */
const NO_MIC = 'この環境ではマイクを使えません。';

/** 決めた標本化周波数で復号する。扱えない周波数なら null */
async function decodeAt(d: ArrayBuffer, fs: number): Promise<AudioBuffer | null> {
  try {
    return await new OfflineAudioContext(2, 1, fs).decodeAudioData(d);
  } catch {
    return null;
  }
}

/** b の i0 番目から len 点を、端でつながるものとして切り出す。モノラルは R にも同じ音を入れる */
export function cutLoop(b: AudioBuffer, i0: number, len: number): { L: Float32Array; R: Float32Array } {
  const N = b.length,
    cut = (c: number) => {
      const x = b.getChannelData(Math.min(c, b.numberOfChannels - 1));
      return Float32Array.from({ length: len }, (_, i) => x[mod(i0 + i, N)]);
    };
  return { L: cut(0), R: cut(1) };
}

interface Graph {
  ac: AudioContext;
  /** ステレオを L・R に分ける */
  sp: ChannelSplitterNode;
  aL: AnalyserNode;
  aR: AnalyserNode;
  /** モニタの音量 */
  mon: GainNode;
}

/** 続きのサンプル。L・R は前後に DRAIN_PAD 点の余分を付け、長さは n + 2 DRAIN_PAD + 1（先頭の 1 点は前回の最後の点） */
export interface Fresh {
  L: Float32Array;
  R: Float32Array;
  n: number;
  fs: number;
}
export const DRAIN_PAD = 8;
/** 1 回に渡す長さの上限 [s]（画面が止まっていた間のぶんは捨てる） */
const DRAIN_MAX = 0.1;

export class AudioIn {
  src: Src = 'mic';
  /** 今の入力の標本化周波数 */
  fs = TFS;
  /** 入力が動いているか（マイクを受けている・ファイルを再生している・テスト信号を出している） */
  run = false;
  /** 直近 NB 点 */
  readonly L = new Float32Array(NB);
  readonly R = new Float32Array(NB);
  /**
   * L・R の末尾の次のサンプルの通し番号（入力が進んだサンプルの数）。位相を続けて追う表示が、前回から何サンプル進んだかを知るのに使う。
   * テスト信号は作った数、マイクとファイルは前回の末尾との突き合わせ（advance）で数える
   */
  seq = 0;
  test: TestParams = { wave: 'sine', f: 1000, ra: [2, 3], ph: 0 };
  /** モニタを鳴らすか、その音量（dB、0 dB で入力と同じ大きさ） */
  monOn = false;
  vol = -30;
  /** マイクを使えないときのメッセージ */
  micMsg = '';
  /** ファイルのメッセージ（読めなかったとき） */
  fileMsg = '';
  /** ファイル以外の入力元にいる間に読み込みに失敗した（入力元を変えるまで、ファイルの行の外でも知らせる） */
  fileUnseen = false;
  buf: AudioBuffer | null = null;
  /**
   * 出力より高い標本化周波数のファイルを、元の周波数のまま復号した音（描画だけに使う）。fine のページだけが持つ。
   * 出力の周波数へ変えた音で描くと、図形の角が丸くなる。鳴らすのは buf
   */
  raw: AudioBuffer | null = null;
  fine = false;
  file = '';
  playing = false;
  /** ファイルを読み込んでいる途中か（入力元を切り替えても、読み込みは続く） */
  loading = false;
  /** 入力の状態が変わったとき（画面を合わせる） */
  onChange: () => void = () => {};
  /** 入力元を変えるか、ファイルを読み込むたびに増やす（表示は前の入力の波形を消す） */
  epoch = 0;

  private g: Graph | null = null;
  /** モニタを入れようとして、AudioContext を作れなかった */
  private noGraph = false;
  /** 最後に渡されたファイルの番号 */
  private job = 0;
  /** 最後のファイルを渡されたあとに、マイクの開始を押した */
  private micUsed = false;
  /** マイクの準備の回ごとの ID。準備していないときと、やめたときは null（古い回の結果は、これと合わなければ捨てる） */
  private micTurn: object | null = null;
  private readonly rL = new Float32Array(NB);
  private readonly rR = new Float32Array(NB);
  /** テスト信号の次に書くサンプルの番号と、最後に作った時刻 */
  private w = 0;
  private last = 0;
  private node: AudioBufferSourceNode | null = null;
  private off = 0;
  private t0 = 0;
  private mic: { st: MediaStream; node: MediaStreamAudioSourceNode } | null = null;
  private tNode: AudioWorkletNode | null = null;
  private wk: boolean | undefined;
  /** 前回の L の末尾（advance で突き合わせる）と、前回 pull した時刻 */
  private readonly probe = new Float32Array(32);
  private lastPull = 0;
  /** drain が渡し終えたサンプルの番号（ファイルは再生を始めた位置から数え、繰り返しても戻さない。ほかは seq）。−1 はまだ */
  private drained = -1;

  constructor() {
    genTest(this.test, TFS, 0, NB, this.rL, this.rR, true);
    this.w = NB;
    this.last = perfNow();
  }

  get micOn(): boolean {
    return !!this.mic;
  }

  /** マイクを準備している（開始を押してから、使い始めるか失敗するまで） */
  get micPreparing(): boolean {
    return this.micTurn !== null;
  }

  /** マイクの実際の設定（エコー除去・雑音抑圧・自動ゲインが有効か）。マイクを使っていなければ null */
  get micSettings(): MediaTrackSettings | null {
    return this.mic?.st.getAudioTracks()[0]?.getSettings() ?? null;
  }

  /** 新しい音があれば L・R を直近 NB 点に入れ替える */
  pull(now: number): boolean {
    if (!this.run) return false;
    if (this.src === 'test') {
      this.fs = TFS;
      let cnt = Math.round(((now - this.last) / 1000) * TFS);
      this.last = now;
      if (cnt <= 0) return false;
      cnt = Math.min(cnt, NB);
      genTest(this.test, TFS, this.w, cnt, this.rL, this.rR, true);
      this.w += cnt;
      this.seq += cnt;
      this.copyRing();
      return true;
    }
    const g = this.g;
    if (!g) return false;
    this.probe.set(this.L.subarray(NB - this.probe.length));
    g.aL.getFloatTimeDomainData(this.L);
    g.aR.getFloatTimeDomainData(this.R);
    this.fs = g.ac.sampleRate;
    this.seq += advance(this.probe, this.L, ((now - this.lastPull) / 1000) * this.fs);
    this.lastPull = now;
    return true;
  }

  /** 描画に使うファイルの音 */
  get art(): AudioBuffer | null {
    return this.raw ?? this.buf;
  }

  /**
   * 前回から後のサンプルを、落とさずに渡す（すべてのサンプルを 1 回ずつ描く表示が使う）。なければ null。
   * ファイルは復号した音から直接読み、位置を耳に届く時刻に合わせる。ほかは L・R の末尾から取るので、pull の後に呼ぶ
   */
  drain(): Fresh | null {
    if (!this.run) return null;
    const b = this.art,
      ac = this.g?.ac,
      file = this.src === 'file' && b && ac;
    const fs = file ? b.sampleRate : this.fs,
      end = file
        ? Math.floor((ac.currentTime - this.t0 - (ac.outputLatency || ac.baseLatency || 0)) * fs)
        : Math.round(this.seq);
    if (this.drained < 0) this.drained = file ? Math.round(this.off * fs) : end;
    const n = Math.min(end - this.drained, Math.round(fs * DRAIN_MAX), NB - 2 * DRAIN_PAD - 1);
    if (n <= 0) return null;
    this.drained = end;
    const len = n + 2 * DRAIN_PAD + 1;
    if (!file) return { L: this.L.slice(NB - len), R: this.R.slice(NB - len), n, fs };
    return { ...cutLoop(b, end - n - DRAIN_PAD, len), n, fs };
  }

  /** 前の入力の音を消す */
  private clear(): void {
    this.drained = -1;
    this.L.fill(0);
    this.R.fill(0);
    this.epoch++;
  }

  private copyRing(): void {
    const s = this.w % NB;
    this.L.set(this.rL.subarray(s));
    this.L.set(this.rL.subarray(0, s), NB - s);
    this.R.set(this.rR.subarray(s));
    this.R.set(this.rR.subarray(0, s), NB - s);
  }

  /* ---------- 音の経路 ---------- */
  private graph(): Graph | null {
    if (this.g) return this.g;
    if (!AC) return null;
    const ac = new AC(),
      sp = ac.createChannelSplitter(2),
      aL = ac.createAnalyser(),
      aR = ac.createAnalyser(),
      mon = ac.createGain();
    aL.fftSize = aR.fftSize = NB;
    sp.connect(aL, 0);
    sp.connect(aR, 1);
    mon.gain.value = 0;
    mon.connect(ac.destination);
    this.g = { ac, sp, aL, aR, mon };
    this.noGraph = false;
    return this.g;
  }
  /** 表示とモニタへつなぐ。モノラルは CH1 と CH2 に同じ音を入れる */
  private route(n: AudioNode, ch: number): void {
    const g = this.g;
    if (!g) return;
    if (ch >= 2) n.connect(g.sp);
    else {
      n.connect(g.aL);
      n.connect(g.aR);
    }
    n.connect(g.mon);
  }
  private async resume(): Promise<void> {
    try {
      await this.g?.ac.resume();
    } catch {
      /* 再生を始められない環境 */
    }
  }

  /* ---------- 入力元 ---------- */
  /**
   * 入力元を変える。前の入力元は止め、新しい入力元も止めた状態で始める（開始・再生は押してから）。
   * マイクではハウリングを避けるためモニタを使わない
   */
  setSrc(v: Src): void {
    if (v === this.src) return;
    this.micStop();
    this.micCancel();
    this.pause();
    this.src = v;
    this.fileUnseen = false;
    this.clear();
    this.run = false;
    if (v === 'mic') this.monOn = false;
    this.last = perfNow();
    void this.syncMon();
    this.onChange();
  }

  /** 開始・停止（ファイルは再生・一時停止）。マイクの準備中に押すと、準備をやめる */
  async toggle(): Promise<void> {
    if (this.src === 'mic') {
      if (this.mic) this.micStop();
      else if (this.micPreparing) {
        /* 押したのを取り消したら、読み終えたファイルはマイクのままにしない */
        this.micCancel();
        this.micUsed = false;
      } else await this.micStart();
    } else if (this.src === 'file') {
      if (!this.buf || !this.graph()) return;
      if (this.playing) this.pause();
      else {
        await this.resume();
        /* 再開を待つ間に、押し直されて鳴り始めたか、入力元が変わったら鳴らさない */
        if (this.src === 'file' && !this.playing) this.play();
      }
    } else {
      this.run = !this.run;
      this.last = perfNow();
      /* ファイルを落として作った AudioContext は、止まったままのことがある */
      void this.resume();
      void this.syncMon();
    }
    this.onChange();
  }

  private async micStart(): Promise<void> {
    /* 使えない環境では押しても何も始まらないので、後に読み終えたファイルをマイクのままにしない */
    if (!AC || !navigator.mediaDevices?.getUserMedia) {
      this.micMsg = NO_MIC;
      return;
    }
    this.micUsed = true;
    const turn = {};
    this.micTurn = turn;
    this.micMsg = 'マイクを準備中…';
    this.onChange();
    /* 待つ間に準備をやめたか、入力元を変えた（そのメッセージは、やめた側が決めている） */
    const dropped = () => this.micTurn !== turn;
    /** この回を終えて、メッセージを出す（空なら消す） */
    const end = (msg: string) => {
      this.micTurn = null;
      this.micMsg = msg;
    };
    let st: MediaStream;
    try {
      st = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 2 } },
      });
    } catch (e) {
      if (!dropped()) end(micErrorMessage(e));
      return;
    }
    const release = () => {
      for (const t of st.getTracks()) t.stop();
    };
    /* 許可を待つ間に押し直したか、入力元を変えたら使わない */
    if (dropped()) {
      release();
      return;
    }
    let node: MediaStreamAudioSourceNode;
    try {
      const g = this.graph();
      if (!g) {
        /* AudioContext の有無は先に見ているので、ふつうは届かない */
        release();
        end(NO_MIC);
        return;
      }
      await this.resume();
      /* 再開を待つ間に押し直したか、入力元を変えたら使わない */
      if (dropped()) {
        release();
        return;
      }
      node = g.ac.createMediaStreamSource(st);
      this.route(node, st.getAudioTracks()[0]?.getSettings().channelCount || 1);
    } catch (e) {
      /* 組み立てられなければ、取ったマイクを手放す */
      release();
      if (!dropped()) end(micErrorMessage(e));
      return;
    }
    this.mic = { st, node };
    this.run = true;
    end('');
    void this.syncMon();
  }
  /** マイクの準備をやめる（許可が下りたマイクは、届いたところで手放す）。出ていた知らせも消す */
  private micCancel(): void {
    this.micTurn = null;
    this.micMsg = '';
  }
  private micStop(): void {
    if (!this.mic) return;
    for (const t of this.mic.st.getTracks()) t.stop();
    this.mic.node.disconnect();
    this.mic = null;
    this.run = false;
  }

  /* ---------- ファイル ---------- */
  /**
   * 読み込んで、入力元をファイルにして先頭から再生する。読み込みの途中で次のファイルを渡されたら、前のものの結果は捨てる。
   * 途中でマイクの開始を押してマイクのままなら、読んだ音を持つだけにする。AudioContext を再開できないうちは再生せずに待つ
   */
  async open(f: File): Promise<void> {
    const mine = ++this.job;
    this.micUsed = false;
    this.fileUnseen = false;
    let g: Graph | null = null;
    try {
      g = this.graph();
    } catch {
      /* 作れない環境 */
    }
    if (!g) {
      this.failFile('この環境では音声を扱えません。');
      this.onChange();
      return;
    }
    this.fileMsg = '';
    this.loading = true;
    this.onChange();
    try {
      /* 一度も操作していないページでは resume が終わらないので、復号の前には待たない */
      const woke = this.resume();
      const data = await f.arrayBuffer(),
        fs = this.fine ? fileRate(data) : 0,
        /* 復号すると data は空になるので、先に写す */
        copy = fs > g.ac.sampleRate ? data.slice(0) : null,
        buf = await g.ac.decodeAudioData(data),
        raw = copy && (await decodeAt(copy, fs));
      if (g.ac.state !== 'running') await Promise.race([woke, new Promise((ok) => setTimeout(ok, WAKE_MS))]);
      if (mine !== this.job) return;
      this.take(buf, raw, f.name, g.ac.state === 'running');
    } catch {
      if (mine !== this.job) return;
      this.failFile('このファイルを読み込めませんでした。WAV・MP3・FLAC などの音声ファイルを選んでください。');
    }
    this.loading = false;
    this.onChange();
  }
  /** 読めた音を持つ。canPlay が偽なら再生せず、押されるのを待つ */
  private take(buf: AudioBuffer, raw: AudioBuffer | null, file: string, canPlay: boolean): void {
    const loaded = { buf, raw, file, off: 0, fileMsg: '' };
    if (this.src === 'mic' && this.micUsed) {
      Object.assign(this, loaded);
      return;
    }
    this.micStop();
    this.micCancel();
    this.pause();
    Object.assign(this, { ...loaded, src: 'file' as Src, monOn: true, run: false });
    this.clear();
    if (canPlay) this.play();
    else void this.syncMon();
  }
  /** この端末の中で作った音を、開いたファイルと同じように持って鳴らす。利用者の操作の中で呼ぶ */
  async load(buf: AudioBuffer, name: string): Promise<void> {
    const mine = ++this.job;
    this.micUsed = false;
    this.loading = false;
    let g: Graph | null = null;
    try {
      g = this.graph();
    } catch {
      /* 作れない環境 */
    }
    if (!g) this.failFile('この環境では音声を扱えません。');
    else {
      await this.resume();
      if (mine !== this.job) return;
      this.take(buf, null, name, g.ac.state === 'running');
    }
    this.onChange();
  }
  private failFile(msg: string): void {
    this.fileMsg = msg;
    this.fileUnseen = this.src !== 'file';
  }
  /** 再生位置（秒） */
  get pos(): number {
    if (!this.buf) return 0;
    return this.playing && this.g ? (this.g.ac.currentTime - this.t0) % this.buf.duration : this.off;
  }
  seek(s: number): void {
    const was = this.playing;
    this.pause();
    this.off = s;
    if (was) this.play();
  }
  private play(): void {
    const g = this.g;
    if (!g || !this.buf) return;
    const n = g.ac.createBufferSource(),
      off = this.off % this.buf.duration;
    n.buffer = this.buf;
    n.loop = true;
    this.route(n, this.buf.numberOfChannels);
    n.start(0, off);
    this.t0 = g.ac.currentTime - off;
    this.off = off;
    this.drained = -1;
    Object.assign(this, { node: n, playing: true, run: true });
    void this.syncMon();
  }
  private pause(): void {
    if (!this.node) return;
    this.off = this.pos;
    this.node.stop();
    this.node.disconnect();
    Object.assign(this, { node: null, playing: false, run: false });
  }

  /* ---------- モニタ ---------- */
  async setMon(on: boolean): Promise<void> {
    this.monOn = on && this.src !== 'mic';
    try {
      if (on && this.graph()) await this.resume();
    } catch {
      /* 作れない環境。テスト信号を鳴らせないことは testMute で知らせる */
      this.noGraph = true;
    }
    await this.syncMon();
    this.onChange();
  }
  setVol(db: number): void {
    this.vol = db;
    void this.syncMon();
  }
  /** テスト信号の条件が変わった */
  testChanged(): void {
    this.tNode?.port.postMessage({ p: this.test } satisfies TestMsg);
  }
  /** モニタの音量と、テスト信号を鳴らすノードを今の状態に合わせる */
  private async syncMon(): Promise<void> {
    const g = this.g;
    if (!g) return;
    g.mon.gain.setTargetAtTime(this.monOn ? dbToAmp(this.vol) : 0, g.ac.currentTime, 0.02);
    const want = this.monOn && this.src === 'test' && this.run;
    if (want && !this.tNode) {
      if (this.wk === undefined) {
        this.wk = false;
        try {
          await g.ac.audioWorklet.addModule(workletUrl);
          this.wk = true;
        } catch {
          /* AudioWorklet を使えない環境ではテスト信号を鳴らさない */
        }
      }
      if (!this.wk || this.tNode || !(this.monOn && this.src === 'test' && this.run)) return;
      const n = new AudioWorkletNode(g.ac, 'audio-test', { numberOfInputs: 0, outputChannelCount: [2] });
      n.port.postMessage({ p: this.test, n: Math.round((this.w / TFS) * g.ac.sampleRate) } satisfies TestMsg);
      n.connect(g.mon);
      this.tNode = n;
    } else if (!want && this.tNode) {
      this.tNode.disconnect();
      this.tNode = null;
    }
  }
  /** テスト信号をモニタで鳴らせない環境か（AudioContext を作れないか、AudioWorklet を読み込めなかった） */
  get testMute(): boolean {
    return this.wk === false || this.noGraph || !AC;
  }
}
