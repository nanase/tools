/**
 * 同梱曲「鉄の稜線」（ロック、ホ短調で始まり最後のサビで嬰ヘ短調へ全音上げる、♩ = 144、131 小節）。
 * 前奏のリフ → A → B → サビ → 間奏のリフ → A → B（ブレイク）→ サビ → ギターソロ → 落ちサビ → 転調したサビ → 終わり
 */
import { nn, type Part, Song, type SongMeta } from './lib';

export const meta: SongMeta = {
  id: 'rock',
  name: '鉄の稜線',
  genre: 'ロック',
  credit:
    'このページのために作った曲です（ディストーションギター 2 本・リードギター・クリーンギター・ロックオルガン・ピックベース・ドラム）。',
};

type Chord = 'Em' | 'G' | 'Am' | 'B' | 'Bm' | 'C' | 'D' | 'C#';
/** r はパワーコードの根音（ギターの音域）、pcs は和音のピッチクラス */
const CH: Record<Chord, { r: number; pcs: number[] }> = {
  Em: { r: 40, pcs: [4, 7, 11] },
  G: { r: 43, pcs: [7, 11, 2] },
  Am: { r: 45, pcs: [9, 0, 4] },
  B: { r: 47, pcs: [11, 3, 6] },
  Bm: { r: 47, pcs: [11, 2, 6] },
  C: { r: 48, pcs: [0, 4, 7] },
  D: { r: 50, pcs: [2, 6, 9] },
  'C#': { r: 49, pcs: [1, 5, 8] },
};
const VERSE: Chord[] = ['Em', 'Em', 'C', 'D', 'Em', 'Em', 'Am', 'B'];
const PRE: Chord[] = ['C', 'D', 'Bm', 'Em', 'C', 'D', 'Am', 'B'];
const CHORUS: Chord[] = ['C', 'D', 'Bm', 'Em', 'C', 'D', 'B', 'B', 'C', 'D', 'Bm', 'Em', 'Am', 'B', 'Em', 'Em'];
const SOLO: Chord[] = ['Em', 'D', 'C', 'D', 'Em', 'D', 'C', 'D', 'Am', 'C', 'D', 'Em', 'Am', 'C', 'D', 'B'];
const OCHI: Chord[] = ['C', 'D', 'Bm', 'Em', 'C', 'D', 'B', 'C#'];

/** リフの 1 小節: [拍, 長さ, E2 からの半音, ベロシティ] */
type Hit = [number, number, number, number];
const RIFF: Record<'A' | 'B' | 'C', Hit[]> = {
  A: [
    [0, 0.45, 0, 106],
    [0.5, 0.2, 0, 74],
    [0.75, 0.2, 0, 78],
    [1, 0.45, 3, 100],
    [1.5, 0.2, 0, 76],
    [2, 0.45, 5, 102],
    [2.5, 0.2, 0, 76],
    [3, 0.45, 3, 96],
    [3.5, 0.45, 5, 100],
  ],
  B: [
    [0, 0.45, 0, 106],
    [0.5, 0.2, 0, 74],
    [0.75, 0.2, 0, 78],
    [1, 0.2, 0, 80],
    [1.5, 0.45, 10, 100],
    [2, 0.95, 8, 104],
    [3, 0.45, 10, 96],
    [3.5, 0.45, 7, 100],
  ],
  C: [
    [0, 0.45, 0, 106],
    [0.5, 0.2, 0, 74],
    [0.75, 0.2, 0, 78],
    [1, 0.2, 0, 80],
    [1.5, 0.45, 10, 100],
    [2, 0.45, 3, 98],
    [2.5, 0.45, 5, 98],
    [3, 0.45, 6, 102],
    [3.5, 0.45, 7, 108],
  ],
};

/** 旋律の 1 音: [拍, 長さ, 音名, 奏法（b 全音のチョーキング・h 半音のチョーキング・v ビブラート）] */
type N = [number, number, string, string];
/** 「音名:拍:長さ:奏法」を空白で、小節を | で区切る */
const mel = (src: string): N[][] =>
  src.split('|').map((bar) =>
    bar
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map((tok): N => {
        const [n, o, d, f = ''] = tok.split(':');
        return [Number(o), Number(d), n, f];
      }),
  );

