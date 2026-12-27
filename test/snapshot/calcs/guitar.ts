/**
 * guitar の計算の固定。strings（弦の物理量と損失）・body（胴のモデルと駒のアドミタンス・音圧）・
 * model（結合したモード・撥弦・共鳴・ビブラート）・noise（すべる音）・chords（押さえ方と次のコードと推定）・
 * score（曲の解析関数と運指）・file（MIDI の音符の寄せ集め）・engine（胴のモデルを渡す形と定位の重みだけ）。
 * 対象外は engine.ts の Engine・Voice など音を作るクラス、worklet.ts、worker.ts、audio.ts（音の出力）、
 * score.ts の PIECES と chaconne.ts（曲のデータ）、このフォルダの client・model（モデルの作り直し）・view・play・midi・chord-box と neck・plot・params（描画と状態）
 */

import { AIR, etaAir } from '../../../src/lib/acoustics/air';
import {
  admittance,
  BODY_TYPES,
  type Body,
  type BodySpec,
  bodyTypeOf,
  CV_H,
  cvLp,
  F_TOP,
  makeBody,
  pressure,
  R_MIC,
  WOODS,
  woodOf,
  yCv,
} from '../../../src/lib/acoustics/guitar/body';
import { bodyDesc } from '../../../src/lib/acoustics/guitar/engine';
import {
  bendRatio,
  coefAt,
  type Guitar,
  type Modes,
  modesOf,
  type Partner,
  type PluckSpec,
  pluckOf,
  shapeOf,
  symOf,
  TOOLS,
  t60,
  toolOf,
  tuneCoupled,
} from '../../../src/lib/acoustics/guitar/model';
import {
  betaOf,
  etaString,
  f1Of,
  fretX,
  MATERIALS,
  matOf,
  SETS,
  setOf,
  stringPhys,
  TUNINGS,
  tensionFor,
  tuningOf,
  WRAP_FILL,
} from '../../../src/lib/acoustics/guitar/strings';
import { panGains } from '../../../src/lib/acoustics/pan';
import { dynamics } from '../../../src/lib/music/expression';
import type { FilePart } from '../../../src/lib/music/midi-file';
import { noteHz, noteName } from '../../../src/lib/music/note';
import { C, cabs } from '../../../src/lib/num/complex';
import { mulberry32 as rng } from '../../../src/lib/num/rng';
import {
  CHORD_CODES,
  CHORD_KEYS,
  chordName,
  guessChord,
  NEXT_CODES,
  NEXT_KEYS,
  nextChords,
  QUALITIES,
  qualityOf,
  ROOT_CODES,
  ROOT_KEYS,
  ROOTS,
  shapeText,
  voicings,
} from '../../../src/tools/guitar/chords';
import { fileNotes, fileRange } from '../../../src/tools/guitar/file';
import { type SlideSpec, slideNoise } from '../../../src/tools/guitar/noise';
import { accents, finger, midiOf, type Note, type Placed, parts, pieceOf, seq } from '../../../src/tools/guitar/score';
import type { Scenes } from '../support';

const scenes: Scenes = {};

/* ---------- strings ---------- */
scenes['strings/定数と表'] = () => ({ AIR, WRAP_FILL, MATERIALS, TUNINGS, SETS });
scenes['strings/matOf・tuningOf・setOf・woodOf・bodyTypeOf'] = () => ({
  matOf: [matOf('steel').v, matOf('????').v],
  tuningOf: [tuningOf('dadgad').v, tuningOf('????').v],
  setOf: [setOf('steel').v, setOf('????').v],
  woodOf: [woodOf('cedar').v, woodOf('????').v],
  bodyTypeOf: [bodyTypeOf('dread').v, bodyTypeOf('????').v],
});
scenes['strings/noteHz・noteName'] = () => ({
  hz: [-12, 0, 40, 57, 60, 64, 69, 81, 127].map(noteHz),
  name: [-1, 0, 11, 12, 40, 60, 61, 69, 127].map(noteName),
});
for (const set of SETS)
  scenes[`strings/stringPhys ${set.v}`] = () =>
    set.strings.map((sp) => {
      const p = stringPhys(sp);
      return {
        d: p.d,
        dc: p.dc,
        mu: p.mu,
        B: p.B,
        T: p.T,
        pw: p.pw,
        f1: f1Of(p, set.L),
        beta: betaOf(p, set.L),
        etaAir: etaAir(p.d, p.mu, 440),
        eta: [1, 2, 5, 20].map((n) => etaString(p, set.L, n, f1Of(p, set.L) * n)),
      };
    });
