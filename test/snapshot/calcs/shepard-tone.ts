/**
 * shepard-tone の計算の固定。shepard.ts の全部: 高さと周波数の変換・山の形・音名・和音と音色の表・
 * Shepard（位置と速さの進め方・鳴っている音の一覧・音量の目安・標本の生成・音色と和音の切り替え・止め方）・残響のインパルス応答。
 * 標本化周波数は 8 kHz にして短く回す。audio・worklet（音を出す部分）・fig・params・client は対象外
 */
import {
  CHORDS,
  type ChordId,
  envAt,
  F_MIN,
  hzOf,
  N_OCT,
  noteOf,
  octOf,
  roomIr,
  Shepard,
  TIMBRES,
  type TimbreId,
  type Voice,
} from '../../../src/tools/shepard-tone/shepard';
import type { Scenes } from '../support';

const FS = 8000;
const chordIds = Object.keys(CHORDS) as ChordId[];
const timbreIds = Object.keys(TIMBRES) as TimbreId[];

/** 状態を整えた Shepard */
function make(o: { chord?: ChordId; timbre?: TimbreId } & Partial<Shepard> = {}): Shepard {
  const { chord = 'major', timbre = 'sine', ...rest } = o,
    s = new Shepard(FS);
  s.setChord(CHORDS[chord].s);
  s.setTimbre(timbre);
  Object.assign(s, rest);
  return s;
}
/** sec 秒を 1024 標本ずつ回して全部返す */
function run(s: Shepard, sec: number): Float32Array {
  const out = new Float32Array(Math.floor(sec * FS));
  for (let i = 0; i < out.length; i += 1024) {
    const b = new Float32Array(Math.min(1024, out.length - i));
    s.render(b, b.length);
    out.set(b, i);
  }
  return out;
}
/** 鳴っている音の一覧を、高さ順に並べた短い文字にする */
const voiceText = (v: Voice[]): string[] =>
  [...v]
    .sort((a, b) => a.id - b.id)
    .map(
      (x) => `${x.id}:pc${x.pc}${x.fund ? 'F' : ''} x${Math.round(x.x * 1e4) / 1e4} a${Math.round(x.a * 1e4) / 1e4}`,
    );

