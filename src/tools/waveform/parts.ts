/** 3 つのパートの波形。選んだ形へ動く途中の形、鳴らす波形、「替える」の状態を持つ */
import { forget, store, stored } from '@lib/ui/store';
import { type Form, PRESETS, type Preset, presetOf, sameForm } from './form';
import { PARTS } from './params';
import { type Wave, waveOf } from './wave';

/** 順に替えるときの並び。2 小節ずつで曲の 16 小節になる */
export const CYCLE: readonly Preset[] = ['square', 'p25', 'p12', 'trap', 'tri', 'st', 'saw', 'sine'].flatMap((k) =>
  PRESETS.filter((p) => p.k === k),
);

export interface Part {
  /** 選んだ形 */
  to: Form;
  /** 鳴っている形。to へ近づいていく */
  now: Form;
  /** now の波形 */
  wave: Wave;
  /** 形を順に替えている */
  cyc: boolean;
}
type Saved = Form & { cyc: boolean };
const KEY = 'parts';
const initial = (c: number): Saved => ({ ...presetOf(PARTS[c].init), cyc: false });

/** 保存した値を読む。範囲の外の値や、読み取れない値は既定にする */
export function restore(v: unknown, c: number): Saved {
  const s = (Array.isArray(v) ? v[c] : null) as Partial<Saved> | null,
    ok = (n: unknown, lo: number, hi: number): n is number => typeof n === 'number' && n >= lo && n <= hi;
  if (!s || !ok(s.x, 0, 1) || !ok(s.y, -1, 1) || !ok(s.steps, 0, 16) || !Number.isInteger(s.steps) || s.steps === 1)
    return initial(c);
  return { x: s.x, y: s.y, steps: s.steps, cyc: s.cyc === true };
}

export function openParts(): Part[] {
  const v = stored(KEY);
  return PARTS.map((p, c) => {
    const { cyc, ...to } = restore(v, c);
    return { to, now: { ...to }, wave: waveOf(to, p.ref), cyc };
  });
}
export function saveParts(parts: readonly Part[]): void {
  if (parts.every((p, c) => !p.cyc && sameForm(p.to, initial(c)))) forget(KEY);
  else
    store(
      KEY,
      parts.map((p) => ({ ...p.to, cyc: p.cyc })),
    );
}

/** now を to へ近づける。動いたら true */
export function approach(p: Part, dt: number): boolean {
  const { now, to } = p;
  if (sameForm(now, to)) return false;
  const k = 1 - Math.exp(-dt * 9),
    near = Math.abs(now.x - to.x) + Math.abs(now.y - to.y) < 0.006;
  p.now = near ? { ...to } : { x: now.x + (to.x - now.x) * k, y: now.y + (to.y - now.y) * k, steps: to.steps };
  return true;
}
