/** 選んで見られる例。列車の並びと、初めに入れておく発車の遅延を決める */
import type { Net, SceneId } from './net';
import type { Service } from './sim';

export interface Scene {
  v: SceneId;
  name: string;
  /** メニューの名前の下に出す 1 行 */
  note: string;
  /** 行き先。1 つなら片方向 */
  ways: readonly string[];
  /** 進路の開くのを待っているときに、ラベルに表示する文字 */
  held: string;
  /** 発車の間隔の初めの値 */
  headway: number;
  /** 間隔のつまみは 2 種類。長い間隔の例では wide */
  wide?: boolean;
  /** 初めの発車の遅延。図の始まりから at 秒後に、way の列車が stop 番目の停車駅を遅れて発車する（単線は図の外の駅が 0 番目） */
  first: { way: 0 | 1; stop: number; at: number; sec: number };
  /** 予定の順番を守る（単線と待避） */
  ordered: boolean;
  /** 予定を、ほかの列車がいないときの走りから作る */
  alone: boolean;
}

export const SCENES: readonly Scene[] = [
  {
    v: 'rush',
    name: '同じ向きに続く列車',
    note: '先行列車が遅れると後続列車も遅れる',
    ways: ['西浜方面'],
    held: '',
    headway: 135,
    first: { way: 0, stop: 1, at: 200, sec: 120 },
    ordered: false,
    alone: true,
  },
  {
    v: 'single',
    name: '単線の行き違い',
    note: '1 本の線路を共用し、駅で対向列車を待つ',
    ways: ['西浜方面', '東山方面'],
    held: '行き違い待ち',
    wide: true,
    headway: 260,
    first: { way: 0, stop: 2, at: 60, sec: 120 },
    ordered: true,
    alone: false,
  },
  {
    v: 'double',
    name: '複線のすれ違い',
    note: '対向列車が別の線路を走る',
    ways: ['西浜方面', '東山方面'],
    held: '',
    headway: 135,
    first: { way: 0, stop: 1, at: 60, sec: 120 },
    ordered: false,
    alone: true,
  },
  {
    v: 'pass',
    name: '駅での追い越し',
    note: '停車中の各駅停車を急行が追い越す',
    ways: ['西浜方面'],
    held: '通過待ち',
    wide: true,
    headway: 260,
    first: { way: 0, stop: 1, at: 100, sec: 120 },
    ordered: true,
    alone: false,
  },
  {
    v: 'turn',
    name: '終点での折り返し',
    note: '到着した列車が 2 本の線路を交互に使う',
    ways: ['西浜方面', '東山方面'],
    held: '線路の空き待ち',
    headway: 135,
    first: { way: 0, stop: 3, at: 60, sec: 120 },
    ordered: false,
    alone: false,
  },
];

/** 急行が各駅停車より遅れて線路に入る時間 [s] */
const AFTER = 175;
/** 各駅停車が待避の駅で待つ時間のうち、停車時間に足す分 [s] */
const PAD = 110;
/** 終点で折り返すまでに、停車時間に足す分 [s] */
export const TURN = 80;

export function servicesOf(net: Net, h: number, end: number): { list: Service[]; order: number[][] } {
  const list: Service[] = [],
    order: number[][] = net.res.map(() => []);
  const n = Math.ceil(end / h);
  if (net.id === 'rush') for (let k = 0; k < n; k++) list.push({ start: k * h, legs: ['a'], way: 0 });
  if (net.id === 'double')
    for (let k = 0; k < n; k++) {
      list.push({ start: k * h, legs: ['a'], way: 0 });
      list.push({ start: k * h + h / 2, legs: ['z'], way: 1 });
    }
  if (net.id === 'single')
    for (let k = 0; k < n; k++) {
      list.push({ start: k * h, legs: ['a'], way: 0 });
      list.push({ start: k * h + h / 2, legs: ['z'], way: 1 });
    }
  if (net.id === 'turn')
    for (let k = 0; k < n; k++)
      list.push({ start: k * h, legs: [`in${(k % 2) + 1}`, `out${(k % 2) + 1}`], way: 0, more: { 3: TURN } });
  if (net.id === 'pass') {
    const po = net.res.findIndex((r) => r.id === 'po');
    for (let k = 0; k < n; k++) {
      list.push({ start: k * h, legs: ['local'], way: 0, pad: { 2: PAD } });
      list.push({ start: k * h + AFTER, legs: ['fast'], way: 0, fast: true });
      order[po].push(2 * k + 1, 2 * k);
    }
  }
  return { list, order };
}
