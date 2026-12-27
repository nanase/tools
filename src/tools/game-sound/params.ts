/** 値の行の定義と、画面の選択肢 */
import { VOL as OUT } from '@lib/audio/params';
import type { ChoiceList } from '@lib/ui/choice';
import { linDef, type ParamDef } from '@lib/ui/param-def';
import type { PickItem } from '@lib/ui/pick-menu';
import { LIST } from './songs';
import { type Key, type Kind, type Patch, PRESETS } from './tune';
export const SONG_ITEMS: PickItem[] = LIST.map((s) => ({ v: s.k, name: s.name, note: s.by }));
export const SPEED_ITEMS: PickItem[] = [
  { v: '1', name: '等速', note: 'もとの速さ' },
  { v: '0.5', name: '1/2 倍速', note: '音符を目で追う速さ' },
  { v: '0.125', name: '1/8 倍速', note: 'アルペジオを 1 音ずつ' },
  { v: '0.03125', name: '1/32 倍速', note: '1 コマずつの変化' },
];
export const soundItems = (k: Kind): PickItem[] => PRESETS[k].map((p) => ({ v: p.k, name: p.name, note: p.note }));
export const VOL: typeof OUT = { ...OUT, sym: '', nm: '全体の音量', name: '全体の音量', sub: '', v: -6 };
export type Group = 'tone' | 'vol' | 'pitch';
export const GROUPS: readonly (readonly [Group, string])[] = [
  ['tone', '音色'],
  ['vol', '音量'],
  ['pitch', '高さ'],
];
/** 秒の値の並び。1/60 s の整数倍 */
const sec = (...f: number[]): number[] => f.map((x) => Number((x / 60).toFixed(3)));
const list = (
  d: Omit<ParamDef, 'min' | 'max' | 'pre' | 'sym' | 'snap' | 'sig' | 'notation' | 'ph'>,
  sig = 3,
): ParamDef => {
  const l = d.list as readonly number[];
  return {
    sym: '',
    notation: 'plain',
    sig,
    snap: true,
    sign: 'nonneg',
    min: l[0],
    max: l[l.length - 1],
    pre: [],
    ph: `例 ${l[Math.floor(l.length / 2)]}`,
    ...d,
  };
};
const lin = (
  k: string,
  name: string,
  sub: string,
  unit: ParamDef['unit'],
  min: number,
  max: number,
  v: number,
  step: number,
  big: number,
): ParamDef =>
  linDef({
    k,
    nm: name,
    sym: '',
    name,
    sub,
    unit,
    min,
    max,
    v,
    step,
    big,
    ph: `例 ${v}`,
    sign: min < 0 ? 'any' : 'nonneg',
  });
export interface Item {
  g: Group;
  kinds: readonly Kind[];
  /** 数値の行か、選択肢の行 */
  d?: ParamDef;
  c?: { k: string; name: string; sub: string; choices: ChoiceList };
  /** 調整値の名前と、行の値との変換 */
  key: Key;
  to?: (v: number) => number;
  from?: (v: number) => number;
}
const frames = (v: number): number => Math.round(v * 60);
const secs = (v: number): number => Number((v / 60).toFixed(3));
const P: readonly Kind[] = ['pulse'],
  PT: readonly Kind[] = ['pulse', 'tri'],
  N: readonly Kind[] = ['noise'];
