import { mod, P, r1 } from '../draw';

/**
 * 候補の大きさの棒（上から 可逆の PNG・JPEG の高い品質・JPEG の低い品質・JPEG の中くらいの品質）。
 * len は長さ（カードの単位）、ok は PSNR が下限を満たすか。選ぶのは、下限を満たす中で最も短い棒
 */
const IO_BARS = [
  { len: 60, ok: true },
  { len: 42, ok: true },
  { len: 16, ok: false },
  { len: 28, ok: true },
] as const;
const PICK = IO_BARS.reduce((b, c, i) => (c.ok && (b < 0 || c.len < IO_BARS[b].len) ? i : b), -1);

export const loop = 3.6;

/** 棒の始まり（左の画像の区切りの線から離す）と、伸び始める時刻 [秒] */
const X0 = 54;
const GROW = [0.25, 0.65, 1.04, 1.48];
/** 下限を割った棒に × を付ける時刻と、選んだ棒を黄色にする時刻 [秒] */
const T_REJECT = 1.42;
const T_PICK = 2.0;
/** 1 周の初めに、選び終えた絵から棒を縮めて消す長さ [秒] */
const T_CLEAR = 0.25;

const ease = (u: number): number => 1 - (1 - u) * (1 - u);
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/*
 * 画像の最適化: 左の画像の横で、候補の大きさの棒が 1 本ずつ伸びる。下限を割った棒に × を付け、
 * 下限を満たす中で最も短い棒を黄色にしてチェックを付ける。止まっているときと 1 周の終わりは選び終えた絵
 */
export function art(t: number): string {
  const T = t ? mod(t, loop) : loop;
  /* 画像: 枠・山・太陽と、棒との区切りの線（区切りの線だけ細線） */
  let s =
    P('c', 'M4 4H44V44H4Z') +
    P('c', 'M4 36.8L16.8 20.8L24.8 29.6L32 24L44 38.4') +
    P('c', 'M31.2 13.6a4 4 0 1 0 8 0a4 4 0 1 0 -8 0') +
    P('c t', 'M50 4V44');
  /* 1 周の初めは、選び終えた絵の棒を縮めて消す（止まっている絵から途切れずに動き出す） */
  const clearing = T < T_CLEAR;
  IO_BARS.forEach((b, i) => {
    const u = clearing ? 1 - ease(T / T_CLEAR) : ease(clamp01((T - GROW[i]) / 0.34));
    if (u <= 0.02) return;
    const y = 9 + i * 10,
      x1 = r1(X0 + b.len * u),
      picked = i === PICK && (clearing || T >= T_PICK);
    s += P(picked ? 'a' : b.ok ? 'b' : 'c d', `M${X0} ${y}H${x1}`);
    if (clearing) return;
    if (!b.ok && T >= T_REJECT) s += P('c', `M${x1 + 5.5} ${y - 2.5}l5 5M${x1 + 10.5} ${y - 2.5}l-5 5`);
    if (picked) s += P('a', `M${x1 + 5} ${y}l3 3l6 -6.5`);
  });
  return s;
}
