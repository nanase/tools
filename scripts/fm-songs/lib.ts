/**
 * FMシンセサイザの同梱曲を作るための部品（SMF を書く・パート・音・コントロールチェンジ・テンポ）。
 * 曲ごとのファイル（scripts/fm-songs/<id>.ts）が使い、scripts/fm-synthesizer-songs.ts が .mid に書き出す。
 * 時刻はすべて 4 分音符を 1 とする拍で書く
 */

import { type Ev, smf, text, vlq } from '../lib/smf';

const meta = (b: number, type: number, data: number[]): Ev => ({
  b,
  o: 0,
  bytes: [0xff, type, ...vlq(data.length), ...data],
});

/** 決まった乱数（0〜1）。seed ごとに同じ列を返す */
export function rng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** 音名をノート番号に（'C4' = 60、'F#3'、'Bb2'） */
export function nn(name: string): number {
  const m = /^([A-Ga-g])([#b]*)(-?\d)$/.exec(name);
  if (!m) throw new Error(`音名が読めません: ${name}`);
  const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1].toUpperCase() as 'C'];
  let acc = 0;
  for (const c of m[2]) acc += c === '#' ? 1 : -1;
  return (Number(m[3]) + 1) * 12 + base + acc;
}

export interface NoteOpts {
  /** 拍のゆらぎ（拍、±）。省けば曲の既定 */
  jitter?: number;
  /** ベロシティのゆらぎ（±）。省けば曲の既定 */
  vj?: number;
}

/** パート（1 つのトラック・1 つのチャンネル） */
export class Part {
  readonly ev: Ev[] = [];
  constructor(
    readonly song: Song,
    readonly name: string,
    readonly ch: number,
    readonly prog: number,
    vol: number,
    pan: number,
  ) {
    this.ev.push(meta(0, 0x03, text(name)));
    if (ch !== 9) this.ev.push({ b: 0, o: 1, bytes: [0xc0 | ch, prog] });
    this.ev.push({ b: 0, o: 2, bytes: [0xb0 | ch, 7, vol] }, { b: 0, o: 2, bytes: [0xb0 | ch, 10, pan] });
  }
  /** 音を足す。b は拍、d は長さ（拍）、n はノート番号、v はベロシティ（1〜127） */
  note(b: number, d: number, n: number, v: number, o: NoteOpts = {}): this {
    const r = this.song.rnd,
      jit = o.jitter ?? this.song.jitter,
      vj = o.vj ?? this.song.vj,
      bb = Math.max(0, b + (jit ? (r() - 0.5) * 2 * jit : 0)),
      vel = Math.max(1, Math.min(127, Math.round(v + (vj ? (r() - 0.5) * 2 * vj : 0)))),
      nn = Math.max(0, Math.min(127, Math.round(n)));
    this.ev.push(
      { b: bb, o: 4, bytes: [0x90 | this.ch, nn, vel] },
      { b: bb + Math.max(0.01, d), o: 3, bytes: [0x80 | this.ch, nn, 0] },
    );
    return this;
  }
  /**
   * 同じ高さの次の音が鳴る前に、前の音を離す。
   * 音源は離す知らせで同じ高さの音をすべて離すので、ゆらぎで前後が入れ替わると、次の音が鳴ってすぐ消える。
   * ほぼ同時に鳴る音（和音と旋律の重なりや、やまびこ）は続く音と見なさない
   */
  trimRepeats(): void {
    const GAP = 0.02,
      SAME = 0.1,
      ons = new Map<number, number[]>();
    for (const e of this.ev) if (e.bytes[0] >> 4 === 9) ons.set(e.bytes[1], [...(ons.get(e.bytes[1]) ?? []), e.b]);
    for (let i = 1; i < this.ev.length; i++) {
      /* note() はノートオンのすぐ後にノートオフを置く */
      const on = this.ev[i - 1],
        off = this.ev[i];
      if (on.bytes[0] >> 4 !== 9 || off.bytes[0] >> 4 !== 8) continue;
      const next = Math.min(...(ons.get(on.bytes[1]) ?? []).filter((b) => b > on.b + SAME));
      if (off.b > next - GAP) this.ev[i] = { ...off, b: next - GAP };
    }
  }
  /** 和音（同じ拍・長さ・ベロシティ） */
  chord(b: number, d: number, ns: readonly number[], v: number, o: NoteOpts = {}): this {
    for (const n of ns) this.note(b, d, n, v, o);
    return this;
  }
  /** コントロールチェンジ（7 音量・10 定位・11 エクスプレッション・64 ダンパー） */
  cc(b: number, num: number, v: number): this {
    this.ev.push({ b, o: 2, bytes: [0xb0 | this.ch, num, Math.max(0, Math.min(127, Math.round(v)))] });
    return this;
  }
  /** CC を b0 から b1 まで直線で変える（step 拍ごと） */
  ramp(num: number, b0: number, b1: number, v0: number, v1: number, step = 0.125): this {
    for (let b = b0; b <= b1 + 1e-9; b += step) this.cc(b, num, v0 + ((v1 - v0) * (b - b0)) / (b1 - b0 || 1));
    return this;
  }
  /** ピッチベンド（−1〜1、幅は ±2 半音） */
  bend(b: number, v: number): this {
    const x = Math.max(0, Math.min(16383, Math.round(8192 + v * 8191)));
    this.ev.push({ b, o: 2, bytes: [0xe0 | this.ch, x & 127, x >> 7] });
    return this;
  }
  /** プログラムチェンジ（曲の途中で音色を替える） */
  program(b: number, prog: number): this {
    this.ev.push({ b, o: 1, bytes: [0xc0 | this.ch, prog] });
    return this;
  }
}

