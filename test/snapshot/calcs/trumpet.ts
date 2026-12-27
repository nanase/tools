/**
 * trumpet の計算の固定。bore（管の形・空気の定数・折れ線の読み取り）・tmm（伝達行列による入力インピーダンス）・
 * plot（インピーダンスの曲線と山）・guide（管の時間領域のモデルの部品: 損失のフィルタ・縦続・遅延線）・notes（音名と指使い）・
 * calib・score・scores/types・scores/load（曲の一覧と音符の読み込み）・perform（演奏の規則）・player の control・
 * file（MIDI ファイルからの曲）・side（横から見た図の形と気柱の四角）・instrument の定数を通す。
 * 図の SVG 文字列は長さとハッシュで固定する。対象外: Trumpet（instrument）・Bore（guide。作るときの損失フィルタの当てはめだけで 0.7 秒かかる）・Player の音を作る部分・audio・worklet・
 * lips（唇の振動、Trumpet から呼ばれる）・shapes と figure と frame（描画の部品）・params・client・曲の音符のデータそのもの・描画
 */

import { monophonic } from '../../../src/lib/music/midi-file';
import { noteHz as mtof } from '../../../src/lib/music/note';
import type { Smf } from '../../../src/lib/music/smf';
import { air, FINGERINGS, lenOf, profile, radiusAt, SPEC, VALVE_LEN, volumeOf } from '../../../src/tools/trumpet/bore';
import { CALIB, RES_DEV } from '../../../src/tools/trumpet/calib';
import { fileSong, voiceOf } from '../../../src/tools/trumpet/file';
import { Cascade, Delay, lossFilter, lossK } from '../../../src/tools/trumpet/guide';
import { CYL_EXTRA, LIPS_T, RAD_FRONT, RAD_SIDE, VALVE_TIME } from '../../../src/tools/trumpet/instrument';
import { FINGERS, fingering, HIGH, LOW, nameOf, openNote, PARTIALS, semiOf } from '../../../src/tools/trumpet/notes';
import { dynOfDb, levelOfMarks, performPiece } from '../../../src/tools/trumpet/perform';
import { control, type PNote } from '../../../src/tools/trumpet/player';
import {
  fAtX,
  LX,
  mouthpieceResonance,
  ZH,
  zAxes,
  zCurve,
  zEffOf,
  zGrid,
  zPath,
  zY,
} from '../../../src/tools/trumpet/plot';
import { PIECES, type Piece, type PieceData, pieceOf } from '../../../src/tools/trumpet/score';
import { loadScore } from '../../../src/tools/trumpet/scores/load';
import {
  ACCENT,
  DYNS,
  decodeVoice,
  HAIRS,
  type ScoreNote,
  STACC,
  TENUTO,
  TICKS,
} from '../../../src/tools/trumpet/scores/types';
import {
  AIR_FILLS,
  AIR_LAYERS,
  AIR_N,
  AIR_STEPS,
  airPoints,
  airQuads,
  airSpan,
  keyShapes,
  SIDE_ITEMS,
  SIDE_TEXT,
  SIDE_VIEW,
  VX,
} from '../../../src/tools/trumpet/side';
import {
  boreSteps,
  inputImpedance,
  lossyTube,
  type Peak,
  peaksOf,
  radImpedance,
  radReflect,
  transfer,
} from '../../../src/tools/trumpet/tmm';
import { roundNums, type Scenes, str, strTol } from '../support';

const scenes: Scenes = {};

/** 曲の音符（データ）を読み込む。読み込みの関数を通すので、場面の外で 1 度だけ待つ */
const FILES = ['hwv351', 'bwv-anh114', 'ave-maria', 'bwv508', 'napolitaine', 'hwv56', 'taps'] as const;
const LOADED: Record<string, PieceData> = {};
for (const f of FILES) LOADED[f] = await loadScore(f);
const NOFILE = await loadScore('ない').then(
  () => 'ok',
  (e: Error) => e.message,
);
const copy = (d: PieceData): PieceData => ({
  voices: d.voices.map((v) => v.map((n) => ({ ...n }))),
  bars: [...d.bars],
});
const calm = (v: number): number => (Math.abs(v) < 1e-9 ? 0 : v);
/** 数を 7 桁で文字にする（行にまとめるときの丸め） */
const r7 = (v: number): string => String(Number(v.toPrecision(7)));
/** 楽譜の音を 1 行にする。記号は s スラー始・e スラー終・r トリル・f フェルマータ・t スタッカート・a アクセント・u テヌート */
const sn = (n: ScoreNote): string =>
  `${r7(n.t)} ${r7(n.d)} ${n.n} ${n.slurOn ? 's' : ''}${n.slurOff ? 'e' : ''}${n.trill ? 'r' : ''}${n.fermata ? 'f' : ''}${n.stacc ? 't' : ''}${n.accent ? 'a' : ''}${n.tenuto ? 'u' : ''} ${n.dyn ?? ''}${n.hair ?? ''}`;
