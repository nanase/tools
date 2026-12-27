/**
 * 雑音除去と圧縮のページの入力の切り替え。初期化のコード（client.ts）をそのまま読み込み、再生・録音・画面の部品を偽物にする。
 * 再生（deck.ts）は、偽の AudioContext で別に確かめる
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CALC_GONE } from '../src/lib/audio/calc-fail';
import { stubWorker } from './helpers/fake-page';

interface FileOpts {
  take: (b: unknown, n: number) => void;
}
const page = vi.hoisted(() => ({
  picks: new Map<string, (v: string) => void>(),
  clip: (() => {}) as (e: unknown) => void,
  file: null as unknown,
  stop: vi.fn(),
  preparing: false,
  deck: null as unknown as { blocked: () => boolean },
  toast: vi.fn(),
  played: 0,
  /** 再生へ渡している音の数 */
  tracks: 0,
  /** 再生している音の長さ [s] と、毎フレームの処理 */
  dur: 0,
  loop: (() => {}) as () => void,
  /** 画面へ書いた文字（セレクタごとの最後の値） */
  text: new Map<string, string>(),
}));
vi.mock('../src/lib/page/tool-page', () => ({ initToolPage: () => {} }));
vi.mock('../src/lib/ui/toast', () => ({ toast: (m: string) => page.toast(m) }));
vi.mock('../src/lib/plot/colormap', () => ({ sgLut: () => null }));
vi.mock('../src/lib/audio/gesture', () => ({
  onPick: (_: unknown, f: (e: unknown) => void) => {
    page.clip = f;
  },
  pickAct: () => 'start',
}));
vi.mock('../src/lib/audio-input/audio-file', () => ({
  bindAudioFile: (o: unknown) => {
    page.file = o;
    return () => {};
  },
}));
vi.mock('../src/lib/audio-input/recorder', () => ({
  Recorder: class {
    on = false;
    get preparing() {
      return page.preparing;
    }
    stop = page.stop;
  },
  bindRecorder: () => {},
}));
vi.mock('../src/lib/ui/dom', async () => ({
  ...(await import('./helpers/fake-page')).fakeDom(),
  setText: (sel: string, v: string) => page.text.set(sel, v),
}));
vi.mock('../src/lib/ui/choice', async () => ({
  Choice: (await import('./helpers/fake-page')).fakeChoice(page.picks),
}));
vi.mock('../src/lib/ui/param', () => ({ ParamGroup: class {} }));
vi.mock('../src/lib/ui/theme', () => ({ cssVars: () => () => '' }));
vi.mock('../src/lib/ui/keep-height', () => ({ reserveHeight: () => {} }));
vi.mock('../src/tools/wavelet-denoise/fig', () => ({
  /* 目盛りは、書く文字（枠はタグの名前）で見分ける */
  el: (tag: string, _: unknown, text?: string) => text ?? tag,
  fx: () => '',
  paintGrid: () => {},
  wave: () => {},
}));
vi.mock('../src/tools/wavelet-denoise/deck', () => ({
  Deck: class {
    playing = false;
    sel = 0;
    constructor() {
      page.deck = this as never;
    }
    get dur() {
      return page.dur;
    }
    set(tracks: Float32Array[]) {
      page.tracks = tracks.length;
    }
    pos() {
      return 0;
    }
    ctx() {
      return null;
    }
    play() {
      page.played++;
      return Promise.resolve();
    }
  },
}));
vi.mock('../src/tools/wavelet-denoise/worker', () => ({ SC_F: [100], SC_HOP: 0.01 }));

