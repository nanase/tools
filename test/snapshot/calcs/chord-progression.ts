/**
 * chord-progression の計算の固定。theory（調・度数・つながり・名前のある進行・ボイシング）・song（地図の格子・曲の計算・保存形式・記法）・
 * samples（サンプルの曲）・analyze（音からコード進行を推す）・band（型と和音ごとの音）・midi-play（パートの名前・アイコン・鳴っている音名）。
 * 和音の id は読み込みごとに増える通し番号なので出力から外す。
 * 音を鳴らす audio（CpAudio）・Player・MidiPlay（Web Audio の予約）・map・coaster・gtr・icons の絵・params は対象外
 */

import type { FNote } from '../../../src/lib/music/midi-file';
import { OFF, ON, PC, type Smf, type SmfEv } from '../../../src/lib/music/smf';
import { mulberry32 } from '../../../src/lib/num/rng';
import { analyze, chordsOf, keysOf } from '../../../src/tools/chord-progression/analyze';
import {
  bandNotes,
  MEMBER_NAMES,
  MEMBERS,
  type MemberId,
  memberOf,
  previewNotes,
  STYLES,
} from '../../../src/tools/chord-progression/band';
import { ICON } from '../../../src/tools/chord-progression/icons';
import { litAt, partIcon, progsOf, soundingAt, voiceName } from '../../../src/tools/chord-progression/midi-play';
import { SAMPLE0, SAMPLES, sampleSong } from '../../../src/tools/chord-progression/samples';
import {
  ALL_PLACES,
  adjacent,
  BPM_MAX,
  BPM_MIN,
  centroidOf,
  compute,
  cornersOf,
  degreeChord,
  fromFile,
  inLattice,
  keyAt,
  LAT,
  LENGTHS,
  nearestPlace,
  type Place,
  parseChords,
  parseKey,
  pcAt,
  pointAt,
  type SChord,
  type Song,
  STYLE_NAMES,
  STYLE_ORDER,
  samePlace,
  tensionOf,
  toFile,
  triadOf,
} from '../../../src/tools/chord-progression/song';
import {
  type Chord,
  chordName,
  DIATONIC,
  diatonicQ,
  findNamed,
  flatKey,
  func,
  inKey,
  KEY_NAMES,
  type Key,
  keyName,
  keyTonic,
  lvName,
  modeName,
  NAMED,
  namedNext,
  OTHER,
  QUAL_ORDER,
  QUALS,
  type Qual,
  roman,
  romanBase,
  rootName,
  sameKey,
  sigOf,
  stepOf,
  trans,
  VOICE_ORDER,
  VOICES,
  voicing,
} from '../../../src/tools/chord-progression/theory';
import { r9, type Scenes, str, strTol } from '../support';

const C: Key = { t: 0, m: 'maj' },
  Am: Key = { t: 9, m: 'min' },
  KEYS24: Key[] = [...Array(24)].map((_, i) => ({ t: i % 12, m: i < 12 ? 'maj' : 'min' }));

/** 和音の id（読み込みごとに増える通し番号）を外した曲 */
const bare = (s: Song | null) => (s ? { ...s, chords: s.chords.map(({ id: _id, ...c }) => c) } : null);
const bareChords = (list: readonly SChord[]) => list.map(({ id: _id, ...c }) => cs(c));
/** 名前のある進行の見つかり方を 1 行にする */
const named = (x: Parameters<typeof findNamed>[0]): string =>
  findNamed(x)
    .map((g) => (g ? `${g.n}${g.first ? '(頭)' : ''}${g.last ? '(尾)' : ''}` : '-'))
    .join(' ');
/** 推した和音を 1 行にする */
const segText = (x: ReturnType<typeof analyze>): string[] =>
  x.map((g) => `${r9(g.b)}-${r9(g.e)} ${g.r}${g.q} ${g.key.t}${g.key.m}`);
const ANALYZE = (...a: Parameters<typeof analyze>): string[] => segText(analyze(...a));

/** 曲の組み立て */
const song = (src: string, o: Partial<Song> = {}): Song => ({
  name: 'test',
  key: C,
  meter: 4,
  bpm: 100,
  style: 'pop',
  keys: 'pf',
  gtr: 'gtr',
  chords: parseChords(src),
  ...o,
});

