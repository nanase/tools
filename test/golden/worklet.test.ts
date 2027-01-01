/**
 * 楽器の AudioWorklet を Node で動かし、出力と主スレッドへ送るものを固定する（土台は worklet-scope.ts）。
 * 予約の時刻・残響・届いた順の扱いまで含めて、ブラウザで鳴る音と同じ計算を通す
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DRUM_PART } from '../../src/lib/acoustics/fm/engine';
import { isCarrier, type Patch } from '../../src/lib/acoustics/fm/synth';
import { GM_TONES } from '../../src/lib/acoustics/fm/tones';
import { bodyDesc } from '../../src/lib/acoustics/guitar/engine';
import { sendSpec } from '../../src/lib/acoustics/piano/send';
import { reverbSpec, roomOf } from '../../src/lib/audio/reverb';
import { BEND, CC, OFF, ON, PC } from '../../src/lib/music/smf';
import { mulberry32, setRandomSource } from '../../src/lib/num/rng';
import { PRESETS } from '../../src/tools/fm-synth/presets';
import { slideNoise } from '../../src/tools/guitar/noise';
import { performPiece as trumpetPerform } from '../../src/tools/trumpet/perform';
import { pieceOf as trumpetPiece } from '../../src/tools/trumpet/score';
import { loadScore as trumpetScore } from '../../src/tools/trumpet/scores/load';
import { BODY_DEFAULT } from '../../src/tools/violin/body';
import { ViolinPlayer } from '../../src/tools/violin/player';
import { FS, rms } from '../helpers/audio';
import { expectAudio } from './pcm';
import { guitar, guitarPluck, ORGAN_WIND, organChord, organPipes, piano, pianoStrike } from './setups';
import { Worklet } from './worklet-scope';

const ROOM = reverbSpec(roomOf('hall'), 6);

/* 土台が globalThis に名前を置いてから読み込む（静的な import だと並べ替えで先に評価されうる） */
beforeAll(async () => {
  await import('../../src/lib/acoustics/piano/worklet');
  await import('../../src/lib/acoustics/guitar/worklet');
  await import('../../src/tools/organ/worklet');
  await import('../../src/lib/acoustics/fm/worklet');
  await import('../../src/tools/fm-synth/worklet');
  await import('../../src/tools/violin/worklet');
  await import('../../src/tools/trumpet/worklet');
});
beforeEach(() => setRandomSource(mulberry32(1)));
afterEach(() => {
  setRandomSource(null);
  vi.restoreAllMocks();
});

