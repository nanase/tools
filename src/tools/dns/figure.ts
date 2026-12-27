/** 図の上を動く物: 封筒・問い合わせた順の番号・キャッシュの残り時間・停止のマーク。動かない絵は art.ts */
import { f1, type Pt } from '@lib/gfx/iso';
import type { Layout } from './art';
import { type Ask, HOMES, type Home, type Ks, type Rec, type Srv, type World } from './core';
import { crossMark, envelope, tw } from './parts';
import { left, type Move, type Place, type Site, type Tone, toneOf } from './story';

export const COL: Readonly<Record<Tone, string>> = {
  q: 'var(--dn-q)',
  ref: 'var(--dn-ref)',
  ok: 'var(--dn-ok)',
  old: 'var(--dn-old)',
  ng: 'var(--warn)',
  web: 'var(--ink)',
};

/** 場所の上の、高さ z の点。h は 'home' が指す家 */
function pos({ I, home, ks, at, site }: Layout, p: Place, h: Home, z = 1.1): Pt {
  const [x, y, z0] = p === 'home' ? home[h] : p in ks ? ks[p as Ks] : p in at ? at[p as Srv] : site[p as Site];
  return I.pt(x, y, z0 + z);
}

/** 時刻 t の封筒と、通り道の点線。通り道は少し上へふくらませる */
function flying(L: Layout, m: Move, t: number, h: Home): string {
  const a = pos(L, m.from, h),
    b = pos(L, m.to, h),
    f = (t - m.t0) / (m.t1 - m.t0),
    /* ふくらみ。サイトへの道は長く、家とキャッシュサーバの間は短い */
    lift = (m.to in L.site ? 240 : m.from === 'home' || m.to === 'home' ? 48 : 160) * (L.narrow ? 0.5 : 1),
    at = (g: number): Pt => [a[0] + (b[0] - a[0]) * g, a[1] + (b[1] - a[1]) * g - lift * g * (1 - g)];
  let d = '';
  for (let i = 0; i <= 20; i++)
    d += `${i ? 'L' : 'M'}${at(i / 20)
      .map(f1)
      .join(' ')}`;
  const p = at(f * f * (3 - 2 * f)),
    /* 文字が図の端で切れないように寄せる */
    half = (tw(m.label, 12.5) + 18) / 2 + 4,
    shift = Math.min(L.W - half, Math.max(half, p[0])) - p[0];
  return (
    `<path d="${d}" fill="none" stroke="${COL[m.tone]}" stroke-width="2.4" stroke-dasharray="2 7" stroke-linecap="round"/>` +
    envelope(p, COL[m.tone], m.label, L.narrow ? 0.8 : 1, shift)
  );
}
/** 封筒と、聞いた順の番号。番号は asked か所まで出す */
export function packets(L: Layout, a: Ask | undefined, m: Move | undefined, t: number, asked: number): string {
  if (!a) return '';
  const num = a.steps.slice(0, asked).map((s, i) => {
    const [x, y] = pos(L, s.to, a.home, L.narrow ? 2 : 1.9);
    return `<g transform="translate(${f1(x)} ${f1(y)})"><circle r="${L.narrow ? 8 : 10}" fill="${COL[s.rec ? 'q' : 'ng']}" stroke="var(--surface)" stroke-width="2"/><text class="dn-no" text-anchor="middle" y="${L.narrow ? 4 : 4.6}">${i + 1}</text></g>`;
  });
  return (m && !m.stay ? flying(L, m, t, a.home) : '') + num.join('');
}

/** 家とキャッシュサーバの上に出す、選んだ名前のキャッシュの残り時間 */
export function pills(L: Layout, w: World, name: string): string {
  const one = (m: ReadonlyMap<string, Rec>, [x, y]: Pt): string => {
    const r = w.live(m, name);
    if (!r) return '';
    const s = left(r.exp - w.now),
      W = tw(s, 12) + 16;
    return `<g transform="translate(${f1(Math.max(W / 2 + 4, x))} ${f1(y)})"><rect x="${f1(-W / 2)}" y="-10" width="${f1(W)}" height="19" rx="9.5" fill="var(--surface)" stroke="${COL[toneOf(w, r)]}" stroke-width="2.4"/><text class="dn-lf" text-anchor="middle" y="4">${s}</text></g>`;
  };
  return (
    HOMES.map((h) => one(w.homes[h], pos(L, 'home', h, L.narrow ? 2.9 : 2.5))).join('') +
    (['k0', 'k1'] as const).map((k) => one(w.ks[k], pos(L, k, 0, L.narrow ? 3 : 2.6))).join('')
  );
}
/** 停止したサーバのマーク */
export const crosses = (L: Layout, w: World): string => [...w.down].map((s) => crossMark(pos(L, s, 0, 0.8))).join('');
