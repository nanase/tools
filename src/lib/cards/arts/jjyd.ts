import { mod, P, pl, r1 } from '../draw';

/* ---------- JJY: 1・0・マーカの秒（高出力の長さ 0.5・0.8・0.2 秒） ---------- */
const hiLen = (c: string): number => (c === 'P' ? 0.2 : c === '1' ? 0.5 : 0.8);

/** 符号の列 code を 1 秒 = S で並べたとき、位置 u が高出力か */
const jjyHi = (code: string, S: number, u: number): boolean => {
  const k = Math.floor(u / S);
  return (u - k * S) / S < hiLen(code[mod(k, code.length)]);
};

/** 符号の列を、高出力 yh・低出力 yl の矩形波にする（off だけ左へずらす） */
const jjySteps = (code: string, S: number, off: number, yh: number, yl: number): string => {
  const lv = (u: number): number => (jjyHi(code, S, u) ? yh : yl);
  let d = `M4 ${lv(4 + off)}`;
  for (let k = Math.floor((4 + off) / S); k * S - off < 116; k++)
    for (const e of [k * S, k * S + hiLen(code[mod(k, code.length)]) * S]) {
      const x = e - off;
      if (x > 4 && x < 116) d += `H${r1(x)}V${lv(e + 1e-6)}`;
    }
  return `${d}H116`;
};

export const loop = (11 * 14) / 21;

/* JJY デコーダ: 受けた信号と復号したビットが流れる */
export function art(t: number): string {
  const S = 14,
    off = t * 21,
    CODE = 'P1001011010';
  const b: [number, number][] = [];
  for (let x = 4; x <= 116; x++) {
    const u = x + off,
      z = mod(Math.floor(u), 2) ? 1 : -1;
    b.push([x, 16 + (jjyHi(CODE, S, u) ? 9 : 1.5) * z]);
  }
  return P('b', pl(b)) + P('a', jjySteps(CODE, S, off - 3, 33, 43));
}
