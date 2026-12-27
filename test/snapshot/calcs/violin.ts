/**
 * violin の計算の固定。body（胴と駒の固有モード・アドミタンス・放射）・perform（弦の割り当て・和音・トリル・強弱）・
 * score（曲の一覧と演奏の組み立て）・scores/types と scores/load（音符の文字列の復号と読み込み）・file（MIDI の音からの曲）・
 * player の弓の触れ方（touchSpan・untangle）・figure の弓の傾きを通す。曲は読み込みの関数を通して全曲を演奏させ、結果は長さとハッシュで固定する。
 * 対象外: ViolinPlayer（音を作るクラス）・engine・strings・bow・synth・audio・worklet・shapes と figure の描画（ViolinFigure）・plot・params・client・曲の音符のデータそのもの
 */

import { DYN_DB, dynOf, keyAlt, qpmMapOf, slurs, upperNeighbor } from '../../../src/lib/music/expression';
import type { Smf } from '../../../src/lib/music/smf';
import {
  BODY_DEFAULT,
  type Body,
  BRIDGE,
  makeBody,
  R_MIC,
  radiation,
  rng,
  stringDir,
  yTop,
} from '../../../src/tools/violin/body';
import { bowAngle, levelAngle } from '../../../src/tools/violin/figure';
import { fileSong, HI, LO, voicesOf } from '../../../src/tools/violin/file';
import {
  chordStrings,
  OPEN,
  type PolyOpt,
  type PolyPerf,
  performPoly,
  planFromMarks,
  type RNote,
  stringOf,
} from '../../../src/tools/violin/perform';
import { HAIR, type PNote, touchSpan, untangle } from '../../../src/tools/violin/player';
import { barOf, PIECES, type Piece, type PieceData, performPiece, pieceOf } from '../../../src/tools/violin/score';
import { loadScore } from '../../../src/tools/violin/scores/load';
import { DYNS, decodeVoice, HAIRS, type ScoreNote, TICKS } from '../../../src/tools/violin/scores/types';
import { type Scenes, str, strTol } from '../support';

const scenes: Scenes = {};

/** 曲の音符（データ）を読み込む。読み込みの関数を通すので、場面の外で 1 度だけ待つ */
const FILES = [...new Set(PIECES.map((p) => p.file))];
const LOADED: Record<string, PieceData> = {};
for (const f of FILES) LOADED[f] = await loadScore(f);
const NOFILE = await loadScore('ない').then(
  () => 'ok',
  (e: Error) => e.message,
);

const calm = (v: number): number => (Math.abs(v) < 1e-12 ? 0 : v);
/** 数を 7 桁で文字にする（行にまとめるときの丸め） */
const r7 = (v: number): string => String(Number(v.toPrecision(7)));
/** 楽譜の音を 1 行にする。記号は s スラー始・e スラー終・r トリル・f フェルマータ */
const sn = (n: ScoreNote): string =>
  `${r7(n.t)} ${r7(n.d)} ${n.n.join('/')} ${n.slurOn ? 's' : ''}${n.slurOff ? 'e' : ''}${n.trill ? 'r' : ''}${n.fermata ? 'f' : ''} ${n.dyn ?? ''}${n.hair ?? ''}`;
/** 演奏の音を 1 行にする。記号は s スラー・e フレーズの終わり・l 最も高い音・r トリル・c 和音 */
const rn = (n: RNote): string =>
  `${r7(n.t)} ${r7(n.d)} ${n.n} ${n.si} v${n.voice} ${n.slur ? 's' : ''}${n.end ? 'e' : ''}${n.lead ? 'l' : ''}${n.trill ? 'r' : ''}${n.chord ? 'c' : ''} ${n.vib ?? ''} ${n.glide ?? ''}`;

const note = (t: number, d: number, n: number | number[], x: Partial<ScoreNote> = {}): ScoreNote => ({
  t,
  d,
  n: Array.isArray(n) ? n : [n],
  slurOn: false,
  slurOff: false,
  trill: false,
  fermata: false,
  ...x,
});

