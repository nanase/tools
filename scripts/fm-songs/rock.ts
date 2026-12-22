/**
 * 同梱曲「鉄の稜線」（ロック、ホ短調で始まり最後のサビで嬰ヘ短調へ全音上げる、♩ = 150、138 小節）。
 * 前奏のリフ → A → B → サビ → 間奏のリフ → A → B → サビ → 静かな中間部 → ギターソロ → 転調したサビ → 終わり
 *
 * 旋律は次の決まりで書く
 * - 拍の頭の音と長い音は和音の音にし、ほかの音は音階を順に進める
 * - サビは「付点 4 分・8 分・4 分」の下がる動きを繰り返し、和音の変わり目は 8 分音符 1 つ早く入る
 * - リズムギターより上の音域（E4 から上）で弾く
 */
import { nn, type Part, Song, type SongMeta } from './lib';

export const meta: SongMeta = {
  id: 'rock',
  name: '鉄の稜線',
  genre: 'ロック',
  credit:
    'このページのために作った曲です（ディストーションギター 2 本・リードギター 2 本・クリーンギター・ロックオルガン・ピックベース・ドラム）。',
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
const PRE: Chord[] = ['Am', 'Bm', 'C', 'D', 'Am', 'Bm', 'C', 'B'];
const CHORUS: Chord[] = ['Em', 'C', 'G', 'D', 'Em', 'C', 'D', 'B', 'Em', 'C', 'G', 'D', 'C', 'D', 'Em', 'Em'];
/** 最後のサビは、終わりの 2 小節を C・D に替えて後半の 8 小節をもう一度弾く */
const CHORUS_LAST: Chord[] = [...CHORUS.slice(0, 14), 'C', 'D', ...CHORUS.slice(8)];
const BRIDGE: Chord[] = ['C', 'G', 'D', 'Em', 'C', 'G', 'Am', 'B'];
const SOLO: Chord[] = ['Em', 'Em', 'C', 'C', 'G', 'G', 'D', 'D', 'Am', 'Am', 'Em', 'Em', 'C', 'D', 'B', 'C#'];

/** リフの 1 小節: [拍, 長さ, E2 からの半音, ベロシティ]。E を刻み、裏拍から和音を伸ばす */
type Hit = [number, number, number, number];
const CHUG: Hit[] = [
  [0, 0.45, 0, 106],
  [0.5, 0.2, 0, 76],
  [1, 0.2, 0, 82],
];
const RIFF: Record<'A' | 'B' | 'C', Hit[]> = {
  A: [...CHUG, [1.5, 0.95, 3, 102], [2.5, 0.95, 5, 104], [3.5, 0.45, 3, 98]],
  B: [...CHUG, [1.5, 0.95, 7, 102], [2.5, 0.95, 5, 104], [3.5, 0.45, 3, 98]],
  C: [...CHUG, [1.5, 0.95, 10, 104], [2.5, 0.45, 7, 100], [3, 0.45, 5, 100], [3.5, 0.45, 3, 100]],
};

/** 旋律の音: [拍, 長さ, 音名, 弾き方]。^ は 1 音下からすばやく押し上げる */
type N = [number, number, string, string];
/** '音名:長さ[:^]' を順に並べる（r は休み）。小節をまたぐ音があるので、全体の長さだけを確かめる */
const mel = (bars: number, src: string): N[] => {
  let b = 0;
  const out: N[] = [];
  for (const tok of src.trim().split(/\s+/)) {
    const [name, len, f = ''] = tok.split(':'),
      d = Number(len);
    if (name !== 'r') out.push([b, d, name, f]);
    b += d;
  }
  if (Math.abs(b - bars * 4) > 1e-9) throw new Error(`旋律の長さが ${bars} 小節ではありません（${b} 拍）: ${src}`);
  return out;
};
const join = (...ps: [bars: number, notes: N[]][]): N[] => {
  let bar = 0;
  return ps.flatMap(([n, m]) => {
    const at = bar * 4;
    bar += n;
    return m.map(([b, d, name, f]): N => [b + at, d, name, f]);
  });
};
/** 16 分音符の並び */
const run = (names: string) =>
  names
    .split(' ')
    .map((n) => `${n}:.25`)
    .join(' ');

const INTRO_M = mel(4, 'E5:1.5 D5:.5 B4:2 r:1 G4:.5 A4:.5 B4:2 E5:1.5 D5:.5 B4:1 D5:1 E5:3 r:1');
/** A: 下から上がって B4 に着く動きを、和音に合わせて繰り返す */
const VERSE_M = mel(
  8,
  `r:.5 E4:.5 G4:.5 A4:.5 B4:1.5 A4:.5   G4:1 A4:.5 G4:.5 E4:2
   r:.5 E4:.5 G4:.5 A4:.5 C5:1.5 B4:.5   A4:1 B4:.5 A4:.5 F#4:2
   r:.5 E4:.5 G4:.5 A4:.5 B4:1.5 D5:.5   E5:1.5 D5:.5 B4:2
   C5:1 B4:.5 A4:.5 G4:1 A4:1            B4:3 r:1`,
);
/** B: 長い音で 1 段ずつ上がる */
const PRE_M = mel(
  8,
  `C5:3 B4:.5 C5:.5   D5:3 B4:.5 D5:.5   E5:3 D5:.5 E5:.5   F#5:2 A5:2
   E5:2 C5:1 E5:1     F#5:2 D5:1 F#5:1   G5:2 E5:1 G5:1     F#5:3 E5:.5 F#5:.5`,
);
/** サビの 4 小節ずつ（1〜4） */
const HOOK = 'G5:1.5 F#5:.5 E5:1 B4:.5 E5:1.5 D5:1 C5:1';
const CHO1 = mel(4, `${HOOK} B4:.5 D5:1.5 B4:1 D5:1 G5:.5 F#5:3.5 E5:.5 F#5:.5`);
const CHO2 = mel(4, `${HOOK} D5:.5 F#5:1.5 E5:1 D5:1 E5:1 D#5:2 B4:.5 D#5:.5 E5:.5 F#5:.5`);
const CHO3 = mel(4, `${HOOK} D5:.5 G5:1.5 F#5:1 G5:1 B5:.5:^ A5:3.5 B5:.5 A5:.5`);
const CHO4 = mel(4, 'G5:1.5 F#5:.5 E5:1 G5:.5 A5:1.5 G5:1 F#5:1 D5:.5 E5:4.5 r:4');
/** 最後のサビで繰り返しへつなぐ 4 小節 */
const CHO4_ON = mel(4, 'G5:1.5 F#5:.5 E5:1 G5:.5 A5:1.5 G5:1 F#5:1 D5:.5 E5:4.5 r:3 E5:.5 F#5:.5');
const CHORUS_M = join([4, CHO1], [4, CHO2], [4, CHO3], [4, CHO4]);
const CHORUS_LAST_M = join([4, CHO1], [4, CHO2], [4, CHO3], [4, CHO4_ON], [4, CHO3], [4, CHO4]);
const BRIDGE_M = mel(
  8,
  `E5:3 D5:.5 E5:.5   D5:2 B4:2   A4:3 G4:.5 A4:.5   B4:3 r:1
   G5:3 E5:1          D5:3 B4:1   C5:1 D5:1 E5:2     D#5:2 F#5:2`,
);
/** ソロ: 2 小節の動きを上へ移しながら始め、Am から 16 分音符で下り、分散和音で頂点へ上がる */
const SOLO_M = mel(
  16,
  `E5:1.5 G5:.5 B5:2:^      A5:.5 G5:.5 E5:.5 D5:.5 E5:2
   E5:1.5 G5:.5 C6:2        B5:.5 A5:.5 G5:.5 E5:.5 G5:2
   D5:.5 G5:.5 B5:1.5 A5:.5 G5:.5 A5:.5   B5:1 D6:1 B5:2
   A5:.5 F#5:.5 D5:.5 F#5:.5 A5:1 D6:1    C6:.5 B5:.5 A5:.5 G5:.5 F#5:2
   ${run('E6 D6 C6 B5 D6 C6 B5 A5 C6 B5 A5 G5 B5 A5 G5 F#5')}   E5:1 A5:1 C6:2
   ${run('B5 A5 G5 F#5 A5 G5 F#5 E5 G5 F#5 E5 D5 F#5 E5 D5 C5')}   B4:1 E5:1 G5:1 B5:1
   C5:.5 E5:.5 G5:.5 C6:.5 E6:1 D6:.5 C6:.5   D6:1 A5:.5 F#5:.5 A5:1 D6:1
   D#6:2 B5:.5 F#5:.5 D#5:.5 F#5:.5           C#6:2:^ G#5:1 F#5:.5 G#5:.5`,
);
const OUTRO_M = mel(4, 'E5:1.5 D5:.5 B4:2 r:1 G4:.5 A4:.5 B4:2 E5:1.5 D5:.5 B4:1 D5:1 E5:1 G5:1 B5:2');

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
type Fill = 'snare' | 'tom' | 'big' | 'trip' | 'roll';

export default function build(): Uint8Array {
  const s = new Song('Iron Ridge', 150, { seed: 11 });
  s.jitter = 0.006;
  s.vj = 5;
  const gL = s.part('Guitar L', 0, 30, 78, 20),
    gR = s.part('Guitar R', 1, 30, 78, 108),
    ld = s.part('Lead Guitar', 2, 29, 120, 68),
    ld2 = s.part('Lead Guitar 2', 5, 29, 96, 88),
    org = s.part('Organ', 3, 18, 88, 44),
    bs = s.part('Bass', 4, 34, 98, 64),
    dr = s.part('Drums', 9, 0, 88, 64);

  /** パワーコード（n = 1 根音だけ、2 根音と 5 度、3 オクターブ上も） */
  const pw = (p: Part, b: number, d: number, r: number, v: number, n = 2) =>
    p.chord(b, d, n === 3 ? [r, r + 7, r + 12] : n === 1 ? [r] : [r, r + 7], v);
  /** 和音を lo から 1 オクターブの中に置く（隣の和音と近い形になる） */
  const vo = (c: Chord, t: number, lo = 55) =>
    CH[c].pcs.map((pc) => lo + ((((pc + t - lo) % 12) + 12) % 12)).sort((a, b) => a - b);
  /** ホ短調の音階（B の和音の間は D を D# に、C# の和音の間は転調先の音階にする）を t だけ移したもの */
  const inScale = (n: number, c: Chord, t: number) => {
    const pc = (((n - t) % 12) + 12) % 12,
      sc = c === 'C#' ? [6, 8, 9, 11, 1, 2, 5] : [4, 6, 7, 9, 11, 0, c === 'B' ? 3 : 2];
    return sc.includes(pc);
  };

  /** 長い音のビブラート。ギターらしく、遅れて上へだけ揺らす */
  const vib = (p: Part, b0: number, b1: number) => {
    for (let b = b0; b < b1 - 1e-9; b += 1 / 24)
      p.bend(b, 0.09 * Math.min(1, (b - b0) / 0.8) * (0.5 - 0.5 * Math.cos(2 * Math.PI * 2.2 * (b - b0))));
  };
  /**
   * 旋律を鳴らす。harm を渡すと、その和音で下のハモり（和音の音には和音の音、ほかの音には音階の 3 度下）にする。
   * 押し上げる音は 1 音下を弾いて 0.12 拍で目当ての高さに着ける（拍の頭で高さが定まる）
   */
  const play = (p: Part, bar0: number, m: N[], t: number, v: number, harm?: readonly Chord[]) => {
    let bent = false;
    for (const [off, d, name, f] of m) {
      const b = bar0 * 4 + off;
      let n = nn(name) + t;
      if (harm) {
        /* 小節の終わりから次の小節へ伸びる音は、次の小節の和音に合わせる */
        const c = harm[Math.min(harm.length - 1, Math.floor((off + (d > 0.5 ? 0.5 : 0)) / 4))],
          inChord = (x: number) => CH[c].pcs.includes((((x - t) % 12) + 12) % 12),
          ok = inChord(n) ? inChord : (x: number) => inScale(x, c, t);
        let k = n - 3;
        while (!ok(k)) k--;
        n = k;
      }
      const vel = v + (off % 4 === 0 ? 6 : off % 1 === 0 ? 2 : -2);
      if (bent) p.bend(b, 0);
      bent = false;
      if (f === '^' && !harm) {
        p.note(b, d * 0.97, n - 2, vel, { jitter: 0 });
        for (let k = 1; k <= 6; k++) p.bend(b + 0.02 * k, Math.sin((Math.PI / 2) * (k / 6)));
        bent = true;
      } else {
        p.note(b, d * 0.97, n, vel);
        if (d >= 1.5) {
          vib(p, b + 0.6, b + d * 0.97);
          bent = true;
        }
      }
    }
    p.bend(bar0 * 4 + Math.max(...m.map(([b, d]) => b + d)), 0);
  };

  /** ベース 1 小節。e8 は 8 分、oct は 8 分のオクターブ、q は 4 分、w は全音符。8 分の最後は次の根音へ音階で近づく */
  const bass = (bar: number, c: Chord, nx: Chord | undefined, t: number, mode: 'e8' | 'oct' | 'q' | 'w', v: number) => {
    const b0 = bar * 4,
      r = CH[c].r - 12 + t;
    if (mode === 'w') bs.note(b0, 3.8, r, v);
    else if (mode === 'q') for (let k = 0; k < 4; k++) bs.note(b0 + k, 0.85, r, k === 0 ? v : v - 8);
    else
      for (let k = 0; k < 8; k++) {
        let n = mode === 'oct' && k % 2 ? r + 12 : r;
        if (k === 7 && nx) {
          const nr = CH[nx].r - 12 + t;
          if (Math.abs(nr - r) > 2) {
            const s1 = nr > r ? -1 : 1;
            n = nr + s1;
            while (!inScale(n, nx, t)) n += s1;
          }
        }
        bs.note(b0 + k * 0.5, 0.42, n, k === 0 ? v : k % 2 ? v - 12 : v - 6);
      }
  };

  /** リフ 1 小節（both で右のギターも、withBass でベースも） */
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
  const FILL_AT: Record<Fill, number> = { snare: 3, tom: 2, big: 1, trip: 2, roll: 0 };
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
    } else {
      for (let k = 0; k < 14; k++) D(b0 + k * 0.25, S, 48 + k * 5);
      D(b0 + 3.5, T_FL, 116);
      D(b0 + 3.75, T_LO, 120);
      for (let k = 0; k < 4; k++) D(b0 + k, K, 70 + k * 12);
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
  org.ramp(11, 16, 30, 50, 112, 0.5);
  for (let i = 4; i < 8; i++) org.chord(i * 4, 3.9, [52, 59, 64], 72);
  ld.cc(0, 11, 118);
  ld2.cc(0, 11, 112);
  play(ld, 4, INTRO_M, 0, 98);

  /* ---- A（2 回目は 8 小節で、下のハモりを足す） ---- */
  const verse = (bar0: number, n: number, second: boolean) => {
    ld.cc(bar0 * 4, 11, 118);
    org.cc(bar0 * 4, 11, 104);
    for (let i = 0; i < n; i++) {
      const bar = bar0 + i,
        b0 = bar * 4,
        c = VERSE[i % 8],
        r = CH[c].r,
        full = second || i >= 8;
      for (let k = 0; k < 8; k++) pw(gL, b0 + k * 0.5, 0.22, r, k === 0 ? 92 : k % 2 ? 68 : 80);
      if (full) {
        pw(gR, b0, 1.4, r, 84, 2);
        pw(gR, b0 + 1.5, 2.3, r, 78, 2);
        org.chord(b0, 3.9, vo(c, 0, 52), 56);
      }
      bass(bar, c, i + 1 < n ? VERSE[(i + 1) % 8] : PRE[0], 0, 'e8', 98);
      if (i % 8 === 0) crash(bar, full ? 114 : 106);
      drumBar(bar, 'verse', i % 8 === 7 ? 'tom' : i % 4 === 3 ? 'snare' : undefined, full ? 0 : -6);
    }
    for (let i = 0; i < n; i += 8) play(ld, bar0 + i, VERSE_M, 0, 98);
    if (second) play(ld2, bar0, VERSE_M, 0, 84, VERSE);
  };

  /* ---- B ---- */
  const pre = (bar0: number) => {
    ld.cc(bar0 * 4, 11, 118);
    org.ramp(11, bar0 * 4, bar0 * 4 + 30, 76, 118, 0.5);
    for (let i = 0; i < 8; i++) {
      const bar = bar0 + i,
        b0 = bar * 4,
        c = PRE[i],
        r = CH[c].r;
      pw(gL, b0, 3.8, r, 92, 3);
      if (i < 4) pw(gR, b0, 3.8, r, 84, 2);
      else for (let k = 0; k < 8; k++) pw(gR, b0 + k * 0.5, 0.4, r, (k % 2 ? 70 : 82) + (i - 4) * 3);
      org.chord(b0, 3.9, vo(c, 0), 70);
      bass(bar, c, PRE[i + 1] ?? 'Em', 0, i < 4 ? 'q' : 'e8', 100);
      if (i === 0 || i === 4) crash(bar, 106);
      drumBar(bar, i < 4 ? 'pre' : 'pre2', i === 3 ? 'snare' : i === 7 ? 'big' : undefined, i < 4 ? -4 : 0);
    }
    play(ld, bar0, PRE_M, 0, 100);
  };

  /* ---- サビ（k = 1 から 3。3 は全音上げ、後半を繰り返す最後のサビ） ---- */
  const chorus = (bar0: number, t: number, k: 1 | 2 | 3) => {
    const cs = k === 3 ? CHORUS_LAST : CHORUS,
      len = cs.length;
    for (const p of [ld, ld2]) p.cc(bar0 * 4, 11, 127);
    org.cc(bar0 * 4, 11, 112);
    for (let i = 0; i < len; i++) {
      const bar = bar0 + i,
        b0 = bar * 4,
        c = cs[i],
        r = CH[c].r + t;
      /* 終わりの 1 小節はリフへ戻る（2 回目は静かな中間部へ入るので伸ばす） */
      if (i === len - 1 && k !== 2) {
        riff(bar, 'C', t, true);
        drumBar(bar, 'chorus', 'snare');
        continue;
      }
      if (i >= len - 2) {
        pw(gL, b0, 3.8, r, 100, 3);
        pw(gR, b0, 3.8, r, 96, 3);
        org.chord(b0, 3.9, vo(c, t), 74);
        bass(bar, c, undefined, t, i === len - 1 ? 'w' : 'e8', 102);
        drumBar(bar, 'chorus', i === len - 1 ? 'tom' : undefined, 2);
        continue;
      }
      for (let j = 0; j < 8; j++) pw(gL, b0 + j * 0.5, 0.42, r, j % 2 ? 82 : j === 0 ? 100 : 92);
      pw(gR, b0, 2.4, r, 98, 3);
      pw(gR, b0 + 2.5, 1.4, r, 92, 3);
      org.chord(b0, 3.9, vo(c, t), 72);
      bass(bar, c, cs[i + 1], t, k === 3 && i >= 8 ? 'oct' : 'e8', 104);
      if (i % (k === 3 ? 2 : 4) === 0) crash(bar, i === 0 ? 120 : 108, i % 4 === 2 ? CR2 : CR);
      const f: Fill | undefined = i % 8 === 7 ? (i === 15 ? 'big' : 'tom') : i % 8 === 3 ? 'snare' : undefined;
      drumBar(bar, 'chorus', f, k === 3 ? 4 : 0);
    }
    const m = k === 3 ? CHORUS_LAST_M : CHORUS_M;
    play(ld, bar0, m, t, 104);
    /* ハモりは 1 回目にはなく、2 回目は後半だけ、最後は全部に付ける */
    if (k > 1) {
      const from = k === 2 ? 32 : 0;
      play(
        ld2,
        bar0,
        m.filter(([b]) => b >= from),
        t,
        90,
        cs,
      );
    }
  };

  /* ---- 曲の流れ ---- */
  verse(8, 16, false); // 8〜23
  pre(24); // 24〜31
  chorus(32, 0, 1); // 32〜47
  /* 間奏のリフ 48〜51 */
  crash(48, 116);
  org.cc(48 * 4, 11, 100);
  for (let i = 0; i < 4; i++) {
    riff(48 + i, kinds[i], 0, true);
    org.chord((48 + i) * 4, 3.9, [52, 59, 64], 70);
    drumBar(48 + i, 'verse', i === 3 ? 'tom' : undefined, 6);
  }
  play(ld, 48, INTRO_M, 0, 98);
  verse(52, 8, true); // 52〜59
  pre(60); // 60〜67
  chorus(68, 0, 2); // 68〜83

  /* ---- 静かな中間部 84〜91（左のギターはクリーンの分散和音） ---- */
  gL.program(84 * 4 - 0.05, 27);
  gL.cc(84 * 4 - 0.05, 11, 116);
  ld.cc(84 * 4, 11, 112);
  org.cc(84 * 4, 11, 84);
  for (let i = 0; i < 8; i++) {
    const bar = 84 + i,
      b0 = bar * 4,
      c = BRIDGE[i],
      r = CH[c].r,
      up = vo(c, 0, r + 12);
    [r, r + 7, up[0], up[1], up[2], up[1], up[0], r + 7].forEach((n, j) => {
      gL.note(b0 + j * 0.5, 0.9, n, j === 0 ? 74 : j % 2 ? 58 : 64);
    });
    org.chord(b0, 3.9, vo(c, 0), 62);
    bass(bar, c, undefined, 0, i < 6 ? 'w' : 'q', 84 + i * 2);
    if (i >= 6) {
      if (i === 6) gR.ramp(11, b0, b0 + 7.5, 40, 127, 0.25);
      pw(gR, b0, 3.9, r, 88, 3);
    }
    if (i < 7) drumBar(bar, i < 2 ? 'hat' : 'quiet', undefined, i < 2 ? -10 : -2);
    else fill(bar, 'roll');
  }
  org.ramp(11, 90 * 4, 92 * 4 - 0.5, 84, 116, 0.5);
  play(ld, 84, BRIDGE_M, 0, 92);

  /* ---- ギターソロ 92〜107 ---- */
  gL.program(92 * 4 - 0.05, 30);
  gL.cc(92 * 4 - 0.05, 11, 127);
  ld.cc(92 * 4, 11, 127);
  org.cc(92 * 4, 11, 100);
  for (let i = 0; i < 16; i++) {
    const bar = 92 + i,
      b0 = bar * 4,
      c = SOLO[i],
      r = CH[c].r,
      late = i >= 8;
    for (let j = 0; j < 8; j++) pw(gL, b0 + j * 0.5, 0.4, r, (j % 2 ? 74 : 88) + (late ? 6 : 0));
    pw(gR, b0, 3.8, r, late ? 90 : 84, late ? 3 : 2);
    org.chord(b0, 3.9, vo(c, 0), 68);
    bass(bar, c, SOLO[i + 1] ?? 'D', 0, late ? 'oct' : 'e8', 100);
    if (i % 4 === 0) crash(bar, i === 0 ? 120 : 106);
    drumBar(bar, late ? 'chorus' : 'solo', i === 7 ? 'tom' : i === 15 ? 'trip' : i % 4 === 3 ? 'snare' : undefined);
  }
  play(ld, 92, SOLO_M, 0, 106);

  /* ---- 全音上げた最後のサビ 108〜131 ---- */
  chorus(108, 2, 3);

  /* ---- 終わり 132〜137 ---- */
  const T = 2;
  for (let i = 0; i < 4; i++) {
    const bar = 132 + i;
    riff(bar, kinds[i], T, true);
    org.chord(bar * 4, 3.9, [52 + T, 59 + T, 64 + T], 72);
    if (i % 2 === 0) crash(bar, 116, i === 2 ? CR2 : CR);
    drumBar(bar, 'chorus', i === 3 ? 'big' : undefined, 4);
  }
  play(ld, 132, OUTRO_M, T, 104);
  play(ld2, 132, OUTRO_M, T, 88, ['Em', 'Em', 'Em', 'Em']);
  {
    /* 136: VI・VII、137: i で締める */
    const hit = (b: number, d: number, c: Chord, top: string, v: number) => {
      const r = CH[c].r + T;
      pw(gL, b, d, r, v, 3);
      pw(gR, b, d, r, v - 4, 3);
      bs.note(b, d, r - 12, v);
      org.chord(b, d, vo(c, T), v - 26);
      ld.note(b, d, nn(top) + T, v);
      D(b, K, 118);
      D(b, S, 112);
      D(b, CR, 118);
    };
    const b0 = 136 * 4;
    hit(b0, 1.4, 'C', 'G5', 106);
    hit(b0 + 1.5, 2.4, 'D', 'A5', 108);
    [T_HI, T_HI, T_MID, T_MID, T_FL, T_LO].forEach((n, k) => {
      D(b0 + 2.5 + k * 0.25, n, 92 + k * 4);
    });
    hit(b0 + 4, 4, 'Em', 'E5', 112);
    vib(ld, b0 + 4.8, b0 + 8);
    ld.bend(b0 + 8.5, 0);
  }
  return s.bytes();
}
