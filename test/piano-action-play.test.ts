/** ピアノのアクションの鍵盤の演奏: 打ち切った鍵・ペダル・音の準備を待つ打弦で、音とダンパーが残らない */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KEY_LO } from '../src/lib/acoustics/piano/strings';
import { setPerfSource } from '../src/lib/num/clock';
import { base } from './piano-action-live-helpers';

const { page, log, gate } = await vi.hoisted(async () => {
  const { fakeDom } = await import('./helpers/fake-page');
  return {
    page: fakeDom(),
    /** PianoAudio への呼び出し */
    log: [] as string[],
    /** 音の準備。hold の間は待たせる */
    gate: { hold: false, open: [] as (() => void)[] },
  };
});
vi.mock('../src/lib/ui/dom', async (original) => ({ ...(await original<object>()), ...page }));
vi.mock('../src/lib/ui/param', () => ({ ParamGroup: class {} }));
vi.mock('../src/lib/acoustics/piano/audio', () => ({
  PianoAudio: class {
    setSpec() {}
    setRoom() {}
    vol() {}
    ready() {
      return gate.hold ? new Promise<boolean>((r) => gate.open.push(() => r(true))) : Promise.resolve(true);
    }
    strike(key: number, _v: number, _soft: boolean, _thump: number, free: Uint8Array) {
      log.push(`strike ${key} free ${free.reduce((a, b) => a + b, 0)}`);
      return Promise.resolve();
    }
    release(key: number) {
      log.push(`release ${key}`);
    }
    pedal(on: boolean) {
      log.push(`pedal ${on}`);
    }
    stop() {
      log.push('stop');
    }
  },
}));
/** ボタンの代わり。id ごとに、外から押せる */
const buttons = new Map<unknown, { on: boolean; press: (on: boolean) => void }>();
vi.mock('../src/lib/ui/toggle', () => ({
  Toggle: class {
    on = false;
    constructor(el: unknown, o: { onChange?: (on: boolean) => void }) {
      buttons.set(el, {
        on: false,
        press: (on) => {
          this.on = on;
          o.onChange?.(on);
        },
      });
    }
  },
}));
const { Play } = await import('../src/tools/piano-action/play');
const { Sound } = await import('../src/tools/piano-action/sound');
type View = import('../src/tools/piano-action/view').View;

function setup() {
  const state = { move: new Map(), force: null, lift: (_: number) => 0, ped: null },
    view = { state, ring: () => undefined, hush: () => undefined } as unknown as View,
    sound = new Sound(),
    none = () => undefined,
    play = new Play(view, sound, { base: () => base, touch: () => 'forte', request: none, keys: none, ended: none });
  return {
    sound,
    play,
    state,
    pedal: (id: string, on: boolean) => buttons.get(page.$(id))?.press(on),
    /** t [s] 進める */
    run: (t: number) => {
      for (let i = 0; i < t / 0.01; i++) {
        vi.setSystemTime(Date.now() + 10);
        play.stepPedals(0.01);
        play.step(0.01, 0);
      }
    },
  };
}
const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};
beforeEach(() => {
  log.length = 0;
  gate.hold = false;
  gate.open.length = 0;
  vi.useFakeTimers();
  /* 音の準備を待つ長さを、偽のタイマーの時計で測る */
  setPerfSource(() => performance.now());
});
afterEach(() => {
  vi.useRealTimers();
  setPerfSource(null);
});

describe('打ち切った鍵', () => {
  it('5 つ目の鍵を押して計算をやめた鍵は、ダンパーが下りた扱いになる', async () => {
    const { play, run } = setup();
    for (const n of [10, 20, 30, 40]) play.press(n);
    run(0.3);
    await flush();
    play.press(50);
    run(0.3);
    await flush();
    expect(log).toContain(`release ${10 + KEY_LO}`);
    /* 50 を打ったときに上がっているのは、20・30・40 と 50 */
    expect(log.filter((l) => l.startsWith('strike')).at(-1)).toBe(`strike ${50 + KEY_LO} free 4`);
  });
  it('ソステヌートで止めた鍵は、計算をやめても音を止めない。ペダルを離すと止まる', async () => {
    const { play, run, pedal } = setup();
    play.press(10);
    run(0.3);
    await flush();
    pedal('#ped-o', true);
    run(0.2);
    play.stop();
    await flush();
    expect(log).not.toContain(`release ${10 + KEY_LO}`);
    pedal('#ped-o', false);
    run(0.3);
    expect(log).toContain(`release ${10 + KEY_LO}`);
  });
});

describe('ペダル', () => {
  it('段階で見る間は離した扱いにし、鍵盤に戻すと踏み直す', () => {
    const { play, run, pedal, state } = setup();
    pedal('#ped-d', true);
    run(0.3);
    expect(state.lift(0)).toBeCloseTo(5, 6);
    play.hushAll();
    play.setIdle(true);
    run(0.3);
    expect(state.lift(0)).toBe(0);
    play.setIdle(false);
    run(0.3);
    expect(state.lift(0)).toBeCloseTo(5, 6);
  });
  it('音の準備の前に踏んでいても、打つ前に音へ伝わる', async () => {
    const { play, run, pedal } = setup();
    pedal('#ped-d', true);
    play.press(10);
    run(0.3);
    await flush();
    const i = log.findIndex((l) => l.startsWith('strike'));
    expect(i).toBeGreaterThan(0);
    expect(log[i - 1]).toBe('pedal true');
  });
});

describe('音の準備を待つ打弦', () => {
  const strike = { t: 0, v: 2, blocked: false };
  const free = () => new Uint8Array(88);
  it('待つ間に鍵を離したら、同じ長さだけ鳴らして止める', async () => {
    gate.hold = true;
    const sound = new Sound();
    sound.strike(strike, 60, free(), false);
    await vi.advanceTimersByTimeAsync(120);
    sound.release(60);
    await vi.advanceTimersByTimeAsync(200);
    expect(log).toEqual([]);
    for (const f of gate.open) f();
    await vi.advanceTimersByTimeAsync(100);
    expect(log).toEqual(['pedal false', 'strike 60 free 0']);
    await vi.advanceTimersByTimeAsync(50);
    expect(log.at(-1)).toBe('release 60');
  });
  it('待つ間に打ち切ったら鳴らさない', async () => {
    gate.hold = true;
    const sound = new Sound();
    sound.strike(strike, 60, free(), false);
    sound.cancel();
    for (const f of gate.open) f();
    await vi.advanceTimersByTimeAsync(100);
    expect(log).toEqual([]);
  });
});