scenes['strings/tensionFor は f1Of の逆'] = () =>
  SETS.flatMap((set) =>
    set.strings.map((sp, i) => {
      const p = stringPhys(sp),
        f = noteHz(TUNINGS[0].notes[i]),
        { T: _T, ...rest } = p,
        T = tensionFor(rest, set.L, f);
      return { T, f1: f1Of({ ...p, T }, set.L), f };
    }),
  );
scenes['strings/fretX'] = () => [0, 1, 5, 12, 19, 24].map((n) => fretX(0.65, n));
scenes['strings/etaAir'] = () => [50, 440, 5000].map((f) => etaAir(1e-3, 5e-4, f));

/* ---------- body ---------- */
const SPECS: Record<string, BodySpec> = {
  'クラシック・スプルース': { type: 'classical', wood: 'spruce', h: 2.5e-3, V: 13e-3, dh: 85e-3 },
  'クラシック・シダー': { type: 'classical', wood: 'cedar', h: 2.5e-3, V: 13e-3, dh: 85e-3 },
  'ドレッドノート・スプルース': { type: 'dread', wood: 'spruce', h: 2.9e-3, V: 17.5e-3, dh: 100e-3 },
  '薄い板・大きい穴': { type: 'classical', wood: 'spruce', h: 1.8e-3, V: 20e-3, dh: 110e-3 },
  '厚い板・小さい穴': { type: 'dread', wood: 'cedar', h: 4e-3, V: 10e-3, dh: 60e-3 },
};
/** 胴の値の要約。統計的なモードは列ごとに出す */
function bodyOut(b: Body) {
  const { stat, cv, spec: _s, ...rest } = b;
  return {
    ...rest,
    cv: cv.map((c) => ({ lam: c.lam, r: c.r })),
    n統計: stat.length,
    stat: {
      f: stat.map((m) => m.f),
      eta: stat.map((m) => m.eta),
      m: stat.map((m) => m.m),
      th: stat.map((m) => m.th),
      G: stat.map((m) => m.G),
    },
    cvLp: cvLp(b),
  };
}
scenes['body/定数と表'] = () => ({ WOODS, BODY_TYPES, F_TOP, R_MIC, CV_H });
scenes['body/複素数の関数'] = () => {
  const a = C.cx(3, -4),
    b = C.cx(-1, 2);
  return {
    add: C.add(a, b),
    sub: C.sub(a, b),
    mul: C.mul(a, b),
    div: C.div(a, b),
    scl: C.scl(a, 0.5),
    exp: C.cexp(C.cx(0.5, Math.PI / 3)),
    cabs: cabs(a),
    cx: C.cx(1),
  };
};
scenes['body/rng'] = () => {
  const r = rng(3);
  return Array.from({ length: 8 }, () => r());
};
for (const k of ['クラシック・スプルース', 'ドレッドノート・スプルース', '厚い板・小さい穴'])
  scenes[`body/makeBody ${k}`] = () => bodyOut(makeBody(SPECS[k]));
scenes['body/makeBody 材と寸法の違い（主な値だけ）'] = () =>
  Object.fromEntries(
    ['クラシック・シダー', '薄い板・大きい穴'].map((k) => {
      const b = makeBody(SPECS[k]);
      return [
        k,
        {
          fp0: b.fp0,
          fp: b.fp,
          fh: b.fh,
          fm: b.fm,
          fpl: b.fpl,
          fc: b.fc,
          df: b.df,
          D: b.D,
          統計の数: b.stat.length,
          先頭: b.stat.slice(0, 2),
        },
      ];
    }),
  );
