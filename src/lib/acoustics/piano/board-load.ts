/**
 * 響板の表を用意する。標準の響板の表（public/piano/<種類>.bin）は、使うピアノの分だけを読み、1 度読んだものは持っておく。
 * 厚さと木材を標準から変えたときだけ、変えるための表（<種類>-vary.bin）も読み、Worker（board-worker.ts）で求め直す。
 * 響板の図の形の表（<種類>-shape.bin）は、図を出すときに読む
 */
import { type BoardData, parseBoard } from './board-data';
import { type BoardShape, parseShape } from './board-shape';
import type { Variation } from './board-vary';
import type { VaryIn, VaryOut } from './board-worker';

async function load<T>(name: string, read: (b: ArrayBuffer) => T | Promise<T>): Promise<T> {
  const r = await fetch(`${import.meta.env.BASE_URL}piano/${name}.bin`);
  if (!r.ok) throw new Error(`${r.status}`);
  return read(await r.arrayBuffer());
}
/** 名前ごとに 1 度だけ読む。読み込めなければ失敗し、次に呼んだときに読み直す */
function once<T>(read: (b: ArrayBuffer) => T | Promise<T>): (name: string) => Promise<T> {
  const got = new Map<string, Promise<T>>();
  return (name) => {
    const hit = got.get(name);
    if (hit) return hit;
    const p = load(name, read);
    got.set(name, p);
    p.catch(() => got.delete(name));
    return p;
  };
}
/** 種類 type（PianoType.v）の標準の響板 */
export const standardBoard = once(parseBoard);
const varyTable = once((b) => b);
const shapeTable = once(parseShape);
/** 種類 type の、図に使う形の表 */
export const boardShape = (type: string): Promise<BoardShape> => shapeTable(`${type}-shape`);

/** 厚さと木材を変えた響板のうち、最後に求めたもの */
let made: { id: string; board: BoardData } | null = null,
  worker: Worker | null = null,
  /** 前に頼んだ計算が終わるまで待つ（動かしている間の途中の値を、いくつも続けて計算しない） */
  queue: Promise<unknown> = Promise.resolve();

/** 1 回の計算。Worker を作れなければ、主スレッドで計算する */
async function compute(m: VaryIn): Promise<BoardData> {
  try {
    worker ??= new Worker(new URL('./board-worker.ts', import.meta.url), { type: 'module' });
  } catch {
    const { vary } = await import('./board-worker');
    return vary(m);
  }
  const w = worker;
  return new Promise((done, fail) => {
    w.onmessage = (e: MessageEvent<VaryOut>) => {
      if (e.data) done(e.data);
      else fail(new Error('vary'));
    };
    w.onerror = () => {
      w.terminate();
      if (worker === w) worker = null;
      fail(new Error('vary'));
    };
    w.postMessage(m);
  });
}
/** 種類 type の響板の厚さと木材を v に変えたもの。順番が来たときに live() が false なら計算せずに失敗する */
export async function variedBoard(type: string, v: Variation, live: () => boolean): Promise<BoardData> {
  const id = `${type}|${v.h}|${v.fir}`;
  if (made?.id === id) return made.board;
  const [board, table] = await Promise.all([standardBoard(type), varyTable(`${type}-vary`)]),
    p = queue.then(() => {
      if (!live()) throw new Error('old');
      return compute({ board, table, v });
    });
  queue = p.catch(() => undefined);
  made = { id, board: await p };
  return made.board;
}
