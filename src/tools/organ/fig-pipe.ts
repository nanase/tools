/**
 * 正面から見た管の絵。唇管は胴・口・上下の唇・円錐の足、木管は角形の胴・前板・細い足・栓の取っ手、
 * リード管は共鳴管・ブーツ・調律の針金を描く。胴の長さと太さは計算の寸法の比のまま
 */
import type { PipeGeo } from './keys';

/** 図の中に置いた管 */
export interface Placed {
  /** 中心の x・足の下端・口の上端（管の長さを測る点）・図の中の長さ・太さ・口の側の太さ */
  x: number;
  base: number;
  mouth: number;
  len: number;
  w: number;
  w0: number;
  g: PipeGeo;
}

/** 管の素材: 錫の多い合金・鉛の多い合金・木 */
export type Mat = 'tin' | 'lead' | 'wood';

const LEAD = new Set(['bd16', 'g8', 'hf8', 'wf4', 'cor', 'f4', 'n3', 'fl2', 't135']);
/** 低い閉管は木、フルートは鉛の多い合金、ほかは錫の多い合金 */
export const matOf = (id: string): Mat => (id === 'sb16' || id === 'gb8' ? 'wood' : LEAD.has(id) ? 'lead' : 'tin');

export const n1 = (v: number): string => v.toFixed(1);
export const n2 = (v: number): string => v.toFixed(2);
/** 横に並ぶ色のグラデーション（色は CSS の変数） */
export const gradX = (id: string, st: readonly (readonly [number, string])[]): string =>
  `<linearGradient id="${id}">${st.map(([o, c]) => `<stop offset="${o}" style="stop-color:${c}"/>`).join('')}</linearGradient>`;
export const gradY = (id: string, st: readonly (readonly [number, string])[]): string =>
  gradX(id, st).replace('">', '" x2="0" y2="1">');

/** 金属と木の丸みのグラデーション */
export const pipeDefs = (): string =>
  gradX('og-tin', [
    [0, 'var(--tin-e)'],
    [0.16, 'var(--tin-m)'],
    [0.34, 'var(--tin-h)'],
    [0.52, 'var(--tin-m)'],
    [0.84, 'var(--tin-d)'],
    [1, 'var(--tin-e)'],
  ]) +
  gradX('og-lead', [
    [0, 'var(--lead-e)'],
    [0.18, 'var(--lead-m)'],
    [0.36, 'var(--lead-h)'],
    [0.56, 'var(--lead-m)'],
    [0.86, 'var(--lead-d)'],
    [1, 'var(--lead-e)'],
  ]) +
  gradX('og-wood', [
    [0, 'var(--pw-d)'],
    [0.07, 'var(--pw-h)'],
    [0.5, 'var(--pw-m)'],
    [0.93, 'var(--pw-m)'],
    [1, 'var(--pw-d)'],
  ]) +
  gradY('og-lip', [
    [0, 'var(--lip-t)'],
    [1, 'var(--lip-b)'],
  ]);

/** 胴の輪郭（鳴っている管の中を暗くするときにも使う） */
export function bodyPath(p: Placed): string {
  const top = p.mouth - p.len,
    a = p.w / 2,
    b = p.w0 / 2;
  return `M${n2(p.x - b)} ${n1(p.mouth)}L${n2(p.x - a)} ${n1(top)}H${n2(p.x + a)}L${n2(p.x + b)} ${n1(p.mouth)}Z`;
}

/** 足の輪郭（鳴っている管を示すマーク） */
export function footPath(p: Placed, mat: Mat): string {
  if (mat === 'wood' && p.g.kind === 'stopped') {
    /* 木管: 前板と細い足 */
    const cut = Math.max(1.1, p.w * 0.17),
      yb = p.mouth + cut + Math.min((p.base - p.mouth) * 0.48, p.w * 0.6),
      f = Math.max(1.6, p.w * 0.2) / 2,
      a = p.w / 2;
    return `M${n2(p.x - a)} ${n1(p.mouth)}V${n1(yb)}H${n2(p.x - f)}V${n1(p.base)}H${n2(p.x + f)}V${n1(yb)}H${n2(p.x + a)}V${n1(p.mouth)}`;
  }
  const t = Math.max(0.7, p.w * 0.12),
    a = Math.max(p.w0, Math.min(p.w * 0.72, (p.base - p.mouth) * 0.6)) / 2;
  return `M${n2(p.x - a)} ${n1(p.mouth)}L${n2(p.x - t)} ${n1(p.base)}H${n2(p.x + t)}L${n2(p.x + a)} ${n1(p.mouth)}`;
}

const rect = (c: string, x: number, y: number, w: number, h: number, more = ''): string =>
  `<rect class="${c}" x="${n2(x)}" y="${n1(y)}" width="${n2(w)}" height="${n2(h)}"${more}/>`;