/** 演奏の結果を縮める */
const sum = (p: PolyPerf, head = 4, full = false) => {
  const n = p.notes,
    ts = [0, 0.25, 0.5, 0.75, 1].map((x) => x * p.end);
  return {
    音の数: n.length,
    終わり: p.end,
    ...(head ? { 先頭: n.slice(0, head).map(rn), 最後: n.slice(n.length - 1).map(rn) } : {}),
    全体: strTol(n.map(rn).join('|')),
    合計: [
      `d ${r7(n.reduce((a, x) => a + x.d, 0))}`,
      `slur ${n.filter((x) => x.slur).length}`,
      `lead ${n.filter((x) => x.lead).length}`,
      `end ${n.filter((x) => x.end).length}`,
      `chord ${n.filter((x) => x.chord).length}`,
      `弦 ${[0, 1, 2, 3].map((q) => n.filter((x) => x.si === q).length).join('/')}`,
    ].join(' '),
    ...(full
      ? {
          強弱: ts.map((t) => p.level(t)),
          時刻: [-1, 0, 1, 4, 16, 1000].map((b) => p.sec(b)),
          拍: [-1, 0, 0.5, 2, 10, 1000].map((s) => p.beat(s)),
        }
      : { 強弱: [0, 0.5, 1].map((x) => p.level(x * p.end)) }),
  };
};
/** 規則だけを見る小さな演奏の設定 */
const opt = (x: Partial<PolyOpt> = {}): PolyOpt => ({
  qpm: () => 60,
  phraseLen: 4,
  phraseOff: 0,
  plan: [[0, 0]],
  arp: [],
  flats: () => 1,
  ...x,
});
const po = (voices: ScoreNote[][], x: Partial<PolyOpt> = {}, head = 2, full = false) =>
  sum(performPoly(voices, opt(x)), head, full);
/** 揺らぎも弧も消した演奏の設定 */
const PLAIN: Partial<PolyOpt> = {
  archDb: 0,
  archTempo: 0,
  phraseEnd: 0,
  finalRit: 0,
  swellDb: 0,
  highLoud: 0,
  jitter: 0,
};

/* body */
scenes['body/定数'] = () => ({
  R_MIC,
  BRIDGE,
  BODY_DEFAULT,
  向き: [0, 1, 2, 3].map(stringDir),
  乱数: ((r) => Array.from({ length: 5 }, () => r()))(rng(40)),
});
/** 胴を作って、モードの中身を縮める */
const bodySum = (b: Body, full = true) => ({
  n: b.n,
  w: b.w,
  z: b.z,
  ...(full
    ? {
        aH: b.aH,
        aV: b.aV,
        gL: b.gL,
        gR: b.gR,
        m: b.m,
        結合前: b.raw.length,
        シグネチャ: b.raw.slice(0, 4),
        統計の先頭: b.raw.slice(4, 8).map((x) => [x.f, x.z, x.u1, x.u2]),
      }
    : { 結合前: b.raw.length }),
  全体: strTol(b.raw.map((x) => [x.f, x.z, x.u1, x.u2].join(',')).join('|')),
});
scenes['body/makeBody 既定'] = () => bodySum(makeBody(BODY_DEFAULT));
scenes['body/makeBody 弱音器と支えなし'] = () => {
  const a = makeBody({ ...BODY_DEFAULT, mute: 2e-3, hold: 0 }),
    b = makeBody({ ...BODY_DEFAULT, hold: 0.5, seed: 7 });
  return { 弱音器: bodySum(a, false), 半分で別の個体: bodySum(b, false) };
};
scenes['body/makeBody 範囲外の構え方'] = () => {
  const lo = makeBody({ ...BODY_DEFAULT, hold: -3 }),
    hi = makeBody({ ...BODY_DEFAULT, hold: 9 }),
    one = makeBody(BODY_DEFAULT);
  return { 負は零: [lo.z, lo.w], 大きいのは一: [hi.z, one.z], 同じ: hi.z.every((v, i) => v === one.z[i]) };
};
scenes['body/yTop'] = () => {
  const b = makeBody(BODY_DEFAULT),
    fs = [50, 200, 275, 300, 407, 475, 541, 700, 1000, 2000, 3000, 6000, 9000];
  return {
    水平: fs.map((f) => yTop(b, f)),
    垂直: fs.map((f) => yTop(b, f, [0, 1])),
    斜め: [275, 3000].map((f) => yTop(b, f, [0.6, 0.8], [0.8, 0.6])),
    交差: [300, 4000].map((f) => yTop(b, f, [1, 0], [0, 1])),
  };
};
scenes['body/radiation'] = () => {
  const b = makeBody(BODY_DEFAULT),
    fs = [100, 275, 407, 541, 800, 1500, 3000, 6000];
  return {
    左: fs.map((f) => radiation(b, f, 0)),
    右: fs.map((f) => radiation(b, f, 1)),
    垂直: fs.slice(0, 4).map((f) => radiation(b, f, 0, [0, 1])),
    斜め: [275, 3000].map((f) => radiation(b, f, 1, stringDir(0))),
  };
};