scenes['body/yCv・admittance・pressure'] = () => {
  const b = makeBody(SPECS['クラシック・スプルース']),
    fs = [50, 100, 200, 400, 800, 1600, 3200, 6400];
  const pack = (c: { re: number; im: number }) => [c.re, c.im];
  return {
    yCv: fs.map((f) => pack(yCv(b, C.cx(2 * Math.PI * f)))),
    yCv複素: pack(yCv(b, C.cx(2 * Math.PI * 200, 30))),
    垂直: fs.map((f) => pack(admittance(b, C.cx(2 * Math.PI * f), 0))),
    平行: fs.map((f) => pack(admittance(b, C.cx(2 * Math.PI * f), 1))),
    pressure: fs.map((f) => pack(pressure(b, f))),
  };
};
scenes['body/pressure ドレッドノート'] = () => {
  const b = makeBody(SPECS['ドレッドノート・スプルース']);
  return [60, 120, 250, 500, 1000, 2000, 4000].map((f) => {
    const p = pressure(b, f);
    return [p.re, p.im];
  });
};

/* ---------- ギター 1 台の組み立て ---------- */
/** セットの弦に、標準の調弦の高さになる張力を与えた 1 台（結合は考えない張力） */
function guitar(setId = 'nylon', spec: BodySpec = SPECS['クラシック・スプルース']): Guitar {
  const set = setOf(setId);
  const str = set.strings.map((sp, i) => {
    const p = stringPhys(sp),
      { T: _T, ...rest } = p;
    return { ...p, T: tensionFor(rest, set.L, noteHz(TUNINGS[0].notes[i])) };
  });
  return { L: set.L, frets: set.frets, str, body: makeBody(spec) };
}
/** モードの中身。大きい配列は要約になる */
const modesOut = (m: Modes) => ({ L: m.L, N: m.N, w: m.w, s: m.s, w0: m.w0, s0: m.s0 });
const FS = 12000;

/* ---------- model ---------- */
scenes['model/modesOf'] = () => {
  const g = guitar();
  return Object.fromEntries(
    [
      [0, 0],
      [0, 5],
      [2, 12],
      [5, 3],
    ].map(([si, fret]) => [`弦${si + 1} フレット${fret}`, modesOut(modesOf(g, si, fret, FS))]),
  );
};
scenes['model/modesOf nMax と fs'] = () => {
  const g = guitar();
  return {
    nMax5: modesOut(modesOf(g, 3, 0, FS, 5)),
    fs低い: modesOut(modesOf(g, 3, 0, 2000)),
    fs高い: modesOut(modesOf(g, 0, 0, 48000, 12)),
  };
};
scenes['model/modesOf スチール'] = () => {
  const g = guitar('steel', SPECS['ドレッドノート・スプルース']);
  return { 弦1: modesOut(modesOf(g, 0, 0, FS, 24)), 弦6: modesOut(modesOf(g, 5, 2, FS, 24)) };
};
scenes['model/tuneCoupled'] = () => {
  const g = guitar();
  return [0, 2, 5].map((si) => ({ T前: g.str[si].T, T後: tuneCoupled(g, si, noteHz(TUNINGS[0].notes[si])) }));
};
scenes['model/TOOLS・toolOf'] = () => ({ TOOLS, 既定: toolOf('????').v, 爪: toolOf('nail').v });
const PL: PluckSpec = { pos: 0.1, amp: 2e-3, width: 12e-3, soft: 7.5e-3, angle: 1 };
scenes['model/pluckOf 道具ごと'] = () => {
  const g = guitar(),
    m = modesOf(g, 1, 0, FS, 24);
  return Object.fromEntries(
    TOOLS.map((t) => {
      const p = pluckOf(g, 1, m, { ...PL, width: t.w, soft: t.soft });
      return [t.v, { a: p.a, f0: p.f0 }];
    }),
  );
};
scenes['model/pluckOf 位置と向き'] = () => {
  const g = guitar(),
    m = modesOf(g, 1, 0, FS, 16);
  return Object.fromEntries(
    [
      ['駒に近い', { ...PL, pos: 0.03 }],
      ['中央', { ...PL, pos: m.L / 2 }],
      ['ナット側', { ...PL, pos: m.L - 0.0005 }],
      ['範囲外', { ...PL, pos: -1 }],
      ['平行', { ...PL, angle: 0 }],
      ['垂直', { ...PL, angle: Math.PI / 2 }],
      ['幅 0', { ...PL, width: 0, soft: 0 }],
    ].map(([k, sp]) => {
      const p = pluckOf(g, 1, m, sp as PluckSpec);
      return [k as string, { a: p.a, f0: p.f0 }];
    }),
  );
};
scenes['model/symOf 共鳴あり'] = () => {
  /* 6 弦を弾き、ほかの弦の部分音が近いか確かめる。標準の調弦では 1・6 弦（E）の部分音が重なる */
  const g = guitar(),
    m = modesOf(g, 5, 0, FS, 40),
    pl = pluckOf(g, 5, m, PL),
    partners: Partner[] = [0, 1, 2, 3, 4].map((si) => ({ si, m: modesOf(g, si, 0, FS, 40) })),
    r = symOf(g, 5, pl, partners);
  return {
    main: r.main,
    sym: [...r.sym.entries()].map(([si, s]) => ({ si, ...s })),
  };
};
scenes['model/symOf 相手なし'] = () => {
  const g = guitar(),
    m = modesOf(g, 5, 0, FS, 20),
    r = symOf(g, 5, pluckOf(g, 5, m, PL), []);
  return { main: r.main, symN: r.sym.size };
};
scenes['model/symOf 1 弦を押さえる'] = () => {
  const g = guitar(),
    m = modesOf(g, 1, 7, FS, 30),
    partners: Partner[] = [0, 2, 3].map((si) => ({ si, m: modesOf(g, si, 0, FS, 30) })),
    r = symOf(g, 1, pluckOf(g, 1, m, PL), partners);
  return { main: r.main, sym: [...r.sym.entries()].map(([si, s]) => ({ si, ...s })) };
};
scenes['model/coefAt・shapeOf'] = () => {
  const g = guitar(),
    m = modesOf(g, 1, 0, FS, 24),
    p = pluckOf(g, 1, m, PL);
  return {
    t0: coefAt(p, 0, 0, 1),
    後: coefAt(p, 0.003, 0.003, 1),
    スロー: coefAt(p, 0.0005, 0.02, 0.5),
    nMax: coefAt(p, 0, 0, 1, 5),
    形: [0, 0.05, 0.1, 0.3, m.L].map((xb) => shapeOf(coefAt(p, 0, 0, 1), m.L, xb)),
    空: shapeOf(new Float64Array(0), 0.65, 0.1),
  };
};
scenes['model/t60'] = () => [0.5, 5, 50, 500].map(t60);
scenes['model/bendRatio'] = () => {
  const g = guitar('steel', SPECS['ドレッドノート・スプルース']);
  const p = g.str[1];
  return {
    押し上げ: [0, 1e-3, 3e-3, 6e-3, 1e-2].map((d) => bendRatio(p, g.L, 5, d, 0)),
    弦の向き: [-2e-3, -1e-3, 0, 1e-3, 3e-3].map((u) => bendRatio(p, g.L, 5, 0, u)),
    開放弦: bendRatio(p, g.L, 0, 5e-3, 1e-3),
    高いフレット: bendRatio(p, g.L, 17, 5e-3, 1e-3),
    張力下限: bendRatio(p, g.L, 3, 0, -5),
  };
};