/** 曲 */
export class Song {
  readonly parts: Part[] = [];
  readonly cond: Ev[] = [];
  readonly rnd: () => number;
  /** 音の拍とベロシティの既定のゆらぎ */
  jitter = 0;
  vj = 0;
  constructor(
    readonly title: string,
    bpm: number,
    opts: { seed?: number; num?: number; den?: number } = {},
  ) {
    this.rnd = rng(opts.seed ?? 1);
    this.cond.push(meta(0, 0x03, text(title)));
    this.tempo(0, bpm);
    this.sig(0, opts.num ?? 4, opts.den ?? 4);
  }
  /** パートを足す。ch は 0〜15（9 は打楽器）、prog は GM のプログラム番号 0〜127、vol は CC7、pan は CC10（64 が中央） */
  part(name: string, ch: number, prog: number, vol = 100, pan = 64): Part {
    const p = new Part(this, name, ch, prog, vol, pan);
    this.parts.push(p);
    return p;
  }
  tempo(b: number, bpm: number): this {
    const us = Math.round(60e6 / bpm);
    this.cond.push(meta(b, 0x51, [(us >> 16) & 255, (us >> 8) & 255, us & 255]));
    return this;
  }
  /** 拍子（分母は 2 の累乗） */
  sig(b: number, num: number, den: number): this {
    this.cond.push(meta(b, 0x58, [num, Math.log2(den), 24, 8]));
    return this;
  }
  /** テンポを b0 から b1 まで直線で変える（リタルダンドなど） */
  tempoRamp(b0: number, b1: number, bpm0: number, bpm1: number, step = 0.5): this {
    for (let b = b0; b <= b1 + 1e-9; b += step) this.tempo(b, bpm0 + ((bpm1 - bpm0) * (b - b0)) / (b1 - b0 || 1));
    return this;
  }
  /** SMF（フォーマット 1） */
  bytes(): Uint8Array {
    /* 打楽器は離す知らせで止まらないので、そのままにする */
    for (const p of this.parts) if (p.ch !== 9) p.trimRepeats();
    return smf([this.cond, ...this.parts.map((p) => p.ev)]);
  }
}

/** 同梱曲の情報（songs/index.ts の SONGS に写す） */
export interface SongMeta {
  /** 曲の id（ファイル名 <id>.mid と select の値） */
  id: string;
  /** 画面の曲名 */
  name: string;
  /** ジャンル */
  genre: string;
  /** 「出典」パネルの説明（パートの楽器を書く） */
  credit: string;
}
