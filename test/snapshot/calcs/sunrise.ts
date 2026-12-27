/**
 * sunrise の計算の固定。sun（太陽の位置）・day（1 日の日の出入り）・year（1 年の昼夜の格子）・tz（時差と現地の日）・sky（地点の数値）。
 * 日時は 2026 年の固定の瞬間。tz は地域名で引くので、実行する環境の TZ に依らない。
 * map の描画（画素の塗り・海岸線）・yearview の drawYear・sky の drawSky・lookupZone（ネットワーク）・client は対象外
 */

import { dayOf } from '../../../src/tools/sunrise/day';
import { boundView, FULL, LANDC, lonLatAt, OCEAN, rgb } from '../../../src/tools/sunrise/map';
import { factsOf, num, skyCenter, skyX, solsticeNames } from '../../../src/tools/sunrise/sky';
import { apparent, band, geoAltAz, siteSun, subsolar, sunEq, sunEqLow } from '../../../src/tools/sunrise/sun';
import {
  approx,
  fromWall,
  hasDst,
  localDay,
  offText,
  shiftTime,
  stdOffset,
  wallMs,
  zoneOffset,
} from '../../../src/tools/sunrise/tz';
import { yearGrid } from '../../../src/tools/sunrise/year';
import { yearPick } from '../../../src/tools/sunrise/yearview';
import type { Scenes } from '../support';

/** 見る瞬間（UTC）: 夏至・冬至・春分・夏時間の切り替わりの前後 */
const MS = [
  Date.UTC(2026, 5, 21, 3, 0),
  Date.UTC(2026, 11, 21, 15, 30),
  Date.UTC(2026, 2, 20, 12, 0),
  Date.UTC(2026, 2, 8, 6, 45),
];
/** 地点: 東京・ロンドン・ニューヨーク・シドニー・トロムソ（北極圏）・赤道 */
const SITES: [string, number, number, string | null][] = [
  ['東京', 35.68, 139.77, 'Asia/Tokyo'],
  ['ロンドン', 51.5, -0.12, 'Europe/London'],
  ['ニューヨーク', 40.71, -74.0, 'America/New_York'],
  ['シドニー', -33.87, 151.21, 'Australia/Sydney'],
  ['トロムソ', 69.65, 18.96, 'Europe/Oslo'],
  ['赤道', 0, -78.5, null],
];

const scenes: Scenes = {
  'map/色と座標': () => ({
    colors: [LANDC, OCEAN, LANDC.map(rgb)],
    ll: [
      [0, 0],
      [100, 50],
      [-30, 120],
      [400, 20],
    ].map(([x, y]) => [
      lonLatAt(x, y, 360, 180),
      lonLatAt(x, y, 360, 180, { z: 3, x: 40, y: -20 }),
      lonLatAt(x, y, 360, 180, FULL),
    ]),
    bound: [
      [1, 500, 500],
      [3, 2000, 400],
      [3, -1500, -400],
      [8, 0, 0],
    ].map(([z, x, y]) => boundView(z, x, y, 360, 180)),
  }),
  'yearview/yearPick': () => {
    const g = { L: 10, T: 5, pw: 365, ph: 144, nd: 365, year: 2026 };
    return [
      [10, 5],
      [100, 80],
      [374, 148],
      [375, 149],
      [5, 5],
      [200, 200],
    ].map(([x, y]) => yearPick(x, y, g));
  },

  'sun/sunEq sunEqLow': () => MS.map((ms) => ({ ms, hi: sunEq(ms), low: sunEqLow(ms) })),
  'sun/geoAltAz subsolar siteSun': () =>
    MS.map((ms) => ({
      ms,
      sub: subsolar(sunEq(ms)),
      sites: SITES.map(([n, lat, lon]) => ({ n, geo: geoAltAz(sunEq(ms), lat, lon), site: siteSun(ms, lat, lon) })),
    })),
  'sun/band apparent': () =>
    [-30, -19, -18, -12, -6, -0.9, -0.833, -0.8, 0, 5, 40, 90].map((h) => ({ h, band: band(h), app: apparent(h) })),

  'day/dayOf': () =>
    SITES.map(([n, lat, lon]) => {
      const d0 = Date.UTC(2026, 5, 21) - 9 * 36e5,
        d = dayOf(lat, lon, d0, d0 + 864e5);
      return { n, ...d };
    }),
  'day/dayOf 冬至': () =>
    SITES.map(([n, lat, lon]) => {
      const d0 = Date.UTC(2026, 11, 21) - 5 * 36e5,
        d = dayOf(lat, lon, d0, d0 + 864e5);
      return { n, ...d };
    }),

  'year/yearGrid': () => {
    const g = yearGrid(35.68, 139.77, 2026, () => 9 * 36e5),
      h = yearGrid(69.65, 18.96, 2026, (ms) => zoneOffset('Europe/Oslo', 18.96, ms));
    return { tokyo: g, tromso: h };
  },

  'tz/zoneOffset': () =>
    SITES.map(([n, , lon, z]) => ({
      n,
      off: MS.map((ms) => zoneOffset(z, lon, ms)),
      text: offText(zoneOffset(z, lon, MS[0])),
    })),
  'tz/stdOffset hasDst approx': () =>
    SITES.map(([n, , lon, z]) => ({
      n,
      std: stdOffset(z, lon, MS[0]),
      dst: hasDst(z, lon, MS[0]),
      approx: approx(z),
    })),
  'tz/offText': () => [0, 9 * 36e5, -5 * 36e5, 5.5 * 36e5, -3.5 * 36e5, 12.75 * 36e5].map(offText),
  'tz/wallMs fromWall shiftTime localDay': () => {
    const off = (ms: number) => zoneOffset('America/New_York', -74, ms),
      wall = wallMs({ year: 2026, month: 3, day: 8, hour: 12, minute: 0, second: 0 });
    return {
      wall,
      old: wallMs({ year: 50, month: 1, day: 1, hour: 0, minute: 0, second: 0 }),
      from: fromWall(wall, off),
      shift: [86400, 3600, -86400 * 2].map((s) => shiftTime(fromWall(wall, off), s, off)),
      day: [Date.UTC(2026, 2, 8, 12), Date.UTC(2026, 10, 1, 12), Date.UTC(2026, 5, 1, 12)].map((ms) =>
        localDay(ms, off),
      ),
    };
  },

  'sky/札と位置': () => ({
    num: [0, -0.04, 12.345, -7.5, 90].map((v) => num(v, 1)),
    names: [solsticeNames(35), solsticeNames(-35)],
    center: [skyCenter(35), skyCenter(-35)],
    x: [0, 90, 180, 270, 359].map((az) => skyX(az, 180, 10, 360)),
  }),
  'sky/factsOf': () =>
    SITES.map(([n, lat, lon, z]) => {
      const d0 = Date.UTC(2026, 5, 21) - zoneOffset(z, lon, Date.UTC(2026, 5, 21, 12)),
        day = dayOf(lat, lon, d0, d0 + 864e5);
      return { n, f: factsOf(day, siteSun(d0 + 6 * 36e5, lat, lon), (ms) => new Date(ms).toISOString().slice(11, 16)) };
    }),
};

export default scenes;
