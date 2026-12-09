/**
 * 木星と土星のページで使う小さな書式・角度の関数と、時刻帯の書き方を部品へ渡す型
 */
import type { Cal } from '../../astro/time';
import { setText } from '../../ui/dom';

/** 2 桁に 0 で埋める */
export const p2 = (n: number): string => String(n).padStart(2, '0');
/** セレクタで選んだ要素の文字を変える */
export const txt = (id: string, s: string): void => setText(document.querySelector(id), s);
/** ハイフンを数式の負号にする */
export const minus = (s: string): string => s.replace(/-/g, '−');
/** 角度を 0〜360° に */
export const wrap = (v: number): number => ((v % 360) + 360) % 360;
/** 角度を −180〜180° に */
export const wrap180 = (v: number): number => wrap(v + 180) - 180;
/** 角度 [″] を分と秒で書く */
export const dms = (as: number): string => {
  const m = Math.floor(as / 60);
  const s = Math.round(as - m * 60);
  return s === 60 ? `${m + 1}′00″` : `${m}′${p2(s)}″`;
};
/** 描画を止めないよう、ほかの処理に一度順番を譲る */
export const idle = (): Promise<void> => new Promise<void>((r) => setTimeout(r, 0));

/** 表示の時刻帯での日時の書き方。ページが持ち、部品へ渡す */
export interface LocalTime {
  /** 表示の時刻帯の UT からの差 [時] */
  tzh(): number;
  /** 表示の時刻帯の暦 */
  local(jd: number): Cal;
  /** 時:分 */
  hm(jd: number): string;
  /** 月/日 */
  md(jd: number): string;
  /** 年-月-日（曜日） */
  dateStr(jd: number): string;
  /** その日の 0 時の JD */
  dayStart(jd: number): number;
}
