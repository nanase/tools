/** 音の出力。選んだ箱のインパルス応答を畳み込み、どの箱でも中音の大きさをそろえて鳴らす */
import { makeContext } from '@lib/audio/context';
import { wakeOnRelease } from '@lib/audio/gesture';
import { IdleSuspend } from '@lib/audio/idle-suspend';
import { MasterOut } from '@lib/audio/master-out';
import type { Box } from './model';
import { impulse, motionOf, type Snap, TAPS } from './response';
import { bass, drums } from './tones';

export const SOURCES = [
  ['bass', 'ベース'],
  ['drum', '太鼓'],
  ['techno', '電子音楽'],
  ['jazz', 'ビッグバンド'],
  ['voice', '朗読'],
  ['tone', '正弦波'],
] as const;
export type SourceId = (typeof SOURCES)[number][0] | 'file';
/** 音源ごとの大きさ */
const LOUD: Partial<Record<SourceId, number>> = { techno: 0.9, tone: 0.5, file: 0.9 };

/** 箱を替えてから、新しい応答が落ち着くまで待つ時間と、入れ替えの速さ [s] */
const SETTLE = 0.09,
  SWAP = 0.025,
  /** 鳴らし始めと止めるときの速さ [s] */
  FADE = 0.015,
  /** 畳み込みと図の計算はサンプル数で長さを決めているので、機器によらずこのサンプリング周波数で動かす [Hz] */
  RATE = 48000,
  /** ブラウザが音を動かし始めるのを待つ長さ [ms] */
  WAKE = 2000;

interface Voice {
  node: AudioScheduledSourceNode;
  g: GainNode;
  osc?: OscillatorNode;
}
interface Path {
  cv: ConvolverNode;
  g: GainNode;
}

export class Sound {
  on = false;
  /** ブラウザや OS が音を止めたとき */
  onLost: (() => void) | null = null;
  private ac: AudioContext | null = null;
  /** 音源を集める所 */
  private bus: GainNode | null = null;
  private sum: GainNode | null = null;
  private path: Path | null = null;
  private out: MasterOut | null = null;
  private raw: AnalyserNode | null = null;
  private heard: AnalyserNode | null = null;
  private voice: Voice | null = null;
  private readonly made = new Map<SourceId, AudioBuffer>();
  private db = -14;
  /** 最後に頼んだ再生。読み込みを待つ間に別の操作があれば、古いほうを捨てる */
  private turn = 0;
  /** 最後に選んだ音声ファイルの番号 */
  private pick = 0;
  private starting = false;
  private readonly idle = new IdleSuspend({ ac: () => this.ac, busy: () => this.on });

  /**
   * @param box 最初の箱
   * @param base サイトの置き場所
   * @param note メッセージを表示する
   */
  constructor(
    private box: Box,
    public id: SourceId,
    private hz: number,
    private readonly base: string,
    private readonly note: (s: string) => void,
  ) {}

