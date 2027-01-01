import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** 作った AudioContext の数 */
let made = 0;

/** どんな名前のメンバーも持ち、つなぐと相手を返すノードの代わり。数に直すと 0 */
function node(): unknown {
  return new Proxy(() => undefined, {
    get: (_, k) => {
      if (k === 'connect') return (n: unknown) => n;
      if (k === Symbol.toPrimitive) return () => 0;
      return k === 'then' ? undefined : node();
    },
    set: () => true,
    apply: () => node(),
  });
}

/** ページが呼ぶ create 系のメソッド */
const CREATE = [
  'createGain',
  'createOscillator',
  'createBuffer',
  'createBufferSource',
  'createBiquadFilter',
  'createDynamicsCompressor',
  'createConstantSource',
  'createConvolver',
  'createStereoPanner',
  'createAnalyser',
];

/** create 系のメソッドがどれもノードを返す AudioContext の代わり */
class FakeAc {
  state: AudioContextState = 'running';
  sampleRate = 48000;
  currentTime = 0;
  readonly destination = node();
  constructor() {
    made++;
    for (const k of CREATE) (this as unknown as Record<string, unknown>)[k] = () => node();
  }
  resume(): Promise<void> {
    return Promise.resolve();
  }
  suspend(): Promise<void> {
    return Promise.resolve();
  }
  decodeAudioData(): Promise<unknown> {
    return Promise.resolve(node());
  }
}

/** 環境: AudioContext だけ・webkitAudioContext だけ・どちらも無い */
const ENVS = {
  AudioContext: () => {
    vi.stubGlobal('AudioContext', FakeAc);
    vi.stubGlobal('webkitAudioContext', undefined);
  },
  webkitAudioContext: () => {
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', FakeAc);
  },
  none: () => {
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', undefined);
  },
} as const;

beforeEach(() => {
  made = 0;
  vi.resetModules();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/** AudioContext が作れる環境では作ったこと、作れない環境では何も作らず止まらないことを確かめる */
describe.each(Object.entries(ENVS))('%s の環境', (name, env) => {
  const sound = name !== 'none';
  const expectMade = () => expect(made).toBe(sound ? 1 : 0);
  beforeEach(env);

  it('ステートマシン: 音を鳴らそうとしても止まらない', async () => {
    const { sfx, unlockSound, setSound } = await import('../../src/tools/state-machine/audio');
    setSound(true);
    unlockSound();
    expect(() => {
      sfx.coin();
      sfx.shutter();
      sfx.humOn(1, 1);
      sfx.humOff();
    }).not.toThrow();
    expectMade();
  });

  it('カウンタ: 段を鳴らしても止まらない', async () => {
    const { StageAudio } = await import('../../src/tools/counter/audio');
    const a = new StageAudio();
    expect(() => {
      expect(a.toggle(3)).toBe(true);
      a.setVol(-6);
      a.sync(0, 1, 1);
      a.suspend();
    }).not.toThrow();
    expectMade();
  });

  it('残響: 応答を入れて鳴らしても止まらない', async () => {
    const { RoomAudio } = await import('../../src/tools/reverb/audio');
    const a = new RoomAudio();
    expect(a.open()).toBe(48000);
    expect(() => {
      a.setIR([new Float32Array(100)]);
      a.play(new Float32Array(100), 'room', 0);
      a.stop();
      a.suspend();
    }).not.toThrow();
    const dec = a.decode(new ArrayBuffer(8));
    if (sound) await expect(dec).resolves.toBeInstanceOf(Float32Array);
    else await expect(dec).rejects.toThrow();
    expectMade();
  });

  it('雷鳴: 光らせても止まらず、時計は進む', async () => {
    const { ThunderAudio } = await import('../../src/tools/thunder/audio');
    const a = new ThunderAudio();
    expect(a.open()).toBe(48000);
    let flash = 0;
    expect(() => {
      flash = a.play(new Float32Array(100), new Float32Array(100), 48000, 1, 1);
      a.gain(0.5);
      a.stop();
      a.suspend();
    }).not.toThrow();
    expect(flash).toBeGreaterThan(0);
    /* 音が無くても、光ってからの時間は進む */
    if (!sound) expect(a.now()).toBeGreaterThan(0);
    expectMade();
  });

  it('z 変換: 音を鳴らしても止まらない', async () => {
    const { AU } = await import('../../src/tools/z-transform/fig');
    const x = new Float32Array(800);
    expect(() => {
      AU.play(x, { loop: true });
      AU.osc(440);
      AU.elapsed();
      AU.stop();
    }).not.toThrow();
    expectMade();
  });

  it.skipIf(sound)('z 変換: 鳴らせないときは、押した状態のあとで onstop を呼んで戻す', async () => {
    const { AU } = await import('../../src/tools/z-transform/fig');
    const onstop = vi.fn();
    AU.play(new Float32Array(800), { onstop });
    AU.osc(440, { onstop });
    /* 呼び出しの直後はまだ呼ばず、呼んだ側が押した状態にしたあとで呼ぶ */
    expect(onstop).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(onstop).toHaveBeenCalledTimes(2);
  });
});