const INTRO_M = mel(
  'E5:0:1.5:b D5:1.5:.5 B4:2:1 A4:3:.5 G4:3.5:.5 | A4:0:.5 B4:.5:2.5:v | G5:0:1.5:b E5:1.5:.5 D5:2:1 B4:3:1 | E5:0:3:v',
);
const VERSE_M = mel(
  [
    'B3:1:.5 D4:1.5:.5 E4:2:1 D4:3:.5 E4:3.5:.5',
    'G4:0:1.5 E4:1.5:2',
    'E4:1:.5 G4:1.5:.5 G4:2:.5 A4:2.5:.5 G4:3:1',
    'F#4:0:1.5 D4:1.5:1.5:v',
    'B3:1:.5 D4:1.5:.5 E4:2:1 G4:3:.5 A4:3.5:.5',
    'B4:0:1.5 A4:1.5:.5 G4:2:1 E4:3:1',
    'C5:0:1 B4:1:.5 A4:1.5:.5 E4:2:1 A4:3:1',
    'F#4:0:1 D#4:1:1 F#4:2:.5 A4:2.5:.5 B4:3:1:v',
  ].join('|'),
);
/** 2 番の A の合いの手（リードギター） */
const VERSE_FILL = mel(
  '| B5:3:.5:b G5:3.5:.25 E5:3.75:.25 | | A5:3:.5:b F#5:3.5:.25 D5:3.75:.25 | | D6:2.5:.5 B5:3:.5:b G5:3.5:.5 | |',
);
const PRE_M = mel(
  [
    'G4:0:2 E4:2:1 G4:3:1',
    'A4:0:2 F#4:2:1 A4:3:1',
    'B4:0:2 D5:2:1 B4:3:1',
    'B4:0:3:v',
    'C5:0:2 B4:2:1 C5:3:1',
    'D5:0:2 C5:2:1 D5:3:1',
    'E5:0:2 C5:2:1 E5:3:1',
    'F#5:0:3.5:b',
  ].join('|'),
);
const CHORUS_M = mel(
  [
    'E5:0:1.5 D5:1.5:.5 C5:2:1 B4:3:.5 C5:3.5:.5',
    'D5:0:1.5 C5:1.5:.5 B4:2:.5 A4:2.5:1.5:v',
    'B4:0:1.5 D5:1.5:.5 F#5:2:1 E5:3:1',
    'E5:0:3:v B4:3:.5 D5:3.5:.5',
    'E5:0:1.5 D5:1.5:.5 C5:2:1 B4:3:.5 C5:3.5:.5',
    'D5:0:1.5 E5:1.5:.5 F#5:2:1 A5:3:1',
    'B5:0:2.5:b A5:2.5:.5 F#5:3:1',
    'D#5:0:2:v F#5:2:1 B4:3:.5 D#5:3.5:.5',
    'E5:0:1.5 D5:1.5:.5 C5:2:1 B4:3:.5 C5:3.5:.5',
    'D5:0:1.5 C5:1.5:.5 B4:2:.5 A4:2.5:1.5:v',
    'B4:0:1.5 D5:1.5:.5 F#5:2:1 E5:3:1',
    'E5:0:2.5:v G5:2.5:.5 F#5:3:.5 G5:3.5:.5',
    'A5:0:1.5 G5:1.5:.5 E5:2:1 C5:3:1',
    'B5:0:2:b A5:2:.5 F#5:2.5:.5 D#5:3:1',
    'E5:0:3.8:v',
    '',
  ].join('|'),
);
const SOLO_M = mel(
  [
    'B4:0:1.5:b A4:1.5:.5 G4:2:.5 E4:2.5:.5 G4:3:.5 A4:3.5:.5',
    'B4:0:1:b A4:1:.5 F#4:1.5:.5 D4:2:1.5:v',
    'E4:0:.5 G4:.5:.5 A4:1:.5 B4:1.5:.5 C5:2:.5 B4:2.5:.5 G4:3:1',
    'A4:0:3:v F#4:3:.5 A4:3.5:.5',
    'B4:0:.5 D5:.5:.5 E5:1:1.5:b D5:2.5:.5 B4:3:.5 D5:3.5:.5',
    'E5:0:.25 D5:.25:.25 B4:.5:.25 A4:.75:.25 B4:1:.25 A4:1.25:.25 F#4:1.5:.25 D4:1.75:.25 F#4:2:2:v',
    'G4:0:.5 A4:.5:.5 B4:1:.5 D5:1.5:.5 E5:2:.5 G5:2.5:.5 A5:3:1:b',
    'A5:0:2:v F#5:2:.5 E5:2.5:.5 D5:3:1',
    'E5:0:1 A5:1:1:b E5:2:.5 C5:2.5:.5 A4:3:1',
    'C5:0:.5 E5:.5:.5 G5:1:2:v E5:3:.5 G5:3.5:.5',
    'D5:0:.25 F#5:.25:.25 A5:.5:.25 D6:.75:.25 E6:1:2:b D6:3:.5 B5:3.5:.5',
    [
      'E6:0:.25 D6:.25:.25 B5:.5:.25 A5:.75:.25 G5:1:.25 E5:1.25:.25 D5:1.5:.25 B4:1.75:.25',
      'A4:2:.25 B4:2.25:.25 D5:2.5:.25 E5:2.75:.25 G5:3:1:h',
    ].join(' '),
    'A5:0:2.5:b G5:2.5:.5 E5:3:1',
    [0, 1, 2, 3].map((k) => `G5:${k}:.25 E5:${k + 0.25}:.25 D5:${k + 0.5}:.25 E5:${k + 0.75}:.25`).join(' '),
    'A5:0:.25 F#5:.25:.25 E5:.5:.25 F#5:.75:.25 A5:1:.25 F#5:1.25:.25 E5:1.5:.25 F#5:1.75:.25 E6:2:2:b',
    'B5:0:.5 A5:.5:.5 F#5:1:.5 D#5:1.5:.5 B4:2:2:v',
  ].join('|'),
);
/** 落ちサビの終わり 2 小節（リードギター。C# は転調先の属和音） */
const OCHI_END = mel('B5:0:2.5:b A5:2.5:.5 F#5:3:1 | F5:0:2:v G#5:2:1 C#5:3:.5 F5:3.5:.5');
const OUTRO_M = mel(
  [
    'B5:0:3:b A5:3:.5 G5:3.5:.5',
    'E5:0:3:v',
    'D6:0:1:b B5:1:.5 A5:1.5:.5 G5:2:.5 A5:2.5:.5 B5:3:1:v',
    'E6:0:2:b D6:2:.5 B5:2.5:.5 G5:3:.5 B5:3.5:.5',
    'B5:1.5:2.5:b',
    'E5:0:3.4:v',
    'B5:0:2.5:v',
  ].join('|'),
);

