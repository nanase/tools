/** 「バージョンの比較」の条件 */
import type { ParamDef } from '@lib/ui/param-def';
import type { PickItem } from '@lib/ui/pick-menu';

export type PKey = 'rtt' | 'mbps' | 'loss';
const def = (
  k: PKey,
  nm: string,
  sub: string,
  unit: ParamDef['unit'],
  v: number,
  list: readonly number[],
  pre: readonly number[],
): ParamDef & { k: PKey } => ({
  k,
  nm,
  sym: '',
  name: nm,
  sub,
  unit,
  min: list[0],
  max: list[list.length - 1],
  v,
  ph: `例 ${v}`,
  list,
  log: k !== 'loss',
  snap: true,
  sign: 'nonneg',
  notation: 'plain',
  pre: pre.map((p) => [p, String(p)]),
  inputmode: 'decimal',
});
export const PARAMS = [
  def(
    'rtt',
    '往復時間',
    'ブラウザから送ったデータがサーバに届き、応答が戻るまでの時間です。',
    'ms',
    60,
    [5, 10, 15, 20, 30, 40, 50, 60, 80, 100, 120, 150, 200, 250, 300, 400, 500, 600],
    [15, 60, 150, 600],
  ),
  def(
    'mbps',
    '回線速度',
    '1 秒に受け取れるデータの量です。3 つのバージョンで同じ値にします。',
    'Mbps',
    20,
    [1, 2, 3, 5, 10, 15, 20, 30, 50, 100, 200, 300],
    [3, 20, 100],
  ),
  def(
    'loss',
    'パケットの損失',
    'サーバからのパケットが途中で失われる割合です。',
    '%',
    0,
    [0, 0.1, 0.2, 0.5, 1, 1.5, 2, 3, 4, 5],
    [0, 0.5, 1, 2],
  ),
];
/** 回線の例。値は往復時間 [ms]・回線速度 [Mbps]・損失 [%] */
export const LINES = [
  { v: 'mobile', name: 'スマートフォン（4G）', note: '往復 60 ms・20 Mbps・損失なし', p: [60, 20, 0] },
  { v: 'fiber', name: '光回線', note: '往復 15 ms・100 Mbps・損失なし', p: [15, 100, 0] },
  { v: 'wifi', name: '混んだ Wi-Fi', note: '往復 60 ms・10 Mbps・損失 2 %', p: [60, 10, 2] },
  { v: 'far', name: '海外のサーバ', note: '往復 200 ms・20 Mbps・損失なし', p: [200, 20, 0] },
  { v: 'sat', name: '静止衛星', note: '往復 600 ms・20 Mbps・損失 0.5 %', p: [600, 20, 0.5] },
] as const satisfies readonly (PickItem & { p: readonly [number, number, number] })[];
/** 値の組に当たる例の名前。なければ '' */
export const lineOf = (v: Readonly<Record<PKey, number>>): string =>
  LINES.find(({ p }) => PARAMS.every((d, i) => v[d.k] === p[i]))?.v ?? '';