/** 和音を 1 行の文字にする（根音・型・拍・地図の場所・転調） */
const cs = (c: Omit<SChord, 'id'>): string =>
  `${c.r}${c.q}:${c.b}@${c.at.i},${c.at.j}${c.at.up ? 'u' : 'd'}${c.mod ? `>${c.mod.t}${c.mod.m}` : ''}`;
const songLine = (x: Song | null): string | null =>
  x
    ? `${x.name}|${x.key.t}${x.key.m}|${x.meter}|${x.bpm}|${x.style}|${x.keys}|${x.gtr}|${x.chords.map(cs).join(' ')}`
    : null;

const scenes: Scenes = {};

/* ---------- theory ---------- */
scenes['theory/調の名前'] = () => ({
  KEY_NAMES,
  調: KEYS24.map((k) => `${flatKey(k) ? '♭' : '♯'} ${keyTonic(k)} ${modeName(k)} ${keyName(k)}`),
  sameKey: [sameKey(C, C), sameKey(C, Am), sameKey({ t: 0, m: 'min' }, C)],
});
scenes['theory/QUALS と並び'] = () => ({
  QUALS: Object.entries(QUALS).map(([q, x]) => `${q} [${x.iv.join(',')}] ${x.s} ${x.b} ${x.name}`),
  QUAL_ORDER: QUAL_ORDER.join(' '),
  VOICES: Object.entries(VOICES).map(([k, v]) => `${k} ${v}`),
  VOICE_ORDER: VOICE_ORDER.join(' '),
});
scenes['theory/度数と和音の名前'] = () => {
  const out: Record<string, unknown> = {};
  for (const key of [C, Am, { t: 6, m: 'maj' } as Key, { t: 10, m: 'min' } as Key])
    out[keyName(key)] = {
      romanBase: Array.from({ length: 12 }, (_, d) => romanBase(d, key)).join(' '),
      rootName: Array.from({ length: 12 }, (_, d) => rootName(d, key)).join(' '),
      stepOf: Array.from({ length: 12 }, (_, d) => stepOf(d)).join(' '),
      chordName: QUAL_ORDER.map((q) => chordName({ d: 7, q, inv: 0 }, key)).join(' '),
      roman: QUAL_ORDER.map((q) => roman({ d: 2, q, inv: 0 }, key)).join(' '),
      転回: [0, 1, 2, 3, 9].map((inv) => chordName({ d: 0, q: '7', inv }, key)),
      負の度数: [rootName(-1, key), stepOf(-5), stepOf(14)],
    };
  return out;
};
scenes['theory/ダイアトニックと調内'] = () => {
  const out: Record<string, unknown> = { DIATONIC, OTHER };
  for (const key of [C, Am])
    out[`${keyName(key)} inKey`] = Array.from({ length: 12 }, (_, d) =>
      QUAL_ORDER.filter((q) => inKey({ d, q, inv: 0 }, key)).join(' '),
    );
  out.diatonicQ = Array.from({ length: 12 }, (_, d) => [
    diatonicQ(d, C, 3),
    diatonicQ(d, C, 4),
    diatonicQ(d, Am, 3),
    diatonicQ(d, Am, 4),
  ]);
  return out;
};
scenes['theory/func 機能'] = () => {
  const out: Record<string, string> = {};
  for (const key of [C, Am]) {
    const rows: string[] = [];
    for (let d = 0; d < 12; d++) rows.push(QUAL_ORDER.map((q) => func({ d, q, inv: 0 }, key)).join(''));
    out[keyName(key)] = rows.join(' ');
  }
  return out;
};
const PROG: [number, Qual][] = [
  [0, 'M'],
  [0, 'M7'],
  [2, 'm'],
  [2, 'm7'],
  [4, 'm'],
  [5, 'M'],
  [5, 'm'],
  [7, 'M'],
  [7, '7'],
  [9, 'm'],
  [11, 'dim'],
  [11, 'm7b5'],
  [1, 'M'],
  [8, 'M'],
  [10, '7'],
];
scenes['theory/trans つながり'] = () => {
  const out: Record<string, string[]> = {};
  for (const key of [C, Am])
    out[keyName(key)] = PROG.map(([ad, aq]) =>
      PROG.map(([bd, bq]) => {
        const t = trans({ d: ad, q: aq, inv: 0 }, key, { d: bd, q: bq, inv: 0 }, key);
        return `${t.lv}${t.name ? `:${t.name}` : ''}`;
      }).join(' '),
    );
  out.転調をまたぐ = [JSON.stringify(trans({ d: 7, q: 'M', inv: 0 }, C, { d: 0, q: 'M', inv: 0 }, { t: 2, m: 'maj' }))];
  out.lvName = ([-1, 0, 1, 2, 3] as const).map(lvName);
  return out;
};
scenes['theory/名前のある進行'] = () => {
  const mk = (key: Key, ...ps: [number, Qual][]) => ps.map(([d, q], i) => ({ c: { d, q, inv: 0 } as Chord, key, i }));
  const long = mk(
    C,
    [0, 'M'],
    [5, 'M'],
    [0, 'M'],
    [0, 'M'],
    [5, 'M'],
    [5, 'M'],
    [0, 'M'],
    [0, 'M'],
    [7, 'M'],
    [5, 'M'],
    [0, 'M'],
    [7, 'M'],
  );
  return {
    NAMED: NAMED.map((x) => `${x.n} ${x.p.length}`),
    sigOf: [
      sigOf({ d: 9, q: 'm', inv: 0 }, C),
      sigOf({ d: 0, q: 'm', inv: 0 }, Am),
      sigOf({ d: 3, q: 'M', inv: 0 }, Am),
    ],
    ブルース: named(long),
    王道とカノン: named(
      mk(
        C,
        [5, 'M'],
        [7, 'M'],
        [4, 'm'],
        [9, 'm'],
        [0, 'M'],
        [7, 'M'],
        [9, 'm'],
        [4, 'm'],
        [5, 'M'],
        [0, 'M'],
        [5, 'M'],
        [7, 'M'],
      ),
    ),
    短調の小室: named(mk(Am, [0, 'm'], [8, 'M'], [10, 'M'], [3, 'M'])),
    ツーファイブ: named(mk(C, [2, 'm7'], [7, '7'], [0, 'M7'])),
    ひとつ抜け: named([
      ...mk(C, [5, 'M'], [7, 'M']),
      { c: { d: 4, q: 'm', inv: 0 } as Chord, key: C, i: 5 },
      { c: { d: 9, q: 'm', inv: 0 } as Chord, key: C, i: 6 },
    ]),
    調が変わる: named([
      ...mk(C, [5, 'M'], [7, 'M']),
      { c: { d: 4, q: 'm', inv: 0 } as Chord, key: { t: 2, m: 'maj' }, i: 2 },
    ]),
    空: named([]),
    次の候補: {
      王道の途中: namedNext(mk(C, [5, 'M'], [7, 'M'])),
      カノンの途中: namedNext(mk(C, [0, 'M'], [7, 'M'], [9, 'm'])),
      一つだけ: namedNext(mk(C, [5, 'M'])),
      なし: namedNext(mk(C, [1, 'M'], [3, 'M'], [6, 'M'])),
    },
  };
};
scenes['theory/voicing'] = () => {
  const out: Record<string, unknown> = {};
  for (const key of [C, { t: 6, m: 'maj' } as Key, Am]) {
    const rows = QUAL_ORDER.flatMap((q) =>
      [0, 1, 2].map((inv) => `${q}/${inv} ${voicing({ d: (QUAL_ORDER.indexOf(q) * 5) % 12, q, inv }, key).join(' ')}`),
    );
    out[keyName(key)] = key === C ? rows : str(rows.join('; '));
  }
  out.範囲外の転回 = [voicing({ d: 0, q: 'M', inv: 3 }, C), voicing({ d: 0, q: 'M', inv: -1 }, C)];
  return out;
};

