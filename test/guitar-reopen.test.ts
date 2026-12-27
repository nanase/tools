/**
 * ギターのページを開き直したときの、弦長・表板の厚さ・胴の容積・穴の値と既定値。エントリポイント（client.ts）と
 * 入力の行（lib/ui/param.ts）・保存（lib/ui/store.ts）はそのまま読み込み、画面の部品と音だけを偽物にする
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ParamGroup } from '../src/lib/ui/param';

const KEY = 'settings:/tools/guitar/';

/** client.ts がモデルと図へ渡すもの */
const seen = vi.hoisted(() => ({}) as { V: Record<string, number>; P1: ParamGroup<string> });

vi.mock('../src/lib/ui/dom', async () => (await import('./helpers/fake-page')).fakeDom());
vi.mock('../src/lib/page/tool-page', () => ({ initToolPage: () => undefined }));
vi.mock('../src/lib/audio/room-panel', () => ({ bindRoom: () => () => undefined }));
vi.mock('../src/lib/ui/choice', () => {
  class Choice {
    value = '';
    set(): void {}
  }
  return { Choice, choice: () => new Choice() };
});
vi.mock('../src/tools/guitar/audio', () => ({
  GuitarAudio: class {
    vol(): void {}
  },
}));
vi.mock('../src/tools/guitar/model', () => ({
  createModel: ({ V }: { V: Record<string, number> }) => {
    seen.V = V;
    return { M: { G: null }, posAll: () => [], retune: () => undefined, rebuild: () => undefined };
  },
}));
vi.mock('../src/tools/guitar/view', () => ({
  createView: ({ P1 }: { P1: ParamGroup<string> }) => {
    seen.P1 = P1;
    const none = () => undefined;
    return { neck: { setPos: none }, neckBar: none, table: none, wave: { show: none } };
  },
}));
vi.mock('../src/tools/guitar/midi', () => ({ createMidi: () => undefined }));
vi.mock('../src/tools/guitar/chord-box', () => ({ createChordBox: () => ({}) }));
vi.mock('../src/tools/guitar/play', () => ({
  createPlay: () => ({ showLine: () => undefined, transport: { refresh: () => undefined } }),
}));

/** 保存値を置いてページを開き、保存した値を戻すマイクロタスクと、まとめて書く保存を済ませる */
async function openPage(saved: Record<string, unknown>) {
  const m = new Map([[KEY, JSON.stringify(saved)]]);
  vi.useFakeTimers();
  vi.stubGlobal('location', { pathname: '/tools/guitar/' });
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => m.set(k, v),
    removeItem: (k: string) => m.delete(k),
  });
  vi.stubGlobal('addEventListener', () => undefined);
  vi.resetModules();
  await import('../src/tools/guitar/client');
  await vi.runAllTimersAsync();
  const keys = ['L', 'h', 'V', 'dh'];
  const round = (x: number) => Number(x.toFixed(6));
  return {
    /** モデルが使う値（弦長 mm・厚さ mm・容積 L・穴 mm） */
    values: keys.map((k) => round(seen.V[k])),
    /** 行末の ↺ で戻す値 */
    defaults: keys.map((k) => round(seen.P1.def(k).v)),
    saved: JSON.parse(m.get(KEY) ?? '{}') as Record<string, unknown>,
  };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('開き直したときの弦長と胴の値', () => {
  it.each([
    ['保存が無い', {}, [650, 2.5, 13, 85]],
    ['スチール弦とドレッドノート', { set: 'steel', body: 'dread' }, [645, 2.9, 17.5, 100]],
    ['スチール弦とクラシックの胴', { set: 'steel', body: 'classical' }, [645, 2.5, 13, 85]],
    ['ナイロン弦とドレッドノート', { body: 'dread' }, [650, 2.9, 17.5, 100]],
  ])('%s: 値と既定値が弦のセットと胴の形に合う', async (_, saved, want) => {
    const page = await openPage(saved);
    expect(page.values).toEqual(want);
    expect(page.defaults).toEqual(want);
  });

  it('手で動かした値は、クラシックの値と同じでも残る', async () => {
    const page = await openPage({ set: 'steel', body: 'dread', 'p:L': 650, 'p:h': 2.5 });
    expect(page.values).toEqual([650, 2.5, 17.5, 100]);
    expect(page.defaults).toEqual([645, 2.9, 17.5, 100]);
    expect(page.saved).toMatchObject({ 'p:L': 650, 'p:h': 2.5 });
  });
});
