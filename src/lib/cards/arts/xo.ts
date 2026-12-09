import { mod, P } from '../draw';

export const loop = 2;

/* 水晶発振回路: インバータ・水晶・C1・C2 のピアス型の回路。水晶の両端が逆向きに揺れるので、XIN 側と右端の色が
     4 コマ/s で入れ替わる。右は出力の矩形波で、左へ流れる（12 コマ/s、2 秒で 1 周） */
export function art(t: number): string {
  const f = Math.floor(t * 12 + 1e-9) / 12,
    k = Math.floor(f * 4) % 2,
    L = k ? 'c' : 'a',
    R = k ? 'a' : 'c';
  let s = P(L, 'M26 10H44M26 10V30H45') + P(R, 'M62 10H74V30H55');
  s += P('c', 'M44 3V17L58 10Z') + P('c t', 'M59.5 10a1.5 1.5 0 1 0 0.01 0');
  /* 水晶の記号 */
  s += P('c', 'M45 24V36M55 24V36') + P('c', 'M47.5 26h5v8h-5Z');
  s += P(L, 'M26 30V36M20 36H32') + P(R, 'M74 30V36M68 36H80');
  s += P('c', 'M20 40H32M68 40H80M26 40V44H74V40');
  let d = '';
  for (let x = 86; x <= 116; x += 0.25) {
    const v = mod(Math.floor((x - 86) / 9 + f * 4 + 1e-9), 2) ? 28 : 14;
    d += `${x === 86 ? 'M' : 'L'}${x} ${v}`;
  }
  return s + P('b', d);
}
