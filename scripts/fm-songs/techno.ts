import { nn, type Part, Song, type SongMeta } from './lib';

export const meta: SongMeta = {
  id: 'techno',
  name: 'ネオンの回路',
  genre: 'エレクトロ',
  credit:
    'このページのために作った曲です（のこぎり波リード・矩形波リード・シンセベース・シンセパッド・アルペジオ・効果音・ドラム）。',
};

/** 和音の音（ピッチクラス）。先頭の 3 つが三和音、4 つ目が 7 度や 9 度 */
const CH: Record<string, readonly number[]> = {
  Am7: [9, 0, 4, 7],
  Fmaj7: [5, 9, 0, 4],
  Cadd9: [0, 4, 7, 2],
  G: [7, 11, 2, 9],
  Dm7: [2, 5, 9, 0],
  E7: [4, 8, 11, 2],
  Esus4: [4, 9, 11, 2],
  Em7: [4, 7, 11, 2],
};
type Bar = readonly [name: string, tr: number];
const pcs = ([name, tr]: Bar) => CH[name].map((c) => (c + tr + 120) % 12);
const prog = (names: readonly string[], tr = 0): Bar[] => names.map((n) => [n, tr] as const);

/** 主題の和声（イ短調） */
const A = ['Am7', 'Fmaj7', 'Cadd9', 'G', 'Am7', 'Fmaj7', 'Dm7', 'E7'];
/** 中間部の和声 */
const B = ['Fmaj7', 'G', 'Em7', 'Am7', 'Dm7', 'G', 'Esus4', 'E7'];

/** 主題（1 小節ずつ。音名:拍、r は休み） */
const HOOK = [
  'A4:.5 C5:.25 E5:.75 D5:.5 C5:.5 E5:1.5',
  'F5:.5 E5:.25 C5:.75 A4:1 r:.5 G4:.25 A4:.25 C5:.5',
  'G5:.75 E5:.75 C5:.5 D5:.5 E5:.5 G5:1',
  'D5:.75 B4:.75 G4:.5 r:1 B4:.25 C5:.25 D5:.5',
  'A4:.5 C5:.25 E5:.75 D5:.5 C5:.5 A5:1.5',
  'G5:.5 F5:.25 E5:.75 C5:1 r:.5 F5:.25 E5:.25 D5:.5',
  'D5:.75 F5:.75 A5:.5 G5:.5 F5:.5 E5:1',
  'E5:.75 D5:.75 B4:.5 G#4:1.5 r:.5',
];
/** 主題の 2 回目（後半を上へ伸ばす） */
const HOOK2 = [
  HOOK[0],
  HOOK[1],
  'G5:.75 E5:.75 G5:.5 C6:1 B5:.25 A5:.25 G5:.5',
  'D5:.75 B4:.75 D5:.5 G5:1.5 r:.5',
  HOOK[4],
  HOOK[5],
  'F5:.5 A5:.5 D6:.75 C6:.75 A5:.5 F5:.5 G5:.5',
  'G#5:.75 B5:.75 E6:1.5 D6:.5 B5:.5',
];
/** 中間部の対旋律（長い音） */
const COUNTER = [
  'A5:2 C6:2',
  'B5:2 D6:2',
  'B5:3 G5:1',
  'A5:2 E5:2',
  'F5:2 A5:2',
  'B5:1.5 D6:2.5',
  'E6:2 D6:2',
  'B5:2 G#5:2',
];

/** 小節（1 始まり）と拍から曲の拍へ */
const at = (bar: number, beat = 0) => (bar - 1) * 4 + beat;

function bendRamp(p: Part, b0: number, b1: number, v0: number, v1: number, step = 0.0625) {
  for (let b = b0; b <= b1 + 1e-9; b += step) p.bend(b, v0 + ((v1 - v0) * (b - b0)) / (b1 - b0));
}

