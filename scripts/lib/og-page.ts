/**
 * ページごとの共有の画像（public/og/<id>.png）の内容。HTML を組み立てるところまでを担当し、撮るのは scripts/og-pages.ts。
 * 左にページ名と説明、右にカードの図柄の 3 つの時点を縦に並べる。中央は全体を見せ、上下は画像の端へ向かって消す。
 * 光と線の色は、図柄に使われている色からページごとに選ぶ（pickHues）。
 * 図柄の色と線の太さは site.css の暗い配色と .ic の規則を読んで使うので、サイトの図柄と食い違わない
 */
import { createHash } from 'node:crypto';
import { ART, LOOP } from '../../src/data/card-art';
import type { Tool } from '../../src/data/tools';

export const W = 1200,
  H = 630;

/**
 * 画像の作り方のバージョン。HTML に出ない所（fit・色の選び方・撮り方・減色）を変えて画像が変わるときに 1 つ上げる。
 * HTML に出る所の変更は、ハッシュが変わるので上げなくてよい
 */
const VERSION = 1;

/** 色の名前。線の色と、背景の光の色（暗い地で濁らないよう、線より濃くする） */
const HUES = {
  red: { line: '#ff5a4f', glow: '#e8402f' },
  orange: { line: '#ff9a3c', glow: '#ff7a2a' },
  yellow: { line: '#f2c230', glow: '#eda21c' },
  green: { line: '#5fd06a', glow: '#2aa65a' },
  cyan: { line: '#52c4dd', glow: '#1f9fc4' },
  blue: { line: '#4f9bff', glow: '#2a6cf0' },
  violet: { line: '#a77bff', glow: '#7c4ff0' },
  pink: { line: '#ff7fc0', glow: '#d8488f' },
} as const;
export type Hue = keyof typeof HUES;
/** 主役の色と相手の色 */
export type Hues = [Hue, Hue];

/** 色相の範囲 [°]。赤は 0° をまたぐ */
const RANGE: [Hue, number, number][] = [
  ['red', 345, 13],
  ['orange', 13, 40],
  ['yellow', 40, 62],
  ['green', 62, 160],
  ['cyan', 160, 200],
  ['blue', 200, 235],
  ['violet', 235, 300],
  ['pink', 300, 345],
];

/** 画素の色の名前。灰色と暗い色は null */
export function hueOf(r: number, g: number, b: number): Hue | null {
  const max = Math.max(r, g, b),
    d = max - Math.min(r, g, b);
  if (max < 255 * 0.45 || d < max * 0.35) return null;
  const sector = max === r ? (((g - b) / d + 6) % 6) * 60 : max === g ? ((b - r) / d + 2) * 60 : ((r - g) / d + 4) * 60;
  const hit = RANGE.find(([, from, to]) => (from < to ? sector >= from && sector < to : sector >= from || sector < to));
  return hit ? hit[0] : null;
}

/**
 * 図柄に使うページが少ない順（2026-12-22 に全 112 ページで数えた）。黄と水色はほとんどの図柄にあり、広く使われている順に選ぶと
 * 3 分の 2 のページが同じ組になるので、この順で先に選ぶ。ページを足しても、ほかのページの色が変わらないよう固定する
 */
const RARE: Hue[] = ['pink', 'violet', 'green', 'blue', 'red', 'orange'];
/** 色が 1 つしかない図柄に添える色 */
const NEXT: Record<Hue, Hue> = {
  yellow: 'orange',
  cyan: 'blue',
  orange: 'yellow',
  red: 'orange',
  green: 'cyan',
  blue: 'violet',
  violet: 'pink',
  pink: 'violet',
};

/** 色ごとの画素の数から、主役の色と相手の色を選ぶ */
export function pickHues(count: ReadonlyMap<Hue, number>): Hues {
  const total = [...count.values()].reduce((a, b) => a + b, 0),
    /* 広く使われている順。share より狭い色は除く */
    over = (share: number): Hue[] =>
      [...count]
        .filter(([, n]) => n >= total * share)
        .sort((a, b) => b[1] - a[1])
        .map(([k]) => k);
  const seen = over(0.015),
    rare = RARE.find((k) => seen.includes(k));
  if (rare) return [rare, seen.find((k) => k !== rare) ?? NEXT[rare]];
  const [first, second] = over(0.035);
  if (!first) throw new Error('図柄に色がない');
  return [first, second ?? NEXT[first]];
}

