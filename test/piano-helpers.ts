import { readFileSync } from 'node:fs';
import type { Hit } from '../src/lib/acoustics/piano/attack';
import { BoardSound } from '../src/lib/acoustics/piano/board';
import { type BoardData, parseBoard } from '../src/lib/acoustics/piano/board-data';
import { Engine } from '../src/lib/acoustics/piano/engine';
import { makePiano, type Piano, type PianoSpec } from '../src/lib/acoustics/piano/model';
import { type Blow, Rig } from '../src/lib/acoustics/piano/rig';
import { KEY_LO, KEYS, type PianoType, pianoTypeOf } from '../src/lib/acoustics/piano/strings';
import { FS } from './helpers/audio';

type TypeV = PianoType['v'];

/** 1 度作ったものを、ファイルの中で使い回す（中身は書き換えない） */
function memo<A extends readonly (string | number)[], T>(make: (...a: A) => T): (...a: A) => T {
  const made = new Map<string, T>();
  return (...a) => {
    const k = a.join('|'),
      v = made.get(k) ?? make(...a);
    made.set(k, v);
    return v;
  };
}

/** 響板の表のファイル（public/piano/<名前>.bin）の中身。呼ぶたびに新しい ArrayBuffer を返す */
export const boardBuf = (name: string): ArrayBuffer =>
  Uint8Array.from(readFileSync(new URL(`../public/piano/${name}.bin`, import.meta.url))).buffer;
/** 種類 type の標準の響板 */
export const boardOf = memo((type: TypeV): BoardData => parseBoard(boardBuf(type)));
/** 標本化周波数 fs で鳴らす、種類 type の標準の響板 */
export const soundOf = memo((type: TypeV, fs: number): BoardSound => new BoardSound(boardOf(type), fs));
export const specOf = (type: TypeV = 'concert', unison = 1): PianoSpec => ({
  type: pianoTypeOf(type),
  a4: 440,
  stretch: true,
  unison,
  hard: 1,
});
const pianos = memo((type: TypeV, unison: number): Piano => makePiano(specOf(type, unison), soundOf(type, FS).d, FS)),
  rigs = memo(
    (type: TypeV, fs: number, unison: number, id: number) => new Rig(specOf(type, unison), soundOf(type, fs), id),
  );
export const piano = (type: TypeV = 'concert', unison = 1): Piano => pianos(type, unison);
export const P = piano();
/** ピアノ 1 台（弦・響板・共鳴の計算に使う値の全部） */
export const rigOf = (type: TypeV = 'concert', fs = FS, unison = 1, id = 1): Rig => rigs(type, fs, unison, id);

/** ダンパーの上がっている鍵の一覧（strike に渡す形） */
export const freeKeys = (up: 'all' | readonly number[]): Uint8Array =>
  Uint8Array.from({ length: KEYS }, (_, i) => +(up === 'all' || up.includes(i + KEY_LO)));
/** 鍵 key を速さ v で打つ指定。打った鍵のダンパーは上がっている */
export const blow = (key: number, v: number, up: 'all' | readonly number[] = [], o: Partial<Blow> = {}): Blow => ({
  key,
  v,
  soft: false,
  thump: 1,
  free: freeKeys(up === 'all' ? up : [key, ...up]),
  ...o,
});
/** 標準のピアノで鍵を打ったときの、音を出す側へ渡す値 */
export const hitOf = (key: number, v: number, up: 'all' | readonly number[] = [], o: Partial<Blow> = {}): Hit =>
  rigOf().strike(blow(key, v, up, o)).hit;
/** ピアノ r を鳴らす Engine */
export function engineOf(r = rigOf()): Engine {
  const e = new Engine();
  e.setSpec(r.engine);
  return e;
}

/** e を n サンプル鳴らして、左（と、渡せば右）の音を返す。at(i) は 128 サンプルごとの区切りの前に呼ぶ */
export function render(e: Engine, n: number, at?: (i: number) => void, right?: Float32Array): Float32Array {
  const y = new Float32Array(n);
  for (let i = 0; i < n; i += 128) {
    at?.(i);
    e.render(y, i, Math.min(128, n - i), right);
  }
  return y;
}
/** 鍵 key を打って dur 秒ぶん鳴らす（release で鍵を離す時刻、pedal でペダル） */
export function play(key: number, v: number, dur: number, release = Infinity, pedal = false): Float32Array {
  const e = engineOf();
  e.setPedal(pedal);
  e.strike(hitOf(key, v, pedal ? 'all' : []), 1);
  return render(e, Math.round(dur * FS), (i) => {
    if (i / FS >= release && i / FS < release + 128 / FS) e.release(key);
  });
}
/** 周波数 f [Hz] の成分の大きさ（ハン窓を掛けた y[a, b) の振幅） */
export function toneAt(y: ArrayLike<number>, f: number, a = 0, b = y.length, fs = FS): number {
  const w = (2 * Math.PI * f) / fs,
    N = b - a;
  let r = 0,
    i = 0;
  for (let t = 0; t < N; t++) {
    const x = y[a + t] * (1 - Math.cos((2 * Math.PI * t) / N));
    r += x * Math.cos(w * t);
    i -= x * Math.sin(w * t);
  }
  return (2 * Math.hypot(r, i)) / N;
}
/** 2 つの波形の差の最大 ÷ a の最大（長い波形を toEqual で比べると、違ったときの差の表示に時間がかかる） */
export function gap(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let top = 0,
    d = Math.abs(a.length - b.length);
  for (let i = 0; i < a.length; i++) {
    top = Math.max(top, Math.abs(a[i]));
    d = Math.max(d, Math.abs(a[i] - b[i]));
  }
  return d / (top || 1);
}