/** 開いて、ワーカーへ頼んだ最後の依頼に結果を返せるようにする */
async function open() {
  const worker = stubWorker();
  vi.resetModules();
  await import('../src/tools/wavelet-denoise/client');
  const { $ } = await import('../src/lib/ui/dom');
  /* 計算中の表示の出し入れと、スカログラムの目盛りを消したかを記録する */
  let busy = false;
  $('#ab-busy').classList = {
    add: () => {
      busy = false;
    },
    remove: () => {
      busy = true;
    },
  } as never;
  const ticks: string[] = [];
  $('#sc-sb .ax').replaceChildren = (() => {
    ticks.length = 0;
  }) as never;
  $('#sc-sb .ax').append = ((t: string) => ticks.push(t)) as never;
  /* スカログラムの再生位置の線 */
  let head = '';
  $('#sc-phb').getAttribute = (() => head) as never;
  $('#sc-phb').setAttribute = ((_: string, v: string) => {
    head = v;
  }) as never;
  /* スカログラムの図の読み上げの名前 */
  const labels = ['', ''];
  ['#sc-sb', '#sc-sa'].forEach((s, i) => {
    $(s).setAttribute = ((_: string, v: string) => {
      labels[i] = v;
    }) as never;
  });
  const x = new Float32Array(8),
    sc = { d: x, cols: 1 };
  return {
    /** ためている依頼を送らせる */
    wait: () => vi.advanceTimersByTime(20),
    reply: () => {
      const data = {
        id: worker.id(),
        kind: 'dn',
        noisy: x,
        out: x,
        removed: x,
        sig: [],
        lam: [],
        keptJ: [],
        kept: 1,
        total: 1,
      };
      worker.send({ ...data, snrIn: 0, snrOut: 0, scBefore: sc, scAfter: sc });
    },
    fail: () => worker.fail(),
    gone: () => worker.gone(),
    /** 最後に頼んだ計算の番号 */
    lastId: () => worker.id(),
    pickSrc: (v: string) => page.picks.get('#ab-src')?.(v),
    pickClip: () => page.clip({ isTrusted: true }),
    pick: (sel: string, v: string) => page.picks.get(sel)?.(v),
    /** スカログラムの 2 つの見出し */
    headings: () => ['#sc-hb', '#sc-ha'].map((s) => page.text.get(s)),
    labels: () => [...labels],
    busy: () => busy,
    ticks: () => [...ticks],
    /** 長さ dur の音がある状態で 1 フレーム進め、再生位置の線を返す */
    frame: (dur: number) => {
      page.dur = dur;
      page.loop();
      return head;
    },
    /** 波形の再生位置の線を隠しているか */
    waveHead: () => $('#ab-ph').hidden,
    loadFile: () => {
      const o = page.file as FileOpts;
      o.take({ numberOfChannels: 1, sampleRate: 48000, getChannelData: () => new Float32Array(48000) }, 48000);
    },
  };
}

