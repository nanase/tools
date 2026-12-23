/** ストーブに触れる人と、電撃を受けたときの効果 */
import { f1, f3, type Iso, type Pt, type Vec3 } from '@lib/gfx/iso';

/** 人の絵の 1 目盛りを画面の長さにする倍率 */
const unit = (I: Iso): number => I.s / 20.5;
const at = (I: Iso, foot: Vec3): string =>
  `translate(${I.pt(...foot)
    .map(f1)
    .join(' ')}) scale(${f3(unit(I))})`;

/** 立っている人。hand は右手を伸ばす先（画面の位置）、hit は電撃を受けた姿勢 */
export function person(I: Iso, foot: Vec3, hand: Pt | null, hit = false): string {
  const [x, y] = I.pt(...foot),
    k = unit(I),
    h: Pt = hand ? [(hand[0] - x) / k, (hand[1] - y) / k] : [5.5, -15],
    reach = hand ? `Q${f1(h[0] * 0.5)} ${f1((h[1] - 27) / 2 + 3)} ${f1(h[0])} ${f1(h[1])}` : `L${h[0]} ${h[1]}`,
    sleeve = 'stroke="var(--b2)" stroke-width="2.5"';
  return (
    `<g transform="${at(I, foot)}"><ellipse class="shf" cx="1" cy="0" rx="7" ry="3"/><path class="ov-ln" d="M-1.9-15V-1.5M1.9-15V-.8" stroke="var(--pn)" stroke-width="3.4"/>` +
    `<path class="ov-ln" d="M-3.5-27L${hit ? '-9-32' : '-5-16'}" ${sleeve}/><path class="b2" d="M-4.2-28.4Q-4.2-30.2-2.4-30.2H2.4Q4.2-30.2 4.2-28.4V-14.5H-4.2Z"/>` +
    `<path class="ov-ln" d="M2.8-27.6${reach}" ${sleeve}/><circle class="sk" cx="${f1(h[0])}" cy="${f1(h[1])}" r="1.5"/><path class="sk" d="M-1-31h2v2.5h-2z"/><circle class="sk" cy="-33.6" r="3.8"/>` +
    (hit
      ? '<path class="hr" d="M-3.6-33L-6.5-36L-4.2-36.4L-5.4-40.5L-2.2-38.2L-1-42.5L.8-38.4L3.6-41.5L3.4-37.4L6.2-37L3.9-34.6Q1-35.6-.8-34.8Q-1-32.5-2.4-31Z"/>'
      : '') +
    '<path class="hr" d="M-4-32.5Q-4.6-38 .4-37.7Q4.3-37.4 3.9-34.6Q1-35.6-.8-34.8Q-1-32.5-2.4-31Z"/></g>'
  );
}

/** 円の周りのぎざぎざの光。r0 は谷、r1 は山の半径、n は山の数 */
function burst(r0: number, r1: number, n: number, shift: number): string {
  const pts = Array.from({ length: n * 2 }, (_, i) => {
    const r = i % 2 ? r0 : r1 * (0.88 + ((i * 7 + shift) % 5) * 0.06),
      a = (i / (n * 2)) * 2 * Math.PI + shift * 0.1;
    return `${f1(r * 0.68 * Math.cos(a))} ${f1(r * Math.sin(a) - 19)}`;
  });
  return `M${pts.join('L')}Z`;
}
const spark = (x: number, y: number, r: number): string =>
  `<path transform="translate(${x} ${y}) rotate(${r})" d="M-1.2 0L1.8-4.5L.6-4.8L2.8-10L-2-3.8L-.4-3.4z"/>`;

/**
 * 電撃を受けた人。まわりの光と火花を付け、体を震わせる。once なら、遮断器が切れるまでの一瞬だけ見せる。
 * 光る周期は 0.8 秒で、1 秒に 3 回を超えて明滅させない
 */
export function shocked(I: Iso, foot: Vec3, hand: Pt | null, once: boolean): string {
  const layer = (c: string, body: string) => `<g class="${c}" transform="${at(I, foot)}">${body}</g>`;
  return (
    `<g class="ov-shock ${once ? 'ov-once' : 'ov-stay'}">` +
    layer(
      'ov-burst',
      `<path fill="#ffd23c" d="${burst(17, 27, 13, 0)}"/><path fill="#fffbe2" d="${burst(13.5, 21, 13, 3)}"/>`,
    ) +
    `<g class="ov-shake">${person(I, foot, hand, true)}</g>` +
    layer('ov-spark', spark(-10, -36, -50) + spark(9.5, -39, 42) + spark(-12.5, -17, -95)) +
    layer('ov-spark ov-late', spark(0, -43, 0) + spark(-12.5, -27, -72) + spark(11.5, -8, 115)) +
    '</g>'
  );
}

/** 押せる範囲。人のまわりと、足もとの案内の文字までを含める */
export const reachArea = (I: Iso, foot: Vec3): string =>
  `<rect transform="${at(I, foot)}" x="-17" y="-46" width="34" height="58" fill="transparent"/>`;

/** 人の足もとの、ぬれた床 */
export function puddle(I: Iso, [x, y, z]: Vec3): string {
  const [px, py] = I.pt(x + 0.08, y, z),
    k = I.s / 52;
  return (
    `<g transform="translate(${f1(px)} ${f1(py)}) scale(${f3(k)})"><path class="ov-puddle" d="M-44 2C-46-10-26-19-6-17C8-24 34-19 40-8C52-2 44 12 26 13C14 21-8 20-18 15C-32 17-43 12-44 2Z"/>` +
    '<path class="ov-shine" d="M-34-1Q-28-10-14-11M14 14Q28 11 33 4"/></g>'
  );
}
/** ぴりっと感じる手もとの火花 */
export const tingle = (I: Iso, [x, y]: Pt): string =>
  `<g class="ov-shock ov-stay" transform="translate(${f1(x)} ${f1(y)}) scale(${f3(unit(I) * 0.62)})"><g class="ov-spark">${spark(-7, -5, -60)}${spark(1, -8, 0)}</g><g class="ov-spark ov-late">${spark(8, -5, 55)}${spark(-3, -8, -20)}</g></g>`;

/** 人の体を通る電流の道筋。faint は、感じる程度の小さい電流 */
export const currentPath = (d: string, faint: boolean): string =>
  `<path class="ov-ln ov-zap" d="${d}" stroke="var(--warn)" ${
    faint ? 'stroke-width="2" stroke-dasharray="2 7"' : 'stroke-width="3" stroke-dasharray="6 5"'
  }/>`;
/** 手から胴を通って足もとへ流れる電流 */
export function shockPath(I: Iso, foot: Vec3, hand: Pt, faint: boolean): string {
  const [x, y] = I.pt(...foot),
    k = unit(I);
  return currentPath(
    `M${hand.map(f1).join(' ')}L${f1(x + 2 * k)} ${f1(y - 27 * k)}L${f1(x)} ${f1(y - 15 * k)}V${f1(y)}`,
    faint,
  );
}
