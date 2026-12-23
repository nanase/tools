/** 街・駅の場面（7） */

import { DOOR_ART } from './art-door';
import { ELEV_ART } from './art-elev';
import { GATE_ART } from './art-gate';
import { PARK_ART } from './art-park';
import { RAIL_ART } from './art-rail';
import { VEND_ART } from './art-vend';
import { XWALK_ART } from './art-xwalk';
import type { Scene } from './kit';

/* 押しボタン式信号機 */
const xwalk: Scene = {
  id: 'xwalk',
  g: 'town',
  name: '押しボタン式信号機',
  ic: '<rect x="6" y="9" width="20" height="9" rx="3"/><circle cx="11" cy="13.5" r="2"/><circle cx="16" cy="13.5" r="2"/><circle cx="21" cy="13.5" r="2"/><path d="M16 18v10"/>',
  states: [
    { id: 'cg', nm: '車 青', x: 80, y: 122 },
    { id: 'cw', nm: '待ち', x: 230, y: 52 },
    { id: 'cy', nm: '車 黄', x: 380, y: 122 },
    { id: 'pg', nm: '歩行者\n青', x: 330, y: 250 },
    { id: 'pf', nm: '歩行者\n点滅', x: 130, y: 250 },
  ],
  tr: [
    ['cg', { ev: 'push' }, 'cw', { lb: '押す', b: -18 }],
    ['cw', { after: 2500 }, 'cy', { lb: '2.5 秒', b: -18 }],
    ['cy', { after: 2000 }, 'pg', { lb: '2 秒', b: -14 }],
    ['pg', { after: 5000 }, 'pf', { lb: '5 秒', b: -14 }],
    ['pf', { after: 3000 }, 'cg', { lb: '3 秒', b: -14 }],
  ],
  vb: '0 -14 460 314',
  evs: [{ id: 'push', lb: 'ボタンを押す' }],
  auto: [
    ['push', 2600],
    ['push', 1500],
    ['push', 13000],
  ],
  ...XWALK_ART,
};

/* 踏切 */
const rail: Scene = {
  id: 'rail',
  g: 'town',
  name: '踏切',
  ic: '<path d="M8 6L24 18M24 6L8 18M16 12v16"/><circle cx="11" cy="22" r="2"/><circle cx="21" cy="22" r="2"/>',
  states: [
    { id: 'op', nm: '開', x: 90, y: 80 },
    { id: 'al', nm: '警報', x: 370, y: 80 },
    { id: 'cl', nm: '閉', x: 370, y: 225 },
    { id: 'up', nm: '遮断機\n上昇', x: 90, y: 225 },
  ],
  tr: [
    ['op', { ev: 'come' }, 'al', { lb: '電車が近づく' }],
    ['al', { after: 3000 }, 'cl', { lb: '3 秒', side: 1 }],
    ['cl', { ev: 'pass' }, 'up', { lb: '電車が通り過ぎる' }],
    ['up', { after: 2000 }, 'op', { lb: '2 秒', side: 1 }],
    ['up', { ev: 'come' }, 'al', { lb: '次の電車が近づく', b: -10 }],
  ],
  vb: '0 0 460 300',
  evs: [
    { id: 'come', lb: '電車が近づく' },
    { id: 'pass', lb: '電車が通り過ぎる' },
  ],
  auto: [
    ['come', 1500],
    ['come', 1200],
    ['pass', 6200],
    ['come', 1000],
    ['pass', 7600],
    ['pass', 1500],
    ['come', 3500],
  ],
  ...RAIL_ART,
};

