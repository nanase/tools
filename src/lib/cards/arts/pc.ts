import { P, r1 } from '../draw';

export const loop = 16 / 30;

/* PCB コイル: うずまきを電流が流れる */
export function art(t: number): string {
  const d = 'M42 6H78V42H42V10H74V38H46V14H70V34H50V18H66V30H54V22H62';
  return (
    P('c', 'M4 6H42') +
    P('a', d) +
    (t ? P('b', d, ` stroke-dasharray="2 14" stroke-dashoffset="${r1(-t * 30)}" style="stroke-width:3"`) : '') +
    P('c d', 'M62 22H116')
  );
}
