/**
 * ヴァイオリンの音の出口（src/tools/violin/audio.ts）の、曲の演奏中のフラグの試験。
 * 演奏中の間は、鳴らさない間に AudioContext を止めるタイマーが止めない。
 * 計算の Worker（synth.ts）のメッセージは曲の番号で見分け、前の曲のものは捨てる。
 * Worker が曲を始められないときは、フラグを下ろせるように知らせる。Worker が壊れたら、鳴らせないと知らせる
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ViolinAudio } from '../src/tools/violin/audio';
import { BODY_DEFAULT } from '../src/tools/violin/body';
import { PIECES, type Piece, type PieceData, performPiece } from '../src/tools/violin/score';
import { loadScore } from '../src/tools/violin/scores/load';
import type { SynthIn, UsedMsg } from '../src/tools/violin/synth';
import type { VnMsg } from '../src/tools/violin/worklet';
import { stubAudio } from './helpers/fake-audio';

let fakes: ReturnType<typeof stubAudio>;

beforeEach(() => {
  vi.useFakeTimers();
  fakes = stubAudio();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('ヴァイオリンの曲の演奏中のフラグ', () => {
  const open = async () => {
    const a = new ViolinAudio();
    await a.ready();
    const worker = fakes.workers[0],
      /* 頼んだ曲の番号（頼んだ順） */
      ids: number[] = [];
    worker.postMessage = (m?: SynthIn) => {
      if (m?.type === 'piece') ids.push(m.id);
    };
    const play = () => a.playPiece({} as Piece, {} as PieceData, 'plain', 1, null);
    /* Worker から n 番目に頼んだ曲のメッセージが届いたことにする */
    const tell = (type: 'piece' | 'done' | 'error', n = 0) =>
      worker.onmessage?.({ data: { type, id: ids[n], v: 'x', dur: 100, b0: 0, b1: 1, msg: 'x' } });
    return { a, ac: fakes.acs[0], worker, play, tell };
  };
  const start = async () => {
    const o = await open();
    o.play();
    return o;
  };

  it('曲を始めた知らせが届く前でも、AudioContext を止めない', async () => {
    const { ac } = await start();
    vi.advanceTimersByTime(90000);
    expect(ac.suspend).not.toHaveBeenCalled();
  });

  it('曲が終わった知らせのあとは、止める', async () => {
    const { ac, tell } = await start();
    tell('done');
    vi.advanceTimersByTime(30000);
    expect(ac.suspend).toHaveBeenCalledTimes(1);
  });

  it('曲を始められなかった知らせのあとは、止める', async () => {
    const { ac, tell } = await start();
    tell('error');
    vi.advanceTimersByTime(30000);
    expect(ac.suspend).toHaveBeenCalledTimes(1);
  });

  it('演奏中の曲の途中の error では、止めない', async () => {
    const { ac, worker, tell } = await start();
    tell('piece');
    worker.onmessage?.({ data: { type: 'error', msg: 'x' } });
    vi.advanceTimersByTime(90000);
    expect(ac.suspend).not.toHaveBeenCalled();
  });

  it('曲を頼んだあとで Worker の読み込みに失敗したら、止める', async () => {
    const { ac, worker } = await start();
    worker.onerror?.();
    vi.advanceTimersByTime(30000);
    expect(ac.suspend).toHaveBeenCalledTimes(1);
  });

  it('Worker の読み込みに失敗したあとで曲を頼んでも、止める', async () => {
    const a = new ViolinAudio();
    await a.ready();
    fakes.workers[0].onerror?.();
    a.playPiece({} as Piece, {} as PieceData, 'plain', 1, null);
    vi.advanceTimersByTime(30000);
    expect(fakes.acs[0].suspend).toHaveBeenCalledTimes(1);
  });

  it('壊れた Worker から曲を始めた知らせが届いても、止める', async () => {
    const { ac, worker, play, tell } = await open();
    worker.onerror?.();
    play();
    tell('piece');
    vi.advanceTimersByTime(30000);
    expect(ac.suspend).toHaveBeenCalledTimes(1);
  });

  it('曲をやめたあとは、止める', async () => {
    const { a, ac } = await start();
    a.stopPiece();
    vi.advanceTimersByTime(30000);
    expect(ac.suspend).toHaveBeenCalledTimes(1);
  });

  it('曲をやめたあとで、その曲を始めた知らせが届いても、止める', async () => {
    const { a, ac, tell } = await start(),
      onPiece = vi.fn();
    a.onPiece = onPiece;
    a.stopPiece();
    tell('piece');
    vi.advanceTimersByTime(30000);
    expect(ac.suspend).toHaveBeenCalledTimes(1);
    expect(onPiece).not.toHaveBeenCalled();
  });

  it('前の曲が終わった知らせが次の曲を頼んだあとに届いても、次の曲は演奏中のまま', async () => {
    const { a, ac, play, tell } = await start(),
      onDone = vi.fn();
    a.onDone = onDone;
    a.stopPiece();
    play();
    tell('done', 0);
    vi.advanceTimersByTime(90000);
    expect(onDone).not.toHaveBeenCalled();
    expect(ac.suspend).not.toHaveBeenCalled();
    tell('done', 1);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('前の曲を始められなかった知らせが次の曲を頼んだあとに届いても、何もしない', async () => {
    const { a, ac, play, tell } = await start(),
      onError = vi.fn();
    a.onError = onError;
    a.stopPiece();
    play();
    tell('error', 0);
    vi.advanceTimersByTime(90000);
    expect(onError).not.toHaveBeenCalled();
    expect(ac.suspend).not.toHaveBeenCalled();
  });
});