/* 駅の改札 */
const gate: Scene = {
  id: 'gate',
  g: 'town',
  name: '駅の改札',
  ic: '<rect x="4" y="8" width="8" height="18" rx="2"/><rect x="20" y="8" width="8" height="18" rx="2"/><path d="M12 17h4M20 17h-4"/>',
  states: [
    { id: 'g0', nm: '待機', x: 85, y: 150 },
    { id: 'g1', nm: '通行可', x: 310, y: 62 },
    { id: 'g2', nm: '通行\n止め', x: 310, y: 238 },
  ],
  tr: [
    ['g0', { ev: 'touch' }, 'g1', { lb: 'タッチ', b: -16 }],
    ['g1', { ev: 'pass' }, 'g0', { lb: '通る', b: -12 }],
    ['g0', { ev: 'pass' }, 'g2', { lb: 'タッチせずに通る', b: 40 }],
    ['g2', { ev: 'back' }, 'g0', { lb: '戻る', b: 12 }],
    ['g1', { after: 6000 }, 'g0', { lb: '6 秒', b: 80 }],
  ],
  vb: '0 0 450 300',
  evs: [
    { id: 'touch', lb: 'タッチ' },
    { id: 'pass', lb: '通る' },
    { id: 'back', lb: '戻る' },
  ],
  auto: [
    ['touch', 1000],
    ['touch', 900],
    ['pass', 1500],
    ['back', 2400],
    ['pass', 1200],
    ['back', 2400],
    ['touch', 1100],
    ['pass', 2600],
    ['touch', 2600],
    ['pass', 7600],
  ],
  ...GATE_ART,
};

/* 自動ドア */
const door: Scene = {
  id: 'door',
  g: 'town',
  name: '自動ドア',
  ic: '<rect x="5" y="5" width="22" height="23" rx="1"/><path d="M16 5v23M9 16h4M23 16h-4"/><path d="M11 14l-2 2l2 2M21 14l2 2l-2 2"/>',
  states: [
    { id: 'cl', nm: '閉', x: 70, y: 150 },
    { id: 'op', nm: '開く\n途中', x: 205, y: 58 },
    { id: 'on', nm: '開', x: 340, y: 150 },
    { id: 'cs', nm: '閉まる\n途中', x: 205, y: 242 },
  ],
  tr: [
    ['cl', { ev: 'sense' }, 'op', { lb: '人が来る', b: -18 }],
    ['op', { after: 1000 }, 'on', { lb: '1 秒', b: -18 }],
    ['on', { ev: 'sense' }, 'on', { lb: '人が来る', la: -50 }],
    ['on', { after: 3000 }, 'cs', { lb: '3 秒', b: -18 }],
    ['cs', { after: 1000 }, 'cl', { lb: '1 秒', b: -18 }],
    ['cs', { ev: 'sense' }, 'op', { lb: '人が来る', side: 1 }],
  ],
  vb: '0 -14 470 314',
  evs: [{ id: 'sense', lb: '人が来る' }],
  auto: [
    ['sense', 1500],
    ['sense', 500],
    ['sense', 2000],
    ['sense', 4200],
    ['sense', 7000],
  ],
  ...DOOR_ART,
};

/* 駐車場のゲート */
const park: Scene = {
  id: 'park',
  g: 'town',
  name: '駐車場のゲート',
  ic: '<rect x="4" y="12" width="7" height="15" rx="1"/><path d="M11 18h17"/><path d="M6 16h3"/>',
  states: [
    { id: 'wt', nm: '待機', x: 80, y: 150 },
    { id: 'tk', nm: '発券', x: 230, y: 58 },
    { id: 'op', nm: '開', x: 380, y: 150 },
    { id: 'dn', nm: '閉まる\n途中', x: 230, y: 242 },
  ],
  tr: [
    ['wt', { ev: 'car' }, 'tk', { lb: '車が来る', b: -18 }],
    ['tk', { ev: 'take' }, 'op', { lb: '券を取る', b: -18 }],
    ['op', { ev: 'pass' }, 'dn', { lb: '車が通る', b: -18 }],
    ['dn', { after: 2000 }, 'wt', { lb: '2 秒', b: -18 }],
  ],
  vb: '0 -14 460 314',
  evs: [
    { id: 'car', lb: '車が来る' },
    { id: 'take', lb: '券を取る' },
    { id: 'pass', lb: '車が通る' },
  ],
  auto: [
    ['car', 1500],
    ['pass', 1600],
    ['take', 1200],
    ['pass', 2000],
    ['take', 1500],
    ['car', 2500],
    ['take', 1500],
    ['pass', 1800],
    ['car', 5000],
  ],
  ...PARK_ART,
};

