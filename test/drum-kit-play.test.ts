/** ドラムセットの音の再生: 波形ができる前の打・ビートの取り消し・計算の係の失敗・標本化周波数の違う環境 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gainOf, KitSound } from '../src/tools/drum-kit/sound';
import type { SoundId } from '../src/tools/drum-kit/syn/kit';
import type { Ask } from '../src/tools/drum-kit/syn/worker';
import { FakeAc, FakeWorker, stubAudio } from './helpers/fake-audio';

/** 鳴らし始めた時刻と、止めた時刻 */
interface Played {
  id: SoundId;
  at: number;
  stop: number | null;
}
let played: Played[] = [],
  now = 0,
  rate = 48000;
const irs: number[] = [];
/** 波形の中身の代わりに、音の番号を持たせる */
class Buf {
  id = '' as SoundId;
  readonly sampleRate: number;
  constructor(o: { sampleRate: number }) {
    this.sampleRate = o.sampleRate;
  }
  copyToChannel(x: Float32Array & { id?: SoundId }): void {
    if (x.id) this.id = x.id;
  }
}
const link = () => {
  const n = {
    gain: { value: 1, setTargetAtTime: () => undefined },
    pan: { value: 0 },
    connect: (x: unknown) => x,
    disconnect: () => undefined,
  };
  return n;
};
class Ac extends FakeAc {
  override readonly sampleRate = rate as 48000;
  constructor() {
    super();
    /* 時刻をテストから進める */
    Object.defineProperty(this, 'currentTime', { get: () => now });
  }
  createBuffer = (_: number, __: number, sampleRate: number) => new Buf({ sampleRate });
  createStereoPanner = link;
  override createGain = link;
  override createConvolver = () => ({
    ...link(),
    set buffer(b: Buf) {
      if (b.sampleRate !== rate) throw new Error('NotSupportedError');
      irs.push(b.sampleRate);
    },
  });
  createBufferSource() {
    let me: Played | undefined;
    return {
      ...link(),
      buffer: null as Buf | null,
      start(at: number) {
        me = { id: this.buffer?.id as SoundId, at, stop: null };
        played.push(me);
      },
      stop(at = now) {
        if (me) me.stop = at;
      },
    };
  }
}
class Calc extends FakeWorker {
  asks: Ask[] = [];
  override postMessage(a?: Ask): void {
    if (a) this.asks.push(a);
  }
}

let workers: Calc[] = [];
function make(): KitSound {
  const s = new KitSound(-7, () => {
    const w = new Calc();
    workers.push(w);
    return w as unknown as Worker;
  });
  s.start();
  return s;
}
const settle = async (): Promise<void> => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
};
/** 条件に合う計算を終わらせ、次々に渡される計算も続ける。何もなければ止まる */
async function finish(want: (a: Ask) => boolean): Promise<void> {
  for (let more = true; more; ) {
    more = false;
    for (const w of workers) {
      const a = w.asks.at(-1);
      if (!a || !want(a)) continue;
      w.asks.pop();
      const x = Object.assign(new Float32Array(4), { id: a.sound });
      w.onmessage?.({ data: { x, wet: 0.1 } });
      more = true;
      await settle();
    }
  }
}

beforeEach(() => {
  stubAudio();
  vi.stubGlobal('AudioContext', Ac);
  vi.stubGlobal('AudioBuffer', Buf);
  vi.stubGlobal('navigator', { hardwareConcurrency: 4 });
  vi.stubGlobal('document', new EventTarget());
  played = [];
  workers = [];
  irs.length = 0;
  now = 0;
  rate = 48000;
});
afterEach(() => vi.unstubAllGlobals());

describe('波形ができる前に叩いた打', () => {
  it('続けて叩くと、最後の 1 打だけが鳴る', async () => {
    const s = make();
    for (let i = 0; i < 5; i++) {
      now = i * 0.08;
      expect(s.hit('cr', 0.94, 0.6)).toBe(true);
    }
    s.hit('sn', 0.1, 0.6);
    now = 0.5;
    await finish(() => true);
    expect(played.map((p) => p.id).sort()).toEqual(['cr', 'sn']);
    expect(played.every((p) => p.at === 0.5)).toBe(true);
  });
  it('ビートの打は、拍に間に合えばその時刻に、遅れたら鳴らさない', async () => {
    const s = make();
    s.hit('sn', 0.1, 0.6, 1);
    s.hit('k22', 0, 0.6, 0.2);
    now = 0.4;
    await finish(() => true);
    expect(played.map(({ id, at }) => [id, at])).toEqual([['sn', 1]]);
  });
  it('ビートを止めると、予約した打も、波形を待っている打も鳴らない', async () => {
    const s = make();
    await finish((a) => a.sound === 'k22');
    await settle();
    s.hit('sn', 0.1, 0.6, 1);
    s.cut();
    await finish(() => true);
    expect(played).toEqual([]);
    s.hit('sn', 0.1, 0.6, 1);
    s.cut();
    expect(played).toHaveLength(1);
    expect(played[0].stop).toBe(0);
  });
});