/* ---------- song ---------- */
scenes['song/地図の格子'] = () => ({
  LAT,
  数: ALL_PLACES.length,
  pcAt: Array.from({ length: 12 }, (_, k) => pcAt(k - 4, k % 3)),
  triad: ALL_PLACES.filter((_, k) => k % 11 === 0).map((p) => ({ ...p, ...triadOf(p) })),
  pointAt: [pointAt(0, 0), pointAt(2, 1), pointAt(-1, -2)],
  corners: [cornersOf({ i: 0, j: 0, up: true }), cornersOf({ i: 1, j: 1, up: false })],
  centroid: [centroidOf({ i: 0, j: 0, up: true }), centroidOf({ i: 2, j: -1, up: false })],
});
scenes['song/adjacent と位置の判定'] = () => {
  const a: Place = { i: 0, j: 0, up: true },
    near = ALL_PLACES.filter((p) => adjacent(a, p));
  return {
    隣: near,
    自分: adjacent(a, a),
    遠い: adjacent(a, { i: 3, j: 1, up: false }),
    inLattice: [
      inLattice(a),
      inLattice({ i: 5, j: 0, up: true }),
      inLattice({ i: 0, j: -3, up: false }),
      inLattice({ i: 4, j: 2, up: true }),
    ],
    samePlace: [samePlace(a, { ...a }), samePlace(a, { ...a, up: false })],
  };
};
scenes['song/nearestPlace'] = () => {
  const from: Place = { i: 3, j: 1, up: true };
  return {
    出発なし: ['M', 'm', '7', 'dim', 'm7b5', 'sus4'].map((q) => nearestPlace(0, q as Qual, null)),
    出発あり: Array.from({ length: 12 }, (_, r) => nearestPlace(r, r % 2 ? 'm' : 'M', from)),
    範囲外の根音: nearestPlace(14, 'M', null),
  };
};
scenes['song/compute 緊張と構造'] = () => {
  const s = song('C G Am Em F C F G7 >D G A F#m:2 Bm:3 G A D:8', { meter: 4 }),
    r = compute(s);
  return {
    beats: r.beats,
    bars: r.bars,
    entries: r.entries.map(
      (e) =>
        `${e.k} ${e.key.t}${e.key.m} d${e.ch.d}${e.ch.q} ${e.beats}拍 @${e.start} 小節${e.bar} ${e.fn} lv${e.tr?.lv ?? '-'}${e.tr?.name ? `:${e.tr.name}` : ''} ${e.grp ? `${e.grp.n}${e.grp.first ? '(頭)' : ''}${e.grp.last ? '(尾)' : ''}` : '-'} 緊張${r9(e.tension)}`,
    ),
  };
};
scenes['song/compute 3 拍子と空'] = () => ({
  三拍子: compute(song('Am Dm E7 Am', { meter: 3, key: Am })).entries.map((e) => [
    e.start,
    e.bar,
    e.beats,
    e.fn,
    e.tension,
  ]),
  空: compute(song('C', { chords: [] })).beats,
  名前のある進行: compute(song('F G Em Am Am F E Am', { key: C })).entries.map((e) => e.grp),
});
scenes['song/tensionOf と degreeChord'] = () => {
  const out: Record<string, number[]> = {};
  for (const key of [C, Am]) out[keyName(key)] = QUAL_ORDER.map((q) => tensionOf({ d: 7, q, inv: 0 }, key));
  out.度数 = [
    degreeChord({ r: 7, q: 'M' }, C),
    degreeChord({ r: 2, q: 'm' }, { t: 5, m: 'maj' }),
    degreeChord({ r: 0, q: '7' }, { t: 11, m: 'min' }),
  ].map((c) => c.d);
  return out;
};
scenes['song/keyAt'] = () => {
  const s = song('C G >D A D >Em B7');
  return [-1, 0, 1, 2, 3, 4, 5, 6, 20].map((k) => keyAt(s, k));
};
scenes['song/保存と読み込み'] = () => {
  const s = song('C >D A:4 >Bm F#7', {
      name: '転調の曲',
      style: 'jazz',
      keys: 'vib',
      gtr: 'cgt',
      bpm: 132,
      meter: 3,
    }),
    f = toFile(s);
  return { file: f, 往復: songLine(fromFile(JSON.parse(JSON.stringify(f)))), 元: songLine(s) };
};
scenes['song/fromFile 不正な入力'] = () => {
  const ok = toFile(song('C G Am F'));
  const bad = (m: (f: Record<string, unknown>) => void): Song | null => {
    const f = JSON.parse(JSON.stringify(ok)) as Record<string, unknown>;
    m(f);
    return fromFile(f);
  };
  return {
    null: fromFile(null),
    数値: fromFile(3),
    文字列: fromFile('x'),
    版が違う: bad((f) => {
      f.v = 1;
    }),
    拍子が違う: bad((f) => {
      f.meter = 5;
    }),
    テンポが範囲外: [
      bad((f) => {
        f.bpm = BPM_MIN - 1;
      }),
      bad((f) => {
        f.bpm = BPM_MAX + 1;
      }),
      bare(
        bad((f) => {
          f.bpm = BPM_MAX;
        }),
      )?.bpm,
    ],
    スタイルが違う: bad((f) => {
      f.style = 'metal';
    }),
    ベルはビブラフォン: bare(
      bad((f) => {
        f.keys = 'bell';
      }),
    )?.keys,
    ギターが違う: bad((f) => {
      f.gtr = 'harp';
    }),
    調が違う: bad((f) => {
      f.key = { t: 12, m: 'maj' };
    }),
    chordsが配列でない: bad((f) => {
      f.chords = {};
    }),
    和音が多すぎる: bad((f) => {
      f.chords = Array.from({ length: 501 }, () => ({ r: 0, q: 'M', b: 0, i: 0, j: 0, up: true }));
    }),
    和音の型が違う: bad((f) => {
      (f.chords as Record<string, unknown>[])[0].q = 'zz';
    }),
    場所が範囲外: bad((f) => {
      (f.chords as Record<string, unknown>[])[0].i = 9;
    }),
    upが真偽でない: bad((f) => {
      (f.chords as Record<string, unknown>[])[0].up = 1;
    }),
    転調が不正: bad((f) => {
      (f.chords as Record<string, unknown>[])[0].mod = { t: 1 };
    }),
    名前は六十字まで: bare(
      bad((f) => {
        f.name = 'あ'.repeat(80);
      }),
    )?.name.length,
    名前が文字でない: bare(
      bad((f) => {
        f.name = 5;
      }),
    )?.name,
    LENGTHS: LENGTHS,
    STYLE_ORDER,
    STYLE_NAMES,
  };
};
scenes['song/parseKey と parseChords'] = () => {
  const err = (f: () => unknown): string => {
    try {
      f();
      return 'ok';
    } catch (e) {
      return (e as Error).message;
    }
  };
  return {
    parseKey: ['C', 'Am', 'F#m', 'Bb', 'Ebm', 'G#'].map(parseKey),
    不正な調: [err(() => parseKey('H')), err(() => parseKey('c')), err(() => parseKey(''))],
    記法: bareChords(parseChords('C Dm7 G7:2 >A Am F#m7b5:3 BbM7 Esus4 Caug C#dim7 Gm6 D9 Fadd9')),
    出発点つき: bareChords(parseChords('C F', { i: 2, j: 0, up: true })),
    不正な和音: [
      err(() => parseChords('')),
      err(() => parseChords('H')),
      err(() => parseChords('Cxyz')),
      err(() => parseChords('C:x')),
    ],
    余分な空白: bareChords(parseChords('  C   G  ')).length,
  };
};

