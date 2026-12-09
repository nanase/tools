/**
 * 天体のページの表示の時刻帯（JST か UT）での日時の書き方。ページが tzh を渡して作り、部品へも渡す
 */
import { type Cal, jdToCal } from '../../astro/time';
import { p2 } from './format';

/** 表示の時刻帯での日時の書き方 */
export interface LocalTime {
  /** 表示の時刻帯の UT からの差 [時] */
  tzh(): number;
  /** 表示の時刻帯の暦 */
  local(jd: number): Cal;
  /** 時:分 */
  hm(jd: number): string;
  /** 月/日 */
  md(jd: number): string;
  /** 年-月-日 */
  ymd(jd: number): string;
  /** 年-月-日（曜日） */
  dateStr(jd: number): string;
  /** その日の 0 時の JD */
  dayStart(jd: number): number;
  /** jd を含む夜の始まり（表示の時刻帯の正午）の JD */
  nightStart(jd: number): number;
}

const WD = ['日', '月', '火', '水', '木', '金', '土'];

/** 表示の時刻帯（UT からの差 [時] を tzh で返す）での日時の書き方を作る */
export function localTime(tzh: () => number): LocalTime {
  const local = (jd: number): Cal => jdToCal(jd + tzh() / 24);
  const ymd = (jd: number): string => {
    const c = local(jd);
    return `${c.year}-${p2(c.month)}-${p2(c.day)}`;
  };
  const dayStart = (jd: number): number => Math.floor(jd + 0.5 + tzh() / 24) - 0.5 - tzh() / 24;
  return {
    tzh,
    local,
    hm: (jd) => {
      const c = local(jd);
      const m = Math.round(c.hour * 60) % 1440;
      return `${Math.floor(m / 60)}:${p2(m % 60)}`;
    },
    md: (jd) => {
      const c = local(jd);
      return `${c.month}/${c.day}`;
    },
    ymd,
    dateStr: (jd) => `${ymd(jd)}（${WD[((Math.floor(jd + 1.5 + tzh() / 24) % 7) + 7) % 7]}）`,
    dayStart,
    nightStart: (jd) => {
      const d = dayStart(jd);
      return jd - d < 0.5 ? d - 0.5 : d + 0.5;
    },
  };
}