  private open(): AudioContext | null {
    if (this.ac) return this.ac;
    let ac: AudioContext | null = null;
    try {
      ac = makeContext({ sampleRate: RATE });
    } catch {
      /* 数の上限などで作れない */
    }
    if (!ac) return null;
    this.bus = ac.createGain();
    this.raw = ac.createAnalyser();
    this.raw.fftSize = 16384;
    this.bus.connect(this.raw);
    this.sum = ac.createGain();
    this.heard = ac.createAnalyser();
    this.heard.fftSize = 8192;
    this.sum.connect(this.heard);
    this.out = new MasterOut(ac, this.sum, this.db);
    this.ac = ac;
    this.path = this.lay(ac, this.bus, this.sum, 1);
    ac.addEventListener('statechange', () => {
      if (this.ac?.state !== 'running' && this.on && !this.starting) this.onLost?.();
    });
    return ac;
  }
  /** いまの箱の畳み込みを 1 本つなぐ */
  private lay(ac: AudioContext, from: AudioNode, to: AudioNode, level: number): Path {
    const cv = ac.createConvolver(),
      g = ac.createGain(),
      buf = ac.createBuffer(1, TAPS, ac.sampleRate);
    cv.normalize = false;
    buf.copyToChannel(impulse(this.box, ac.sampleRate), 0);
    cv.buffer = buf;
    g.gain.value = level;
    from.connect(cv).connect(g).connect(to);
    return { cv, g };
  }
  /**
   * 箱を替える。鳴っている畳み込みの応答を差し替えると雑音が出るので、新しい 1 本を並べ、
   * 応答が落ち着いてから入れ替えて古いほうを外す
   */
  setBox(b: Box): void {
    if (b === this.box) return;
    this.box = b;
    const { ac, bus, sum, path: old } = this;
    if (!ac || !bus || !sum || !old) return;
    const live = ac.state === 'running' && this.on,
      at = ac.currentTime + SETTLE;
    this.path = this.lay(ac, bus, sum, live ? 0 : 1);
    if (live) {
      this.path.g.gain.setTargetAtTime(1, at, SWAP);
      old.g.gain.setTargetAtTime(0, at, SWAP);
    }
    setTimeout(
      () => {
        bus.disconnect(old.cv);
        old.cv.disconnect();
        old.g.disconnect();
      },
      live ? (SETTLE + SWAP * 12) * 1000 : 0,
    );
  }
  volume(db: number): void {
    this.db = db;
    this.out?.vol(db);
  }
  tone(hz: number): void {
    this.hz = hz;
    if (this.ac) this.voice?.osc?.frequency.setTargetAtTime(hz, this.ac.currentTime, 0.02);
  }
  /**
   * 音の装置を動かしておく。ファイルを選ぶ操作のように、鳴らすのが操作の後になるときに、操作の中で呼ぶ。
   * iPhone の Safari は、操作の中で動かさないと鳴らない
   */
  wake(): Promise<unknown> {
    const { ac } = this;
    if (!ac) return Promise.resolve();
    const p = ac.resume().catch(() => undefined);
    wakeOnRelease(ac);
    return p;
  }
  /** 音声ファイルを選び始めた */
  ask(): void {
    if (!this.open()) return;
    void this.wake();
    this.idle.keep();
  }
  /** 鳴らす。押した操作の中で呼ぶ。鳴らし始められなければ false */
  async start(): Promise<boolean> {
    const ac = this.open(),
      turn = ++this.turn;
    if (!ac) {
      this.on = false;
      this.note('このブラウザでは音を鳴らせません。');
      return false;
    }
    this.on = this.starting = true;
    this.note('');
    /* 操作の外で呼ばれると、いつまでも動き始めないことがある */
    const woke = Promise.race([this.wake(), new Promise((r) => setTimeout(r, WAKE))]);
    const { id } = this;
    let next: Voice;
    try {
      next = await this.make(ac, id);
      await woke;
    } catch {
      if (turn !== this.turn) return true;
      this.starting = false;
      this.note('音源を読み込めませんでした。');
      this.stop();
      return false;
    }
    if (turn !== this.turn) return true;
    this.starting = false;
    if (ac.state !== 'running') {
      this.note('ブラウザが音を止めています。「再生」を押してください。');
      this.stop();
      return false;
    }
    this.hush();
    const { g } = next;
    g.gain.value = 0;
    g.gain.setTargetAtTime(LOUD[id] ?? 1, ac.currentTime, FADE);
    if (this.bus) g.connect(this.bus);
    next.node.start();
    this.voice = next;
    this.idle.keep();
    return true;
  }
  stop(): void {
    this.turn++;
    this.on = this.starting = false;
    this.hush();
    this.idle.keep();
  }
  /** 画面が隠れたスマートフォンで、音の装置も止める */
  suspend(): void {
    this.idle.stop();
    void this.ac?.suspend();
  }
  /** 音声ファイルを読む。鳴らすのは id を file にして start()。読む間に別のファイルを選んだら、古いほうは false */
  async file(f: File): Promise<boolean> {
    const ac = this.open(),
      pick = ++this.pick;
    if (!ac) {
      this.note('このブラウザでは音を鳴らせません。');
      return false;
    }
    try {
      const b = await ac.decodeAudioData(await f.arrayBuffer());
      if (pick !== this.pick) return false;
      this.made.set('file', b);
      return true;
    } catch {
      if (pick !== this.pick) return false;
      this.note('このファイルを読み込めませんでした。WAV・MP3・FLAC などの音声ファイルを選んでください。');
      return false;
    }
  }
  /** 鳴っている音を、短く下げて止める */
  private hush(): void {
    const { ac, voice } = this;
    this.voice = null;
    if (!ac || !voice) return;
    voice.g.gain.setTargetAtTime(0, ac.currentTime, FADE);
    voice.node.stop(ac.currentTime + FADE * 10);
    voice.node.onended = () => voice.g.disconnect();
  }
  private async make(ac: AudioContext, id: SourceId): Promise<Voice> {
    const g = ac.createGain();
    if (id === 'tone') {
      const osc = ac.createOscillator();
      osc.frequency.value = this.hz;
      osc.connect(g);
      return { node: osc, g, osc };
    }
    const s = ac.createBufferSource();
    s.buffer = await this.buffer(ac, id);
    s.loop = true;
    s.connect(g);
    return { node: s, g };
  }
  private async buffer(ac: AudioContext, id: SourceId): Promise<AudioBuffer> {
    const hit = this.made.get(id);
    if (hit) return hit;
    let b: AudioBuffer;
    if (id === 'bass' || id === 'drum') {
      const d = (id === 'bass' ? bass : drums)(ac.sampleRate);
      b = ac.createBuffer(1, d.length, ac.sampleRate);
      b.copyToChannel(d, 0);
    } else {
      const r = await fetch(`${this.base}speaker/${id}.m4a`);
      if (!r.ok) throw new Error(String(r.status));
      b = await ac.decodeAudioData(await r.arrayBuffer());
    }
    this.made.set(id, b);
    return b;
  }

