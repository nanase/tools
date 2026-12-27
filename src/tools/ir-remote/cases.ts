/** 「もしも」で選ぶ場面 */
import type { PickItem } from '@lib/ui/pick-menu';
import { EYE, IE, type Pose } from './room';
import type { P3 } from './vec';

export type CaseId = 'ok' | 'away' | 'wall' | 'box' | 'weak' | 'sun' | 'lamp' | 'two' | 'dev';
export interface Case {
  /** 手元のリモコンと、同時に押す別のリモコン */
  me: Pose;
  other: Pose | null;
  /** 段ボール箱の中央 */
  box: P3 | null;
  day: boolean;
  /** 正面の光の強さ [mW/sr] */
  ie: number;
  /** ちらつく照明の強さ [mW/m²] */
  lamp: number;
  /** 受光部に当たる変わらない光 [W/m²] */
  dc: number;
  /** 手元のリモコンが別の機器のもの */
  dev: boolean;
}

/** (x, z) に置き、テレビの方へ向ける。off は向きのずれ */
const facing = (x: number, z: number, off = 0): Pose => ({ x, z, yaw: Math.atan2(EYE[0] - x, z - EYE[2]) + off });
const BASE: Case = {
  me: facing(1.65, 3.6),
  other: null,
  box: null,
  day: false,
  ie: IE,
  lamp: 0,
  dc: 0.1,
  dev: false,
};

export const CASES: readonly (PickItem<CaseId> & { say: string; set: Partial<Case> })[] = [
  { v: 'ok', name: 'テレビに向ける', note: '光がまっすぐ届く', say: '光がまっすぐ届いて番号を読み取れます。', set: {} },
  {
    v: 'away',
    name: '向きをそらす',
    note: '光の中心から外れる',
    say: '光は正面に強く出るので、向きをそらすとほとんど届きません。',
    set: { me: facing(1.65, 3.6, -0.85) },
  },
  {
    v: 'wall',
    name: '壁で反射させる',
    note: '横の壁に向けて押す',
    say: '壁で反射した光が受光部に届きます。',
    set: { me: { x: 3.7, z: 3, yaw: 1.25 } },
  },
  {
    v: 'box',
    name: '箱でさえぎる',
    note: '受光部の前に箱を置く',
    say: '赤外線は箱を通り抜けません。',
    set: { box: [3.3, 0.36, 0.86] },
  },
  {
    v: 'weak',
    name: '電池が減っている',
    note: '光が通常の 40 分の 1 しか出ない',
    say: '光が弱くて読み取れません。テレビに近づけると届きます。',
    set: { ie: IE / 40 },
  },
  {
    v: 'sun',
    name: '日が当たる',
    note: '離れた場所から押し、受光部に直射日光が入る',
    say: '日光で受光部の雑音が増え、離れた場所からの弱い点滅が埋もれます。',
    set: { day: true, dc: 100, me: facing(1.12, 3.75) },
  },
  {
    v: 'lamp',
    name: '照明が邪魔をする',
    note: '38 kHz に近い速さで点滅する照明',
    say: '照明の速い点滅が 38 kHz に近く、受光部が区別できません。',
    set: { lamp: 5 },
  },
  {
    v: 'two',
    name: '2 つ同時に押す',
    note: '別のリモコンの光が重なる',
    say: '2 つの点滅が重なって間隔を読み取れません。',
    set: { other: facing(5, 2.5) },
  },
  {
    v: 'dev',
    name: '別の機器のリモコン',
    note: '機器の番号が違う',
    say: '番号は読み取れますが、機器の番号が違うので無視します。',
    set: { dev: true },
  },
];
/** リモコンの場所を書き換えてよいように、写して返す */
export const caseOf = (id: CaseId): Case => {
  const c = { ...BASE, ...CASES.find((k) => k.v === id)?.set };
  return { ...c, me: { ...c.me } };
};
