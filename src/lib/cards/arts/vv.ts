import { mod, P, r1, TAU } from '../draw';

export const loop = 4;

const X0 = 4,
  X1 = 45,
  /* パルスの 1 周期の長さ（5 パルス） */
  L = 41;
/** 正弦波と三角波を比べたオンの区間 [始め, 終わり]（1 周期を 1 とする） */
const ON = ((): [number, number][] => {
  const tri = (x: number): number => {
    const q = x - Math.floor(x);
    return q < 0.25 ? 4 * q : q < 0.75 ? 2 - 4 * q : 4 * q - 4;
  };
  const o: [number, number][] = [];
  let st = -1;
  for (let i = 0; i <= 900; i++) {
    const u = i / 900,
      on = 0.85 * Math.sin(TAU * u) >= -tri(5 * u) && i < 900;
    if (on && st < 0) st = u;
    if (!on && st >= 0) {
      o.push([st, u]);
      st = -1;
    }
  }
  return o;
})();
/** 台車: 車輪 2 つと横の梁 */
const bogie = (x: number, a: number): string => {
  let s = P('c w', `M${x - 5.5} 36H${x + 5.5}`);
  for (const w of [x - 4.6, x + 4.6])
    s += `<circle class="fs" cx="${w}" cy="38.4" r="3.4"/>${P('c', `M${r1(w - 2 * Math.cos(a))} ${r1(38.4 - 2 * Math.sin(a))}L${r1(w + 2 * Math.cos(a))} ${r1(38.4 + 2 * Math.sin(a))}`)}`;
  return s;
};

/* VVVF: 右へ走る先頭車。架線からパンタグラフで電気を取り、床下のインバータ（黄）がオン・オフの波にする。
   波は車の後ろへ流れる */
export function art(t: number): string {
  const u = mod(t / loop, 1),
    a = u * TAU * 4;
  /* 出力の波。左端と車の側の端は区間を切りそろえる */
  let d = '',
    y = 0;
  const lo = 18,
    hi = 35;
  const ev: [number, number][] = [];
  for (let k = -3; k < 3; k++)
    for (const [p, q] of ON) ev.push([X0 + (p + k - 2 * u + 2) * L, lo], [X0 + (q + k - 2 * u + 2) * L, hi]);
  for (const [x, v] of ev) {
    if (x <= X0) {
      y = v;
      continue;
    }
    if (!d) d = `M${X0} ${y || hi}`;
    if (x >= X1) break;
    d += `H${r1(x)}V${v}`;
  }
  d += `H${X1}`;
  let rail = '';
  for (let i = 0; i < 9; i++) {
    const x = X0 + mod(i * 14 - u * 84, 126) - 7;
    if (x > X0 && x < 110) rail += `M${r1(x)} 46h5`;
  }
  return (
    P('a', d) +
    /* 架線とパンタグラフ */
    P('b', 'M4 4.4H116') +
    P('c', 'M66 11L71 7.8L66 5M63 4.8H69') +
    /* 車体 */
    P('fs', 'M50 11H104Q110 11 112.5 19L114.5 29V33H48V13Q48 11 50 11Z') +
    P('fb', 'M48.7 26.5H113.6V29H48.7Z', ' opacity=".6"') +
    P('fc', 'M61 15H73V24H61ZM83 15H95V24H83Z', ' style="opacity:.45"') +
    P('fb', 'M104 15H107.5L110.5 24H104Z', ' opacity=".6"') +
    P('c', 'M51.5 32V15H57.5V32M76 32V15H80.5V32M98 32V15H101.5V32') +
    bogie(58.5, a) +
    bogie(102.5, a) +
    P('hd', 'M70 34H91V41H70Z') +
    P('fa', 'M70 34.4H91V41H70Z') +
    P('c', 'M4 43H116') +
    P('c', rail)
  );
}
