import { nn, Song, type SongMeta } from './lib';

export const meta: SongMeta = {
  id: 'bossa',
  name: '夕凪の窓辺',
  genre: 'ボサノヴァ',
  credit:
    'このページのために作った曲です（ナイロンギター・フルート・ビブラフォン・エレクトリックピアノ・ストリングス・アコースティックベース・打楽器）。',
};

/** 和音の種類: v は伴奏の 4 声（根音からの半音）、sc は旋律に使う音階、f は低音の 5 度 */
const Q: Record<string, { v: number[]; sc: number[]; f: number }> = {
  maj7: { v: [4, 7, 11, 14], sc: [0, 2, 4, 5, 7, 9, 11], f: 7 },
  'maj7#11': { v: [4, 11, 14, 18], sc: [0, 2, 4, 6, 7, 9, 11], f: 7 },
  '69': { v: [4, 7, 9, 14], sc: [0, 2, 4, 7, 9], f: 7 },
  m7: { v: [3, 7, 10, 14], sc: [0, 2, 3, 5, 7, 9, 10], f: 7 },
  m9: { v: [3, 7, 10, 14], sc: [0, 2, 3, 5, 7, 9, 10], f: 7 },
  m7b5: { v: [0, 3, 6, 10], sc: [0, 1, 3, 5, 6, 8, 10], f: 6 },
  dim7: { v: [0, 3, 6, 9], sc: [0, 2, 3, 5, 6, 8, 9, 11], f: 6 },
  '9': { v: [4, 7, 10, 14], sc: [0, 2, 4, 5, 7, 9, 10], f: 7 },
  '13': { v: [4, 10, 14, 21], sc: [0, 2, 4, 5, 7, 9, 10], f: 7 },
  '7b9': { v: [4, 7, 10, 13], sc: [0, 1, 4, 5, 7, 8, 10], f: 7 },
  '7alt': { v: [4, 10, 13, 20], sc: [0, 1, 3, 4, 6, 8, 10], f: 7 },
  '9sus': { v: [5, 7, 10, 14], sc: [0, 2, 4, 5, 7, 9, 10], f: 7 },
};

