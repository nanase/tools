/** 現在地を調べている間に別の地点を選んだとき（lib/geo/site.ts の locateHere と claimSite） */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { claimSite, decideSite, HERE_TEXT, locateHere, type Place } from '../../src/lib/geo/site';

type Ok = (p: { coords: { latitude: number; longitude: number; altitude: number | null } }) => void;

/** getCurrentPosition を呼ぶ側が終わらせるまで待つ偽の位置情報 */
function open() {
  const calls: { ok: Ok; ng: () => void }[] = [];
  vi.stubGlobal('navigator', {
    geolocation: { getCurrentPosition: (ok: Ok, ng: () => void) => calls.push({ ok, ng }) },
  });
  const said: string[] = [],
    set = vi.fn<(p: Place) => void>();
  const start = () => locateHere((t) => said.push(t), set);
  return { calls, said, set, start };
}
const found = { coords: { latitude: 35.6896, longitude: 139.6918, altitude: 12.4 } };
const tick = () => new Promise((r) => setTimeout(r, 20));

beforeEach(() => {
  /* 前の試験で残った待ちを片付ける: 観測地を決めた操作の番号を進める */
  decideSite();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('現在地を調べている間の選び直し', () => {
  it('別の地点を選んだら取得中の案内を消す', () => {
    const { said, start } = open();
    start();
    expect(said).toEqual([HERE_TEXT.busy]);
    decideSite();
    expect(said).toEqual([HERE_TEXT.busy, '']);
  });

  it('選んだあとに拒否や時間切れが届いても、失敗の案内を出さない', () => {
    const { calls, said, start } = open();
    start();
    decideSite();
    calls[0].ng();
    expect(said).toEqual([HERE_TEXT.busy, '']);
  });

  it('選んだあとに位置が届いても、案内も観測地も後から選んだ地点のまま', async () => {
    const { calls, said, set, start } = open();
    start();
    decideSite();
    calls[0].ok(found);
    await tick();
    expect(said).toEqual([HERE_TEXT.busy, '']);
    expect(set).not.toHaveBeenCalled();
  });

  it('選び直さなければ、失敗の案内を出し、そのあとに選んでも案内は消さない', () => {
    const { calls, said, start } = open();
    start();
    calls[0].ng();
    expect(said).toEqual([HERE_TEXT.busy, HERE_TEXT.denied]);
    decideSite();
    expect(said).toEqual([HERE_TEXT.busy, HERE_TEXT.denied]);
  });

  it('選び直さなければ、位置が届いて観測地にする', async () => {
    const { calls, said, set, start } = open();
    start();
    calls[0].ok(found);
    await vi.waitFor(() => expect(set).toHaveBeenCalledTimes(1));
    expect(said).toEqual([HERE_TEXT.busy, '']);
  });

  it('現在地をもう一度押したら、前の取得の失敗の案内は出さない', () => {
    const { calls, said, start } = open();
    start();
    start();
    expect(said).toEqual([HERE_TEXT.busy, HERE_TEXT.busy]);
    calls[0].ng();
    expect(said).toEqual([HERE_TEXT.busy, HERE_TEXT.busy]);
    calls[1].ng();
    expect(said).toEqual([HERE_TEXT.busy, HERE_TEXT.busy, HERE_TEXT.denied]);
  });

  it('現在地をもう一度押したら、前の取得が終わっても今の取得中の案内は消さない', async () => {
    const { calls, said, set, start } = open();
    start();
    start();
    calls[0].ok(found);
    await vi.waitFor(() => expect(set).toHaveBeenCalledTimes(1));
    expect(said).toEqual([HERE_TEXT.busy, HERE_TEXT.busy]);
  });

  it('失敗して終わった取得の登録は外れ、あとで選んでも呼ばれない', () => {
    const lostCalls = vi.fn();
    const claim = claimSite(lostCalls);
    claim.release();
    decideSite();
    expect(lostCalls).not.toHaveBeenCalled();
  });

  it('位置情報の取得が同期で例外を投げても、取得中の案内を残さず失敗の案内を出す', () => {
    const said: string[] = [];
    vi.stubGlobal('navigator', {
      geolocation: {
        getCurrentPosition: () => {
          throw new Error('SecurityError');
        },
      },
    });
    locateHere((t) => said.push(t), vi.fn());
    expect(said).toEqual([HERE_TEXT.busy, HERE_TEXT.denied]);
    /* 登録も外れ、あとで選んでも案内を消さない */
    decideSite();
    expect(said).toEqual([HERE_TEXT.busy, HERE_TEXT.denied]);
  });
});
