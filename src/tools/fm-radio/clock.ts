/** 秒を 分:秒 にする。1 時間からは 時:分:秒 */
export function clock(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0)),
    h = Math.floor(s / 3600),
    m = Math.floor(s / 60) % 60,
    two = (v: number) => String(v).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}