/** 旋律を小節ごとに置く。scoop は 2 小節ごとの頭をしゃくり上げ、長い音にはビブラート */
function melody(
  p: Part,
  bar0: number,
  bars: readonly string[],
  o: { tr?: number; v?: number; legato?: number; scoop?: boolean; vib?: boolean } = {},
) {
  const tr = o.tr ?? 0,
    v = o.v ?? 100,
    lg = o.legato ?? 0.92;
  bars.forEach((line, i) => {
    let pos = at(bar0 + i);
    line.split(' ').forEach((tok, k) => {
      const [name, ds] = tok.split(':'),
        d = Number(ds);
      if (name !== 'r') {
        const f = pos % 1,
          acc = f === 0 ? 6 : f === 0.5 ? 0 : -6;
        if (o.scoop && k === 0 && i % 2 === 0) {
          p.bend(pos - 0.02, -0.35);
          bendRamp(p, pos, pos + 0.125, -0.35, 0, 0.03125);
        }
        p.note(pos, d * lg, nn(name) + tr, v + acc);
        if (o.vib && d >= 1) {
          const end = pos + d * lg;
          for (let t = pos + 0.375; t < end; t += 0.0625)
            p.bend(t, 0.06 * Math.sin(2 * Math.PI * 2.4 * (t - pos - 0.375)));
          p.bend(end, 0);
        }
      }
      pos += d;
    });
    if (Math.abs(pos - at(bar0 + i + 1)) > 1e-9) throw new Error(`小節の長さが 4 拍ではありません: ${line}`);
  });
}

/** 低い窓の中で和音を並べる（窓の中で転回形が自然に変わる） */
const voicing = (c: readonly number[], lo: number) =>
  c.map((x) => lo + ((((x - lo) % 12) + 12) % 12)).sort((a, b) => a - b);
/** 三和音の音を lo から上へ count 個 */
function tonesUp(c: readonly number[], lo: number, count: number) {
  const out: number[] = [];
  for (let n = lo; out.length < count; n++) if (c.slice(0, 3).includes(n % 12)) out.push(n);
  return out;
}
const bassRoot = (c: readonly number[]) => 33 + ((((c[0] - 33) % 12) + 12) % 12);

