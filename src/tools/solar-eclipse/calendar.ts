/** 要素の時刻 t を、選んだ時刻の表し方（日本時間・世界時）の暦と時刻にする */
import { type Cal, jdToCal } from '@lib/astro/time';
import type { Elements } from './elements';

type Epoch = Pick<Elements, 'jd0' | 'dt'>;

/** t（t0 からの TD の時間）の JD。UT1 = TD − ΔT に時差 tz [時間] を足し、秒に丸める（23:59:59.6 が 24:00:00 にならないように） */
function jdAt(el: Epoch, t: number, tz: number): number {
  const jd = el.jd0 + t / 24 - el.dt / 86400 + tz / 24;
  return (Math.round((jd + 0.5) * 86400) + 0.25) / 86400 - 0.5;
}

export const calAt = (el: Epoch, t: number, tz: number): Cal => jdToCal(jdAt(el, t, tz));

/** a から見て b が何日後の日付か（同じ日なら 0、前の日なら −1） */
export const dayGap = (el: Epoch, a: number, b: number, tz: number): number =>
  Math.floor(jdAt(el, b, tz) + 0.5) - Math.floor(jdAt(el, a, tz) + 0.5);
