/** 測定の途中と結果を伝える文。DOM には依存しない */
import type { Phase } from './af';
import { depth, F, focusDist, imageAt } from './optic';
import { NIGHT } from './params';
import type { Spot, Why } from './scenes';

/** 測る範囲に見えている物 */
export interface Thing {
  name: string;
  /** 距離 [m] */
  u: number;
}
/** 四角の色も決める。on 測定中、ok 合った、ng 合わなかった */
export type Tone = '' | 'on' | 'ok' | 'ng';

export const distance = (u: number): string =>
  u === Infinity
    ? '∞'
    : u >= 1000
      ? `${Math.round(u / 1000)} km`
      : `${u >= 10 ? u.toFixed(0) : u.toFixed(u < 2 ? 2 : 1)} m`;
/** レンズの位置から計算した距離。遠いほど粗くなるので、50 m より先は分けない */
export const reading = (s: number): string => (focusDist(s) > 50 ? '50 m 以上' : distance(focusDist(s)));

const off = (t: Thing, s: number): number => Math.abs(imageAt(t.u) - s);
/** レンズの位置 s にいちばん近い所でピントの合う物 */
export const nearest = (things: readonly Thing[], s: number): Thing | undefined =>
  things.reduce<Thing | undefined>((a, t) => (a && off(a, s) <= off(t, s) ? a : t), undefined);
/** ピントが合っているとみなすレンズの位置の幅 */
const slack = (s: number, N: number): number => Math.max(0.12, depth(s, N) * 2.2);
/** レンズの位置 s でピントの合っている物 */
export const inFocus = (things: readonly Thing[], s: number, N: number): Thing | undefined => {
  const t = nearest(things, s);
  return t && off(t, s) <= slack(s, N) ? t : undefined;
};

export interface State {
  phase: Phase;
  s: number;
  N: number;
  /** 直前に計算した、動かす量 [mm] */
  delta: number;
  things: readonly Thing[];
  spot: Spot | null;
  /** 測れなかったとき、ノイズがなければ測れたか */
  dark?: boolean;
  /** 測れなかったとき、ピントの合う位置での明暗差（ノイズを除く） */
  sharp?: number;
  /** 最初に計算した量が、実際に動いた量と大きく違ったか */
  slip?: boolean;
  /** 測れずに、元の位置へ戻している途中か */
  back?: boolean;
  /** コントラスト方式で合ったときのレンズの位置 */
  other?: number;
}

/** これより明暗差が小さければ、模様がないとみなす */
const PLAIN = 4e-3;
/** 測れなかった理由。候補の場所はその理由を使い、押した場所は明暗差と距離の差で見分ける */
function why({ spot, dark, sharp = 0, things }: State): Why | 'mix' | 'dark' {
  /* 模様のない物と横じまは、明るくしても測れない */
  if (spot?.why === 'flat' || spot?.why === 'line') return spot.why;
  if (dark) return 'dark';
  if (spot?.why) return spot.why;
  if (sharp <= PLAIN) return 'flat';
  const v = things.map((t) => imageAt(t.u));
  return Math.max(...v) - Math.min(...v) > 0.4 ? 'mix' : 'line';
}
const lost = (o: State): string => {
  const w = why(o);
  if (w === 'mix') return '手前と奥の被写体が混ざり、ずれが 1 つに決まりません。';
  if (w === 'line') return '横じまは左右にずらしても見え方が同じなので、ずれを測れません。';
  if (w === 'grid') return '同じ模様が並んでいるので、ずれが 1 つに決まりません。';
  return w === 'dark' ? '暗くて像がノイズに埋もれ、ずれを測れません。' : '模様がないので、ずれを測れません。';
};
const tag = (t: Thing): string => `${t.name}（${distance(t.u)}）`;
/** 同じ名前の物が並ぶときだけ、手前か奥かを添える */
const other = (t: Thing, me: Thing): string => `${t.name === me.name ? (t.u < me.u ? '手前の' : '奥の') : ''}${tag(t)}`;

export function result(o: State): [Tone, string] {
  const { phase, s, N, things, spot, delta } = o,
    me = inFocus(things, s, N);
  /* 同じ所から始めたコントラスト方式が合った物 */
  const at = o.other === undefined ? undefined : inFocus(things, o.other, N),
    rival =
      at && !(me && off(at, imageAt(me.u)) <= 0.3)
        ? `コントラスト方式は${me ? other(at, me) : tag(at)}に合いました。`
        : '';
  if (phase === 'fail') {
    const now = o.back
      ? 'レンズを元の位置へ戻しています。'
      : me
        ? 'ピントは元の位置で偶然合っています。'
        : 'レンズは元の位置へ戻しました。';
    return ['ng', lost(o) + now + rival];
  }
  if (!me) {
    if (spot?.why === 'grid')
      return ['ng', '同じ模様が並んでいるので、1 本隣の模様とのずれを測りました。ピントは合っていません。'];
    if (Math.abs(delta) > Math.max(0.05, depth(s, N) * 2))
      return ['ng', '重なって見える位置がいくつもあり、測るたびに違う位置を選びました。ピントは合っていません。'];
    return ['ng', 'ずれを正しく測れませんでした。ピントは合っていません。'];
  }
  /* ピントの合っていない物は、手前のものを先に、同じ側ではピントの合った物に近いものを伝える */
  const rest = things.filter((t) => off(t, imageAt(me.u)) > 0.4),
    front = rest.filter((t) => t.u < me.u),
    soft = front.length
      ? front.reduce((a, t) => (t.u > a.u ? t : a))
      : rest.reduce<Thing | undefined>((a, t) => (a && a.u <= t.u ? a : t), undefined);
  let text = `${tag(me)}にピントが合いました。`;
  if (soft) {
    const big = (off(soft, s) * (F / N)) / imageAt(soft.u) > 1.2;
    text += `${other(soft, me)}は${big ? '大きく' : ''}ぼけて${big && front.length && spot?.through ? '見えなくなります' : 'います'}。`;
  }
  if (spot?.why === 'grid' && o.slip) text += '最初の測定では 1 本隣の模様とのずれを測りました。';
  return ['ok', text + rival];
}

/** 高さを取っておくための、いちばん長い文 */
export const LONGEST =
  '横じまは左右にずらしても見え方が同じなので、ずれを測れません。ピントは元の位置で偶然合っています。コントラスト方式はカップの模様（1.15 m）に合いました。';

/** hold は、測った像を見せて止めている間か。n は測った回数 */
export function stage(o: State, hold: boolean, n: number): [Tone, string] {
  if (hold)
    return [
      'on',
      n === 1
        ? '青の像をずらして、オレンジの像と重なる位置を探しています。'
        : 'もう一度測って、合ったかを確かめています。',
    ];
  if (o.phase === 'scan') return ['on', 'ずれを測れないので、レンズを端まで動かして探しています。'];
  if (o.phase === 'done' || o.phase === 'fail') return result(o);
  if (o.phase === 'read') return ['on', '左右の像を読み取っています。'];
  if (o.phase === 'idle') return ['', 'レンズを手動で動かしました。「ピント合わせ」を押すと測り直します。'];
  return [
    'on',
    `ずれから計算した ${Math.abs(o.delta).toFixed(2)} mm だけ、レンズを${o.delta > 0 ? '被写体' : '撮像素子'}側へ動かしています。`,
  ];
}

export const isNight = (ev: number): boolean => ev < NIGHT;
