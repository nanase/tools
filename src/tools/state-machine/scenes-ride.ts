/** 乗り物・道具の場面（3） */
import { CAM_ART } from './art-cam';
import { SW_ART } from './art-sw';
import { TURN_ART } from './art-turn';
import type { Scene } from './kit';

/* ウインカーとハザード */
const turn: Scene = {
  id: 'turn',
  g: 'ride',
  name: 'ウインカーとハザード',
  ic: '<path d="M4 16l7-7v4h4v6h-4v4zM28 16l-7-7v4h-4v6h4v4z"/>',
  /* 実車と同じく、ハザードの間もレバーは倒れたままで、切ると元のウインカーに戻る。状態はレバーの位置（左・中央・右）× ハザードの入と切の 6 つ */
  states: [
    { id: 'off', nm: '消灯', x: 250, y: 210 },
    { id: 'L', nm: '左', x: 80, y: 210 },
    { id: 'R', nm: '右', x: 420, y: 210 },
    { id: 'hz', nm: 'ハザード', x: 250, y: 50 },
    { id: 'hzL', nm: 'ハザード\n(左)', x: 80, y: 50 },
    { id: 'hzR', nm: 'ハザード\n(右)', x: 420, y: 50 },
  ],
  tr: [
    ['off', { ev: 'left' }, 'L', { lb: 'レバー 左', b: 18 }],
    ['L', { ev: 'back' }, 'off', { lb: '戻す', b: 18 }],
    ['off', { ev: 'right' }, 'R', { lb: 'レバー 右', b: -18 }],
    ['R', { ev: 'back' }, 'off', { lb: '戻す', b: -18 }],
    ['off', { ev: 'haz' }, 'hz', { lb: 'ハザード', b: 18, ly: -12 }],
    ['hz', { ev: 'haz' }, 'off', { lb: 'ハザード', b: 18, ly: 12 }],
    ['L', { ev: 'haz' }, 'hzL', { lb: 'ハザード', b: 18, ly: -12 }],
    ['hzL', { ev: 'haz' }, 'L', { lb: 'ハザード', b: 18, ly: 12 }],
    ['R', { ev: 'haz' }, 'hzR', { lb: 'ハザード', b: 18, ly: -12 }],
    ['hzR', { ev: 'haz' }, 'R', { lb: 'ハザード', b: 18, ly: 12 }],
    ['hz', { ev: 'left' }, 'hzL', { lb: 'レバー 左', b: 18 }],
    ['hzL', { ev: 'back' }, 'hz', { lb: '戻す', b: 18 }],
    ['hz', { ev: 'right' }, 'hzR', { lb: 'レバー 右', b: -18 }],
    ['hzR', { ev: 'back' }, 'hz', { lb: '戻す', b: -18 }],
  ],
  vb: '-22 -16 544 280',
  evs: [
    { id: 'left', lb: 'レバー 左' },
    { id: 'right', lb: 'レバー 右' },
    { id: 'back', lb: '戻す' },
    { id: 'haz', lb: 'ハザード' },
  ],
  auto: [
    ['left', 1200],
    ['back', 2600],
    ['back', 1200],
    ['right', 1000],
    ['left', 2500],
    ['haz', 1500],
    ['haz', 2600],
    ['back', 2400],
    ['haz', 1500],
    ['left', 2000],
    ['back', 2000],
    ['haz', 2000],
  ],
  ...TURN_ART,
};

/* ストップウォッチ */
const sw: Scene = {
  id: 'sw',
  g: 'ride',
  name: 'ストップウォッチ',
  ic: '<circle cx="16" cy="18" r="10"/><path d="M16 18V12M13 4h6M16 4v4"/>',
  states: [
    { id: 'z0', nm: 'ゼロ', x: 85, y: 150 },
    { id: 'run', nm: '計測', x: 360, y: 70 },
    { id: 'st', nm: '停止', x: 360, y: 230 },
  ],
  tr: [
    ['z0', { ev: 'ss' }, 'run', { lb: 'スタート', b: -20 }],
    ['run', { ev: 'ss' }, 'st', { lb: 'ストップ', b: -20 }],
    ['st', { ev: 'ss' }, 'run', { lb: 'スタート', b: -20 }],
    ['st', { ev: 'reset' }, 'z0', { lb: 'リセット', b: -20 }],
  ],
  vb: '0 0 450 300',
  evs: [
    { id: 'ss', lb: 'スタート・ストップ' },
    { id: 'reset', lb: 'リセット' },
  ],
  auto: [
    ['reset', 1200],
    ['ss', 1200],
    ['reset', 2400],
    ['ss', 1400],
    ['ss', 1500],
    ['ss', 1500],
    ['reset', 1600],
    ['ss', 2000],
  ],
  ...SW_ART,
};

/* カメラのシャッター */
const cam: Scene = {
  id: 'cam',
  g: 'ride',
  name: 'カメラのシャッター',
  ic: '<rect x="3" y="9" width="26" height="17" rx="3"/><circle cx="16" cy="17.5" r="5"/><path d="M8 9l2-3h5l2 3"/>',
  states: [
    { id: 'id', nm: '待機', x: 80, y: 150 },
    { id: 'af', nm: 'ピント\n合わせ', x: 230, y: 56 },
    { id: 'ok', nm: 'ピント\n合った', x: 380, y: 150 },
    { id: 'sh', nm: '撮影', x: 230, y: 244 },
  ],
  tr: [
    ['id', { ev: 'half' }, 'af', { lb: '半押し', b: -22 }],
    ['af', { after: 800 }, 'ok', { lb: '0.8 秒', b: -22 }],
    ['af', { ev: 'rel' }, 'id', { lb: '離す', b: -22 }],
    ['ok', { ev: 'rel' }, 'id', { lb: '離す', b: 0, side: -1 }],
    ['ok', { ev: 'full' }, 'sh', { lb: '押し込む', b: -22 }],
    ['sh', { after: 600 }, 'id', { lb: '0.6 秒', b: -22 }],
  ],
  vb: '0 -14 460 314',
  evs: [
    { id: 'half', lb: '半押し' },
    { id: 'full', lb: '押し込む' },
    { id: 'rel', lb: '離す' },
  ],
  auto: [
    ['full', 1200],
    ['half', 1200],
    ['full', 1500],
    ['half', 1800],
    ['full', 300],
    ['rel', 900],
    ['half', 1500],
    ['rel', 1600],
  ],
  ...CAM_ART,
};

export const RIDE: readonly Scene[] = [turn, sw, cam];
