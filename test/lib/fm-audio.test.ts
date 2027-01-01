import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SynthAudio } from '../../src/lib/acoustics/fm/audio';

/** 呼ばれた順の記録 */
let log: string[] = [];

/** どんな名前のメンバーも持ち、つなぐと相手を返すノードの代わり */
function node(): unknown {
  const fn = () => undefined;
  return new Proxy(fn, {
    get: (_, k) => (k === 'connect' ? (n: unknown) => n : k === 'then' ? undefined : node()),
    set: () => true,
    apply: () => undefined,
  });
}

/** 作る・resume・addModule の順を記録する AudioContext の代わり */
class FakeAc {
  state: AudioContextState = 'suspended';
  readonly destination = node();
  readonly audioWorklet = {
    addModule: (): Promise<void> => {
      log.push('addModule');
      return Promise.resolve();
    },
  };
  constructor() {
    log.push('new');
  }
  resume(): Promise<void> {
    log.push('resume');
    this.state = 'running';
    return Promise.resolve();
  }
  addEventListener(): void {}
  createGain = node;
  createDynamicsCompressor = node;
  createConstantSource = node;
  createAnalyser = node;
}

/** ノードを 1 つ作るだけの AudioWorkletNode の代わり */
class FakeWorkletNode {
  readonly port = { postMessage: () => undefined };
  connect(n: unknown): unknown {
    return n;
  }
}

beforeEach(() => {
  log = [];
  vi.stubGlobal('AudioContext', FakeAc);
  vi.stubGlobal('AudioWorkletNode', FakeWorkletNode);
  vi.stubGlobal('document', new EventTarget());
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('FM シンセサイザの音（相乗りのとき）', () => {
  it('host の AudioContext は動かさず、止まっていても待ち受けを置かない（動かすのも止めるのも host の役目）', async () => {
    const hostAc = new FakeAc();
    /* resume しても動かない（指で押したとき）ことにする */
    hostAc.resume = () => {
      log.push('resume');
      return Promise.resolve();
    };
    log = [];
    const listeners: string[] = [];
    vi.spyOn(document, 'addEventListener').mockImplementation((t: string) => void listeners.push(t));
    const s = new SynthAudio({
      ready: () => {
        log.push('host.ready');
        return Promise.resolve(hostAc as unknown as AudioContext);
      },
      out: () => null,
    });
    await s.ready();
    expect(listeners).toEqual([]);
    expect(log).toEqual(['host.ready', 'addModule']);
  });

  it('host が動かしていれば true、動いていなければ false', async () => {
    const run = new FakeAc();
    run.state = 'running';
    const on = new SynthAudio({ ready: () => Promise.resolve(run as unknown as AudioContext), out: () => null });
    expect(await on.ready()).toBe(true);
    const off = new SynthAudio({
      ready: () => Promise.resolve(new FakeAc() as unknown as AudioContext),
      out: () => null,
    });
    expect(await off.ready()).toBe(false);
    expect(log.filter((l) => l === 'resume')).toEqual([]);
  });

  it('host が AudioContext を返さなければ false', async () => {
    const s = new SynthAudio({ ready: () => Promise.resolve(null), out: () => null });
    expect(await s.ready()).toBe(false);
    expect(log).toEqual([]);
  });
});

describe('FM シンセサイザの音（単独のとき）', () => {
  it('最初の await より前に作って resume し、そのあとにワークレットを読み込む', async () => {
    const s = new SynthAudio();
    const p = s.ready();
    expect(log).toEqual(['new', 'resume', 'addModule']);
    expect(await p).toBe(true);
  });
});
