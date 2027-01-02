import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { audioCtor, makeContext, WorkletHost } from '../../src/lib/audio/context';
import { StartGate } from '../../src/lib/music/start-gate';

/** 呼ばれた順の記録 */
let log: string[] = [];
/** sampleRate を指定されたら作れない環境にする */
let rejectRate = false;
/** addModule を失敗させる */
let failModule = false;

/** 作る・resume・addModule の順だけを記録する AudioContext の代わり */
class FakeAc {
  state: AudioContextState = 'suspended';
  readonly audioWorklet = {
    addModule: (url: string): Promise<void> => {
      log.push(`addModule(${url})`);
      return failModule ? Promise.reject(new Error('load')) : Promise.resolve();
    },
  };
  constructor(...args: unknown[]) {
    log.push(`new(${args.map((a) => JSON.stringify(a)).join(', ')})`);
    if (rejectRate && (args[0] as AudioContextOptions | undefined)?.sampleRate) throw new Error('rate');
  }
  resume(): Promise<void> {
    log.push('resume');
    this.state = 'running';
    return Promise.resolve();
  }
}

beforeEach(() => {
  log = [];
  rejectRate = false;
  failModule = false;
  vi.stubGlobal('AudioContext', FakeAc);
});
afterEach(() => {
  /* 途中で落ちても、spy と差し替えた globalThis を次のテストへ残さない */
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('AudioContext のコンストラクタ', () => {
  it('AudioContext があればそれを使う', () => {
    vi.stubGlobal('webkitAudioContext', class {});
    expect(audioCtor()).toBe(FakeAc);
  });

  it('無ければ webkitAudioContext を使う（古い Safari）', () => {
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', FakeAc);
    expect(audioCtor()).toBe(FakeAc);
  });

  it('どちらも無ければ undefined', () => {
    vi.stubGlobal('AudioContext', undefined);
    expect(audioCtor()).toBeUndefined();
  });
});

describe('AudioContext を作る', () => {
  it('指定を省くと引数なしで作る', () => {
    makeContext();
    expect(log).toEqual(['new()']);
  });

  it('sampleRate を指定しなければ、指定をそのまま渡して 1 度だけ作る', () => {
    makeContext({ latencyHint: 'interactive' });
    expect(log).toEqual(['new({"latencyHint":"interactive"})']);
  });

  it('sampleRate を指定して作れれば、そのまま使う', () => {
    makeContext({ latencyHint: 'interactive', sampleRate: 32000 });
    expect(log).toEqual(['new({"latencyHint":"interactive","sampleRate":32000})']);
  });

  it('sampleRate を指定して作れなければ、sampleRate だけを外して作り直す', () => {
    rejectRate = true;
    expect(makeContext({ latencyHint: 'interactive', sampleRate: 32000 })).toBeInstanceOf(FakeAc);
    expect(log).toEqual([
      'new({"latencyHint":"interactive","sampleRate":32000})',
      'new({"latencyHint":"interactive"})',
    ]);
  });

  it('sampleRate のほかに指定が無ければ、引数なしで作り直す', () => {
    rejectRate = true;
    makeContext({ sampleRate: 48000 });
    expect(log).toEqual(['new({"sampleRate":48000})', 'new()']);
  });

  it('AudioContext の無い環境では null', () => {
    vi.stubGlobal('AudioContext', undefined);
    expect(makeContext({ sampleRate: 48000 })).toBeNull();
  });
});

describe('ワークレットを読み込んで鳴らし始める', () => {
  const host = (o: Partial<ConstructorParameters<typeof WorkletHost>[0]> = {}) =>
    new WorkletHost({
      url: 'w.js',
      build: () => {
        log.push('build');
        return true;
      },
      ...o,
    });

  it('最初の await より前に、作って resume してから読み込む（iPhone の Safari の対策）', async () => {
    const p = host().ready();
    /* ready() が最初の await で戻った時点 */
    expect(log).toEqual(['new()', 'resume', 'addModule(w.js)']);
    expect(await p).toBe(true);
    expect(log).toEqual(['new()', 'resume', 'addModule(w.js)', 'build', 'resume']);
  });

  it('make を渡せば、その作り方で 1 度だけ作る', async () => {
    const make = vi.fn(() => makeContext({ latencyHint: 'interactive' })),
      h = host({ make });
    await h.ready();
    await h.ready();
    expect(make).toHaveBeenCalledTimes(1);
    expect(log.filter((l) => l.startsWith('new'))).toEqual(['new({"latencyHint":"interactive"})']);
  });

  it('2 度目からは読み込まず、resume だけをする', async () => {
    const h = host();
    await h.ready();
    log = [];
    const p = h.ready();
    expect(log).toEqual(['resume']);
    expect(await p).toBe(true);
    expect(log).toEqual(['resume', 'resume']);
  });

  it('読み込めて 2 度目の resume を済ませたあとに resumed を呼ぶ', async () => {
    await host({ resumed: () => log.push('resumed') }).ready();
    expect(log.at(-2)).toBe('resume');
    expect(log.at(-1)).toBe('resumed');
  });

  it('読み込めなければ false。build・2 度目の resume・resumed を呼ばない', async () => {
    failModule = true;
    const resumed = vi.fn(),
      h = host({ resumed });
    expect(await h.ready()).toBe(false);
    expect(log).toEqual(['new()', 'resume', 'addModule(w.js)']);
    expect(resumed).not.toHaveBeenCalled();
  });

  it('読み込めなかったあとに頼まれたら、読み込み直す（一時的な回線の失敗）', async () => {
    failModule = true;
    const h = host();
    expect(await h.ready()).toBe(false);
    failModule = false;
    log = [];
    expect(await h.ready()).toBe(true);
    expect(log).toEqual(['resume', 'addModule(w.js)', 'build', 'resume']);
    expect(await h.load()).toBe(true);
    expect(log.filter((l) => l.startsWith('addModule'))).toHaveLength(1);
  });

  it('load も、読み込めなかったあとに頼まれたら読み込み直す', async () => {
    failModule = true;
    const h = host();
    expect(await h.load()).toBe(false);
    failModule = false;
    expect(await h.load()).toBe(true);
    expect(log.filter((l) => l.startsWith('addModule'))).toHaveLength(2);
  });

  it('読み込みの途中で頼まれたら、同じ読み込みを待つ', async () => {
    const h = host(),
      a = h.ready(),
      b = h.ready();
    expect(await Promise.all([a, b])).toEqual([true, true]);
    expect(log.filter((l) => l.startsWith('addModule'))).toHaveLength(1);
  });

  it('build が false を返したときは、読み込み直さない', async () => {
    const build = vi.fn(() => false),
      h = host({ build });
    expect(await h.ready()).toBe(false);
    expect(await h.ready()).toBe(false);
    expect(build).toHaveBeenCalledTimes(1);
  });

  it('AudioContext を作れなければ、拒否せず false（数の上限など）', async () => {
    let n = 0;
    const make = vi.fn(() => {
        if (n++ === 0) throw new Error('limit');
        return makeContext();
      }),
      h = host({ make });
    await expect(h.ready()).resolves.toBe(false);
    expect(h.ac).toBeNull();
    expect(log).toEqual([]);
    /* 作れなかったことは覚えない。次に頼まれたときに作り直す */
    await expect(h.ready()).resolves.toBe(true);
    expect(make).toHaveBeenCalledTimes(2);
  });

  it('load も、AudioContext を作れなければ拒否せず false', async () => {
    vi.stubGlobal(
      'AudioContext',
      class {
        constructor() {
          throw new Error('limit');
        }
      },
    );
    await expect(host().load()).resolves.toBe(false);
    await expect(host().ready()).resolves.toBe(false);
  });

  it('読み込みを始めたあとに、別の AudioContext へ替えようとしたら拒む', async () => {
    const h = host(),
      p = h.ready(),
      first = h.ac;
    expect(() => {
      h.ac = new FakeAc() as unknown as AudioContext;
    }).toThrow();
    expect(h.ac).toBe(first);
    /* 同じものを入れ直すのは構わない */
    expect(() => {
      h.ac = first;
    }).not.toThrow();
    expect(await p).toBe(true);
    expect(log.filter((l) => l.startsWith('addModule'))).toHaveLength(1);
  });

  it('読み込めなかったあとは、別の AudioContext へ替えられる', async () => {
    failModule = true;
    const h = host();
    expect(await h.ready()).toBe(false);
    const other = new FakeAc() as unknown as AudioContext;
    h.ac = other;
    failModule = false;
    expect(await h.ready()).toBe(true);
    expect(h.ac).toBe(other);
  });

  it('build が false を返すか投げたら、読み込めなかったものとする', async () => {
    expect(await host({ build: () => false }).ready()).toBe(false);
    expect(
      await host({
        build: () => {
          throw new Error('node');
        },
      }).ready(),
    ).toBe(false);
  });

  it('AudioContext の無い環境では false', async () => {
    vi.stubGlobal('AudioContext', undefined);
    expect(await host().ready()).toBe(false);
    expect(await host().load()).toBe(false);
  });

  /** audioWorklet の無い AudioContext（安全でない文脈の http・古いブラウザ） */
  const noWorklet = (): AudioContext => {
    const ac = new FakeAc();
    Reflect.deleteProperty(ac, 'audioWorklet');
    return ac as unknown as AudioContext;
  };

  it('AudioWorklet の無い環境では、何度呼んでも拒否せず false', async () => {
    const build = vi.fn(() => true),
      resumed = vi.fn(),
      h = host({ make: noWorklet, build, resumed });
    await expect(h.ready()).resolves.toBe(false);
    await expect(h.ready()).resolves.toBe(false);
    await expect(h.load()).resolves.toBe(false);
    await expect(h.load()).resolves.toBe(false);
    expect(build).not.toHaveBeenCalled();
    expect(resumed).not.toHaveBeenCalled();
  });

  it('AudioWorklet が無くて読み込めなかったあとは、別の AudioContext へ替えられる', async () => {
    const h = host({ make: noWorklet });
    await expect(h.load()).resolves.toBe(false);
    h.ac = new FakeAc() as unknown as AudioContext;
    await expect(h.ready()).resolves.toBe(true);
  });

  it('入れておいた AudioContext に相乗りし、作らない', async () => {
    const make = vi.fn(() => null),
      h = host({ make }),
      ac = new FakeAc() as unknown as AudioContext;
    h.ac = ac;
    log = [];
    expect(await h.ready()).toBe(true);
    expect(make).not.toHaveBeenCalled();
    expect(log).toEqual(['resume', 'addModule(w.js)', 'build', 'resume']);
  });

  it('動いていなければ wake で、指を離したときにもう一度 resume する', async () => {
    vi.stubGlobal('document', new EventTarget());
    const h = host({ wake: true });
    /* 最初の resume で動かなかった（指で押したとき）ことにする */
    vi.spyOn(FakeAc.prototype, 'resume').mockImplementation(function (this: FakeAc) {
      log.push('resume');
      return Promise.resolve();
    });
    expect(await h.ready()).toBe(false);
    log = [];
    document.dispatchEvent(new Event('pointerup'));
    expect(log).toEqual(['resume']);
  });

  it('load は作って読み込むだけで、resume しない', async () => {
    const h = host();
    expect(await h.load()).toBe(true);
    expect(await h.load()).toBe(true);
    expect(log).toEqual(['new()', 'addModule(w.js)', 'build']);
  });
});

describe('音の再開を待つ間の押し直し', () => {
  /** resume の完了を手で決める AudioContext（指で押したときの Safari のように、押した操作の外では動かない） */
  const pending: Array<() => void> = [];
  class HeldAc extends FakeAc {
    override resume(): Promise<void> {
      log.push('resume');
      /* 動いたあとの resume はすぐ済む */
      if (this.state === 'running') return Promise.resolve();
      return new Promise((done) => {
        pending.push(() => {
          this.state = 'running';
          done();
        });
      });
    }
  }
  /** 保留の resume を全部済ませる（ready() は resume を 2 度待つので、済ませるたびに次の保留が出る。数周まわす） */
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      for (const f of pending.splice(0)) f();
      await new Promise((r) => setTimeout(r, 0));
    }
  };
  const held = (wake: boolean) => new WorkletHost({ url: 'w.js', wake, build: () => true });
  /** 押す操作。pointerup は指を離したとき、click はマウスとキー */
  const press = (type = 'click') => document.dispatchEvent(new Event(type));
  /** もう一度押すと中止する、準備待ちの仕組みを使うページ（piano・violin など）の押し方 */
  const gated = (h: WorkletHost, gate: StartGate) => gate.start(async (live) => (await h.ready()) && live());

  beforeEach(() => {
    pending.length = 0;
    vi.stubGlobal('AudioContext', HeldAc);
    vi.stubGlobal('document', new EventTarget());
  });

  for (const wake of [true, false]) {
    it(`押し直しは取りやめのまま、その操作の中で resume する（wake: ${wake}）`, async () => {
      const h = held(wake),
        gate = new StartGate(),
        first = gated(h, gate);
      /* 1 回目: 指で押して動かなかった。離したときの resume も保留 */
      press('pointerup');
      log = [];
      /* 2 回目: もう一度押すと中止になるだけ */
      press('pointerup');
      const second = gated(h, gate);
      expect(await second).toBeUndefined();
      expect(log).toEqual(['resume']);
      await settle();
      expect(await first).toBeUndefined();
      expect(h.ac?.state).toBe('running');
      /* 3 回目: 準備はもう済んでいて、すぐ始まる */
      log = [];
      const third = gated(h, gate);
      expect(log).toEqual(['resume']);
      expect(await third).toBe(true);
    });
  }

  it('準備が済んだあとは、操作で resume しない', async () => {
    const h = held(false),
      p = h.ready();
    await settle();
    expect(await p).toBe(true);
    log = [];
    press();
    press('pointerup');
    press('keydown');
    expect(log).toEqual([]);
  });

  it('準備を待つ間だけ、操作のたびに resume する。済んだら受け口を外す', async () => {
    const h = held(false),
      p = h.ready();
    press();
    press();
    expect(log.filter((l) => l === 'resume')).toHaveLength(3);
    await settle();
    await p;
    log = [];
    press();
    expect(log).toEqual([]);
  });
});

describe('ワークレットのファイルの先読み（prefetch）', () => {
  it('AudioContext を作らずにファイルだけを読み、失敗しても ready() は読み込み直す', async () => {
    const get = vi.fn(() => Promise.reject(new Error('net')));
    vi.stubGlobal('fetch', get);
    const h = new WorkletHost({ url: 'w.js', build: () => true });
    h.prefetch();
    await Promise.resolve();
    expect(get).toHaveBeenCalledExactlyOnceWith('w.js');
    expect(log).toEqual([]);
    expect(await h.ready()).toBe(true);
    h.prefetch();
    expect(get).toHaveBeenCalledTimes(1);
  });
});
