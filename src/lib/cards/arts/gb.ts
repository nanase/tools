import { mod, P, r1 } from '../draw';

export const loop = 6;

const YM = 13.2,
  YC = 31.4,
  /* 歯車の幅の半分 */
  HW = 5.6,
  /* 滑る長さ。滑る歯車の爪の先が隣の歯車の面に届く */
  SL = 5;
/** 左から 4・2・3・1 速の組: 中心の x・上の歯車の半径・下の歯車の半径。半径は CT125 の歯数の比 */
const G: Record<number, [number, number, number]> = {
  4: [34, 9.5, 8.8],
  2: [54, 7.1, 11.1],
  3: [74, 8.5, 9.7],
  1: [94, 5.2, 13],
};
const SEQ = [2, 3, 4, 3, 2, 1],
  /* 段ごとの車の速さと、エンジンの側の速さ（速さ × 減速比） */
  V = [0.62, 0.92, 1.2, 0.92, 0.62, 0.4],
  RAT = [0, 2.5, 1.55, 1.15, 0.923];
/** 上と下の軸の回った量（1/120 周期ごとの表） */
const TAB = ((): [number, number][] => {
  const o: [number, number][] = [[0, 0]];
  for (let i = 0; i < 120; i++) {
    const k = Math.floor(i / 20),
      [m, c] = o[i];
    o.push([m + V[k] * RAT[SEQ[k]], c + V[k]]);
  }
  return o;
})();
const at = (j: number, t: number): number => {
  const x = mod(t / loop, 1) * 120,
    i = Math.min(119, Math.floor(x));
  return (TAB[i][j] + (TAB[i + 1][j] - TAB[i][j]) * (x - i)) / TAB[120][j];
};

/** 横から見た歯車: 四角と、回転で上下に流れる歯の線。ph は流れた歯の数、dir は 1 で下へ */
const gear = (x: number, y: number, r: number, on: boolean, ph: number, dir: number): string => {
  let d = '';
  const m = Math.max(4, Math.round(r * 0.7));
  for (let i = 0; i < m; i++) {
    const a = ((i + mod(ph, 1)) / m - 0.5) * Math.PI;
    d += `M${r1(x - HW + 1)} ${r1(y + dir * r * Math.sin(a))}H${r1(x + HW - 1)}`;
  }
  const b = `M${r1(x - HW)} ${r1(y - r)}h${2 * HW}v${r1(2 * r)}h${-2 * HW}Z`;
  return P('hd', b) + (on ? P('fa', b, ' opacity=".35"') : '') + P('c t', d) + P(on ? 'a' : 'c', b);
};

/** 横腹の爪。x は歯車の面、s は突き出す向き、y は爪の内側の縁の軸からの高さ、l は長さ */
const dog = (x: number, yc: number, s: number, y: number, l: number, on: boolean): string => {
  const x0 = s > 0 ? x : x - l,
    d = [yc - y - 2, yc + y].map((v) => `M${r1(x0)} ${r1(v)}h${l}v2h${-l}Z`).join('');
  return P(on ? 'fa' : 'fc', d, ' style="opacity:1"');
};

/* 変速機: 展開図と同じ並び。右がエンジンの側、左の細い歯車がチェーンのスプロケット。上の軸の 2 速と下の軸の 3 速の歯車が
   横へ滑り、爪が隣の歯車の爪の間に入ると段が決まる。上の軸の面は下へ、下の軸の面は上へ流れる。止まっている絵は 2 速 */
export function art(t: number): string {
  const w = mod(t + 0.5, loop),
    k = Math.floor(w),
    f = w - k,
    g = SEQ[k],
    pv = SEQ[mod(k - 1, 6)],
    e = Math.min(1, f / 0.3),
    q = e * e * (3 - 2 * e),
    /* 滑る歯車のずれ: 上の 2 速は 3 速で右・4 速で左、下の 3 速は 1 速で右・2 速で左 */
    fm = (n: number): number => (n === 3 ? 1 : n === 4 ? -1 : 0),
    fc = (n: number): number => (n === 1 ? 1 : n === 2 ? -1 : 0),
    mx = G[2][0] + SL * (fm(pv) + (fm(g) - fm(pv)) * q),
    cx = G[3][0] + SL * (fc(pv) + (fc(g) - fc(pv)) * q),
    on = e >= 1,
    M = at(0, t + 0.5),
    C = at(1, t + 0.5),
    x = G[g][0],
    up = on && g > 2,
    dn = on && g < 3;
  let s = P('c w', `M14 ${YM}H116M7 ${YC}H112`);
  /* 力の道: 右の上から、かみ合う組と滑る歯車を通って、左のスプロケットへ */
  if (on) s += P('a w', `M116 ${YM}H${r1(up ? Math.min(x, mx) : x)}M${r1(dn ? Math.max(x, cx) : x)} ${YC}H7`);
  /* 相手の爪は 4 速・3 速の上の歯車と、2 速・1 速の下の歯車にある */
  s +=
    dog(G[4][0] + HW, YM, 1, 4.4, 2.8, on && g === 4) +
    dog(G[3][0] - HW, YM, -1, 4.4, 2.8, on && g === 3) +
    dog(G[2][0] + HW, YC, 1, 4.4, 2.8, on && g === 2) +
    dog(G[1][0] - HW, YC, -1, 4.4, 2.8, on && g === 1);
  for (const n of [4, 2, 3, 1]) {
    const [gx, rm, rc] = G[n],
      a = on && n === g,
      /* 上の軸と一緒に回るのは 1・2 速の組、下の軸と一緒に回るのは 3・4 速の組 */
      p = n < 3 ? M * (n === 1 ? 26 : 34) : C * (n === 3 ? 34 : 30);
    s +=
      gear(n === 2 ? mx : gx, YM, rm, a || (n === 2 && up), p, 1) +
      gear(n === 3 ? cx : gx, YC, rc, a || (n === 3 && dn), p, -1);
  }
  s +=
    dog(mx - HW, YM, -1, 2.2, 3.6, on && g === 4) +
    dog(mx + HW, YM, 1, 2.2, 3.6, on && g === 3) +
    dog(cx - HW, YC, -1, 2.2, 3.6, on && g === 2) +
    dog(cx + HW, YC, 1, 2.2, 3.6, on && g === 1);
  return s + gear(9.4, YC, 6.6, on, C * 22, -1);
}