describe('ヴァイオリンの計算の Worker が壊れたとき', () => {
  it('知らせて、それより後は鳴らせないと返す', async () => {
    const a = new ViolinAudio(),
      onBroken = vi.fn();
    a.onBroken = onBroken;
    expect(await a.ready()).toBe(true);
    fakes.workers[0].onerror?.();
    expect(onBroken).toHaveBeenCalledTimes(1);
    expect(a.broken).toBe(true);
    expect(await a.ready()).toBe(false);
  });

  it('弓を当てている間に壊れたら、止める', async () => {
    const a = new ViolinAudio();
    await a.ready();
    a.manual({ strings: [1], stop: [0, 0, 0, 0], v: 0.2, F: 0.5, beta: 0.1, dir: 1 });
    fakes.workers[0].onerror?.();
    vi.advanceTimersByTime(30000);
    expect(fakes.acs[0].suspend).toHaveBeenCalledTimes(1);
  });
});

describe('ヴァイオリンの曲を始められなかったとき・初期化に失敗したとき', () => {
  const open = async () => {
    const a = new ViolinAudio(),
      onPieceFail = vi.fn(),
      onError = vi.fn(),
      onBroken = vi.fn(),
      onFrames = vi.fn();
    Object.assign(a, { onPieceFail, onError, onBroken, onFrames });
    await a.ready();
    const worker = fakes.workers[0],
      tell = (data: object) => worker.onmessage?.({ data });
    return { a, tell, onPieceFail, onError, onBroken, onFrames };
  };

  it('演奏中の曲を始められなかった知らせは、曲の失敗として渡す', async () => {
    const { a, tell, onPieceFail, onError } = await open();
    a.playPiece({} as Piece, {} as PieceData, 'plain', 1, null);
    tell({ type: 'error', msg: 'x', id: 1 });
    expect(onPieceFail).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
  });

  it('初期化に失敗したら、それより後は鳴らせないと返し、あとの知らせは使わない', async () => {
    const { a, tell, onBroken, onFrames } = await open();
    tell({ type: 'error', msg: 'x', fatal: true });
    tell({ type: 'frames', frames: [] });
    expect(onBroken).toHaveBeenCalledTimes(1);
    expect(onFrames).not.toHaveBeenCalled();
    expect(await a.ready()).toBe(false);
  });
});

