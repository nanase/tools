/** 回路の図の横に出す、選んだ法則の図 */
import { text } from './draw';
import { blank, num } from './format';
import { currentFig } from './law-current';
import { ohmFig } from './law-ohm';
import { spotAt, voltageFig } from './law-voltage';
import { between } from './net';
import { byId, currentOf, hops, S, ways } from './state';

const note = (W: number, H: number, s: string): string => text(W / 2, H / 2, s, 's');

export function sideFig(W: number, H: number): string {
  const { sol, law, pins } = S,
    p = byId(S.pick);
  if (law === 'ohm' && pins && p) {
    const v = between(sol, ...pins);
    if (v === null) return note(W, H - 24, '2 点がつながっていないため、') + note(W, H + 24, '電圧は決まりません。');
    return note(W, H - 60, '2 点の間の電圧') + text(W / 2, H / 2 + 10, `${num(v)} V`, 'Q');
  }
  const none = blank(law, S.parts, S.rings.length);
  if (none) return note(W, H, none);
  if (law === 'kcl') return currentFig(W, H, ways(S.node));
  if (law === 'kvl') {
    const h = hops();
    return voltageFig(W, H, sol.v[S.rings[S.ring].steps[0].from], h, spotAt(h, Math.min(1, S.lap)));
  }
  if (!p) return note(W, H, '抵抗器なし');
  const now = { r: Number(p.v.toFixed(2)), v: Math.abs(sol.v[p.a] - sol.v[p.b]), i: Math.abs(currentOf(p)) };
  return ohmFig(W, H, p.id, now, S.was);
}