/* perform: 小さな関数 */
scenes['perform/定数と stringOf'] = () => ({
  OPEN,
  DYN_DB,
  弦: [30, 54, 55, 61, 62, 68, 69, 75, 76, 100].map((n) => [n, stringOf(n)]),
});
scenes['perform/keyAlt'] = () => Object.fromEntries([-7, -3, -1, 0, 1, 2, 5, 7, 9].map((f) => [f, keyAlt(f)]));
scenes['perform/upperNeighbor'] = () => {
  const out: Record<string, number[]> = {};
  for (const f of [1, 0, -2, 6]) out[`♭${f}`] = Array.from({ length: 13 }, (_, i) => upperNeighbor(60 + i, keyAlt(f)));
  out.負の音 = [-3, -1, 0].map((n) => upperNeighbor(n, keyAlt(0)));
  return out;
};
scenes['perform/chordStrings'] = () => ({
  単音: [[55], [62], [69], [76], [54], [100]].map((c) => chordStrings(c)),
  重音: [
    [55, 62],
    [62, 69],
    [69, 76],
    [57, 64],
    [55, 69],
    [55, 61],
    [62, 63],
    [50, 62],
  ].map((c) => chordStrings(c)),
  三音: [
    [55, 62, 69],
    [62, 69, 76],
    [55, 62, 76],
    [57, 62, 66],
    [55, 59, 64],
    [40, 62, 69],
  ].map((c) => chordStrings(c)),
  四音: [
    [55, 62, 69, 76],
    [55, 62, 69, 77],
    [55, 62, 70, 76],
    [50, 62, 69, 76],
  ].map((c) => chordStrings(c)),
  空: chordStrings([]),
});
scenes['perform/planFromMarks'] = () => {
  const ns = [
    note(0, 1, 60, { dyn: 'p' }),
    note(1, 1, 62, { hair: '<' }),
    note(2, 1, 64),
    note(3, 1, 65, { hair: '!', dyn: 'f' }),
    note(4, 1, 67, { hair: '>' }),
    note(5, 1, 65, { hair: '!' }),
    note(6, 1, 64, { dyn: 'sfz' }),
    note(7, 1, 62, { dyn: 'xx' }),
    note(8, 1, 60, { hair: '!' }),
    note(9, 1, 60, { hair: '<' }),
    note(10, 1, 60, { dyn: 'ff' }),
  ];
  return {
    記号: planFromMarks(ns),
    始めの値: planFromMarks(ns, 5)[0],
    順不同: planFromMarks([...ns].reverse()),
    空: planFromMarks([]),
    一つ: planFromMarks([note(2, 1, 60, { dyn: 'ff' })]),
    松葉だけ: planFromMarks([note(0, 2, 60, { hair: '<' }), note(2, 1, 60, { hair: '!' })]),
  };
};

