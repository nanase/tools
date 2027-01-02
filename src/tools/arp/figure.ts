/** 図の上を動く物: 封筒と、機器の上のマーク。動かない絵は house.ts */
import { f1, type Pt } from '@lib/gfx/iso';
import { envelope, mark, pill, pillW, tail } from './art';
import type { Frame, Id, Mark, Plan, Step, Tone } from './core';
import { along, type Layout, over } from './house';

export const COL: Readonly<Record<Tone, string>> = {
  req: 'var(--arq-req)',
  rep: 'var(--arq-rep)',
  data: 'var(--arq-data)',
};
/** 段の長さのうち、封筒が着くまでの割合 */
export const ARRIVE = 0.92;
/** 封筒の道のりのうち、送信元からスイッチまでの割合 */
const TO_SWITCH = 0.42;

const label = (f: Frame): string =>
  f.tone === 'req' ? `${f.tpa} は？` : f.tone === 'rep' ? `…${f.src.slice(-5)}` : 'データ';
/** 幅 w のラベルが図の端で切れないように寄せた x */
const clampX = (L: Layout, x: number, w: number): number => Math.min(L.W - w / 2 - 4, Math.max(w / 2 + 4, x));

/** 段 s の中で t 秒が過ぎたときの封筒。スイッチまでは 1 通で進み、そこから宛先の数に分かれる */
function packets(L: Layout, s: Step, t: number): string {
  const { frame: fr, from, to } = s;
  if (!fr || !from || !to) return '';
  const f = Math.min(1, t / (s.dur * ARRIVE)),
    col = COL[fr.tone],
    k = L.narrow ? 0.8 : 1,
    out = to[0] === 'web',
    first = f < TO_SWITCH,
    at = (id: Id): Pt =>
      out
        ? along(L, [...L.way.web].reverse(), f)
        : first
          ? along(L, L.way[from], f / TO_SWITCH)
          : along(L, [...L.way[id]].reverse(), (f - TO_SWITCH) / (1 - TO_SWITCH)),
    ps = first || out ? [at(to[0])] : to.map(at),
    text = label(fr);
  let g = ps
    .map((p) => {
      const lb = ps.length > 1 ? '' : text;
      return envelope(p, col, lb, k, clampX(L, p[0], pillW(lb)) - p[0]);
    })
    .join('');
  /* 問い合わせの文字は、封筒が分かれた後もスイッチの上に残す */
  if (s.k === 'req' && !first) {
    const [x, y] = L.I.pt(L.sw[0], L.sw[1], 0.3);
    g += `<g transform="translate(${f1(x)} ${f1(y - (L.narrow ? 20 : 34))})">${tail(col)}${pill(text, col)}</g>`;
  }
  return g;
}
/** 機器の上のマーク。本人が分かる段では「自分のアドレス」を添える */
function marks(L: Layout, p: Plan, s: Step): string {
  const all = Object.entries(s.marks ?? {}) as [Id, Mark][];
  let g = all.map(([id, m]) => mark(over(L, id), m, L.narrow ? 0.82 : 1)).join('');
  if (s.k === 'judge') {
    const [x, y] = over(L, p.hop),
      q = '自分のアドレス';
    g += `<g transform="translate(${f1(clampX(L, x, pillW(q)))} ${f1(y - 27)})">${pill(q, COL.rep)}</g>`;
  }
  return g;
}
/** 送信 p の n 番目の段で、t 秒が過ぎたときの図 */
export const moving = (L: Layout, p: Plan | undefined, n: number, t: number): string =>
  p ? packets(L, p.steps[n], t) + marks(L, p, p.steps[n]) : '';