/* ---------- noise ---------- */
const SLIDE: SlideSpec = { wound: true, pw: 0.3e-3, fL: 4000, dist: 0.05, dur: 0.15, level: 1 };
scenes['noise/slideNoise 巻弦'] = () => slideNoise(SLIDE, 8000);
scenes['noise/slideNoise プレーン弦'] = () => slideNoise({ ...SLIDE, wound: false }, 8000);
scenes['noise/slideNoise 条件を変える'] = () => ({
  速い: slideNoise({ ...SLIDE, dist: 0.2, dur: 0.1 }, 8000),
  音量: slideNoise({ ...SLIDE, level: 0.3 }, 8000),
  種: slideNoise({ ...SLIDE, seed: 99 }, 8000),
  距離0: slideNoise({ ...SLIDE, dist: 0 }, 8000),
  fL高い: slideNoise({ ...SLIDE, fL: 20000 }, 8000),
  細かい巻き: slideNoise({ ...SLIDE, pw: 0.05e-3, fL: 100 }, 8000),
});

/* ---------- chords ---------- */
const OPEN = TUNINGS[0].notes;
scenes['chords/定数'] = () => ({
  ROOTS,
  QUALITIES,
});
scenes['chords/キーの割り当て'] = () => ({ ROOT_KEYS, ROOT_CODES, NEXT_KEYS, NEXT_CODES, CHORD_KEYS, CHORD_CODES });
scenes['chords/qualityOf・chordName・shapeText'] = () => ({
  qualityOf: [qualityOf('m7').l, qualityOf('????').l],
  chordName: [chordName(0, qualityOf('M')), chordName(3, qualityOf('m7b5')), chordName(11, qualityOf('add9'))],
  shapeText: [shapeText([0, 1, 0, 2, 3, -1]), shapeText([-1, 10, 12, 9, 0, 3]), shapeText([]), shapeText([-1, -1])],
});
const voiceOut = (open: readonly number[], frets: number, root: number, v: string) => {
  const r = voicings(open, frets, root, qualityOf(v));
  return { best: r.best, list: r.list.map((x) => `${shapeText(x.f)} ${x.barre ? 'セーハ' : ''} ${x.cost}`) };
};
scenes['chords/voicings 全部の種類（根音 C・標準・19 フレット）'] = () =>
  Object.fromEntries(QUALITIES.map((q) => [q.v, voiceOut(OPEN, 19, 0, q.v)]));