/** 演奏の音を 1 行にする */
const pn = (n: PNote): string =>
  `${r7(n.t)} ${r7(n.d)} ${r7(n.span)} ${n.m} ${r7(n.d0)} ${r7(n.d1)} ${n.slur ? 's' : '-'}${n.acc ? 'a' : '-'} ${n.tongue}`;

/* bore */
scenes['bore/air'] = () => ({ 既定: air(), 温度: [0, 20, 26.85, 27, 40].map((t) => air(t)) });
scenes['bore/定数'] = () => ({ SPEC, VALVE_LEN, FINGERINGS });
scenes['bore/profile'] = () => {
  const p = profile();
  return {
    head: p.head,
    tail: p.tail,
    cyl: [p.cylR, p.cylLen, p.bellR],
    長さ: [lenOf(p.head), lenOf(p.tail)],
    形を変える: ((q) => ({ head: q.head, tail: q.tail, cylR: q.cylR }))(
      profile({ ...SPEC, cupShape: 2.4, bellExp: 0.5, bbExp: 1, lpExp: 1, cupDepth: 12e-3, shoulder: 0 }),
    ),
    円錐のベル: ((q) => ({ 点の数: [q.head.x.length, q.tail.x.length], 開口: q.tail.r[q.tail.r.length - 1] }))(
      profile({ ...SPEC, bellExp: 1 }),
    ),
  };
};
scenes['bore/radiusAt と volumeOf'] = () => {
  const p = profile();
  const xs = [-1, 0, 0.004, 0.0123, 0.088, 0.2, 0.337, 0.5, 0.66, 1];
  return {
    head: xs.map((x) => radiusAt(p.head, x)),
    tail: xs.map((x) => radiusAt(p.tail, x)),
    体積: [
      [0, 0.088],
      [0, 1],
      [0.1, 0.2],
      [0.3, 0.1],
      [0.5, 0.5],
      [-1, 0.01],
    ].map(([a, b]) => volumeOf(p.head, a, b)),
    ベルの体積: volumeOf(p.tail, 0, 0.66),
    一点だけ: radiusAt({ x: Float64Array.from([1]), r: Float64Array.from([2]) }, 1.5),
    同じ位置の点: radiusAt({ x: Float64Array.from([0, 1, 1, 2]), r: Float64Array.from([1, 2, 3, 4]) }, 1),
  };
};

/* tmm */
scenes['tmm/lossyTube と放射'] = () => {
  const a = air(27);
  return {
    lossyTube: [
      [100, 0.0058],
      [1000, 0.0058],
      [440, 0.06],
    ].map(([f, r]) => lossyTube(a, f, r)),
    radReflect: [50, 200, 800, 2500].map((f) => radReflect(a, f, 0.0615)),
    radImpedance: [50, 200, 800, 2500].map((f) => radImpedance(a, f, 0.0615)),
    細い管: radImpedance(a, 500, 0.003),
  };
};
scenes['tmm/boreSteps と inputImpedance'] = () => {
  const a = air(27),
    p = profile(),
    s = boreSteps(p, 0, 2e-3),
    s2 = boreSteps(p, VALVE_LEN[0] + VALVE_LEN[1], 2e-3);
  const fr = [80, 117, 233, 350, 466, 700, 932, 1500];
  return {
    steps: { 数: s.len.length, len: s.len, rad: s.rad, end: s.end },
    弁を押す: { 数: s2.len.length, 全長の差: s2.len.reduce((x, y) => x + y, 0) - s.len.reduce((x, y) => x + y, 0) },
    Z: fr.map((f) => inputImpedance(a, s, f)),
    Z弁: fr.map((f) => inputImpedance(a, s2, f)),
    transfer: fr.map((f) => transfer(a, s, f)),
    温度違い: inputImpedance(air(15), s, 466),
  };
};
scenes['tmm/peaksOf'] = () => {
  const n = 200,
    f = Float64Array.from({ length: n }, (_, i) => 100 + i * 5),
    z = Float64Array.from(f, (x) => 1 / (1 + ((x - 400) / 20) ** 2) + 0.6 / (1 + ((x - 700) / 40) ** 2) + 0.05);
  const noPeak = Float64Array.from({ length: 30 }, (_, i) => 100 - i);
  const edge: Peak[] = peaksOf(Float64Array.from([1, 2, 3, 4]), Float64Array.from([1, 3, 2, 1]));
  return {
    山: peaksOf(f, z),
    山なし: peaksOf(
      Float64Array.from({ length: 30 }, (_, i) => i),
      noPeak,
    ),
    端の山: edge,
  };
};

