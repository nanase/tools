import { afterEach, describe, expect, it, vi } from 'vitest';
import { logMap, MidiBox, MidiIn, type MidiSink, parseMidi, pedalOn, touchOf } from '../../src/lib/music/midi';

vi.mock('../../src/lib/ui/dom', async () => (await import('../helpers/fake-page')).fakeDom());

describe('MIDI のメッセージ', () => {
  it('打鍵・離鍵・コントロールチェンジとチャンネル（1〜16）を読む', () => {
    expect(parseMidi([0x90, 60, 100])).toEqual({ ch: 1, t: 'on', note: 60, vel: 100 });
    expect(parseMidi([0x93, 61, 1])).toEqual({ ch: 4, t: 'on', note: 61, vel: 1 });
    expect(parseMidi([0x8f, 60, 64])).toEqual({ ch: 16, t: 'off', note: 60 });
    expect(parseMidi([0x90, 60, 0])).toEqual({ ch: 1, t: 'off', note: 60 });
    expect(parseMidi([0xb0, 64, 127])).toEqual({ ch: 1, t: 'cc', num: 64, v: 127 });
    expect(parseMidi([0xb5, 123, 0])).toEqual({ ch: 6, t: 'all' });
    expect(parseMidi([0xb0, 120, 0])).toEqual({ ch: 1, t: 'all' });
  });
  it('ほかのメッセージと短いメッセージは読まない', () => {
    expect(parseMidi([0xf8])).toBeNull();
  });
  it('プログラムチェンジは 2 バイトで読む', () => {
    expect(parseMidi([0xc0, 5])).toEqual({ ch: 1, t: 'pc', prog: 5 });
    expect(parseMidi([0xc9, 0x85])).toEqual({ ch: 10, t: 'pc', prog: 5 });
  });
});

describe('タッチの曲線', () => {
  it('1 で 0、127 で 1 になり、軽いほど強い', () => {
    for (const t of ['light', 'std', 'heavy'] as const) {
      expect(touchOf(1, t)).toBe(0);
      expect(touchOf(127, t)).toBe(1);
    }
    expect(touchOf(64, 'light')).toBeGreaterThan(touchOf(64, 'std'));
    expect(touchOf(64, 'std')).toBeGreaterThan(touchOf(64, 'heavy'));
    expect(touchOf(64, 'std')).toBeCloseTo(0.5, 6);
  });
  it('範囲の外のベロシティは端に丸める', () => {
    expect(touchOf(0, 'std')).toBe(0);
    expect(touchOf(200, 'std')).toBe(1);
  });
  it('対数の目盛りで、ハンマーの速さの範囲に割り当てる', () => {
    expect(logMap(0, 0.3, 7)).toBeCloseTo(0.3, 9);
    expect(logMap(1, 0.3, 7)).toBeCloseTo(7, 9);
    expect(logMap(0.5, 0.3, 7)).toBeCloseTo(Math.sqrt(0.3 * 7), 9);
  });
  it('ペダルは 64 以上で踏む', () => {
    expect(pedalOn(63)).toBe(false);
    expect(pedalOn(64)).toBe(true);
  });
});

/** Web MIDI の入力の機器の代わり */
interface FakePort {
  id: string;
  name: string;
  state: 'connected' | 'disconnected';
  onmidimessage: ((e: { data: Uint8Array }) => void) | null;
}
function fakeMidi(ports: FakePort[], request?: (acc: FakeAccess) => Promise<FakeAccess>) {
  const acc: FakeAccess = { inputs: new Map(ports.map((p) => [p.id, p])), onstatechange: null };
  vi.stubGlobal('navigator', { requestMIDIAccess: () => (request ? request(acc) : Promise.resolve(acc)) });
  return acc;
}
interface FakeAccess {
  inputs: Map<string, FakePort>;
  onstatechange: (() => void) | null;
}
const port = (id: string, name: string): FakePort => ({ id, name, state: 'connected', onmidimessage: null });
const send = (p: FakePort, ...d: number[]) => p.onmidimessage?.({ data: new Uint8Array(d) });
function sink() {
  const log: string[] = [];
  const s: MidiSink = {
    on: (n, v) => log.push(`on ${n} ${v}`),
    off: (n) => log.push(`off ${n}`),
    cc: (n, v) => log.push(`cc ${n} ${v}`),
  };
  return { s, log };
}

