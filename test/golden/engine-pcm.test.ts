/**
 * 楽器の音を作る部分（DOM に依存しない Engine と Player）の出力を固定する。
 * 固定の筋書きで鳴らした音の性質（pcm.ts）をスナップショットと比べる。音を変えない組み直しの前後で、許容の中に収まること。
 * 音を意図して変えたときは、-u でスナップショットを書き直す（変えた理由をコミットに書く）
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DRUM_PART, Synth } from '../../src/lib/acoustics/fm/engine';
import { DRUM_DEFAULT, DRUM_TONES, GM_TONES } from '../../src/lib/acoustics/fm/tones';
import { bodyDesc, Engine as GuitarEngine } from '../../src/lib/acoustics/guitar/engine';
import { boardDesc, Engine as PianoEngine } from '../../src/lib/acoustics/piano/engine';
import { mulberry32, setRandomSource } from '../../src/lib/num/rng';
import { Engine as OrganEngine } from '../../src/tools/organ/engine';
import { Trumpet } from '../../src/tools/trumpet/instrument';
import { performPiece as trumpetPerform } from '../../src/tools/trumpet/perform';
import { Player as TrumpetPlayer } from '../../src/tools/trumpet/player';
import { pieceOf as trumpetPiece } from '../../src/tools/trumpet/score';
import { loadScore as trumpetScore } from '../../src/tools/trumpet/scores/load';
import { BODY_DEFAULT } from '../../src/tools/violin/body';
import { ViolinPlayer } from '../../src/tools/violin/player';
import { performPiece as violinPerform, pieceOf as violinPiece } from '../../src/tools/violin/score';
import { loadScore as violinScore } from '../../src/tools/violin/scores/load';
import { FS, rms } from '../helpers/audio';
import { expectAudio } from './pcm';
import { blocks, guitar, guitarPluck, ORGAN_WIND, organChord, piano, pianoStrike } from './setups';

/* 種のない乱数を固定する（音を作る部分は種付きの乱数だけを使うはずだが、紛れ込んでも揺れないように） */
beforeEach(() => setRandomSource(mulberry32(1)));
afterEach(() => setRandomSource(null));

describe('ピアノ', () => {
  /** C4・E4・G4 を打ち、ペダルを踏んで C2 を足し、鍵を離してからペダルを上げる */
  function play(fs: number): Float32Array[] {
    const P = piano(fs),
      e = new PianoEngine(fs, true),
      n = Math.round(0.8 * fs),
      L = new Float32Array(n),
      R = new Float32Array(n),
      held = new Set<number>(),
      hit = (key: number, v: number) => {
        held.add(key);
        e.strike(pianoStrike(P, key, v, held, fs));
      };
    e.setBoard(boardDesc(P.board));
    blocks(
      n,
      (i, len) => e.render(L, i, len, R),
      (i) => {
        const t = i / fs;
        if (i === 0) {
          hit(60, 2);
          hit(64, 1.5);
          hit(67, 1);
        }
        if (t >= 0.2 && t < 0.2 + 128 / fs) {
          e.setPedal(true);
          hit(36, 3);
        }
        if (t >= 0.4 && t < 0.4 + 128 / fs) for (const k of [60, 64, 67]) e.release(k);
        if (t >= 0.6 && t < 0.6 + 128 / fs) {
          e.setPedal(false);
          e.release(36);
        }
      },
    );
    return [L, R];
  }
  it('48 kHz', async () => {
    const [L, R] = play(FS);
    expect(rms(L)).toBeGreaterThan(1e-3);
    await expectAudio('engine/piano-48k', FS, [L, R]);
  });
  it('スマートフォンの 32 kHz', async () => {
    const [L, R] = play(32000);
    expect(rms(L)).toBeGreaterThan(1e-3);
    await expectAudio('engine/piano-32k', 32000, [L, R]);
  });
});

describe('ギター', () => {
  it('単音・共鳴あり・ビブラート・チョーキング・消音', async () => {
    const e = new GuitarEngine(FS, true),
      n = Math.round(0.8 * FS),
      L = new Float32Array(n),
      R = new Float32Array(n),
      C = [null, 1, 0, 2, 3, null];
    e.setBody(bodyDesc(guitar.body));
    blocks(
      n,
      (i, len) => e.render(L, i, len, R),
      (i) => {
        if (i === 0) e.pluck(guitarPluck(4, 3, [null], FS), -0.2, 1);
        if (i === 128 * 60) for (const si of [3, 2, 1]) e.pluck(guitarPluck(si, C[si] ?? 0, C, FS), 0.1 * si, 2 + si);
        if (i === 128 * 150) e.bend(1, 2 ** (1 / 12));
        if (i === 128 * 200) e.damp(4, 0.02, 1);
        if (i === 128 * 250) e.dampAll();
      },
    );
    expect(rms(L)).toBeGreaterThan(1e-3);
    await expectAudio('engine/guitar', FS, [L, R]);
  });
});