export default function build(): Uint8Array {
  const s = new Song('Neon Circuit', 126, { seed: 7 });
  s.jitter = 0.007;
  s.vj = 5;
  const lead = s.part('Saw Lead', 0, 81, 108, 64),
    bass = s.part('Synth Bass', 1, 39, 120, 64),
    pad = s.part('Synth Pad', 2, 89, 74, 64),
    arp = s.part('Arpeggio', 3, 83, 120, 90),
    sq = s.part('Square Lead', 4, 80, 112, 42),
    fx = s.part('FX', 7, 122, 70, 64),
    dr = s.part('Drums', 9, 0, 127, 64);
  for (const p of [lead, bass, pad, arp, sq, fx]) p.cc(0, 11, 127);

  // 和声の表（小節 1〜113）
  const H: Bar[] = [
    ...prog(A), // 1–8 前奏
    ...prog(A), // 9–16
    ...prog(A), // 17–24
    ...prog(A), // 25–32
    ...prog(A), // 33–40 ドロップ
    ...prog(A), // 41–48
    ...prog(B), // 49–56 中間部
    ...prog(B), // 57–64
    ...prog(['Fmaj7', 'Fmaj7', 'G', 'G', 'Em7', 'Em7', 'Am7', 'Am7']), // 65–72 ブレイクダウン
    ...prog(['Fmaj7', 'Fmaj7', 'G', 'G', 'Em7', 'Em7']), // 73–78
    ['Esus4', 2],
    ['E7', 2], // 79–80 ロ短調の属和音
    ...prog(A, 2), // 81–88 再ドロップ（ロ短調）
    ...prog(A, 2), // 89–96
    ...prog(B, 2), // 97–104 終わりへ
    ...prog(['Am7', 'Fmaj7', 'Cadd9', 'G', 'Am7', 'Fmaj7', 'Em7', 'E7'], 2), // 105–112
    ['Am7', 2], // 113 最後の和音
  ];
  const chordAt = (bar: number) => pcs(H[bar - 1]);

  // ---- ドラム ----
  const KICK = 36,
    CLAP = 39,
    SNARE = 40,
    CHH = 42,
    OHH = 46,
    CRASH = 49,
    RIDE = 51;
  interface Kit {
    kick?: boolean;
    clap?: boolean;
    oh?: boolean;
    ch16?: boolean;
    ride?: boolean;
    fill?: 'snare' | 'tom';
  }
  const drumBar = (bar: number, k: Kit) => {
    const b = at(bar);
    for (let q = 0; q < 4; q++) {
      const fillHere = k.fill && q === 3;
      if (k.kick) dr.note(b + q, 0.25, KICK, q % 2 ? 114 : 122);
      if (k.clap && q % 2 === 1 && !fillHere) dr.note(b + q, 0.25, CLAP, 98);
      if (k.oh) dr.note(b + q + 0.5, 0.2, OHH, 76);
      if (k.ch16) {
        dr.note(b + q + 0.25, 0.1, CHH, 50);
        if (!k.oh) dr.note(b + q + 0.5, 0.1, CHH, 66);
        dr.note(b + q + 0.75, 0.1, CHH, 58);
      }
      if (k.ride) dr.note(b + q, 0.5, RIDE, q % 2 ? 62 : 70);
    }
    for (let i = 0; i < 4 && k.fill; i++) {
      if (k.fill === 'snare') dr.note(b + 3 + i * 0.25, 0.2, SNARE, 72 + i * 11);
      else dr.note(b + 3 + i * 0.25, 0.2, [50, 48, 47, 45][i], 92 + i * 5);
    }
  };
  const crash = (bar: number, v = 100) => dr.note(at(bar), 2, CRASH, v);
  /** スネアの連打（4 分 → 8 分 → 16 分 → 32 分）。最後の小節は 3.5 拍で切る */
  const roll = (bar0: number) => {
    const steps = [1, 0.5, 0.25, 0.125];
    for (let i = 0; i < 4; i++) {
      const b = at(bar0 + i),
        len = i === 3 ? 3.5 : 4;
      for (let x = 0; x < len - 1e-9; x += steps[i]) {
        const t = (i * 4 + x) / 15.5;
        dr.note(b + x, 0.1, SNARE, 44 + 74 * t, { vj: 3 });
      }
    }
  };
  /** 効果音の上昇（ノイズを持ち上げる）と下降 */
  const riser = (bar0: number) => {
    const b0 = at(bar0),
      b1 = at(bar0 + 3, 3.5);
    fx.bend(b0 - 0.05, 0);
    fx.note(b0, b1 - b0, nn('E5'), 96, { jitter: 0 });
    fx.ramp(11, b0, b1, 25, 127, 0.25);
    bendRamp(fx, b0, b1, 0, 1, 0.25);
  };
  const fall = (bar: number) => {
    const b0 = at(bar);
    fx.bend(b0 - 0.02, 0.6);
    fx.cc(b0 - 0.02, 11, 120);
    fx.note(b0, 6, nn('E5'), 90, { jitter: 0 });
    bendRamp(fx, b0, b0 + 6, 0.6, -1, 0.25);
    fx.ramp(11, b0 + 1, b0 + 6, 120, 0, 0.25);
  };

  // 前奏とビルドアップ
  for (let bar = 9; bar <= 32; bar++) {
    const k: Kit = { kick: bar < 32 };
    if (bar >= 13 && bar < 32) k.oh = true;
    if (bar >= 17 && bar < 32) k.ch16 = true;
    if (bar >= 25 && bar < 29) k.clap = true;
    if (bar === 16 || bar === 24) k.fill = 'snare';
    drumBar(bar, k);
  }
  crash(9, 84);
  crash(17, 92);
  crash(25, 96);
  roll(29);
  riser(29);
  // ドロップ 1
  for (let bar = 33; bar <= 48; bar++)
    drumBar(bar, {
      kick: true,
      clap: true,
      oh: true,
      ch16: bar >= 41,
      fill: bar === 40 ? 'snare' : bar === 48 ? 'tom' : undefined,
    });
  crash(33, 112);
  crash(41, 100);
  fall(33);
  // 中間部: ライドとクラップ、クローズのハイハットは抜く
  for (let bar = 49; bar <= 64; bar++)
    drumBar(bar, {
      kick: true,
      clap: true,
      oh: true,
      ride: true,
      fill: bar === 56 ? 'snare' : bar === 64 ? 'tom' : undefined,
    });
  crash(49, 104);
  crash(57, 98);
  // ブレイクダウン（キックなし）。最後の 4 小節で連打と上昇
  crash(65, 90);
  roll(77);
  riser(77);
  // 再ドロップ（ロ短調）
  for (let bar = 81; bar <= 96; bar++)
    drumBar(bar, {
      kick: true,
      clap: true,
      oh: true,
      ch16: true,
      ride: bar >= 89,
      fill: bar === 88 ? 'snare' : bar === 96 ? 'tom' : undefined,
    });
  crash(81, 116);
  crash(89, 104);
  fall(81);
  // 終わり: パートを抜いていく
  for (let bar = 97; bar <= 112; bar++)
    drumBar(bar, {
      kick: bar <= 108,
      clap: bar <= 104,
      oh: bar <= 110,
      ch16: bar <= 106,
      fill: bar === 104 ? 'snare' : undefined,
    });
  crash(97, 104);
  crash(105, 88);
  dr.note(at(113), 3, CRASH, 80);

  // ---- アルペジオ（16 分。6 音の周期で小節をまたいでずれていく） ----
  const ARP = [0, 1, 2, 3, 2, 1];
  let step = 0;
  const arpBar = (bar: number, lo: number, v: number, o: { echo?: boolean; cut?: number } = {}) => {
    const tones = tonesUp(chordAt(bar), lo, 4),
      b = at(bar),
      len = o.cut ?? 16;
    for (let i = 0; i < len; i++, step++) {
      const n = tones[ARP[step % 6]],
        vv = v + (i % 4 === 0 ? 8 : i % 2 === 0 ? 0 : -8);
      arp.note(b + i * 0.25, 0.2, n, vv);
      if (o.echo && i % 2 === 0) arp.note(b + i * 0.25 + 0.75, 0.2, n + 12, vv * 0.45);
    }
  };
  for (let bar = 1; bar <= 32; bar++) arpBar(bar, 64, 94, { cut: bar === 32 ? 14 : 16 });
  arp.ramp(11, 0, at(9), 34, 112, 0.25);
  arp.ramp(11, at(29), at(32, 3.5), 112, 127, 0.25);
  arp.cc(at(33), 11, 100);
  for (let bar = 33; bar <= 48; bar++) arpBar(bar, 72, 86);
  for (let bar = 49; bar <= 64; bar++) arpBar(bar, 76, 82);
  // ブレイクダウン: 鐘のような音色に替え、2 小節ごとにフィルタを開け閉めするように
  arp.program(at(65) - 0.1, 98);
  arp.program(at(81) - 0.1, 83);
  for (let bar = 65; bar <= 80; bar++) arpBar(bar, 69, 70, { echo: bar < 77, cut: bar === 80 ? 14 : 16 });
  for (let bar = 65; bar < 77; bar += 2) {
    arp.ramp(11, at(bar), at(bar + 1), 40, 120, 0.25);
    arp.ramp(11, at(bar + 1, 0.25), at(bar + 2, -0.25), 120, 60, 0.25);
  }
  arp.ramp(11, at(77), at(80, 3.5), 60, 127, 0.25);
  arp.cc(at(81), 11, 100);
  for (let bar = 81; bar <= 96; bar++) arpBar(bar, 74, 86);
  arp.cc(at(97), 11, 110);
  for (let bar = 97; bar <= 112; bar++) arpBar(bar, 69, 90);
  arp.ramp(11, at(109), at(112, 4), 110, 50, 0.25);
  arp.cc(at(113) - 0.1, 11, 90);
  arp.note(at(113), 3, nn('B5'), 76);

  // ---- パッド ----
  const padBar = (bar: number, v: number, len = 3.9) =>
    pad.chord(at(bar), len, voicing(chordAt(bar), 57), v, { vj: 3 });
  /** キックに合わせて CC11 を沈める（サイドチェインの代わり） */
  const pump = (bar0: number, bar1: number, lo = 72, hi = 120) => {
    for (let b = at(bar0); b < at(bar1 + 1); b++) pad.ramp(11, b, b + 0.5, lo, hi, 0.125);
  };
  for (let bar = 25; bar <= 31; bar++) padBar(bar, 70);
  padBar(32, 70, 3.4);
  pad.ramp(11, at(25), at(32), 50, 112, 0.25);
  for (let bar = 33; bar <= 64; bar++) padBar(bar, 72);
  pump(33, 64);
  // ブレイクダウンは音色を替え、2 小節ずつ伸ばす
  pad.program(at(65) - 0.1, 95);
  pad.cc(at(65) - 0.1, 11, 70);
  for (let bar = 65; bar < 79; bar += 2) pad.chord(at(bar), 7.8, voicing(chordAt(bar), 57), 78, { vj: 3 });
  padBar(79, 80);
  padBar(80, 82, 3.4);
  for (let bar = 65; bar < 77; bar += 2) {
    pad.ramp(11, at(bar), at(bar + 1), 70, 124, 0.25);
    pad.ramp(11, at(bar + 1, 0.25), at(bar + 2, -0.25), 124, 80, 0.25);
  }
  pad.ramp(11, at(77), at(80, 3.4), 90, 124, 0.25);
  pad.program(at(81) - 0.1, 89);
  for (let bar = 81; bar <= 112; bar++) padBar(bar, 72);
  pump(81, 108);
  pad.ramp(11, at(109), at(112, 3), 120, 96, 0.25);
  pad.chord(at(113), 4, [nn('B3'), nn('D4'), nn('F#4'), nn('B4')], 76, { vj: 2 });
  pad.ramp(11, at(113), at(114), 96, 40, 0.25);

  // ---- ベース ----
  const B16 = [0, 0, 12, 0, 0, 0, 12, 0, 0, 0, 12, 0, 0, 7, 12, 7];
  const bass16 = (bar: number, cut = 16) => {
    const r = bassRoot(chordAt(bar)),
      b = at(bar);
    for (let i = 0; i < cut; i++) {
      const v = i % 4 === 2 ? 108 : i % 4 === 0 ? 96 : 80;
      bass.note(b + i * 0.25, 0.18, r + B16[i], v);
    }
  };
  const bass8 = (bar: number, v = 96) => {
    const r = bassRoot(chordAt(bar));
    for (let i = 0; i < 8; i++) bass.note(at(bar) + i * 0.5, 0.4, r + (i % 2 ? 12 : 0), v + (i % 2 ? 6 : 0));
  };
  /** 中間部: 8 分と 16 分 2 つの跳ねる形 */
  const gallop = (bar: number) => {
    const r = bassRoot(chordAt(bar));
    for (let q = 0; q < 4; q++) {
      const b = at(bar) + q;
      bass.note(b, 0.4, r, 100);
      bass.note(b + 0.5, 0.2, r + 12, 90);
      bass.note(b + 0.75, 0.2, q === 3 ? r + 7 : r, 84);
    }
  };
  /** 最後の拍で音を下へ落とす */
  const dive = (bar: number) => {
    const r = bassRoot(chordAt(bar));
    bass.note(at(bar, 3), 0.5, r + 12, 104);
    bendRamp(bass, at(bar, 3.05), at(bar, 3.5), 0, -1, 0.0625);
    bass.bend(at(bar + 1) - 0.1, 0);
  };
  for (let bar = 17; bar <= 20; bar++) bass8(bar, 90);
  for (let bar = 21; bar <= 31; bar++) bass16(bar);
  bass16(32, 12);
  dive(32);
  for (let bar = 33; bar <= 48; bar++) bass16(bar);
  for (let bar = 49; bar <= 64; bar++) gallop(bar);
  bass8(79, 80);
  bass16(80, 12);
  dive(80);
  for (let bar = 81; bar <= 104; bar++) bass16(bar);
  for (let bar = 105; bar <= 108; bar++) bass8(bar, 92);
  bass.note(at(113), 3, nn('B1'), 92);

  // ---- 旋律 ----
  // ビルドアップの終わりで主題を少しだけ見せる
  melody(sq, 29, HOOK.slice(0, 2), { v: 76, legato: 0.6 });
  melody(lead, 33, HOOK, { v: 102, scoop: true, vib: true });
  melody(lead, 41, HOOK2, { v: 104, scoop: true, vib: true });
  // 中間部: 矩形波のリフ。後半はのこぎり波の対旋律を上に重ねる
  const RIFF = [
    [
      [0, 2],
      [3, 1],
      [6, 2],
      [8, 3],
      [10, 2],
      [12, 1],
      [14, 0],
    ],
    [
      [0, 3],
      [2, 2],
      [3, 3],
      [6, 4],
      [8, 3],
      [11, 2],
      [12, 1],
      [14, 2],
    ],
  ] as const;
  const riff = (bar: number, lo: number, v: number) => {
    const t = tonesUp(chordAt(bar), lo, 5);
    for (const [st, ix] of RIFF[bar % 2]) {
      sq.note(at(bar) + st * 0.25, st === 8 ? 0.45 : 0.2, t[ix], v + (st % 4 === 0 ? 8 : 0));
    }
  };
  for (let bar = 49; bar <= 56; bar++) riff(bar, 67, 96);
  for (let bar = 57; bar <= 64; bar++) riff(bar, 60, 88);
  melody(lead, 57, COUNTER, { v: 96, legato: 0.96, scoop: true, vib: true });
  // 再ドロップ: 1 全音上で主題。後半は矩形波が 1 オクターブ下で重なる
  melody(lead, 81, HOOK, { tr: 2, v: 104, scoop: true, vib: true });
  melody(lead, 89, HOOK2, { tr: 2, v: 106, scoop: true, vib: true });
  melody(sq, 89, HOOK2, { tr: -10, v: 84, legato: 0.85 });
  // 終わり: リフだけ残して抜く
  for (let bar = 97; bar <= 104; bar++) riff(bar, 67, bar <= 100 ? 94 : 86);

  return s.bytes();
}
