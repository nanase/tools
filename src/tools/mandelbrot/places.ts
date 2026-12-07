/** 名所。押すとその種類・べき 2・中心・倍率へすぐ移る */
import type { FamId } from '@lib/cards/shared/mandelbrot-formula';

export interface Place {
  n: string;
  fam: FamId;
  x: string;
  y: string;
  z: number;
}

export const PLACES: readonly Place[] = [
  { n: '全体', fam: 'm', x: '-0.6', y: '0', z: 1 },
  { n: 'タツノオトシゴの谷', fam: 'm', x: '-0.7463', y: '0.1102', z: 180 },
  { n: 'ゾウの谷', fam: 'm', x: '0.2735', y: '0.0065', z: 160 },
  { n: '周期 3 の島', fam: 'm', x: '-1.7548776662466927', y: '0', z: 70 },
  {
    n: '渦の奥',
    fam: 'm',
    x: '-0.743643887037158704752191506114774',
    y: '0.131825904205311970493132056385139',
    z: 3e13,
  },
  { n: '二重の渦', fam: 'm', x: '-0.77568377', y: '0.13646737', z: 3e4 },
  { n: '船の群れ', fam: 'bs', x: '-1.7612', y: '-0.0289', z: 28 },
  { n: 'バーニングシップ全体', fam: 'bs', x: '-0.45', y: '-0.5', z: 0.85 },
];
