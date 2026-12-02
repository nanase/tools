/**
 * ジャズ（スウィング）。変ロ長調、♩ = 176、AABA の 32 小節。
 * 前奏 8・ヘッド 32・テナーのソロ 32・ピアノのソロ 32（変ニ長調）・4 バース 16・ヘッドの再現 30・タグ 6・終わり 2
 * 8 分音符は 3 連の 2:1 より少し軽い跳ね（SW）で置く
 */
import { nn, type Part, Song, type SongMeta } from './lib';

export const meta: SongMeta = {
  id: 'jazz',
  name: '夜更けの階段',
  genre: 'ジャズ（スウィング）',
  credit: 'このページのために作った曲です（テナーサックス・トランペット・ピアノ・ウッドベース・ドラム）。',
};

const BPM = 176;
/** 裏の 8 分の位置（拍の中の割合） */
const SW = 0.63;
const sw = (t: number): number => {
  const i = Math.floor(t + 1e-9),
    f = t - i;
  return Math.abs(f - 0.5) < 1e-6 ? i + SW : t;
};

/* ---------- 和音 ---------- */
type Qual = 'maj9' | '6' | 'm9' | 'm7' | '13' | '7b9' | 'alt' | 'm7b5';
/** v: ルートなしの押さえ・ct: 和音の音・sc: 音階（ルートからの半音） */
const QS: Record<Qual, { v: number[]; ct: number[]; sc: number[] }> = {
  maj9: { v: [4, 7, 11, 14], ct: [0, 4, 7, 11, 14], sc: [0, 2, 4, 5, 7, 9, 11] },
  '6': { v: [4, 7, 9, 14], ct: [0, 4, 7, 9, 14], sc: [0, 2, 4, 5, 7, 9, 11] },
  m9: { v: [3, 7, 10, 14], ct: [0, 3, 7, 10, 14], sc: [0, 2, 3, 5, 7, 9, 10] },
  m7: { v: [3, 7, 10, 12], ct: [0, 3, 7, 10], sc: [0, 1, 3, 5, 7, 8, 10] },
  '13': { v: [4, 10, 14, 21], ct: [0, 4, 7, 10, 14, 21], sc: [0, 2, 4, 5, 7, 9, 10] },
  '7b9': { v: [4, 10, 13, 20], ct: [0, 4, 7, 10, 13], sc: [0, 1, 4, 5, 7, 8, 10] },
  alt: { v: [4, 10, 15, 20], ct: [0, 4, 10, 13, 15, 20], sc: [0, 1, 3, 4, 6, 8, 10] },
  m7b5: { v: [0, 3, 6, 10], ct: [0, 3, 6, 10], sc: [0, 1, 3, 5, 6, 8, 10] },
};
const ROOT: Record<string, number> = { C: 0, Db: 1, D: 2, Eb: 3, E: 4, F: 5, Gb: 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
const QNAME: Record<string, Qual> = {
  maj9: 'maj9',
  '69': '6',
  '6': '6',
  m9: 'm9',
  m7: 'm7',
  '13': '13',
  '7b9': '7b9',
  '7alt': 'alt',
  m7b5: 'm7b5',
};

interface Ch {
  b: number;
  d: number;
  r: number;
  q: Qual;
}
const chs: Ch[] = [];
/** 小節 bar から和音の列を置く（'Cm9 F13' は 2 拍ずつ、'Bb6 Cm9:1 F7alt:1' は拍数の指定） */
function lay(bar: number, bars: readonly string[], key = 0): void {
  bars.forEach((s, i) => {
    const toks = s.split(' '),
      fixed = toks.reduce((a, t) => a + (t.includes(':') ? Number(t.split(':')[1]) : 0), 0),
      free = toks.filter((t) => !t.includes(':')).length;
    let b = (bar + i) * 4;
    for (const t of toks) {
      const [sym, len] = t.split(':'),
        m = /^([A-G][b#]?)(.*)$/.exec(sym);
      if (!m) throw new Error(sym);
      const d = len ? Number(len) : (4 - fixed) / free;
      chs.push({ b, d, r: (ROOT[m[1]] + key + 12) % 12, q: QNAME[m[2]] });
      b += d;
    }
  });
}
function chordAt(b: number): Ch {
  let lo = 0;
  for (let i = 0; i < chs.length; i++) if (chs[i].b <= b + 1e-6) lo = i;
  return chs[lo];
}
const isCT = (p: number, c: Ch) => QS[c.q].ct.some((x) => (c.r + x) % 12 === ((p % 12) + 12) % 12);
const inSc = (p: number, c: Ch) => QS[c.q].sc.some((x) => (c.r + x) % 12 === ((p % 12) + 12) % 12);
function step(cur: number, dir: number, ok: (p: number) => boolean, max: number): number | null {
  for (let k = 1; k <= max; k++) if (ok(cur + dir * k)) return cur + dir * k;
  return null;
}
const nearest = (cur: number, ok: (p: number) => boolean): number => {
  for (let k = 0; k < 12; k++) {
    if (ok(cur - k)) return cur - k;
    if (ok(cur + k)) return cur + k;
  }
  return cur;
};

/* ---------- 形 ---------- */
const A = ['Bbmaj9', 'Cm9 F13', 'Dm7 G7b9', 'Cm9 F13', 'Fm9 Bb13', 'Ebmaj9 Ab13', 'Bbmaj9 G7b9', 'Cm9 F13'];
const B = ['Fm9 Bb13', 'Ebmaj9', 'Ebm9 Ab13', 'Dbmaj9', 'Am7b5 D7b9', 'Gm9 C13', 'Cm9', 'F7alt'];
const A3 = ['Bbmaj9', 'Cm9 F13', 'Dm7 G7b9', 'Cm9 F13', 'Ebmaj9', 'Ebm9 Ab13', 'Bbmaj9 G7b9', 'Cm9 F13'];
const CHORUS = [...A, ...A, ...B, ...A3];
const TURN = ['Bbmaj9 G7b9', 'Cm9 F13'];

const INTRO = 0,
  HEAD = 8,
  SAX = 40,
  PNO = 72,
  TRADE = 104,
  OUT = 120,
  TAG = 150,
  FIN = 156;
lay(INTRO, [...TURN, ...TURN, ...TURN, ...TURN]);
lay(HEAD, CHORUS);
lay(SAX, [...CHORUS.slice(0, 31), 'Ebm9 Ab13']);
lay(PNO, CHORUS, 3);
lay(TRADE, [...A, ...A], 3);
lay(OUT, [...A, ...A, ...B, ...A3.slice(0, 6)]);
lay(TAG, [...TURN, ...TURN, ...TURN]);
lay(FIN, ['Bb69', 'Bb69']);

/* ---------- 主題 ---------- */
type N = [number, number, string];
/** A の 8 小節（拍は小節の頭から、先取りは負の拍） */
const MEL_A: N[][] = [
  [
    [-1, 0.5, 'F4'],
    [-0.5, 0.5, 'G4'],
    [0, 0.5, 'A4'],
    [0.5, 0.5, 'C5'],
    [1, 1.5, 'D5'],
    [2.5, 0.5, 'C5'],
    [3, 0.5, 'Bb4'],
    [3.5, 1.5, 'Eb5'],
  ],
  [
    [1, 0.5, 'D5'],
    [1.5, 0.5, 'C5'],
    [2, 2, 'A4'],
  ],
  [
    [0, 0.5, 'F4'],
    [0.5, 0.5, 'A4'],
    [1, 1.5, 'C5'],
    [2.5, 0.5, 'B4'],
    [3, 0.5, 'Ab4'],
    [3.5, 1.5, 'D5'],
  ],
  [
    [1, 0.5, 'Eb5'],
    [1.5, 0.5, 'D5'],
    [2, 0.5, 'C5'],
    [2.5, 1.5, 'A4'],
  ],
  [
    [0, 0.5, 'F4'],
    [0.5, 0.5, 'Ab4'],
    [1, 0.5, 'C5'],
    [1.5, 0.5, 'Eb5'],
    [2, 1, 'D5'],
    [3, 1, 'C5'],
  ],
  [
    [0, 1.5, 'D5'],
    [1.5, 0.5, 'Bb4'],
    [2, 1, 'C5'],
    [3, 1, 'Eb5'],
  ],
  [
    [0, 1.5, 'D5'],
    [1.5, 0.5, 'C5'],
    [2, 0.5, 'B4'],
    [2.5, 0.5, 'Ab4'],
    [3, 0.5, 'F4'],
    [3.5, 0.5, 'D4'],
  ],
  [
    [0, 1, 'Eb4'],
    [1, 0.5, 'G4'],
    [1.5, 0.5, 'Bb4'],
    [2, 1, 'A4'],
  ],
];
/** A の 8 小節目でブリッジへ向かう形 */
const MEL_A8_TO_B: N[] = [
  [0, 1, 'Eb4'],
  [1, 0.5, 'G4'],
  [1.5, 0.5, 'Bb4'],
  [2, 2, 'C5'],
];
const MEL_B: N[][] = [
  [
    [0, 1.5, 'Ab4'],
    [1.5, 0.5, 'C5'],
    [2, 2, 'D5'],
  ],
  [
    [0, 3, 'D5'],
    [3, 0.5, 'C5'],
    [3.5, 0.5, 'Bb4'],
  ],
  [
    [0, 1.5, 'Gb4'],
    [1.5, 0.5, 'Bb4'],
    [2, 2, 'C5'],
  ],
  [
    [0, 3, 'C5'],
    [3, 0.5, 'Bb4'],
    [3.5, 0.5, 'Ab4'],
  ],
  [
    [0, 1, 'G4'],
    [1, 0.5, 'C5'],
    [1.5, 0.5, 'Eb5'],
    [2, 1, 'F#4'],
    [3, 0.5, 'Eb5'],
    [3.5, 0.5, 'D5'],
  ],
  [
    [0, 1.5, 'D5'],
    [1.5, 0.5, 'Bb4'],
    [2, 1, 'E5'],
    [3, 1, 'A4'],
  ],
  [
    [0, 1, 'Eb5'],
    [1, 0.5, 'D5'],
    [1.5, 0.5, 'C5'],
    [2, 0.5, 'Bb4'],
    [2.5, 0.5, 'G4'],
    [3, 1, 'C5'],
  ],
  [
    [0, 1, 'Db5'],
    [1, 1, 'A4'],
  ],
];
/** 最後の A の 5・6 小節目（山） */
const MEL_A3_56: N[][] = [
  [
    [0, 0.5, 'Bb4'],
    [0.5, 0.5, 'D5'],
    [1, 2.5, 'F5'],
    [3.5, 0.5, 'Eb5'],
  ],
  [
    [0, 1.5, 'Db5'],
    [1.5, 0.5, 'Bb4'],
    [2, 0.5, 'C5'],
    [2.5, 0.5, 'Eb5'],
    [3, 1, 'F5'],
  ],
];

/** 小節ごとの旋律を絶対の拍の列に（[拍, 長さ, ノート]） */
type M = [number, number, number];
function seq(bar: number, bars: N[][], shift = 0): M[] {
  const out: M[] = [];
  bars.forEach((ns, i) => {
    for (const [b, d, n] of ns) out.push([(bar + i) * 4 + b, d, nn(n) + shift]);
  });
  return out;
}
/** 32 小節のヘッド（toB: A2 の終わりをブリッジへ・last: 最後の A を何小節まで） */
function head(bar: number, lastBars = 8): M[] {
  const a2 = [...MEL_A.slice(0, 7), MEL_A8_TO_B];
  const a3 = [...MEL_A.slice(0, 4), ...MEL_A3_56, ...MEL_A.slice(6)].slice(0, lastBars);
  return [...seq(bar, MEL_A), ...seq(bar + 8, a2), ...seq(bar + 16, MEL_B), ...seq(bar + 24, a3)];
}

/* ---------- 曲 ---------- */
export default function build(): Uint8Array {
  const s = new Song('Late Stairway', BPM, { seed: 11 });
  s.jitter = 0.008;
  s.vj = 5;
  const R = s.rnd;
  const sax = s.part('Tenor Sax', 0, 66, 124, 54);
  const pno = s.part('Piano', 1, 0, 98, 78);
  const bass = s.part('Bass', 2, 32, 100, 60);
  const tpt = s.part('Trumpet', 3, 56, 106, 44);
  const dr = s.part('Drums', 9, 0, 108, 64);

  /* 旋律を鳴らす（スウィング・長い音はしゃくり上げ） */
  function play(p: Part, ms: M[], v: number, o: { scoop?: number; legato?: number; arc?: boolean } = {}): void {
    const lg = o.legato ?? 0.92;
    ms.forEach(([b, d, n], i) => {
      const on = sw(b),
        off = sw(b + d),
        frac = b - Math.floor(b + 1e-9),
        offbeat = Math.abs(frac - 0.5) < 1e-6,
        nextOn = i + 1 < ms.length ? sw(ms[i + 1][0]) : Infinity;
      let dur = Math.min(off - on, nextOn - on) * lg;
      if (d <= 0.5 && offbeat) dur *= 0.9;
      const vel = v + (offbeat ? 5 : 0) + (d >= 1.5 ? 4 : 0) + (n > 72 ? 3 : 0);
      p.note(on, dur, n, vel);
      if (o.scoop && d >= 1 && R() < o.scoop) {
        p.bend(on - 0.01, -0.18);
        p.bend(on + 0.05, -0.1);
        p.bend(on + 0.1, -0.04);
        p.bend(on + 0.16, 0);
      }
    });
  }

  /* ---------- ソロの部品 ---------- */
  interface Ln {
    lo: number;
    hi: number;
  }
  /** ビバップ風の 8 分の線。最後の音を返す */
  function line(
    out: M[],
    b0: number,
    beats: number,
    start: number,
    rg: Ln,
    o: { rest?: number; trip?: number; end?: number } = {},
  ): number {
    let cur = nearest(start, (p) => isCT(p, chordAt(b0)));
    let dir = R() < 0.5 ? 1 : -1;
    const n = beats * 2;
    for (let i = 0; i < n; i++) {
      const t = b0 + i * 0.5,
        c = chordAt(t),
        on = i % 2 === 0;
      if (cur > rg.hi - 3) dir = -1;
      else if (cur < rg.lo + 3) dir = 1;
      if (i === n - 1) {
        // 終わりは和音の音を長めに
        const last = step(cur, dir, (p) => isCT(p, c), 4) ?? nearest(cur, (p) => isCT(p, c));
        out.push([t, o.end ?? 1.5, last]);
        return last;
      }
      if (i > 0 && o.rest && R() < o.rest) continue;
      if (on && o.trip && i < n - 3 && R() < o.trip) {
        // 3 連のターン（上の音・元の音・半音下）
        const up = step(cur, 1, (p) => inSc(p, c), 2) ?? cur + 2;
        out.push([t, 1 / 3, up], [t + 1 / 3, 1 / 3, cur], [t + 2 / 3, 1 / 3, cur - 1]);
        i++;
        cur = cur - 1;
        dir = 1;
        continue;
      }
      if (on && i > 0 && i < n - 5 && R() < 0.12) {
        // 和音の音で駆け上がる
        let p = cur;
        for (let k = 0; k < 4 && i < n - 2; k++, i++) {
          const tt = b0 + i * 0.5;
          p = step(p, 1, (x) => isCT(x, chordAt(tt)), 6) ?? p + 3;
          out.push([tt, 0.5, p]);
        }
        i--;
        cur = p;
        dir = -1;
        continue;
      }
      if (on) {
        if (R() < 0.22) dir = -dir;
        cur = step(cur, dir, (p) => isCT(p, c), 4) ?? step(cur, -dir, (p) => isCT(p, c), 4) ?? cur;
      } else {
        const cn = chordAt(t + 0.5),
          tgt = step(cur, dir, (p) => isCT(p, cn), 5);
        if (tgt !== null && Math.abs(tgt - cur) === 2 && R() < 0.6) cur += dir;
        else cur = step(cur, dir, (p) => inSc(p, c), 2) ?? cur + dir;
      }
      out.push([t, 0.5, cur]);
    }
    return cur;
  }
  /** 主題の音形を和音に合わせて移す */
  function motif(out: M[], b0: number, src: N[], shift: number): void {
    for (const [b, d, n] of src) {
      const t = b0 + b,
        c = chordAt(t),
        p = nn(n) + shift,
        strong = Math.abs(b - Math.round(b)) < 1e-6 || d >= 1;
      out.push([t, d, strong ? nearest(p, (x) => isCT(x, c)) : nearest(p, (x) => inSc(x, c))]);
    }
  }
  /** 長い音（和音の 3 度か 9 度の近く） */
  function long(out: M[], b0: number, d: number, near: number): number {
    const c = chordAt(b0),
      p = nearest(near, (x) => isCT(x, c) && (x - c.r + 120) % 12 !== 0);
    out.push([b0, d, p]);
    return p;
  }
  /** 同じ音形を小節ごとに繰り返す（ブルースのリフ） */
  function riff(out: M[], bar: number, times: number, cell: N[], tail: N[]): void {
    for (let k = 0; k < times; k++)
      for (const [b, d, n] of k === times - 1 ? tail : cell) out.push([(bar + k) * 4 + b, d, nn(n)]);
  }
  /** 3 連で駆け上がり、音階で下りる */
  function trip(out: M[], b0: number, beats: number, start: number): number {
    let p = nearest(start, (x) => isCT(x, chordAt(b0)));
    const n = beats * 3;
    for (let i = 0; i < n; i++) {
      const t = b0 + i / 3,
        c = chordAt(t);
      out.push([t, 1 / 3, p]);
      p = i < n / 2 ? (step(p, 1, (x) => isCT(x, c), 6) ?? p + 3) : (step(p, -1, (x) => inSc(x, c), 2) ?? p - 1);
    }
    return p;
  }

  /* ---------- ピアノの伴奏 ---------- */
  let pv: number[] | null = null;
  function voicing(c: Ch, lo: number): number[] {
    const pcs = QS[c.q].v.map((x) => (c.r + x) % 12).sort((a, b) => a - b);
    let best: number[] = [],
      bc = Infinity;
    for (let k = 0; k < pcs.length; k++) {
      const ord = [...pcs.slice(k), ...pcs.slice(0, k)];
      for (let base = lo; base < lo + 12; base++) {
        if (base % 12 !== ord[0]) continue;
        const v = [base];
        for (let j = 1; j < ord.length; j++) {
          let x = v[j - 1] + 1;
          while (x % 12 !== ord[j]) x++;
          v.push(x);
        }
        let cost = Math.abs((v[0] + v[3]) / 2 - (lo + 9)) * 0.6;
        if (pv) cost += v.reduce((a, x, i) => a + Math.abs(x - (pv as number[])[i]), 0);
        if (v[1] - v[0] === 1) cost += 5;
        if (cost < bc) {
          bc = cost;
          best = v;
        }
      }
    }
    pv = best;
    return best;
  }
  const COMP: [number, number][][] = [
    [
      [0, 0.6],
      [1.5, 0.4],
    ],
    [
      [1.5, 0.4],
      [3, 0.7],
    ],
    [
      [1, 0.4],
      [2.5, 1.2],
    ],
    [
      [0, 1.2],
      [3.5, 0.4],
    ],
    [
      [0.5, 0.4],
      [2, 0.6],
    ],
    [
      [1.5, 1.6],
      [3.5, 0.4],
    ],
    [
      [0, 0.5],
      [2, 0.5],
      [3.5, 0.4],
    ],
    [[2.5, 1.2]],
  ];
  const COMP2: [number, number][][] = [
    [
      [0, 0.6],
      [2, 0.6],
    ],
    [
      [0, 0.6],
      [1.5, 0.4],
      [3, 0.6],
    ],
    [
      [-0.5, 0.9],
      [1.5, 0.6],
    ],
    [
      [0.5, 0.4],
      [2, 1],
    ],
    [
      [0, 0.4],
      [1.5, 1],
      [3.5, 0.4],
    ],
  ];
  /** bars 小節ぶん左手で和音を刻む */
  function comp(bar: number, bars: number, v: number, lo = 52, sparse = 0): void {
    for (let k = 0; k < bars; k++) {
      const b0 = (bar + k) * 4,
        split = chordAt(b0 + 2).b > b0 + 1e-6 && chordAt(b0 + 2).b < b0 + 3.9,
        pats = split ? COMP2 : COMP,
        pat = pats[Math.floor(R() * pats.length)];
      for (const [pos, d] of pat) {
        if (sparse && R() < sparse) continue;
        const t = b0 + pos,
          c = chordAt(t + (Math.abs(t - Math.floor(t) - 0.5) < 1e-6 ? 0.5 : 0)),
          vel = v + (pos % 1 ? 6 : 0) + (d > 1 ? 3 : 0);
        pno.chord(sw(t), d, voicing(c, lo), vel);
      }
    }
  }
  /** 右手の旋律に和音を足す（ブロック）か、1 オクターブ下を重ねる */
  function rh(ms: M[], v: number, mode: 'single' | 'block' | 'oct' = 'single'): void {
    play(pno, ms, v, { legato: 0.85 });
    if (mode === 'single') return;
    for (const [b, d, n] of ms) {
      const on = sw(b),
        dur = (sw(b + d) - on) * 0.8,
        c = chordAt(b);
      if (mode === 'oct') pno.note(on, dur, n - 12, v - 8);
      else {
        let x = n;
        for (let k = 0; k < 3; k++) {
          x = step(x, -1, (p) => isCT(p, c) && (p - c.r + 120) % 12 !== 0, 6) ?? x - 4;
          pno.note(on, dur, x, v - 14);
        }
      }
    }
  }

  /* ---------- ベース ---------- */
  let bp = nn('Bb1');
  const BLO = nn('E1'),
    BHI = nn('D3');
  const near = (pc: number, ref: number) => {
    let best = -99;
    for (let x = BLO; x <= BHI; x++) if (x % 12 === pc && Math.abs(x - ref) < Math.abs(best - ref)) best = x;
    return best;
  };
  const fold = (n: number) => {
    let x = n;
    while (x < BLO) x += 12;
    while (x > BHI) x -= 12;
    return x;
  };
  function bassNote(t: number, d: number, n: number, v: number): void {
    bass.note(sw(t), d, n, v);
    bp = n;
  }
  /** 4 分のウォーキング */
  function walk(bar: number, bars: number, v: number): void {
    const end = (bar + bars) * 4;
    for (const c of chs) {
      if (c.b < bar * 4 - 1e-6 || c.b >= end - 1e-6) continue;
      const nx = chordAt(c.b + c.d),
        q = QS[c.q],
        third = q.ct[1],
        fifth = q.ct.includes(7) ? 7 : 6,
        sev = q.ct.find((x) => x === 10 || x === 11) ?? 9;
      const root = near(c.r, bp);
      const nb = Math.round(c.d);
      const tgt = near(nx.r, root);
      const app = (cur: number): number => {
        const opts = [tgt + 1, tgt - 1, tgt + 7 > BHI ? tgt - 5 : tgt + 7, tgt - 1];
        let a = opts[Math.floor(R() * opts.length)];
        if (a === cur) a = tgt + 1;
        return Math.max(BLO, Math.min(BHI, a));
      };
      let ns: number[];
      if (nb >= 4) {
        const up = root < 42,
          r = R();
        if (up && r < 0.4) ns = [root, root + q.sc[1], root + third];
        else if (up && r < 0.75) ns = [root, root + third, root + fifth];
        else if (r < 0.85) ns = [root, root - 12 + sev, root - 12 + fifth];
        else ns = [root, root + fifth, root + 12 >= BHI ? root + third : root + 12];
        ns.push(0);
        ns[3] = app(ns[2]);
        for (let k = 4; k < nb; k++) ns.push(root + fifth);
      } else if (nb === 2) ns = [root, app(root)];
      else ns = [root];
      ns.forEach((n, k) => {
        const t = c.b + k,
          vel = v + (k % 2 === 0 ? 4 : 0);
        if (k > 0 && R() < 0.1) bass.note(sw(t - 0.5), 0.2, fold(n), vel - 25);
        bassNote(t, 0.95, fold(n), vel);
      });
    }
  }
  /** 2 ビート（2 分音符） */
  function two(bar: number, bars: number, v: number): void {
    for (let k = 0; k < bars; k++) {
      const b0 = (bar + k) * 4;
      for (const h of [0, 2]) {
        const c = chordAt(b0 + h),
          own = Math.abs(c.b - (b0 + h)) < 1e-6,
          n = own ? near(c.r, bp) : near((c.r + 7) % 12, bp);
        if (h === 2 && R() < 0.3) {
          bassNote(b0 + h, 1.4, n, v);
          const nx = chordAt(b0 + 4);
          bass.note(sw(b0 + 3.5), 0.4, near(nx.r, n) + (R() < 0.5 ? 1 : -1), v - 8);
        } else bassNote(b0 + h, 1.9, n, v + (h ? 0 : 5));
      }
    }
  }

  /* ---------- ドラム ---------- */
  const KICK = 36,
    SN = 38,
    HHP = 44,
    RIDE = 51,
    CRASH = 49,
    CAB = 69,
    T_HI = 50,
    T_MID = 47,
    T_LO = 43;
  const hit = (t: number, n: number, v: number, d = 0.2) => dr.note(t, d, n, v);
  type Sty = 'brush' | 'ride' | 'hot' | 'soft';
  function groove(bar: number, bars: number, sty: Sty, v = 80): void {
    for (let k = 0; k < bars; k++) {
      const b0 = (bar + k) * 4;
      for (let q = 0; q < 4; q++) {
        const t = b0 + q,
          back = q % 2 === 1;
        if (sty === 'brush') {
          hit(t, CAB, v - 30 + (back ? 6 : 0));
          hit(t + SW, CAB, v - 44);
          if (back) hit(t, SN, v - 38);
        } else {
          const rv = sty === 'soft' ? v - 22 : sty === 'hot' ? v + 6 : v;
          hit(t, RIDE, rv - (back ? 0 : 10));
          if (back) hit(t + SW, RIDE, rv - 22);
          if (back) hit(t, HHP, v - 22);
          if (sty !== 'soft') hit(t, KICK, 26 + (sty === 'hot' ? 6 : 0), 0.1);
        }
      }
      if (sty === 'ride' || sty === 'hot') {
        // スネアの合いの手
        const n = sty === 'hot' ? 3 : 1;
        for (let j = 0; j < n; j++) {
          if (R() < 0.35) continue;
          const pos = Math.floor(R() * 4) + (R() < 0.7 ? SW : 0);
          hit(b0 + pos, SN, 34 + Math.floor(R() * 20));
        }
        if (sty === 'hot' && R() < 0.25) hit(b0 + 3 + SW, KICK, 60);
      }
    }
  }
  /** 小節の終わりの拍から入るフィル（beats 拍ぶん） */
  function fill(endBeat: number, beats: number, v: number): void {
    const n = beats * 3,
      toms = [SN, SN, T_HI, T_HI, T_MID, T_MID, T_LO, T_LO, SN];
    for (let i = 0; i < n; i++) {
      const t = endBeat - beats + i / 3;
      if (i % 3 === 1 && R() < 0.3) continue;
      hit(t, toms[Math.floor((i * toms.length) / n)], v - (i % 3 ? 14 : 0));
    }
    hit(endBeat - 1 + SW, KICK, v - 10);
  }
  const crash = (t: number, v: number) => {
    hit(t, CRASH, v, 1);
    hit(t, KICK, v - 10, 0.1);
  };
  /** 4 小節のドラムソロ */
  function drumSolo(bar: number, v: number): void {
    const b0 = bar * 4;
    for (let q = 0; q < 16; q++) {
      const t = b0 + q,
        r = R();
      if (q % 2 === 1) hit(t, HHP, 50);
      if (q === 15) {
        fill(t + 1, 1, v + 6);
        continue;
      }
      if (r < 0.28) {
        hit(t, SN, v);
        hit(t + 1 / 3, SN, v - 22);
        hit(t + 2 / 3, SN, v - 12);
      } else if (r < 0.48) {
        hit(t, T_HI, v - 4);
        hit(t + 1 / 3, T_MID, v - 10);
        hit(t + 2 / 3, T_LO, v - 6);
      } else if (r < 0.62) {
        hit(t, SN, v + 4);
        hit(t + SW, KICK, v - 4);
      } else if (r < 0.72) {
        crash(t, v + 2);
      } else if (r < 0.85) {
        hit(t + SW, SN, v - 6);
      } else {
        hit(t, KICK, v - 6);
        hit(t, RIDE, v - 10);
      }
    }
  }

  /* ===== 前奏 ===== */
  comp(INTRO, 4, 58, 54, 0.15);
  rh(
    seq(INTRO, [
      [
        [0.5, 0.5, 'F5'],
        [1, 1, 'A5'],
        [2.5, 0.5, 'F5'],
        [3, 1, 'Ab5'],
      ],
      [
        [0.5, 0.5, 'G5'],
        [1, 1, 'D6'],
        [2.5, 0.5, 'G5'],
        [3, 1, 'A5'],
      ],
      [
        [0.5, 0.5, 'F5'],
        [1, 1, 'A5'],
        [2.5, 0.5, 'D6'],
        [3, 1, 'B5'],
      ],
      [
        [0.5, 0.5, 'Bb5'],
        [1, 1.5, 'D6'],
        [3, 1, 'C6'],
      ],
    ]),
    62,
    'block',
  );
  groove(INTRO + 4, 4, 'brush', 78);
  two(INTRO + 4, 4, 88);
  comp(INTRO + 4, 4, 58, 52, 0.2);
  {
    const ms: M[] = [];
    line(ms, (INTRO + 6) * 4, 6, nn('D6'), { lo: nn('F5'), hi: nn('F6') }, { end: 1 });
    rh(ms, 60);
  }
  fill(HEAD * 4, 1, 60);

  /* ===== ヘッド ===== */
  play(sax, head(HEAD), 82, { scoop: 0.4 });
  groove(HEAD, 8, 'brush', 80);
  groove(HEAD + 8, 24, 'ride', 76);
  two(HEAD, 16, 90);
  walk(HEAD + 16, 16, 88);
  comp(HEAD, 16, 56, 52, 0.25);
  comp(HEAD + 16, 16, 60, 52, 0.1);
  {
    // ブリッジの合いの手（サックスの長い音のあいだ）
    const ms: M[] = [];
    motif(
      ms,
      (HEAD + 17) * 4 + 3,
      [
        [0, 0.5, 'F5'],
        [0.5, 0.5, 'G5'],
        [1, 0.5, 'A5'],
      ],
      0,
    );
    motif(
      ms,
      (HEAD + 19) * 4 + 3,
      [
        [0, 0.5, 'Eb5'],
        [0.5, 0.5, 'F5'],
        [1, 0.5, 'G5'],
      ],
      0,
    );
    rh(ms, 56);
  }
  crash((HEAD + 8) * 4, 74);
  fill((HEAD + 16) * 4, 1, 62);
  crash((HEAD + 16) * 4, 72);
  fill((HEAD + 24) * 4, 1, 62);
  fill(SAX * 4, 2, 70);

  /* ===== テナーのソロ ===== */
  {
    const S = SAX * 4,
      ms: M[] = [],
      rg = { lo: nn('Ab3'), hi: nn('Eb5') };
    // A1: 主題の頭を引用し、短い線で答える
    motif(ms, S, MEL_A[0], -2);
    let p = line(ms, S + 8.5, 5.5, nn('C5'), rg, { rest: 0.05, end: 2 });
    p = long(ms, S + 16, 2, p + 2);
    p = line(ms, S + 18.5, 5.5, p, rg, { trip: 0.15, end: 1.5 });
    p = line(ms, S + 25, 6, p - 3, rg, { trip: 0.1, end: 1.5 });
    // A2: 音形を 4 度上に移し、長い線へ
    motif(ms, S + 32, MEL_A[2], 5);
    p = line(ms, S + 37, 10, nn('Bb4'), rg, { trip: 0.18, end: 1.5 });
    p = trip(ms, S + 49, 2, p - 5);
    p = line(ms, S + 51, 4.5, p, rg, { end: 2 });
    p = long(ms, S + 57.5, 2.5, nn('D5'));
    p = line(ms, S + 60.5, 3, p, rg, { end: 1 });
    // B: 長く続く線
    p = line(ms, S + 64, 7.5, nn('Ab4'), rg, { trip: 0.2, end: 1 });
    p = line(ms, S + 72.5, 7, p, rg, { trip: 0.15, end: 1 });
    p = long(ms, S + 80, 1.5, nn('Eb5'));
    p = line(ms, S + 81.5, 6.5, p, rg, { trip: 0.2, end: 1 });
    p = trip(ms, S + 89, 2, nn('C4'));
    p = line(ms, S + 91, 4, p, { lo: nn('C4'), hi: nn('F5') }, { end: 1 });
    // A3: 高い音でリフを繰り返し、下りて終わる
    riff(
      ms,
      SAX + 24,
      4,
      [
        [-0.5, 0.5, 'Db5'],
        [0, 1, 'D5'],
        [1, 0.5, 'Bb4'],
        [1.5, 0.5, 'F4'],
        [2, 1, 'Ab4'],
        [3, 0.5, 'F4'],
      ],
      [
        [-0.5, 0.5, 'Db5'],
        [0, 1, 'D5'],
        [1, 0.5, 'F5'],
        [1.5, 0.5, 'Eb5'],
        [2, 1.5, 'C5'],
      ],
    );
    p = line(ms, S + 112.5, 9.5, nn('Eb5'), rg, { trip: 0.15, end: 1 });
    p = line(ms, S + 123, 4, p, rg, { end: 1 });
    play(sax, ms, 84, { scoop: 0.5 });
  }
  comp(SAX, 32, 58, 52, 0.15);
  walk(SAX, 32, 88);
  groove(SAX, 16, 'ride', 80);
  groove(SAX + 16, 16, 'hot', 82);
  crash(SAX * 4, 80);
  fill((SAX + 8) * 4, 1, 64);
  fill((SAX + 16) * 4, 1, 68);
  crash((SAX + 16) * 4, 78);
  fill((SAX + 24) * 4, 1, 72);
  crash((SAX + 24) * 4, 82);
  fill(PNO * 4, 2, 66);

  /* ===== ピアノのソロ（変ニ長調） ===== */
  {
    const S = PNO * 4,
      ms: M[] = [],
      blk: M[] = [],
      oct: M[] = [],
      rg = { lo: nn('F4'), hi: nn('Bb5') };
    motif(ms, S, MEL_A[0], 3 + 12);
    let p = line(ms, S + 8, 6, nn('F5'), rg, { rest: 0.08, end: 2 });
    p = line(ms, S + 16.5, 6, p, rg, { trip: 0.15, end: 1.5 });
    p = line(ms, S + 24, 7, p, rg, { trip: 0.1, end: 1 });
    p = line(ms, S + 32.5, 7.5, nn('Ab5'), rg, { trip: 0.2, end: 1 });
    p = trip(ms, S + 41, 2, p);
    p = line(ms, S + 43, 12, p, rg, { trip: 0.15, end: 1.5 });
    p = line(ms, S + 57, 6, p, rg, { end: 1 });
    // ブリッジはブロックコード
    motif(blk, S + 64, MEL_B[0], 3 + 12);
    motif(blk, S + 68, MEL_B[1], 3 + 12);
    p = line(blk, S + 72, 4, nn('Bb5'), { lo: nn('Gb5'), hi: nn('Db6') }, { end: 1 });
    p = line(blk, S + 76, 3, p, { lo: nn('F5'), hi: nn('Db6') }, { end: 1 });
    motif(blk, S + 80, MEL_B[4], 3 + 12);
    motif(blk, S + 84, MEL_B[5], 3 + 12);
    p = line(blk, S + 88, 7, nn('Ab5'), { lo: nn('F5'), hi: nn('Db6') }, { end: 1 });
    // A3: オクターブで弾く
    p = line(oct, S + 96, 6, nn('F5'), { lo: nn('Db5'), hi: nn('Bb5') }, { trip: 0.15, end: 1.5 });
    p = line(oct, S + 104, 6, p, { lo: nn('Db5'), hi: nn('Bb5') }, { end: 1.5 });
    p = line(ms, S + 112, 10, nn('Ab5'), rg, { trip: 0.15, end: 1.5 });
    p = line(ms, S + 123, 4, p, rg, { end: 1 });
    rh(ms, 64);
    rh(blk, 70, 'block');
    rh(oct, 70, 'oct');
  }
  comp(PNO, 16, 50, 48, 0.4);
  comp(PNO + 16, 8, 44, 48, 0.7);
  comp(PNO + 24, 8, 50, 48, 0.4);
  walk(PNO, 32, 84);
  groove(PNO, 24, 'soft', 80);
  groove(PNO + 24, 8, 'ride', 76);
  fill((PNO + 24) * 4, 1, 60);

  /* ===== 4 バース（サックス・ドラム・ピアノ・ドラム） ===== */
  {
    const S = TRADE * 4,
      ms: M[] = [],
      rg = { lo: nn('Bb3'), hi: nn('F5') };
    let p = trip(ms, S, 1, nn('Ab4'));
    p = line(ms, S + 1, 9, p, rg, { trip: 0.2, end: 1 });
    p = long(ms, S + 11, 2, nn('F5'));
    line(ms, S + 13.5, 2.5, p, rg, { end: 1 });
    play(sax, ms, 92, { scoop: 0.5 });
    const pm: M[] = [];
    p = line(pm, S + 32, 8, nn('Ab5'), { lo: nn('Db5'), hi: nn('Db6') }, { trip: 0.2, end: 1 });
    p = trip(pm, S + 41, 2, p - 7);
    line(pm, S + 43, 3, p, { lo: nn('Db5'), hi: nn('Db6') }, { end: 2 });
    rh(pm, 74, 'oct');
  }
  for (const k of [0, 8]) {
    comp(TRADE + k, 4, 62, 50, 0.1);
    walk(TRADE + k, 4, 92);
    groove(TRADE + k, 4, 'hot', 84);
    crash((TRADE + k) * 4, 84);
    drumSolo(TRADE + k + 4, 88);
  }
  bp = nn('F2');

  /* ===== ヘッドの再現（トランペットとテナー） ===== */
  {
    const hm = head(OUT, 6);
    const isBridge = (b: number) => b >= (OUT + 16) * 4 - 0.6 && b < (OUT + 24) * 4 - 1.1;
    play(
      tpt,
      hm.map(([b, d, n]) => [b, d, n] as M),
      90,
      { scoop: 0.3 },
    );
    play(
      sax,
      hm.filter(([b]) => !isBridge(b)).map(([b, d, n]) => [b, d, n - 12] as M),
      84,
      { scoop: 0.3 },
    );
    // ブリッジではテナーが 3 度・7 度を長く支える
    let g = nn('Ab3');
    for (const c of chs) {
      if (c.b < (OUT + 16) * 4 || c.b >= (OUT + 24) * 4) continue;
      g = nearest(g, (x) => {
        const iv = (x - c.r + 120) % 12;
        return iv === QS[c.q].ct[1] || iv === 10 || iv === 11;
      });
      sax.note(c.b, c.d - 0.1, g, 64);
    }
  }
  comp(OUT, 30, 62, 52, 0.15);
  walk(OUT, 30, 92);
  groove(OUT, 16, 'hot', 82);
  groove(OUT + 16, 8, 'ride', 80);
  groove(OUT + 24, 6, 'hot', 84);
  crash(OUT * 4, 88);
  fill((OUT + 8) * 4, 1, 66);
  crash((OUT + 8) * 4, 80);
  fill((OUT + 16) * 4, 1, 66);
  fill((OUT + 24) * 4, 1, 70);
  crash((OUT + 24) * 4, 84);

  /* ===== タグ（3 回、3 回目で遅く）と終わり ===== */
  {
    const tag = [MEL_A[2], MEL_A[3]];
    const last: N[][] = [
      MEL_A[2],
      [
        [1, 0.5, 'Eb5'],
        [1.5, 0.5, 'D5'],
        [2, 0.5, 'C5'],
        [2.5, 0.5, 'A4'],
        [3, 1, 'C5'],
      ],
    ];
    const tm = [...seq(TAG, tag), ...seq(TAG + 2, tag), ...seq(TAG + 4, last)];
    play(tpt, tm, 92, { scoop: 0.3 });
    play(
      sax,
      tm.map(([b, d, n]) => [b, d, n - 12] as M),
      86,
    );
    const F = FIN * 4;
    tpt.note(F, 7.5, nn('D5'), 96);
    sax.note(F, 7.5, nn('G4'), 90);
    sax.bend(F - 0.01, -0.2);
    sax.bend(F + 0.15, 0);
  }
  comp(TAG, 4, 62, 52, 0.1);
  walk(TAG, 4, 92);
  groove(TAG, 4, 'hot', 84);
  fill((TAG + 2) * 4, 1, 70);
  {
    // 3 回目: 2 分で落ち着き、和音を伸ばす
    const b0 = (TAG + 4) * 4;
    for (const [t, c] of [
      [0, 'D2'],
      [2, 'G1'],
      [4, 'C2'],
      [6, 'F1'],
    ] as const)
      bass.note(t + b0, 1.9, nn(c), 92);
    for (const t of [0, 2, 4, 6]) pno.chord(b0 + t, 1.6, voicing(chordAt(b0 + t), 52), 64);
    for (const t of [0, 1, 2, 3, 4, 5, 6]) hit(b0 + t, RIDE, 60 + t * 3);
    for (let i = 0; i < 6; i++) hit(b0 + 6.5 + i / 4, i % 2 ? T_MID : SN, 60 + i * 5);
  }
  s.tempoRamp((TAG + 4) * 4, FIN * 4, BPM, 118, 0.5);
  s.tempo(FIN * 4, 96);
  {
    const F = FIN * 4;
    bass.note(F, 7.6, nn('Bb1'), 100);
    pno.cc(F - 0.05, 64, 127);
    pno.chord(F, 7.5, [nn('Bb1'), nn('F2')], 72);
    const top = [nn('D4'), nn('G4'), nn('C5'), nn('F5')];
    top.forEach((n, i) => {
      pno.note(F + i * 0.06, 7.4, n, 66);
    });
    ['G5', 'C6', 'D6', 'F6', 'G6', 'D7'].forEach((n, i) => {
      pno.note(F + 1 + i * 0.33, 6, nn(n), 52 - i * 3);
    });
    pno.cc(F + 7.8, 64, 0);
    crash(F, 92);
    for (let i = 0; i < 18; i++) hit(F + 1 + i / 4, RIDE, 40 + i * 2);
    hit(F + 5.5, CRASH, 70, 2);
  }
  return s.bytes();
}