/* plot */
scenes['plot/軸と目盛り'] = () => ({
  ZH,
  LX: [60, 100, 500, 1000, 2000].map(LX),
  fAtX: [0, 100, 200, 400].map(fAtX),
  往復: fAtX(LX(440)),
  zY: [0, 1e6, 60e6, 120e6, 500e6, 1e3].flatMap((z) => [zY(z, false), zY(z, true)]),
  zGrid: str(roundNums(zGrid())),
  zAxes: [str(zAxes(false)), str(zAxes(true))],
});
scenes['plot/zCurve'] = () => {
  const out: Record<string, unknown> = {};
  for (const [k, v, s] of [
    ['弁なし', [false, false, false], 0],
    ['全部と抜差し', [true, true, true], 0.02],
  ] as [string, boolean[], number][]) {
    const c = zCurve(v, s, 27);
    out[k] = {
      z: c.z,
      山: c.peaks.slice(0, 5),
      山の数: c.peaks.length,
      path: [str(roundNums(zPath(c, false))), str(roundNums(zPath(c, true)))],
    };
  }
  out.温度 = zCurve([false, false, false], 0, 15).peaks.slice(0, 2);
  return out;
};
scenes['plot/mouthpieceResonance と zEffOf'] = () => ({
  共鳴: [27, 15].map(mouthpieceResonance),
  zEff: [
    [false, false, false],
    [true, true, true],
  ].map(zEffOf),
});

/* guide */
scenes['guide/lossK と lossFilter'] = () => {
  const a = air(27);
  const f0 = lossFilter(0, 22050),
    f1 = lossFilter(lossK(a, 20), 22050),
    f2 = lossFilter(lossK(a, 200), 22050);
  return {
    lossK: [1, 20, 200].map((s) => lossK(a, s)),
    ゼロ: f0.c,
    係数: [f1.c, f2.c],
    応答: [0.01, 0.1, 0.5, 1, 2].map((w) => [f1.response(w), f2.response(w)]),
  };
};
scenes['guide/Cascade'] = () => {
  const c = new Cascade(Float64Array.from([0.5, 0.2, -0.3, 0.9, -0.1, 0.4]));
  const out = Array.from({ length: 12 }, (_, i) => c.run(i === 0 ? 1 : 0));
  c.reset();
  const again = Array.from({ length: 12 }, (_, i) => c.run(i === 0 ? 1 : 0));
  const d = c.clone();
  return {
    インパルス: out,
    リセット後: again.every((v, i) => v === out[i]),
    clone: [d.run(1), c.run(1)],
    応答: c.response(0.7),
  };
};
scenes['guide/Delay'] = () => {
  const d = new Delay(20, 5);
  for (let i = 0; i < 40; i++) d.write(Math.sin(i / 3));
  const a = [d.read(), d.readAt(2), d.readAt(2.5), d.readAt(7.25), d.peek(1), d.peek(5), d.peek(0)];
  d.d = 5.5;
  const b = d.read();
  d.clear();
  return { 読む: a, 小数遅延: b, clear後: [d.read(), d.peek(3)] };
};
/* instrument */
scenes['instrument/定数'] = () => ({ VALVE_TIME, RAD_SIDE, RAD_FRONT, LIPS_T, CYL_EXTRA });

