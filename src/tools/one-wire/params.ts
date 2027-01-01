/** 1-Wire のページの入力の定義 */
import { type Opt, plain } from '@lib/bus/params';
import type { ParamDef } from '@lib/ui/param-def';

export type PKey = 't1' | 't2' | 'len';

const degree = { ...plain, text: (x: number) => `${x.toFixed(1)} °C` };
/** a〜b の 0.5 刻み */
const halves = (a: number, b: number): number[] => Array.from({ length: (b - a) * 2 + 1 }, (_, i) => a + i / 2);

export const T1: ParamDef & { k: PKey } = {
  k: 't1',
  nm: '室温',
  sym: '',
  name: '室温',
  sub: 'センサ 1 を置いた部屋の温度です。',
  unit: '°C',
  min: 10,
  max: 35,
  v: 25,
  ph: '例 25',
  bad: '数値を入力してください（例: 25）。',
  list: halves(10, 35),
  snap: true,
  notation: 'plain',
  format: degree,
  pre: [
    [10, '10'],
    [25, '25'],
    [30.5, '30.5'],
  ],
};
export const T2: ParamDef & { k: PKey } = {
  k: 't2',
  nm: 'お茶の温度',
  sym: '',
  name: 'お茶の温度',
  sub: 'センサ 2 を入れたお茶の温度です。',
  unit: '°C',
  min: 36,
  max: 70,
  v: 40,
  ph: '例 40',
  bad: '数値を入力してください（例: 40）。',
  list: halves(36, 70),
  snap: true,
  notation: 'plain',
  format: degree,
  pre: [
    [40, '40'],
    [55, '55'],
    [62, '62'],
  ],
};
export const LEN: ParamDef & { k: PKey } = {
  k: 'len',
  nm: 'ケーブルの長さ',
  sym: '',
  name: 'ケーブルの長さ',
  sub: 'ケーブルが長いと静電容量が増え、データ線が High に戻るまでに時間がかかります。1 m あたり 50 pF、プルアップ抵抗 4.7 kΩ で計算します。抵抗を小さくすれば、もっと長いケーブルでも読み取れます。',
  unit: 'm',
  min: 1,
  max: 200,
  v: 3,
  ph: '例 30',
  bad: '数値を入力してください（例: 30）。',
  list: [1, 3, 10, 30, 45, 60, 100, 150, 200],
  log: true,
  snap: true,
  notation: 'plain',
  format: { ...plain, text: (x) => `${x} m` },
  pre: [
    [3, '3'],
    [30, '30'],
    [100, '100'],
  ],
};

export const COUNT_OPT: Opt = [
  ['1', '1 台'],
  ['2', '2 台'],
];
export const CALL_OPT: Opt = [
  ['skip', '指定なし'],
  ['0', 'センサ 1'],
  ['1', 'センサ 2'],
];
/** 再生速度の倍率。1 は 1 秒に 1 ビット */
export const RATE_OPT: Opt = [
  ['0.34', '遅い'],
  ['1', '普通'],
  ['8', '速い'],
];
/** 1 ビットだけを再生するときの倍率 */
export const RATE_ONE = 0.34;
