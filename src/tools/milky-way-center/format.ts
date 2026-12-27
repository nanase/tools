/** 画面に出す数と単位の書き方 */
import { LY, R0 } from './orbit';
import { DEG } from './view';

/** 角度 [″] を、読みやすい単位で書く */
export function angle(s: number): string {
  if (s >= 3600) return `${s >= 36000 ? Math.round(s / 3600) : (s / 3600).toFixed(1)}°`;
  if (s >= 60) return `${+(s / 60).toFixed(s < 600 ? 1 : 0)} 分角`;
  if (s >= 0.05) return `${s < 1 ? +s.toPrecision(2) : s < 10 ? +s.toFixed(1) : Math.round(s)} 秒角`;
  if (s >= 1e-3) return `${+(s * 1e3).toPrecision(2)} ミリ秒角`;
  return `${+(s * 1e6).toPrecision(2)} マイクロ秒角`;
}
/** 見かけの直径の範囲 [″] */
export function angleRange(a: number, b: number): string {
  if (a === b) return `約 ${angle(a)}`;
  if (a >= 60) return `${Math.round(a / 60)}〜${Math.round(b / 60)} 分角`;
  return `${+a.toPrecision(2)}〜${+b.toPrecision(b < 100 ? 2 : 3)} 秒角`;
}
/** 上から 2 桁に丸める */
export const two = (x: number): number => {
  const p = 10 ** (Math.floor(Math.log10(x)) - 1);
  return Math.round(x / p) * p;
};
/** 上から 2 桁に丸めて、万の位で区切って書く */
export function number(x: number): string {
  const v = two(x);
  if (v >= 1e4) {
    const rest = Math.round(v % 1e4);
    return `${Math.floor(v / 1e4)} 万${rest ? ` ${rest}` : ''}`;
  }
  return v >= 10 ? Math.round(v).toLocaleString('ja-JP') : String(+v.toPrecision(2));
}
/** 画面の幅 [°] が、いて座A*の距離でどれだけの長さか。広く映しているときは空 */
export function span(v: number): string {
  if (v > 60) return '';
  const pc = v * DEG * R0,
    au = v * 3600 * R0;
  if (pc * LY >= 0.5) return `約 ${number(pc * LY)} 光年`;
  return au >= 1 ? `約 ${number(au)} 天文単位` : '';
}
/** 年の小数を年と月で書く */
export function yearMonth(t: number): string {
  const y = Math.floor(t);
  return `${y}年 ${Math.min(12, Math.floor((t - y) * 12) + 1)}月`;
}