describe('MIDI 入力', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('機器がなくても聞き始め、あとでつないだ機器も聞く', async () => {
    const a = port('a', 'A'),
      acc = fakeMidi([]),
      { s, log } = sink(),
      m = new MidiIn(s);
    expect(await m.start()).toBe('none');
    acc.inputs.set('a', a);
    acc.onstatechange?.();
    send(a, 0x90, 60, 90);
    expect(log).toEqual(['on 60 90']);
    expect(m.inputs()).toEqual([{ id: 'a', name: 'A' }]);
  });

  it('許可されなければ denied', async () => {
    vi.stubGlobal('navigator', { requestMIDIAccess: () => Promise.reject(new Error('no')) });
    expect(await new MidiIn(sink().s).start()).toBe('denied');
  });

  it('応答を待つ間にもう一度始めたら、許可を重ねて求めず、同じ応答を受ける', async () => {
    let asked = 0;
    const a = port('a', 'A');
    fakeMidi([a], (acc) => {
      asked++;
      return Promise.resolve(acc);
    });
    const { s, log } = sink(),
      m = new MidiIn(s);
    expect(await Promise.all([m.start(), m.start()])).toEqual(['ok', 'ok']);
    expect(asked).toBe(1);
    send(a, 0x90, 60, 90);
    expect(log).toEqual(['on 60 90']);
  });

  it('選んだ機器だけを聞き、選び直すと外した機器で押していた鍵を離す', async () => {
    const a = port('a', 'A'),
      b = port('b', 'B');
    fakeMidi([a, b]);
    const { s, log } = sink(),
      m = new MidiIn(s);
    expect(await m.start()).toBe('ok');
    send(a, 0x90, 60, 90);
    send(b, 0x90, 62, 80);
    m.select('B');
    expect(a.onmidimessage).toBeNull();
    send(b, 0x80, 62, 0);
    expect(log).toEqual(['on 60 90', 'on 62 80', 'off 60', 'off 62']);
  });

  it('抜いた機器と止めたときは、押している鍵を離す', async () => {
    const a = port('a', 'A'),
      b = port('b', 'B'),
      acc = fakeMidi([a, b]),
      { s, log } = sink(),
      m = new MidiIn(s);
    await m.start();
    send(a, 0x90, 60, 90);
    send(b, 0x90, 64, 70);
    a.state = 'disconnected';
    acc.onstatechange?.();
    expect(log).toEqual(['on 60 90', 'on 64 70', 'off 60']);
    m.stop();
    expect(log.at(-1)).toBe('off 64');
    expect(b.onmidimessage).toBeNull();
    expect(m.running).toBe(false);
  });

  it('選んだチャンネルだけを聞き、選び直すと外したチャンネルで押していた鍵を離す', async () => {
    const a = port('a', 'A');
    fakeMidi([a]);
    const { s, log } = sink(),
      m = new MidiIn(s);
    await m.start();
    send(a, 0x90, 60, 90);
    send(a, 0x91, 62, 80);
    m.channel(2);
    send(a, 0x90, 64, 70);
    send(a, 0xb0, 64, 127);
    send(a, 0xb1, 64, 127);
    send(a, 0x81, 62, 0);
    expect(log).toEqual(['on 60 90', 'on 62 80', 'off 60', 'cc 64 127', 'off 62']);
  });

  it('すべてのチャンネルでは、同じ音でもチャンネルごとに離す', async () => {
    const a = port('a', 'A');
    fakeMidi([a]);
    const { s, log } = sink(),
      m = new MidiIn(s);
    await m.start();
    send(a, 0x90, 60, 90);
    send(a, 0x91, 60, 80);
    send(a, 0xb1, 123, 0);
    send(a, 0x81, 60, 0);
    expect(log).toEqual(['on 60 90', 'on 60 80', 'off 60']);
    send(a, 0x80, 60, 0);
    expect(log.at(-1)).toBe('off 60');
    expect(log).toHaveLength(4);
  });

  it('押していない鍵の離鍵は渡さず、CC 123 で押している鍵をすべて離す', async () => {
    const a = port('a', 'A');
    fakeMidi([a]);
    const { s, log } = sink(),
      m = new MidiIn(s);
    await m.start();
    send(a, 0x80, 50, 0);
    send(a, 0x90, 60, 90);
    send(a, 0x90, 64, 90);
    send(a, 0xb0, 64, 127);
    send(a, 0xb0, 123, 0);
    expect(log).toEqual(['on 60 90', 'on 64 90', 'cc 64 127', 'off 60', 'off 64']);
  });
});