/* notes */
scenes['notes/表'] = () => ({ FINGERS, PARTIALS, LOW, HIGH });
scenes['notes/関数'] = () => {
  const combos = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [!!(i & 1), !!(i & 2), !!(i & 4)]);
  return {
    semiOf: combos.map((v) => semiOf(v)),
    openNote: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(openNote),
    fingering: Array.from({ length: 50 }, (_, i) => fingering(40 + i)),
    mtof: [0, 33, 52, 60, 69, 70, 86, 127].map(mtof),
    nameOf: [-1, 0, 21, 46, 52, 60, 61, 69.4, 69.6, 86, 127].map(nameOf),
  };
};

/* calib */
scenes['calib/CALIB と RES_DEV'] = () => ({
  音の数: Object.keys(CALIB).length,
  範囲: [Math.min(...Object.keys(CALIB).map(Number)), Math.max(...Object.keys(CALIB).map(Number))],
  行の数: Object.fromEntries(Object.entries(CALIB).map(([k, v]) => [k, v.length])),
  例: [52, 59, 70, 86].map((m) => CALIB[m] ?? null),
  圧力の順: Object.values(CALIB).every((rows) => rows.every((r, i) => i === 0 || r[0] > rows[i - 1][0])),
  RES_DEV,
});

/* score */
scenes['score/PIECES'] = () => ({ 数: PIECES.length, 曲: PIECES });
scenes['score/pieceOf'] = () => ({
  一致: PIECES.map((p) => pieceOf(p.v).v),
  なし: pieceOf('ない').v,
  空: pieceOf('').v,
});

/* scores/types */
scenes['scores/types 定数'] = () => ({ DYNS, HAIRS, TICKS, STACC, ACCENT, TENUTO });
scenes['scores/types decodeVoice'] = () => ({
  基本: decodeVoice('0,960,0,60 960,480,0,62 480,480,0,64').map(sn),
  記号: decodeVoice(
    `0,960,${1 + 16 + 64 * 5},60 960,960,${2 + 4},62 960,960,${8 + 32 + 64 * 9},64 960,960,${STACC},65`,
  ).map(sn),
  アクセントとテヌート: decodeVoice(
    `0,480,${ACCENT},60 480,480,${TENUTO},62 480,480,${STACC + ACCENT + TENUTO},64`,
  ).map(sn),
  負の間: decodeVoice('-960,480,0,60 480,480,0,62').map(sn),
  空: decodeVoice(''),
  余分な空白: decodeVoice('  0,960,0,60   960,960,0,62  ').map(sn),
});
scenes['scores/load 曲ごとの大きさ'] = () =>
  Object.fromEntries(
    FILES.map((f) => {
      const d = LOADED[f],
        v = d.voices[0];
      return [
        f,
        {
          声部: d.voices.length,
          音: d.voices.map((x) => x.length),
          小節: d.bars.length,
          最初: sn(v[0]),
          最後: sn(v[v.length - 1]),
          時間順: v.every((n, i) => i === 0 || n.t >= v[i - 1].t),
          音域: [Math.min(...v.map((n) => n.n)), Math.max(...v.map((n) => n.n))],
        },
      ];
    }),
  );
scenes['scores/load 読み込めない名前'] = () => ({ 結果: NOFILE });