describe('ヴァイオリンの計算の Worker', () => {
  it('初期化に失敗したあとで曲を頼まれたら、同じ理由の error を返す', async () => {
    const scope: { onmessage?: (e: { data: SynthIn }) => void } = {},
      post = vi.fn();
    vi.stubGlobal('self', scope);
    vi.stubGlobal('postMessage', post);
    vi.resetModules();
    await import('../src/tools/violin/synth');
    /* 胴が壊れていて、初期化が例外になる */
    scope.onmessage?.({ data: { type: 'init', fs: 48000 } as SynthIn });
    expect(post).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'error', fatal: true }));
    const failed = post.mock.lastCall?.[0];
    post.mockClear();
    scope.onmessage?.({ data: { type: 'piece', id: 7 } as SynthIn });
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenLastCalledWith({ type: 'error', msg: failed.msg, id: 7 });
  });

  it('曲を始めた知らせと終わった知らせに、頼まれた曲の番号を付ける', async () => {
    const scope: { onmessage?: (e: { data: SynthIn }) => void } = {},
      post = vi.fn(),
      sent = { epoch: 0, got: 0 },
      port: { onmessage?: (e: { data: UsedMsg }) => void; postMessage: (m: VnMsg) => void } = {
        postMessage: (m) => {
          if (m.type === 'flush') Object.assign(sent, { epoch: m.epoch, got: 0 });
          else if (m.type === 'audio') sent.got += m.L.length;
        },
      };
    vi.stubGlobal('self', scope);
    vi.stubGlobal('postMessage', post);
    vi.resetModules();
    await import('../src/tools/violin/synth');
    const piece = PIECES[0],
      data = await loadScore(piece.file),
      perf = performPiece(piece, data, 'plain', 1),
      told = (type: string) => post.mock.calls.map(([m]) => m).filter((m) => m.type === type);
    scope.onmessage?.({ data: { type: 'port', port: port as unknown as MessagePort } });
    scope.onmessage?.({ data: { type: 'init', fs: 48000, body: BODY_DEFAULT, vib: { on: false, cent: 0, hz: 6 } } });
    /* 曲の終わりから弾いて、すぐ終わらせる */
    scope.onmessage?.({
      data: { type: 'piece', id: 3, piece, data, expr: 'plain', tempo: 1, beat: perf.beat(perf.end) },
    });
    scope.onmessage?.({ data: { type: 'retempo', expr: 'plain', tempo: 1 } });
    expect(told('piece').map((m) => m.id)).toEqual([3, 3]);
    for (let i = 0; i < 100 && !told('done').length; i++)
      port.onmessage?.({ data: { type: 'used', epoch: sent.epoch, got: sent.got, queued: 0, under: 0 } });
    expect(told('done')).toEqual([{ type: 'done', id: 3 }]);
  });

  /* 初期化した Worker。fail を true にする間は、音を送るところで例外になる */
  const openSynth = async () => {
    const scope: { onmessage?: (e: { data: SynthIn }) => void } = {},
      post = vi.fn(),
      state = { fail: false, audio: 0, epoch: 0, got: 0 },
      port: { onmessage?: (e: { data: UsedMsg }) => void; postMessage: (m: VnMsg) => void } = {
        postMessage: (m) => {
          if (m.type !== 'audio') return;
          if (state.fail) throw new Error('x');
          state.audio++;
          state.got += m.L.length;
        },
      };
    vi.stubGlobal('self', scope);
    vi.stubGlobal('postMessage', post);
    vi.resetModules();
    await import('../src/tools/violin/synth');
    scope.onmessage?.({ data: { type: 'port', port: port as unknown as MessagePort } });
    scope.onmessage?.({ data: { type: 'init', fs: 48000, body: BODY_DEFAULT, vib: { on: false, cent: 0, hz: 6 } } });
    /* AudioWorklet が送った分を鳴らし終えたと知らせてくる */
    const used = () => port.onmessage?.({ data: { type: 'used', epoch: 0, got: state.got, queued: 0, under: 0 } });
    const errors = () => post.mock.calls.map(([m]) => m).filter((m) => m.type === 'error');
    return { state, used, errors };
  };

  it('音を作る途中の例外は知らせて、次からは音を作る', async () => {
    const { state, used, errors } = await openSynth();
    state.fail = true;
    expect(used).not.toThrow();
    expect(errors()).toEqual([{ type: 'error', msg: 'Error: x', fatal: false }]);
    state.fail = false;
    const n = state.audio;
    used();
    expect(state.audio).toBeGreaterThan(n);
  });

  it('音を作るのが続けて失敗したら、もう作れないと知らせる', async () => {
    const { state, used, errors } = await openSynth();
    const fail = (fail: boolean) => {
      state.fail = fail;
      used();
    };
    for (const x of [true, true, false, true, true, true]) fail(x);
    expect(errors().map((m) => m.fatal)).toEqual([false, false, false, false, true]);
    /* そのあとは作るのを試さない */
    fail(true);
    expect(errors()).toHaveLength(5);
  });

  it('初期化の前のほかの知らせには、何も返さない', async () => {
    const scope: { onmessage?: (e: { data: SynthIn }) => void } = {},
      post = vi.fn();
    vi.stubGlobal('self', scope);
    vi.stubGlobal('postMessage', post);
    vi.resetModules();
    await import('../src/tools/violin/synth');
    scope.onmessage?.({ data: { type: 'stopPiece' } });
    scope.onmessage?.({ data: { type: 'mute' } });
    expect(post).not.toHaveBeenCalled();
  });
});
