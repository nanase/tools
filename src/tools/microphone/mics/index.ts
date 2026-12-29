/** 5 種類のマイクの形 */
import type { MicId } from '../kinds';
import { carbon } from './carbon';
import { condenser } from './condenser';
import { dynamic } from './dynamic';
import type { Mic } from './kit';
import { mems } from './mems';
import { ribbon } from './ribbon';

export const MAKE: Record<MicId, () => Mic> = { dyn: dynamic, con: () => condenser(), rib: ribbon, mems, car: carbon };
