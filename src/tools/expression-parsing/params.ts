/** 式の構文解析のページの入力の定義。速さと音量の行は lib/algo/params.ts で、音量の既定値だけ変える */
import { VOL as SHARED_VOL, SLOW_SPEED } from '@lib/algo/params';
import type { ParamDef } from '@lib/ui/param-def';

export type Key = 'sp' | 'n' | 'vol';

export const SPEED: ParamDef & { k: Key } = SLOW_SPEED;
export const VOL: ParamDef & { k: Key } = { ...SHARED_VOL, v: -4 };