  /** スピーカから出る音のスペクトル [dB] */
  spectrum(): { db: Float32Array; hz: number } | null {
    const { heard } = this;
    if (!heard || !this.on) return null;
    const db = new Float32Array(heard.frequencyBinCount);
    heard.getFloatFrequencyData(db);
    return { db, hz: heard.context.sampleRate / heard.fftSize };
  }
  private readonly recent = new Float32Array(4096);
  private peakLow = 0;
  private since = 0;
  /** 低い音がいま大きいか。図に出す部分を選ぶ。長く来なければ待つのをやめる */
  ripe(): boolean {
    const { raw, ac, recent } = this;
    if (!raw || !ac) return false;
    raw.getFloatTimeDomainData(recent);
    const k = 1 - Math.exp((-2 * Math.PI * 120) / ac.sampleRate);
    let lp = 0,
      e = 0;
    for (const v of recent) {
      lp += (v - lp) * k;
      e += lp * lp;
    }
    e = Math.sqrt(e / recent.length);
    this.peakLow = Math.max(e, this.peakLow * 0.998);
    if (e < this.peakLow * 0.75 && ac.currentTime - this.since < 1.6) return false;
    this.since = ac.currentTime;
    return e > 1e-4;
  }
  /** いま鳴っている音の最後の部分で、コーンと空気がどう動くかを求める */
  snap(box: Box): Snap | null {
    const { raw, ac } = this;
    if (!raw || !ac || !this.on) return null;
    const buf = new Float32Array(raw.fftSize);
    raw.getFloatTimeDomainData(buf);
    return motionOf(buf, ac.sampleRate, box);
  }
}
