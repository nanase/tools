/** データ構造・式の構文解析・4 ビット CPU のページが共有する入力の行（速さ・音量）。既定値の違うページは写して変える */
import { linList } from '@lib/num/eseries';
import { intMinus as dbIn, type ParamDef } from '@lib/ui/param-def';

const plain = { input: String, view: String, step: String, text: String };

/** 1 手ずつ目で追える速さから始める */
export const SLOW_SPEED: ParamDef & { k: 'sp' } = {
  k: 'sp',
  nm: '速さ',
  sym: '',
  name: '速さ',
  sub: '',
  unit: '回/秒',
  min: 0.5,
  max: 500,
  v: 2,
  ph: '例 2',
  list: [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500],
  log: true,
  snap: true,
  notation: 'plain',
  format: plain,
  pre: [
    [1, '1'],
    [2, '2'],
    [10, '10'],
  ],
};

export const VOL: ParamDef & { k: 'vol' } = {
  k: 'vol',
  nm: '音量',
  sym: '',
  name: '音量',
  sub: '',
  unit: 'dB',
  min: -60,
  max: 0,
  v: -10,
  ph: '例 −20',
  list: linList(-60, 0, 1),
  jump: 6,
  sign: 'any',
  format: { input: dbIn, step: dbIn, text: (v) => `${dbIn(v)} dB` },
  pre: [],
};