/* ---------- samples ---------- */
scenes['samples/サンプルの曲'] = () => ({
  SAMPLE0,
  一覧: SAMPLES.map((s) => `${s.id} ${s.name} ${s.key} ${s.meter} ${s.bpm} ${s.style} ${s.keys} ${s.gtr} ${s.src}`),
  曲: Object.fromEntries(SAMPLES.map((s) => [s.id, songLine(sampleSong(s.id))])),
  知らないID: sampleSong('none').name,
});
scenes['samples/サンプルの計算'] = () =>
  Object.fromEntries(
    SAMPLES.map((s) => {
      const r = compute(sampleSong(s.id));
      return [
        s.id,
        {
          beats: r.beats,
          bars: r.bars,
          機能: r.entries.map((e) => e.fn).join(''),
          進行: r.entries.map((e) => e.grp?.n ?? '-').join('|'),
        },
      ];
    }),
  );

/* ---------- analyze ---------- */
/** 1 小節 4 拍の伴奏: 低いベース 1 つと、和音の音（半分ずつ）、上のメロディ */
function accomp(
  bars: [number, number[]][],
  opt: { beats?: number; noise?: number; seed?: number; melody?: boolean } = {},
): FNote[] {
  const beats = opt.beats ?? 4,
    r = mulberry32(opt.seed ?? 5),
    out: FNote[] = [];
  bars.forEach(([root, iv], k) => {
    const t0 = k * beats;
    out.push({ t: t0, d: beats, n: 36 + root, v: 100 });
    for (const half of [0, 1])
      for (const x of iv)
        out.push({
          t: t0 + half * (beats / 2),
          d: beats / 2,
          n: 60 + root + x,
          v: Math.round(70 + (opt.noise ? r() * opt.noise : 0)),
        });
    if (opt.melody) out.push({ t: t0 + 1, d: 1, n: 72 + ((root + iv[1] + k) % 12), v: 90 });
  });
  return out;
}
const MAJ = [0, 4, 7],
  MIN = [0, 3, 7],
  DOM7 = [0, 4, 7, 10];