/* エレベータ */
const elev: Scene = {
  id: 'elev',
  g: 'town',
  name: 'エレベータ',
  ic: '<rect x="7" y="4" width="18" height="24" rx="2"/><path d="M12 13l4-5l4 5zM12 19l4 5l4-5z"/>',
  states: [
    { id: 'f1', nm: '1 階', x: 80, y: 150 },
    { id: 'up', nm: '上昇', x: 230, y: 58 },
    { id: 'f2', nm: '2 階', x: 380, y: 150 },
    { id: 'dn', nm: '下降', x: 230, y: 242 },
  ],
  tr: [
    ['f1', { ev: 'b2' }, 'up', { lb: '2 階を押す', b: -18 }],
    ['up', { after: 2500 }, 'f2', { lb: '2.5 秒', b: -18 }],
    ['f2', { ev: 'b1' }, 'dn', { lb: '1 階を押す', b: -18 }],
    ['dn', { after: 2500 }, 'f1', { lb: '2.5 秒', b: -18 }],
  ],
  vb: '0 -14 460 314',
  evs: [
    { id: 'b1', lb: '1 階を押す' },
    { id: 'b2', lb: '2 階を押す' },
  ],
  auto: [
    ['b2', 1800],
    ['b1', 1000],
    ['b2', 900],
    ['b1', 3200],
    ['b1', 3500],
    ['b2', 1400],
    ['b2', 3600],
  ],
  ...ELEV_ART,
};

/* 自動販売機（150 円の 1 品、50 円玉と 100 円玉） */
const vend: Scene = {
  id: 'vend',
  g: 'town',
  name: '自動販売機',
  ic: '<rect x="7" y="4" width="18" height="24" rx="2"/><rect x="10" y="7" width="12" height="7"/><path d="M20 17v4M10 24h8"/>',
  states: [
    { id: 'v0', nm: '0 円', x: 48, y: 135 },
    { id: 'v1', nm: '50 円', x: 175, y: 135 },
    { id: 'v2', nm: '100 円', x: 302, y: 135 },
    { id: 'vo', nm: '缶を\n出す', x: 429, y: 135 },
  ],
  tr: [
    ['v0', { ev: 'c50' }, 'v1', { lb: '50 円' }],
    ['v1', { ev: 'c50' }, 'v2', { lb: '50 円' }],
    ['v2', { ev: 'c50' }, 'vo', { lb: '50/100', ly: -4 }],
    ['v2', { ev: 'c100' }, 'vo', { hide: 1, as: 2, change: 1 }],
    ['v0', { ev: 'c100' }, 'v2', { lb: '100 円', b: -100 }],
    ['v1', { ev: 'c100' }, 'vo', { lb: '100 円', b: -170 }],
    ['v1', { ev: 'ret' }, 'v0', { lb: '返却', b: -34, lx: 14 }],
    ['v2', { ev: 'ret' }, 'v0', { lb: '返却', b: -124 }],
    ['vo', { after: 1600 }, 'v0', { lb: '1.6 秒', b: -290 }],
  ],
  vb: '0 0 478 320',
  evs: [
    { id: 'c50', lb: '50 円を入れる' },
    { id: 'c100', lb: '100 円を入れる' },
    { id: 'ret', lb: '返却' },
  ],
  auto: [
    ['ret', 1300],
    ['c100', 1300],
    ['c50', 1500],
    ['c50', 2600],
    ['c50', 1200],
    ['c50', 1200],
    ['c100', 2600],
    ['c100', 1200],
    ['c50', 2800],
    ['ret', 1500],
  ],
  ...VEND_ART,
};

export const TOWN: readonly Scene[] = [xwalk, rail, gate, door, park, elev, vend];
