import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keySteps } from '../src/lib/radio/keys';
import { LATENCY, type LinkParams } from '../src/tools/fm-radio/link';
import type { Snap } from '../src/tools/fm-radio/measure';
import { Moves } from '../src/tools/fm-radio/moves';
import { Player } from '../src/tools/fm-radio/player';
import { SCENES } from '../src/tools/fm-radio/scenes';
import { Sim } from '../src/tools/fm-radio/sim';
import { BLOCK } from '../src/tools/fm-radio/tx';
import type { LinkMsg } from '../src/tools/fm-radio/worklet';

/* FM ラジオの再生（src/tools/fm-radio/player.ts・worklet.ts）と、塔と人の動き（moves.ts） */

/** 鳴らした音源を記録する <audio> の代わり */
class FakeAudio extends EventTarget {
  static all: FakeAudio[] = [];
  preload = '';
  loop = false;
  paused = true;
  currentTime = 0;
  duration = Number.NaN;
  readyState = 0;
  /** play を呼んだときの音源 */
  readonly played: string[] = [];
  private url = '';
  constructor() {
    super();
    FakeAudio.all.push(this);
  }
  get src(): string {
    return this.url;
  }
  set src(v: string) {
    this.url = v;
    this.readyState = 0;
    this.currentTime = 0;
  }
  removeAttribute(): void {
    this.src = '';
  }
  load(): void {
    this.paused = true;
  }
  pause(): void {
    this.paused = true;
  }
  play(): Promise<void> {
    this.paused = false;
    this.played.push(this.url);
    return Promise.resolve();
  }
  /** 読み込めた */
  ready(): void {
    this.readyState = 1;
    this.dispatchEvent(new Event('loadedmetadata'));
  }
  /** 読み込めなかった */
  fail(): void {
    this.dispatchEvent(new Event('error'));
  }
}

/** どんな名前のメンバーも持ち、つなぐと相手を返すノードの代わり */
function node(): unknown {
  return new Proxy(() => undefined, {
    get: (_, k) => (k === 'connect' ? (n: unknown) => n : k === 'then' ? undefined : node()),
    set: () => true,
    apply: () => node(),
  });
}
class FakeAc extends EventTarget {
  state: AudioContextState = 'suspended';
  readonly sampleRate = 48000;
  readonly currentTime = 0;
  readonly destination = node();
  readonly audioWorklet = { addModule: () => Promise.resolve() };
  resume(): Promise<void> {
    this.state = 'running';
    return Promise.resolve();
  }
  suspend = () => Promise.resolve();
  createMediaElementSource = node;
  createGain = node;
  createDynamicsCompressor = node;
  createConstantSource = node;
  createWaveShaper = node;
}
class FakeNode {
  static last: FakeNode;
  readonly sent: LinkMsg[] = [];
  readonly port = {
    onmessage: null as ((e: { data: Snap }) => void) | null,
    postMessage: (m: LinkMsg) => void this.sent.push(m),
  };
  constructor() {
    FakeNode.last = this;
  }
  connect = (n: unknown) => n;
}

const INTF: Partial<LinkParams> = { intf: { a: 1, off: 100000 }, ifbw: 200000 };
const snap = (): Snap => ({
  I: new Float32Array(1),
  Q: new Float32Array(1),
  M: new Float32Array(1),
  T: new Float32Array(1),
  L: new Float32Array(1),
  R: new Float32Array(1),
  srcL: new Float32Array(1),
  srcR: new Float32Array(1),
  lock: 1,
  blend: 1,
});

