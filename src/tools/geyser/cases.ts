/** 「もしも」と地図の例の条件、画面の文言 */
import { type Conditions, type Phase, USUAL } from './model';
import type { Kind } from './range';

export const CASE_IDS = ['usual', 'wide', 'solid', 'half', 'cold', 'hot', 'sea'] as const;
export type CaseId = (typeof CASE_IDS)[number];

interface Case {
  name: string;
  /** メニューのボタンに出す短い名前 */
  short: string;
  note: string;
  change: Partial<Conditions>;
  /** 地図の区分が当てはまらない条件か（熱と水の量のほかを変える） */
  offMap?: boolean;
}
export const CASES: Readonly<Record<CaseId, Case>> = {
  usual: { name: 'ふだん', short: 'ふだん', note: 'オールドフェイスフルを手本にした条件', change: {} },
  wide: {
    name: '狭い所を広げる',
    short: '狭い所を広く',
    note: '深さ約 7 m のすき間を大きく広げる',
    change: { neck: 0.6 },
    offMap: true,
  },
  solid: {
    name: '横の空洞をなくす',
    short: '空洞なし',
    note: '深さ約 15 m の横の空洞をなくす',
    change: { side: false },
    offMap: true,
  },
  half: {
    name: '流れ込む水を半分にする',
    short: '水を半分',
    note: '地震で地下の水の通り道が変わった場合',
    change: { inflow: 3 },
  },
  cold: {
    name: '冷たい水を流し込む',
    short: '冷たい水',
    note: '流れ込む水を 84 °C から 65 °C に下げる',
    change: { tin: 65 },
    offMap: true,
  },
  hot: {
    name: '地下の熱を 2 倍にする',
    short: '熱を 2 倍',
    note: '底から入る熱を 0.5 MW から 1 MW に上げる',
    change: { heat: 1e6 },
  },
  sea: {
    name: '標高を 0 m にする',
    short: '標高 0 m',
    note: '地表の沸点が 93 °C から 100 °C に上がる',
    change: { patm: 101325 },
    offMap: true,
  },
};
export const conditionsOf = (id: CaseId): Conditions => ({ ...USUAL, ...CASES[id].change });

/** 地図の下の例 */
export const SPOTS = [
  { v: 'geyser', name: '間欠泉', inflow: USUAL.inflow, heat: USUAL.heat },
  { v: 'pool', name: '温泉', inflow: 11, heat: 0.12e6 },
  { v: 'spouter', name: '噴き続ける泉', inflow: 0.35, heat: 0.25e6 },
  { v: 'steam', name: '噴気孔', inflow: 0.35, heat: 1.2e6 },
] as const satisfies readonly { v: Kind; name: string; inflow: number; heat: number }[];

export const KIND_WORDS: Readonly<Record<Kind, { name: string; text: string }>> = {
  pool: {
    name: '温泉',
    text: '水が多くて熱が足りず、噴き上がるほどには沸きません。湯気だけが上がります。',
  },
  geyser: {
    name: '間欠泉',
    text: '上の水が重しになって深い所の沸騰を抑え、しぶきで重しが減ると一斉に沸いて噴き上がります。',
  },
  steam: { name: '噴気孔', text: '流れ込む水がすぐに沸いてなくなり、蒸気だけが出続けます。' },
  spouter: {
    name: '噴き続ける泉',
    text: '沸いた水が小さなしぶきになって出続けるので、噴き上がるほどの熱は溜まりません。',
  },
};
export const NO_SIDE = 'このモデルでは、横の空洞の泡がないとしぶきが上がらず、噴出のきっかけができません。';

/** 場面の説明 */
export const SCENE_WORDS: Readonly<Record<Phase, string>> = {
  fill: '深い所の熱水と周りの冷たい地下水が流れ込み、溜まっていきます。',
  heat: '深い所ほど上の水の重さで圧力が高いので、100 °C を超えてもほとんど沸きません。',
  pre: '重しの水がしぶきになって飛びます。飛んだ量が足りなければ、また水が溜まって元に戻ります。',
  erupt: '重しが減って沸点が下がり、下の水が一斉に沸いて噴き上がります。',
  steam: '噴き上げる水と熱が減り、噴出が止まります。残った熱で蒸気が出ます。',
};

/** 噴き上がる条件の一覧の項目: [見出し（｜は折り返してよい所）, 説明] */
export const CONDITIONS = [
  ['重しの水が｜溜まる', '重さで沸くのを抑え、下に熱を溜める'],
  ['下の水が｜温まる', '重しが減れば一斉に沸くところまで'],
  ['しぶきで｜重しが減る', '十分に減ると一斉に沸いて噴き上がる'],
] as const;

/** 間隔 [分] を、数と単位にする */
export function gapWords(minutes: number): string {
  if (minutes < 180) return `${Math.round(minutes)} 分`;
  return `${(minutes / 60).toFixed(minutes < 600 ? 1 : 0)} 時間`;
}
export const lengthWords = (s: number): string => (s < 90 ? `${Math.round(s)} 秒` : `${(s / 60).toFixed(1)} 分`);
/** 経過を 時:分:秒 にする */
export function clockWords(s: number): string {
  const two = (v: number): string => String(Math.floor(v) % 60).padStart(2, '0');
  return `${Math.floor(s / 3600)}:${two(s / 60)}:${two(s)}`;
}
export const inflowWords = (v: number): string => v.toFixed(v < 1 ? 2 : 1);
export const heatWords = (v: number): string => (v / 1e6).toFixed(2);