interface Chord {
  r: number;
  q: string;
}
const chordOf = (sym: string, tr: number): Chord => {
  const m = /^([A-G][b#]?)(.*)$/.exec(sym);
  if (!m || !Q[m[2]]) throw new Error(`和音が読めません: ${sym}`);
  return { r: (nn(`${m[1]}4`) + tr) % 12, q: m[2] };
};
const pcs = (c: Chord) => Q[c.q].v.map((i) => (c.r + i) % 12);
const tones = (c: Chord) => [c.r, ...pcs(c)];
const scale = (c: Chord) => Q[c.q].sc.map((i) => (c.r + i) % 12);
const pcOf = (n: number) => ((n % 12) + 12) % 12;

/** ボイスリーディング: 前の和音から動きが少なく、範囲の中央に寄る 4 声を選ぶ */
function voice(c: Chord, prev: number[], lo: number, hi: number): number[] {
  const center = (lo + hi) / 2,
    opts = pcs(c).map((pc) => {
      const a: number[] = [];
      for (let n = lo; n <= hi; n++) if (pcOf(n) === pc) a.push(n);
      return a;
    });
  let best: number[] = [],
    bc = Number.POSITIVE_INFINITY;
  const rec = (i: number, cur: number[]) => {
    if (i === opts.length) {
      const s = [...cur].sort((x, y) => x - y);
      for (let k = 1; k < s.length; k++) if (s[k] === s[k - 1]) return;
      const span = s[s.length - 1] - s[0];
      if (span > 16) return;
      let cost = Math.abs(s.reduce((x, y) => x + y, 0) / s.length - center) * 0.6;
      if (prev.length === s.length) for (let k = 0; k < s.length; k++) cost += Math.abs(s[k] - prev[k]);
      for (let k = 1; k < s.length; k++) if (s[k] - s[k - 1] === 1) cost += 4;
      if (span < 7) cost += 3;
      if (cost < bc) {
        bc = cost;
        best = s;
      }
      return;
    }
    for (const n of opts[i]) rec(i + 1, [...cur, n]);
  };
  rec(0, []);
  return best;
}

// 和声（F の調で書き、tr で移す）
const INTRO = [['Fmaj7'], ['Bb9'], ['Fmaj7'], ['Bb9'], ['Am7'], ['Abm7', 'Db9'], ['Gm9'], ['C9sus', 'C7b9']];
const A = [
  ['Fmaj7'],
  ['Fmaj7'],
  ['Bbmaj7'],
  ['Eb9'],
  ['Am7'],
  ['Abm7', 'Db9'],
  ['Gm9'],
  ['C13', 'C7b9'],
  ['Fmaj7'],
  ['Cm9', 'F13'],
  ['Bbmaj7'],
  ['Bbm9', 'Eb9'],
  ['Am7'],
  ['Abm7', 'Db9'],
  ['Gm9', 'C13'],
  ['Fmaj7', 'A7alt'],
];
const B = [['Dm9'], ['Dm9'], ['Bm7b5'], ['E7b9'], ['Am9'], ['D9', 'D7b9'], ['Gm9'], ['C9sus', 'C7b9']];
const A2 = [['Fmaj7'], ['Fmaj7'], ['Bbmaj7'], ['Eb9'], ['Am7', 'Abdim7'], ['Gm9', 'C13'], ['Fmaj7'], ['Gm9', 'C13']];
const INTER = [['Fmaj7'], ['Gbmaj7#11'], ['Bbm9'], ['Eb9sus', 'Eb7b9']];
const BRK = [['Dbmaj7'], ['Cm7'], ['Bbm9'], ['Eb9sus', 'Eb7b9']];
const TAG = [['Abmaj7'], ['Gbmaj7#11'], ['Abmaj7'], ['Gbmaj7#11'], ['Bbm9'], ['Eb13', 'Eb7b9'], ['Ab69'], ['Ab69']];

// 主題（F の調）。1 小節ずつ「音名/拍」、r は休み
const MEL = [
  'r/1 C5/.5 E5/.5 G5/1.5 E5/.5',
  'A5/3 r/.5 G5/.5',
  'A5/1.5 F5/.5 D5/2',
  'r/1 G5/.5 F5/.5 Db5/2',
  'r/.5 C5/.5 E5/.5 G5/1.5 E5/1',
  'Gb5/1.5 Eb5/.5 F5/1.5 Eb5/.5',
  'r/.5 F5/.5 A5/3',
  'A5/1 G5/.5 E5/.5 Db5/1 Bb4/1',
  'r/1 C5/.5 E5/.5 G5/1.5 E5/.5',
  'D5/1.5 Eb5/.5 D5/1 C5/1',
  'r/.5 D5/.5 F5/.5 A5/1.5 C6/1',
  'C6/1.5 Ab5/.5 G5/1.5 F5/.5',
  'E5/2.5 G5/.5 E5/1',
  'Eb5/2 r/.5 F5/.5 Eb5/1',
  'D5/1.5 F5/.5 A5/1 G5/1',
  'E5/2.5 r/.5 F5/.5 G5/.5',
  // B
  'A5/1.5 G5/.5 F5/.5 E5/1.5',
  'F5/2.5 r/.5 D5/.5 E5/.5',
  'F5/1.5 D5/.5 A5/2',
  'G#5/1.5 F5/.5 D5/1 B4/1',
  'C5/1 E5/.5 G5/.5 B5/2',
  'A5/1.5 F#5/.5 Eb5/1 C5/1',
  'Bb4/1 D5/.5 F5/.5 A5/2',
  'G5/1.5 F5/.5 E5/1 Db5/1',
  // A'
  'r/1 C5/.5 E5/.5 G5/1.5 E5/.5',
  'A5/3 r/.5 C6/.5',
  'D6/1.5 C6/.5 A5/2',
  'r/1 G5/.5 F5/.5 Db5/2',
  'C5/1.5 E5/.5 F5/1.5 D5/.5',
  'A5/1.5 G5/.5 E5/1 D5/1',
  'C5/.5 D5/.5 E5/3',
  'r/4',
];
const INTER_FL = ['r/1 C6/.5 A5/.5 G5/2', 'F5/3 r/1'];
const TAG_FL = [
  'r/1 Eb5/.5 G5/.5 Bb5/1.5 G5/.5',
  'Bb5/3 r/1',
  'r/1 Eb5/.5 G5/.5 Bb5/1.5 C6/.5',
  'Db6/2 C6/2',
  'Ab5/1.5 F5/.5 Db5/2',
  'C6/1.5 Bb5/.5 G5/1 E5/1',
];

interface Nt {
  b: number;
  d: number;
  n: number;
}
/** 小節ごとの旋律の文字列を音に（b0 は最初の小節の拍、tr は移調） */
function melody(bars: string[], b0: number, tr: number): Nt[] {
  const out: Nt[] = [];
  bars.forEach((bar, i) => {
    let t = 0;
    for (const tok of bar.split(/\s+/)) {
      const [p, ds] = tok.split('/'),
        d = Number(ds);
      if (p !== 'r') out.push({ b: b0 + i * 4 + t, d, n: nn(p) + tr });
      t += d;
    }
    if (Math.abs(t - 4) > 1e-9) throw new Error(`小節の長さが 4 拍ではありません: ${bar}`);
  });
  return out;
}

interface Bar {
  sec: string;
  i: number;
  b: number;
  ch: Chord[];
  gv: number[][];
  ev: number[][];
  sv: number[][];
}

export default function build(): Uint8Array {
  const BPM = 128,
    s = new Song('Window at Dusk', BPM, { seed: 7 }),
    rnd = s.rnd;
  s.jitter = 0.01;
  s.vj = 5;

  const gt = s.part('Nylon Guitar', 0, 24, 94, 46),
    fl = s.part('Flute', 1, 73, 127, 74),
    vb = s.part('Vibraphone', 2, 11, 125, 86),
    ep = s.part('Electric Piano', 3, 4, 97, 38),
    st = s.part('Strings', 4, 48, 79, 64),
    bs = s.part('Acoustic Bass', 5, 32, 126, 64),
    dr = s.part('Drums', 9, 0, 127, 64);

  // 構成
  const SECS: [string, string[][], number][] = [
    ['intro', INTRO, 0],
    ['head1', [...A, ...B, ...A2], 0],
    ['inter', INTER, 0],
    ['solo', [...A, ...B], 3],
    ['break', BRK, 0],
    ['head2', [...A, ...B, ...A2], 3],
    ['tag', TAG, 0],
  ];
  const bars: Bar[] = [],
    at: Record<string, number> = {};
  for (const [sec, prog, tr] of SECS) {
    at[sec] = bars.length * 4;
    prog.forEach((syms, i) => {
      bars.push({ sec, i, b: bars.length * 4, ch: syms.map((x) => chordOf(x, tr)), gv: [], ev: [], sv: [] });
    });
  }
  let gp: number[] = [],
    ePrev: number[] = [],
    sPrev: number[] = [];
  for (const bar of bars)
    for (const c of bar.ch) {
      gp = voice(c, gp, 53, 74);
      ePrev = voice(c, ePrev, 55, 76);
      sPrev = voice(c, sPrev, 56, 80);
      bar.gv.push(gp);
      bar.ev.push(ePrev);
      bar.sv.push(sPrev);
    }
  const barAt = (beat: number) => bars[Math.min(bars.length - 1, Math.floor(beat / 4 + 1e-9))];
  const half = (bar: Bar, beat: number) => (bar.ch.length > 1 && beat - bar.b >= 2 - 1e-9 ? 1 : 0);
  const chordAt = (beat: number) => {
    const bar = barAt(beat);
    return bar.ch[half(bar, beat)];
  };

  // テンポ: 終わりでゆるめる
  const tagB = at.tag;
  s.tempoRamp(tagB + 16, tagB + 24, BPM, 100);
  s.tempo(tagB + 24, 92);

  // ---- ナイロンギター（親指の低音と指の和音） ----
  const DENSE = [
      [0, 2, 3, 5, 6],
      [1, 2, 4, 6],
    ],
    CLAVE = [
      [0, 3, 6],
      [2, 5],
    ];
  const gScale: Record<string, number> = {
    intro: 0.88,
    head1: 1,
    inter: 0.92,
    solo: 0.9,
    break: 0.8,
    head2: 1.06,
    tag: 0.9,
  };
  for (const bar of bars) {
    if (bar.sec === 'tag' && bar.i >= 6) continue;
    const sc = gScale[bar.sec],
      pat =
        bar.sec === 'break'
          ? [0, 3, 6]
          : bar.sec === 'solo' || (bar.sec === 'intro' && bar.i < 4) || (bar.sec === 'tag' && bar.i >= 4)
            ? CLAVE[bar.i % 2]
            : DENSE[bar.i % 2];
    pat.forEach((e, k) => {
      const b = bar.b + e * 0.5,
        h = half(bar, b),
        v = bar.gv[h],
        gap = ((pat[k + 1] ?? 8) - e) * 0.5,
        d = Math.min(gap, 1) * 0.85,
        vel = (56 + (e % 2 ? 8 : 0)) * sc;
      v.forEach((n, j) => {
        gt.note(b + j * 0.012, d, n, vel - j * 2);
      });
    });
    // 親指
    bar.ch.forEach((c, h) => {
      const root = 40 + pcOf(c.r - 4);
      gt.note(bar.b + h * 2, 1.6, root, 68 * sc);
      if (bar.ch.length === 1) {
        let f = root + Q[c.q].f;
        if (f > 52) f -= 12;
        gt.note(bar.b + 2, 1.6, f, 62 * sc);
      }
    });
  }
  // 最後の和音（Ab 6/9 をゆっくり弾き下ろす）
  {
    const b = tagB + 24;
    [44, 51, 58, 60, 65].forEach((n, j) => {
      gt.note(b + j * 0.07, 7.5 - j * 0.07, n, 64 - j * 2, { jitter: 0 });
    });
  }

  // ---- ベース ----
  let bPrev = 41;
  const bRoot = (pc: number) => {
    let best = 31;
    for (let n = 31; n <= 47; n++) if (pcOf(n) === pc && Math.abs(n - bPrev) < Math.abs(best - bPrev)) best = n;
    return best;
  };
  const bFifth = (root: number, c: Chord) => {
    const f = root + Q[c.q].f;
    return f > 47 ? f - 12 : f;
  };
  for (const bar of bars) {
    if ((bar.sec === 'intro' && bar.i < 4) || (bar.sec === 'break' && bar.i < 2) || (bar.sec === 'tag' && bar.i >= 6))
      continue;
    const loud = bar.sec === 'break' || bar.sec === 'intro' ? 0.85 : bar.sec === 'tag' && bar.i >= 4 ? 0.85 : 1,
      next = bars[bars.indexOf(bar) + 1],
      approachP = bar.sec === 'solo' ? 0.6 : 0.4;
    const c0 = bar.ch[0],
      r0 = bRoot(c0.r);
    bPrev = r0;
    bs.note(bar.b, 1.4, r0, 90 * loud);
    bs.note(bar.b + 1.5, 0.45, bFifth(r0, c0), 72 * loud);
    let last = bar.ch[bar.ch.length - 1],
      rl = r0;
    if (bar.ch.length > 1) {
      last = bar.ch[1];
      rl = bRoot(last.r);
      bPrev = rl;
      bs.note(bar.b + 2, 1.4, rl, 86 * loud);
    } else bs.note(bar.b + 2, 1.4, bFifth(r0, c0), 80 * loud);
    let pick = bFifth(rl, last);
    if (next && rnd() < approachP) {
      const t = bRoot(next.ch[0].r);
      pick = t + (rnd() < 0.5 ? 1 : -1);
    }
    bs.note(bar.b + 3.5, 0.45, pick, 70 * loud);
  }
  bs.note(tagB + 24, 7.5, 32, 84, { jitter: 0 });

  // ---- フルート ----
  const flute = (ns: Nt[], base: number) => {
    for (const x of ns) {
      const off = Math.abs((x.b % 1) - 0.5) < 1e-6,
        v = base + (x.d >= 2 ? 4 : 0) + (off ? -4 : 0) + (x.d <= 0.5 ? -4 : 0);
      fl.note(x.b, x.d * 0.96, x.n, v);
      if (x.d >= 2.5) {
        fl.ramp(11, x.b, x.b + x.d * 0.6, 112, 127, 0.25);
        fl.ramp(11, x.b + x.d * 0.6, x.b + x.d - 0.1, 127, 118, 0.25);
      }
    }
  };
  fl.cc(0, 11, 120);
  const head1 = melody(MEL, at.head1, 0),
    head2 = melody(MEL, at.head2, 3),
    tagMel = melody(TAG_FL, tagB, 0);
  flute(head1, 100);
  flute(melody(INTER_FL, at.inter, 0), 94);
  flute(head2, 104);
  flute(tagMel, 96);
  // 終わりの音
  {
    const b = tagB + 24;
    fl.note(b + 0.5, 0.5, nn('Eb5'), 78);
    fl.note(b + 1, 0.5, nn('F5'), 80);
    fl.note(b + 1.5, 0.5, nn('Bb5'), 84);
    fl.note(b + 2, 5.5, nn('C6'), 88);
    fl.ramp(11, b + 2, b + 4, 118, 127, 0.25);
    fl.ramp(11, b + 4, b + 7.5, 127, 60, 0.25);
  }

  // ---- ビブラフォン ----
  // 長い音の間に下で応える 3 音
  const answer = (ns: Nt[]) => {
    for (const x of ns) {
      if (x.d < 2.5) continue;
      const c = chordAt(x.b + 1),
        ts = tones(c),
        cand: number[] = [];
      for (let n = x.n - 3; n >= 62 && cand.length < 3; n--) if (ts.includes(pcOf(n))) cand.push(n);
      if (cand.length < 3) continue;
      vb.note(x.b + 1, 0.45, cand[0], 64);
      vb.note(x.b + 1.5, 0.45, cand[1], 58);
      vb.note(x.b + 2, 1, cand[2], 66);
    }
  };
  answer(head2);
  answer(tagMel);
  // 間奏から独奏へ入る上り
  {
    const b = at.inter + 12 + 2;
    ['Bb4', 'Db5', 'E5', 'G5'].forEach((p, k) => {
      vb.note(b + k * 0.5, 0.45, nn(p), 66 + k * 5);
    });
  }
  // 独奏（Ab）。2 小節ずつのリズムの型に、和音の音と音階で音を当てる
  const TPL: [number, number][][] = [
    [
      [0.5, 0.5],
      [1, 0.5],
      [1.5, 1],
      [2.5, 0.5],
      [3, 1],
      [4.5, 0.5],
      [5, 0.5],
      [5.5, 2],
    ],
    [
      [0, 0.5],
      [0.5, 0.5],
      [1, 0.5],
      [1.5, 0.5],
      [2, 0.5],
      [2.5, 1],
      [3.5, 0.5],
      [4, 0.5],
      [4.5, 0.5],
      [5, 0.5],
      [5.5, 0.5],
      [6, 1.5],
    ],
    [
      [1, 1.5],
      [2.5, 0.5],
      [3, 0.5],
      [3.5, 1.5],
      [5, 0.5],
      [5.5, 0.5],
      [6, 0.5],
      [6.5, 1.5],
    ],
    [
      [0, 1 / 3],
      [1 / 3, 1 / 3],
      [2 / 3, 1 / 3],
      [1, 0.5],
      [1.5, 1.5],
      [3, 0.5],
      [3.5, 0.5],
      [4, 2.5],
      [6.5, 0.5],
      [7, 0.5],
      [7.5, 0.5],
    ],
    [
      [0.5, 2],
      [2.5, 0.5],
      [3, 1],
      [4, 3],
    ],
    [
      [0, 0.5],
      [0.5, 0.5],
      [1, 0.5],
      [1.5, 0.5],
      [2, 0.5],
      [2.5, 0.5],
      [3, 0.5],
      [3.5, 0.5],
      [4, 0.5],
      [4.5, 0.5],
      [5, 1],
      [6, 2],
    ],
  ];
  {
    const sb = at.solo;
    for (const x of melody(['r/1 Eb5/.5 G5/.5 Bb5/1.5 G5/.5', 'C6/3 r/.5 Bb5/.5'], sb, 0))
      vb.note(x.b, x.d * 0.95, x.n, x.d >= 1 ? 86 : 78);
    const seq = [0, 2, 4, 1, 3, 0, 5, 2, 1, 3, 4];
    let cur = nn('Bb5'),
      dir = -1;
    seq.forEach((ti, p) => {
      const pb = sb + (p + 1) * 8,
        tpl = TPL[ti],
        hi = p >= 7 ? 89 : 86,
        lo = p >= 7 ? 70 : 67;
      dir = rnd() < 0.5 ? 1 : -1;
      tpl.forEach(([t, d], k) => {
        if (k === Math.floor(tpl.length / 2)) dir = -dir;
        if (rnd() < 0.12) dir = -dir;
        const b = pb + t,
          c = chordAt(b),
          strong = d >= 1 || Math.abs(t % 2) < 1e-9;
        let n = cur;
        if (strong) {
          const ts = tones(c);
          let bc = Number.POSITIVE_INFINITY;
          for (let m = lo; m <= hi; m++) {
            if (!ts.includes(pcOf(m)) || m === cur) continue;
            const cost = Math.abs(m - (cur + dir * 3)) + rnd() * 1.5;
            if (cost < bc) {
              bc = cost;
              n = m;
            }
          }
        } else {
          const sc = scale(c),
            steps: number[] = [];
          for (let m = cur + dir; m >= lo && m <= hi && steps.length < 2; m += dir)
            if (sc.includes(pcOf(m))) steps.push(m);
          if (steps.length === 0) {
            dir = -dir;
            for (let m = cur + dir; m >= lo && m <= hi && steps.length < 2; m += dir)
              if (sc.includes(pcOf(m))) steps.push(m);
          }
          n = steps[rnd() < 0.25 && steps.length > 1 ? 1 : 0] ?? cur;
        }
        cur = n;
        if (cur >= hi - 2) dir = -1;
        if (cur <= lo + 2) dir = 1;
        const off = Math.abs((t % 1) - 0.5) < 1e-6,
          v = 76 + (strong ? 8 : 0) + (off ? 4 : 0) + (cur - 77) * 0.4 + (p >= 7 ? 4 : 0);
        vb.note(b, d * 0.92, n, v);
      });
    });
  }
  // 最後の和音
  {
    const b = tagB + 24;
    [nn('Ab4'), nn('C5'), nn('Eb5'), nn('F5'), nn('Bb5')].forEach((n, j) => {
      vb.note(b + 0.03 * j, 6, n, 60);
    });
  }

  // ---- エレクトリックピアノ（長めの和音を、時々 8 分前から） ----
  const epOn = (bar: Bar) =>
    (bar.sec === 'head1' && bar.i >= 16) || (bar.sec === 'solo' && bar.i >= 16) || bar.sec === 'break';
  for (const bar of bars) {
    if (!epOn(bar)) continue;
    bar.ch.forEach((_, h) => {
      const len = bar.ch.length > 1 ? 2 : 4,
        b0 = bar.b + h * 2,
        early = (h > 0 || epOn(bars[bars.indexOf(bar) - 1])) && rnd() < 0.5 ? 0.5 : 0;
      ep.chord(b0 - early, len + early - 0.3, bar.ev[h], bar.sec === 'break' ? 54 : 58);
    });
  }

  // ---- ストリングス（後半の主題と終わり） ----
  for (const bar of bars) {
    if (bar.sec !== 'head2' && bar.sec !== 'tag') continue;
    if (bar.sec === 'tag' && bar.i >= 6) continue;
    bar.ch.forEach((_, h) => {
      const len = bar.ch.length > 1 ? 2 : 4;
      st.chord(bar.b + h * 2, len - 0.05, bar.sv[h], 56);
    });
  }
  st.cc(0, 11, 100);
  for (let p = 0; p < 4; p++) {
    const b = at.head2 + p * 32;
    st.ramp(11, b, b + 24, 92, 124, 1);
    st.ramp(11, b + 24, b + 31.5, 124, 104, 1);
  }
  {
    const b = tagB + 24;
    st.chord(b, 7.5, [nn('Ab3'), nn('Eb4'), nn('Bb4'), nn('C5'), nn('F5')], 58);
    st.ramp(11, tagB, b, 110, 118, 1);
    st.ramp(11, b + 1, b + 7.5, 118, 50, 0.25);
  }

  // ---- 打楽器 ----
  const clave = (bar: Bar, v: number, onlyFirst = false) => {
    for (const e of (bar.i % 2 ? [2, 5] : [0, 3, 6]).filter((e) => !onlyFirst || e < 4))
      dr.note(bar.b + e * 0.5, 0.2, 37, v + (e === 0 ? 4 : 0));
  };
  const shaker = (b: number, v: number) => {
    for (let k = 0; k < 8; k++) dr.note(b + k * 0.5, 0.2, 70, k % 2 ? v : v - 14);
  };
  const cabasa = (b: number, v: number) => {
    for (let k = 0; k < 16; k++) dr.note(b + k * 0.25, 0.1, 69, k % 4 === 2 ? v : k % 2 ? v - 18 : v - 8);
  };
  const hat = (b: number, v: number) => {
    for (let k = 0; k < 8; k++) dr.note(b + k * 0.5, 0.2, 42, k % 2 ? v - 12 : v);
  };
  const ride = (b: number, v: number) => {
    for (let k = 0; k < 8; k++) dr.note(b + k * 0.5, 0.3, 51, k % 2 ? v - 10 : v);
  };
  const pedal = (b: number, v: number) => {
    dr.note(b + 1, 0.2, 44, v);
    dr.note(b + 3, 0.2, 44, v);
  };
  const kick = (b: number, v: number) => {
    dr.note(b, 0.3, 36, v);
    dr.note(b + 1.5, 0.3, 36, v - 15);
    dr.note(b + 2, 0.3, 36, v - 5);
    dr.note(b + 3.5, 0.3, 36, v - 15);
  };
  const fill = (b: number, v: number) => {
    [47, 47, 45, 45, 43, 41].forEach((n, k) => {
      dr.note(b + 1 + k * 0.5, 0.3, n, v + k * 3);
    });
  };
  for (const bar of bars) {
    const b = bar.b,
      i = bar.i;
    switch (bar.sec) {
      case 'intro':
        if (i >= 4) {
          clave(bar, 68);
          shaker(b, 50);
          kick(b, 52);
        }
        break;
      case 'head1':
        clave(bar, 78);
        kick(b, 58);
        pedal(b, 42);
        if (i >= 16 && i < 24) cabasa(b, 52);
        else shaker(b, i >= 24 ? 58 : 55);
        break;
      case 'inter':
        kick(b, 54);
        if (i === 3) {
          clave(bar, 72, true);
          fill(b, 52);
        } else clave(bar, 72);
        break;
      case 'solo':
        if (i === 0) dr.note(b, 1, 49, 60);
        if (i === 16) dr.note(b, 1, 49, 56);
        clave(bar, i >= 16 ? 72 : 70);
        kick(b, i >= 16 ? 58 : 55);
        if (i < 16) hat(b, 52);
        else {
          ride(b, 56);
          pedal(b, 44);
        }
        if (i === 23) fill(b, 54);
        break;
      case 'break':
        if (i === 2) {
          clave(bar, 56);
          shaker(b, 40);
        }
        if (i === 3) {
          clave(bar, 60, true);
          shaker(b, 46);
          fill(b, 52);
        }
        break;
      case 'head2':
        if (i === 0 || i === 16 || i === 24) dr.note(b, 1, 49, i === 0 ? 64 : 58);
        kick(b, 62);
        if (i === 31) clave(bar, 80, true);
        else clave(bar, 80);
        if (i < 16) {
          cabasa(b, 56);
          pedal(b, 44);
        } else if (i < 24) {
          ride(b, 58);
          pedal(b, 44);
        } else {
          hat(b, 52);
          cabasa(b, 50);
        }
        if (i === 31) fill(b, 54);
        break;
      case 'tag':
        if (i < 4) {
          clave(bar, 70);
          shaker(b, 50);
          kick(b, 54);
        } else if (i < 6) {
          clave(bar, 62);
          kick(b, 48);
        } else if (i === 6) {
          dr.note(b, 1, 36, 50);
          dr.note(b, 2, 51, 54);
          dr.note(b + 0.03, 4, 81, 46);
        }
        break;
    }
  }

  return s.bytes();
}
