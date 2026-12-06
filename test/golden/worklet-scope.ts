/**
 * AudioWorklet を Node で動かす土台。AudioWorkletGlobalScope の名前（registerProcessor・sampleRate・
 * currentFrame・currentTime・AudioWorkletProcessor）を globalThis に置き、ワークレットのモジュールを読み込むと
 * 登録された処理のクラスを名前で引ける。
 *
 * メッセージは同期で届ける（ブラウザでは非同期だが、届く順は同じ）。process は 128 標本ずつ呼び、
 * 呼ぶたびに currentFrame を進める。主スレッドからの予約は、届ける標本の番号を決めて run() に渡す
 */

/** MessagePort の代わり。送ったものは sent に残す */
export class FakePort {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  readonly sent: unknown[] = [];
  postMessage(m: unknown): void {
    this.sent.push(m);
  }
  start(): void {}
  close(): void {}
}

interface Proc {
  readonly port: FakePort;
  process(inputs: Float32Array[][], outputs: Float32Array[][], params: Record<string, Float32Array>): boolean;
}
type ProcCtor = new () => Proc;

/** 今動かしている処理の時計 */
const clock = { fs: 48000, frame: 0 };
const registry = new Map<string, ProcCtor>();

const g = globalThis as Record<string, unknown>;
Object.defineProperty(g, 'sampleRate', { configurable: true, get: () => clock.fs });
Object.defineProperty(g, 'currentFrame', { configurable: true, get: () => clock.frame });
Object.defineProperty(g, 'currentTime', { configurable: true, get: () => clock.frame / clock.fs });
g.AudioWorkletProcessor = class {
  readonly port = new FakePort();
};
g.registerProcessor = (name: string, ctor: ProcCtor) => {
  registry.set(name, ctor);
};

/** 時刻 at [s] を、処理の標本の番号に直す（ワークレットと同じ丸め） */
export const frameOf = (at: number, fs: number): number => Math.round(at * fs);

/** 登録されたワークレットの処理 1 つ。作ったときの sampleRate で動く */
export class Worklet {
  readonly proc: Proc;
  /** 次の process の最初の標本の番号 */
  frame = 0;
  constructor(
    name: string,
    readonly fs: number,
  ) {
    const C = registry.get(name);
    if (!C) throw new Error(`${name} は登録されていません（ワークレットのモジュールを先に読み込む）`);
    clock.fs = fs;
    clock.frame = 0;
    this.proc = new C();
  }

  /** 主スレッドからのメッセージを届ける */
  send(m: unknown): void {
    clock.fs = this.fs;
    clock.frame = this.frame;
    this.proc.port.onmessage?.({ data: m });
  }

  /** 処理が主スレッドへ送ったもの */
  get sent(): unknown[] {
    return this.proc.port.sent;
  }

  /**
   * n 標本ぶん動かして、チャンネルごとの出力を返す。before(frame) は各 process の前に呼ぶ
   * （その時点で届けるメッセージを send する）
   */
  run(n: number, channels = 2, before?: (frame: number) => void): Float32Array[] {
    const out = Array.from({ length: channels }, () => new Float32Array(n)),
      blk = Array.from({ length: channels }, () => new Float32Array(128));
    for (let i = 0; i < n; i += 128) {
      before?.(this.frame);
      for (const b of blk) b.fill(0);
      clock.fs = this.fs;
      clock.frame = this.frame;
      this.proc.process([], [blk], {});
      const m = Math.min(128, n - i);
      for (let c = 0; c < channels; c++) out[c].set(blk[c].subarray(0, m), i);
      this.frame += 128;
    }
    return out;
  }
}