const NO_SOUND = '音を出せませんでした。';
const NO_DEVICE = 'MIDI 機器が接続されていません。';

const settle = () => new Promise((ok) => setTimeout(ok));

/** 「MIDI」パネルを開始する。sound.ok を変えると、その後の音の準備の結果が変わる */
async function openBox({
  device = true,
  ok = false,
  unfold: onUnfold = (_msg: () => string) => {},
  request,
}: {
  device?: boolean;
  ok?: boolean;
  unfold?: (msg: () => string) => void;
  /** 許可の応答（既定はすぐ許可する）。返すまで開始は待つ */
  request?: (acc: FakeAccess) => Promise<FakeAccess>;
} = {}) {
  const a = port('a', 'A'),
    acc = fakeMidi(device ? [a] : [], request);
  const acts = new Map<string, () => void>();
  vi.stubGlobal('isSecureContext', true);
  vi.stubGlobal('document', {
    addEventListener: (type: string, f: () => void) => acts.set(type, f),
    createElement: () => ({}),
  });
  const { $ } = (await import('../../src/lib/ui/dom')) as unknown as {
    $: (s: string) => {
      textContent: string;
      click: () => void;
      fire: (type: string) => void;
      replaceChildren: unknown;
    };
  };
  /* 偽の要素は前のテストから残るので、メッセージを空にしてから始める */
  $('#midi-msg').textContent = '';
  /* 偽のパネルは閉じているので、メッセージを出すと見出しを押して開く */
  const unfold = vi.fn(() => onUnfold(() => $('#midi-msg').textContent));
  $('#hd-midi').click = unfold;
  const sound = { ok };
  const ready = vi.fn(() => Promise.resolve(sound.ok));
  new MidiBox(sink().s, { ready });
  const press = () => $('#midiBtn').fire('click');
  press();
  await settle();
  return {
    sound,
    ready,
    press,
    unfold,
    msg: () => $('#midi-msg').textContent,
    dev: () => $('#midi-dev'),
    key: async () => {
      send(a, 0x90, 60, 90);
      await settle();
    },
    act: async (type: 'pointerup' | 'keydown') => {
      acts.get(type)?.();
      await settle();
    },
    plug: async (connected: boolean) => {
      a.state = connected ? 'connected' : 'disconnected';
      acc.inputs.set('a', a);
      acc.onstatechange?.();
      await settle();
    },
  };
}