const starts4 = (n: number, beats = 4): number[] => Array.from({ length: n }, (_, k) => k * beats);
const CANON: [number, number[]][] = [
  [0, MAJ],
  [7, MAJ],
  [9, MIN],
  [4, MIN],
  [5, MAJ],
  [0, MAJ],
  [5, MAJ],
  [7, DOM7],
];
scenes['analyze/keysOf'] = () => {
  const inC = accomp([...CANON, ...CANON]),
    modulate = accomp([...CANON, ...CANON.map(([r, iv]) => [(r + 2) % 12, iv] as [number, number[]])]),
    minor = accomp([
      [9, MIN],
      [2, MIN],
      [4, DOM7],
      [9, MIN],
      [9, MIN],
      [5, MAJ],
      [4, DOM7],
      [9, MIN],
    ]);
  return {
    ハ長調: keysOf(inC, starts4(16), 64)
      .map((k) => `${k.t}${k.m}`)
      .join(' '),
    転調: keysOf(modulate, starts4(16), 64)
      .map((k) => `${k.t}${k.m}`)
      .join(' '),
    イ短調: keysOf(minor, starts4(8), 32)
      .map((k) => `${k.t}${k.m}`)
      .join(' '),
    小節なし: keysOf(inC, [], 0),
    音なし: keysOf([], starts4(4), 16)
      .map((k) => `${k.t}${k.m}`)
      .join(' '),
    一小節: keysOf(accomp([[0, MAJ]]), [0], 4)
      .map((k) => `${k.t}${k.m}`)
      .join(' '),
  };
};
scenes['analyze/analyze 基本'] = () => {
  const notes = accomp([...CANON, ...CANON], { melody: true, noise: 20 });
  return ANALYZE(notes, starts4(16), 64);
};
scenes['analyze/analyze 転調と七の和音'] = () => {
  const notes = accomp(
    [
      [0, MAJ],
      [9, [0, 3, 7, 10]],
      [2, [0, 3, 7, 10]],
      [7, DOM7],
      [0, [0, 4, 7, 11]],
      [5, MAJ],
      [7, DOM7],
      [0, MAJ],
      [2, MAJ],
      [9, DOM7],
      [2, MAJ],
      [7, MAJ],
      [11, MIN],
      [4, DOM7],
      [9, MAJ],
      [2, MAJ],
    ],
    { melody: true, noise: 10, seed: 9 },
  );
  return ANALYZE(notes, starts4(16), 64);
};
scenes['analyze/analyze 拍子と休み'] = () => {
  const three = accomp(
    [
      [0, MAJ],
      [5, MAJ],
      [7, DOM7],
      [0, MAJ],
    ],
    { beats: 3 },
  );
  /* 先頭 2 小節が休みで、途中にも 1 小節の休みを入れる */
  const rest = accomp([
    [0, MAJ],
    [7, MAJ],
    [9, MIN],
    [5, MAJ],
    [7, MAJ],
    [0, MAJ],
  ]).filter((x) => x.t >= 8 && !(x.t >= 16 && x.t < 20));
  return {
    三拍子: ANALYZE(three, starts4(4, 3), 12),
    休み: ANALYZE(rest, starts4(6), 24),
    六拍の小節: ANALYZE(
      accomp(
        [
          [0, MAJ],
          [7, MAJ],
        ],
        { beats: 6 },
      ),
      starts4(2, 6),
      12,
    ),
    五拍の小節: ANALYZE(
      accomp(
        [
          [0, MAJ],
          [7, MAJ],
        ],
        { beats: 5 },
      ),
      starts4(2, 5),
      10,
    ),
    音なし: ANALYZE([], starts4(4), 16),
    小節なし: ANALYZE(accomp([[0, MAJ]]), [], 0),
    順序の違う入力: ANALYZE(
      [
        ...accomp([
          [0, MAJ],
          [5, MAJ],
        ]),
      ].reverse(),
      starts4(2),
      8,
    ),
    減三和音と増三和音: ANALYZE(
      accomp([
        [11, [0, 3, 6]],
        [0, [0, 4, 8]],
        [2, [0, 3, 6, 9]],
        [7, [0, 5, 7]],
      ]),
      starts4(4),
      16,
    ),
  };
};
scenes['analyze/chordsOf'] = () => {
  const segs = analyze(
      accomp([...CANON, ...CANON.map(([r, iv]) => [(r + 5) % 12, iv] as [number, number[]])], { melody: true }),
      starts4(16),
      64,
    ),
    r = chordsOf(segs);
  return {
    元の長さ: segs.length,
    key: r.key,
    chords: bareChords(r.chords),
    空: { key: chordsOf([]).key, n: chordsOf([]).chords.length },
  };
};

