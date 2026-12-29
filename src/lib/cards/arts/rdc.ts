/** カーブと緩和曲線: 運転席から見た右カーブ。白線が曲がるとハンドルが回り、吊るした手まりが外側へ揺れる */
import { ease, mod, P, pl, r1 } from '../draw';

export const loop = 5;

type XY = [number, number];
/** 地平線の高さ・手前の端の高さ・車線の中央・白線の点の数・曲がる幅 */
const TOP = 15,
  LOW = 48,
  MID = 60,
  N = 22,
  BEND = 40;
/** 曲がり具合 0〜1。入って、保って、戻る */
const turn = (u: number): number => ease(u / 1.3) - ease((u - 3) / 1.3);
/** 奥行き d（0 が地平線、1 が手前）での、車線の幅の半分と、曲がりで横へずれる量 */
const half = (d: number): number => 54 * d + 1.4;
const shift = (d: number, b: number): number => b * BEND * (1 - d) ** 2.4;

/** 白線。s は −1 が左、1 が右 */
const side = (s: number, b: number): XY[] =>
  Array.from({ length: N + 1 }, (_, i): XY => {
    const d = 1 - (i / N) ** 0.8;
    return [MID + s * half(d) + shift(d, b), TOP + (LOW - TOP) * d];
  });
/** 白線の外の目盛り。手前へ流れて、速さを見せる */
const ticks = (t: number, b: number): string =>
  Array.from({ length: 7 }, (_, i) => {
    const d = (1 - mod(i / 7 - t * 0.8, 1)) ** 2.2,
      y = TOP + (LOW - TOP) * d,
      h = half(d),
      x = MID + shift(d, b);
    if (y > LOW - 1) return '';
    const dash = (s: number): string => `M${r1(x + s * h * 1.06)} ${r1(y)}H${r1(x + s * h * 1.16)}`;
    return P('c t', dash(-1) + dash(1));
  }).join('');
/** 花びら n 枚。中心から a〜b の長さで、太さは w */
const petals = (n: number, a: number, b: number, w: number): string =>
  Array.from(
    { length: n },
    (_, i) =>
      `<ellipse class="${n === 6 && i % 2 ? 'hd' : 'fa'}" cx="0" cy="${-(a + b) / 2}" rx="${w}" ry="${(b - a) / 2}" transform="rotate(${(i * 360) / n})"/>`,
  ).join('');
/** 吊るした手まり。曲がり始めに少し行き過ぎて揺れる */
function charm(u: number): string {
  const v = u - 0.3,
    swing = v > 0 ? 5 * Math.sin(v * 6) * Math.exp(-v) * (1 - ease((u - 3) / 1.3)) : 0,
    q = 24 * turn(u - 0.15) + swing,
    tassel = P('kr', 'M-1 22.5L-2.6 31M0 22.5V31.4M1 22.5L2.6 31', ' style="stroke-width:1.8"');
  return (
    `<g transform="translate(20 0) rotate(${r1(q)})">${P('kr', 'M0 0V9', ' style="stroke-width:1.6"')}` +
    `<circle class="fb" cy="9.4" r="1.7"/><g transform="rotate(${r1(q * 0.3)} 0 20)">${tassel}</g>` +
    `<g transform="translate(0 16)"><circle class="hd" r="6.6"/><circle class="fr" r="5.8"/>${petals(6, 0.6, 5, 1.15)}</g></g>`
  );
}
/** 革を巻いたハンドル。真上の橙が切った角の目印 */
const wheel = (deg: number): string =>
  `<g transform="translate(60 51) rotate(${r1(deg)})"><circle class="hl" r="19" style="stroke-width:10.5"/>` +
  P('c', 'M-17 0H17M0 0V17', ' style="stroke-width:5"') +
  [-9.5, 9.5, -13.5, 13.5].map((x) => `<circle class="hd" cx="${x}" r="1"/>`).join('') +
  '<circle class="c" r="19" style="stroke-width:5.5"/>' +
  '<circle class="hl" r="19" style="stroke-width:1.2;stroke-dasharray:.1 5.87"/>' +
  P('hl', 'M-5 -18.33A19 19 0 0 1 5 -18.33', ' style="stroke-width:7;stroke-linecap:butt"') +
  P('kr', 'M-3.6 -18.66A19 19 0 0 1 3.6 -18.66', ' style="stroke-width:6.5;stroke-linecap:butt"') +
  `<circle class="hd" r="8"/><circle class="c" r="6.6" style="stroke-width:1.6"/>${petals(8, 1.2, 4.8, 0.85)}</g>`;

export const art = (t: number): string => {
  /* 止まっているときは、曲がっている途中の絵にする */
  const u = mod(t + 2, loop),
    b = turn(u),
    left = side(-1, b),
    right = side(1, b);
  return (
    P('c t', `M0 ${TOP}H120`) +
    P('fc', `${pl([...left, ...right.toReversed()])}Z`, ' style="opacity:.16"') +
    P('c', pl(left)) +
    P('c', pl(right)) +
    ticks(t, b) +
    charm(u) +
    wheel(b * 34)
  );
};
