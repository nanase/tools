/**
 * 楽譜から演奏を組み立てる規則のうち、楽器のページで共有するもの（DOM に依存しない）:
 * 強弱記号とベロシティ・音量、スラー、テンポの表、フレーズの弧、調の中の隣の音（ヴァイオリンとトランペット）と、
 * ベロシティから強さの倍率（ピアノとギター）
 */
import type { Smf } from './smf';

const EPS = 1e-6;

/** 強弱記号の目安のベロシティ */
const DYN_VEL: readonly (readonly [string, number])[] = [
  ['ppp', 16],
  ['pp', 33],
  ['p', 49],
  ['mp', 64],
  ['mf', 80],
  ['f', 96],
  ['ff', 112],
  ['fff', 127],
];

/** ベロシティに最も近い強弱記号 */
export function dynOf(v: number): string {
  let best = DYN_VEL[0];
  for (const x of DYN_VEL) if (Math.abs(x[1] - v) < Math.abs(best[1] - v)) best = x;
  return best[0];
}

/** ベロシティの比を、強さ（ハンマーの速さ・弦を引く量）の比にするときの指数 */
const DYN_EXP = 1.5;

/**
 * 曲の強弱: 音符のベロシティを、曲の中央値に対する比にして、強さの倍率にする。楽譜から付けたベロシティは
 * 松葉の幅が一律に大きい（LilyPond では pp から mf を超える）ので、比をそのまま使わず DYN_EXP 乗に縮める。
 * ベロシティのない音符があれば null
 */
export function dynamics(notes: readonly { readonly v?: number }[]): Float64Array | null {
  const vs = notes.map((x) => x.v ?? 0);
  if (vs.some((v) => v <= 0)) return null;
  const mid = [...vs].sort((a, b) => a - b)[vs.length >> 1];
  return Float64Array.from(vs, (v) => (v / mid) ** DYN_EXP);
}

/** スラーを付ける: すき間のない音を同じ拍の中でだけつなぐ（ひとつながりが 2 音以上のときだけ） */
export function slurs<T extends { t: number; d: number; slurOn: boolean; slurOff: boolean }>(voice: T[]): void {
  let start = 0;
  const close = (end: number) => {
    if (end > start) {
      voice[start].slurOn = true;
      voice[end].slurOff = true;
    }
  };
  for (let i = 1; i < voice.length; i++) {
    const a = voice[i - 1],
      b = voice[i],
      tied = b.t - (a.t + a.d) < 0.1 * a.d && Math.floor(b.t + EPS) === Math.floor(voice[start].t + EPS);
    if (!tied) {
      close(i - 1);
      start = i;
    }
  }
  if (voice.length) close(voice.length - 1);
}

/** テンポの比の表を、[拍, 4 分音符 / 分] に直す */
export const qpmMapOf = (smf: Smf): [number, number][] => smf.tempo.map(([b, r]) => [b, smf.bpm * r]);

/** 強弱の記号 → 音量の目安 [dB]（mf = 0） */
export const DYN_DB: Record<string, number> = {
  ppp: -16,
  pp: -12,
  p: -7,
  mp: -3,
  mf: 0,
  f: 5,
  ff: 9,
  fff: 12,
  fz: 6,
  sf: 6,
  sfz: 6,
};

/** フレーズの弧: x ∈ [0,1] で 0 から上がり、0.65 で最大 1、1 で 0 に戻る（頂点を後ろに寄せた正弦） */
export const arch = (x: number): number => Math.sin(Math.PI * Math.min(1, Math.max(0, x)) ** 1.61);

/** 調号（♭ の数。負なら ♯）から、音階の段ごとの半音のずれ */
export function keyAlt(flats: number): number[] {
  const alt = [0, 0, 0, 0, 0, 0, 0],
    FL = [6, 2, 5, 1, 4, 0, 3],
    SH = [3, 0, 4, 1, 5, 2, 6];
  if (flats > 0) for (let k = 0; k < flats; k++) alt[FL[k]] = -1;
  else for (let k = 0; k < -flats; k++) alt[SH[k]] = 1;
  return alt;
}
const SEMI = [0, 2, 4, 5, 7, 9, 11];
/** 音 n の、調の中での上の隣の音（臨時記号の付いた音は、最も近い段として扱う） */
export function upperNeighbor(n: number, alt: readonly number[]): number {
  const pc = ((n % 12) + 12) % 12;
  let step = 0,
    best = 99;
  for (let k = 0; k < 7; k++) {
    const q = (((SEMI[k] + alt[k]) % 12) + 12) % 12,
      d = Math.min((pc - q + 12) % 12, (q - pc + 12) % 12);
    if (d < best) {
      best = d;
      step = k;
    }
  }
  const up = (step + 1) % 7,
    target = (((SEMI[up] + alt[up]) % 12) + 12) % 12;
  let u = n + 1;
  while (((u % 12) + 12) % 12 !== target) u++;
  return u;
}
