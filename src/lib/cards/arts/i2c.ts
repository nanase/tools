import { mod, P, r1 } from '../draw';

export const loop = 6;

const X = [17, 46, 75, 104],
  YD = 6,
  YC = 13;
/** 部品の形（塗る面と、上に重ねる線）。左からマイコン・温度センサ・EEPROM・時計 */
const DEV: [string, string][] = [
  ['M8 24H26V42H8Z', 'M8 28H4.5M8 33H4.5M8 38H4.5M26 28H29.5M26 33H29.5M26 38H29.5M13 29H21V37H13Z'],
  ['M42.5 25a3.5 3.5 0 0 1 7 0V33.2a6.3 6.3 0 1 1 -7 0Z', 'M46 28V38'],
  [
    'M65.5 26C65.5 20.5 84.5 20.5 84.5 26V40.5C84.5 46 65.5 46 65.5 40.5Z',
    'M65.5 26C65.5 31.5 84.5 31.5 84.5 26M65.5 33.3C65.5 38.8 84.5 38.8 84.5 33.3',
  ],
  ['M104 22a11 11 0 1 0 0.01 0Z', 'M104 27V33L108.5 36'],
];
/** 部品ごとの、SDA の線の x・SCL の線の x・線の下の端 */
const LEAD: [number, number, number][] = [
  [12, 22, 25],
  [43.8, 48.2, 26],
  [70, 80, 23],
  [99, 109, 24],
];

/* I2C: 上の線が SDA、下の線が SCL。2 秒ごとに、マイコンが出したアドレスのビット（青）が SDA を全部の部品まで進み、
   呼ばれた部品が光って返事（橙）を返す。呼ぶ相手は温度計・メモリ・時計の順 */
export function art(t: number): string {
  const u = mod(t + 1.15, loop),
    who = 1 + Math.floor(u / 2 + 1e-9),
    v = mod(u, 2),
    on = v > 0.85 && v < 1.9;
  let s = P('b', `M4 ${YD}H116`) + P('a', `M4 ${YC}H116`),
    dots = '';
  DEV.forEach((_, i) => {
    const sel = i === 0 || (i === who && on),
      [xd, xc, y] = LEAD[i];
    s += P('b', `M${xd} ${YD}V${y}`) + P('a', `M${xc} ${YC}V${y}`);
    dots += `<circle class="fb" cx="${xd}" cy="${YD}" r="2"/><circle class="fa" cx="${xc}" cy="${YC}" r="2"/>`;
    s +=
      P('hd', DEV[i][0]) +
      (sel ? P(i ? 'fa' : 'fc', DEV[i][0], i ? ' opacity=".65"' : ' style="opacity:.3"') : '') +
      P('c', DEV[i][0] + DEV[i][1]);
  });
  s += dots;
  const sq = (c: string, x: number): string =>
    x > 12 && x < 113
      ? `<rect class="hd" x="${r1(x - 3.4)}" y="${YD - 3.4}" width="6.8" height="6.8"/><rect class="${c}" x="${r1(x - 2.6)}" y="${YD - 2.6}" width="5.2" height="5.2"/>`
      : '';
  if (v < 0.95) for (let k = 0; k < 3; k++) s += sq('fb', 12 + v * 145 - k * 9);
  if (v > 1 && v < 1.6) s += sq('ka', X[who] - 5 - ((v - 1) / 0.6) * (X[who] - 17));
  return s;
}