/** 並べる時点（1 周に対する割合）の候補。先頭から順に、3 つとも違う絵になるものを使う */
const TIMES = [
  [0, 1 / 4, 1 / 2],
  [0, 1 / 3, 2 / 3],
  [0, 1 / 5, 2 / 5],
];

/** 図柄の 3 つの時点の SVG。同じページに並べるので、id を時点ごとに分ける */
export function artFrames(t: Tool): string[] {
  const sets = TIMES.map((at) => at.map((v) => ART[t.ic](LOOP[t.ic] * v))),
    frames = sets.find((f) => new Set(f).size === f.length) ?? sets[0];
  return frames.map((art, i) => {
    const body = art.replace(/id="([^"]+)"/g, `id="$1-${i}"`).replace(/url\(#([^)]+)\)/g, `url(#$1-${i})`);
    return `<svg class="ic" viewBox="0 0 120 48">${body}</svg>`;
  });
}

/** 共有の画像の線の太さの倍率 */
const SCALE = 2.65;
/**
 * 図柄に太さを直接書いた点（長さのない線だけのパス）を、線と同じ倍率で大きくする。
 * 線の太さは図柄の拡大に付いてこず、CSS の太さだけを artCss で直しているため
 */
export const scaleDots = (art: string, scale: number): string =>
  art.replace(
    /(<path class="[^"]*" d="(?:M[\d.-]+ [\d.-]+h\.01)+" style="[^"]*stroke-width:)([\d.]+)/g,
    (_, head, w) => head + Math.round(Number(w) * scale * 100) / 100,
  );

/**
 * site.css から、暗い配色の変数と図柄の規則を取り出す。scale は線の太さの倍率。
 * 変数は、図柄の規則と body（図柄と配置）が使うものだけにする。画像に関係のない色を変えても、画像が古くならないようにするため
 */
export function artCss(site: string, scale: number, body: string): string {
  const lines = site.replace(/\/\*[\s\S]*?\*\//g, '').split(/\r?\n/),
    from = lines.findIndex((l) => /^\s+--bg:#121517/.test(l)),
    to = lines.findIndex((l, i) => i > from && l.includes('}')),
    fixed = lines.filter((l) => /^\s+--vf-/.test(l)),
    rules = lines.filter((l) => /^\.ic[ {]/.test(l)).join('\n');
  if (from < 0 || to < 0 || !fixed.length || !rules) throw new Error('site.css から図柄の色を読めない');
  const vars = new Map(
    [...[...fixed, ...lines.slice(from, to)].join('\n').matchAll(/(--[\w-]+):([^;]+);/g)].map((m) => [m[1], m[2]]),
  );
  const used = new Set<string>(),
    add = (text: string): void => {
      for (const [, k] of text.matchAll(/var\((--[\w-]+)/g)) {
        const v = vars.get(k);
        if (v === undefined || used.has(k)) continue;
        used.add(k);
        add(v);
      }
    };
  add(rules + body);
  const px = (v: string): string => String(Math.round(Number(v) * scale * 100) / 100);
  return `:root{${[...vars]
    .filter(([k]) => used.has(k))
    .map(([k, v]) => `${k}:${v}`)
    .join(';')}}\n${rules
    .replace(/stroke-width:([\d.]+)/g, (_, v) => `stroke-width:${px(v)}`)
    .replace(/stroke-dasharray:([\d.]+) ([\d.]+)/g, (_, a, b) => `stroke-dasharray:${px(a)} ${px(b)}`)}`;
}

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** ブラウザの語の区切りが語の途中になるページ名の、折ってよい所。h1 の data-breaks に出す */
const BREAKS: Record<string, string[]> = {
  ノイズジェネレータ: ['ノイズ', 'ジェネレータ'],
  フォーカシングマスク: ['フォーカシング', 'マスク'],
};

/** ブラウザの折り返しが語の途中になる説明の、折ってよい所。ページ名ごとに並べ、つなぐと説明と同じになる。並べた所だけで折る */
const TEXT_BREAKS: Record<string, string[]> = {
  ダイオード: ['電流を', '一方向にだけ', '流す', 'しくみを', '確かめます'],
};

/** 説明の段落 */
function textHtml(t: Tool): string {
  const parts = TEXT_BREAKS[t.t];
  if (!parts) return `<p>${esc(t.d)}</p>`;
  if (parts.join('') !== t.d) throw new Error(`${t.t} の TEXT_BREAKS が説明と違う`);
  return `<p style="word-break:keep-all">${parts.map(esc).join('<wbr>')}</p>`;
}

/**
 * ページの中で動かす。ページ名を語の切れ目だけで折り、いちばん長い語が入るまで文字を縮める。
 * 書体を読めなかったときと、文字がはみ出したときは、その理由を返す（問題がなければ空）
 */
function fit(): string {
  const h = document.querySelector('h1') as HTMLElement,
    p = document.querySelector('p') as HTMLElement,
    box = document.querySelector('.text') as HTMLElement,
    brand = document.querySelector('.brand') as HTMLElement;
  const faces = [...document.fonts].map((f) => f.status);
  if (!faces.includes('loaded') || faces.includes('error')) return '書体を読めない';
  const name = h.textContent ?? '',
    words: string[] = [];
  const fixed = h.dataset.breaks?.split('|'),
    parts = fixed ?? [...new Intl.Segmenter('ja', { granularity: 'word' }).segment(name)].map((s) => s.segment);
  for (const w of parts) {
    /* 助詞・長音・中黒・空白は前の語に付ける */
    if (words.length && !fixed && /^[ぁ-ん・ー ]+$/.test(w)) words[words.length - 1] += w;
    else words.push(w);
  }
  h.replaceChildren(...words.flatMap((w, i) => (i ? [document.createElement('wbr'), w] : [w])));
  let size = Number.parseFloat(getComputedStyle(h).fontSize);
  while (h.scrollWidth > h.clientWidth && size > 40) h.style.fontSize = `${--size}px`;
  if (h.scrollWidth > h.clientWidth) return 'ページ名が横にはみ出す';
  if (h.getBoundingClientRect().top < brand.getBoundingClientRect().bottom + 12) return 'ページ名がサイト名に重なる';
  if (p.getBoundingClientRect().bottom > box.getBoundingClientRect().bottom + 1) return '説明が下にはみ出す';
  return '';
}

const LAYOUT = `*{box-sizing:border-box}body{margin:0}
.og{--screen:#080b10;--base:#0a0e13;--grid:color-mix(in oklab,#12171d 88%,var(--glow1));position:relative;width:${W}px;height:${H}px;overflow:hidden;color:#fff;font-family:"LINE Seed JP";
background:radial-gradient(780px 540px at 100% 0,color-mix(in oklab,var(--glow2) 52%,transparent),transparent 70%),radial-gradient(940px 660px at 62% 108%,color-mix(in oklab,var(--glow1) 66%,transparent),transparent 72%),linear-gradient(115deg,var(--base) 20%,color-mix(in oklab,var(--base) 80%,var(--glow1)))}
.text{position:absolute;z-index:1;left:52px;top:52px;bottom:52px;width:420px;display:flex;flex-direction:column}
.brand{display:flex;align-items:center;gap:14px;font-weight:700;font-size:25px;line-height:1;white-space:nowrap}
.brand svg{flex:none;width:44px;height:44px}
.brand small{display:block;margin-top:9px;font-weight:400;font-size:20px;color:rgb(255 255 255/.7)}
h1{margin:auto 0 0;font-weight:800;font-size:64px;line-height:1.25;word-break:keep-all;text-wrap:balance}
p{margin:18px 0 auto;padding-bottom:48px;font-weight:400;font-size:27px;line-height:1.65;color:#d3dbe0;word-break:auto-phrase;text-wrap:balance}
.frames{position:absolute;left:300px;right:0;top:0;bottom:0;mask-image:linear-gradient(transparent 1%,#000 29%,#000 71%,transparent 99%)}
.scr{position:absolute;left:204px;width:664px;height:270px;overflow:hidden;border:2px solid color-mix(in oklab,#20282f 70%,var(--line1));border-radius:16px;background:linear-gradient(var(--grid) 1px,transparent 1px) center/38px 38px,linear-gradient(90deg,var(--grid) 1px,transparent 1px) center/38px 38px,var(--screen)}
.scr:nth-child(1){top:180px;border:0;box-shadow:0 0 0 2px rgb(255 255 255/.12),0 18px 70px rgb(0 0 0/.55)}
.scr:nth-child(1)::after{content:"";position:absolute;inset:0;padding:3px;border-radius:16px;background:linear-gradient(100deg,var(--line1),var(--line2));mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0)}
.scr:nth-child(2){top:466px}.scr:nth-child(3){top:-106px}
.scr:nth-child(n+2) svg{opacity:.7}`;

const FONT = 'https://fonts.googleapis.com/css2?family=LINE+Seed+JP:wght@400;700;800&display=block';
const LOGO =
  '<svg viewBox="0 0 30 30"><rect x="1" y="1" width="28" height="28" rx="3" fill="none" stroke="#fff" stroke-width="1.5"/><path d="M5 20H10V9H16V20H22V9H25" fill="none" stroke="#f2c230" stroke-width="2" stroke-linejoin="round"/></svg>';

/** 1 ページぶんの HTML。window.fit() が文字を収め、はみ出しなどの問題を返す */
export function ogHtml(t: Tool, [a, b]: Hues, site: string): string {
  const breaks = BREAKS[t.t],
    frames = artFrames(t)
      .map((s) => `<div class="scr">${scaleDots(s, SCALE)}</div>`)
      .join('');
  const vars = `--line1:${HUES[a].line};--glow1:${HUES[a].glow};--line2:${HUES[b].line};--glow2:${HUES[b].glow}`;
  return `<!doctype html><!-- ${VERSION} --><html lang="ja"><meta charset="utf-8"><link rel="stylesheet" href="${FONT}">
<style>${artCss(site, SCALE, LAYOUT + frames)}\n${LAYOUT}</style>
<div class="og" style="${vars}"><div class="text"><div class="brand">${LOGO}<span>Tools + Simulators<small>nanase.cc / tools</small></span></div><h1${breaks ? ` data-breaks="${breaks.join('|')}"` : ''}>${esc(t.t)}</h1>${textHtml(t)}</div>
<div class="frames">${frames}</div></div></html>`;
}

/** 撮る前にページの中で動かす式 */
export const FIT = `(async () => { await document.fonts.ready; return (${fit})(); })()`;

/** 色を数えるための HTML。図柄の 3 つの時点を、1 つ 240×96 で横に並べる */
export function hueHtml(t: Tool, site: string): string {
  const frames = artFrames(t).join('');
  return `<!doctype html><meta charset="utf-8"><style>${artCss(site, 1, `var(--screen)${frames}`)}body{margin:0;display:flex;background:var(--screen)}.ic{width:240px;height:96px}</style>${frames}`;
}

const digest = (v: string | Uint8Array): string => createHash('sha256').update(v).digest('hex').slice(0, 16);

/** 作った画像の記録（scripts/og-pages.json）。hues は選んだ色、html と png は作ったときの HTML と画像のハッシュ */
export type OgRecord = Record<string, { hues: Hues; html: string; png: string }>;

export const recordOf = (hues: Hues, html: string, png: Uint8Array): OgRecord[string] => ({
  hues,
  html: digest(html),
  png: digest(png),
});

/** 画像が、今の図柄・ページ名・説明・見た目で作ったものか。png は画像の中身（なければ null） */
export function isFresh(t: Tool, r: OgRecord[string] | undefined, png: Uint8Array | null, site: string): boolean {
  return !!r && !!png && r.png === digest(png) && r.html === digest(ogHtml(t, r.hues, site));
}
