import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MapAudio } from '../../src/tools/bifurcation/audio';
import { NoiseAudio } from '../../src/tools/noise/audio';
import { PzAudio } from '../../src/tools/pole-zero/audio';

/** 呼ばれた順の記録 */
let log: string[] = [];

/** どんな名前のメンバーも持ち、つなぐと相手を返すノードの代わり */
function node(): unknown {
  return new Proxy(() => undefined, {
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
  suspend(): Promise<void> {
    return Promise.resolve();
  }
  createGain = node;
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
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/**
 * iPhone の Safari は、押した操作の中で最初の await より前に resume しないと音を出さない。
 * 読み込みの待ちに入る時点で、作って resume するところまで済んでいる（addModule より前に resume する）
 */
describe('鳴らし始めるときの順（iPhone の Safari の対策）', () => {
  const cases: [string, () => Promise<boolean>][] = [
    ['ノイズ', () => new NoiseAudio().setPlay(true)],
    ['分岐図', () => new MapAudio().set(true)],
    ['極と零点', () => new PzAudio().play(true)],
  ];
  for (const [name, start] of cases)
    it(`${name}: 最初の await で戻った時点で、作って resume してから読み込んでいる`, async () => {
      const p = start();
      expect(log).toEqual(['new', 'resume', 'addModule']);
      expect(await p).toBe(true);
      expect(log).toEqual(['new', 'resume', 'addModule', 'resume']);
    });
});
