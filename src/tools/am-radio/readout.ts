/** 景色の上の数値の並び（電界強度・CNR・空間波・混信・音の SINAD）の値と語。描かずに数と語だけを返す。DOM に依存しない */
import { pattern } from './antenna';
import type { ReceptionParams } from './reception';
import type { Solved } from './setup';

const db = (x: number): number => 20 * Math.log10(Math.max(x, 1e-9));

/** 空間波の語 */
export type SkyWord = 'D 層で吸収' | '弱い' | '地上波より弱い' | '空間波だけ' | 'フェージング';
/** いちばん強い混信の局の種類 */
export type IntfKind = '' | '同じ周波数' | '隣の局';
/** 音の SINAD の段階 */
export type Grade = '良好' | 'やや雑音' | '聞きにくい' | '聴取困難';

/** 数値の並びの値。warn の付くものは、目立たせる印 */
export interface Readout {
  /** 電界強度 [dBµV/m] */
  E: number;
  /** CNR [dB]（家電の雑音と雷の空電の平均の電力も含める） */
  cnr: number;
  cnrWarn: boolean;
  /** 空間波の強さ [dBµV/m] と、地上波との関係の語 */
  Es: number;
  sky: SkyWord;
  skyWarn: boolean;
  /** 聴きたい局と、いちばん強い混信の局の比 [dB]（アンテナの向きを含む）。混信がなければ +∞ */
  du: number;
  duKind: IntfKind;
  duWarn: boolean;
  /** 音の SINAD [dB]。測っていなければ null */
  sinad: number | null;
  sinadWarn: boolean;
  grade: Grade | null;
  gradeWarn: boolean;
}

/** 空間波の語を返す */
export function skyWord(r: Solved): SkyWord {
  const Es = r.info.Es,
    Eg = r.info.Eg;
  if (Es < r.nEff + 3) return r.Lt > 15 ? 'D 層で吸収' : '弱い';
  if (Es - Eg > 12) return '空間波だけ';
  if (Es - Eg > -14) return 'フェージング';
  return '地上波より弱い';
}

/** 「聴取困難」になる音の SINAD [dB]。これより下で、数と語の両方を目立たせる */
const HARD_SINAD = 8;

/** 音の SINAD [dB] の段階を返す */
export const gradeOf = (sinad: number): Grade =>
  sinad >= 36 ? '良好' : sinad >= 20 ? 'やや雑音' : sinad >= HARD_SINAD ? '聞きにくい' : '聴取困難';

/**
 * 聴きたい局と、いちばん強い混信の局の比 [dB] と種類を返す。どの局も、地上波と空間波を電力で足した電界強度（info.E・info.intf[k].E）に、
 * その局の来る向きのアンテナの利得を足して比べる（建物の弱まりはどの局も同じなので入れない）
 */
export function desiredToUndesired(r: Solved): { du: number; kind: IntfKind } {
  const { info, params } = r,
    wantDb = info.E + db(pattern(params.ant, params.deg));
  let du = Number.POSITIVE_INFINITY,
    kind: IntfKind = '';
  params.intf.forEach((x, k) => {
    if (!(x.a > 0)) return;
    const u = info.intf[k].E + db(pattern(params.ant, x.deg));
    if (wantDb - u < du) {
      du = wantDb - u;
      kind = k ? '隣の局' : '同じ周波数';
    }
  });
  return { du, kind };
}

/** 数値の並びの値を返す。sinad は測った音の SINAD [dB]（まだなら null） */
export function readout(r: Solved, sinad: number | null): Readout {
  const { du, kind } = desiredToUndesired(r),
    sky = skyWord(r),
    grade = sinad === null ? null : gradeOf(sinad);
  return {
    E: r.info.E,
    cnr: r.est.cnAll,
    cnrWarn: r.est.cnAll < 15,
    Es: r.info.Es,
    sky,
    skyWarn: sky === 'フェージング',
    du,
    duKind: kind,
    duWarn: du < 20,
    sinad,
    sinadWarn: sinad !== null && sinad < HARD_SINAD,
    grade,
    gradeWarn: sinad !== null && sinad < HARD_SINAD,
  };
}

/** 揺らぐ条件か（再生中に音の SINAD を 2 秒ごとに測り直す） */
export const fading = (p: ReceptionParams): boolean =>
  p.paths.some((c) => c.fade > 0 && c.a > 0.03) || p.intf.some((x) => x.a > 0 && x.fade > 0.2) || p.sferics.rate > 0;

/** 中央値を返す（偶数個なら真ん中の 2 つの平均） */
export function median(a: readonly number[]): number {
  const b = [...a].sort((x, y) => x - y),
    n = b.length;
  return n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2;
}
