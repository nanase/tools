/** 図の上のメニューの項目 */
import type { PickItem } from '@lib/ui/pick-menu';
import { CELLS, type CellId } from './cells';

export type CaseId = 'run' | 'cold' | 'block' | 'same' | 'charge';
export interface Case extends PickItem<CaseId> {
  /** 図の下に出す 1 文 */
  say: string;
}
export const CASES: readonly Case[] = [
  { v: 'run', name: '常温', note: '', say: '' },
  { v: 'cold', name: '−20 ℃', note: '', say: 'イオンが動きにくくなり、内部抵抗が増えます。' },
  { v: 'block', name: 'イオンを止める', note: '', say: '電荷がかたより、電流が止まります。' },
  {
    v: 'same',
    name: '両極を同じ物質にする',
    note: '',
    say: '電子の手放しやすさに差がなく、電圧が生まれません。',
  },
  { v: 'charge', name: '充電', note: '', say: '電子もイオンも、放電のときと逆向きに動きます。' },
];
export type LampId = '10' | '3.3' | '2';
export const LAMPS: readonly PickItem<LampId>[] = (['10', '3.3', '2'] as const).map((v) => ({
  v,
  name: `${v} Ω の電球`,
  note: '',
}));
export const CELL_ITEMS: readonly PickItem<CellId>[] = CELLS.map((c) => ({
  v: c.id,
  name: c.name,
  note: c.charge ? '充電できる' : '',
}));