/* perform */
scenes['perform/dynOfDb'] = () => [-30, -12, -7, 0, 5, 9, 12, 30].map(dynOfDb);
const note = (t: number, d: number, n: number, o: Partial<ScoreNote> = {}): ScoreNote => ({
  t,
  d,
  n,
  slurOn: false,
  slurOff: false,
  trill: false,
  fermata: false,
  stacc: false,
  accent: false,
  tenuto: false,
  ...o,
});
scenes['perform/levelOfMarks'] = () => {
  const ns: ScoreNote[] = [
    note(0, 1, 60, { dyn: 'p' }),
    note(1, 1, 62, { hair: '<' }),
    note(2, 1, 64),
    note(3, 1, 65, { hair: '!', dyn: 'f' }),
    note(4, 1, 67, { hair: '>' }),
    note(5, 1, 65, { hair: '!' }),
    note(6, 1, 64, { dyn: 'sfz' }),
    note(7, 1, 62, { dyn: 'xx' }),
  ];
  const f = levelOfMarks(ns);
  return {
    曲線: Array.from({ length: 33 }, (_, i) => f(i * 0.25 - 0.5)),
    空: levelOfMarks([])(3),
    一つ: levelOfMarks([note(0, 1, 60, { dyn: 'ff' })])(2),
  };
};
/** 演奏の結果を縮める */
const perf = (pc: Piece, data: PieceData, tempo: number, expr: 'plain' | 'phrase', head = 3) => {
  const p = performPiece(pc, data, tempo, expr),
    n = p.notes;
  return {
    音の数: n.length,
    先頭: n.slice(0, head).map(pn),
    最後: n.slice(n.length - (head ? 1 : 0)).map(pn),
    全体: strTol(n.map(pn).join('|')),
    合計: {
      d: n.reduce((a, x) => a + x.d, 0),
      span: n.reduce((a, x) => a + x.span, 0),
      slur: n.filter((x) => x.slur).length,
      acc: n.filter((x) => x.acc).length,
      da: n.filter((x) => x.tongue === 'da').length,
    },
    時刻: [0, 4, 8, 16, 100].map((b) => p.secAt(b)),
    拍: [0, 0.3, 1, 5, 10, 100].map((s) => p.beatAt(s)),
  };
};
const piece = (v: string): Piece => pieceOf(v);
scenes['perform/taps'] = () => ({
  素: perf(piece('taps'), LOADED.taps, 1, 'plain'),
  楽句: perf(piece('taps'), LOADED.taps, 1, 'phrase'),
  速い: perf(piece('taps'), LOADED.taps, 1.5, 'phrase'),
});
scenes['perform/各曲'] = () =>
  Object.fromEntries(PIECES.map((pc) => [pc.v, { 楽句: perf(pc, LOADED[pc.file], 1.2, 'phrase', 0) }]));
scenes['perform/自作の曲 記号'] = () => {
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
    license: 'pd',
    qpmMap: [
      [8, 60],
      [4, 120],
    ],
  };
  const voice: ScoreNote[] = [
    note(0, 1, 60, { slurOn: true, tenuto: true }),
    note(1, 1, 62, { slurOff: true }),
    note(2, 1, 62, { accent: true }),
    note(3, 1, 64, { stacc: true }),
    note(4, 2, 65, { trill: true, dyn: 'p' }),
    note(6, 1, 67, { fermata: true }),
    note(7, 1, 100),
    note(8, 1, 20),
    note(10, 2, 69),
  ];
  const data: PieceData = { voices: [voice], bars: [0, 4, 8] };
  return {
    素: perf(pc, data, 1, 'plain'),
    楽句: perf(pc, data, 0.7, 'phrase'),
    空: performPiece(pc, { voices: [], bars: [] }, 1, 'plain').notes,
    空の声部: performPiece(pc, { voices: [[]], bars: [] }, 1, 'phrase').notes,
  };
};
scenes['perform/入力を変えない'] = () => {
  const d = copy(LOADED.taps),
    before = JSON.stringify(d);
  performPiece(piece('taps'), d, 1, 'phrase');
  return { 同じ: JSON.stringify(d) === before };
};

/* player の control */
scenes['player/control'] = () => {
  const out: Record<string, unknown> = {};
  for (const m of [52, 59, 70, 100, 30]) out[`m ${m}`] = [0, 0.97, 2].map((d) => control(m, d));
  return out;
};

/* file */
const fn = (t: number, d: number, n: number, v = 80) => ({ t, d, n, v });
scenes['file/monophonic'] = () => ({
  和音: monophonic([fn(0, 1, 60), fn(0, 1, 64), fn(0, 1, 67), fn(1, 1, 62)]),
  重なり: monophonic([fn(0, 2, 60), fn(1, 2, 62), fn(1.5, 1, 64)]),
  同じ開始の順序: monophonic([fn(0, 1, 67), fn(0, 2, 60)]),
  順不同: monophonic([fn(2, 1, 62), fn(0, 1, 60), fn(1, 1, 61)]),
  空: monophonic([]),
  入力を変えない: ((a) => {
    monophonic(a);
    return a;
  })([fn(0, 2, 60), fn(1, 2, 62)]),
});
scenes['file/voiceOf'] = () =>
  voiceOf([
    fn(0, 0.5, 60, 20),
    fn(0.5, 0.5, 62, 40),
    fn(1, 0.5, 64, 60),
    fn(1.5, 0.5, 65, 80),
    fn(2, 1, 67, 100),
    fn(4, 1, 69, 127),
    fn(6, 0.5, 70, 80),
    fn(7, 0.5, 72, 80),
    fn(7.5, 0.5, 74, 80),
  ]).map(sn);