/* perform: performPoly */
scenes['perform/performPoly 単音の音階'] = () => {
  const v = [60, 62, 64, 65, 67, 69, 71, 72].map((n, i) => note(i, 1, n));
  return {
    素: po([v], PLAIN, 8, true),
    既定: po([v], {}, 8, true),
    速い: po([v], { qpm: () => 120, lead: 0 }, 0, true),
    種違い: po([v], { seed: 3 }, 0),
  };
};
scenes['perform/performPoly 低い音と高い音'] = () => {
  const v = [40, 50, 55, 62, 69, 76, 88, 100].map((n, i) => note(i, 1, n));
  return po([v], PLAIN, 4);
};
scenes['perform/performPoly 和音'] = () => {
  const v = [
    note(0, 2, [55, 62, 69]),
    note(2, 2, [55, 62, 69, 76]),
    note(4, 1, [62, 69]),
    note(5, 1, [55, 69]),
    note(6, 2, [55, 62, 76]),
    note(8, 0.1, [55, 62, 69, 76]),
    note(8.1, 2, [40, 62, 69]),
  ];
  return { 素: po([v], PLAIN, 4), 既定: po([v]), 遅い: po([v], { ...PLAIN, qpm: () => 40, chordGap: 0.3 }) };
};
scenes['perform/performPoly 複数の声部'] = () => {
  const a = [note(0, 2, 69, { slurOn: true }), note(2, 2, 71, { slurOff: true }), note(4, 4, 72)],
    b = [note(0, 4, 57), note(4, 2, 59), note(6, 2, 60)],
    c = [note(0, 1, 50), note(1, 1, 52), note(3, 1, 53), note(5, 3, 55)];
  return { 二声: po([a, b], PLAIN, 5), 三声: po([a, b, c], PLAIN, 4), 三声で既定: po([a, b, c]) };
};
scenes['perform/performPoly スラーと弦の移り'] = () => {
  const v = [
    note(0, 0.5, 76, { slurOn: true }),
    note(0.5, 0.5, 69),
    note(1, 0.5, 62),
    note(1.5, 0.5, 55, { slurOff: true }),
    note(2, 0.5, 55),
    note(2.5, 0.5, 76),
    note(3, 1, 55),
    note(4, 0.5, 69),
  ];
  return po([v], PLAIN, 5);
};
scenes['perform/performPoly トリル'] = () => {
  const v = [
    note(0, 4, 64, { trill: true }),
    note(4, 0.2, 65, { trill: true }),
    note(5, 3, 67, { trill: true, fermata: true }),
    note(8, 2, 69),
  ];
  const lowv = [note(0, 3, 60, { trill: true })],
    both = [[note(0, 3, 72, { trill: true })], [note(0, 3, 60, { trill: true })]];
  return {
    ト短調: po([v], { ...PLAIN, flats: () => 2 }, 4),
    長調: po([v], { ...PLAIN, flats: () => -3 }, 4),
    低音: po([lowv], PLAIN, 4),
    二声: po(both, PLAIN, 5),
  };
};
scenes['perform/performPoly フェルマータと終わりの遅れ'] = () => {
  const v = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => note(i, 1, 60 + i, i === 3 ? { fermata: true } : {}));
  return {
    既定: po([v], { sectionEnds: [5] }, 4),
    素: po([v], { ...PLAIN, sectionEnds: [5] }, 4),
    弧だけ: po([v], { ...PLAIN, archDb: 4, archTempo: 0.2, phraseEnd: 0.3, finalRit: 0.5 }, 4),
    ゆらぎ: po([v], { ...PLAIN, jitter: 0.02, seed: 5 }, 4),
  };
};
scenes['perform/performPoly arpeggio'] = () => {
  const v = [
    note(0, 4, [55, 62, 69]),
    note(4, 4, [55, 62, 69, 76]),
    note(8, 4, [57, 64]),
    note(12, 2, 62),
    note(14, 2, 64),
    note(16, 2, [55, 62, 69]),
  ];
  return {
    三音と四音: po([v], { ...PLAIN, arp: [[0, 12]] }, 14),
    二つの区間: po(
      [v],
      {
        ...PLAIN,
        arp: [
          [0, 4],
          [8, 12],
        ],
      },
      8,
    ),
    区間の外だけ: po([v], { ...PLAIN, arp: [[100, 120]] }, 3),
  };
};
scenes['perform/performPoly 強弱の予定と楽句'] = () => {
  const v = Array.from({ length: 16 }, (_, i) => note(i, 1, 55 + ((i * 5) % 24)));
  return {
    折れ線: po(
      [v],
      {
        ...PLAIN,
        plan: [
          [0, 0],
          [4, 6],
          [8, -4],
          [12, 2],
        ],
        highLoud: 4,
      },
      0,
    ),
    楽句の長さ: po([v], { phraseLen: 3, phraseOff: 1 }, 0),
    予定が一点: po([v], { plan: [[5, 3]] }, 0),
  };
};
scenes['perform/performPoly 範囲外の音と境目'] = () => {
  const lowN = [note(0, 1, 40), note(1, 1, 30), note(2, 1, 54)],
    one = [note(0, 1, 60)],
    tiny = [note(0, 0.001, 60), note(0.001, 0.001, 62)],
    triplet = [note(0, 1 / 3, 60), note(1 / 3, 1 / 3, 62), note(2 / 3, 1 / 3, 64)],
    empty = [note(0, 1, 60), note(2, 1, 62)];
  return {
    低すぎる音: po([lowN], PLAIN, 3),
    一音: po([one], PLAIN, 1),
    極端に短い: po([tiny], PLAIN, 2),
    三連符: po([triplet], PLAIN, 3),
    休み: po([empty], PLAIN, 2),
    遅いテンポ: po([one], { ...PLAIN, qpm: () => 10 }, 1),
  };
};

