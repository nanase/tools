import { P, r1 } from '../draw';

export const loop = 7 / 14;

/* 受動素子組み合わせ: 配線を電流が流れる */
export function art(t: number): string {
  return (
    P(
      'c',
      'M4 24H22M46 24H60M60 12V36M60 12H70M94 12H106M60 36H70M94 36H106M106 12V36M106 24H116',
      t ? ` stroke-dasharray="4 3" stroke-dashoffset="${r1(-t * 14)}"` : '',
    ) +
    '<rect class="a" x="22" y="18" width="24" height="12"/><rect class="a" x="70" y="6" width="24" height="12"/><rect class="b" x="70" y="30" width="24" height="12"/>'
  );
}