scenes['file/fileSong'] = () => {
  const smf: Smf = { ev: [], bpm: 96, tempo: [], starts: [0, 3, 6, 9, 12], end: 14, chans: [0], names: [''], sig: [] };
  const notes = [fn(0, 1, 40), fn(1, 1, 45, 30), fn(2, 1, 100), fn(3.5, 1, 62), fn(5, 1, 76, 120), fn(5, 1, 80, 120)];
  const a = fileSong(smf, notes, 0, 'うた'),
    b = fileSong(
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
    c = fileSong(smf, [fn(3.2, 1, 60)], 0, '途中から'),
    d = fileSong(smf, [], 0, '空');
  const q = (x: { piece: Piece; data: PieceData }) => ({
    piece: x.piece,
    音: x.data.voices.map((v) => v.map(sn)),
    小節: x.data.bars,
  });
  return { 音: q(a), 移す: q(b), 途中から: q(c), 空: q(d) };
};

/* side */
scenes['side/定数'] = () => ({
  SIDE_VIEW,
  VX,
  AIR_LAYERS,
  AIR_N,
  AIR_STEPS,
  AIR_FILLS: [
    AIR_FILLS.length,
    AIR_FILLS[0],
    AIR_FILLS[AIR_STEPS - 1],
    AIR_FILLS[AIR_STEPS],
    AIR_FILLS[AIR_STEPS + 1],
    AIR_FILLS[2 * AIR_STEPS],
  ],
  SIDE_TEXT,
});
scenes['side/SIDE_ITEMS'] = () => ({
  数: SIDE_ITEMS.length,
  部品: SIDE_ITEMS.map((it) =>
    'air' in it ? `air ${it.air}` : `${it.cls} ${it.name} ${str(roundNums(it.d)).replace(/ "[^"]*"$/, '')}`,
  ),
});
scenes['side/keyShapes'] = () => {
  const out: Record<string, unknown> = {};
  for (const p of [
    [0, 0, 0],
    [0.2, 1, 0.9],
  ]) {
    const k = keyShapes(p);
    out[p.join(',')] = {
      stems: str(roundNums(k.stems)),
      caps: k.caps.map((c) => str(roundNums(c))),
      pearls: k.pearls.map((c) => str(roundNums(c))),
      marks: k.marks.map((c) => str(roundNums(c))),
    };
  }
  return out;
};
scenes['side/airQuads'] = () => {
  const out: Record<string, unknown> = {};
  for (const [i, f] of FINGERS.entries()) {
    if (i % 2) continue;
    const q = airQuads(f.v);
    out[`${f.name}`] = {
      数: q.length,
      層: Object.fromEntries(AIR_LAYERS.map((l) => [l, q.filter((x) => x.layer === l).length])),
      要素: Array.from({ length: 9 }, (_, el) => q.filter((x) => x.el === el).length),
      先頭: q.slice(0, 2).map((x) => ({ ...x, d: str(roundNums(x.d)) })),
      全体: str(roundNums(q.map((x) => `${x.layer}${x.el}${x.s.toFixed(3)}${x.d}`).join(''))),
      番号: i,
    };
  }
  return out;
};
scenes['side/airPoints と airSpan'] = () => {
  const pts = airPoints();
  return {
    pts,
    数: pts.length / 2,
    span: [
      [0, 0],
      [0, 0.5],
      [0, 1],
      [1, 0.3],
      [3, 0.5],
      [8, 0.999],
      [5, 0],
    ].map(([el, s]) => airSpan(el, s)),
    合計: AIR_N.reduce((a, b) => a + b, 0),
    端: calm(airSpan(2, 1)[2]),
  };
};

export default scenes;