describe('オルガン', () => {
  it('フルー・リード・混合ストップ、スウェル、弁を閉じる', async () => {
    const e = new OrganEngine(FS, true),
      n = Math.round(0.8 * FS),
      L = new Float32Array(n),
      R = new Float32Array(n),
      on = organChord();
    e.setWind(ORGAN_WIND);
    blocks(
      n,
      (i, len) => e.render(L, i, len, R),
      (i) => {
        if (i === 0) for (const m of on) e.on(m);
        if (i === 128 * 120) e.setSwell(0.4);
        if (i === 128 * 200) for (const m of on.slice(0, 2)) e.off(m.id);
        if (i === 128 * 250) e.allOff();
      },
    );
    expect(rms(L)).toBeGreaterThan(1e-3);
    await expectAudio('engine/organ', FS, [L, R]);
  });
});

describe('FMシンセサイザ', () => {
  it('3 パートと打楽器、ベンド、コントロールチェンジ、ノートオフ', async () => {
    const s = new Synth(FS, GM_TONES[0], DRUM_DEFAULT),
      n = Math.round(0.8 * FS),
      L = new Float32Array(n),
      R = new Float32Array(n),
      bl = new Float32Array(128),
      br = new Float32Array(128);
    for (const [k, t] of Object.entries(DRUM_TONES)) s.drums.set(Number(k), t);
    s.parts[1].tone = GM_TONES[33];
    s.parts[2].tone = GM_TONES[48];
    blocks(
      n,
      (i, len) => {
        bl.fill(0);
        br.fill(0);
        s.render(bl, br, len);
        L.set(bl.subarray(0, len), i);
        R.set(br.subarray(0, len), i);
      },
      (i) => {
        if (i === 0) {
          for (const k of [60, 64, 67]) s.noteOn(0, k, 0.8);
          s.noteOn(1, 36, 0.9);
          s.noteOn(DRUM_PART, 36, 1);
          s.noteOn(DRUM_PART, 42, 0.6);
        }
        if (i === 128 * 80) {
          s.noteOn(2, 72, 0.7);
          s.noteOn(DRUM_PART, 38, 0.9);
          s.cc(2, 10, 20);
          s.cc(0, 7, 90);
          s.cc(0, 64, 127);
        }
        if (i === 128 * 150) {
          s.bend(2, 0.5);
          for (const k of [60, 64, 67]) s.noteOff(0, k);
        }
        if (i === 128 * 220) s.allOff();
      },
    );
    expect(rms(L)).toBeGreaterThan(1e-3);
    await expectAudio('engine/fm-synthesizer', FS, [L, R]);
  });
});

describe('ヴァイオリン', () => {
  it('曲の頭', async () => {
    const pc = violinPiece('chaconne'),
      perf = violinPerform(pc, await violinScore(pc.file), 'phrase', 1),
      pl = new ViolinPlayer(FS, BODY_DEFAULT),
      n = 512 * 100,
      L = new Float32Array(n),
      R = new Float32Array(n);
    pl.setVib({ on: true, cent: 50, hz: 5.9 });
    pl.setFeel(1, 0.03, { v: 1, f: 1, b: 1 });
    pl.setTune([0, 0, 0, 0]);
    pl.play(perf, 5, 0);
    for (let i = 0; i < n; i += 512) pl.render(L, R, i, 512);
    expect(rms(L)).toBeGreaterThan(1e-3);
    await expectAudio('engine/violin-piece', FS, [L, R]);
  });
  it('手で弾く', async () => {
    const pl = new ViolinPlayer(FS, BODY_DEFAULT),
      n = 512 * 60,
      L = new Float32Array(n),
      R = new Float32Array(n);
    pl.setVib({ on: false, cent: 50, hz: 5.9 });
    pl.setManual({ strings: [1, 2], stop: [0, 2, 0, 0], v: 0.3, F: 0.8, beta: 0.1, dir: 1 });
    for (let i = 0; i < n; i += 512) pl.render(L, R, i, 512);
    expect(rms(L)).toBeGreaterThan(1e-3);
    await expectAudio('engine/violin-manual', FS, [L, R]);
  });
});

describe('トランペット', () => {
  it('曲の頭', async () => {
    const pc = trumpetPiece('rejouissance'),
      perf = trumpetPerform(pc, await trumpetScore(pc.file), 1, 'phrase'),
      tr = new Trumpet(FS, { temp: 27, brass: 1, onAxis: true }),
      pl = new TrumpetPlayer(FS),
      y = new Float32Array(Math.round(0.8 * FS));
    tr.slides = true;
    tr.setTemp(27);
    pl.vib = true;
    pl.noiseAmp = 0.01;
    pl.start(perf.notes, 0);
    for (let i = 0; i < y.length; i++) y[i] = pl.step(tr);
    expect(rms(y)).toBeGreaterThan(1e-3);
    await expectAudio('engine/trumpet', FS, [y]);
  });
});
