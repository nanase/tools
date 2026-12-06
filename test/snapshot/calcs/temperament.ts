/**
 * temperament の計算の固定。tem（音律の 12 音・主音の移し替え・和音と音程・部分音とうなり・うなりの包絡と揺れ・調ごとの主和音）。
 * 音色はピアノ・オルガン・正弦波、ピアノは機種とストレッチを切り替える。params・view（描画と設定）・audio は対象外
 */
import {
  amp,
  analyze,
  bOf,
  CHORDS,
  cents,
  chordOf,
  coincidence,
  coins,
  deviations,
  envelope,
  FIFTHS,
  f1Of,
  firstOrder,
  INTERVALS,
  intervalName,
  isMinor,
  justRatios,
  keyStats,
  M3,
  m3,
  NAMES,
  noteName,
  P5,
  PARTIALS,
  PC,
  partialOf,
  pcOf,
  pure,
  SC,
  SCH,
  type Setup,
  swell,
  TEMPERAMENTS,
  TIMBRES,
  tauOf,
  temperamentOf,
} from '../../../src/tools/temperament/tem';
import { cleaned } from '../calc-util';
import type { Scenes } from '../support';

const scenes: Scenes = {};

const setup = (o: Partial<Setup> = {}): Setup => ({
  tem: 'et',
  ton: 0,
  a4: 440,
  tb: 'organ',
  pt: 'grand',
  st: false,
  ...o,
});

scenes['tem/定数と表'] = () => ({
  コンマ: { PC, SC, SCH, P5, M3, m3 },
  音律: TEMPERAMENTS.map((t) => [t.v, t.name]),
  和音: CHORDS,
  音程: INTERVALS,
  音色: TIMBRES,
  PARTIALS,
  FIFTHS,
  NAMES,
});
scenes['temperamentOf と chordOf'] = () => ({
  既知: [temperamentOf('wm3').name, temperamentOf('val').v],
  未知: [temperamentOf('なし').v, chordOf('なし').v],
  chord: [chordOf('dom7').iv, chordOf('M17').iv, chordOf('open').iv],
  短調: ['min', 'm3', 'maj', 'P5'].map(isMinor),
});

/* 音律の高さ */
scenes['cents/音律ごとの 12 音'] = () => Object.fromEntries(TEMPERAMENTS.map((t) => [t.v, cents(t)]));
scenes['deviations/主音の移し替え'] = () => {
  const out: Record<string, number[]> = {};
  for (const tem of ['et', 'just', 'pyth', 'mt4', 'wm3', 'kb3', 'val', 'yg2'])
    for (const ton of [0, 7]) out[`${tem} 主音 ${ton}`] = deviations(tem, ton);
  out['未知の音律 平均律'] = deviations('なし', 3);
  out['主音 -1 と 13'] = deviations('mt6', -1).concat(deviations('mt6', 13));
  return out;
};

/* 音程 */
scenes['coincidence/半音数ごとの一致'] = () =>
  Array.from({ length: 41 }, (_, d) => [d, intervalName(d), coincidence(d)]);
scenes['intervalName/名前'] = () => [0, 7, 12, 15, 19, 24, 28, 13, 100, -3].map(intervalName);
scenes['pcOf と noteName'] = () => ({
  pc: [-13, -1, 0, 11, 12, 61, 71].map(pcOf),
  name: [0, 21, 60, 61, 69, 108, 127].map(noteName),
});
scenes['justRatios/和音ごとの純正の比'] = () =>
  Object.fromEntries(
    [...CHORDS, ...INTERVALS]
      .map((c) => [c.v, justRatios(c.iv)])
      .concat([
        ['六度と三度', justRatios([0, 3, 9])],
        ['増4度は近似', justRatios([0, 6])],
      ]),
  );

/* 部分音 */
scenes['amp/音色ごとの振幅'] = () =>
  Object.fromEntries(
    (['sine', 'organ', 'piano'] as const).map((tb) => [tb, Array.from({ length: 12 }, (_, i) => amp(tb, i + 1))]),
  );
scenes['tauOf/減衰の時定数'] = () => [60, 72, 73, 90].map((m) => [1, 3, 10].map((n) => tauOf(m, n)));
scenes['bOf と f1Of と partialOf/音色とピアノの種類'] = () => {
  const out: Record<string, unknown> = {};
  const devs = deviations('wm3', 2);
  const cases: [string, Setup][] = [
    ['オルガン', setup({ tb: 'organ', tem: 'wm3', ton: 2 })],
    ['ピアノ グランド', setup({ tb: 'piano', tem: 'wm3', ton: 2 })],
    ['ピアノ アップライト ストレッチ', setup({ tb: 'piano', pt: 'upright', st: true, tem: 'wm3', ton: 2 })],
    ['ピアノ コンサート A4=442', setup({ tb: 'piano', pt: 'concert', st: true, a4: 442, tem: 'wm3', ton: 2 })],
  ];
  for (const [name, s] of cases)
    out[name] = [21, 36, 60, 69, 84, 108, 0, 130].map((m) => ({
      m,
      B: bOf(s, m),
      f1: f1Of(s, devs, m),
      f5: partialOf(s, devs, m, 5),
    }));
  return out;
};