const scenes: Scenes = {
  'shepard/定数と表': () => ({
    F_MIN,
    N_OCT,
    chords: CHORDS,
    timbres: Object.fromEntries(timbreIds.map((t) => [t, { name: TIMBRES[t].name, p: TIMBRES[t].p }])),
  }),
  'shepard/envAt 山の形': () =>
    [
      [4.5, 4.5, 9],
      [4.5, 0, 9],
      [4.5, 9, 9],
      [4.5, 4.5 + 4.5 - 1e-9, 9],
      [4.5, 2.25, 9],
      [4.5, 6.75, 9],
      [4, 2, 3],
      [4, 2, 0.5],
      [4, 4.2, 3],
    ].map(([c, x, w]) => envAt(x, c, w)),
  'shepard/octOf hzOf': () => ({
    oct: [27.5, 55, 440, 880, 14080, 20, 1].map((f) => octOf(f)),
    hz: [0, 1, 4, 9, -1, 4.5, 0.25].map((x) => hzOf(x)),
    round: [27.5, 261.6256, 1000].map((f) => hzOf(octOf(f))),
  }),
  'shepard/noteOf': () => [0, 0.4, 0.5, 0.6, 3, 11.49, 12, 23.5, -1, -0.5, -13.3, 100.2].map((p) => noteOf(p)),

  'shepard/voices 和音 × 音色': () =>
    Object.fromEntries(
      chordIds.flatMap((c) =>
        (['sine', 'strings', 'bell'] as TimbreId[]).map((t) => {
          const s = make({ chord: c, timbre: t }),
            v = s.voices(0);
          return [`${c} ${t}`, { n: v.length, sum: v.reduce((a, x) => a + x.a, 0), first: voiceText(v).slice(0, 4) }];
        }),
      ),
    ),
  'shepard/voices 全音の一覧': () => voiceText(make({ chord: 'major', timbre: 'organ' }).voices(0)),
  'shepard/voices 位置の違い': () =>
    [0, 0.5, 3, 11.99, 12, 25.3, -7].map((p) => {
      const v = make({ chord: 'minor', timbre: 'tri' }).voices(p);
      return { p, n: v.length, sum: v.reduce((a, x) => a + x.a, 0), text: voiceText(v).slice(0, 3) };
    }),
  'shepard/voices 山の位置と幅': () =>
    [
      [4.5, 9],
      [4.5, 3],
      [2, 3],
      [7, 4],
      [4.5, 0.5],
    ].map(([center, width]) => {
      const v = make({ center, width, timbre: 'saw' }).voices(1.5);
      return { center, width, n: v.length, sum: v.reduce((a, x) => a + x.a, 0), text: voiceText(v).slice(0, 3) };
    }),
  'shepard/voices 既定の位置': () => {
    const s = make({ timbre: 'sine' });
    s.start(5.5);
    return voiceText(s.voices());
  },
  'shepard/shown gate': () => {
    const s = make({ stepped: false });
    s.pos = 3.4;
    const a = { shown: s.shown(), gate: s.gate() };
    s.stepped = true;
    s.vel = 1;
    const b = { shown: s.shown(), gates: [3, 3.04, 3.2, 3.4, 3.5, 3.6, 3.86, 3.95].map((p) => s.gate(p)) };
    s.vel = -1;
    const c = { gates: [3, 3.04, 3.2, 3.4, 3.5, 3.6, 3.86, 3.95].map((p) => s.gate(p)) };
    s.vel = 0.01;
    return { a, b, c, slow: s.gate(3.5) };
  },
  'shepard/advance 速さの追従': () => {
    const s = make({ rate: 2, dir: 1, moving: true });
    const trace: [number, number][] = [];
    for (let i = 0; i < 12; i++) {
      s.advance(0.05);
      trace.push([s.pos, s.vel]);
    }
    s.dir = -1;
    for (let i = 0; i < 6; i++) {
      s.advance(0.05);
      trace.push([s.pos, s.vel]);
    }
    s.moving = false;
    for (let i = 0; i < 6; i++) {
      s.advance(0.2);
      trace.push([s.pos, s.vel]);
    }
    s.advance(0);
    return trace;
  },
  'shepard/norm 音量の目安': () =>
    Object.fromEntries(
      timbreIds.map((t) => [
        t,
        {
          single: make({ timbre: t, chord: 'single' }).norm(),
          major: make({ timbre: t }).norm(),
          dim7: make({ timbre: t, chord: 'dim7' }).norm(),
          narrow: make({ timbre: t, width: 1 }).norm(),
        },
      ]),
    ),
  'shepard/setChord 12 を超える値': () => {
    const s = make();
    s.setChord([0, 12, 24, -5, 14]);
    return voiceText(s.voices(0)).map((v) => v.split(' ')[0]);
  },

  'shepard/render 音色ごと 上昇': () =>
    Object.fromEntries(
      timbreIds.map((t) => {
        const s = make({ timbre: t, rate: 3, dir: 1 });
        s.start(0);
        s.on = true;
        return [t, run(s, 0.6)];
      }),
    ),
  'shepard/render 和音ごと': () =>
    Object.fromEntries(
      chordIds.map((c) => {
        const s = make({ chord: c, timbre: 'organ', rate: 2 });
        s.start(2.2);
        return [c, run(s, 0.4)];
      }),
    ),
  'shepard/render 下降と半音ずつ': () => {
    const a = make({ timbre: 'saw', dir: -1, rate: 4 }),
      b = make({ timbre: 'tri', stepped: true, rate: 6 });
    a.start(10);
    b.start(0);
    return { down: run(a, 0.6), stepped: run(b, 0.6), bPos: b.pos, bVel: b.vel };
  },
  'shepard/render 山の幅': () =>
    [1, 3, 9].map((width) => {
      const s = make({ width, timbre: 'strings', center: 4.5 });
      s.start(0);
      return { width, out: run(s, 0.3) };
    }),
  'shepard/render 音量の立ち上がり': () => {
    const s = make({ timbre: 'sine', chord: 'single', rate: 0 });
    s.start(0);
    const out = run(s, 0.8);
    const blocks = Array.from({ length: 8 }, (_, i) => {
      let p = 0;
      for (let k = 0; k < 800; k++) p = Math.max(p, Math.abs(out[i * 800 + k]));
      return p;
    });
    return { blocks, silent: s.silent };
  },
  'shepard/render 止めると止まる': () => {
    const s = make({ timbre: 'bell', rate: 2 });
    s.start(0);
    run(s, 0.4);
    const posOn = s.pos;
    s.on = false;
    const out = run(s, 0.3);
    const afterPos = s.pos;
    const out2 = run(s, 0.3);
    return { posOn, afterPos, silent: s.silent, out, tail: out2 };
  },
  'shepard/render 音色と和音を鳴らしながら替える': () => {
    const s = make({ timbre: 'sine', rate: 1 });
    s.start(0);
    const a = run(s, 0.3);
    s.setTimbre('strings');
    const b = run(s, 0.4);
    s.setChord(CHORDS.minor.s);
    const c = run(s, 0.3);
    return { a, b, c, voices: voiceText(s.voices()).length };
  },
  'shepard/render 鳴らす前': () => {
    const s = make();
    return { out: run(s, 0.1), silent: s.silent, pos: s.pos };
  },
  'shepard/render 余った標本の後ろは触らない': () => {
    const s = make({ timbre: 'sine' });
    s.start(0);
    const out = new Float32Array(300).fill(7);
    s.render(out, 130);
    return { head: out.subarray(0, 130), tail: out.subarray(130) };
  },

  'shepard/roomIr': () =>
    [
      [0.3, 1],
      [0.3, 2],
      [1, 1],
      [2, 7],
    ].map(([t60, seed]) => {
      const x = roomIr(4000, t60, seed);
      let e = 0;
      for (const v of x) e += v * v;
      return { t60, seed, n: x.length, energy: e, ir: x };
    }),
};

export default scenes;
