/**
 * リズムマシンの音の出口: 押した操作の中で AudioContext を作って動かし、楽器の一式（synth.ts の Kit）を用意する。
 * 止まっている間の試聴もここで鳴らす。ブラウザや OS が AudioContext を止めたら onLost を呼ぶ（lib/music/auto-pause.ts）
 */
import { makeContext } from '@lib/audio/context';
import { wakeOnRelease } from '@lib/audio/gesture';
import type { Hit } from './song';
import { Kit } from './synth';

export class RmAudio {
  /** AudioContext が止まったとき */
  onLost: (() => void) | null = null;
  private ac: AudioContext | null = null;
  private k: Kit | null = null;
  private db: number;
  /** 試聴で鳴らした開いたハイハット（次の試聴のハイハットで止める） */
  private hat: unknown = null;

  constructor(db: number) {
    this.db = db;
  }

  /** 楽器の一式（ready が true を返したあとに使う） */
  get kit(): Kit {
    return this.k as Kit;
  }

  /** AudioContext の時刻 [s]（作る前は 0） */
  now(): number {
    return this.ac?.currentTime ?? 0;
  }

  /** AudioContext を作って動かす（押した操作の中で呼ぶ）。鳴らせなかったら false */
  async ready(): Promise<boolean> {
    try {
      if (!this.ac) {
        const ac = makeContext({ latencyHint: 'interactive' });
        if (!ac) return false;
        this.ac = ac;
        this.k = new Kit(ac, this.db);
        ac.addEventListener('statechange', () => {
          if (ac.state !== 'running') this.onLost?.();
        });
      }
      const ac = this.ac;
      if (ac.state !== 'running') {
        /* 押した操作の外で呼ばれて動かせなければ、次に指を離したときに動かす */
        wakeOnRelease(ac);
        await ac.resume();
      }
      return ac.state === 'running';
    } catch {
      return false;
    }
  }

  suspend(): void {
    void this.ac?.suspend();
  }

  /** 音量 [dB]。消音は -Infinity */
  vol(db: number): void {
    this.db = db;
    this.k?.out.vol(db);
  }

  /** 楽器を 1 つ鳴らす（試聴） */
  async preview(hit: Hit): Promise<boolean> {
    const ok = await this.ready();
    if (ok) this.hat = this.kit.emit([hit], this.now() + 0.004, this.hat).hat;
    return ok;
  }
}
