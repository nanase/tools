/** 条件の行・もしも・走査の速さ */
import { linDef, type ParamDef } from '@lib/ui/param-def';
import type { PickItem } from '@lib/ui/pick-menu';
import { FIELD, FS, SPL } from './ntsc';
import { type Cond, GOOD } from './receiver';

type Lin = Parameters<typeof linDef>[0];
const row = (d: Omit<Lin, 'nm' | 'sym' | 'sign'>): ParamDef => linDef({ ...d, nm: d.name, sym: '', sign: 'any' });
/** プリセットの表示。負の数はマイナス記号にする */
const pre = (...v: number[]): ParamDef['pre'] => v.map((x) => [x, String(x).replace('-', '−')]);

export type Key = 'level' | 'echo' | 'far' | 'hh' | 'vh' | 'sat' | 'tint';
/** 電波の状態 */
export const AIR: readonly ParamDef[] = [
  row({
    k: 'level',
    name: '電波の強さ',
    sub: '良好に受信できる強さが 0 dB。弱いほど受像機の内部の雑音が目立つ',
    unit: 'dB',
    min: -60,
    max: 0,
    v: 0,
    ph: '例 −40',
    step: 1,
    big: 5,
    pre: pre(-50, -40, -30, 0),
  }),
  row({
    k: 'echo',
    name: '反射波の強さ',
    sub: '直接届く電波を 100 % とした強さ',
    unit: '%',
    min: 0,
    max: 80,
    v: 0,
    ph: '例 35',
    step: 5,
    big: 10,
    pre: pre(0, 20, 40, 70),
  }),
  row({
    k: 'far',
    name: '反射波の経路差',
    sub: '直接届く電波より長く進む距離。300 m につき約 1 µs 遅れる',
    unit: 'm',
    min: 60,
    max: 2400,
    v: 750,
    ph: '例 750',
    step: 30,
    big: 150,
    pre: pre(150, 750, 1500),
  }),
];
/** 受像機のつまみ */
export const KNOBS: readonly ParamDef[] = [
  row({
    k: 'hh',
    name: '水平同期',
    sub: '受像機の水平走査の速さと信号とのずれ。小さなずれは自動で補正される',
    unit: '%',
    min: -4,
    max: 4,
    v: 0,
    ph: '例 2',
    step: 0.1,
    big: 0.5,
    pre: pre(-3, 0, 3),
  }),
  row({
    k: 'vh',
    name: '垂直同期',
    sub: '受像機の垂直走査の周期と信号とのずれ。周期が長い側は自動で補正される',
    unit: '%',
    min: -15,
    max: 25,
    v: 0,
    ph: '例 −9',
    step: 1,
    big: 5,
    pre: pre(-9, 0, 20),
  }),
  row({
    k: 'sat',
    name: '色の濃さ',
    sub: '0 % では明るさだけの白黒の映像になる',
    unit: '%',
    min: 0,
    max: 200,
    v: 100,
    ph: '例 100',
    step: 5,
    big: 20,
    pre: pre(0, 100, 180),
  }),
  row({
    k: 'tint',
    name: '色合い',
    sub: 'カラーバーストを基準に色信号を読み取る角度のずれ',
    unit: '°',
    min: -180,
    max: 180,
    v: 0,
    ph: '例 30',
    step: 5,
    big: 15,
    pre: pre(-60, 0, 60),
  }),
];
export const ALL: readonly ParamDef[] = [...AIR, ...KNOBS];

/** 行の値 → 条件。none なら電波なし */
export const condOf = (v: Record<Key, number>, none: boolean): Cond => ({
  level: none ? null : v.level,
  echo: v.echo / 100,
  far: v.far,
  hh: v.hh,
  vh: v.vh,
  sat: v.sat / 100,
  tint: v.tint,
});
/** 行の既定値 */
export const DEFAULTS = Object.fromEntries(ALL.map((d) => [d.k, d.v])) as Record<Key, number>;

export type CaseId = 'good' | 'weak' | 'none' | 'ghost' | 'horiz' | 'vert' | 'hue';
interface Case extends PickItem<CaseId> {
  /** 図の中に出す説明 */
  say: string;
  /** 既定値と違う行 */
  set: Partial<Record<Key, number>>;
}
export const CASES: readonly Case[] = [
  {
    v: 'good',
    name: 'よく映る',
    note: '電波が十分に強い',
    say: '同期信号に合わせて走査線がそろって並びます。',
    set: {},
  },
  {
    v: 'weak',
    name: '電波が弱い',
    note: '放送局から遠い',
    say: '受像機の内部で生じる雑音が映像に混ざります。',
    set: { level: -42 },
  },
  {
    v: 'none',
    name: '電波がない',
    note: '放送終了後の砂嵐',
    say: '雑音だけが映ります。同期信号もありません。',
    set: {},
  },
  {
    v: 'ghost',
    name: 'ビルでの反射',
    note: '遅れた電波も届く',
    say: '遅れて届いた電波が右にずれた薄い像になります。',
    set: { echo: 40 },
  },
  {
    v: 'horiz',
    name: '水平同期が外れる',
    note: '水平走査の速さが合わない',
    say: '走査線の開始位置が 1 本ごとにずれて映像が斜めに崩れます。',
    set: { hh: 3 },
  },
  {
    v: 'vert',
    name: '垂直同期が外れる',
    note: '垂直走査の周期が合わない',
    say: '同期信号を待たずに電子ビームが上へ戻るため映像が縦に流れます。',
    set: { vh: -9 },
  },
  {
    v: 'hue',
    name: '色合いがずれる',
    note: '色合いのつまみが合わない',
    say: '明るさは変わらず色だけが変わります。',
    set: { tint: 75 },
  },
];
export const caseOf = (id: CaseId): Case => CASES.find((c) => c.v === id) as Case;
/** 今の行に当たる「もしも」。どれにも当たらなければ null */
export function matchCase(v: Record<Key, number>, none: boolean): Case | null {
  if (none) return caseOf('none');
  return (
    CASES.find(
      (c) =>
        c.v !== 'none' &&
        ALL.every(({ k, v: d }) => {
          /* 反射波がなければ、経路差は映りに関わらない */
          if (k === 'far' && !v.echo) return true;
          return v[k as Key] === (c.set[k as Key] ?? d);
        }),
    ) ?? null
  );
}
/** よく映る条件と、行の既定値がそろっているか（テストで確かめる） */
export const isGood = (c: Cond): boolean => (Object.keys(GOOD) as (keyof Cond)[]).every((k) => c[k] === GOOD[k]);

export type Speed = 'line' | 'field' | 'slow' | 'live';
export const SPEEDS = [
  ['line', '1 本ずつ'],
  ['field', '1 画面ずつ'],
  ['slow', '10 分の 1'],
  ['live', '実際の速さ'],
] as const satisfies readonly (readonly [Speed, string])[];
/** 1 秒に進めるサンプルの数 */
export const RATE: Record<Speed, number> = { line: SPL / 2.4, field: FIELD / 9, slow: FIELD * 6, live: FS };
/** 速さの説明 */
const slower = (r: number): string => {
  const k = FS / r;
  return k > 1e4 ? `${Math.round(k / 1000) / 10} 万分の 1` : `${Math.round(k / 10) * 10} 分の 1`;
};
export const RATE_TEXT: Record<Speed, string> = {
  line: `映像も走査も約 ${slower(RATE.line)} の速さ`,
  field: `映像も走査も約 ${slower(RATE.field)} の速さ`,
  slow: '映像も走査も 10 分の 1 の速さ',
  live: '画面を 1 秒に約 60 回走査',
};
