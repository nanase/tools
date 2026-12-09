import { describe, expect, it } from 'vitest';
import { bindRecorder, type Recorder } from '../../src/lib/audio-input/recorder';

type Handler = () => void;

/** Recorder の代わり。on・msg・sec と、押したときに呼ばれる start・stop だけを持つ */
function fakeRec(max = 10) {
  const calls: string[] = [];
  const rec = {
    on: false,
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

describe('録音のボタンと知らせの文', () => {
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
  it('失敗の知らせは、ほかの文より先に出す', () => {
    const { rec, msg } = setup(3);
    rec.msg = '短すぎます。0.5 秒以上録ってください';
    rec.onChange();
    expect(msg.textContent).toBe('短すぎます。0.5 秒以上録ってください');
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
