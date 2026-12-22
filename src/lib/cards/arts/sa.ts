import { mod, P, pl, r1 } from '../draw';

export const loop = 2.4;

type Pt = [number, number];
/** 頭（上から見る。上が前）と音源 */
const HX = 30,
  HY = 28,
  R = 16,
  /** 頭を回り込む道の半径 */
  RP = 19.5,
  SX = 108,
  SY = 14;
const dist = Math.hypot(SX - HX, SY - HY),
  DIR = Math.atan2(HY - SY, SX - HX),
  /** 頭の前側に接する点の角度 */
  TA = DIR + Math.acos(RP / dist);
const NEAR: Pt[] = [
  [SX, SY],
  [HX + R + 1, HY],
];
/** 音源から頭に接し、輪郭に沿って左の耳まで回る道 */
const FAR: Pt[] = [[SX, SY]];
for (let i = 0; i <= 12; i++) {
  const a = TA + ((Math.PI - TA) * i) / 12;
  FAR.push([HX + RP * Math.cos(a), HY - RP * Math.sin(a)]);
}
const len = (p: Pt[]): number => p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0),
  LN = len(NEAR),
  LF = len(FAR);
/** 道のり s の点と、進む向き */
const at = (p: Pt[], s: number): [number, number, number, number] => {
  let i = 0,
    q = s;
  for (; i < p.length - 2; i++) {
    const l = Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]);
    if (q <= l) break;
    q -= l;
  }
  const l = Math.hypot(p[i + 1][0] - p[i][0], p[i + 1][1] - p[i][1]),
    ux = (p[i + 1][0] - p[i][0]) / l,
    uy = (p[i + 1][1] - p[i][1]) / l;
  return [p[i][0] + ux * q, p[i][1] + uy * q, ux, uy];
};
const LW = 19;
/** 道の上を進む短い波。先頭の道のりが h で、道の外の部分は描かない */
const wave = (p: Pt[], L: number, h: number, amp: number): string => {
  const a: Pt[] = [];
  for (let k = 0; k <= 40; k++) {
    const s = h - (LW * k) / 40;
    if (s < 0 || s > L) continue;
    const [x, y, ux, uy] = at(p, s),
      v = amp * Math.sin(Math.PI * (k / 40)) * Math.sin((2 * Math.PI * 2.5 * k) / 40);
    a.push([x - uy * v, y + ux * v]);
  }
  return a.length > 1 ? pl(a) : '';
};

/* 立体音響: 右前の音源から同時に出た音が、右の耳へはまっすぐ、左の耳へは頭を回り込んで届く。
   止まっている絵は、右の耳に届いたとき、左へ行く音がまだ途中にいるところ */
export function art(t: number): string {
  const h = 60 * mod(t + 1.14, loop),
    /* 届いてから消えるまでの明るさ */
    lit = (L: number): number => (h < L ? 0 : Math.max(0, 1 - (h - L - LW) / 18));
  const ear = (x: number, k: number, f: string, v: number): string => {
    let s = `<ellipse class="${f}" cx="${x}" cy="${HY}" rx="2.6" ry="4.4"/>`;
    const o = Math.round(Math.min(1, v) * 10) / 10;
    if (o > 0) s = `<circle class="${f}" cx="${x}" cy="${HY}" r="${k > 0 ? 9 : 6.5}" opacity="${r1(o * 0.4)}"/>${s}`;
    return s;
  };
  let s =
    P('b d', pl(FAR)) +
    P('a d', pl(NEAR)) +
    `<circle class="hd" cx="${HX}" cy="${HY}" r="${R - 1}"/><circle class="fc" cx="${HX}" cy="${HY}" r="${R - 1}" style="opacity:.22"/>` +
    P('fs', `M${HX - 4} ${HY - R + 1.6}L${HX} ${HY - R - 1.6}L${HX + 4} ${HY - R + 1.6}`) +
    `<circle class="c" cx="${HX}" cy="${HY}" r="${R - 1}"/>` +
    ear(HX + R, 1, 'fa', lit(LN)) +
    ear(HX - R, -1, 'fb', lit(LF));
  const n = wave(NEAR, LN, h, 7),
    f = wave(FAR, LF, h, 3.4);
  if (f) s += P('hl', f) + P('b', f);
  if (n) s += P('hl', n) + P('a', n);
  return `${s}<circle class="fc" cx="${SX}" cy="${SY}" r="8" style="opacity:.2"/><circle class="ka" cx="${SX}" cy="${SY}" r="4.2"/>`;
}