describe('最初の 1 打', () => {
  it('操作の前に AudioContext を止めたまま用意し、叩いたときに動かす', async () => {
    const s = make();
    await finish(() => true);
    s.prepare();
    const { ac } = s;
    expect(ac?.state).toBe('suspended');
    expect(ac?.suspend).toHaveBeenCalledTimes(1);
    s.hit('sn', 0.1, 0.6);
    expect(s.ac).toBe(ac);
    expect(ac?.state).toBe('running');
  });
  it('用意したあとは、叩く前にページのほかの所を押しても動き出す', () => {
    const s = make();
    s.prepare();
    document.dispatchEvent(new Event('pointerup'));
    expect(s.ac?.state).toBe('running');
  });
  it('音の時計が動き出す前に続けて叩くと、最後の 1 打だけが鳴る', async () => {
    const s = make();
    await finish(() => true);
    s.hit('sn', 0.1, 0.6);
    s.hit('fl', 0.1, 0.6);
    s.hit('sn', 0.1, 0.6);
    expect(played.map((p) => [p.id, p.stop])).toEqual([
      ['sn', 0],
      ['fl', null],
      ['sn', null],
    ]);
  });
  it('リミッタが落ち着くまで待って鳴らし、次の打からは待たない', async () => {
    const s = make();
    await finish(() => true);
    s.hit('sn', 0.1, 0.6);
    now = 0.3;
    s.hit('sn', 0.1, 0.6);
    expect(played.map((p) => p.at)).toEqual([0.02, 0.3]);
  });
});

describe('強さと音量', () => {
  it('バスドラムだけは、弱い・普通の波形を 2 dB 大きくする', () => {
    for (const v of [0.2, 0.6, 0.95])
      expect(gainOf('k22', v) - gainOf('sn', v), `強さ ${v}`).toBeCloseTo(v < 0.75 ? 2 : 0);
  });
});

describe('音を出せない環境', () => {
  it('計算の係をすべて読み込めなければ、叩いたときに false を返す', async () => {
    const s = make();
    for (const w of workers) (w.onerror as unknown as (e: object) => void)({ preventDefault: () => undefined });
    await settle();
    expect(s.hit('sn', 0.1, 0.6)).toBe(false);
    expect(played).toEqual([]);
  });
  it('1 つを読み込めなくても、残りの係で計算する', async () => {
    const s = make();
    (workers[0].onerror as unknown as (e: object) => void)({ preventDefault: () => undefined });
    workers.shift();
    s.hit('fl', 0.1, 0.6);
    await finish(() => true);
    expect(played.map((p) => p.id)).toEqual(['fl']);
  });
  it('48 kHz を選べなければ、残響の応答をその標本化周波数で作る', () => {
    rate = 44100;
    const s = make();
    expect(s.hit('sn', 0.1, 0.6)).toBe(true);
    expect(irs).toEqual([44100]);
  });
});

describe('ハイハットを閉じたとき', () => {
  it('遅れて届いた「閉じる」は、その後に鳴り始めたオープンの音を消さない', async () => {
    const s = make();
    await finish(() => true);
    s.hit('ho', 0.9, 0.6, 1);
    s.hit('ho', 0.9, 0.6, 1.5);
    now = 2;
    s.damp('hat', 1.2, 0.04);
    expect(played[0].stop).not.toBeNull();
    expect(played[1].stop).toBeNull();
  });
  it('1 つの楽器の予約だけを取り消せる', async () => {
    const s = make();
    await finish(() => true);
    s.hit('ho', 0.9, 0.6, 1);
    s.hit('sn', 0.1, 0.6, 1);
    s.cut('hat');
    expect(played.map((p) => p.stop)).toEqual([0, null]);
  });
  it('取り消した楽器の予約は、波形が後からできても鳴らない', async () => {
    const s = make();
    s.hit('ho', 0.9, 0.6, 1);
    s.hit('sn', 0.1, 0.6, 1);
    s.cut('hat');
    await finish(() => true);
    expect(played.map((p) => p.id)).toEqual(['sn']);
  });
});

describe('楽器の設定を変えた波形', () => {
  it('できるまでは前の設定の波形で鳴らし、続けて変えたら古い方は false になる', async () => {
    const s = make();
    await finish(() => true);
    const tune = (dur: number) => s.retune('snare', { ten: 1, dur, wire: 1 }, 'sn', 0.1, 0.6),
      a = tune(0.5),
      b = tune(0.8);
    s.hit('sn', 0.1, 0.6);
    expect(played).toHaveLength(1);
    await finish(() => true);
    expect(await a).toBe(false);
    expect(await b).toBe(true);
  });
});
