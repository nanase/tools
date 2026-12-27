/** オシロスコープの入力の定義: 表示範囲・トリガ・リサジューの設定 */
import { fmt, plain } from '@lib/num/format';
import type { ParamDef, ParamFormat } from '@lib/ui/param-def';

export type Key = 'hd' | 'vd' | 'tl';
export type BeamKey = 'bd' | 'ba' | 'bi' | 'bw' | 'bv' | 'bg';

/** 時間軸（1 div あたり）: 1-2-5 */
const HD = [10e-6, 20e-6, 50e-6, 100e-6, 200e-6, 500e-6, 1e-3, 2e-3, 5e-3, 10e-3, 20e-3, 50e-3];
/** 振幅（1 div あたり、フルスケールを 1 とする）: 1-2-5 */
const VD = [0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5];

/** 符号つき（+0.25・−0.10・±0.00） */
export const signed = (v: number, d = 2): string => (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v).toFixed(d);
const LV: ParamFormat = { input: (v) => signed(v), step: (v) => signed(v), text: (v) => `${signed(v)} FS` };

export const PARAMS: (ParamDef & { k: Key })[] = [
  {
    k: 'hd',
    nm: 'H',
    sym: 'H',
    name: '時間軸',
    sub: '横 1 目盛り（div）あたりの時間。表示窓の幅は 10 div',
    unit: 's',
    min: HD[0],
    max: HD[HD.length - 1],
    v: 200e-6,
    list: HD,
    log: true,
    snap: true,
    ph: '例 1m',
    bad: '数値を入力してください（例: 200u・1m・5ms）。',
    pre: [],
    format: { text: (v) => `${fmt(v, 's', 3)}/div` },
  },
  {
    k: 'vd',
    nm: 'V',
    sym: 'V',
    name: '振幅',
    sub: '縦 1 目盛り（div）あたりの振幅。フルスケールを 1 とする。表示窓の高さは 8 div',
    unit: 'FS',
    min: VD[0],
    max: VD[VD.length - 1],
    v: 0.2,
    list: VD,
    log: true,
    snap: true,
    notation: 'plain',
    ph: '例 0.1',
    bad: '数値を入力してください（例: 0.1・0.05）。',
    pre: [],
    format: { text: (v) => `${plain(v)} FS/div` },
  },
  {
    k: 'tl',
    nm: 'TRIG',
    sym: '',
    name: 'トリガレベル',
    sub: '表示窓の右端の ◀ のドラッグでも変更',
    unit: 'FS',
    min: -1,
    max: 1,
    v: 0,
    lin: { step: 0.01, big: 0.1 },
    sign: 'any',
    ph: '例 0.1',
    bad: '数値を入力してください（例: 0.1・−0.25）。',
    pre: [],
    format: LV,
  },
];
export const P = Object.fromEntries(PARAMS.map((d) => [d.k, d])) as Record<Key, ParamDef>;

export type Mode = 'auto' | 'normal' | 'single';
export const MODES = [
  ['auto', 'AUTO', 'トリガがなければ今の波形をそのまま表示する'],
  ['normal', 'NORMAL', 'トリガが来るまで前の波形を残す'],
  ['single', 'SINGLE', '1 回だけ取り込んで止める'],
] as const;
/** トリガの位置（表示窓の左からの割合） */
export const POS = [0.1, 0.25, 0.5, 0.75, 0.9] as const;
/** ノイズ除去の幅（フルスケールを 1 とする） */
export const HY = { off: 0, lo: 0.01, hi: 0.05 } as const;
export type Hy = keyof typeof HY;

/* リサジュー */
export type XyMode = 'xy' | 'ms';
/** 表示範囲（中心から端までの振幅） */
export const XR = [0.25, 0.5, 1] as const;
/** 描く長さ（秒） */
export const XL = [0.005, 0.01, 0.02, 0.05, 0.1] as const;
export type Persist = 'off' | 'short' | 'long';
/** 残光: 1 フレームごとに前の線を消す割合 */
export const FADE: Record<Persist, number> = { off: 1, short: 0.35, long: 0.1 };

/** モニタの音量の初期値 [dB]。曲を聴くので、共通の −30 dB より大きくする */
export const VOL = -15;

/* アナログの画面 */
export type Kind = 'dg' | 'an';
export type Backdrop = 'auto' | 'dark';
export type Graticule = 'on' | 'dim' | 'off';

const PCT: ParamFormat = { input: (v) => String(Math.round(v)), text: (v) => `${Math.round(v)} %` };
const percent = (k: BeamKey, name: string, sub: string, v: number, max: number): ParamDef & { k: BeamKey } => ({
  k,
  nm: name,
  sym: '',
  name,
  sub,
  unit: '%',
  min: 0,
  max,
  v,
  lin: { step: 5, big: 25 },
  sign: 'nonneg',
  notation: 'plain',
  ph: `例 ${v}`,
  bad: '数値を入力してください（例: 50）。',
  pre: [],
  format: PCT,
});
export const BEAM: (ParamDef & { k: BeamKey })[] = [
  {
    k: 'bd',
    nm: '残光の長さ',
    sym: '',
    name: '残光の長さ',
    sub: '残光の明るさが 10 % に落ちるまでの時間',
    unit: 's',
    min: 0.022,
    max: 10,
    v: 0.22,
    series: 12,
    ph: '例 220m',
    bad: '数値を入力してください（例: 220m・1.5）。',
    pre: [
      [0.047, '47m', '47 ms'],
      [0.22, '220m', '220 ms'],
      [1, '1', '1 s'],
      [4.7, '4.7', '4.7 s'],
    ],
  },
  percent('ba', '残光の強さ', '描いた瞬間の光に対する残光の強さ。0 % で残光なし', 50, 100),
  percent('bi', '明るさ', '線の光の強さ。上げると薄い線も見え、濃い部分は白くなる', 100, 300),
  {
    k: 'bw',
    nm: '線の太さ',
    sym: '',
    name: '線の太さ',
    sub: '電子ビームの当たる点の大きさ',
    unit: '画素',
    min: 0.6,
    max: 8,
    v: 1.6,
    lin: { step: 0.2, big: 1 },
    notation: 'plain',
    ph: '例 1.6',
    bad: '数値を入力してください（例: 1.6）。',
    pre: [],
    format: { input: (v) => v.toFixed(1), text: (v) => `${v.toFixed(1)} 画素` },
  },
  percent('bv', '速度の影響', '100 % で実物と同じく、速く動く部分ほど暗い。0 % はどこも同じ明るさ', 100, 100),
  percent('bg', 'にじみ', '明るい部分のまわりに広がる光の強さ', 40, 100),
];

export type Tint = 'green' | 'blue' | 'amber' | 'white' | 'p7' | 'ch';
/** 線の色。ch は CH1 と CH2 の色で、色を持たない */
export const TINTS: readonly (readonly [Tint, string, string])[] = [
  ['ch', 'CH の色', 'CH1 と CH2 を別の色で描く'],
  ['green', '緑', 'オシロスコープで広く使われた蛍光体（P31）に近い色'],
  ['blue', '青', '画面を写真に撮る用途の蛍光体（P11）に近い色'],
  ['amber', '琥珀', '琥珀色'],
  ['white', '白', '白黒テレビの蛍光体（P4）に近い色。明るい画面では黒'],
  ['p7', '青→黄緑', '青く光り、黄緑の残光が続く 2 層の蛍光体（P7）に近い色'],
];