describe('ピアノ', () => {
  it('予約した打鍵・ペダル・鍵を離す、止めた後の古い打鍵は捨てる', async () => {
    const r = piano(FS),
      w = new Worklet('piano-model', FS),
      held = new Set<number>();
    let n = 0;
    const hit = (key: number, v: number, at: number, gen: number) => {
      held.add(key);
      w.send({ type: 'strike', at, h: pianoStrike(r, key, v, held), id: r.engine.id, gen, n: ++n });
    };
    w.send({ type: 'spec', q: r.engine, send: sendSpec(r.board.d.send, FS) });
    w.send({ type: 'room', r: ROOM });
    hit(60, 2, 0, 0);
    hit(64, 1.5, 0.05, 0);
    hit(67, 1, 0.1, 0);
    w.send({ type: 'pedal', at: 0.2, on: true });
    hit(36, 3, 0.2, 0);
    for (const k of [60, 64, 67]) w.send({ type: 'release', at: 0.4, key: k, n });
    w.send({ type: 'pedal', at: 0.5, on: false });
    const [L, R] = w.run(Math.round(0.8 * FS), 2, (f) => {
      if (f === 128 * 210) {
        w.send({ type: 'stop', tau: 0.05, gen: 1 });
        hit(72, 2, 0.6, 0);
        hit(48, 2, 0.6, 1);
      }
    });
    expect(rms(L)).toBeGreaterThan(1e-3);
    await expectAudio('worklet/piano', FS, [L, R]);
  });

  /** 鍵 60 を打ったあとの 1 秒のうち、後ろの 0.3 秒の大きさ。send は打鍵を届ける前に送るもの */
  const tail = (n: number, at: number, before: (w: Worklet) => void): number => {
    const r = piano(FS),
      w = new Worklet('piano-model', FS);
    w.send({ type: 'spec', q: r.engine, send: sendSpec(r.board.d.send, FS) });
    before(w);
    w.run(1280);
    w.send({ type: 'strike', at, h: pianoStrike(r, 60, 2, new Set([60])), id: r.engine.id, gen: 0, n });
    return rms(w.run(FS)[0].subarray(Math.round(0.7 * FS)));
  };
  it('打鍵の計算より先に離す合図が届いても、離した鍵のダンパーは下りる', () => {
    const held = tail(1, 0, () => undefined);
    expect(held).toBeGreaterThan(1e-4);
    expect(tail(1, 0, (w) => w.send({ type: 'release', at: 0, key: 60, n: 1 }))).toBeLessThan(held / 10);
    expect(tail(1, 0, (w) => w.send({ type: 'releaseAll', at: 0, n: 1 }))).toBeLessThan(held / 10);
    /* 離したあとで頼んだ打鍵と、離したときより後の時刻に予約してあった打鍵は、そのまま鳴る */
    expect(tail(2, 0, (w) => w.send({ type: 'release', at: 0, key: 60, n: 1 }))).toBeCloseTo(held, 12);
    expect(tail(1, 0.1, (w) => w.send({ type: 'release', at: 0, key: 60, n: 1 }))).toBeGreaterThan(held / 2);
  });
  it('残響を切って入れ直しても、切る前の音は混ざらない', () => {
    const r = piano(FS),
      w = new Worklet('piano-model', FS);
    w.send({ type: 'spec', q: r.engine, send: sendSpec(r.board.d.send, FS) });
    w.send({ type: 'room', r: ROOM });
    w.send({ type: 'strike', at: 0, h: pianoStrike(r, 60, 2, new Set([60])), id: r.engine.id, gen: 0, n: 1 });
    w.run(12800);
    w.send({ type: 'room', r: { ...ROOM, off: true } });
    w.send({ type: 'stop', tau: 0.005, gen: 1 });
    w.run(FS);
    w.send({ type: 'room', r: ROOM });
    expect(rms(w.run(FS / 2)[0])).toBe(0);
  });
});

describe('ギター', () => {
  it('予約した撥弦・チョーキング・擦れる音・消音、一時停止で予約を消す', async () => {
    const w = new Worklet('guitar-model', FS),
      C = [null, 1, 0, 2, 3, null];
    w.send({ type: 'body', d: bodyDesc(guitar.body) });
    w.send({ type: 'room', r: ROOM });
    w.send({ type: 'pluck', at: 0, p: guitarPluck(4, 3, [null], FS), pan: -0.2, id: 1 });
    for (const si of [3, 2, 1])
      w.send({ type: 'pluck', at: 0.1 + 0.02 * si, p: guitarPluck(si, C[si] ?? 0, C, FS), pan: 0.1 * si, id: 2 + si });
    w.send({ type: 'bend', at: 0.35, si: 1, r: 2 ** (1 / 12) });
    w.send({
      type: 'noise',
      at: 0.4,
      si: 5,
      buf: slideNoise({ wound: true, pw: 0.3e-3, fL: 500, dur: 0.1, level: 1, seed: 1, dist: 0.05 }, FS),
      pan: 0,
    });
    w.send({ type: 'damp', at: 0.5, si: 4, tau: 0.02, id: 1 });
    w.send({ type: 'pluck', at: 0.7, p: guitarPluck(0, 0, [null], FS), pan: 0.3, id: 9 });
    const [L, R] = w.run(Math.round(0.8 * FS), 2, (f) => {
      if (f === 128 * 230) w.send({ type: 'cancel' });
      if (f === 128 * 250) w.send({ type: 'stop', tau: 0.03 });
    });
    expect(rms(L)).toBeGreaterThan(1e-3);
    await expectAudio('worklet/guitar', FS, [L, R]);
  });
});