/** 打楽器のノート */
const K = 36,
  S = 38,
  SS = 37,
  HH = 42,
  PH = 44,
  CR = 49,
  CR2 = 57,
  RD = 51,
  BELL = 53,
  T_HI = 50,
  T_HM = 48,
  T_MID = 47,
  T_FL = 43,
  T_LO = 41;
type Style = 'verse' | 'chorus' | 'pre' | 'pre2' | 'solo' | 'quiet' | 'hat';
type Fill = 'snare' | 'tom' | 'big' | 'trip' | 'roll' | 'brk';

export default function build(): Uint8Array {
  const s = new Song('Iron Ridge', 144, { seed: 11 });
  s.jitter = 0.008;
  s.vj = 6;
  const gL = s.part('Guitar L', 0, 30, 80, 22),
    gR = s.part('Guitar R', 1, 30, 80, 106),
    ld = s.part('Lead Guitar', 2, 29, 120, 72),
    org = s.part('Organ', 3, 18, 90, 46),
    bs = s.part('Bass', 4, 34, 96, 64),
    dr = s.part('Drums', 9, 0, 88, 64);
  const bent = new Set<Part>();

  /** パワーコード（n = 1 根音だけ、2 根音と 5 度、3 オクターブ上も） */
  const pw = (p: Part, b: number, d: number, r: number, v: number, n = 2) =>
    p.chord(b, d, n === 3 ? [r, r + 7, r + 12] : n === 1 ? [r] : [r, r + 7], v);
  /** 和音を lo から 1 オクターブの中に置く（隣の和音と近い形になる） */
  const vo = (c: Chord, t: number, lo = 55) =>
    CH[c].pcs.map((pc) => lo + ((((pc + t - lo) % 12) + 12) % 12)).sort((a, b) => a - b);

  /** ビブラート（ギターらしく上へだけ揺らす。base はチョーキングの量） */
  const vib = (p: Part, b0: number, b1: number, base: number) => {
    const step = 1 / 24,
      rate = 2.3;
    for (let b = b0; b < b1 - 1e-9; b += step) {
      const depth = 0.11 * Math.min(1, (b - b0) / 0.5),
        w = 0.5 - 0.5 * Math.cos(2 * Math.PI * rate * (b - b0));
      p.bend(b, base > 0 ? base - depth * w : depth * w);
    }
    p.bend(b1, base);
  };

  /** 旋律を鳴らす。oct は半音のずらし、bendOk が偽ならチョーキングとビブラートを使わない */
  const play = (p: Part, bar0: number, m: N[][], t: number, v: number, oct = 0, bendOk = true) => {
    m.forEach((notes, i) => {
      for (const [off, d, name, f] of notes) {
        const b = (bar0 + i) * 4 + off,
          n = nn(name) + t + oct,
          vel = v + (off === 0 ? 6 : off % 1 === 0 ? 2 : off % 0.5 === 0 ? -2 : -6);
        if (bent.has(p)) {
          p.bend(b - 0.02, 0);
          bent.delete(p);
        }
        if (bendOk && (f === 'b' || f === 'h')) {
          const amt = f === 'b' ? 1 : 0.5,
            rise = Math.min(0.3, d * 0.45);
          p.note(b, d * 0.96, n - (f === 'b' ? 2 : 1), vel);
          for (let k = 1; k <= 6; k++) p.bend(b + 0.02 + (rise * k) / 6, amt * Math.sin((Math.PI / 2) * (k / 6)));
          if (d >= 1) vib(p, b + rise + 0.25, b + d, amt);
          bent.add(p);
        } else {
          p.note(b, d * 0.96, n, vel);
          if (bendOk && f === 'v' && d >= 1) {
            vib(p, b + 0.35, b + d, 0);
            bent.add(p);
          }
        }
      }
    });
  };

  /** ベース 1 小節。e8 は 8 分、oct は 8 分のオクターブ、q は 4 分、h は 2 分、w は全音符 */
  const bass = (
    bar: number,
    c: Chord,
    nx: Chord | undefined,
    t: number,
    mode: 'e8' | 'oct' | 'q' | 'h' | 'w',
    v: number,
  ) => {
    const b0 = bar * 4,
      r = CH[c].r - 12 + t;
    if (mode === 'w') bs.note(b0, 3.8, r, v);
    else if (mode === 'h') {
      bs.note(b0, 1.9, r, v);
      bs.note(b0 + 2, 1.9, r, v - 6);
    } else if (mode === 'q') for (let k = 0; k < 4; k++) bs.note(b0 + k, 0.85, r, k === 0 ? v : v - 8);
    else
      for (let k = 0; k < 8; k++) {
        let n = mode === 'oct' && k % 2 ? r + 12 : r;
        if (k === 7 && nx) {
          const nr = CH[nx].r - 12 + t,
            dd = Math.abs(nr - r);
          if (dd > 2 && dd !== 5 && dd !== 7) n = nr + (nr > r ? -1 : 1);
        }
        bs.note(b0 + k * 0.5, 0.42, n, k === 0 ? v : k % 2 ? v - 14 : v - 6);
      }
  };

  /** リフ 1 小節（both で右のギターも、bass でベースも） */
  const riff = (bar: number, k: 'A' | 'B' | 'C', t: number, both: boolean, withBass = true) => {
    for (const [o, d, iv, v] of RIFF[k]) {
      const b = bar * 4 + o,
        r = 40 + iv + t,
        n = d > 0.3 ? 3 : 2;
      pw(gL, b, d, r, v, n);
      if (both) pw(gR, b, d, r, v - 4, n);
      if (withBass) bs.note(b, d, r - 12, v - 4);
    }
  };

  /* 打楽器 */
  const D = (b: number, n: number, v: number) => dr.note(b, 0.12, n, v);
  const crash = (bar: number, v = 114, n = CR) => D(bar * 4, n, v);
  const groove = (bar: number, st: Style, until = 4, lv = 0) => {
    const b0 = bar * 4,
      odd = bar % 2 === 1,
      h = (o: number, n: number, v: number) => {
        if (o < until - 1e-9) D(b0 + o, n, v + lv);
      };
    if (st === 'verse') {
      for (let k = 0; k < 8; k++) h(k / 2, HH, k % 2 ? 54 : k % 4 === 0 ? 82 : 72);
      for (const o of odd ? [0, 1.5, 2.5] : [0, 2, 2.5]) h(o, K, o === 0 ? 108 : 96);
      for (const o of [1, 3]) h(o, S, 106);
    } else if (st === 'chorus') {
      for (let k = 0; k < 8; k++) h(k / 2, RD, k % 2 ? 66 : 90);
      for (const o of odd ? [0, 1.5, 2, 3.5] : [0, 1.5, 2]) h(o, K, o === 0 ? 112 : 100);
      for (const o of [1, 3]) h(o, S, 114);
      for (const o of [1, 3]) h(o, PH, 50);
    } else if (st === 'pre') {
      for (let k = 0; k < 8; k++) h(k / 2, T_FL, k % 2 ? 54 : 78);
      for (let k = 0; k < 4; k++) h(k, K, k === 0 ? 104 : 94);
      for (const o of [1, 3]) h(o, S, 100);
    } else if (st === 'pre2') {
      for (let k = 0; k < 4; k++) h(k, BELL, 84);
      for (let k = 0; k < 4; k++) h(k + 0.5, HH, 60);
      for (let k = 0; k < 4; k++) h(k, K, k === 0 ? 106 : 96);
      for (const o of [1, 3]) h(o, S, 106);
    } else if (st === 'solo') {
      for (let k = 0; k < 8; k++) h(k / 2, RD, k % 2 ? 64 : 86);
      for (const o of odd ? [0, 1.5, 2.5, 3] : [0, 1.5, 2.5]) h(o, K, o === 0 ? 108 : 96);
      for (const o of [1, 3]) h(o, S, 108);
    } else if (st === 'quiet') {
      for (let k = 0; k < 4; k++) h(k, PH, 50);
      h(0, K, 76);
      if (odd) h(2.5, K, 60);
      for (const o of [1, 3]) h(o, SS, 60);
    } else for (let k = 0; k < 8; k++) h(k / 2, HH, k % 2 ? 40 : 54);
  };
  /** フィルを足し、そのフィルが始まる拍を返す（groove の until に渡す） */
  const FILL_AT: Record<Fill, number> = { snare: 3, tom: 2, big: 1, trip: 2, roll: 0, brk: 1 };
  const fill = (bar: number, f: Fill) => {
    const b0 = bar * 4;
    if (f === 'snare')
      for (const [o, v] of [
        [3, 92],
        [3.25, 84],
        [3.5, 102],
        [3.75, 112],
      ])
        D(b0 + o, S, v);
    else if (f === 'tom') {
      const seq = [S, S, T_HI, T_HI, T_MID, T_MID, T_FL, T_LO];
      seq.forEach((n, k) => {
        D(b0 + 2 + k * 0.25, n, 92 + k * 3 - (k % 2) * 8);
      });
      for (const o of [2, 3]) D(b0 + o, K, 96);
    } else if (f === 'big') {
      const seq = [S, S, S, S, T_HI, T_HI, T_HM, T_HM, T_MID, T_MID, T_FL, T_LO];
      seq.forEach((n, k) => {
        D(b0 + 1 + k * 0.25, n, 88 + k * 2 - (k % 2) * 8);
      });
      for (const o of [1, 2, 3]) D(b0 + o, K, 96);
    } else if (f === 'trip') {
      const seq = [S, S, T_HI, T_MID, T_FL, T_LO];
      seq.forEach((n, k) => {
        D(b0 + 2 + k / 3, n, 96 + k * 3);
      });
      for (const o of [2, 3]) D(b0 + o, K, 98);
    } else if (f === 'roll') {
      for (let k = 0; k < 14; k++) D(b0 + k * 0.25, S, 48 + k * 5);
      D(b0 + 3.5, T_FL, 116);
      D(b0 + 3.75, T_LO, 120);
      for (let k = 0; k < 4; k++) D(b0 + k, K, 70 + k * 12);
    } else {
      for (let k = 0; k < 8; k++) D(b0 + 2 + k * 0.25, k < 6 ? S : k === 6 ? T_FL : T_LO, 70 + k * 6);
    }
  };
  const drumBar = (bar: number, st: Style, f?: Fill, lv = 0) => {
    groove(bar, st, f ? FILL_AT[f] : 4, lv);
    if (f) fill(bar, f);
  };

  /* ---- 前奏（0〜7 小節） ---- */
  const kinds: ('A' | 'B' | 'C')[] = ['A', 'B', 'A', 'C'];
  for (let i = 0; i < 8; i++) riff(i, kinds[i % 4], 0, i >= 4, i >= 4);
  for (const i of [2, 3]) drumBar(i, 'hat', i === 3 ? 'tom' : undefined, i === 2 ? -8 : 0);
  crash(4, 116);
  for (let i = 4; i < 8; i++) drumBar(i, 'verse', i === 7 ? 'snare' : undefined, 4);
  org.cc(0, 11, 50);
  org.ramp(11, 16, 30, 50, 120, 0.5);
  for (let i = 4; i < 8; i++) org.chord(i * 4, 3.9, [52, 59, 64], 74);
  ld.cc(0, 11, 118);
  play(ld, 4, INTRO_M, 0, 98);

  /* ---- A メロ ---- */
  const verse = (bar0: number, n: number, second: boolean) => {
    ld.cc(bar0 * 4, 11, second ? 120 : 104);
    org.cc(bar0 * 4, 11, 112);
    for (let i = 0; i < n; i++) {
      const bar = bar0 + i,
        b0 = bar * 4,
        c = VERSE[i % 8],
        r = CH[c].r;
      for (let k = 0; k < 8; k++) {
        const v = k === 0 ? 92 : k % 2 ? 68 : 80;
        pw(gL, b0 + k * 0.5, 0.22, r, v);
        if (second) pw(gR, b0 + k * 0.5 + 0.01, 0.22, r, v - 6);
      }
      if (!second && i >= 8) {
        pw(gR, b0, 0.9, r, 88, 3);
        pw(gR, b0 + 2.5, 0.4, r, 78, 3);
        org.chord(b0, 3.9, vo(c, 0, 52), 56);
      }
      bass(bar, c, i + 1 < n ? VERSE[(i + 1) % 8] : 'C', 0, 'e8', 98);
      if (i === 0) crash(bar, second ? 116 : 108);
      drumBar(bar, 'verse', i % 8 === 7 ? 'tom' : i % 4 === 3 ? 'snare' : undefined, second ? 2 : -6);
    }
    if (!second) {
      play(ld, bar0, VERSE_M, 0, 88);
      play(ld, bar0 + 8, VERSE_M, 0, 92);
    } else {
      play(org, bar0, VERSE_M, 0, 80, 12, false);
      play(org, bar0, VERSE_M, 0, 70, 0, false);
      play(ld, bar0, VERSE_FILL, 0, 92);
    }
  };

  /* ---- B メロ（brk で最後の小節をブレイクに） ---- */
  const pre = (bar0: number, brk: boolean) => {
    ld.cc(bar0 * 4, 11, 116);
    org.ramp(11, bar0 * 4, bar0 * 4 + 30, 70, 122, 0.5);
    for (let i = 0; i < 8; i++) {
      const bar = bar0 + i,
        b0 = bar * 4,
        c = PRE[i],
        r = CH[c].r,
        stop = brk && i === 7;
      pw(gL, b0, stop ? 0.9 : 3.8, r, 94, 3);
      pw(gR, b0, stop ? 0.9 : 1.9, r + 12, 82);
      if (!stop) pw(gR, b0 + 2, 1.9, r + 12, 78);
      org.chord(b0, stop ? 0.9 : 3.9, vo(c, 0), 72);
      if (stop) bs.note(b0, 0.9, r - 12, 104);
      else bass(bar, c, PRE[i + 1] ?? 'C', 0, i < 4 ? 'q' : 'e8', 100);
      if (i === 0 || i === 4) crash(bar, 106);
      if (stop) {
        crash(bar, 118);
        D(b0, K, 112);
        fill(bar, 'brk');
      } else drumBar(bar, i < 4 ? 'pre' : 'pre2', i === 3 ? 'snare' : i === 7 ? 'big' : undefined, i < 4 ? -4 : 0);
    }
    play(ld, bar0, PRE_M, 0, 98);
  };

  /* ---- サビ（k = 1 から 3。3 は全音上げた最後のサビ） ---- */
  const chorus = (bar0: number, t: number, k: 1 | 2 | 3) => {
    ld.cc(bar0 * 4, 11, 127);
    org.cc(bar0 * 4, 11, 118);
    for (let i = 0; i < 16; i++) {
      const bar = bar0 + i,
        b0 = bar * 4,
        c = CHORUS[i],
        r = CH[c].r + t,
        nx = CHORUS[i + 1];
      if (i === 15 && k !== 2) {
        riff(bar, 'C', t, true);
        drumBar(bar, 'chorus', 'snare');
        continue;
      }
      if (i >= 14) {
        pw(gL, b0, 3.8, r, 100, 3);
        pw(gR, b0 + 0.02, 3.8, r, 96, 3);
        org.chord(b0, 3.9, vo(c, t), 76);
        bass(bar, c, undefined, t, i === 15 ? 'q' : 'e8', 102);
        drumBar(bar, 'chorus', i === 15 ? 'big' : undefined, 2);
        continue;
      }
      for (let j = 0; j < 8; j++) pw(gL, b0 + j * 0.5, 0.42, r, j % 2 ? 82 : j === 0 ? 100 : 92);
      for (const [o, d, v] of [
        [0, 2.4, 100],
        [2.5, 1.4, 94],
      ])
        pw(gR, b0 + o, d, r, v, 3);
      if (k === 1) org.chord(b0, 3.9, vo(c, t), 74);
      else
        for (const [o, d, v] of [
          [0, 1.4, 80],
          [1.5, 0.9, 70],
          [2.5, 1.4, 76],
        ])
          org.chord(b0 + o, d, vo(c, t), v);
      bass(bar, c, nx, t, k === 3 && i >= 8 ? 'oct' : 'e8', 104);
      if (i % (k === 3 ? 2 : 4) === 0) crash(bar, i === 0 ? 120 : 108, i % 4 === 2 ? CR2 : CR);
      drumBar(bar, 'chorus', i === 7 ? 'tom' : i === 3 || i === 11 ? 'snare' : undefined, k === 3 ? 4 : 0);
    }
    play(ld, bar0, CHORUS_M, t, 102);
  };

  /* ---- 曲の流れ ---- */
  verse(8, 16, false); // 8〜23
  pre(24, false); // 24〜31
  chorus(32, 0, 1); // 32〜47
  /* 間奏のリフ 48〜51 */
  crash(48, 116);
  org.cc(48 * 4, 11, 100);
  for (let i = 0; i < 4; i++) {
    riff(48 + i, kinds[i], 0, true);
    org.chord((48 + i) * 4, 3.9, [52, 59, 64], 70);
    drumBar(48 + i, 'verse', i === 3 ? 'tom' : undefined, 6);
  }
  verse(52, 8, true); // 52〜59
  pre(60, true); // 60〜67
  chorus(68, 0, 2); // 68〜83

  /* ---- ギターソロ 84〜99 ---- */
  ld.cc(84 * 4, 11, 127);
  for (let i = 0; i < 16; i++) {
    const bar = 84 + i,
      b0 = bar * 4,
      c = SOLO[i],
      r = CH[c].r,
      late = i >= 8;
    for (let j = 0; j < 8; j++) pw(gL, b0 + j * 0.5, 0.4, r, (j % 2 ? 72 : 88) + (late ? 6 : 0));
    if (late) {
      pw(gR, b0, 2.4, r, 92, 3);
      pw(gR, b0 + 2.5, 1.4, r, 86, 3);
    } else pw(gR, b0, 3.8, r, 84, 3);
    org.chord(b0, 3.9, vo(c, 0), 72);
    if (i % 2 === 0) org.ramp(11, b0, b0 + 7.5, 78, 120, 0.5);
    bass(bar, c, SOLO[i + 1], 0, late ? 'oct' : 'e8', 100);
    if (i % 4 === 0) crash(bar, i === 0 ? 120 : 106);
    drumBar(bar, late ? 'chorus' : 'solo', i === 7 ? 'tom' : i === 15 ? 'trip' : i % 4 === 3 ? 'snare' : undefined);
  }
  play(ld, 84, SOLO_M, 0, 106);

  /* ---- 落ちサビ 100〜107（左のギターはクリーンにし、オルガンが旋律） ---- */
  gL.program(100 * 4 - 0.01, 27);
  gL.cc(100 * 4 - 0.01, 11, 110);
  org.cc(100 * 4, 11, 96);
  for (let i = 0; i < 8; i++) {
    const bar = 100 + i,
      b0 = bar * 4,
      c = OCHI[i],
      r = CH[c].r;
    if (i < 7) {
      const up = vo(c, 0, r + 12),
        arp = [r, r + 7, up[0], up[1], up[2], up[1], up[0], r + 7];
      arp.forEach((n, j) => {
        gL.note(b0 + j * 0.5, 0.9, n, j === 0 ? 70 : j % 2 ? 54 : 60);
      });
    }
    if (i < 6) bass(bar, c, undefined, 0, 'w', 82);
    else if (i === 6) bass(bar, c, undefined, 0, 'h', 90);
    else for (let k = 0; k < 8; k++) bs.note(b0 + k * 0.5, 0.42, r - 12, 70 + k * 5);
    if (i === 6) {
      gR.cc(b0, 11, 20);
      gR.ramp(11, b0, b0 + 3.8, 20, 120, 0.25);
      pw(gR, b0, 3.9, r, 92, 3);
      org.chord(b0, 3.9, vo(c, 0), 66);
      org.ramp(11, b0, b0 + 7.5, 70, 120, 0.5);
    }
    if (i === 7) {
      gR.cc(b0, 11, 127);
      for (let k = 0; k < 8; k++) pw(gR, b0 + k * 0.5, 0.42, r, 64 + k * 6);
      org.chord(b0, 3.9, vo(c, 0), 74);
    }
    if (i < 4) drumBar(bar, i < 2 ? 'hat' : 'quiet', undefined, i < 2 ? -10 : -6);
    else if (i < 6) drumBar(bar, 'quiet', i === 5 ? 'snare' : undefined, 0);
    else if (i === 6) drumBar(bar, 'verse', undefined, -10);
    else fill(bar, 'roll');
  }
  play(org, 100, CHORUS_M.slice(0, 6), 0, 78, 0, false);
  play(org, 100, CHORUS_M.slice(0, 6), 0, 66, -12, false);
  ld.cc(106 * 4, 11, 100);
  ld.ramp(11, 106 * 4, 108 * 4 - 0.5, 100, 127, 0.5);
  play(ld, 106, OCHI_END, 0, 100);

  /* ---- 全音上げた最後のサビ 108〜123 ---- */
  gL.program(108 * 4 - 0.01, 30);
  gL.cc(108 * 4 - 0.01, 11, 127);
  chorus(108, 2, 3);

  /* ---- 終わり 124〜130 ---- */
  const T = 2;
  ld.cc(124 * 4, 11, 127);
  for (let i = 0; i < 4; i++) {
    const bar = 124 + i;
    riff(bar, (['A', 'B', 'A', 'B'] as const)[i], T, true);
    org.chord(bar * 4, 3.9, [52 + T, 59 + T, 64 + T], 72);
    if (i % 2 === 0) crash(bar, 116, i === 2 ? CR2 : CR);
    drumBar(bar, 'chorus', i === 3 ? 'snare' : undefined, 4);
  }
  play(ld, 124, OUTRO_M, T, 104);
  {
    /* 128: bVI・bVII・i の決め */
    const b0 = 128 * 4;
    for (const [o, d, c] of [
      [0, 0.7, 'C'],
      [0.75, 0.7, 'D'],
      [1.5, 2.4, 'Em'],
    ] as [number, number, Chord][]) {
      const r = CH[c].r + T;
      pw(gL, b0 + o, d, r, 108, 3);
      pw(gR, b0 + o + 0.01, d, r, 104, 3);
      bs.note(b0 + o, d, r - 12, 108);
      org.chord(b0 + o, d, vo(c, T), 84);
      D(b0 + o, K, 116);
      D(b0 + o, o === 0.75 ? S : CR, 118);
    }
    fill(128, 'trip');
    /* 129: 伸ばしてタムを回し、130 の頭で締める */
    const b1 = 129 * 4,
      r = CH.Em.r + T;
    s.tempoRamp(b1, b1 + 4, 144, 108, 0.5);
    pw(gL, b1, 3.6, r, 104, 3);
    pw(gR, b1 + 0.02, 3.6, r, 100, 3);
    bs.note(b1, 3.6, r - 12, 104);
    org.chord(b1, 3.6, vo('Em', T), 78);
    crash(129, 120);
    D(b1, K, 116);
    const toms = [T_HI, T_HI, T_HM, T_HM, T_MID, T_MID, T_FL, T_FL, T_LO, T_LO, S, S];
    toms.forEach((n, k) => {
      D(b1 + 1 + k * 0.25, n, 84 + k * 3);
    });
    const b2 = 130 * 4;
    pw(gL, b2, 2.5, r, 116, 3);
    pw(gR, b2 + 0.01, 2.5, r, 112, 3);
    bs.note(b2, 2.5, r - 12, 112);
    org.chord(b2, 2.5, [...vo('Em', T), r + 24], 90);
    D(b2, K, 124);
    D(b2, S, 120);
    D(b2, CR, 124);
    D(b2, CR2, 120);
  }
  for (const p of [ld, org]) p.bend(130 * 4 + 3, 0);
  return s.bytes();
}
