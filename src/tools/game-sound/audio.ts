import { makeContext, WorkletHost } from '@lib/audio/context';
import { IdleSuspend } from '@lib/audio/idle-suspend';
import { MasterOut } from '@lib/audio/master-out';
import { FPS } from './chip';
import { makeTables } from './synth';
import type { Msg } from './worklet';
import url from './worklet.ts?worker&url';

/** 既定の音量で、サイトのほかの音と同じ大きさになるように持ち上げる [dB] */
const LIFT = 4;
export class ChipAudio {
  private node: AudioWorkletNode | null = null;
  /** 4 つの音を別々に見る所 */
  taps: AnalyserNode[] = [];
  private out: MasterOut | null = null;
  private user = 0;
  private song = 0;
  private playing = false;
  private wait: Msg[] = [];
  private readonly host = new WorkletHost({
    url,
    wake: true,
    make: () => makeContext({ latencyHint: 'interactive' }),
    build: (ac) => {
      const n = new AudioWorkletNode(ac, 'game-sound', {
        numberOfInputs: 0,
        numberOfOutputs: 5,
        outputChannelCount: [1, 1, 1, 1, 1],
      });
      n.port.onmessage = (e: MessageEvent<[number, number]>) => this.onPos(e.data[0], e.data[1] === 1);
      n.port.postMessage({ type: 'tab', tab: makeTables() } satisfies Msg);
      this.taps = [1, 2, 3, 4].map((k) => {
        const t = ac.createAnalyser();
        /* 三角波の 36 ミリ秒と、左端をそろえるための余りが入る長さ */
        t.fftSize = 2 ** Math.ceil(Math.log2(ac.sampleRate * 0.08));
        n.connect(t, k);
        return t;
      });
      this.out = new MasterOut(ac, n, this.db);
      for (const m of this.wait) n.port.postMessage(m);
      this.wait = [];
      this.node = n;
      return true;
    },
  });
  private readonly idle = new IdleSuspend({ ac: () => this.host.ac, busy: () => this.playing });
  /** onPos は音源の位置 [コマ] と、鳴っているか */
  constructor(private readonly onPos: (f: number, on: boolean) => void) {}
  private get db(): number {
    return this.user + this.song + LIFT;
  }
  ready(): Promise<boolean> {
    return this.host.ready();
  }
  get rate(): number {
    return this.host.ac?.sampleRate ?? 48000;
  }
  /** 音源が書き出してから耳に届くまでのコマ数（等速） */
  get late(): number {
    const ac = this.host.ac;
    return ac ? ((ac.baseLatency || 0) + (ac.outputLatency || 0)) * FPS : 0;
  }
  post(m: Msg): void {
    if (m.type === 'play') {
      this.playing = m.on;
      this.idle.keep();
    }
    if (this.node) this.node.port.postMessage(m);
    else {
      this.wait = this.wait.filter((w) => w.type !== m.type);
      this.wait.push(m);
    }
  }
  /** 利用者の音量と、曲ごとの補正 [dB] */
  vol(user: number, song: number): void {
    this.user = user;
    this.song = song;
    this.out?.vol(this.db);
  }
}
