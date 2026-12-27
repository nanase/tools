/** 受信アンテナの受け方（8 の字か無指向）。DOM に依存しない */

/** 受信アンテナ。kind が bar（バーアンテナ）か loop（ループアンテナ）なら 8 の字、ほかは無指向。deg は向き（北から時計回りの度） */
export interface RxAnt {
  kind: string;
  deg: number;
}

/**
 * 8 の字の谷の深さの下限 [振幅の比]（−25 dB）。
 * 実際のバーアンテナの谷は、電界の拾い込みや空間波の偏波で 20〜30 dB ほどにとどまるため（目安）
 */
export const NULL_FLOOR = 10 ** (-25 / 20);

/** 受け方を決めるのに要る分（鍵は省ける） */
export type AntLike = Partial<RxAnt> | null | undefined;

const isFigure8 = (ant: AntLike): boolean => !!ant && (ant.kind === 'bar' || ant.kind === 'loop');

/**
 * 電波の来る向き deg [度] での受け方 [振幅の比] を返す。無指向は 1。
 * 8 の字の ant.deg はバーの軸（ループは面の法線）の向きで、軸を電波の来る向きへ向けると最も弱く、真横で最も強い: |sin(deg − ant.deg)|。
 * 谷は NULL_FLOOR で打ち切る
 */
export function pattern(ant: AntLike, deg: number): number {
  if (!ant || !isFigure8(ant)) return 1;
  return Math.max(NULL_FLOOR, Math.abs(Math.sin(((deg - (ant.deg || 0)) * Math.PI) / 180)));
}

/** 四方から来る雑音（大気雑音・人工雑音）を受ける、平均の電力の比を返す。8 の字は sin² の平均で 1/2 */
export const diffuse = (ant: AntLike): number => (isFigure8(ant) ? 0.5 : 1);
