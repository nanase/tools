/** ファイルを壊し、戻した音のどこが変わったかを調べる */
import { mulberry32 } from '@lib/num/rng';
import { byteAt, type Fmt, FS, play, type Src } from './model';
import { FRAME } from './mp3dec';

export type Tool = 'flip' | 'set' | 'del' | 'gap' | 'head';
/** 傷 1 つ。t は音の時刻 [サンプル] で、どの形式でも同じ時刻のデータを壊す */
export interface Hurt {
  k: Tool;
  t: number;
}
export interface Broken {
  bytes: Uint8Array;
  /** 壊した所。元のファイルのバイトの範囲 */
  hits: [number, number][];
  /** PCM で、抜けた分だけ後ろの音がずれる量の候補 [サンプル] */
  shifts: number[];
}
/** 反転するビット。PCM は上の桁、ADPCM は差の大きさの桁にして、変化が見えるようにする */
const BIT: Readonly<Record<Fmt, number>> = { pcm: 6, adpcm: 2, mp3: 4 };
/** まとめて抜く長さ [サンプル] */
export const GAP = Math.round(0.1 * FS);

export function hurtAll(s: Src, list: readonly Hurt[]): Broken {
  const b = s.bytes.slice(),
    hits: [number, number][] = [],
    cuts: [number, number][] = [],
    flipped = new Set<number>();
  list.forEach(({ k, t }, i) => {
    const p = byteAt(s, t);
    if (k === 'head') {
      /* サンプリング周波数の 1 ビット。WAV は 44100 が 35908 に、MP3 は最初のフレームの 44.1 kHz が 48 kHz になる */
      const o = s.fmt === 'mp3' ? 2 : 25;
      b[o] = s.bytes[o] ^ (s.fmt === 'mp3' ? 4 : 32);
      hits.push([o, o + 1]);
    } else if (k === 'flip') {
      const q = s.fmt === 'pcm' ? p + 1 : p;
      /* 同じ所を 2 度なぞっても元に戻さない */
      if (flipped.has(q)) return;
      flipped.add(q);
      b[q] ^= 1 << BIT[s.fmt];
      hits.push([q, q + 1]);
    } else if (k === 'set') {
      const r = mulberry32(i * 31 + 7),
        e = Math.min(b.length, p + 4);
      for (let j = p; j < e; j++) b[j] = Math.floor(r() * 256);
      hits.push([p, e]);
    } else cuts.push([p, k === 'del' ? p + 1 : byteAt(s, Math.min(s.clean.length - 1, t + GAP))]);
  });
  /* 重なる欠落を 1 つにまとめる */
  cuts.sort((x, z) => x[0] - z[0]);
  const gone: [number, number][] = [];
  for (const c of cuts) {
    const l = gone.at(-1);
    if (l && c[0] < l[1]) l[1] = Math.max(l[1], c[1]);
    else gone.push([...c]);
  }
  const shifts: number[] = [];
  let sum = 0,
    w = 0,
    from = 0;
  for (const [x, z] of gone) {
    b.copyWithin(w, from, x);
    w += x - from;
    from = z;
    sum += z - x;
    if (s.fmt === 'pcm' && sum % 2 === 0) shifts.push(-sum / 2);
  }
  b.copyWithin(w, from);
  return { bytes: b.subarray(0, b.length - sum), hits: [...hits, ...gone], shifts };
}

/** 0 元のまま、1 音は同じで時刻だけがずれた、2 崩れた、3 音がない */
export type State = 0 | 1 | 2 | 3;
export interface Span {
  t0: number;
  t1: number;
  st: State;
}
export interface Result extends Broken {
  /** 壊したファイルを戻した音 */
  y: Float32Array;
  spans: Span[];
}
const EPS = 1.2e-4;
/** 崩れた所の間がこれより短ければ、続いているとみなす [サンプル] */
const JOIN = 320;
/** 時刻だけがずれたとみなすのに、元の音と同じでなければならない長さ [サンプル] */
const SAME = 1100;

export function judge(s: Src, b: Broken): Result {
  const y = play(s.fmt, b.bytes),
    c = s.clean,
    n = c.length,
    /* MP3 は、読めずに飛ばしたフレームの分だけずれる */
    shifts =
      s.fmt === 'mp3'
        ? Array.from({ length: Math.max(0, Math.round((n - y.length) / FRAME)) }, (_, k) => -(k + 1) * FRAME)
        : b.shifts,
    raw: Span[] = [],
    add = (to: Span[], t0: number, t1: number, st: State): void => {
      const l = to.at(-1);
      if (l && l.st === st) l.t1 = t1;
      else to.push({ t0, t1, st });
    },
    diff = (k: number, d: number): boolean => Math.abs(y[k] - (c[k - d] ?? 9)) > EPS,
    slid = (i: number): number | undefined =>
      shifts.find((d) => {
        for (let k = i, e = Math.min(y.length, i + SAME); k < e; k += 7) if (diff(k, d)) return false;
        return true;
      });
  let i = 0;
  while (i < n) {
    if (i >= y.length) {
      add(raw, i, n, 3);
      break;
    }
    if (!diff(i, 0)) {
      add(raw, i, ++i, 0);
      continue;
    }
    const d = slid(i);
    if (d === undefined) {
      add(raw, i, ++i, 2);
      continue;
    }
    let k = i;
    while (k < n && k < y.length && !diff(k, d)) k++;
    /* 飛び飛びに比べたので、最初の 1 つで食い違うことがある */
    k = Math.max(k, i + 1);
    add(raw, i, k, 1);
    i = k;
  }
  /* 偶然元と同じになった短い所をつなぐ */
  const spans: Span[] = [];
  raw.forEach((p, k) => {
    const mend = p.st === 0 && p.t1 - p.t0 < JOIN && spans.at(-1)?.st === 2 && raw[k + 1]?.st === 2;
    add(spans, p.t0, p.t1, mend ? 2 : p.st);
  });
  return { ...b, y, spans };
}
/** t0 から t1 までのうち、崩れたか音がない割合（0〜1） */
export function ratio(spans: readonly Span[], t0: number, t1: number): number {
  let n = 0;
  for (const p of spans) if (p.st > 1) n += Math.max(0, Math.min(t1, p.t1) - Math.max(t0, p.t0));
  return n / (t1 - t0);
}
