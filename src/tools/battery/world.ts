/** 極と電解質の図を描く。粒は micro.ts の Micro の位置をそのまま使う */
import { IONS, type Side } from './kinds';
import type { Micro, Roam, Site } from './micro';

export type G = CanvasRenderingContext2D;
export const ELECTRON = '#4fc3ea';
const DARK = '#10161a';
const LIGHT = '#f1f3f1';
const SHARP = 3;
const cache = new Map<string, HTMLCanvasElement>();
export function mix(a: string, b: string, k: number): string {
  const p = (s: string): number[] => [1, 3, 5].map((i) => Number.parseInt(s.slice(i, i + 2), 16));
  const y = p(b);
  return `#${p(a)
    .map((v, i) =>
      Math.round(v + (y[i] - v) * k)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}
/** 玉の絵は、色と大きさごとに 1 度だけ作る */
function ball(c: string, r: number): HTMLCanvasElement {
  const key = `${c}|${r}`;
  const old = cache.get(key);
  if (old) return old;
  const cv = document.createElement('canvas');
  cv.width = cv.height = Math.ceil((r * 2 + 4) * SHARP);
  const g = cv.getContext('2d');
  if (g) {
    g.scale(SHARP, SHARP);
    g.translate(r + 2, r + 2);
    const m = g.createRadialGradient(-r * 0.35, -r * 0.42, r * 0.08, 0, 0, r * 1.02);
    m.addColorStop(0, mix(c, '#ffffff', 0.62));
    m.addColorStop(0.42, c);
    m.addColorStop(1, mix(c, '#000000', 0.5));
    g.fillStyle = m;
    g.beginPath();
    g.arc(0, 0, r, 0, 7);
    g.fill();
  }
  cache.set(key, cv);
  return cv;
}
export function sphere(g: G, c: string, x: number, y: number, r: number): void {
  g.drawImage(ball(c, r), x - r - 2, y - r - 2, r * 2 + 4, r * 2 + 4);
}
export function electron(g: G, x: number, y: number, r: number): void {
  g.save();
  g.globalAlpha *= 0.3;
  g.fillStyle = ELECTRON;
  g.beginPath();
  g.arc(x, y, r * 2, 0, 7);
  g.fill();
  g.restore();
  sphere(g, ELECTRON, x, y, r);
  g.strokeStyle = '#04202b';
  g.lineWidth = r * 0.3;
  g.beginPath();
  g.moveTo(x - r * 0.5, y);
  g.lineTo(x + r * 0.5, y);
  g.stroke();
}
export interface Font {
  px: number;
  color: string;
  align?: CanvasTextAlign;
  weight?: number;
  mono?: boolean;
}
export function text(g: G, s: string, x: number, y: number, f: Font): void {
  g.font = `${f.weight ?? 600} ${f.px}px ${f.mono ? '"Fira Mono",' : ''}"Hiragino Sans","Noto Sans JP",system-ui,sans-serif`;
  g.textAlign = f.align ?? 'center';
  g.textBaseline = 'middle';
  g.fillStyle = f.color;
  g.fillText(s, x, y);
}
/** 化学式のだいたいの幅。上付き・下付きの字は半分ほど */
const wide = (s: string): number =>
  [...s].reduce((a, c) => a + (/[₀-₉⁰-⁹⁺⁻²]/.test(c) ? 0.42 : /[OMHC]/.test(c) ? 0.78 : 0.62), 0);
/** 半径 r の玉に入る字の大きさ */
const sizeIn = (s: string, r: number): number => Math.min(r * 0.98, (r * 1.9) / wide(s));
const bright = (c: string): boolean => {
  const [r, g, b] = [1, 3, 5].map((i) => Number.parseInt(c.slice(i, i + 2), 16));
  return r * 0.3 + g * 0.59 + b * 0.11 > 143;
};

export function drawWorld(g: G, m: Micro): void {
  const { L, R, mid, k } = m;
  const { w, top, bottom } = m.box;
  const H = bottom - top;
  const water = g.createLinearGradient(0, top, 0, bottom);
  water.addColorStop(0, mix(k.water, '#ffffff', 0.08));
  water.addColorStop(1, k.water);
  g.fillStyle = water;
  g.fillRect(L, top, R - L, H);
  if (k.two) {
    g.fillStyle = '#2470a855';
    g.fillRect(mid, top, R - mid, H);
  }
  g.fillStyle = k.neg.bg;
  g.fillRect(0, top, L, H);
  g.fillStyle = m.same ? k.neg.bg : k.pos.bg;
  g.fillRect(R, top, w - R, H);
  if (k.wall || !m.pass) {
    g.save();
    g.strokeStyle = m.pass ? '#c8d2d655' : '#ff8a4c';
    g.lineWidth = m.pass ? 5 : 7;
    if (m.pass) g.setLineDash([9, 11]);
    g.beginPath();
    g.moveTo(mid, top + 3);
    g.lineTo(mid, bottom - 3);
    g.stroke();
    g.restore();
  }
  g.save();
  g.beginPath();
  g.rect(0, top, w, H);
  g.clip();
  drawSide(g, m, k.neg, m.neg, 0, L);
  if (m.same)
    drawSide(
      g,
      m,
      k.neg,
      m.neg.map((s) => ({ ...s, x: w - s.x })),
      R,
      w,
    );
  else drawSide(g, m, k.pos, m.pos, R, w);
  for (const r of m.roams) drawRoam(g, r);
  drawPuffs(g, m);
  for (const p of m.ions) {
    const o = IONS[p.sp];
    g.globalAlpha = p.a * (o.main ? 1 : 0.62);
    sphere(g, o.c, p.x, p.y, o.r);
    text(g, o.name, p.x, p.y + 0.5, { px: sizeIn(o.name, o.r), color: o.main ? '#241a02' : '#e6e8e4', weight: 700 });
  }
  g.globalAlpha = 1;
  if (k.wall && m.pass) {
    g.fillStyle = '#0b0e10b8';
    g.beginPath();
    g.roundRect(mid - 40, bottom - 28, 80, 20, 4);
    g.fill();
    text(g, k.wall, mid, bottom - 17.5, { px: 11.5, color: '#dbe2e4' });
  }
  g.restore();
}
function drawPuffs(g: G, m: Micro): void {
  for (const p of m.puffs) {
    const u = m.t - p.t;
    if (p.k === 'grain') {
      g.globalAlpha = Math.max(0, Math.min(1, u * 2, (14 - u) / 3));
      for (let i = 0; i < 4; i++)
        sphere(g, '#dcd9cd', p.x + Math.cos(i * 1.7) * 7, p.y + Math.sin(i * 1.7) * 6 + Math.min(40, u * 4), 6);
    } else {
      g.globalAlpha = Math.max(0, Math.min(1, u * 3, (3.2 - u) * 1.4));
      const y = p.y - Math.max(0, u - 0.7) * 90;
      g.strokeStyle = '#dff2fa';
      g.fillStyle = '#dff2fa22';
      g.lineWidth = 1.6;
      g.beginPath();
      g.arc(p.x - 6, y, Math.min(13, 5 + u * 12), 0, 7);
      g.fill();
      g.stroke();
      text(g, 'H₂', p.x - 6, y, { px: 10, color: '#eaf6fb' });
    }
  }
  g.globalAlpha = 1;
}
/** 黒鉛と正極の層。粒は層と層の間に入る */
function drawLayers(g: G, look: Side['look'], sites: readonly Site[], x0: number, x1: number): void {
  const ys = [...new Set(sites.map((p) => p.y))].sort((a, b) => a - b);
  for (const y of [ys[0] - 24, ...ys.map((v) => v + 24)]) {
    if (look === 'layerO') {
      for (let x = x0 + 11; x < x1; x += 22) {
        sphere(g, '#c75b4e', x - 7, y - 8, 5);
        sphere(g, '#c75b4e', x + 7, y + 8, 5);
        sphere(g, '#3d6fc4', x, y, 7.5);
      }
      continue;
    }
    g.strokeStyle = '#565d63';
    g.lineWidth = 2.5;
    g.beginPath();
    for (let x = x0, i = 0; x <= x1; x += 11, i++) g.lineTo(x, y + (i % 2 ? 2.5 : -2.5));
    g.stroke();
    for (let x = x0 + 4, i = 0; x <= x1 - 3; x += 11, i++) sphere(g, '#6a7278', x, y + (i % 2 ? 2.5 : -2.5), 4.5);
  }
}
const lithium = (g: G, x: number, y: number): void => {
  sphere(g, '#f0c84a', x, y, 10.5);
  text(g, 'Li⁺', x, y + 0.5, { px: 9.5, color: '#241a02', weight: 700 });
};
const hydrogen = (g: G, x: number, y: number): void => {
  sphere(g, '#eef2f4', x, y, 6.5);
  text(g, 'H', x, y + 0.5, { px: 8.5, color: DARK, weight: 700 });
};
/** 極の粒 1 つ。k は放電で変わった度合い（0〜1） */
function drawSite(g: G, s: Side, x: number, y: number, k: number): void {
  if (s.gone) {
    g.globalAlpha *= 1 - k;
    sphere(g, s.a[1], x, y, 17.5);
    text(g, s.a[0], x, y, { px: 12, color: DARK, weight: 700 });
    return;
  }
  const c = mix(s.a[1], s.b[1], Math.round(k * 12) / 12);
  const name = k > 0.5 ? s.b[0] : s.a[0];
  const oxide = s.look === 'oxide' || s.look === 'nickel';
  if (oxide) {
    const o = s.look === 'nickel' ? '#5b7f6a' : '#a5443c';
    sphere(g, o, x - 13, y + 9, 8);
    sphere(g, o, x + 13, y + 9, 8);
    if (s.roam && k > 0.5) sphere(g, '#e9edef', x + 19, y + 2, 4);
    sphere(g, c, x, y - 2, 15);
  } else sphere(g, c, x, y, 17.5);
  if (s.look === 'hydride' && k < 0.98) {
    const a = g.globalAlpha;
    g.globalAlpha = a * (1 - k);
    hydrogen(g, x + 13, y - 11);
    g.globalAlpha = a;
  }
  const r = oxide ? (name.length > 4 ? 17.5 : 19) : name.length > 2 ? 14.5 : 16;
  text(g, name, x, y + (oxide ? -1.5 : 0.5), { px: sizeIn(name, r), color: bright(c) ? DARK : LIGHT, weight: 700 });
}
function drawSide(g: G, m: Micro, s: Side, sites: readonly Site[], x0: number, x1: number): void {
  const layer = s.look === 'layerC' || s.look === 'layerO';
  if (layer) drawLayers(g, s.look, sites, x0, x1);
  for (const p of sites) {
    const u = Math.max(0, Math.min(1, (m.t - p.t) / 0.6));
    const k = p.s ? u : 1 - u;
    if (layer) {
      g.globalAlpha = s.a[0] ? 1 - k : k;
      if (g.globalAlpha > 0.02) lithium(g, p.x, p.y);
    } else if (!s.gone || k < 0.98) drawSite(g, s, p.x, p.y, k);
    g.globalAlpha = 1;
  }
}
function drawRoam(g: G, r: Roam): void {
  const kind = r.side.roam?.[0];
  g.globalAlpha = r.site ? 1 : Math.min(1, (1 - r.u) * 3);
  if (kind === 'H') hydrogen(g, r.x, r.y);
  else if (kind) lithium(g, r.x, r.y);
  else drawSite(g, r.side, r.x, r.y, r.s);
  g.globalAlpha = 1;
}
