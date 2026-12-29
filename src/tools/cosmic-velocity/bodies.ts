/** 月・惑星・近い恒星の値と、それを図に描く処理 */
import { FOCAL } from './camera';
import type { Overlay } from './overlay';
import { AU, fromEquator, LY, YEAR } from './space';
import { add, mul, smoothLog, unit, type V } from './vec';

export interface Planet {
  name: string;
  /** 太陽からの距離 [km] と、太陽を回る周期 [年]（NASA NSSDCA） */
  r: number;
  years: number;
  color: string;
  /** 打ち出したときの、軌道の上の角度 [rad]。図で重ならないように決めた値で、実際の並びではない */
  start: number;
}
const planet = (name: string, r: number, years: number, color: string, start: number): Planet => ({
  name,
  r: r * 1e6,
  years,
  color,
  start,
});
export const PLANETS: readonly Planet[] = [
  planet('水星', 57.9, 0.241, '#b9aea2', 2.2),
  planet('金星', 108.2, 0.615, '#e8d6a8', 4),
  planet('火星', 228, 1.881, '#e0805a', 1.1),
  planet('木星', 778.5, 11.86, '#dcb48a', 5.1),
  planet('土星', 1432, 29.4, '#e6d3a0', 0.4),
  planet('天王星', 2867, 83.7, '#a8dbe0', 2.7),
  planet('海王星', 4515, 163.7, '#6f95f0', 3.6),
];

/** 月までの距離 [km] と、地球を回る周期 [秒] */
export const MOON = { r: 384400, period: 27.3217 * 86400 };

/** 近い恒星。Hipparcos 新整約の赤経・赤緯 [度] と年周視差 [ミリ秒角] */
const STARS: readonly (readonly [string, number, number, number])[] = [
  ['アルファ・ケンタウリ', 219.92040813, -60.83514522, 754.81],
  ['シリウス', 101.28854105, -16.71314306, 379.21],
  ['ベガ', 279.23410825, 38.78299326, 130.23],
  ['アルタイル', 297.69450819, 8.86738473, 194.95],
  ['フォーマルハウト', 344.41177299, -29.6218368, 129.81],
];
/** 近い恒星の名前と、太陽から見た位置 [km]。距離は年周視差から求める（1 パーセク = 3.26156 光年） */
export const NEAR: readonly { name: string; p: V; r: number }[] = STARS.map(([name, ra, dec, parallax]) => {
  const r = (3261.56 / parallax) * LY;
  return { name, p: mul(fromEquator(ra, dec), r), r };
});

const X: V = [1, 0, 0],
  Y: V = [0, 1, 0],
  ORBIT = '#7d95ab';

/** 月と、月の軌道が見える縮尺での地球 */
export function drawMoon(o: Overlay, earth: V, t: number): void {
  const { cam } = o,
    s = cam.scale,
    moon = smoothLog(s, 1e5, 3.4e5) * (1 - smoothLog(s, 2.5e6, 7e6));
  if (moon > 0.02) {
    const tilt: V = [0, 0.996, 0.09],
      a = 2.5 + (t / MOON.period) * 2 * Math.PI;
    o.ring(earth, X, tilt, MOON.r, ORBIT, moon * 0.55);
    const [x, y] = cam.project(add(add(earth, X, MOON.r * Math.cos(a)), tilt, MOON.r * Math.sin(a)));
    o.dot(x, y, 3, '#d8dbd8', moon);
    o.labels.point(x, y, 4);
    o.name('月', '月', x, y, '#dfe5e9', { alpha: moon });
  }
  const home = smoothLog(s, 4e5, 9e5) * (1 - smoothLog(s, 3e7, 6e7));
  if (home > 0.02) {
    const [x, y] = cam.project(earth);
    o.dot(x, y, 3, '#7db8f0', home);
    o.labels.point(x, y, 4);
    o.name('地球', '地球', x, y, '#cfe4fb', { alpha: home, side: 'left', gap: 9 });
  }
}

/** 惑星と近い恒星。rate は 1 秒に進む時間 [秒] */
export function drawSystem(o: Overlay, sun: V, earth: V, t: number, rate: number): void {
  const { cam } = o,
    s = cam.scale;
  const body = (name: string, r: number, years: number, p: V, color: string, size: number): void => {
    const alpha = smoothLog(s, r * 0.25, r * 0.9) * (1 - smoothLog(s, r * 25, r * 160));
    if (alpha < 0.02) return;
    const named = (r / s) * cam.half > 46;
    o.ring(sun, X, Y, r, ORBIT, alpha * 0.5);
    /* 目で追えないほど速く回るときは、軌道だけにして軌道に名前を付ける */
    if (rate > 0.35 * years * YEAR) {
      const [x, y] = cam.project(add(sun, unit([-1, -0.6, 0]), r));
      if (named) o.name(name, name, x, y, '#aab6c2', { alpha: alpha * 0.9, gap: 5 });
      return;
    }
    const [x, y] = cam.project(p);
    o.dot(x, y, size, color, alpha);
    o.labels.point(x, y, size + 1);
    if (named) o.name(name, name, x, y, '#dfe5e9', { alpha });
  };
  body('地球', AU, 1, earth, '#7db8f0', 3.4);
  for (const q of PLANETS) {
    const a = q.start + (2 * Math.PI * t) / (q.years * YEAR);
    body(q.name, q.r, q.years, add(sun, [q.r * Math.cos(a), q.r * Math.sin(a), 0]), q.color, q.r > 7e8 ? 3.6 : 2.6);
  }
  for (const q of NEAR) {
    const alpha = smoothLog(s, q.r * 0.5, q.r * 1.1) * (1 - smoothLog(s, q.r * 9, q.r * 40));
    if (alpha < 0.03) continue;
    const [x, y, depth] = cam.project(add(sun, q.p));
    if (depth > FOCAL - 0.2) continue;
    o.dot(x, y, 2.4, '#fff', alpha);
    o.labels.point(x, y, 3);
    o.name(q.name, q.name, x, y, '#cdd6dd', { alpha });
  }
}