describe('オルガン', () => {
  it('弁の開閉とスウェル、弁を開いたストップの知らせ', async () => {
    /* 計算の重さの測定（Date.now）を止める。重さで管の数の上限が変わらないように */
    vi.spyOn(Date, 'now').mockReturnValue(0);
    const w = new Worklet('organ-model', FS),
      ch = organChord();
    w.send({ type: 'wind', w: ORGAN_WIND });
    w.send({ type: 'room', r: ROOM });
    w.send({ type: 'on', at: 0, p: ch.slice(0, 2) });
    w.send({ type: 'on', at: 0.1, p: ch.slice(2) });
    w.send({ type: 'swell', s: 0.5 });
    w.send({ type: 'off', at: 0.4, ids: ch.slice(0, 1).map((m) => m.id) });
    w.send({ type: 'on', at: 0.45, p: organPipes('f4', 72) });
    w.send({ type: 'release', at: 0.6 });
    const [L, R] = w.run(Math.round(0.8 * FS));
    expect(rms(L)).toBeGreaterThan(1e-3);
    await expectAudio('worklet/organ', FS, [L, R], w.sent);
  });
});

describe('FMシンセサイザ', () => {
  it('予約した出来事・音色の差し替え・パートの設定・残響・移調', async () => {
    const w = new Worklet('fm-synthesizer', FS),
      ev = (at: number, k: number, ch: number, a: number, v: number) =>
        w.send({ type: 'ev', at, src: 0, e: { k, ch, a, v } });
    w.send({ type: 'room', spec: ROOM });
    w.send({ type: 'part', part: 1, vol: -6, pan: -0.5, mute: false, rev: 0.4 });
    w.send({ type: 'gm', prog: 33, tone: GM_TONES[38] });
    ev(0, PC, 1, 33, 0);
    ev(0, PC, 2, 48, 0);
    for (const k of [60, 64, 67]) ev(0.01, ON, 0, k, 100);
    ev(0.01, ON, 1, 36, 110);
    ev(0.05, ON, DRUM_PART, 36, 120);
    ev(0.15, ON, DRUM_PART, 42, 80);
    ev(0.2, ON, 2, 72, 90);
    ev(0.25, CC, 2, 10, 20);
    ev(0.3, BEND, 2, 0, 0.5);
    for (const k of [60, 64, 67]) ev(0.4, OFF, 0, k, 0);
    w.send({ type: 'transpose', semis: 2 });
    ev(0.45, ON, 0, 62, 100);
    const [L, R] = w.run(Math.round(0.8 * FS), 2, (f) => {
      if (f === 128 * 200) w.send({ type: 'stop' });
    });
    expect(rms(L)).toBeGreaterThan(1e-3);
    await expectAudio('worklet/fm-synthesizer', FS, [L, R]);
  });
});