beforeEach(() => {
  FakeAudio.all = [];
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('AudioContext', FakeAc);
  vi.stubGlobal('AudioWorkletNode', FakeNode);
  vi.stubGlobal('HTMLMediaElement', { HAVE_METADATA: 1 });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function make(keep = true) {
  const onError = vi.fn(),
    onState = vi.fn(),
    player = new Player({ source: 'jazz', db: -12, onSnap: () => keep, onState, onError }),
    [el, el2] = FakeAudio.all;
  return { player, el, el2, onError, onState };
}

describe('番組の再生', () => {
  it('再生するまで音源を読まない', () => {
    const { player, el, el2 } = make();
    player.select('piano');
    player.set(INTF);
    expect([el.src, el2.src]).toEqual(['', '']);
    player.play();
    expect(el.src).toContain('piano.m4a');
  });

  it('読み込みに失敗しても、再生し直すと同じ位置から鳴らす', () => {
    const { player, el, onError } = make();
    player.play();
    el.ready();
    el.currentTime = 42;
    el.fail();
    expect(onError).toHaveBeenCalledWith('media');
    expect(player.playing).toBe(false);
    expect(el.src).toBe('');
    expect(player.time).toBe(42);
    player.play();
    expect(el.src).toContain('jazz.m4a');
    el.ready();
    expect(el.currentTime).toBe(42);
  });

  it('止めている間に合わせた位置は、読み込みに失敗しても残る', () => {
    const { player, el } = make();
    player.seek(30);
    player.play();
    el.fail();
    expect(player.time).toBe(30);
  });

  it('続けて曲を替えると、最後の曲を頭から鳴らす', () => {
    const { player, el } = make();
    player.play();
    el.ready();
    el.currentTime = 12;
    player.select('techno');
    player.select('piano');
    expect(el.played.at(-1)).toContain('piano.m4a');
    expect(el.paused).toBe(false);
    expect(player.time).toBe(0);
  });

  it('使い終えたファイルの URL を解放する', () => {
    let n = 0;
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:${++n}`);
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined),
      { player, el } = make(),
      file = new File([], 'a.mp3');
    player.useFile(file);
    player.play();
    expect(el.src).toBe('blob:1');
    player.useFile(file);
    expect(revoke.mock.calls).toEqual([['blob:1']]);
    player.select('jazz');
    expect(revoke.mock.calls).toEqual([['blob:1'], ['blob:2']]);
    player.select('piano');
    expect(revoke).toHaveBeenCalledTimes(2);
  });
});

describe('B 局の番組', () => {
  it('再生を押した中では無音だけを鳴らし、B 局が出たら番組を読む', () => {
    const { player, el2 } = make();
    player.play();
    expect(el2.played).toHaveLength(1);
    expect(el2.played[0]).toMatch(/^data:audio\/wav/);
    expect(el2.paused).toBe(true);
    player.set(INTF);
    expect(el2.played.at(-1)).toContain('voice.m4a');
    expect(el2.paused).toBe(false);
  });

  it('読み込みに失敗したら、次の再生で読み直す', () => {
    const { player, el2, onError } = make();
    player.set(INTF);
    player.play();
    const first = el2.played.length;
    el2.fail();
    expect(onError).not.toHaveBeenCalled();
    /* 条件はコマごとに届く。そのたびには読み直さない */
    for (let i = 0; i < 3; i++) player.set(INTF);
    expect(el2.played).toHaveLength(first);
    player.pause();
    player.play();
    expect(el2.played.at(-1)).toContain('voice.m4a');
    expect(el2.src).toContain('voice.m4a');
  });

  it('B 局の番組だけを読めなければ知らせ、A 局は鳴らし続ける', () => {
    const { player, el, el2, onState } = make();
    player.set(INTF);
    player.play();
    expect(player.intfLost).toBe(false);
    onState.mockClear();
    el2.fail();
    expect([player.intfLost, player.playing, el.paused]).toEqual([true, true, false]);
    expect(onState).toHaveBeenCalledTimes(1);
    /* 止めるか B 局を消せば、メッセージは不要 */
    player.set({ intf: null });
    expect([player.intfLost, onState.mock.calls.length]).toEqual([false, 2]);
    player.set(INTF);
    el2.fail();
    player.pause();
    expect(player.intfLost).toBe(false);
    player.play();
    expect(player.intfLost).toBe(false);
  });

  it('読み込みに失敗したあと、B 局を出し直しても読み直す', () => {
    const { player, el2 } = make();
    player.set(INTF);
    player.play();
    el2.fail();
    player.set({ intf: null });
    player.set(INTF);
    expect(el2.src).toContain('voice.m4a');
    expect(el2.paused).toBe(false);
  });
});

describe('ワークレットとのやりとり', () => {
  const started = async (keep: boolean) => {
    const a = make(keep);
    a.player.set(INTF);
    a.player.play();
    await vi.waitFor(() => expect(FakeNode.last.port.onmessage).not.toBeNull());
    return { ...a, node: FakeNode.last };
  };

  it('フィルタの係数は、条件が変わったときだけ作って送る', async () => {
    const { player, node } = await started(true),
      sets = () => node.sent.flatMap((m) => ('set' in m ? [Object.keys(m.filters ?? {})] : []));
    expect(sets()).toEqual([['ifTaps', 'edge']]);
    player.set(INTF);
    player.set({ ...INTF, ifbw: 100000 });
    expect(sets().slice(1)).toEqual([[], ['ifTaps']]);
  });

  it('表示用の断片の入れ物を、使い終えてから返す', async () => {
    const back = (n: FakeNode) => n.sent.flatMap((m) => ('back' in m ? [m.back] : [])),
      [a, b] = [snap(), snap()];
    const used = (await started(true)).node;
    used.port.onmessage?.({ data: a });
    expect(back(used)).toEqual([]);
    used.port.onmessage?.({ data: b });
    expect(back(used)).toEqual([a]);
    const unused = (await started(false)).node;
    unused.port.onmessage?.({ data: a });
    expect(back(unused)).toEqual([a]);
  });
});

describe('ワークレット', () => {
  interface Proc {
    port: { onmessage: ((e: { data: LinkMsg }) => void) | null };
    process(i: Float32Array[][], o: Float32Array[][]): boolean;
  }
  const sent: Snap[] = [];
  let Ctor: new () => Proc;
  beforeEach(async () => {
    vi.resetModules();
    sent.length = 0;
    vi.stubGlobal('sampleRate', 48000);
    vi.stubGlobal(
      'AudioWorkletProcessor',
      class {
        readonly port = { onmessage: null, postMessage: (s: Snap) => void sent.push(s) };
      },
    );
    vi.stubGlobal('registerProcessor', (_: string, c: new () => Proc) => {
      Ctor = c;
    });
    await import('../src/tools/fm-radio/worklet');
  });

  /** 低い音を重ねた番組を流し、出てきた左の音を返す */
  function play(raw: boolean, blocks: number): Float32Array {
    const p = new Ctor(),
      out = new Float32Array(blocks * BLOCK);
    p.port.onmessage?.({ data: { set: { cnr: 90, mode: 'mono' } } });
    p.port.onmessage?.({ data: { raw } });
    for (let k = 0; k < blocks; k++) {
      const x = Float32Array.from({ length: BLOCK }, (_, i) => {
          const t = (k * BLOCK + i) / 48000;
          return (
            0.2 *
            (Math.sin(2 * Math.PI * 440 * t) + Math.sin(2 * Math.PI * 1730 * t + 1) + Math.sin(2 * Math.PI * 3110 * t))
          );
        }),
        l = new Float32Array(BLOCK);
      p.process([[x, x]], [[l, new Float32Array(BLOCK)]]);
      out.set(l, k * BLOCK);
    }
    return out;
  }

  it('原音と受信した音が、1 標本もずれない', () => {
    const a = play(true, 120),
      b = play(false, 120),
      match = (d: number) => {
        let s = 0;
        for (let i = 9000; i < 15000; i++) s += a[i] * b[i + d];
        return s;
      },
      best = Array.from({ length: 201 }, (_, i) => i - 100).reduce((m, d) => (match(d) > match(m) ? d : m));
    expect(best).toBe(0);
    expect(LATENCY).toBe(60);
  });

  it('断片の原音は、受信した音と同じ時刻の番組になる', () => {
    play(true, 120);
    const { L, srcL } = sent[2];
    /* 原音へ替わったあとは、出した音が原音の 0.9 倍 */
    for (let i = 1000; i < 2048; i += 97) expect(L[i]).toBeCloseTo(srcL[i] * 0.9, 4);
  });

  it('断片の入れ物が戻るまでは、3 つより多く送らない', () => {
    play(false, 120);
    expect(sent).toHaveLength(3);
  });
});

describe('塔と人の動き', () => {
  const MS = 1000;
  function setup(scene = 0) {
    const sim = new Sim(scene, null);
    return { sim, moves: new Moves(sim) };
  }

  it('場面を移る途中でやめると、行き先まで進む', () => {
    const { sim, moves } = setup();
    moves.toScene(2, MS, false);
    expect(sim.s.rx.x).toBeCloseTo(SCENES[0].rx.x, 6);
    moves.step(MS + 100);
    expect(sim.s.rx.x).toBeLessThan(12);
    moves.settle();
    sim.s.tx2.on = true;
    expect(moves.active).toBe(false);
    expect(sim.s.rx.x).toBe(SCENES[2].rx.x);
    /* 次のコマで受信の様子を求め直させる。変えた条件は上書きしない */
    sim.s.tx.h = 150;
    expect([moves.step(MS + 200), moves.active]).toEqual([true, false]);
    expect(sim.s.tx.h).toBe(150);
    expect(moves.step(MS + 220)).toBe(false);
    moves.settle();
    expect(moves.step(MS + 240)).toBe(false);
  });

  it('途中でやめなければ、決まった時間で行き先に着く', () => {
    const { sim, moves } = setup();
    moves.toScene(2, MS, false);
    for (const t of [200, 400, 550]) expect(moves.step(MS + t)).toBe(true);
    expect(moves.active).toBe(false);
    expect(sim.s.rx.x).toBe(SCENES[2].rx.x);
  });

  it('歩いている途中でやめると、人はその場で止まる', () => {
    const { sim, moves } = setup();
    moves.walk(20, MS, false);
    moves.step(MS + 225);
    const { x } = sim.s.rx;
    expect(x).toBeCloseTo((SCENES[0].rx.x + 20) / 2, 6);
    moves.settle();
    expect(sim.s.rx.x).toBe(x);
  });

  it('場面を移る途中で歩かせると、塔は行き先へ進み、人は見えている所から歩く', () => {
    const { sim, moves } = setup(0);
    moves.toScene(10, MS, false);
    moves.step(MS + 100);
    const { x } = sim.s.rx;
    moves.walk(30, MS + 100, false);
    expect(sim.s.tx.x).toBeCloseTo(SCENES[10].tx.x, 9);
    expect(sim.s.tx.h).toBe(SCENES[10].tx.h);
    expect(sim.s.rx.x).toBe(x);
  });

  it('動きを減らす設定と、地形の違う場面では、すぐに移る', () => {
    const { sim, moves } = setup();
    moves.toScene(2, MS, true);
    expect([moves.active, sim.s.rx.x]).toEqual([false, SCENES[2].rx.x]);
    moves.toScene(1, MS, false);
    expect([moves.active, sim.s.rx.x]).toEqual([false, SCENES[1].rx.x]);
  });
});

describe('つまみのキー操作', () => {
  const key = (k: string, mod = {}) =>
    keySteps({ key: k, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, ...mod });

  it('矢印は 1 つ、PageUp・PageDown は 5 つ、Home・End は端まで', () => {
    expect(['ArrowRight', 'ArrowDown', 'PageUp', 'PageDown'].map((k) => key(k))).toEqual([1, -1, 5, -5]);
    expect(key('End')).toBe(Number.POSITIVE_INFINITY);
    expect(key('Home')).toBe(Number.NEGATIVE_INFINITY);
    expect(key('ArrowLeft', { shiftKey: true })).toBe(-5);
  });

  it('ほかのキーと、修飾キーを押した操作では動かさない', () => {
    expect([key('a'), key('ArrowLeft', { altKey: true }), key('Home', { metaKey: true })]).toEqual([0, 0, 0]);
  });
});