/* ---------- band ---------- */
const NOTEON: Record<MemberId, boolean> = { drums: true, bass: true, keys: true, gtr: true, cho: true };
const fmtNote = (x: { t: number; m: number; v: string; end: number; vel: number; tones?: readonly number[] }): string =>
  `${r9(x.t)} ${x.m} ${x.v} ${r9(x.end)} ${r9(x.vel)}${x.tones ? ` [${x.tones.join(',')}]` : ''}`;
scenes['band/メンバーと型'] = () => ({
  MEMBERS,
  MEMBER_NAMES,
  memberOf: [
    'kick',
    'snare',
    'hat',
    'rim',
    'tom',
    'crash',
    'bass',
    'cho',
    'gtr',
    'cgt',
    'pf',
    'harp',
    'vib',
    'clk',
  ].map((v) => [v, memberOf(v as never)]),
  STYLES,
});
scenes['band/bandNotes スタイル別の 1 小節'] = () => {
  const out: Record<string, unknown> = {};
  for (const st of STYLE_ORDER)
    for (const meter of [4, 3] as const) {
      const s = song('C', { style: st, meter, keys: 'ep', gtr: 'cgt' }),
        e = compute(s).entries[0],
        notes = bandNotes(e, s, NOTEON, 0.125),
        by: Record<string, number> = {};
      for (const n of notes) by[n.v] = (by[n.v] ?? 0) + 1;
      const full = (st === 'pop' && meter === 4) || (st === 'jazz' && meter === 3);
      const byText = Object.entries(by)
        .map(([v, n]) => `${v}${n}`)
        .join(' ');
      out[`${st} ${meter}`] = full
        ? { 数: notes.length, 声: byText, 内容: notes.map(fmtNote) }
        : `${notes.length} 音 ${byText} ${strTol(notes.map(fmtNote).join('; '))}`;
    }
  return out;
};
scenes['band/bandNotes 全部の音の例'] = () => {
  const s = song('C7:6', { style: 'funk' }),
    e = compute(s).entries[0];
  const notes = bandNotes(e, s, NOTEON, 0.1, { met: true }).map(fmtNote);
  return { 数: notes.length, 先頭: notes.slice(0, 14), 全体: str(notes.join('; ')) };
};
scenes['band/bandNotes メンバーと拍'] = () => {
  const s = song('Am F:2 G:3 E7:8 Dm7', { style: 'ballad', key: Am }),
    es = compute(s).entries;
  const only = (m: MemberId): Record<MemberId, boolean> => ({
    drums: false,
    bass: false,
    keys: false,
    gtr: false,
    cho: false,
    [m]: true,
  });
  return {
    メンバーごとの数: MEMBERS.map((m) => [m, es.map((e) => bandNotes(e, s, only(m), 0.12).length)]),
    全部切る: es.map(
      (e) => bandNotes(e, s, { drums: false, bass: false, keys: false, gtr: false, cho: false }, 0.12).length,
    ),
    途中から始まる和音: str(bandNotes(es[2], s, NOTEON, 0.12).map(fmtNote).join('; ')),
    拍を超える和音: str(
      bandNotes(es[3], s, { ...NOTEON, cho: false, gtr: false }, 0.12)
        .map(fmtNote)
        .join('; '),
    ),
  };
};
scenes['band/bandNotes フィルとクラッシュ'] = () => {
  const s = song('C G >D A D', { style: 'rock' }),
    { entries, beats } = compute(s),
    modAt = entries.filter((x) => x.k > 0 && x.c.mod).map((x) => x.start),
    drums = { drums: true, bass: false, keys: false, gtr: false, cho: false };
  return {
    beats,
    modAt,
    終わりのフィル: entries.map((e) => str(bandNotes(e, s, drums, 0.1, { fillAt: beats }).map(fmtNote).join('; '))),
    最後の和音のフィル: bandNotes(entries[entries.length - 1], s, drums, 0.1, { fillAt: beats })
      .map(fmtNote)
      .slice(-12),
    転調の前: entries.map((e) => str(bandNotes(e, s, drums, 0.1, { modAt }).map(fmtNote).join('; '))),
    先頭のクラッシュ: bandNotes(entries[0], s, drums, 0.1, { crash: true }).slice(0, 3).map(fmtNote),
    短い曲はフィルなし: bandNotes(
      compute(song('C', { style: 'rock' })).entries[0],
      song('C', { style: 'rock' }),
      drums,
      0.1,
      { fillAt: 4 },
    ).length,
  };
};
scenes['band/previewNotes'] = () => {
  const s = song('C Am7 G7', { keys: 'harp' });
  return compute(s).entries.map((e) => previewNotes(e, s).map(fmtNote));
};