describe('「MIDI」パネルの「音を出せませんでした」', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('後の打鍵で音の準備ができたら消す', async () => {
    const box = await openBox();
    expect(box.msg()).toBe(NO_SOUND);
    box.sound.ok = true;
    await box.key();
    expect(box.msg()).toBe('');
  });

  it.each(['pointerup', 'keydown'] as const)('後の画面の操作（%s）で音の準備ができたら消す', async (type) => {
    const box = await openBox();
    box.sound.ok = true;
    await box.act(type);
    expect(box.msg()).toBe('');
  });

  it('音の準備ができないうちは残す', async () => {
    const box = await openBox();
    await box.key();
    await box.act('pointerup');
    expect(box.msg()).toBe(NO_SOUND);
  });

  it('機器がつながっていなければ、消した後にそのことを知らせる', async () => {
    const box = await openBox({ device: false });
    expect(box.msg()).toBe(NO_SOUND);
    box.sound.ok = true;
    await box.act('pointerup');
    expect(box.msg()).toBe(NO_DEVICE);
  });

  it('閉じたパネルのメッセージは、パネルを開いてから書く（隠れたパネルへ書いた文は読み上げられない）', async () => {
    const seen: string[] = [];
    const box = await openBox({ unfold: (msg) => seen.push(msg()) });
    expect(box.msg()).toBe(NO_SOUND);
    expect(seen).toEqual(['']);
  });

  it('確認し直してメッセージを替えるときは、閉じたパネルを開かない', async () => {
    const box = await openBox({ device: false });
    box.unfold.mockClear();
    box.sound.ok = true;
    await box.act('pointerup');
    expect(box.unfold).not.toHaveBeenCalled();
  });

  it('メッセージを出していなければ、打鍵や操作で音の準備をしない', async () => {
    const box = await openBox({ ok: true });
    await box.key();
    await box.act('pointerup');
    await box.act('keydown');
    expect(box.ready).toHaveBeenCalledTimes(1);
  });

  it('音の準備ができないうちは、機器を抜き差ししても残す', async () => {
    const box = await openBox();
    await box.plug(false);
    expect(box.msg()).toBe(NO_SOUND);
    await box.plug(true);
    expect(box.msg()).toBe(NO_SOUND);
  });

  it('機器の抜き差しで音の準備ができたら消し、その後は機器の有無を知らせる', async () => {
    const box = await openBox();
    box.sound.ok = true;
    await box.plug(true);
    expect(box.msg()).toBe('');
    await box.plug(false);
    expect(box.msg()).toBe(NO_DEVICE);
  });

  it('抜き差しで確認し直して、機器がないことを知らせるときはパネルを開く', async () => {
    const box = await openBox();
    box.unfold.mockClear();
    box.sound.ok = true;
    await box.plug(false);
    expect(box.msg()).toBe(NO_DEVICE);
    expect(box.unfold).toHaveBeenCalled();
  });

  it('止めて開始し直したら、前の失敗を持ち越さない', async () => {
    const box = await openBox();
    box.press(); // 停止
    box.sound.ok = true;
    box.press(); // 開始
    await settle();
    await box.plug(false);
    expect(box.msg()).toBe(NO_DEVICE);
  });

  it('音の準備の結果より先に止めたら出さない', async () => {
    const box = await openBox({ ok: true });
    box.press(); // 停止
    let finish: (ok: boolean) => void = () => undefined;
    box.ready.mockReturnValueOnce(new Promise((r) => (finish = r)));
    box.press(); // 開始
    await settle();
    box.press(); // 準備の結果を待っている間に停止
    finish(false);
    await settle();
    expect(box.msg()).toBe('');
  });

  it('止めて開始し直したら、前の回の音の準備の失敗を今の回のメッセージにしない', async () => {
    const box = await openBox({ ok: true });
    box.press(); // 停止
    let finish: (ok: boolean) => void = () => undefined;
    box.ready.mockReturnValueOnce(new Promise((r) => (finish = r)));
    box.press(); // 開始（準備を待つ）
    await settle();
    box.press(); // 準備の結果を待っている間に停止
    box.press(); // 開始し直す（今の回の準備は成功する）
    await settle();
    finish(false); // 前の回の準備が、あとから失敗する
    await settle();
    expect(box.msg()).toBe('');
    await box.act('pointerup');
    expect(box.msg()).toBe('');
  });
});

describe('「MIDI」パネルの許可の応答を待つ間の開始し直し', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** 許可の応答を、押した順に好きなときへ返せるようにする */
  function answers() {
    const calls: { ok: (a: FakeAccess) => void; no: () => void }[] = [];
    const request = (acc: FakeAccess) =>
      new Promise<FakeAccess>((ok, rej) => calls.push({ ok: () => ok(acc), no: () => rej(new Error('no')) }));
    return { calls, request };
  }

  it('応答を待つ間に開始し直しても、許可を求めるのは 1 回だけにする', async () => {
    const { calls, request } = answers();
    const box = await openBox({ ok: true, request });
    box.press();
    await settle();
    expect(calls).toHaveLength(1);
  });

  it('応答を待つ間に開始し直したら、あとの応答が前の回の断りで書き換えられない', async () => {
    const { calls, request } = answers();
    const box = await openBox({ ok: true, request });
    box.press();
    await settle();
    calls.at(-1)?.ok(null as never);
    await settle();
    calls[0].no(); // 前の回の応答が、あとから断りで届く
    await settle();
    expect(box.msg()).toBe('');
  });

  it('応答を待つ間に開始し直しても、機器の一覧を作るのは 1 回だけにする', async () => {
    const { calls, request } = answers();
    const box = await openBox({ ok: true, request });
    const rebuilt = vi.fn();
    box.dev().replaceChildren = rebuilt;
    box.press();
    await settle();
    for (const c of calls) c.ok(null as never);
    await settle();
    expect(rebuilt).toHaveBeenCalledTimes(1);
  });

  it('許可が断られたら、待っていた開始のどれでもメッセージは 1 つだけ出す', async () => {
    const { calls, request } = answers();
    const box = await openBox({ ok: true, request });
    box.press();
    await settle();
    for (const c of calls) c.no();
    await settle();
    expect(box.msg()).toBe('MIDI の使用が許可されていません。ブラウザの設定を確認してください。');
  });
});
