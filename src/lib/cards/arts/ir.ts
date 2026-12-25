/* 赤外線リモコン: 手前のリモコンの先から、奥のテレビの受光部へ光の点滅が届き、画面の番号が変わる。5 秒ごとに 5 と 2 を送る */
import { ease, gbDot, mod, P, r1 } from '../draw';

export const loop = 10;
type Span = [number, number];

/* ---------- 点滅 ---------- */
/** NEC 形式の 1 回分の光。長さは実際の比で、単位は 1 と 0 の短い光（562 µs） */
function frame(n: number): Span[] {
  const on: Span[] = [[0, 16]];
  let t = 24;
  for (const byte of [53, 202, n, 255 - n])
    for (let i = 0; i < 8; i++) {
      on.push([t, t + 1]);
      t += (byte >> i) & 1 ? 4 : 2;
    }
  on.push([t, t + 1]);
  return on;
}
const SEQ = [5, 2].map((n) => ({ n, on: frame(n) }));
const END = 121;
/** 1 秒に送る長さ・飛んでいる光の長さ・ボタンを押してから光るまで [s]・開いたときに見せる時刻 [s] */
const V = 40;
const LEN = 27;
const WAIT = 0.3;
const FIRST = 1.32;

/* ---------- 形 ---------- */
/** リモコンの先・受光部と、奥行きの比 */
const A = [38, 33.8] as const;
const B = [92.5, 24.6] as const;
const FAR = 1.9;
/** 道のりの割合 s の点と、遠さで縮む割合 */
const along = (s: number): [x: number, y: number, k: number] => {
  const z = 1 + s * (FAR - 1);
  const u = (s * FAR) / z;
  return [A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u, 1 / z];
};
/** リモコンの面の点。x は幅（-1〜1）、y は先から手前（0〜1） */
const face = (x: number, y: number): [number, number] => {
  const w = 3.6 + 1.9 * y;
  return [34.6 - 26 * y + x * w * 0.72, 35 + 7.6 * y + x * w * 0.7];
};
const on = (x: number, y: number): string => face(x, y).map(r1).join(' ');
const BODY = `M${on(-0.7, 0)}L${on(0.7, 0)}Q${on(1, 0)} ${on(1, 0.07)}L${on(1, 0.95)}Q${on(1, 1.02)} ${on(0.7, 1.02)}L${on(-0.7, 1.02)}Q${on(-1, 1.02)} ${on(-1, 0.95)}L${on(-1, 0.07)}Q${on(-1, 0)} ${on(-0.7, 0)}Z`;
const box = (c: string, x: number, y: number, w: number, h: number, r: number): string =>
  `<rect class="${c}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`;
/** 7 本の線で書く数字 */
const DIGIT: Readonly<Record<number, string>> = {
  2: 'M101 5.5H108.4V11.9H101V18.4H108.4',
  5: 'M108.4 5.5H101V11.9H108.4V18.4H101',
};

export function art(t: number): string {
  const u = mod(t + FIRST, loop);
  const k = Math.floor(u / 5);
  const s = u - k * 5;
  const { n, on: spans } = SEQ[k];
  /** 送り始めてからの長さ */
  const T = (s - WAIT) * V;
  const lit = (late: number): boolean => spans.some(([a, b]) => T - late >= a && T - late < b);

  let light = '';
  for (const [a, b] of spans) {
    const s1 = Math.min(1, (T - a) / LEN);
    const s0 = Math.max(0, (T - b) / LEN);
    if (s1 <= 0 || s0 >= 1) continue;
    const [[x0, y0, k0], [x1, y1, k1]] = [along(s0), along(s1)];
    const h = 4.2;
    light += P(
      'fa',
      `M${r1(x0)} ${r1(y0 - h * k0)}L${r1(x1)} ${r1(y1 - h * k1)}V${r1(y1 + h * k1)}L${r1(x0)} ${r1(y0 + h * k0)}Z`,
    );
  }
  let keys = gbDot('fc', ...face(-0.5, 0.16), 1.15);
  for (let i = 0; i < 9; i++) {
    const hot = i === n - 1 && s < 3.6;
    keys += gbDot(hot ? 'fa' : 'fc', ...face(((i % 3) - 1) * 0.56, 0.38 + 0.2 * Math.floor(i / 3)), hot ? 1.9 : 1.15);
  }
  /* 最後の光が届いてから、画面の番号を替える */
  const got = ease((s - WAIT - (END + LEN) / V) / 0.2) >= 0.5;
  return (
    box('fs', 71, 2, 43, 22.5, 2) +
    P('c', 'M80 25L77 30.5M105 25L108 30.5') +
    box(lit(LEN) ? 'fa' : 'ka', 90, 22.8, 5, 3.2, 1.2) +
    P('b', DIGIT[got ? n : SEQ[1 - k].n]) +
    P('fs', BODY) +
    keys +
    gbDot(lit(0) ? 'fa' : 'ka', 36.4, 34.3, 1.7) +
    light
  );
}