scenes['chords/voicings 根音を変える'] = () =>
  Object.fromEntries([1, 4, 6, 9, 11].map((r) => [ROOTS[r], voiceOut(OPEN, 19, r, 'M')]));
scenes['chords/voicings 調弦とフレット'] = () => ({
  ドロップD: voiceOut(TUNINGS[1].notes, 19, 2, 'M'),
  DADGAD: voiceOut(TUNINGS[2].notes, 20, 2, 'sus4'),
  オープンG: voiceOut(TUNINGS[3].notes, 20, 7, 'M'),
  フレット少: voiceOut(OPEN, 5, 0, 'M'),
  フレット0: voiceOut(OPEN, 3, 0, 'm'),
  弦3本: voiceOut([64, 59, 55], 12, 0, 'M'),
});
scenes['chords/nextChords'] = () =>
  Object.fromEntries(QUALITIES.map((q) => [q.v, nextChords(0, q).map((n) => `${chordName(n.root, n.q)} ${n.w}`)]));
scenes['chords/nextChords 根音'] = () =>
  Object.fromEntries(
    [5, 10].map((r) => [ROOTS[r], nextChords(r, qualityOf('M7')).map((n) => `${chordName(n.root, n.q)} ${n.w}`)]),
  );
scenes['chords/guessChord'] = () => {
  const g = (notes: number[]) => {
    const r = guessChord(notes);
    return r ? chordName(r.root, r.q) : null;
  };
  return {
    C: g([48, 52, 55]),
    Am7: g([45, 52, 55, 60, 64]),
    G7: g([43, 47, 50, 53]),
    転回: g([52, 55, 60]),
    Cdim7: g([48, 51, 54, 57]),
    sus4: g([50, 55, 57]),
    音2つ: g([60, 64]),
    空: g([1000, 1001, 1002]),
    重複: g([60, 60, 64, 64, 67, 67, 72]),
    不協和: g([60, 61, 62, 63, 64]),
    負: g([-12, -8, -5]),
  };
};

/* ---------- score ---------- */
scenes['score/midiOf'] = () => ({
  音名: ['C4', 'A4', 'C#4', 'C♯4', 'Db4', 'D♭4', 'B3', 'E2', 'C-1', 'G9'].map(midiOf),
  不正: ['H4', 'C', '', 'c4', 'C##4'].map((s) => {
    try {
      return midiOf(s);
    } catch (e) {
      return String(e);
    }
  }),
});
scenes['score/seq'] = () => ({
  単音: seq(0, 'C4/1 D4/.5 E4/.5'),
  和音と休符: seq(2, 'G2+D3/3 r/1 A4/2'),
  移調: seq(0, 'C4/1 E4/1', -12),
  空白の多い: seq(1, '  C4/1\n  D4/1 '),
  空: (() => {
    try {
      return seq(0, '');
    } catch (e) {
      return String(e);
    }
  })(),
});
/** 短い曲: 旋律と低音が重なり、長さと強さの変化がある */
const SONG = (): Note[] =>
  [...seq(0, 'E4/1 G4/.5 A4/.5 B4/1 C5/2 B4/1 A4/1 G4/2'), ...seq(0, 'C3/3 G2/3 A2/2')].sort(
    (a, b) => a.t - b.t || b.n - a.n,
  );
