/** 符号化の仕事。I フレームから次の I フレームの前までは、ほかのコマに頼らず順に計算できるので、1 つの仕事にする */
import { type Coded, encodeFrame, type Method, newPic, type Pic } from './codec';

export interface Job {
  method: Method;
  step: number;
  /** 最初のコマの番号 */
  base: number;
  src: readonly Pic[];
}
/** 1 コマ分の結果 */
export interface Done {
  method: Method;
  n: number;
  coded: Coded;
  /** 復号した画像 */
  rec: Pic;
}

/** コマごとに記録するときは、どのコマも前のコマに依存しない。まとめて渡すコマ数 */
const INTRA_CHUNK = 5;
/** 映像を仕事に分ける */
export function jobsOf(src: readonly Pic[], method: Method, step: number, gop: number): Job[] {
  const size = method === 'intra' ? INTRA_CHUNK : gop,
    out: Job[] = [];
  for (let base = 0; base < src.length; base += size)
    out.push({ method, step, base, src: src.slice(base, base + size) });
  return out;
}

/** 1 コマずつ計算する。coef は場所を取り、画面では使わないので空にして返す */
export function* runJob(j: Job): Generator<Done> {
  const none = new Int16Array(0);
  let rec: Pic | null = null,
    mv: Int16Array | null = null;
  for (const [i, src] of j.src.entries()) {
    const out = newPic(src.w, src.h),
      coded = encodeFrame(src, j.method === 'intra' ? null : rec, mv, j, out);
    yield { method: j.method, n: j.base + i, coded: { ...coded, coef: none }, rec: out };
    rec = out;
    mv = coded.mv;
  }
}