export const ITEMS: readonly Item[] = [
  {
    g: 'tone',
    kinds: P,
    key: 'duty',
    c: {
      k: 'duty',
      name: 'デューティ比',
      sub: '1 周期のうち、波形の山が占める割合です。',
      choices: [
        ['0', '12.5 %'],
        ['1', '25 %'],
        ['2', '50 %'],
      ],
    },
  },
  {
    g: 'tone',
    kinds: P,
    key: 'ec',
    d: lin('ec', 'エコー', '音符のないところで、少し前の音を小さく鳴らします。', '%', 0, 80, 0, 5, 20),
  },
  {
    g: 'tone',
    kinds: N,
    key: 'mode',
    c: {
      k: 'mode',
      name: 'ノイズの周期',
      sub: '短い周期では金属をたたいたような音になります。',
      choices: [
        ['0', '長い'],
        ['1', '短い'],
      ],
    },
  },
  {
    g: 'pitch',
    kinds: N,
    key: 'pit',
    d: lin('pit', 'ノイズの高さ', '16 段階ある高さを上下にずらします。', '', -6, 6, 0, 1, 3),
  },
  {
    g: 'vol',
    kinds: ['pulse', 'noise'],
    key: 'vol',
    d: lin('gain', '最大の音量', '音源の音量は 0〜15 の 16 段階です。', '', 1, 15, 12, 1, 4),
  },
  {
    g: 'vol',
    kinds: P,
    key: 'atk',
    to: secs,
    from: frames,
    d: list({
      k: 'atk',
      nm: '立ち上がり',
      name: '立ち上がり',
      sub: '最大の音量になるまでの時間です。',
      unit: 's',
      v: 0,
      list: sec(0, 1, 2, 3, 4, 6, 8, 10, 12, 16, 20, 30),
    }),
  },
  {
    g: 'vol',
    kinds: P,
    key: 'dec',
    to: secs,
    from: frames,
    d: list({
      k: 'dec',
      nm: '減衰',
      name: '減衰',
      sub: '最大の音量から、持続の音量まで下がる時間です。',
      unit: 's',
      v: 0.4,
      list: sec(2, 4, 6, 8, 12, 16, 20, 24, 30, 40, 50, 60, 90),
    }),
  },
  {
    g: 'vol',
    kinds: P,
    key: 'sus',
    d: lin('sus', '持続', '減衰した後の音量です。最大の音量に対する割合で表します。', '%', 0, 100, 60, 5, 20),
  },
  {
    g: 'vol',
    kinds: ['tri'],
    key: 'len',
    d: lin('len', '音の長さ', '音符の長さのうち、鳴らす割合です。', '%', 10, 100, 100, 5, 20),
  },
  {
    g: 'tone',
    kinds: ['tri'],
    key: 'kick',
    c: {
      k: 'kick',
      name: 'バスドラム',
      sub: '高さを急に下げて太鼓の音を作ります。',
      choices: [
        ['1', 'あり'],
        ['0', 'なし'],
      ],
    },
  },
  {
    g: 'vol',
    kinds: N,
    key: 'len',
    d: list({
      k: 'nlen',
      nm: '余韻',
      name: '余韻',
      sub: '音が消えるまでの長さです。もとの太鼓を 100 % とします。',
      unit: '%',
      v: 100,
      list: [25, 35, 50, 70, 80, 100, 140, 160, 200, 250, 300, 400],
    }),
  },
  {
    g: 'pitch',
    kinds: PT,
    key: 'arp',
    c: {
      k: 'arp',
      name: 'アルペジオ',
      sub: '高さを次々に切り替え、1 つの音で和音のように聴かせます。',
      choices: [
        ['0', 'なし'],
        ['1', 'オクターブ'],
        ['2', '和音'],
      ],
    },
  },
  {
    g: 'pitch',
    kinds: PT,
    key: 'as',
    to: (v) => Number((60 / v).toFixed(1)),
    from: (v) => Math.round(60 / v),
    d: list({
      k: 'as',
      nm: 'アルペジオの速さ',
      name: 'アルペジオの速さ',
      sub: '1 秒間に高さを切り替える回数です。',
      unit: 'Hz',
      v: 60,
      list: [4, 5, 6, 7.5, 10, 12, 15, 20, 30, 60],
    }),
  },
  {
    g: 'pitch',
    kinds: PT,
    key: 'vd',
    d: list({
      k: 'vd',
      nm: 'ビブラートの深さ',
      name: 'ビブラートの深さ',
      sub: '高さを上下にゆらす幅です。100 セントが半音にあたります。',
      unit: 'セント',
      v: 0,
      list: [0, 5, 10, 15, 20, 25, 30, 40, 50, 60, 80, 100, 150, 200],
    }),
  },
  {
    g: 'pitch',
    kinds: PT,
    key: 'vr',
    d: lin('vr', 'ビブラートの速さ', '1 秒間に高さがゆれる回数です。', 'Hz', 2, 12, 6, 0.5, 2),
  },
  {
    g: 'pitch',
    kinds: PT,
    key: 'sl',
    to: secs,
    from: frames,
    d: list({
      k: 'sl',
      nm: 'ポルタメント',
      name: 'ポルタメント',
      sub: '前の音の高さから滑らかに移る時間です。',
      unit: 's',
      v: 0,
      list: sec(0, 2, 4, 6, 8, 10, 12, 16, 20),
    }),
  },
];
/** 鳴らす音 */
export const HEAR: ChoiceList = [
  ['all', '4 つとも'],
  ['one', 'この音だけ'],
  ['not', 'この音以外'],
];
/** 音色のひな形と比べる項目。エコーとバスドラムは曲の設定を引き継ぐ */
export const SAME: Record<Kind, readonly Key[]> = {
  pulse: ['duty', 'vol', 'atk', 'dec', 'sus', 'arp', 'as', 'vd', 'vr', 'sl'],
  tri: ['len', 'arp', 'as', 'vd', 'vr', 'sl'],
  noise: ['vol', 'len', 'pit', 'mode'],
};
/** ひな形を当てる。エコーのないひな形では、曲（song）のエコーに戻す */
export const applyPreset = (now: Patch, p: Patch, song: Patch): Patch => ({
  ...p,
  ec: p.ec || song.ec,
  kick: now.kick,
});