/* score */
scenes['score/PIECES'] = () => ({
  数: PIECES.length,
  曲: PIECES.map((p) => ({
    v: p.v,
    file: p.file,
    name: p.name,
    qpm: p.qpm,
    meter: p.meter,
    phraseBars: p.phraseBars,
    flats: p.flats,
    marks: !!p.marks,
    plan: p.plan ? [p.plan.length, p.plan[0], p.plan[p.plan.length - 1]] : null,
  })),
  シャコンヌ: {
    plan: str(JSON.stringify(PIECES[0].plan)),
    qpmMap: PIECES[0].qpmMap,
    flatMap: PIECES[0].flatMap,
    arp: PIECES[0].arp,
    sectionEnds: PIECES[0].sectionEnds,
  },
});
scenes['score/pieceOf'] = () => ({
  各曲: PIECES.map((p) => pieceOf(p.v).v),
  ない: pieceOf('ない').v,
  空: pieceOf('').v,
});
scenes['score/barOf'] = () => {
  const d = LOADED['bwv1004-1'],
    e: PieceData = { voices: [], bars: [] };
  return {
    小節の数: d.bars.length,
    先頭: d.bars.slice(0, 4),
    番号: [-5, 0, 3.999, 4, 4.0000001, 7.5, 40, 1e6].map((b) => barOf(d, b)),
    空: [0, 10].map((b) => barOf(e, b)),
  };
};
/** 曲を演奏して縮める */
const sumPiece = (v: string, expr: 'plain' | 'phrase', tempo: number, head = 0) => {
  const pc = pieceOf(v);
  return sum(performPiece(pc, LOADED[pc.file], expr, tempo), head, true);
};
scenes['score/performPiece 各曲'] = () =>
  Object.fromEntries(
    PIECES.map((pc) => [
      pc.v,
      {
        楽句: sumPiece(pc.v, 'phrase', 1.2),
        ...(['chaconne', 'giga', 'eccles-grave'].includes(pc.v) ? { 素: sumPiece(pc.v, 'plain', 1) } : {}),
      },
    ]),
  );
const timesOf = (tempo: number) => (sumPiece('allemanda', 'phrase', tempo, 2) as { 時刻: number[] }).時刻;
scenes['score/performPiece 速さ'] = () => ({
  遅い: timesOf(0.5),
  倍: timesOf(2),
  標準: timesOf(1),
});
scenes['score/performPiece 自作の曲'] = () => {
  const pc: Piece = {
    v: 'x',
    file: 'x',
    name: 'x',
    by: '',
    qpm: 90,
    tempo: '',
    meter: 4,
    phraseBars: 1,
    flats: 1,
    plan: [
      [0, -4],
      [8, 5],
    ],
    qpmMap: [
      [8, 60],
      [4, 120],
    ],
    flatMap: [[4, -2]],
    sectionEnds: [8],
    arp: [[0, 2]],
  };
  const voice = [
    note(0, 1, [55, 62, 69]),
    note(1, 1, [55, 62, 69]),
    note(2, 2, 64, { trill: true }),
    note(4, 2, 65, { dyn: 'p', slurOn: true }),
    note(6, 2, 67, { slurOff: true, hair: '<' }),
    note(8, 2, 69, { dyn: 'ff', fermata: true }),
  ];
  const data: PieceData = { voices: [voice], bars: [0, 4, 8] };
  return {
    素: sum(performPiece(pc, data, 'plain', 1), 6),
    楽句: sum(performPiece(pc, data, 'phrase', 1), 6),
    記号の強弱: sum(performPiece({ ...pc, marks: true }, data, 'phrase', 0.7), 3),
  };
};
scenes['score/performPiece 入力を変えない'] = () => {
  const d = LOADED['bwv1004-1'],
    before = JSON.stringify(d);
  performPiece(pieceOf('allemanda'), d, 'phrase', 1);
  return { 同じ: JSON.stringify(d) === before };
};

