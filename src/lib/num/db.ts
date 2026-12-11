/**
 * dB との変換。振幅（電圧・音圧）は 20·log10、パワー（エネルギー）は 10·log10。
 * dB への変換は 0 の扱いごとに名前を分けてある（式が違えば結果の最下位ビットや 0 の値が変わるので、1 つに寄せない）
 *
 * - 名前なし（ampDb・powerDb）: 0 を足さない。0 は −∞、負は NaN
 * - Plus: 入力に下駄 eps を足してから変換する。0 は 20·log10(eps) や 10·log10(eps)
 * - Floor: 入力を下限 floor で止めてから変換する
 * - toDb は Plus の eps が 1e-20 のもの（スペクトル表示で前からある名前）。snrDb は誤差が 0 以下のとき +∞ を返す
 *
 * dB からの変換は dbToAmp・dbToPower
 */

/** 振幅を dB にする（0 は −∞） */
export const ampDb = (a: number): number => 20 * Math.log10(a);
/** パワーを dB にする（0 は −∞） */
export const powerDb = (p: number): number => 10 * Math.log10(p);

/** 振幅に eps を足して dB にする */
export const ampDbPlus = (a: number, eps: number): number => 20 * Math.log10(a + eps);
/** パワーに eps を足して dB にする */
export const powerDbPlus = (p: number, eps: number): number => 10 * Math.log10(p + eps);

/** 振幅を下限 floor で止めて dB にする */
export const ampDbFloor = (a: number, floor: number): number => 20 * Math.log10(Math.max(a, floor));
/** パワーを下限 floor で止めて dB にする */
export const powerDbFloor = (p: number, floor: number): number => 10 * Math.log10(Math.max(p, floor));

/** パワーを dB にする（0 は −200 dB） */
export const toDb = (p: number): number => 10 * Math.log10(p + 1e-20);

/** 信号と誤差のパワーから SN 比 [dB] を求める。誤差が 0（以下）なら +∞ */
export const snrDb = (ps: number, pe: number): number => (pe > 0 ? 10 * Math.log10(ps / pe) : Number.POSITIVE_INFINITY);

/** dB を振幅の倍率にする */
export const dbToAmp = (db: number): number => 10 ** (db / 20);
/** dB をパワーの倍率にする */
export const dbToPower = (db: number): number => 10 ** (db / 10);
