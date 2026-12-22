import { nn, type Part, Song, type SongMeta } from './lib';

export const meta: SongMeta = {
  id: 'ballad',
  name: 'ともしびの窓',
  genre: 'バラード',
  credit:
    'このページのために作った曲です（エレクトリックピアノ・オーボエ・フレットレスベース・ストリングス・スローストリングス・フルート・ソプラノサックス・ハープ・チェレスタ・打楽器）。',
};

/** 和音（r は調の主音からの半音、q は根音からの音程、d は長さ、b は低音が根音でないときの低音） */
interface Chd {
  r: number;
  q: readonly number[];
  d: number;
  b?: number;
}
const MAJ7 = [0, 4, 7, 11],
  ADD9 = [0, 2, 4, 7],
  M7 = [0, 3, 7, 10],
  DOM7 = [0, 4, 7, 10],
  SUS = [0, 5, 7, 10],
  M6 = [0, 3, 7, 9],
  MAJ = [0, 4, 7];
const c = (r: number, q: readonly number[], d = 4, b?: number): Chd => ({ r, q, d, b });

const INTRO = [c(0, ADD9), c(5, MAJ7), c(2, M7), c(7, SUS, 2), c(7, DOM7, 2)];
const VERSE = [
  c(0, MAJ7),
  c(7, ADD9, 4, 2),
  c(9, M7),
  c(4, M7, 4, 7),
  c(5, MAJ7),
  c(0, MAJ, 4, 4),
  c(2, M7),
  c(7, SUS, 2),
  c(7, DOM7, 2),
];
const CHORUS_HEAD = [
  c(5, MAJ7),
  c(7, ADD9),
  c(4, M7, 2),
  c(9, DOM7, 2),
  c(2, M7),
  c(5, MAJ7),
  c(5, M6),
  c(0, MAJ, 2, 7),
  c(7, SUS, 1),
  c(7, DOM7, 1),
];
const CHORUS1 = [...CHORUS_HEAD, c(0, ADD9)];
const CHORUS2 = [...CHORUS_HEAD, c(0, ADD9, 2), c(4, DOM7, 2)];
const CHORUS3 = [...CHORUS_HEAD, c(9, M7)];
const INTER = [c(9, M7), c(5, MAJ7), c(2, M7), c(4, DOM7), c(9, M7), c(8, MAJ7), c(10, ADD9), c(9, SUS)];
const TAG = [c(5, MAJ7), c(5, M6), c(4, M7, 2), c(9, M7, 2), c(2, M7, 2), c(7, SUS, 2)];
const OUTRO = [c(0, ADD9), c(5, MAJ7), c(4, M7, 2), c(9, M7, 2), c(5, M6), c(0, [0, 2, 4, 7, 11], 8)];

/** 区切り（拍） */
const S = { in: 0, v1: 16, c1: 48, v2: 80, c2: 112, br: 144, fc: 176, tag: 208, out: 224, end: 248 };
const EB = 3,
  F = 5;

interface At {
  b: number;
  c: Chd;
  k: number;
}
function lay(b0: number, cs: Chd[], k: number): At[] {
  let b = b0;
  return cs.map((x) => {
    const a = { b, c: x, k };
    b += x.d;
    return a;
  });
}
const ALL: At[] = [
  ...lay(S.in, INTRO, EB),
  ...lay(S.v1, VERSE, EB),
  ...lay(S.c1, CHORUS1, EB),
  ...lay(S.v2, VERSE, EB),
  ...lay(S.c2, CHORUS2, EB),
  ...lay(S.br, INTER, EB),
  ...lay(S.fc, CHORUS3, F),
  ...lay(S.tag, TAG, F),
  ...lay(S.out, OUTRO, F),
];
const span = (b0: number, b1: number) => ALL.filter((a) => a.b >= b0 && a.b < b1);
const pcs = (a: At) => a.c.q.map((x) => (a.k + a.c.r + x) % 12);
const bassPc = (a: At) => (a.k + (a.c.b ?? a.c.r)) % 12;
const inRange = (pc: number, lo: number, hi: number) => {
  const out: number[] = [];
  for (let n = lo; n <= hi; n++) if (n % 12 === pc) out.push(n);
  return out;
};
const near = (pc: number, to: number) => {
  let n = to - 6;
  while (n % 12 !== pc) n++;
  return n;
};

