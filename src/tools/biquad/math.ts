/**
 * ブラウザで書き換える式（係数の伝達関数、代入した式）と、フィルタの式の部品。
 * 動作原理と式の固定部分は theory.ts（ビルド時だけ使う）
 */
import { zi } from '@lib/dsp/mathml';
import { parts } from '@lib/num/format';
import { APPROX, blk, DOT, EQ, FN, frac, mi, mn, one, PL, par, row, SLASH, sub, sup, two } from '@lib/page/mathml';
import { sig } from './plot';

/* ---------- フィルタの式の部品 ---------- */
export const bS = (k: number) => sub(mi('b'), mn(k)),
  aS = (k: number) => sub(mi('a'), mn(k));
export const fcS = sub(mi('f'), mi('c')),
  fsS = sub(mi('f'), mi('s')),
  w0 = sub(mi('ω'), mn(0));
export const al = mi('α'),
  AA = mi('A');
export const cosw = row('<mi>cos</mi>', FN, w0),
  sinw = row('<mi>sin</mi>', FN, w0);

/** 伝達関数 H(z)。normalized なら分母の a0 を 1 にする */
export function hzMath(normalized: boolean): string {
  const num = row(bS(0), PL, bS(1), zi(1), PL, bS(2), zi(2));
  const den = row(normalized ? one : aS(0), PL, aS(1), zi(1), PL, aS(2), zi(2));
  return blk(mi('H') + par(mi('z')) + EQ + frac(num, den));
}

/* ---------- 代入した式 ---------- */
const qty = (v: number, u: string) => {
  const [n, x] = parts(v, u, 4);
  return `<mrow><mn>${n}</mn><mspace width="0.17em"/><mi mathvariant="normal">${x}</mi></mrow>`;
};
const num = (v: number) => `<mn>${sig(v, 4)}</mn>`;
/** 計算した値（末尾の 0 を残す） */
const numR = (v: number) => `<mn>${sig(v, 4, true)}</mn>`;

/** 今の値を ω0・α（と A）に代入した式 */
export function substHtml(fs: number, fc: number, q: number, g: number, gain: boolean): string {
  const w = (2 * Math.PI * fc) / fs,
    a = Math.sin(w) / (2 * q);
  let h = blk(
    `${w0 + EQ + frac(row(two, mi('π'), DOT, qty(fc, 'Hz')), qty(fs, 'Hz')) + APPROX + numR(w)}<mspace width="0.17em"/><mi mathvariant="normal">rad</mi>`,
  );
  h += blk(al + EQ + frac(row('<mi>sin</mi>', FN, numR(w)), row(two, DOT, num(q))) + APPROX + numR(a));
  if (gain) h += blk(AA + EQ + sup(mn(10), row(num(g), SLASH, mn(40))) + APPROX + numR(10 ** (g / 40)));
  return h;
}