export function frontPipe(p: Placed, mat: Mat): string {
  const { x, w, mouth: m, base: b, g } = p,
    top = m - p.len,
    foot = b - m,
    L = x - w / 2;
  if (g.kind === 'cone' || g.kind === 'cyl') {
    /* リード管: ブーツ（下は円錐）、共鳴管、針金 */
    const bw = Math.max(3, Math.min(w * 0.72, foot * 0.62)),
      yc = m + foot * 0.5;
    let h = `<path class="og-pf-tin" d="${bodyPath(p)}"/>`;
    h += `<path class="og-pf-lead" d="M${n2(x - bw / 2)} ${n1(m)}H${n2(x + bw / 2)}V${n1(yc)}L${n2(x + bw * 0.14)} ${n1(b)}H${n2(x - bw * 0.14)}L${n2(x - bw / 2)} ${n1(yc)}Z"/>`;
    h += rect('og-pf-ring', x - bw / 2 - 0.6, m - 0.6, bw + 1.2, 2.2, ' rx="0.8"');
    if (bw > 4)
      h += `<path class="og-pf-wire" d="M${n2(x + bw * 0.34)} ${n1(m)}V${n1(m - Math.min(7, p.len * 0.4))}h1.8"/>`;
    if (w > 3) h += rect('og-pf-rim', L, top, w, 0.9);
    return h;
  }
  const cut = Math.max(1.1, w * 0.17);
  if (mat === 'wood') {
    const ch = Math.min(foot * 0.48, w * 0.6),
      fw = Math.max(1.6, w * 0.2),
      yb = m + cut + ch;
    let h = rect('og-pf-knob', x - w * 0.13, top - Math.min(6, 2 + w * 0.2), w * 0.26, 8, ' rx="1.2"');
    h += rect('og-pf-wood', L, top, w, yb - top);
    /* 木目 */
    for (const u of [0.24, 0.41, 0.63, 0.8])
      h += `<path class="og-pf-grain" d="M${n2(L + w * u)} ${n1(top + 2)}V${n1(m - w * 0.36)}"/>`;
    /* 斜めに削った上唇、口、前板と留めねじ */
    h += `<path class="og-pf-bevel" d="M${n2(x - w * 0.4)} ${n1(m)}L${n2(x - w * 0.34)} ${n1(m - w * 0.34)}H${n2(x + w * 0.34)}L${n2(x + w * 0.4)} ${n1(m)}Z"/>`;
    h += rect('og-pf-slot', x - w * 0.4, m, w * 0.8, cut);
    h += rect('og-pf-cap', L - 0.4, m + cut, w + 0.8, ch);
    if (w > 10)
      for (const s of [-1, 1])
        h += `<circle class="og-pf-screw" cx="${n2(x + s * w * 0.34)}" cy="${n1(m + cut + ch / 2)}" r="0.9"/>`;
    return h + rect('og-pf-foot-w', x - fw / 2, yb, fw, b - yb);
  }
  const mw = w * 0.72,
    c = `og-pf-${mat}`,
    tip = Math.max(0.7, w * 0.11),
    up = Math.min(w * 1.15, p.len * 0.5),
    dn = Math.min(w * 0.8, foot * 0.6);
  let h = rect(c, L, top, w, p.len + cut);
  h += `<path class="${c}" d="M${n2(L)} ${n1(m + cut)}H${n2(L + w)}L${n2(x + tip)} ${n1(b)}H${n2(x - tip)}Z"/>`;
  if (w > 2.6) {
    /* 平らに押した上唇と下唇 */
    h += `<path class="og-pf-lip" d="M${n2(x - mw / 2)} ${n1(m)}C${n2(x - mw / 2)} ${n1(m - up * 0.6)} ${n2(x - mw * 0.12)} ${n1(m - up * 0.8)} ${n2(x)} ${n1(m - up)}C${n2(x + mw * 0.12)} ${n1(m - up * 0.8)} ${n2(x + mw / 2)} ${n1(m - up * 0.6)} ${n2(x + mw / 2)} ${n1(m)}Z"/>`;
    h += `<path class="og-pf-lip og-lo" d="M${n2(x - mw / 2)} ${n1(m + cut)}Q${n2(x - mw * 0.36)} ${n1(m + cut + dn * 0.7)} ${n2(x)} ${n1(m + cut + dn)}Q${n2(x + mw * 0.36)} ${n1(m + cut + dn * 0.7)} ${n2(x + mw / 2)} ${n1(m + cut)}Z"/>`;
  }
  h += rect('og-pf-slot', x - mw / 2, m, mw, cut);
  if (g.kind === 'stopped') {
    const ch = Math.min(w * 0.7, p.len * 0.3);
    h +=
      rect(c, L - 0.6, top - 1.6, w + 1.2, ch + 1.6, ' rx="0.8"') +
      rect('og-pf-seam', L - 0.6, top + ch - 0.7, w + 1.2, 0.8);
  } else if (w > 2.6) h += rect('og-pf-rim', L, top, w, 0.9);
  return h;
}