/* ---------- midi-play ---------- */
const note = (t: number, d: number, n: number, v = 100): FNote => ({ t, d, n, v });
scenes['midi-play/soundingAt と litAt'] = () => {
  const a = [note(0, 2, 60), note(1, 4, 64), note(4, 1, 67, 50), note(8, 1, 72)],
    b = [note(0, 8, 36, 80), note(2, 0.5, 61, 120)];
  return {
    soundingAt: [-1, 0, 1.99, 2, 4.5, 5, 7, 8.5, 9].map((x) => soundingAt(a, x)),
    litAt: [-1, 0, 0.5, 1, 2.2, 4.1, 8.0].map((x) => litAt([a, b], x)),
    追加の音名: litAt([a], 4.5, [60, 64, 67, -1, 73]),
    音なし: litAt([], 0),
    追加だけ: litAt([], 0, [0, 7, 12]),
    小さい音は消える: litAt([[note(0, 4, 60, 127), note(0, 4, 61, 5)]], 3),
  };
};
scenes['midi-play/パートの名前とアイコン'] = () => {
  const iconKey = (s: string): string => Object.entries(ICON).find(([, v]) => v === s)?.[0] ?? '?';
  const groups: Record<string, string> = {};
  for (let p = 0; p < 129; p++) {
    const k = iconKey(partIcon(false, p));
    groups[k] = `${groups[k] ?? ''} ${p}`.trim();
  }
  return {
    voiceName: [
      [true, 0],
      [false, 0],
      [false, 24],
      [false, 40],
      [false, 128],
      [false, 127],
    ].map(([d, p]) => voiceName(Boolean(d), Number(p))),
    partIcon: groups,
    打楽器: iconKey(partIcon(true, 30)),
  };
};
scenes['midi-play/progsOf'] = () => {
  const ev = (tr: number, ch: number, a: number, k: 0 | 1 | 2 = PC): SmfEv => ({ b: 0, tr, ch, k, a, v: 0 });
  const smf: Smf = {
    ev: [
      ev(0, 0, 5),
      ev(0, 0, 40),
      ev(1, 1, 24),
      ev(1, 2, 33),
      ev(2, 9, 0),
      { ...ev(0, 0, 60), k: ON },
      { ...ev(0, 0, 60), k: OFF },
      ev(1, 1, 99),
    ],
    bpm: 120,
    tempo: [],
    starts: [0],
    end: 4,
    chans: [0, 1, 2, 9],
    names: [],
    sig: [],
  };
  return { 一覧: progsOf(smf), 空: progsOf({ ...smf, ev: [] }) };
};

export default scenes;
