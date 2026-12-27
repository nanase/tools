/** 曲の読み込みと、テープの音の計算・再生。図に出す所の波形も、音と同じ計算から渡す */
import { makeContext, WorkletHost } from '@lib/audio/context';
import { IdleSuspend } from '@lib/audio/idle-suspend';
import { MasterOut } from '@lib/audio/master-out';
import { perfNow } from '@lib/num/clock';
import { mod } from '@lib/num/mod';
import { type Ask, CHUNK, looped, type Made, type Stereo } from './chunks';
import { FS } from './head';
import { type Part, play, type Src, STD, type Tape } from './tape';
import type { Msg, Pos } from './worklet';
import url from './worklet.ts?worker&url';

/** ワークレットから位置の通知が来ない間に、時計で進める長さの上限 [s] */
const COAST = 0.1;
/** 音の大きさを調べる間隔 [サンプル] */
const ENV = 480;

export class Sound {
  /** 元の音 */
  x: Stereo = [new Float32Array(CHUNK), new Float32Array(CHUNK)];
  ready = false;
  on = false;
  /** ブラウザや OS が音を止めたとき */
  onLost: (() => void) | null = null;
  private tapeOn = true;
  private t = STD;
  /** 曲の番号。掛け替えるたびに 1 増える */
  song = 0;
  private ver = 0;
  /** 鳴らしている位置 [サンプル] と、その通知を受けた時刻 [ms] */
  private at = 0;
  private seen = 0;
  private made: Made[] = [];
  private loud = new Float32Array(1);
  private node: AudioWorkletNode | null = null;
  private out: MasterOut | null = null;
  private starting = false;
  private readonly wk = new Worker(new URL('./render.ts', import.meta.url), { type: 'module' });
  private readonly idle = new IdleSuspend({ ac: () => this.host.ac, busy: () => this.on });
  private readonly host = new WorkletHost({
    url,
    make: () => makeContext({ sampleRate: FS }),
    wake: true,
    build: (ac) => this.build(ac),
  });

  constructor(private db: number) {
    this.wk.onmessage = (e: MessageEvent<Made>) => {
      const m = e.data;
      if (m.song !== this.song || m.ver !== this.ver) return;
      this.made.push(m);
      this.send(m);
    };
  }
  private build(ac: AudioContext): boolean {
    const n = new AudioWorkletNode(ac, 'cassette-tape', { numberOfInputs: 0, outputChannelCount: [2] });
    this.out = new MasterOut(ac, n, this.db);
    n.port.onmessage = (e: MessageEvent<Pos>) => {
      if (e.data.song !== this.song) return;
      this.at = e.data.i;
      /* 止まっている間も通知は来る。音が出てから進める */
      if (this.on && e.data.on) this.seen = perfNow();
    };
    ac.addEventListener('statechange', () => {
      if (ac.state !== 'running' && this.on && !this.starting) this.onLost?.();
    });
    this.node = n;
    if (this.ready) {
      this.send({ song: this.song, src: this.x, chunk: CHUNK });
      for (const m of this.made) this.send(m);
    }
    this.send({ tape: this.tapeOn });
    this.send({ on: this.on });
    return true;
  }
  private send(m: Msg): void {
    this.node?.port.postMessage(m);
  }
  private ask(m: Ask): void {
    this.wk.postMessage(m);
  }

  /** 曲を掛け替えて、初めから鳴らす */
  thread(x: Stereo): void {
    this.x = x;
    this.song++;
    this.at = this.seen = 0;
    this.ready = true;
    this.loud = Float32Array.from({ length: Math.floor(this.n / ENV) }, (_, i) => {
      let v = 0;
      for (let k = i * ENV; k < (i + 1) * ENV; k += 4) v = Math.max(v, Math.abs(x[0][k]));
      return v;
    });
    this.send({ song: this.song, src: x, chunk: CHUNK });
    this.ask({ song: this.song, src: x });
    this.record(this.t);
  }
  /** テープの条件を替えて、音を作り直す */
  record(t: Tape): void {
    this.t = t;
    this.ver++;
    this.made = [];
    if (this.ready) this.ask({ song: this.song, ver: this.ver, t, at: Math.floor(this.pos) });
  }
  /** 曲の長さ [サンプル] */
  get n(): number {
    return this.x[0].length;
  }
  /** 音が進んでいるか。鳴らし始めや曲の掛け替えの直後は、まだ進まない */
  get going(): boolean {
    return this.on && this.seen > 0;
  }
  /** 鳴らしている位置 [サンプル] */
  get pos(): number {
    if (!this.on || !this.seen) return this.at;
    return mod(this.at + Math.min(COAST, (perfNow() - this.seen) / 1000) * FS, this.n);
  }
  /** 音を出せるようにする。押した操作の中で呼ぶ */
  async wake(): Promise<boolean> {
    this.starting = true;
    const ok = await this.host.ready();
    this.starting = false;
    this.idle.keep();
    return ok;
  }
  /** 鳴らし始める。鳴らせなければ偽 */
  async start(): Promise<boolean> {
    this.on = true;
    const ok = await this.wake();
    if (!ok) this.on = false;
    this.send({ on: this.on });
    return ok;
  }
  stop(): void {
    this.at = this.pos;
    this.on = false;
    this.seen = 0;
    this.send({ on: false });
  }
  suspend(): void {
    void this.host.ac?.suspend().catch(() => undefined);
  }
  /** 聴く音: 真ならテープの音、偽なら元の音 */
  hear(tape: boolean): void {
    this.tapeOn = tape;
    this.send({ tape });
  }
  volume(db: number): void {
    this.db = db;
    this.out?.vol(db);
  }

  /** 左の元の音 */
  get src(): Src {
    return looped(this.x[0]);
  }
  /** 位置 i [サンプル] の、左の元の音の大きさ */
  level(i: number): number {
    return this.loud[mod(Math.floor(i / ENV), this.loud.length)];
  }
  /** 図に出す所の、元の音・テープの磁気・読んだ音。steps を渡すと、ダビングの途中のテープも入れる */
  part(t: Tape, from: number, n: number, steps?: Part[]): Part & { x: Float32Array } {
    const { src } = this;
    return { x: Float32Array.from({ length: n }, (_, i) => src(from + i)), ...play(src, t, 0, from, n, steps) };
  }
}
