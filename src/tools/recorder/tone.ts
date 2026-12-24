/** 運指 → 共鳴・鳴る高さ・合う息（DOM に依存しない） */

import { BODY } from './body';
import { hz, type Mode, modes, type Open } from './bore';
import { BREATH } from './breath';
import { open, type Sys, table } from './fingers';
import { useful } from './flute';

export interface Tone {
  s: string;
  open: Open;
  modes: Mode[];
  /** 息がちょうどのときに鳴る高さの見込み [Hz] */
  f: number;
  /** ちょうどの息 [Pa] */
  p: number;
  /** 運指表にある音（なければ 0） */
  m: number;
}
/**
 * 狙った共鳴を強める倍率。いちばん高い 3 音（ラ♯・シ・ド）は、このままでは 1 つ下の共鳴で鳴る。奏者は親指の開き具合と吹き始めの強さで
 * 狙った共鳴を選ぶので、その代わりにする。低いド♯と高いソ♯は、孔の片方だけの開きや寸法の折り合いで弱くなる分を補う（全音どうしの移りで、狙った音に落ち着くように決めた値）
 */
const LIFT: Record<number, number> = { 73: 1.5, 92: 1.6, 94: 2.4, 95: 2.4, 96: 2.4 };
/** 鳴らせるいちばん高い音 */
export const TOP = 96;
/** 鳴らせるいちばん低い音 */
export const LOW = 72;
const memo = new Map<string, Tone>();
const byFinger: Record<Sys, Map<string, number>> = { b: new Map(), g: new Map() };
for (const s of ['b', 'g'] as const)
  for (const [m, f] of Object.entries(table(s))) if (+m <= TOP) byFinger[s].set(f, +m);
export const midiOf = (f: number) => 69 + 12 * Math.log2(f / 442);
function breathAt(sys: Sys, m: number): number {
  const t = BREATH[sys],
    a = Math.max(LOW, Math.min(TOP, Math.floor(m))),
    b = Math.min(TOP, a + 1);
  return t[a] + (t[b] - t[a]) * Math.max(0, Math.min(1, m - a));
}
export function tone(sys: Sys, s: string): Tone {
  const k = sys + s,
    q = memo.get(k);
  if (q) return q;
  const o = open(s),
    m = byFinger[sys].get(s) ?? 0,
    ms = useful(modes(BODY[sys], o)).map((x) =>
      LIFT[m] && Math.abs(Math.log2(x.f / hz(m))) < 0.05 ? { ...x, q: x.q * LIFT[m], y: x.y * LIFT[m] } : x,
    );
  let f = m ? hz(m) : (ms.find((x) => x.q > 6) ?? ms[0]).f;
  /* 親指を半開きにした押さえ方は、2 つ目の共鳴で鳴る */
  if (!m && s[0] === 'h') f = (ms.find((x) => x.f > 1230 && x.q > 8) ?? ms[1] ?? ms[0]).f;
  const t = { s, open: o, modes: ms, f, p: m ? BREATH[sys][m] : breathAt(sys, midiOf(f)), m };
  memo.set(k, t);
  return t;
}
const NAMES = ['ド', 'ド♯', 'レ', 'レ♯', 'ミ', 'ファ', 'ファ♯', 'ソ', 'ソ♯', 'ラ', 'ラ♯', 'シ'];
export const kanaOf = (m: number) => (m >= 96 ? 'さらに高い' : m >= 84 ? '高い' : '') + NAMES[((m % 12) + 12) % 12];
/** 「+3」「−12」の形 */
export const cents = (c: number) =>
  Math.round(c) === 0 ? '±0' : c > 0 ? `+${Math.round(c)}` : `−${Math.abs(Math.round(c))}`;
