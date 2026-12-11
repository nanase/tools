/** 4 ビット CPU のページの入力の定義（音量）。音量の行は lib/algo/params.ts で、既定値だけ変える */
import { VOL as SHARED_VOL } from '@lib/algo/params';
import type { ParamDef } from '@lib/ui/param-def';

export type Key = 'vol';

export const VOL: ParamDef & { k: Key } = { ...SHARED_VOL, v: -10 };
