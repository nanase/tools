import { afterEach, describe, expect, it, vi } from 'vitest';
import { bindRecorder, Recorder } from '../../src/lib/audio-input/recorder';

type Handler = () => void;

/** Recorder の代わり。on・msg・sec と、押したときに呼ばれる start・stop だけを持つ */
function fakeRec(max = 10) {
  const calls: string[] = [];
  const rec = {
    on: false,
    preparing: false,
    msg: '',
    sec: 0,
    max,
    onChange: () => {},
    start: async () => {
      calls.push('start');
    },
    stop: () => {
      calls.push('stop');
    },
  };
  return { rec: rec as unknown as Recorder & typeof rec, calls };
}

function setup(have: number | null = null) {
  const { rec, calls } = fakeRec();
  const attrs: Record<string, string> = {};
  let click: Handler = () => {};
  const button = {
    setAttribute: (k: string, v: string) => {
      attrs[k] = v;
    },
    addEventListener: (_: string, f: Handler) => {
      click = f;
    },
  };
  const msg = { textContent: '' };
  const state = { have };
  bindRecorder(rec, {
    button: button as unknown as Element,
    msg: msg as unknown as Element,
    have: () => state.have,
    before: () => calls.push('before'),
  });
  return { rec, calls, attrs, msg, state, click: () => click() };
}

describe('録音のボタンとメッセージの文', () => {
  it('まだ録っていなければ、その旨を出す', () => {
    const { rec, msg, attrs } = setup();
    rec.onChange();
    expect(msg.textContent).toBe('まだ録音がありません');
    expect(attrs['aria-pressed']).toBe('false');
  });
  it('録っているあいだは経過と上限を出す', () => {
    const { rec, msg, attrs } = setup();
    rec.on = true;
    rec.sec = 2.46;
    rec.onChange();
    expect(msg.textContent).toBe('録音中 2.5 / 10 秒');
    expect(attrs['aria-pressed']).toBe('true');
  });
  it('録り終えたものがあれば長さを出す', () => {
    const { rec, msg } = setup(3.04);
    rec.onChange();
    expect(msg.textContent).toBe('3.0 秒');
  });
  it('失敗のメッセージは、ほかの文より先に出す', () => {
    const { rec, msg } = setup(3);
    rec.msg = '録音が短すぎます。0.5 秒以上録音してください。';
    rec.onChange();
    expect(msg.textContent).toBe('録音が短すぎます。0.5 秒以上録音してください。');
  });
  it('押すと、止まっていれば鳴らしているものを止めて録り始め、録っていれば止める', () => {
    const { rec, calls, click } = setup();
    click();
    expect(calls).toEqual(['before', 'start']);
    rec.on = true;
    click();
    expect(calls).toEqual(['before', 'start', 'stop']);
  });
});

/** 許可の応答を手で返せるマイクと、本物の Recorder をボタンへつないだもの */
function micSetup() {
  const asks: { allow: () => void; deny: () => void; stopped: number }[] = [];
  const nodes: unknown[] = [];
  /** true にすると、マイクを取った後の組み立てで例外を投げる */
  const fault = { connect: false };
  vi.stubGlobal('navigator', {
    mediaDevices: {
      getUserMedia: () =>
        new Promise((resolve, reject) => {
          const ask = {
            stopped: 0,
            allow: () => resolve({ getTracks: () => [{ stop: () => ask.stopped++ }] }),
            deny: () => reject(Object.assign(new Error(), { name: 'NotAllowedError' })),
          };
          asks.push(ask);
        }),
    },
  });
  vi.stubGlobal(
    'AudioWorkletNode',
    class {
      port = { close() {} };
      disconnect() {}
      constructor() {
        nodes.push(this);
      }
    },
  );
  const ac = {
    sampleRate: 48000,
    resume: async () => {},
    audioWorklet: { addModule: async () => {} },
    createMediaStreamSource: () => ({
      connect() {
        if (fault.connect) throw Object.assign(new Error(), { name: 'NotSupportedError' });
      },
    }),
  };
  const rec = new Recorder(() => ac as unknown as AudioContext, 10);
  let click: Handler = () => {};
  const msg = { textContent: '' };
  bindRecorder(rec, {
    button: {
      setAttribute() {},
      addEventListener: (_: string, f: Handler) => {
        click = f;
      },
    } as unknown as Element,
    msg: msg as unknown as Element,
    have: () => null,
    before: () => {},
  });
  return { rec, msg, asks, nodes, fault, click: () => click() };
}
/** 待っている非同期の処理を進める */
const settle = () => new Promise((r) => setTimeout(r, 0));

describe('マイクの準備中の操作', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('許可されると録り始める', async () => {
    const { rec, asks, nodes, click } = micSetup();
    click();
    await settle();
    asks[0].allow();
    await settle();
    expect(rec.on).toBe(true);
    expect(nodes).toHaveLength(1);
  });
  it('もう一度押すと録り始めず、後から許可されたマイクは手放す', async () => {
    const { rec, msg, asks, nodes, click } = micSetup();
    click();
    await settle();
    click();
    await settle();
    expect(asks).toHaveLength(1);
    expect(msg.textContent).toBe('まだ録音がありません');
    asks[0].allow();
    await settle();
    expect(rec.on).toBe(false);
    expect(nodes).toHaveLength(0);
    expect(asks[0].stopped).toBe(1);
  });
  it('やめてからもう一度押すと、後の 1 本だけを録る', async () => {
    const { rec, asks, nodes, click } = micSetup();
    click();
    await settle();
    click();
    click();
    await settle();
    for (const a of asks) a.allow();
    await settle();
    expect(rec.on).toBe(true);
    expect(nodes).toHaveLength(1);
    expect(asks.map((a) => a.stopped)).toEqual([1, 0]);
  });
  it('やめた後に許可を拒まれても、メッセージを出さない', async () => {
    const { msg, asks, click } = micSetup();
    click();
    await settle();
    click();
    asks[0].deny();
    await settle();
    expect(msg.textContent).toBe('まだ録音がありません');
  });
  it('許可を待つ前にやめたら、マイクを求めない', async () => {
    const { asks, click } = micSetup();
    click();
    click();
    await settle();
    expect(asks).toHaveLength(0);
  });
  it('組み立てに失敗したら、取ったマイクを手放して理由を知らせる', async () => {
    const { rec, msg, asks, fault, click } = micSetup();
    fault.connect = true;
    click();
    await settle();
    asks[0].allow();
    await settle();
    expect(rec.on).toBe(false);
    expect(rec.preparing).toBe(false);
    expect(asks[0].stopped).toBe(1);
    expect(msg.textContent).toBe('マイクを使えませんでした（NotSupportedError）。');
  });
});

describe('録音を押したかを後から見る', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('since を呼んだ後に start を呼ぶと真になる', async () => {
    const { rec, click } = micSetup();
    const used = rec.since();
    expect(used()).toBe(false);
    click();
    await settle();
    expect(used()).toBe(true);
    expect(rec.since()()).toBe(false);
  });
});