beforeEach(() => {
  page.played = 0;
  page.tracks = 0;
  page.dur = 0;
  page.text.clear();
  page.stop.mockClear();
  page.toast.mockClear();
  page.preparing = false;
  vi.useFakeTimers();
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('document', { addEventListener: () => {} });
  vi.stubGlobal('addEventListener', () => {});
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => {
    page.loop = f;
    return 0;
  });
  vi.stubGlobal('Node', { TEXT_NODE: 3 });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('雑音除去と圧縮の入力の切り替え', () => {
  it('マイクの準備中（録り始める前）に別の入力へ切り替えると、録音をやめる', async () => {
    const p = await open();
    p.pickSrc('mic');
    expect(page.stop).not.toHaveBeenCalled();
    p.pickSrc('file');
    expect(page.stop).toHaveBeenCalledTimes(1);
  });
  it('止まっている間にサンプル音源を選ぶと、その音がそろったら鳴らし始める', async () => {
    const p = await open();
    p.pickClip();
    p.wait();
    p.reply();
    expect(page.played).toBe(1);
  });
  it('音の無い入力へ切り替えると予約を解き、後でファイルを選んでも鳴らさない', async () => {
    const p = await open();
    p.wait();
    p.pickClip();
    p.pickSrc('file');
    p.wait();
    p.reply();
    p.loadFile();
    p.pickSrc('file');
    p.wait();
    p.reply();
    expect(page.played).toBe(0);
  });
  it('計算中に音の無い入力へ切り替えると、返事が届いたら計算中の表示を消す', async () => {
    const p = await open();
    p.wait();
    expect(p.busy()).toBe(true);
    p.pickSrc('file');
    p.wait();
    p.reply();
    expect(p.busy()).toBe(false);
  });
  it('音の無い入力へ切り替えると、聞き比べのボタンの数値と時間の目盛りを消し、周波数の軸と枠は残す', async () => {
    const p = await open();
    const hz = ['100', '300', '1k', '3k', '10k', 'Hz'];
    p.wait();
    p.reply();
    expect(p.ticks()).toEqual([...hz, '0', '1', '2', '3', '4 s', 'rect']);
    page.text.clear();
    p.pickSrc('file');
    p.wait();
    expect([0, 1, 2, 3].map((i) => page.text.get(`#ab-km${i}`))).toEqual(['', '', '', '']);
    expect(p.ticks()).toEqual([...hz, 'rect']);
  });
  it('音が無くなると、再生の頭にあるスカログラムの再生位置の線も消す', async () => {
    const p = await open();
    expect(p.frame(1)).not.toBe('');
    expect(p.frame(0)).toBe('');
  });
  it('音が無い間は、波形の左端の再生位置の線も隠し、音が戻れば出す', async () => {
    const p = await open();
    p.frame(0);
    expect(p.waveHead()).toBe(true);
    p.frame(1);
    expect(p.waveHead()).toBe(false);
    p.frame(0);
    expect(p.waveHead()).toBe(true);
  });
  it('マイクの準備中にサンプル音源を選んでも鳴らさない', async () => {
    const p = await open();
    page.preparing = true;
    p.pickClip();
    p.wait();
    p.reply();
    expect(page.played).toBe(0);
  });
  it('条件を変えて頼みをためている間に届いた結果は使わず、鳴らさない', async () => {
    const p = await open();
    p.wait();
    p.pickClip();
    page.picks.get('#p-clip')?.('pluck');
    p.reply();
    expect(page.played).toBe(0);
    expect(p.busy()).toBe(true);
    p.wait();
    p.reply();
    expect(page.played).toBe(1);
  });
  it('計算が落ちたら、計算中の表示と前の結果を消して知らせ、予約を解き、次の依頼は頼める', async () => {
    const p = await open();
    p.pickClip();
    p.wait();
    page.text.clear();
    p.fail();
    expect(p.busy()).toBe(false);
    expect(page.toast).toHaveBeenCalledTimes(1);
    expect(page.text.get('#ab-km1')).toBe('');
    p.pickSrc('test');
    p.wait();
    expect(p.busy()).toBe(true);
    p.reply();
    expect(p.busy()).toBe(false);
    expect(page.played).toBe(0);
  });
  it('Worker を読み込めなかったら、計算中の表示と前の結果を消して知らせ、以後は頼まずに知らせる', async () => {
    const p = await open();
    p.wait();
    p.reply();
    page.text.clear();
    p.pick('#p-rule', 'visu');
    p.wait();
    p.gone();
    expect(p.busy()).toBe(false);
    expect(page.toast).toHaveBeenLastCalledWith(CALC_GONE);
    expect(page.text.get('#ab-km1')).toBe('');
    const id = p.lastId();
    p.pick('#p-rule', 'sure');
    p.wait();
    expect(p.lastId()).toBe(id);
    expect(p.busy()).toBe(false);
    expect(page.toast).toHaveBeenCalledTimes(2);
  });
  it('頼む前に Worker の読み込みの失敗が届いても、頼まずに計算中を出さない', async () => {
    const p = await open();
    p.gone();
    p.wait();
    expect(p.lastId()).toBe(0);
    expect(p.busy()).toBe(false);
    expect(page.toast).toHaveBeenLastCalledWith(CALC_GONE);
  });
  it('計算が落ちた後に選んでいる音源をもう一度押すと、計算し直してから鳴らす', async () => {
    const p = await open();
    p.wait();
    p.fail();
    p.pickClip();
    p.wait();
    expect(p.busy()).toBe(true);
    p.reply();
    expect(page.played).toBe(1);
  });
  it('マイクの準備中は、再生ボタンなどでも鳴らし始めさせない', async () => {
    await open();
    expect(page.deck.blocked()).toBeFalsy();
    page.preparing = true;
    expect(page.deck.blocked()).toBe(true);
  });
  it('音の無い入力で目的や条件を替えると、スカログラムの見出しと図の名前も替える', async () => {
    const p = await open();
    p.wait();
    p.reply();
    p.pickSrc('file');
    p.wait();
    p.pick('#ab-mode', 'cp');
    p.wait();
    expect(p.headings()).toEqual(['原音', '圧縮後（ウェーブレット）']);
    expect(p.labels()).toEqual(['原音のスカログラム', '圧縮後（ウェーブレット）のスカログラム']);
    p.pick('#ab-b', 'dft');
    p.wait();
    expect(p.headings()).toEqual(['原音', '圧縮後（DFT）']);
    p.pick('#ab-mode', 'dn');
    p.wait();
    expect(p.headings()).toEqual(['雑音入り', '雑音除去後']);
    p.pick('#p-noise', 'none');
    p.wait();
    expect(p.headings()).toEqual(['処理の前', '雑音除去後']);
  });
  it('計算中に音の無い入力へ切り替えると、返事を待たずに前の音を止め、返事が届いても戻さない', async () => {
    const p = await open();
    p.wait();
    p.reply();
    expect(page.tracks).toBe(4);
    p.pick('#p-rule', 'visu');
    p.wait();
    p.pickSrc('file');
    p.wait();
    expect(page.tracks).toBe(0);
    expect(p.busy()).toBe(false);
    p.reply();
    expect(page.tracks).toBe(0);
    expect(p.busy()).toBe(false);
  });
  it('音の無い入力へ切り替えた後に前の計算が落ちても、知らせない', async () => {
    const p = await open();
    p.wait();
    p.pickSrc('file');
    p.wait();
    p.fail();
    expect(page.toast).not.toHaveBeenCalled();
    expect(p.busy()).toBe(false);
  });
  it('前の計算が返る前に音の無い入力から音のある入力へ戻すと、返事の後で頼み直す', async () => {
    const p = await open();
    p.wait();
    p.pickSrc('file');
    p.wait();
    p.pickSrc('test');
    p.wait();
    expect(p.busy()).toBe(true);
    p.reply();
    expect(page.tracks).toBe(0);
    expect(p.busy()).toBe(true);
    p.reply();
    expect(page.tracks).toBe(4);
  });
});