/* scores/types と scores/load */
scenes['scores/定数'] = () => ({ DYNS, HAIRS, TICKS });
scenes['scores/decodeVoice'] = () => {
  const f = (s: string) => decodeVoice(s).map(sn);
  return {
    単音: f('0,960,0,60'),
    和音: f('0,960,0,55,62,69 960,480,0,60'),
    記号: f('0,480,1,60 480,480,2,62 960,960,4,64 960,960,8,65'),
    強弱: DYNS.map((_, i) => f(`0,960,${(i + 1) * 64},60`)[0]),
    松葉: HAIRS.map((_, i) => f(`0,960,${(i + 1) * 16},60`)[0]),
    強弱と松葉: f('0,960,208,60'),
    空: [f(''), f(' '), f('  0,960,0,60  ')],
    離れた音: f('0,480,0,60 1440,480,0,62'),
  };
};
scenes['scores/loadScore'] = () => ({
  ない: NOFILE,
  各曲: Object.fromEntries(
    FILES.map((f) => {
      const d = LOADED[f],
        all = d.voices.flat();
      return [
        f,
        {
          声部の音: d.voices.map((v) => v.length),
          小節線: [d.bars.length, d.bars[0], d.bars[d.bars.length - 1]],
          先頭: d.voices[0].slice(0, 1).map(sn),
          全体: strTol(all.map(sn).join('|')),
          強弱の数: all.filter((x) => x.dyn).length,
          松葉の数: all.filter((x) => x.hair).length,
          トリル: all.filter((x) => x.trill).length,
          フェルマータ: all.filter((x) => x.fermata).length,
          音域: [Math.min(...all.flatMap((x) => x.n)), Math.max(...all.flatMap((x) => x.n))],
        },
      ];
    }),
  ),
});

/* file */
const fn = (t: number, d: number, n: number, v = 80) => ({ t, d, n, v });
scenes['file/dynOf'] = () => ({
  境目: [0, 16, 24, 25, 40, 41, 56, 57, 72, 73, 88, 89, 104, 105, 120, 127].map((v) => [v, dynOf(v)]),
  範囲外: [-10, 200].map((v) => dynOf(v)),
  定数: [LO, HI],
});
scenes['file/voicesOf'] = () => {
  const f = (ns: ReturnType<typeof fn>[]) => voicesOf(ns).map((v) => v.map(sn));
  return {
    単音: f([fn(0, 1, 60, 20), fn(1, 1, 62, 40), fn(2, 1, 64, 60), fn(3, 1, 65, 60), fn(4, 1, 67, 127)]),
    和音: f([fn(0, 1, 60), fn(0, 1, 64), fn(0, 1, 67), fn(0, 1, 60)]),
    二声: f([fn(0, 4, 48), fn(1, 1, 60), fn(2, 1, 62), fn(4, 1, 50)]),
    三つ目の重なり: f([fn(0, 4, 48), fn(0.5, 4, 60), fn(1, 4, 62), fn(2, 1, 64)]),
    小さなずれ: f([fn(0, 1, 60), fn(1.0000001, 1, 62), fn(2, 1, 64)]),
    空: f([]),
  };
};
scenes['file/slurs'] = () => {
  const run = (ts: [number, number][]) => {
    const v = ts.map(([t, d]) => ({ t, d, slurOn: false, slurOff: false }));
    slurs(v);
    return v.map((x) => `${x.slurOn ? 's' : '-'}${x.slurOff ? 'e' : '-'}`).join(' ');
  };
  return {
    つながる: run([
      [0, 0.5],
      [0.5, 0.5],
      [1, 0.5],
    ]),
    拍をまたぐ: run([
      [0.5, 0.5],
      [1, 0.5],
      [1.5, 0.5],
    ]),
    すき間: run([
      [0, 0.5],
      [0.9, 0.5],
      [1.0, 0.5],
    ]),
    すき間が小さい: run([
      [0, 1],
      [1.05, 1],
    ]),
    重なる: run([
      [0, 1],
      [0.8, 1],
    ]),
    一音: run([[0, 1]]),
    空: run([]),
  };
};
scenes['file/qpmMapOf'] = () => {
  const smf = (tempo: [number, number][], bpm = 96): Smf => ({
    ev: [],
    bpm,
    tempo,
    starts: [0, 3, 6],
    end: 8,
    chans: [0],
    names: [''],
    sig: [],
  });
  return {
    変化: qpmMapOf(
      smf([
        [4, 0.5],
        [8, 2],
      ]),
    ),
    なし: qpmMapOf(smf([])),
    別のテンポ: qpmMapOf(smf([[1, 1.25]], 120)),
  };
};
scenes['file/fileSong'] = () => {
  const smf: Smf = { ev: [], bpm: 96, tempo: [], starts: [0, 3, 6, 9, 12], end: 14, chans: [0], names: [''], sig: [] };
  const notes = [fn(0, 1, 40), fn(1, 1, 45, 30), fn(2, 1, 100), fn(3.5, 1, 62), fn(5, 1, 76, 120), fn(5, 1, 80, 120)];
  const q = (x: { piece: Piece; data: PieceData }) => ({
    piece: x.piece,
    音: x.data.voices.map((v) => v.map(sn)),
    小節: x.data.bars,
  });
  return {
    音: q(fileSong(smf, notes, 0, 'うた')),
    移す: q(
      fileSong(
        {
          ...smf,
          tempo: [
            [4, 0.5],
            [8, 2],
          ],
          starts: [0],
        },
        notes,
        12,
        '移す',
      ),
    ),
    途中から: q(fileSong(smf, [fn(3.2, 1, 60)], 0, '途中から')),
    空: q(fileSong(smf, [], 0, '空')),
    演奏: sum(
      performPiece(fileSong(smf, notes, 0, 'うた').piece, fileSong(smf, notes, 0, 'うた').data, 'phrase', 1),
      6,
    ),
  };
};

