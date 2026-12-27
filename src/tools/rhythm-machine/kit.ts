/**
 * リズムマシンの楽器の並び。格子の行は上からこの順で、まとまりの先頭（start）の前に少し間を空ける。
 * 音の合成は synth.ts、絵は icons.ts がこの順の番号で引く
 */

export interface Inst {
  /** 保存とプリセットで使う名前 */
  key: string;
  /** 画面の名前 */
  name: string;
  /** 楽器名を隠す狭い幅で、絵の似た楽器に添える 1 字 */
  mark: string;
  /** まとまりの先頭（前に間を空ける） */
  start?: boolean;
}

export const KIT = [
  { key: 'crash', name: 'クラッシュ', mark: 'ク' },
  { key: 'ride', name: 'ライド', mark: 'ラ' },
  { key: 'openHat', name: 'ハイハット 開', mark: '開' },
  { key: 'closedHat', name: 'ハイハット 閉', mark: '閉' },
  { key: 'tambourine', name: 'タンバリン', mark: '', start: true },
  { key: 'cowbell', name: 'カウベル', mark: '' },
  { key: 'clap', name: 'クラップ', mark: '', start: true },
  { key: 'rim', name: 'リムショット', mark: '' },
  { key: 'snare', name: 'スネア', mark: '' },
  { key: 'highTom', name: '高いタム', mark: '高', start: true },
  { key: 'lowTom', name: '低いタム', mark: '低' },
  { key: 'floorTom', name: 'フロアタム', mark: 'フ' },
  { key: 'kick', name: 'バスドラム', mark: '', start: true },
] as const satisfies readonly Inst[];

export type InstKey = (typeof KIT)[number]['key'];

export const KEYS: readonly InstKey[] = KIT.map((k) => k.key);

/** 楽器の番号 */
export const at = (k: InstKey): number => KEYS.indexOf(k);

export const CRASH = at('crash');
export const OPEN_HAT = at('openHat');
export const CLOSED_HAT = at('closedHat');

/** パターンの小さな絵の 4 段: 上から金物と小物・スネアの仲間・タム・バスドラム */
export const THUMB_ROWS: readonly (readonly number[])[] = [
  ['crash', 'ride', 'openHat', 'closedHat', 'tambourine', 'cowbell'],
  ['clap', 'rim', 'snare'],
  ['highTom', 'lowTom', 'floorTom'],
  ['kick'],
].map((r) => r.map((k) => at(k as InstKey)));