/* analyze と coins と包絡 */
const BIG = [
  ['長三和音 平均律 オルガン', setup({ tb: 'organ' }), 60, chordOf('maj').iv],
  ['長三和音 純正律 ピアノ', setup({ tem: 'just', tb: 'piano' }), 60, chordOf('maj').iv],
  ['属七 ヴェルクマイスター 正弦波', setup({ tem: 'wm3', tb: 'sine' }), 55, chordOf('dom7').iv],
  [
    '開いた長三和音 ミーントーン ピアノ ストレッチ',
    setup({ tem: 'mt4', tb: 'piano', st: true, pt: 'upright', ton: 2 }),
    48,
    chordOf('open').iv,
  ],
  ['完全 5 度 ピタゴラス オルガン', setup({ tem: 'pyth', tb: 'organ', a4: 415 }), 62, chordOf('P5').iv],
  ['増 4 度は一致なし', setup(), 60, [0, 6]],
] as const;
for (const [name, s, root, iv] of BIG) {
  scenes[`analyze/${name}`] = () => {
    const r = analyze(s, root, iv);
    return {
      dev: r.dev,
      notes: r.notes.map((n) => ({
        m: n.m,
        f: n.f,
        dev: n.dev,
        B: n.B,
        部分音数: n.parts.length,
        部分音: n.parts.map((p) => [p.n, p.f, p.a]),
      })),
      pairs: r.pairs.map((p) => ({
        d: p.d,
        c: p.c,
        fl: p.fl,
        fh: p.fh,
        b: p.b,
        ct: p.ct,
        al: p.al,
        ah: p.ah,
        firstOrder: firstOrder(p),
        pure: pure(p),
      })),
    };
  };
  scenes[`coins/${name}`] = () => coins(analyze(s, root, iv));
}
scenes['envelope/うなりの包絡'] = () => {
  const p = { b: 3, ct: 1, al: 1, ah: 0.5 };
  return {
    時刻: Array.from({ length: 12 }, (_, i) => envelope(p, i / 24)),
    片方なし: envelope({ b: 2, ct: 0, al: 1, ah: 0 }, 0.3),
    両方0: envelope({ b: 2, ct: 0, al: 0, ah: 0 }, 0.3),
    同じ振幅: Array.from({ length: 5 }, (_, i) => envelope({ b: 1, ct: 0, al: 1, ah: 1 }, i / 8)),
  };
};

/* swell: 全体の揺れ */
scenes['swell/長三和音の揺れ'] = () => {
  const out: Record<string, unknown> = {};
  for (const [name, s, root, iv] of [BIG[0], BIG[1], BIG[2]]) {
    const r = analyze(s, root, iv);
    out[name] = swell(r.notes, justRatios(iv), s.tb, 1.5, 24);
  }
  return out;
};
scenes['swell/ピアノの減衰とならし'] = () => {
  const s = setup({ tb: 'piano', tem: 'mt4', st: true }),
    iv = chordOf('maj').iv,
    r = analyze(s, 60, iv);
  return {
    ならしなし: swell(r.notes, justRatios(iv), 'piano', 2, 30),
    ならし: swell(r.notes, justRatios(iv), 'piano', 2, 30, 0.2),
  };
};

/* 調ごと */
scenes['keyStats/調ごとの主和音'] = () => ({
  長調ミーントーン: keyStats(setup({ tem: 'mt4', tb: 'organ' }), 4, false),
  短調ヴァロッティ: keyStats(setup({ tem: 'val', tb: 'organ' }), 3, true),
  ピアノ平均律: keyStats(setup({ tb: 'piano', st: true }), 4, false),
});

/* 理論上 0 の誤差（sin π の 1e-16 など）は、固定する前に 0 へ寄せる */
cleaned(
  scenes,
  [
    'coins/長三和音 純正律 ピアノ',
    'coins/開いた長三和音 ミーントーン ピアノ ストレッチ',
    'analyze/完全 5 度 ピタゴラス オルガン',
    'coins/完全 5 度 ピタゴラス オルガン',
    'keyStats/調ごとの主和音',
  ],
  1e-11,
);

export default scenes;