describe('FM音源', () => {
  /** プリセットを、画面の値から作るのと同じ形の音色にする */
  const patchOf = (i: number): Patch => {
    const p = PRESETS[i];
    return {
      alg: p.alg,
      fb: p.fb,
      w: p.ops.map((o) => o.w),
      r: p.ops.map((o) => o.r),
      a: p.ops.map((o, k) => (isCarrier(p.alg, k) ? 10 ** (o.l / 20) : o.i)),
      norm: true,
      dt: p.ops.map((o) => o.dt),
      env: p.ops.map((o) => ({ ar: o.ar, dr: o.dr, sl: o.sl / 100, rr: o.rr })),
    };
  };
  it('再生ボタンの音と、予約した音・音色の差し替え・エンベロープの知らせ', async () => {
    const w = new Worklet('fm-synth', FS);
    w.send({ type: 'patch', p: patchOf(1) });
    w.send({ type: 'hand', f0: 220, vel: 0.8, on: true });
    w.send({ type: 'on', id: 1, f0: 261.63, vel: 0.9, at: 0.05 });
    w.send({ type: 'on', id: 2, f0: 329.63, vel: 0.7, at: 0.1 });
    w.send({ type: 'off', id: 1, at: 0.3 });
    w.send({ type: 'on', id: 1, f0: 392, vel: 1, at: 0.35 });
    const [y] = w.run(Math.round(0.8 * FS), 1, (f) => {
      if (f === 128 * 75) w.send({ type: 'hand', f0: 220, vel: 0.8, on: false });
      if (f === 128 * 150) w.send({ type: 'patch', p: patchOf(2) });
      if (f === 128 * 220) w.send({ type: 'panic' });
    });
    expect(rms(y)).toBeGreaterThan(1e-3);
    await expectAudio('worklet/fm-synth', FS, [y], w.sent);
  });
});

describe('ヴァイオリン', () => {
  it('作った音を順に鳴らし、区切りを変えたら前の音を消して入れ替える、届くのが遅れたら途切れる', async () => {
    const pl = new ViolinPlayer(FS, BODY_DEFAULT),
      w = new Worklet('violin-model', FS);
    pl.setVib({ on: true, cent: 50, hz: 5.9 });
    pl.setManual({ strings: [2], stop: [0, 0, 3, 0], v: 0.3, F: 0.8, beta: 0.1, dir: 1 });
    w.send({ type: 'room', r: ROOM });
    let epoch = 0,
      made = 0,
      /** この標本の番号まで送らない（Worker が区切りの変更を受けて作り直すまでの遅れ） */
      hold = 0;
    /** 計算用の Worker の代わり: 0.15 s 先まで 512 標本ずつ作って送る */
    const pump = (frame: number) => {
      if (frame < hold) return;
      while (made < frame + 0.15 * FS) {
        const L = new Float32Array(512),
          R = new Float32Array(512),
          at = pl.count;
        pl.render(L, R, 0, 512);
        w.send({ type: 'audio', epoch, at, L, R });
        made += 512;
      }
    };
    const [L, R] = w.run(Math.round(0.8 * FS), 2, (f) => {
      if (f === 128 * 150) {
        epoch = 1;
        w.send({ type: 'flush', epoch });
        pl.setManual({ strings: [0], stop: [4, 0, 0, 0], v: 0.4, F: 1, beta: 0.12, dir: -1 });
        /* 作り直すまでの間は届かず、ワークレットの手持ちが尽きて途切れる */
        hold = f + 0.02 * FS;
        made = hold;
      }
      if (f >= 128 * 300) return;
      pump(f);
    });
    expect(rms(L)).toBeGreaterThan(1e-3);
    await expectAudio('worklet/violin', FS, [L, R], w.sent);
  });
});

describe('トランペット', () => {
  it('曲の頭・設定の変更・止める、図の写し取り', async () => {
    const pc = trumpetPiece('rejouissance'),
      perf = trumpetPerform(pc, await trumpetScore(pc.file), 1, 'phrase'),
      w = new Worklet('trumpet-model', FS);
    w.send({
      type: 'init',
      pts: new Float32Array(0),
      opts: { temp: 27, brass: 1, onAxis: true, vib: true, noise: 0.01, slides: true },
    });
    w.send({ type: 'room', r: ROOM });
    w.send({ type: 'piece', notes: perf.notes, from: 0 });
    const [L, R] = w.run(Math.round(0.8 * FS), 2, (f) => {
      if (f === 128 * 200) w.send({ type: 'opts', opts: { temp: 20, vib: false } });
      if (f === 128 * 260) w.send({ type: 'stopPiece' });
    });
    expect(rms(L)).toBeGreaterThan(1e-3);
    await expectAudio('worklet/trumpet', FS, [L, R], w.sent);
  });
});
