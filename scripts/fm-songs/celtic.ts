import { nn, type Part, Song, type SongMeta } from './lib';

export const meta: SongMeta = {
  id: 'celtic',
  name: '霧の丘',
  genre: 'ケルト（アイリッシュ）',
  credit:
    'このページのために作った 8 パートの曲です（ヴァイオリンとフィドル・フルートとピッコロ・バグパイプ・スチールギター・バンジョー・ハープ・アコースティックベース・打楽器）。',
};

/* ---------- 音階と和音 ---------- */
const MAJ = [0, 2, 4, 5, 7, 9, 11];
/** 長音階（tonic はピッチクラス）の音を 0〜127 で並べる */
const scale = (tonic: number) => {
  const out: number[] = [];
  for (let n = 0; n < 128; n++) if (MAJ.includes((((n - tonic) % 12) + 12) % 12)) out.push(n);
  return out;
};
/** 音階の上で k 度ずらす（音階外の音は近い上の音から数える） */
const step = (n: number, k: number, sc: number[]) => {
  let i = sc.findIndex((x) => x >= n);
  if (i < 0) i = sc.length - 1;
  return sc[Math.max(0, Math.min(sc.length - 1, i + k))];
};
interface Chord {
  root: number;
  ivs: number[];
}
/** 'Em'・'A7'・'F#m' を、tr 半音ずらして */
function chord(name: string, tr = 0): Chord {
  const m = /^([A-G][#b]?)(m?)(7?)$/.exec(name);
  if (!m) throw new Error(name);
  const root = (nn(`${m[1]}0`) + tr) % 12,
    ivs = [0, m[2] ? 3 : 4, 7];
  if (m[3]) ivs.push(10);
  return { root, ivs };
}
/** lo 以上に置いた密集の和音 */
const close = (c: Chord, lo: number) =>
  c.ivs.map((iv) => lo + ((((c.root + iv - lo) % 12) + 12) % 12)).sort((a, b) => a - b);
/** lo〜lo+11 の根音 */
const rootIn = (c: Chord, lo: number) => lo + ((((c.root - lo) % 12) + 12) % 12);
/** ギターの開いた押さえ方（根音・5 度・オクターブ・3 度・5 度） */
function guitarVoicing(c: Chord): number[] {
  const r = rootIn(c, 40),
    third = c.ivs[1];
  return c.ivs.length > 3 ? [r, r + 7, r + 10, r + 12 + third, r + 19] : [r, r + 7, r + 12, r + 12 + third, r + 19];
}

/* ---------- 跳ね（ジグの 3 連の長短・リールの軽いスウィング） ---------- */
interface Seg {
  b0: number;
  b1: number;
  len: number;
  k: number[];
  v: number[];
}
const SEGS: Seg[] = [];
function W(b: number): number {
  const s = SEGS.find((x) => b >= x.b0 && b < x.b1);
  if (!s) return b;
  const x = b - s.b0,
    g = Math.floor(x / s.len),
    f = x - g * s.len;
  for (let i = 1; i < s.k.length; i++)
    if (f <= s.k[i]) {
      const t = (f - s.k[i - 1]) / (s.k[i] - s.k[i - 1]);
      return s.b0 + g * s.len + s.v[i - 1] + t * (s.v[i] - s.v[i - 1]);
    }
  return b;
}
/** 跳ねを通して音を置く */
function N(p: Part, b: number, d: number, n: number, v: number, jitter?: number) {
  const s = W(b),
    e = W(b + d);
  p.note(s, Math.max(0.02, e - s), n, v, jitter === undefined ? {} : { jitter });
}

/* ---------- 旋律の書き方 ---------- */
// 'D5:2' は 8 分音符 2 つ分。頭に ~ はロール、* はカット（上の短い前打音）、/ はすくい上げ、^ は同じ音の 3 連、r は休み
interface Tok {
  n: number | null;
  d: number;
  o: string;
}
function parse(s: string): Tok[] {
  return s
    .trim()
    .split(/\s+/)
    .map((w) => {
      const o = '~*/^'.includes(w[0]) ? w[0] : '',
        [name, u] = w.slice(o.length).split(':');
      return { n: name === 'r' ? null : nn(name), d: (u ? Number(u) : 1) * 0.5, o };
    });
}
interface LineOpts {
  tr?: number;
  v: number;
  sc: number[];
  /** 前打音の長さ（拍） */
  g: number;
  /** 小節の中の 8 分音符ごとの強弱 */
  acc: number[];
  bar: number;
  leg?: number;
  /** 音階の上で k 度ずらす（3 度下のハモりは −2） */
  harm?: number;
  /** 飾りを使う（false は飾りを外し、3 連だけ残す） */
  orn?: boolean;
  /** すくい上げをピッチベンドで */
  slide?: boolean;
  /** 音の高さで強さを足す */
  lift?: number;
}
/** 旋律を置き、終わりの拍を返す */
function line(p: Part, b0: number, src: string, o: LineOpts): number {
  let b = b0;
  const leg = o.leg ?? 0.94,
    orn = o.orn ?? true;
  for (const t of parse(src)) {
    if (t.n !== null) {
      let n = t.n + (o.tr ?? 0);
      if (o.harm) n = step(n, o.harm, o.sc);
      const u = Math.round(((((b - b0) % o.bar) + o.bar) % o.bar) / 0.5) % o.acc.length,
        v = o.v * o.acc[u] + (o.lift ? (n - 72) * o.lift : 0),
        up = step(n, 2, o.sc),
        dn = step(n, -1, o.sc),
        g = o.g,
        kind = orn ? t.o : t.o === '^' || t.o === '~' ? '^' : '';
      if (kind === '~' && t.d >= 0.9) {
        const L = t.d / 3;
        N(p, b, L - g * 0.5, n, v);
        N(p, b + L - g * 0.5, g, up, v * 0.6);
        N(p, b + L + g * 0.5, L - g, n, v * 0.85);
        N(p, b + 2 * L - g * 0.5, g, dn, v * 0.6);
        N(p, b + 2 * L + g * 0.5, (L - g * 0.5) * leg, n, v * 0.9);
      } else if (kind === '*' || (kind === '~' && t.d < 0.9)) {
        N(p, b, g, up, v * 0.6);
        N(p, b + g, t.d * leg - g, n, v);
      } else if (kind === '^') {
        const L = t.d / 3;
        for (let k = 0; k < 3; k++) N(p, b + k * L, L * 0.85, n, v * [1, 0.72, 0.85][k]);
      } else {
        if (kind === '/' && o.slide) {
          for (let k = 0; k <= 5; k++) p.bend(W(b + k * 0.05) - (k === 0 ? 0.01 : 0), -0.3 * (1 - k / 5));
        } else if (kind === '/') {
          N(p, b, g, dn, v * 0.6);
          N(p, b + g, t.d * leg - g, n, v);
          b += t.d;
          continue;
        }
        N(p, b, t.d * leg, n, v);
      }
    }
    b += t.d;
  }
  return b;
}

/* ---------- 曲の材料 ---------- */
// エアー（ホ短調、4/4）
const AIR: [string, string][] = [
  ['*E4:2 G4 A4 B4:3 A4', 'Em Em'],
  ['B4:2 D5:2 ~E5:3 D5', 'G Em'],
  ['*B4:2 A4 G4 *A4:3 B4', 'Em D'],
  ['G4:2 E4:2 *D4:4', 'C D'],
  ['*E4:2 G4 A4 B4:3 A4', 'Em Em'],
  ['B4:2 D5:2 E5:2 F#5 G5', 'G Em'],
  ['*F#5:2 E5 D5 B4:2 G4 A4', 'D G'],
  ['B4:2 ~E4:6', 'Bm Em'],
  ['/E5:2 E5 F#5 /G5:3 F#5', 'C G'],
  ['*E5:2 D5:2 B4:3 D5', 'Em Bm'],
  ['/E5:2 G5 A5 /B5:3 A5', 'Am Em'],
  ['*G5:2 E5 D5 B4:2 A4:2', 'C D'],
  ['*B4:2 A4 G4 /A4:3 G4', 'Em Am'],
  ['A4 B4 ~E4:8', 'D Em'],
];
// ジグ（ト長調、6/8）
const JIG_A = [
  ['*D5:2 B4 G4 B4 D5', 'G'],
  ['*E5:2 C5 A4 C5 E5', 'C Am'],
  ['D5 B4 G4 B4 A4 G4', 'G'],
  ['~A4:3 F#4 E4 D4', 'D'],
  ['*D5:2 B4 G4 B4 D5', 'G'],
  ['*E5:2 C5 E5 F#5 G5', 'C Em'],
  ['D5 C5 B4 A4 B4 F#4', 'G D'],
];
const JIG_B = [
  ['*G5:2 F#5 G5 D5 B4', 'G'],
  ['*E5:2 D5 E5 F#5 G5', 'C Em'],
  ['~A5:3 F#5 E5 D5', 'D'],
  ['E5 C5 A4 D5 C5 A4', 'Am D'],
  ['*G5:2 F#5 G5 D5 B4', 'G'],
  ['C5 E5 G5 A5 G5 E5', 'C Am'],
  ['D5 C5 B4 A4 B4 F#4', 'G D'],
];
const JIG_END: Record<string, string> = {
  toA: '~G4:3 G4 A4 B4',
  toB: '~G4:3 D5 E5 F#5',
  end: 'G4:3 r:3',
};
// リール（ニ長調、4/4。最後の回はホ長調）
const REEL_A = [
  ['F#4 A4 D5 A4 B4 A4 F#4 A4', 'D'],
  ['G4 B4 E5 B4 D5 B4 A4 G4', 'Em G'],
  ['F#4 A4 D5 A4 B4 D5 F#5 D5', 'D Bm'],
  ['E5 F#5 E5 D5 C#5 A4 B4 C#5', 'A'],
  ['~F#4:2 D5 A4 B4 A4 F#4 A4', 'D'],
  ['~G4:2 E5 B4 D5 B4 A4 G4', 'Em G'],
  ['F#4 A4 D5 F#5 E5 D5 C#5 E5', 'D A'],
];
const REEL_B = [
  ['~A5:2 F#5 A5 D6 A5 F#5 A5', 'D'],
  ['*G5:2 E5 G5 B5 G5 E5 G5', 'Em'],
  ['F#5 E5 D5 F#5 E5 D5 B4 D5', 'D G'],
  ['A4 B4 C#5 D5 E5 F#5 G5 E5', 'A A7'],
  ['^A5:2 F#5 A5 D6 A5 F#5 A5', 'D'],
  ['B5 A5 G5 F#5 E5 F#5 G5 E5', 'G Em'],
  ['F#5 A5 D5 F#5 E5 D5 C#5 E5', 'D A'],
];
const REEL_END: Record<string, [string, string]> = {
  toA: ['*D5:2 F#5 E5 D5:2 A4 G4', 'D'],
  toB: ['*D5:2 F#5 E5 D5 E5 F#5 G5', 'D'],
  mod: ['*D5:2 A4:2 A4 F#4 D#4 F#4', 'D B7'],
  end: ['*D5:2 F#5 E5 D5:2 A4 F#4', 'D'],
};

const JIG_ACC = [1, 0.76, 0.86, 0.94, 0.76, 0.86],
  REEL_ACC = [1, 0.76, 0.88, 0.8, 0.95, 0.76, 0.88, 0.82],
  AIR_ACC = [1, 0.9, 0.95, 0.9, 0.97, 0.9, 0.95, 0.9];

/* ---------- 打楽器（バウロン風：タムの強弱、最後の回にキックとスネアの弱打） ---------- */
const LT = 41,
  T1 = 43,
  MT = 45,
  M2 = 47,
  HT = 48,
  KICK = 36,
  SN = 38;

export default function build(): Uint8Array {
  const s = new Song('Misty Hill', 62, { seed: 11 });
  s.jitter = 0.008;
  s.vj = 5;
  const fid = s.part('Fiddle', 0, 40, 124, 54),
    wh = s.part('Whistle', 1, 73, 127, 76),
    pipe = s.part('Pipes Drone', 2, 109, 84, 64),
    gtr = s.part('Guitar', 3, 25, 86, 40),
    banjo = s.part('Banjo', 4, 105, 100, 88),
    bass = s.part('Bass', 5, 32, 102, 64),
    harp = s.part('Harp', 6, 46, 104, 30),
    dr = s.part('Bodhran', 9, 0, 110, 60);
  const G_AIR = 0.05,
    G_JIG = 0.15,
    G_REEL = 0.1;

  /* ===== エアー ===== */
  const scE = scale(7);
  s.tempoRamp(0, 7.5, 58, 70);
  s.tempoRamp(8, 15.5, 70, 56);
  s.tempoRamp(16, 23.5, 60, 72);
  s.tempoRamp(24, 31.5, 72, 54);
  s.tempoRamp(32, 41.5, 60, 76);
  s.tempoRamp(42, 47.5, 76, 62);
  s.tempoRamp(48, 51.5, 64, 58);
  s.tempoRamp(52, 56.5, 58, 42);
  s.sig(52, 5, 4);
  /* ドローン（ホ・ロ） */
  pipe.cc(0, 11, 0);
  pipe.ramp(11, 0, 8, 0, 92, 0.25);
  N(pipe, 0, 56.6, nn('E3'), 90, 0);
  N(pipe, 0, 56.6, nn('B3'), 84, 0);
  pipe.ramp(11, 52, 56.5, 92, 0, 0.25);
  /* 旋律: 前半はフルート（ロウ・ホイッスル）、後半はヴァイオリン */
  wh.cc(0, 11, 96);
  for (let i = 0; i < 8; i++) {
    const b = i * 4;
    line(wh, b, AIR[i][0], { v: 94, sc: scE, g: G_AIR, acc: AIR_ACC, bar: 4, leg: 0.97, lift: 0.8 });
  }
  for (const [b0, b1] of [
    [0, 16],
    [16, 32],
  ])
    wh.ramp(11, b0, b0 + 8, 84, 112, 0.5).ramp(11, b0 + 8.5, b1 - 0.5, 112, 86, 0.5);
  wh.cc(32, 11, 100);
  fid.cc(0, 11, 90);
  for (let i = 8; i < 14; i++)
    line(fid, i * 4, AIR[i][0], { v: 100, sc: scE, g: G_AIR, acc: AIR_ACC, bar: 4, leg: 0.98, slide: true, lift: 0.7 });
  fid.ramp(11, 32, 44, 88, 118, 0.5).ramp(11, 44.5, 56, 118, 84, 0.5);
  /* 終わりの 2 小節はフルートが 1 オクターブ上で重ねる */
  for (let i = 12; i < 14; i++)
    line(wh, i * 4, AIR[i][0], { tr: 12, v: 80, sc: scE, g: G_AIR, acc: AIR_ACC, bar: 4, leg: 0.97, orn: false });
  /* ハープ: 前半は 4 分、5 小節目から 8 分の分散和音 */
  for (let i = 0; i < 14; i++)
    AIR[i][1].split(' ').forEach((cn, h) => {
      const c = chord(cn),
        r = rootIn(c, 40),
        tones = [r, r + 7, r + 12, r + 12 + c.ivs[1]],
        b = i * 4 + h * 2;
      if (i === 13 && h === 1) {
        tones.forEach((n, k) => {
          N(harp, b + k * 0.12, 4.5 - k * 0.12, n, 62 - k * 4);
        });
        N(harp, b + 0.5, 4, r + 19, 50);
        return;
      }
      if (i < 4) for (let k = 0; k < 2; k++) N(harp, b + k, 1.6, tones[k * 2 + (h & 1)], 60 - k * 6);
      else for (let k = 0; k < 4; k++) N(harp, b + k * 0.5, 1.2, tones[k], (k ? 52 : 64) + (i >= 8 ? 6 : 0));
    });
  /* ベース: 後半に 2 分音符で */
  for (let i = 8; i < 14; i++)
    AIR[i][1].split(' ').forEach((cn, h) => {
      const r = rootIn(chord(cn), 36);
      N(bass, i * 4 + h * 2, i === 13 && h ? 4.4 : 1.9, r, 72);
    });

  /* ===== ジグ ===== */
  const J0 = 57,
    JB = 3;
  s.sig(J0, 6, 8);
  s.tempo(J0, 174);
  fid.program(J0 + 1, 110);
  wh.program(J0 + 1, 72);
  wh.cc(J0, 11, 127);
  fid.cc(J0, 11, 127);
  const JIG_BARS = 2 + 64;
  SEGS.push({ b0: J0, b1: J0 + JIG_BARS * JB, len: 1.5, k: [0, 0.5, 1, 1.5], v: [0, 0.54, 1.03, 1.5] });
  const scG = scale(7);
  /* 8 小節ずつ: [A か B, 終わり方, 編成] */
  type Jsec = { part: 'A' | 'B'; end: string; who: string };
  const jsecs: Jsec[] = [
    { part: 'A', end: 'toA', who: 'wh gtrL' },
    { part: 'A', end: 'toB', who: 'wh gtr bodL' },
    { part: 'B', end: 'toB', who: 'wh fidH gtr bodL bass' },
    { part: 'B', end: 'toA', who: 'wh fid gtr bod bass pipe' },
    { part: 'A', end: 'toA', who: 'wh fid gtr bod bass pipe kick' },
    { part: 'A', end: 'toB', who: 'whH fid gtr bod bass pipe kick' },
    { part: 'B', end: 'toB', who: 'wh fid bodL' },
    { part: 'B', end: 'end', who: 'wh fidH gtr bod bass pipe kick harp' },
  ];
  /* 前奏: ギター 2 小節 */
  const strum6 = (b: number, cs: string[], light: boolean, v0: number) => {
    cs.forEach((cn, h) => {
      const vo = guitarVoicing(chord(cn)).slice(0, 4),
        hb = b + h * 1.5;
      vo.forEach((n, k) => {
        N(gtr, hb + k * 0.02, light ? 1.4 : 0.9, n, v0 - k * 2);
      });
      if (!light)
        vo.slice(2)
          .reverse()
          .forEach((n, k) => {
            N(gtr, hb + 1 + k * 0.02, 0.4, n, v0 * 0.6);
          });
    });
  };
  for (let i = 0; i < 2; i++) strum6(J0 + i * JB, ['G', i ? 'D' : 'G'], i === 0, 72);
  N(dr, J0 + 4.5, 0.1, MT, 40);
  N(dr, J0 + 5, 0.1, M2, 50);
  N(dr, J0 + 5.5, 0.1, HT, 60);
  const jigDrumBar = (b: number, lvl: number, kick: boolean, fill: boolean) => {
    const pat: [number, number, number][] = [
      [0, T1, 96],
      [0.5, MT, 46],
      [1, M2, 58],
      [1.5, T1, 80],
      [2, MT, 46],
      [2.5, M2, 62],
    ];
    for (const [o, n, v] of pat) {
      if (fill && o >= 1.5) continue;
      if (lvl < 1 && (o === 0.5 || o === 2)) continue;
      N(dr, b + o, 0.1, n, v * lvl);
    }
    if (kick) {
      N(dr, b, 0.1, KICK, 62);
      N(dr, b + 1.5, 0.1, KICK, 48);
    }
    if (fill)
      [HT, HT, M2, MT, T1, LT].forEach((n, k) => {
        N(dr, b + 1.5 + k * 0.25, 0.1, n, (60 + k * 7) * lvl);
      });
  };
  let b = J0 + 2 * JB;
  for (const sec of jsecs) {
    const w = new Set(sec.who.split(' ')),
      bars = sec.part === 'A' ? JIG_A : JIG_B,
      mel = [...bars.map((x) => x[0]), JIG_END[sec.end]],
      chs = [...bars.map((x) => x[1]), 'G'];
    const mo = { sc: scG, g: G_JIG, acc: JIG_ACC, bar: JB };
    for (let i = 0; i < 8; i++) {
      const bb = b + i * JB,
        last = sec.end === 'end' && i === 7;
      if (w.has('wh')) line(wh, bb, mel[i], { ...mo, tr: 12, v: 98, leg: 0.9 });
      if (w.has('whH')) line(wh, bb, mel[i], { ...mo, tr: 12, v: 92, leg: 0.9, harm: i % 4 === 3 ? 0 : 2, orn: false });
      if (w.has('fid')) line(fid, bb, mel[i], { ...mo, v: 106, leg: 0.95 });
      if (w.has('fidH')) line(fid, bb, mel[i], { ...mo, v: 96, leg: 0.95, harm: last ? 0 : -2, orn: false });
      const cs = chs[i].split(' ');
      if (last) {
        for (const n of guitarVoicing(chord('G'))) N(gtr, bb, 1.4, n, 84);
        N(bass, bb, 1.4, nn('G2'), 100);
        if (w.has('pipe')) {
          N(pipe, bb, 1.2, nn('G3'), 90, 0);
          N(pipe, bb, 1.2, nn('D4'), 84, 0);
        }
        N(dr, bb, 0.1, T1, 110);
        N(dr, bb, 0.1, KICK, 90);
        N(dr, bb + 2, 0.1, MT, 56);
        N(dr, bb + 2.5, 0.1, M2, 66);
        continue;
      }
      if (w.has('gtr') || w.has('gtrL')) strum6(bb, cs.length > 1 ? cs : [cs[0], cs[0]], w.has('gtrL'), 70);
      if (w.has('bass')) {
        const c0 = chord(cs[0]),
          c1 = chord(cs[1] ?? cs[0]),
          r0 = rootIn(c0, 36),
          r1 = cs[1] ? rootIn(c1, 36) : r0 + 7 > 50 ? r0 - 5 : r0 + 7;
        N(bass, bb, 1.35, r0, 92);
        N(bass, bb + 1.5, 1.35, r1, 80);
      }
      if (w.has('harp')) {
        const t = close(chord(cs[0]), 67);
        t.forEach((n, k) => {
          N(harp, bb + k * 0.5, 1, n, 48);
        });
      }
      if (w.has('bod') || w.has('bodL')) jigDrumBar(bb, w.has('bod') ? 1 : 0.7, w.has('kick'), i === 7);
    }
    if (w.has('pipe')) {
      pipe.cc(b - 0.25, 11, 0);
      pipe.ramp(11, b, b + 2, 0, 88, 0.25);
      const len = sec.end === 'end' ? 7 * JB : 8 * JB - 0.1;
      N(pipe, b, len, nn('G3'), 90, 0);
      N(pipe, b, len, nn('D4'), 84, 0);
    }
    b += 8 * JB;
  }
  /* ジグの終わりの残り半小節と、リールへのつなぎ（バウロンの独奏 1 小節） */
  const T0 = b;
  s.sig(T0, 4, 4);
  s.tempo(T0, 118);
  for (let k = 0; k < 8; k++) N(dr, T0 + k * 0.5, 0.1, k % 2 ? MT : T1, 50 + k * 5);
  for (let k = 0; k < 4; k++) N(dr, T0 + 3 + k * 0.25, 0.1, [HT, M2, MT, T1][k], 70 + k * 6);
  for (const n of guitarVoicing(chord('A7'))) N(gtr, T0 + 2, 1.8, n, 54);

  /* ===== リール ===== */
  const R0 = T0 + 4,
    RB = 4,
    REEL_BARS = 32 + 17;
  SEGS.push({ b0: R0, b1: R0 + REEL_BARS * RB, len: 1, k: [0, 0.5, 1], v: [0, 0.54, 1] });
  type Rsec = { part: 'A' | 'B'; end: string; who: string; tr: number };
  const rsecs: Rsec[] = [
    { part: 'A', end: 'toA', who: 'fid banjoC bodL', tr: 0 },
    { part: 'A', end: 'toB', who: 'fid banjoC bod bass', tr: 0 },
    { part: 'B', end: 'toB', who: 'fid wh banjoC gtr bod bass', tr: 0 },
    { part: 'B', end: 'mod', who: 'fid wh banjoC gtr bod bass pipe', tr: 0 },
    { part: 'A', end: 'toB', who: 'fid wh banjoM gtr bod bass pipe kick harp', tr: 2 },
    { part: 'B', end: 'end', who: 'fid wh banjoM gtr bod bass pipe kick harp', tr: 2 },
  ];
  const reelDrumBar = (bb: number, lvl: number, kick: boolean, fill: boolean) => {
    const pat: [number, number, number][] = [
      [0, T1, 96],
      [0.5, M2, 40],
      [1, MT, 70],
      [1.5, M2, 46],
      [2, T1, 86],
      [2.5, M2, 40],
      [3, MT, 74],
      [3.5, HT, 56],
    ];
    for (const [o, n, v] of pat) {
      if (fill && o >= 2) continue;
      if (lvl < 1 && o % 1) continue;
      N(dr, bb + o, 0.1, n, v * lvl);
    }
    if (kick) {
      N(dr, bb, 0.1, KICK, 66);
      N(dr, bb + 2, 0.1, KICK, 56);
      if (!fill) {
        N(dr, bb + 1, 0.1, SN, 34);
        N(dr, bb + 3, 0.1, SN, 38);
      }
    }
    if (fill)
      [HT, HT, M2, M2, MT, MT, T1, LT].forEach((n, k) => {
        N(dr, bb + 2 + k * 0.25, 0.1, n, (56 + k * 6) * lvl);
      });
  };
  b = R0;
  for (const sec of rsecs) {
    const w = new Set(sec.who.split(' ')),
      bars = sec.part === 'A' ? REEL_A : REEL_B,
      endT = REEL_END[sec.end],
      mel = [...bars.map((x) => x[0]), endT[0]],
      chs = [...bars.map((x) => x[1]), endT[1]],
      sc = scale(2 + sec.tr),
      tr = sec.tr,
      mo = { sc, g: G_REEL, acc: REEL_ACC, bar: RB, tr };
    if (sec.end === 'end') s.tempoRamp(b + 6 * RB, b + 8 * RB, 118, 96);
    for (let i = 0; i < 8; i++) {
      const bb = b + i * RB,
        cs = chs[i].split(' ').map((x) => chord(x, tr)),
        c2 = cs.length > 1 ? cs : [cs[0], cs[0]];
      if (w.has('fid')) line(fid, bb, mel[i], { ...mo, v: 108, leg: 0.95 });
      if (w.has('wh')) {
        const oct = sec.part === 'A' ? 12 : 0;
        line(wh, bb, mel[i], { ...mo, tr: tr + oct, v: 98, leg: 0.88 });
      }
      if (w.has('banjoM')) line(banjo, bb, mel[i], { ...mo, tr: tr - 12, v: 84, leg: 0.6, orn: false });
      if (w.has('banjoC'))
        c2.forEach((c, h) => {
          const t = close(c, 57);
          for (const o of [0.5, 1.5])
            t.forEach((n) => {
              N(banjo, bb + h * 2 + o, 0.2, n, h === 0 && o === 0.5 ? 62 : 56);
            });
        });
      if (w.has('gtr'))
        c2.forEach((c, h) => {
          const vo = guitarVoicing(c).slice(0, 4),
            hb = bb + h * 2;
          vo.forEach((n, k) => {
            N(gtr, hb + k * 0.015, 0.9, n, 68 - k * 2);
          });
          for (const o of [1, 1.5])
            vo.slice(2)
              .reverse()
              .forEach((n, k) => {
                N(gtr, hb + o + k * 0.015, 0.4, n, o === 1 ? 54 : 40);
              });
        });
      if (w.has('bass'))
        c2.forEach((c, h) => {
          const r = rootIn(c, 36),
            f = r + 7 > 50 ? r - 5 : r + 7;
          N(bass, bb + h * 2, 0.9, r, 94);
          N(bass, bb + h * 2 + 1, 0.9, f, 80);
        });
      if (w.has('harp')) {
        const t = close(c2[0], 72),
          t2 = close(c2[1], 72);
        [t[0], t[2], t2[1], t2[2]].forEach((n, k) => {
          N(harp, bb + k, 0.9, n, 44);
        });
      }
      if (w.has('bod') || w.has('bodL'))
        reelDrumBar(bb, w.has('bod') ? 1 : 0.65, w.has('kick'), i === 7 && (sec.end === 'toA' || sec.end === 'toB'));
    }
    if (w.has('pipe')) {
      const r = 50 + tr;
      if (sec.end !== 'end' || sec.part === 'A') {
        pipe.cc(b - 0.25, 11, 0);
        pipe.ramp(11, b, b + 2, 0, 88, 0.25);
      }
      const len = sec.end === 'end' ? 8 * RB + 5 : sec.end === 'mod' ? 7 * RB + 2 : 8 * RB - 0.1;
      N(pipe, b, len, r, 90, 0);
      N(pipe, b, len, r + 7, 84, 0);
    }
    /* 転調の小節: ハープの上行のアルペジオ */
    if (sec.end === 'mod') {
      const t = [nn('B3'), nn('F#4'), nn('A4'), nn('D#5'), nn('F#5'), nn('B5')];
      t.forEach((n, k) => {
        N(harp, b + 7 * RB + 2 + k * 0.33, 0.4, n, 52 + k * 3);
      });
    }
    b += 8 * RB;
  }
  /* 終わりの和音（ホ長調） */
  const F0 = b;
  s.tempo(F0, 92);
  const E = chord('E');
  N(fid, F0, 4, nn('E5'), 100);
  N(fid, F0, 4, nn('B4'), 80);
  N(wh, F0, 4, nn('E6'), 92);
  for (const n of guitarVoicing(E)) N(gtr, F0, 4.5, n, 86);
  for (const n of close(E, 64)) N(banjo, F0, 1.5, n, 84);
  N(bass, F0, 4, nn('E2'), 104);
  [52, 56, 59, 64, 68, 71, 76].forEach((n, k) => {
    N(harp, F0 + k * 0.08, 4.5, n, 56);
  });
  for (let k = 0; k < 12; k++) N(dr, F0 + 0.5 + k * 0.25, 0.1, k % 2 ? MT : T1, 40 + k * 5);
  N(dr, F0, 0.1, KICK, 100);
  N(dr, F0, 0.1, T1, 112);
  N(dr, F0 + 3.5, 0.1, KICK, 104);
  N(dr, F0 + 3.5, 0.1, LT, 116);
  pipe.ramp(11, F0 + 3, F0 + 5, 88, 0, 0.25);
  return s.bytes();
}