scenes['score/parts'] = () => ({ 曲: parts(SONG()), 和音: parts(seq(0, 'C3+E3+G3+C4/2 D4/1')), 空: parts([]) });
scenes['score/accents'] = () => ({
  曲: accents(SONG(), 3, 0),
  弱起: accents(SONG(), 4, 1),
  偶数拍子: accents(seq(0, 'C4/1 D4/1 E4/1 F4/1 G4/1 A4/1 B4/1 C5/1'), 4, 0),
  一定の長さ: accents(seq(0, 'C4/1 C4/1 C4/1'), 3, 0),
});
scenes['score/dynamics'] = () => {
  const at = (v: (number | undefined)[]): Placed[] => v.map((x, i) => ({ t: i, d: 1, n: 60, s: 0, f: 0, v: x }));
  return {
    あり: dynamics(at([40, 64, 100, 127, 64])),
    ベロシティなし: dynamics(at([undefined, undefined])),
    一部なし: dynamics(at([64, undefined, 90])),
    ゼロ: dynamics(at([64, 0])),
    空: dynamics([]),
  };
};
const fingerOut = (notes: Note[], open = OPEN, frets = 19, width = 64): string[] | string => {
  try {
    return finger(notes, open, frets, width).map((x) => `${x.t}:${x.n}→${x.s + 1}弦${x.f}`);
  } catch (e) {
    return String(e);
  }
};
scenes['score/finger 旋律と低音'] = () => fingerOut(SONG());
scenes['score/finger 和音'] = () => fingerOut(seq(0, 'E2+B2+E3+G#3+B3+E4/2 A2+E3+A3+C#4+E4/2 D3+A3+D4+F#4/2'));
scenes['score/finger 音域外と幅'] = () => ({
  低すぎる: fingerOut(seq(0, 'C2/1 E2/1')),
  高すぎる: fingerOut(seq(0, 'C7/1 E4/1')),
  同時7音: fingerOut(seq(0, 'E2+A2+D3+G3+B3+E4+A4/2')),
  幅1: fingerOut(SONG(), OPEN, 19, 1),
  ドロップD: fingerOut(seq(0, 'D2/1 A2/1 D3/1 F#3/1'), TUNINGS[1].notes),
  空: fingerOut([]),
});
scenes['score/pieceOf'] = () => ({ 既定: pieceOf('????').v, 件数: pieceOf('bwv846').notes.length });

/* ---------- file ---------- */
const part = (id: string, notes: [number, number, number][]): FilePart => ({
  id,
  tr: 0,
  ch: 0,
  name: id,
  drum: false,
  notes: notes.map(([t, d, n]) => ({ t, d, n, v: 80 })),
  lo: Math.min(...notes.map((x) => x[2])),
  hi: Math.max(...notes.map((x) => x[2])),
  mean: 60,
});
scenes['file/fileRange'] = () => ({
  標準: fileRange(OPEN, 19),
  ドロップD: fileRange(TUNINGS[1].notes, 20),
  空: fileRange([], 5).map((x) => String(x)),
});
scenes['file/fileNotes'] = () => {
  const [lo, hi] = fileRange(OPEN, 19);
  const a = part('a', [
    [0, 1, 72],
    [1, 1, 76],
    [2, 2, 79],
    [2, 1, 79],
  ]);
  const b = part('b', [
    [0, 2, 36],
    [1, 1, 100],
    [2, 1, 55],
  ]);
  return {
    二つ: fileNotes([a, b], 0, lo, hi),
    移調: fileNotes([a, b], -12, lo, hi),
    一つ: fileNotes([a], 7, lo, hi),
    空: fileNotes([], 0, lo, hi),
    七音以上: fileNotes(
      [
        part(
          'c',
          [40, 43, 47, 52, 55, 59, 64, 67].map((n) => [0, 1, n] as [number, number, number]),
        ),
      ],
      0,
      lo,
      hi,
    ),
    同じ音の長さ: fileNotes(
      [
        part('d', [
          [0, 1, 60],
          [0, 3, 60],
        ]),
      ],
      0,
      lo,
      hi,
    ),
  };
};

/* ---------- engine（計算の関数だけ） ---------- */
scenes['engine/bodyDesc'] = () => {
  const d = bodyDesc(makeBody(SPECS['クラシック・スプルース']));
  return { cv: d.cv, lp: d.lp, n: d.st.length / 7, st: d.st };
};
scenes['engine/panGains'] = () => [-2, -1, -0.5, 0, 0.5, 1, 2].map(panGains);

export default scenes;