/* player: 弓が弦に触れる時間 */
const pnote = (t: number, d: number, si: number, x: Partial<PNote> = {}): PNote => ({
  t,
  d,
  n: OPEN[si],
  si,
  voice: 0,
  c0: t,
  c1: t + d,
  ...x,
});
scenes['player/touchSpan'] = () => ({
  HAIR,
  弓を返す: touchSpan(pnote(1, 0.5, 1)),
  スラー: touchSpan(pnote(1, 0.5, 1, { slur: true })),
  ずらした: touchSpan(pnote(1, 0.5, 1, { c0: 1.02, c1: 1.4 })),
});
scenes['player/untangle'] = () => {
  const run = (ns: PNote[]) => {
    untangle(ns);
    return ns.map((x) => [x.t, x.c0, x.c1].map(calm));
  };
  return {
    隣の弦: run([pnote(0, 0.5, 1), pnote(0.5, 0.5, 2)]),
    間をとばす: run([pnote(0, 0.5, 0), pnote(0.5, 0.5, 2)]),
    すき間がある: run([pnote(0, 0.2, 0), pnote(0.5, 0.5, 3)]),
    詰めきれない: run([pnote(0, 0.1, 0), pnote(0.1, 0.5, 3)]),
    スラー: run([pnote(0, 0.5, 0, { slur: true }), pnote(0.5, 0.5, 2, { slur: true })]),
    同時の音: run([pnote(0, 0.5, 0), pnote(0, 0.5, 3)]),
    続く弦の移り: run([pnote(0, 0.4, 0), pnote(0.4, 0.4, 2), pnote(0.8, 0.4, 0), pnote(1.2, 0.4, 3)]),
    空: run([]),
  };
};

/* figure: 弓の傾き */
scenes['figure/bowAngle と levelAngle'] = () => ({
  単独: [0, 1, 2, 3].map((q) =>
    bowAngle(
      [0, 1, 2, 3].map((i) => (i === q ? 1 : 0)),
      9,
    ),
  ),
  二本: [
    [0, 0, 1, 1],
    [0, 1, 1, 0],
    [1, 1, 0, 0],
    [0, 0.3, 0.7, 0],
  ].map((c) => bowAngle(c, 9)),
  触れていない: [bowAngle([0, 0, 0, 0], 1.25), bowAngle([0.01, 0.01, 0, 0], -2)],
  段: [0, 1, 2, 3, 4, 5, 6].map(levelAngle),
});

export default scenes;
