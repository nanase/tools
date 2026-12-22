import { P, r1, TAU } from '../draw';

/**
 * 円軌道で近似した惑星: 軌道半径 [au]・会合周期 [日]・最接近の日（2026-11-22 から）・赤道半径 [km]。
 * 会合周期は 1 周（金星 4 回分の 2336 日）で割り切れる値に丸めた（水星 20 回・火星 3 回・ほかは 6 回）
 */
const SS_PL: readonly (readonly [number, number, number, number])[] = [
  [0.387, 116.8, 3, 2440],
  [0.723, 584, -29, 6052],
  [1.524, 778.67, 90, 3396],
  [5.203, 389.33, 81, 71492],
  [9.537, 389.33, -49, 60268],
  [19.19, 389.33, 3, 25559],
  [30.07, 389.33, -57, 24764],
];

/** 図柄の上の x 座標と、中心の高さ */
const SS_X = [6.5, 26, 48, 67.5, 92.5, 108, 114],
  CY = 24;

/** 球の面の、北緯 n 度から s 度までの縞。f はつぶれ（短半径 / 長半径） */
function band(cx: number, r: number, n: number, s: number, f: number): string {
  const at = (la: number): [number, number] => [
      r * Math.cos((la * TAU) / 360),
      CY - r * f * Math.sin((la * TAU) / 360),
    ],
    [wn, yn] = at(n),
    [ws, ys] = at(s),
    R = `${r1(r)} ${r1(r * f)}`;
  return `M${r1(cx - wn)} ${r1(yn)}H${r1(cx + wn)}A${R} 0 0 1 ${r1(cx + ws)} ${r1(ys)}H${r1(cx - ws)}A${R} 0 0 1 ${r1(cx - wn)} ${r1(yn)}Z`;
}

/** 土星の環の、奥（front = false）か手前の半分 */
function ring(cx: number, r: number, front: boolean): string {
  const h = front ? 0 : 1,
    o = r * 2.27,
    u = r * 1.4,
    arc = (v: number, w: number, g: number): string => `A${r1(v)} ${r1(v * 0.3)} 0 0 ${w} ${r1(cx + g * v)} ${CY}`;
  return `M${r1(cx - o)} ${CY}${arc(o, h, 1)}H${r1(cx + u)}${arc(u, 1 - h, -1)}Z`;
}

export const loop = 24;

/* 太陽系: 地球から見た 7 惑星を同じ倍率で並べる。金星が近づいて大きく細くなり、また離れる（6 秒で金星の 1 周期、12 コマ/秒）。
   木星と土星の塗りは、それぞれのカード（jv.ts・st.ts）にそろえる */
export function art(t: number): string {
  const day = ((Math.floor(t * 12) / 12) * 584) / 6;
  let o = '';
  SS_PL.forEach(([a, S, t0, re], i) => {
    const th = (TAU * (day - t0)) / S,
      d = Math.sqrt(1 + a * a - 2 * a * Math.cos(th)),
      /* 遠い惑星は点で残す */
      r = Math.max(1.6, (re / d) * 0.0006894),
      R = r1(r),
      x = SS_X[i],
      disc = (cls: string, ex = '', f = 1): string =>
        `<ellipse class="${cls}" cx="${x}" cy="${CY}" rx="${R}" ry="${r1(r * f)}"${ex}/>`,
      edge = (f = 1): string => disc(r < 3 ? 'c t' : 'c', '', f),
      globe = (f: number, stripes: string): string =>
        disc('hd', '', f) +
        disc('fa', ' opacity=".16"', f) +
        P('fc', stripes, ' style="opacity:.3"') +
        P('fa', stripes, ' opacity=".42"') +
        edge(f);
    if (i < 2) {
      /* 欠けた円盤。明るい側は最接近の前が右（夕方）、後が左（明け方） */
      const k = (1 + (a * a + d * d - 1) / (2 * a * d)) / 2,
        s1 = Math.sin(th) > 0 ? 0 : 1,
        s2 = k > 0.5 ? s1 : 1 - s1,
        y0 = r1(CY - r),
        y1 = r1(CY + r);
      o +=
        disc('hd') +
        disc('fc', ' style="opacity:0.2"') +
        P(
          i ? 'fa' : 'fc',
          `M${x} ${y0}A${R} ${R} 0 0 ${s1} ${x} ${y1}A${r1(r * Math.abs(2 * k - 1))} ${R} 0 0 ${s2} ${x} ${y0}Z`,
        ) +
        edge();
    } else if (i === 2) o += disc('hd') + disc('ka', ' opacity=".6"') + edge();
    else if (i === 3) {
      const f = 0.935;
      /* 大赤斑 */
      o += `${globe(f, band(x, r, 19, 6, f) + band(x, r, -7, -22, f) + band(x, r, -44, -64, f))}<ellipse class="ka" cx="${r1(x + r * 0.33)}" cy="${r1(CY + r * 0.34)}" rx="${r1(r * 0.23)}" ry="${r1(r * 0.13)}" opacity=".6"/>`;
    } else if (i === 4) {
      const f = 0.9;
      o +=
        P('fc', ring(x, r, false), ' style="opacity:.7"') +
        globe(f, band(x, r, 50, 20, f)) +
        P('hd', ring(x, r, true)) +
        P('fc', ring(x, r, true), ' style="opacity:.7"');
    } else o += disc('hd') + disc('fb', i === 5 ? ' opacity=".55"' : '');
  });
  return o;
}
