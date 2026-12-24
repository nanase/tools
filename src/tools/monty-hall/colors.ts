/** 図の色と書体。値は style.css と site.css の変数から、使うときに読む */
import { cssVars } from '@lib/ui/theme';

const css = cssVars();
/** 変える場合・変えない場合・どちらも同じときの色 */
export const side = (k: 'swap' | 'stay' | 'same'): string => css(`--mh-${k}`);
export const ink = (): string => css('--ink');
export const ink2 = (): string => css('--ink-2');
export const grid = (n: '' | '-2' = ''): string => css(`--grid${n}`);
export const surface = (): string => css('--surface');
export const inset = (): string => css('--inset');
export const sans = (px: number, weight = 500): string => `${weight} ${px}px ${css('--sans')}`;
export const mono = (px: number, weight = 500): string => `${weight} ${px}px ${css('--mono')}`;
