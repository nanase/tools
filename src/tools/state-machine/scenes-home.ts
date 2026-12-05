/** 家の場面（3） */

import { FAN_ART } from './art-fan';
import { OVEN_ART } from './art-oven';
import { WASH_ART } from './art-wash';
import type { Scene } from './kit';

/* 洗濯機 */
const wash: Scene = {
  id: 'wash',
  g: 'home',
  name: '洗濯機',
  ic: '<rect x="5" y="4" width="22" height="24" rx="2"/><circle cx="16" cy="18" r="6"/><path d="M8 8h6"/>',
  states: [
    { id: 'w0', nm: '待機', x: 80, y: 85 },
    { id: 'w1', nm: '給水', x: 230, y: 50 },
    { id: 'w2', nm: '洗い', x: 380, y: 85 },
    { id: 'w3', nm: 'すすぎ', x: 380, y: 215 },
    { id: 'w4', nm: '脱水', x: 230, y: 250 },
    { id: 'w5', nm: '終了', x: 80, y: 215 },
  ],
  tr: [
    ['w0', { ev: 'start' }, 'w1', { lb: 'スタート', b: -14 }],
    ['w1', { after: 2000 }, 'w2', { lb: '2 秒', b: -14 }],
    ['w2', { after: 3000 }, 'w3', { lb: '3 秒', b: -14 }],
    ['w3', { after: 3000 }, 'w4', { lb: '3 秒', b: -14 }],
    ['w4', { after: 3000 }, 'w5', { lb: '3 秒', b: -14 }],
    ['w5', { ev: 'lid' }, 'w0', { lb: 'ふたを開ける', b: 14 }],
  ],
  vb: '0 0 460 300',
  evs: [
    { id: 'start', lb: 'スタート' },
    { id: 'lid', lb: 'ふたを開ける' },
  ],
  auto: [
    ['lid', 1200],
    ['start', 1200],
    ['start', 1500],
    ['lid', 2500],
    ['lid', 10000],
    ['start', 2500],
  ],
  ...WASH_ART,
};

/* 電子レンジ */
const oven: Scene = {
  id: 'oven',
  g: 'home',
  name: '電子レンジ',
  ic: '<rect x="3" y="8" width="26" height="17" rx="2"/><rect x="6" y="11" width="15" height="11" rx="1"/><circle cx="25" cy="14" r="1.5"/><circle cx="25" cy="20" r="1.5"/>',
  states: [
    { id: 'cl', nm: '待機', x: 90, y: 80 },
    { id: 'op', nm: '扉 開', x: 90, y: 228 },
    { id: 'ht', nm: '加熱', x: 370, y: 80 },
    { id: 'dn', nm: '終了', x: 370, y: 228 },
  ],
  tr: [
    ['cl', { ev: 'open' }, 'op', { lb: '開ける', b: 22 }],
    ['op', { ev: 'close' }, 'cl', { lb: '閉める', b: 22 }],
    ['cl', { ev: 'start' }, 'ht', { lb: 'スタート' }],
    ['ht', { after: 4000 }, 'dn', { lb: '4 秒', side: 1 }],
    ['ht', { ev: 'open' }, 'op', { lb: '開ける', b: 0, lx: -30, ly: -14 }],
    ['dn', { ev: 'open' }, 'op', { lb: '開ける', side: 1 }],
  ],
  vb: '0 0 460 300',
  evs: [
    { id: 'open', lb: '扉を開ける' },
    { id: 'close', lb: '扉を閉める' },
    { id: 'start', lb: 'スタート' },
  ],
  auto: [
    ['start', 1200],
    ['open', 1800],
    ['start', 1200],
    ['close', 1300],
    ['start', 1000],
    ['close', 5800],
    ['open', 1200],
    ['close', 2000],
    ['open', 2200],
  ],
  ...OVEN_ART,
};

/* 扇風機 */
const fan: Scene = {
  id: 'fan',
  g: 'home',
  name: '扇風機',
  ic: '<circle cx="16" cy="13" r="10"/><path d="M16 13l-4-7M16 13l7 3M16 13l-3 8M16 23v6M10 29h12"/>',
  states: [
    { id: 'off', nm: '切', x: 230, y: 165 },
    { id: 'lo', nm: '弱', x: 80, y: 65 },
    { id: 'md', nm: '中', x: 380, y: 65 },
    { id: 'hi', nm: '強', x: 230, y: 268 },
  ],
  tr: [
    ['off', { ev: 'spd' }, 'lo', { lb: '風量', b: 16 }],
    ['lo', { ev: 'spd' }, 'md', { lb: '風量', b: -30 }],
    ['md', { ev: 'spd' }, 'hi', { lb: '風量', b: -40 }],
    ['hi', { ev: 'spd' }, 'lo', { lb: '風量', b: -40 }],
    ['lo', { ev: 'off' }, 'off', { lb: '切', b: 16 }],
    ['md', { ev: 'off' }, 'off', { lb: '切', b: 0, side: 1 }],
    ['hi', { ev: 'off' }, 'off', { lb: '切', b: 0, side: -1 }],
  ],
  vb: '0 0 460 320',
  evs: [
    { id: 'spd', lb: '風量' },
    { id: 'off', lb: '切' },
  ],
  auto: [
    ['off', 1200],
    ['spd', 1200],
    ['spd', 2200],
    ['spd', 2200],
    ['spd', 2200],
    ['off', 2200],
    ['off', 1400],
  ],
  ...FAN_ART,
};

export const HOME: readonly Scene[] = [wash, oven, fan];