/** 前の和音から動きの少ない配置を選ぶ（lo〜hi に各音を 1 つずつ） */
function voice(ps: number[], lo: number, hi: number, prev: number[] | null, center: number): number[] {
  const opts = ps.map((p) => inRange(p, lo, hi)).filter((o) => o.length);
  let best: number[] = [],
    bc = Number.POSITIVE_INFINITY;
  const rec = (i: number, cur: number[]) => {
    if (i === opts.length) {
      const s = [...cur].sort((x, y) => x - y);
      const mean = s.reduce((x, y) => x + y, 0) / s.length;
      let cost = Math.abs(mean - center) * 0.6;
      if (s[s.length - 1] - s[0] > 16) cost += 30;
      for (let k = 1; k < s.length; k++) if (s[k] - s[k - 1] < 2) cost += 8;
      if (prev) {
        if (prev.length === s.length) for (let k = 0; k < s.length; k++) cost += Math.abs(s[k] - prev[k]);
        else cost += Math.abs(mean - prev.reduce((x, y) => x + y, 0) / prev.length) * s.length;
      }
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

/** 'G4:0.5 r:1 …' を順に鳴らす。'~' を付けた音は終わりへ向けて消える */
interface PhraseOpts {
  sh?: number;
  v: number;
  e?: number;
  leg?: number;
}
function phrase(p: Part, b0: number, src: string, o: PhraseOpts): number {
  let b = b0;
  for (const tok of src.trim().split(/\s+/)) {
    const [nm, ds] = tok.split(':'),
      fade = ds.endsWith('~'),
      d = Number(ds.replace('~', ''));
    if (nm !== 'r') {
      const pos = (b - b0) % 4,
        onBeat = Math.abs(pos - Math.round(pos)) < 1e-6,
        acc = Math.abs(pos) < 1e-6 ? 6 : Math.abs(pos - 2) < 1e-6 ? 3 : onBeat ? 0 : -4,
        v = o.v + acc + Math.min(6, d * 2);
      p.note(b, d * (o.leg ?? 0.97), nn(nm) + (o.sh ?? 0), v);
      if (o.e !== undefined) {
        const e = o.e;
        if (fade) {
          p.cc(b - 0.02, 11, e - 8);
          p.ramp(11, b + 0.1, b + d * 0.3, e - 8, e + 6);
          p.ramp(11, b + d * 0.3 + 0.125, b + d - 0.05, e + 6, 22);
        } else if (d >= 1.5) {
          p.cc(b - 0.02, 11, e - 10);
          p.ramp(11, b + 0.1, b + d * 0.55, e - 10, e + 8);
          p.ramp(11, b + d * 0.55 + 0.125, b + d - 0.1, e + 8, e - 6);
        } else p.cc(b - 0.02, 11, e);
      }
    }
    b += d;
  }
  return b;
}

/** CC11 の山（lo → hi → end） */
function arc(p: Part, b0: number, b1: number, lo: number, hi: number, end = lo) {
  const m = b0 + (b1 - b0) * 0.6;
  p.ramp(11, b0, m, lo, hi, 0.25);
  p.ramp(11, m + 0.25, b1, hi, end, 0.25);
}

/* 旋律（変ホ長調で書き、sh で移す） */
const MEL_INTRO = 'r:2 Bb5:1 G5:1 G5:2 Eb5:1 C5:1 F5:1.5 Eb5:0.5 C5:2 Eb5:2 D5:2';
const MEL_V1 = [
  'r:1 G4:0.5 Ab4:0.5 Bb4:1.5 G4:0.5',
  'F4:1 Eb4:0.5 D4:0.5 F4:2',
  'r:1 Eb4:0.5 F4:0.5 G4:1.5 Bb4:0.5',
  'D5:1.5 C5:0.5 Bb4:2',
  'r:0.5 C5:0.5 C5:0.5 Bb4:0.5 Ab4:1 G4:1',
  'Bb4:1.5 G4:0.5 Eb4:2',
  'r:0.5 F4:0.5 G4:0.5 Ab4:0.5 C5:1 Bb4:0.5 Ab4:0.5',
  'G4:1 F4:3',
].join(' ');
const MEL_V2 = [
  'r:0.5 Eb4:0.5 G4:0.5 Ab4:0.5 Bb4:1.5 G4:0.5',
  'F4:1 Eb4:0.5 D4:0.5 F4:1 Bb4:1',
  'r:0.5 Eb4:0.5 F4:0.5 G4:0.5 Bb4:1.5 C5:0.5',
  'D5:1.5 F5:0.5 D5:0.5 C5:0.5 Bb4:1',
  'r:0.5 C5:0.5 Eb5:0.5 Eb5:0.5 C5:1 G4:0.5 Ab4:0.5',
  'Bb4:1.5 G4:0.5 Eb4:1 G4:1',
  'Ab4:0.5 G4:0.5 F4:0.5 Ab4:0.5 C5:1 Eb5:1',
  'Bb4:1 Ab4:0.5 F4:0.5 D4:2',
].join(' ');
const MEL_CH = [
  'C5:0.5 Eb5:1.5 Eb5:0.5 F5:0.5 Eb5:0.5 C5:0.5',
  'D5:1.5 C5:0.5 Bb4:2',
  'Bb4:0.5 D5:0.5 G5:1.5 F5:0.5 E5:1',
  'F5:1.5 Eb5:0.5 C5:1 Ab4:1',
  'r:0.5 Ab4:0.5 C5:0.5 Eb5:0.5 G5:1.5 F5:0.5',
  'Eb5:1.5 F5:0.5 Ab5:1 F5:1',
  'G5:1.5 Eb5:0.5 F5:1 D5:1',
].join(' ');
const MEL_SOLO = [
  'r:1 G4:0.5 Bb4:0.5 C5:1.5 D5:0.5',
  'Eb5:1 C5:0.5 Bb4:0.5 C5:2',
  'r:0.5 Ab4:0.5 C5:0.5 Eb5:0.5 F5:1.5 Eb5:0.5',
  'D5:1 F5:0.5 D5:0.5 B4:2',
  'C5:0.5 Eb5:0.5 G5:1.5 F5:0.5 Eb5:0.5 D5:0.5',
  'Eb5:1 Gb5:1 Bb5:1.5 Ab5:0.5',
  'Ab5:1.5 F5:0.5 Eb5:1 Db5:1',
  'C5:2',
].join(' ');
const MEL_TAG = 'r:0.5 Ab4:0.5 C5:0.5 Eb5:0.5 G5:2 F5:1 Eb5:1 Ab5:2 G5:1 D5:1 Eb5:1 C5:1 Ab4:1 C5:1 Eb5:6~';
/** 対旋律（ストリングス）。最後のサビは 1 オクターブ上でも重ねるので、旋律のすぐ上で半音にならない音を選ぶ */
const CNTR = 'Ab4:2 G4:2 F4:4 D4:2 C4:2 F4:2 Ab4:2 Ab4:2 C5:2 Cb5:4 Bb4:2 Ab4:2 G4:4';
const STR_V2 = 'G4:4 F4:4 Eb4:4 D4:4 C4:4 Bb3:4 Ab3:2 C4:2 Eb4:2 D4:2';
const STR_BR = 'Eb4:4 Eb4:4 C4:4 B3:2 D4:2 Eb4:4 Eb4:2 Gb4:2 F4:4 F4:2';
const STR_TAG = 'C5:4 Cb5:4 Bb4:2 G4:2 Ab4:2 Ab4:2 G4:4~';
const CEL_BR =
  'r:2.5 G5:0.5 C6:0.5 D6:0.5 r:2 Bb5:0.5 C6:0.5 G5:1 r:6 F6:0.5 D6:0.5 B5:1 r:7 Eb6:0.5 Gb6:0.5 r:2 F6:0.5 Eb6:0.5 Ab5:1';
const CEL_OUT = 'r:2 Eb6:1 Cb6:1 Bb5:1 G5:1 Bb5:4';

export default function build(): Uint8Array {
  const s = new Song('Window Light', 70, { seed: 7 });
  s.jitter = 0.012;
  s.vj = 6;

  const ep = s.part('Electric Piano', 0, 4, 118, 54),
    ob = s.part('Oboe', 1, 68, 127, 66),
    bs = s.part('Fretless Bass', 2, 35, 120, 64),
    st = s.part('Strings', 3, 48, 115, 42),
    pad = s.part('Slow Strings', 4, 49, 82, 86),
    fl = s.part('Flute', 5, 73, 127, 72),
    sx = s.part('Soprano Sax', 6, 64, 120, 62),
    hp = s.part('Harp', 7, 46, 88, 96),
    ce = s.part('Celesta', 8, 8, 115, 34),
    dr = s.part('Drums', 9, 0, 127, 64);

  /* テンポ（間奏の終わりで溜め、最後のサビで少し前へ、終わりはリタルダンド） */
  s.tempoRamp(170, 175.5, 70, 61);
  s.tempo(S.fc, 72);
  s.tempoRamp(S.tag, S.tag + 14, 72, 68, 1);
  s.tempoRamp(S.out + 6, S.end - 2, 68, 44);

  /* エレクトリックピアノ */
  let prevV: number[] | null = null,
    prevL = 46;
  const pedal = (b: number) => {
    if (b > 0) ep.cc(b - 0.04, 64, 0);
    ep.cc(b + 0.06, 64, 127);
  };
  const epVoices = (a: At, lo: number, hi: number, center: number) => {
    const v = voice(pcs(a), lo, hi, prevV, center);
    prevV = v;
    const L = near(bassPc(a), prevL);
    prevL = L < 40 ? L + 12 : L > 53 ? L - 12 : L;
    return { v, L: prevL };
  };
  const arp = (b0: number, b1: number, pat: number[], vel: number, lo = 53, hi = 70) => {
    for (const a of span(b0, b1)) {
      pedal(a.b);
      const { v, L } = epVoices(a, lo, hi, (lo + hi) / 2),
        ns = [L, ...v];
      for (let k = 0; k < a.c.d * 2; k++) {
        const t = k * 0.5,
          n = ns[Math.min(pat[k % pat.length], ns.length - 1)],
          acc = k === 0 ? 10 : t % 2 === 0 ? 3 : t % 1 === 0 ? 0 : -5;
        ep.note(a.b + t, 1.2, n, vel + acc);
      }
    }
  };
  const block = (b0: number, b1: number, vel: number, lo = 55, hi = 72) => {
    for (const a of span(b0, b1)) {
      pedal(a.b);
      const { v, L } = epVoices(a, lo, hi, (lo + hi) / 2),
        up = v.slice(1);
      ep.note(a.b, a.c.d, L, vel + 6);
      if (a.c.d >= 2) ep.note(a.b + 1, 1, L + 12, vel - 10);
      ep.chord(a.b, Math.min(a.c.d, 2), v, vel + 2);
      if (a.c.d >= 4) {
        ep.chord(a.b + 1.5, 1, up.slice(1), vel - 8);
        ep.chord(a.b + 3, 1, up.slice(1), vel - 4);
      } else if (a.c.d >= 2) ep.chord(a.b + 1.5, 0.5, up.slice(1), vel - 8);
    }
  };
  const A = [0, 1, 2, 3, 4, 3, 2, 1],
    B = [0, 2, 3, 4, 1, 3, 4, 2];
  arp(S.in, S.v1, A, 40);
  phrase(ep, S.in, MEL_INTRO, { v: 62 });
  arp(S.v1, S.c1, A, 42);
  block(S.c1, S.v2, 48);
  arp(S.v2, S.c2, B, 46);
  block(S.c2, S.br, 52);
  arp(S.br, 172, A, 48);
  pedal(172);
  {
    const a = span(172, 176)[0],
      { v, L } = epVoices(a, 55, 72, 63);
    ep.note(172, 2, L, 60);
    ep.chord(172, 2, v, 56);
  }
  block(S.fc, S.tag, 60);
  arp(S.tag, S.out, A, 48);
  arp(S.out, 240, A, 38);
  phrase(ep, S.out, MEL_INTRO.split(' ').slice(0, 9).join(' '), { v: 56, sh: 2 });
  /* 最後の和音（ヘ長調の I maj9）をゆっくり分散させて伸ばす */
  pedal(240);
  [41, 48, 57, 64, 67, 69, 72, 76].forEach((n, i) => {
    ep.note(240 + i * 0.3, 8 - i * 0.3, n, 50 - i * 2);
  });
  ep.cc(S.end, 64, 0);

  /* 旋律：オーボエ（1 番）→ フルート（2 番）→ サックス（間奏・最後のサビ） */
  phrase(ob, S.v1, MEL_V1, { v: 96, e: 112 });
  phrase(ob, S.c1, `${MEL_CH} Eb5:3`, { v: 104, e: 118 });
  phrase(fl, S.v2, MEL_V2, { v: 100, e: 112, sh: 12 });
  phrase(fl, S.c2, `${MEL_CH} Eb5:2 D5:2`, { v: 108, e: 120 });
  phrase(ob, S.c2 + 16, 'r:0.5 F4:0.5 Ab4:0.5 C5:0.5 Eb5:1.5 C5:0.5 Ab4:2 Eb4:2 G4:1.5 Bb4:0.5 Bb4:1 Ab4:1 G4:2 F4:2', {
    v: 68,
    e: 84,
  });
  phrase(sx, S.br, MEL_SOLO, { v: 102, e: 116 });
  phrase(sx, S.fc, `${MEL_CH} Eb5:3`, { v: 108, e: 124, sh: 2 });
  phrase(ob, S.fc, `${MEL_CH} Eb5:3`, { v: 66, e: 90, sh: -10 });
  phrase(sx, S.tag, MEL_TAG, { v: 102, e: 120, sh: 2 });

  /* ベース */
  let prevB = 39;
  const bnote = (a: At) => {
    const n = near(bassPc(a), prevB);
    prevB = n < 35 ? n + 12 : n > 48 ? n - 12 : n;
    return prevB;
  };
  const slide = (b: number) => {
    bs.bend(b - 0.03, -0.5);
    for (let i = 1; i <= 5; i++) bs.bend(b + i * 0.05, -0.5 + i * 0.1);
  };
  const bassWhole = (b0: number, b1: number, vel: number) => {
    for (const a of span(b0, b1)) bs.note(a.b, a.c.d - 0.08, bnote(a), vel);
  };
  const bassBallad = (b0: number, b1: number, vel: number, busy = false) => {
    const list = span(b0, b1);
    list.forEach((a, i) => {
      const n = bnote(a),
        nx = list[i + 1] ?? ALL[ALL.indexOf(a) + 1],
        n2 = nx ? near(bassPc(nx), n) : n,
        fifth = a.c.b === undefined ? near((a.k + a.c.r + 7) % 12, n + 4) : near((a.k + a.c.r) % 12, n + 3),
        appr = Math.abs(n2 - n) <= 2 ? n : n2 + (n2 > n ? -1 : 1);
      if ((a.b - b0) % 8 === 0 && a.c.d >= 4) slide(a.b);
      if (a.c.d >= 4) {
        bs.note(a.b, 1.45, n, vel + 6);
        bs.note(a.b + 1.5, 0.45, busy ? n + 12 : n, vel - 8);
        bs.note(a.b + 2, 1.45, fifth, vel);
        bs.note(a.b + 3.5, 0.45, appr, vel - 6);
      } else if (a.c.d >= 2) {
        bs.note(a.b, 1.45, n, vel + 4);
        bs.note(a.b + 1.5, 0.45, busy ? fifth : appr, vel - 6);
      } else bs.note(a.b, a.c.d - 0.05, n, vel);
    });
  };
  bassWhole(S.v1 + 16, S.c1, 70);
  bassBallad(S.c1, S.v2, 74);
  bassBallad(S.v2, S.c2, 76);
  bassBallad(S.c2, S.br, 80, true);
  bassBallad(S.br, 172, 80);
  bs.note(172, 1.9, 36, 86);
  bassBallad(S.fc, S.tag, 90, true);
  bassWhole(S.tag, S.out, 80);
  bassWhole(S.out, 240, 66);
  bs.note(240, 7.6, 41, 62);

  /* スローストリングス（和音の面） */
  let prevP: number[] | null = null;
  /** 続く和音に同じ音があれば弾き直さずに伸ばす */
  const padOn = (b0: number, b1: number, vel: number, lo = 53, hi = 70) => {
    let held = new Map<number, number>();
    for (const a of span(b0, b1)) {
      const v = voice(pcs(a), lo, hi, prevP, (lo + hi) / 2),
        next = new Map<number, number>();
      prevP = v;
      for (const [n, b] of held) if (!v.includes(n)) pad.note(b, a.b - b - 0.05, n, vel);
      for (const n of v) next.set(n, held.get(n) ?? a.b);
      held = next;
    }
    for (const [n, b] of held) pad.note(b, b1 - b - 0.05, n, vel);
  };
  padOn(S.c1, S.v2, 58);
  arc(pad, S.c1, S.c1 + 16, 30, 92, 78);
  arc(pad, S.c1 + 16, S.v2, 78, 100, 60);
  padOn(S.v2, S.c2, 56, 50, 67);
  arc(pad, S.v2, S.v2 + 16, 60, 85, 70);
  arc(pad, S.v2 + 16, S.c2, 70, 95, 85);
  padOn(S.c2, S.br, 62);
  arc(pad, S.c2, S.c2 + 16, 85, 105, 90);
  arc(pad, S.c2 + 16, S.br, 90, 110, 75);
  padOn(S.br, 174, 62);
  arc(pad, S.br, S.br + 16, 70, 90, 85);
  pad.ramp(11, S.br + 16, 174, 85, 120, 0.25);
  padOn(S.fc, S.tag, 70);
  pad.cc(S.fc - 0.02, 11, 112);
  arc(pad, S.fc, S.fc + 16, 105, 124, 110);
  arc(pad, S.fc + 16, S.tag, 110, 127, 105);
  padOn(S.tag, S.out + 8, 62);
  pad.ramp(11, S.tag, S.out + 8, 105, 50, 0.25);
  padOn(S.out + 16, S.end, 50);
  pad.cc(S.out + 16 - 0.02, 11, 30);
  arc(pad, S.out + 16, S.end, 30, 70, 0);

  /* ストリングス（対旋律） */
  phrase(st, S.v2, STR_V2, { v: 56, leg: 1, e: 80 });
  phrase(st, S.c2, `${CNTR}`, { v: 62, leg: 1, e: 92 });
  phrase(st, S.br, STR_BR, { v: 64, leg: 1, e: 96 });
  phrase(st, S.fc, CNTR, { v: 72, leg: 1, e: 88, sh: 2 });
  phrase(st, S.fc, CNTR, { v: 60, leg: 1, sh: 14 });
  phrase(st, S.tag, STR_TAG, { v: 64, leg: 1, e: 100, sh: 2 });

  /* ハープ */
  const harpRun = (b: number, a: At, lo: number, hi: number, step: number, vel: number, down = false) => {
    const ns: number[] = [];
    for (let n = lo; n <= hi; n++) if (pcs(a).includes(n % 12)) ns.push(n);
    if (down) ns.reverse();
    ns.forEach((n, i) => {
      hp.note(b + i * step, 0.8, n, vel + (down ? -i : i));
    });
  };
  const at = (b: number) => span(b, b + 0.01)[0] ?? ALL.filter((a) => a.b <= b).at(-1);
  harpRun(S.v2 + 14, at(S.v2 + 12) as At, 62, 82, 0.25, 50);
  harpRun(S.v2 + 30, at(S.v2 + 30) as At, 58, 86, 0.2, 52);
  for (const b of [S.c2, S.c2 + 16]) harpRun(b, at(b) as At, 55, 74, 0.1, 60);
  harpRun(S.c2 + 30, at(S.c2 + 30) as At, 67, 91, 0.25, 58, true);
  for (let b = S.br + 16; b < 172; b += 4) {
    const a = at(b) as At;
    harpRun(b + 2, a, 67, 84, 0.25, 48);
  }
  /* 転調へのグリッサンド */
  {
    const g = [0, 2, 5, 7, 10],
      ns: number[] = [];
    for (let n = 65; n <= 86; n++) if (g.includes(n % 12)) ns.push(n);
    ns.forEach((n, i) => {
      hp.note(174.6 + i * 0.12, 0.4, n, 50 + i * 3);
    });
  }
  for (const b of [S.fc, S.fc + 8, S.fc + 16, S.fc + 24]) harpRun(b, at(b) as At, 60, 79, 0.1, 66);
  harpRun(S.tag + 12, at(S.tag + 14) as At, 65, 89, 0.25, 50, true);
  harpRun(240.15, at(240) as At, 65, 89, 0.3, 44);

  /* チェレスタ */
  phrase(ce, S.br, CEL_BR, { v: 58 });
  phrase(ce, S.out + 12, CEL_OUT, { v: 52, sh: 2 });

  /* 打楽器（2 番のサビから。ブラシの代わりにサイドスティックと小さなハイハット） */
  const d = (b: number, n: number, v: number) => dr.note(b, 0.25, n, v, { jitter: 0.008 });
  const softBar = (b: number, k: number, hh = 42, sn = 37) => {
    d(b, 36, 46 * k);
    d(b + 2.5, 36, 34 * k);
    d(b + 1, sn, 42 * k);
    d(b + 3, sn, 46 * k);
    for (let t = 0; t < 4; t += 0.5) d(b + t, hh, (t % 1 === 0 ? 32 : 22) * k);
  };
  for (let b = S.c2; b < S.br; b += 4) softBar(b, b < S.c2 + 16 ? 0.95 : 1.05);
  [48, 48, 45, 45].forEach((n, i) => {
    d(S.br - 1 + i * 0.25, n, 40 + i * 6);
  });
  d(S.br, 49, 52);
  d(S.br, 36, 50);
  for (let b = S.br; b < S.br + 16; b += 4) softBar(b, 1.1, 51);
  for (let b = S.br + 16; b < 168; b += 4) {
    d(b, 36, 60);
    d(b + 2.5, 36, 46);
    d(b + 1, 38, 52 + (b - S.br - 16) * 1.5);
    d(b + 3, 38, 56 + (b - S.br - 16) * 1.5);
    for (let t = 0; t < 4; t += 0.5) d(b + t, 51, t % 1 === 0 ? 46 : 34);
  }
  /* 間奏 7 小節目：タムで盛り上げる */
  d(168, 36, 66);
  d(168, 49, 60);
  d(169, 38, 62);
  for (let i = 0; i < 8; i++) d(170 + i * 0.25, [50, 50, 48, 48, 47, 47, 45, 45][i], 50 + i * 4);
  /* ブレイク：頭で止め、シンバルの膨らみとタムで転調へ */
  d(172, 49, 72);
  d(172, 36, 72);
  for (let i = 0; i < 6; i++) d(174.5 + i * 0.25, 51, 24 + i * 11);
  [50, 48, 47, 45].forEach((n, i) => {
    d(175 + i * 0.25, n, 70 + i * 6);
  });
  /* 最後のサビ */
  for (let b = S.fc; b < S.tag; b += 4) {
    const bar = (b - S.fc) / 4,
      hh = bar < 4 ? 42 : 51;
    if (bar % 4 === 0) d(b, 49, bar === 0 ? 100 : 84);
    d(b, 36, 82);
    d(b + 2.5, 36, 66);
    if (bar % 2 === 1) d(b + 3.5, 36, 52);
    d(b + 1, 38, 74);
    d(b + 3, 38, 80);
    for (let t = 0; t < 4; t += 0.5) d(b + t, hh, t % 1 === 0 ? 54 : 40);
  }
  [38, 38, 38, 48, 47, 45].forEach((n, i) => {
    d(S.tag - 1.5 + i * 0.25, n, 60 + i * 5);
  });
  d(S.tag, 49, 80);
  for (let b = S.tag; b < S.out; b += 4) softBar(b, b < S.tag + 8 ? 1.1 : 0.85, 51);
  d(S.out, 49, 40);
  d(S.out, 36, 40);

  return s.bytes();
}
