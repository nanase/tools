/*
 * 楽器の音の出口（AudioContext → AudioWorkletNode、計算の Worker）を、DOM と Web Audio のない環境で動かす代わり。
 * stubAudio() で差し替え、片付けは vi.unstubAllGlobals() で行う
 */
import { vi } from 'vitest';

/** どんな名前のメンバーも持ち、つなぐと相手を返すノードの代わり */
function node(): unknown {
  return new Proxy(() => undefined, {
    get: (_, k) => (k === 'connect' ? (n: unknown) => n : k === 'then' ? undefined : node()),
    set: () => true,
    apply: () => undefined,
  });
}

/** resume ですぐ動き、suspend の呼ばれた回数を数える AudioContext の代わり */
export class FakeAc extends EventTarget {
  state: AudioContextState = 'suspended';
  readonly sampleRate: number = 48000;
  readonly currentTime = 0;
  readonly destination = node();
  readonly audioWorklet = { addModule: () => Promise.resolve() };
  readonly suspend = vi.fn(() => {
    this.state = 'suspended';
    return Promise.resolve();
  });
  resume(): Promise<void> {
    this.state = 'running';
    return Promise.resolve();
  }
  /** 操作や OS が、ready() を通さずに動かし直したことにする */
  wake(): void {
    this.state = 'running';
    this.dispatchEvent(new Event('statechange'));
  }
  createGain = node;
  createDynamicsCompressor = node;
  createConstantSource = node;
  createConvolver = node;
  createAnalyser = node;
}

/** ノードを 1 つ作るだけの AudioWorkletNode の代わり */
class FakeWorkletNode {
  readonly port: { postMessage: () => void; onmessage?: (e: { data: unknown }) => void } = {
    postMessage: () => undefined,
  };
  connect(n: unknown): unknown {
    return n;
  }
}

/** 送られたものを捨てる Worker の代わり。メッセージはテストから onmessage へ渡す（渡さなければ、まだ届いていないことになる） */
export class FakeWorker {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  postMessage(): void {}
  terminate(): void {}
}

/** 代わりを置く。返すのは、その後に作られた AudioContext・Worker・AudioWorkletNode（作った順） */
export function stubAudio(): { acs: FakeAc[]; workers: FakeWorker[]; nodes: FakeWorkletNode[] } {
  const acs: FakeAc[] = [],
    workers: FakeWorker[] = [],
    nodes: FakeWorkletNode[] = [];
  vi.stubGlobal(
    'AudioContext',
    class extends FakeAc {
      constructor() {
        super();
        acs.push(this);
      }
    },
  );
  vi.stubGlobal(
    'Worker',
    class extends FakeWorker {
      constructor() {
        super();
        workers.push(this);
      }
    },
  );
  vi.stubGlobal(
    'AudioWorkletNode',
    class extends FakeWorkletNode {
      constructor() {
        super();
        nodes.push(this);
      }
    },
  );
  vi.stubGlobal(
    'MessageChannel',
    class {
      readonly port1 = {};
      readonly port2 = {};
    },
  );
  return { acs, workers, nodes };
}
