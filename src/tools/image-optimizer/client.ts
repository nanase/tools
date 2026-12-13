/**
 * 画像の最適化のページの入口: 画像（見本・貼り付け・ファイル）→ 候補の探索（Worker）→
 * 最良の候補の表示・計算結果・候補の図と表、保存とコピー
 */

import { bindFileInput, loadPixels, saveBytes } from '@lib/imgfmt/file';
import { drawSample, SAMPLE_H, SAMPLE_W } from '@lib/imgfmt/jpeg/sample';
import { fmt, minus, plain, ro } from '@lib/num/format';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, esc, writeHtml as html, writeText as txt } from '@lib/ui/dom';
import { ParamGroup } from '@lib/ui/param';
import { toast } from '@lib/ui/toast';
import { Toggle } from '@lib/ui/toggle';
import { canWebp } from './codecs';
import { composite, diffImage, type Rgb } from './metrics';
import { type Bg, type FormatSel, type Kind, LIMIT, MAX_PIXELS } from './params';
import {
  allowed,
  type Cand,
  extOf,
  fileTag,
  formatName,
  labelOf,
  mimeOf,
  type PickOpts,
  pick,
  psnrOf,
  type Spec,
} from './search';
import { type Out, runSearch, type Start } from './worker';

const ctx2d = (c: HTMLCanvasElement): CanvasRenderingContext2D => {
  const x = c.getContext('2d', { willReadFrequently: true });
  if (!x) throw new Error('canvas を使えません');
  return x;
};
const imageData = (d: Uint8ClampedArray, w: number, h: number) =>
  new ImageData(d as Uint8ClampedArray<ArrayBuffer>, w, h);
initToolPage();

/* ---------- 表記 ---------- */
/** 有効数字 s 桁（計算結果なので末尾の 0 を残す） */
const sig = (v: number, s = 3): string => plain(v, s, true);
const bytesH = (n: number): string => (n < 1000 ? `${Math.round(n)}<span class="u">B</span>` : ro(n, 'B'));
const bytesT = (n: number): string =>
  bytesH(n)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const dbH = (v: number): string => (Number.isFinite(v) ? `${sig(v)}<span class="u">dB</span>` : '∞');
const dbT = (v: number): string => (Number.isFinite(v) ? `${v.toFixed(1)} dB` : '∞');
const clock = (ms: number): string => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const BG_RGB: Record<Bg, Rgb> = { white: [255, 255, 255], black: [0, 0, 0] };
const MAX_MP = Math.floor(MAX_PIXELS / 1e4) / 100;

/* ---------- 状態 ---------- */
interface Img {
  id: number;
  w: number;
  h: number;
  rgba: Uint8ClampedArray;
  /** 保存するファイル名の元 */
  name: string;
  /** 比べる元の大きさ [バイト]（ファイルならその大きさ、見本なら無圧縮の RGB） */
  base: number;
  fromFile: boolean;
}
let img: Img | null = null,
  nextImg = 0;
/** 測った候補と、試して使えなかった組み合わせ（今の画像と背景色のもの） */
const cands = new Map<string, Cand>(),
  missed = new Set<string>();
/** 元の画像を背景色で塗ったもの（差と PSNR の基準） */
let orgComp: Uint8ClampedArray | null = null;
/** 選んだ候補と、ブラウザで戻した画素 */
let best: Cand | null = null,
  under = false,
  shown: { cand: Cand; rgba: Uint8ClampedArray; comp: Uint8ClampedArray } | null = null;
let webpOk = false,
  ready = false;

const fmt$ = new Choice<FormatSel>($('#p-fmt'), () => restart());
const quant$ = new Choice($('#p-quant'), () => restart());
const bg$ = new Choice<Bg>($('#p-bg'), () => {
  resetCands();
  restart();
});
const kind$ = new Choice<Kind>($('#p-kind'), () => restart());
const view$ = new Choice($('#p-view'), () => {
  drawMain();
  drawZoom();
});
const zoom$ = new Choice($('#p-zoom'), () => {
  drawZoom();
  drawOverlay();
});
const gain$ = new Choice($('#p-gain'), () => {
  if (view$.value === 'diff') {
    drawMain();
    drawZoom();
  }
});
const G = new ParamGroup<'lim'>([LIMIT], (_v, k) => {
  if (k) restart();
});
const opts = (): PickOpts => ({
  formats: fmt$.value,
  quant: quant$.value === 'on',
  limit: G.get('lim'),
  kind: kind$.value,
});
const bgRgb = (): Rgb => BG_RGB[bg$.value] ?? BG_RGB.white;

/* ---------- 探索 ---------- */
const run$ = new Toggle($('#runBtn'), { onChange: (on) => (on ? restart() : stop()) });
let worker: Worker | null = null,
  runId = 0,
  running = false,
  localStop = false,
  progress: [number, number] = [0, 0],
  t0 = 0,
  elapsed = 0,
  timer: ReturnType<typeof setInterval> | undefined;

function startMsg(i: Img): Start {
  return {
    kind: 'start',
    run: runId,
    w: i.w,
    h: i.h,
    rgba: i.rgba.slice(),
    bg: bgRgb(),
    opts: opts(),
    webp: webpOk,
    known: [...cands.values()].map(({ bytes: _b, ...m }) => m),
    missed: [...missed],
  };
}
function killWorker(): void {
  if (!worker) return;
  worker.onmessage = null;
  worker.onerror = null;
  worker.terminate();
  worker = null;
}
/** Worker を使えないときは、メインスレッドで候補ごとに描画を挟みながら探す */
function runLocal(i: Img): void {
  killWorker();
  localStop = false;
  const id = runId;
  void runSearch(
    startMsg(i),
    (o) => onOut(o),
    () => localStop || id !== runId,
    () => new Promise((r) => setTimeout(r, 16)),
  );
}
/** 今の画像と設定で探し直す（測った候補は使い回す） */
function restart(): void {
  if (!ready || !img) return;
  const i = img;
  runId++;
  localStop = true;
  killWorker();
  running = true;
  run$.set(true);
  progress = [0, 0];
  t0 = performance.now();
  elapsed = 0;
  clearInterval(timer);
  timer = setInterval(showStatus, 1000);
  repick();
  showStatus();
  try {
    const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<Out>) => onOut(e.data);
    w.onerror = (e) => {
      e.preventDefault();
      if (worker === w) runLocal(i);
    };
    worker = w;
    const m = startMsg(i);
    w.postMessage(m, [m.rgba.buffer]);
  } catch {
    runLocal(i);
  }
}
function finish(): void {
  running = false;
  localStop = true;
  killWorker();
  run$.set(false);
  elapsed = performance.now() - t0;
  clearInterval(timer);
  showStatus();
}
function stop(): void {
  if (running) finish();
}
function onOut(o: Out): void {
  if (o.run !== runId) return;
  switch (o.kind) {
    case 'cand':
      cands.set(o.cand.key, o.cand);
      schedule();
      break;
    case 'miss':
      missed.add(o.key);
      break;
    case 'prog':
      progress = [o.done, o.total];
      showStatus();
      break;
    case 'end':
      finish();
      schedule();
      break;
    case 'err':
      finish();
      toast('探索の途中で失敗しました');
      break;
  }
}
function showStatus(): void {
  const [d, t] = progress,
    ms = running ? performance.now() - t0 : elapsed,
    done = !running && d >= t && t > 0,
    st = running
      ? t
        ? `探索中 <b>${d} / ${t}</b>`
        : '探索中'
      : done
        ? `完了 <b>${d} / ${t}</b>`
        : `停止 <b>${d} / ${t}</b>`;
  html('#c-st', st);
  /* ファイルの大きさの横: 探索中は回る輪、終えたらチェックの印、止めたら印なし */
  $('#o-ic').className = `io-ic${running ? ' run' : done ? ' done' : ''}`;
  html('#o-stt', img ? st : '');
  txt('#c-time', clock(ms));
  html('#c-best', best ? `最良 <b>${formatName(best.spec)} ${esc(labelOf(best.spec).split(' · ')[0])}</b>` : '');
}
function resetCands(): void {
  cands.clear();
  missed.clear();
  best = null;
  shown = null;
  orgComp = img ? composite(img.rgba, bgRgb()) : null;
}

/* 候補が届くたびに描き直すと重いので、1 フレームにまとめる */
let raf = 0;
function schedule(): void {
  if (!raf)
    raf = requestAnimationFrame(() => {
      raf = 0;
      repick();
    });
}
/** 最良の候補を選び直し、表と図を描く */
function repick(): void {
  const o = opts(),
    r = pick(cands.values(), o);
  under = r.under;
  if (r.best !== best) {
    best = r.best;
    void showBest();
  }
  showResults();
  showStatus();
  drawPlot();
  drawTable();
}

/* ---------- 選んだ候補をブラウザで戻す ---------- */
let decodeId = 0;
async function decodeBlob(bytes: Uint8Array, type: string): Promise<Uint8ClampedArray> {
  const bmp = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>], { type }), {
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
  });
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  const x = ctx2d(c);
  x.drawImage(bmp, 0, 0);
  bmp.close();
  return x.getImageData(0, 0, c.width, c.height).data;
}
async function showBest(): Promise<void> {
  const c = best,
    i = img,
    id = ++decodeId;
  if (!c || !i) {
    shown = null;
    drawMain();
    drawZoom();
    return;
  }
  let rgba: Uint8ClampedArray;
  try {
    rgba = c.spec.f === 'png' ? i.rgba : await decodeBlob(c.bytes, mimeOf(c.spec));
  } catch {
    return;
  }
  if (id !== decodeId || img !== i) return;
  shown = { cand: c, rgba, comp: composite(rgba, bgRgb()) };
  drawMain();
  drawZoom();
}

/* ---------- 計算結果 ---------- */
function showResults(): void {
  const c = best,
    i = img;
  for (const b of ['#saveBtn', '#moreBtn']) $<HTMLButtonElement>(b).disabled = !c;
  if (!c) closeMenu(false);
  if (!c || !i) {
    for (const k of ['o-size', 'o-fmt', 'o-prgb', 'o-py', 'o-bpp', 'o-max', 'o-diff']) txt(`#${k}`, '—');
    txt('#o-sizes', '');
    txt('#o-fmts', '');
    txt('#o-warn', '');
    return;
  }
  html('#o-size', bytesH(c.size));
  txt(
    '#o-sizes',
    `${i.fromFile ? '元のファイル' : '無圧縮'} ${bytesT(i.base)} の ${((c.size / i.base) * 100).toFixed(1)} %`,
  );
  txt('#o-fmt', formatName(c.spec));
  txt('#o-fmts', labelOf(c.spec));
  html('#o-prgb', dbH(c.psnrRgb));
  html('#o-py', dbH(c.psnrY));
  html('#o-bpp', `${sig((c.size * 8) / (i.w * i.h))}<span class="u">bit</span>`);
  txt('#o-max', String(c.maxErr));
  const d = c.size - i.base;
  html('#o-diff', `${d > 0 ? '+' : d < 0 ? '−' : ''}${bytesH(Math.abs(d))}`);
  txt('#o-warn', under ? '下限に届く候補がないため、PSNR が最も高い候補を選んでいます。' : '');
}

/* ---------- 候補の図と表 ---------- */
const SHAPE = {
  JPEG: (x: number, y: number, r: number, cls = '') => `<circle class="p-jpeg${cls}" cx="${x}" cy="${y}" r="${r}"/>`,
  PNG: (x: number, y: number, r: number, cls = '') =>
    `<rect class="p-png${cls}" x="${x - r}" y="${y - r}" width="${2 * r}" height="${2 * r}"/>`,
  WebP: (x: number, y: number, r: number, cls = '') =>
    `<path class="p-webp${cls}" d="M${x} ${y - r * 1.25}L${x + r * 1.2} ${y + r * 0.85}L${x - r * 1.2} ${y + r * 0.85}Z"/>`,
} as const;
type FmtName = keyof typeof SHAPE;
const icon = (s: Spec): string =>
  `<svg viewBox="-6 -6 12 12" aria-hidden="true">${SHAPE[formatName(s) as FmtName](0, 0, 4.4)}</svg>`;
const r1 = (v: number): number => Math.round(v * 10) / 10;
/** 1・2・5 の刻み */
function ticks125(lo: number, hi: number): number[] {
  const out: number[] = [];
  for (let e = Math.floor(Math.log10(lo)); 10 ** e <= hi; e++)
    for (const m of [1, 2, 5]) {
      const v = m * 10 ** e;
      if (v >= lo && v <= hi) out.push(v);
    }
  return out;
}
function drawPlot(): void {
  const W = 640,
    H = 280,
    L = 48,
    R = 16,
    T = 30,
    B = 34;
  const o = opts(),
    list = [...cands.values()].filter((c) => allowed(c.spec, o));
  let g = '';
  if (!list.length) {
    html(
      '#plot',
      `<path class="ax" d="M${L} ${T - 4}V${H - B}H${W - R}"/><text class="none" x="${(L + W - R) / 2}" y="${H / 2}" text-anchor="middle">候補はまだありません</text>`,
    );
    return;
  }
  const sizes = list.map((c) => c.size),
    xlo = Math.log10(Math.min(...sizes) / 1.3),
    xhi = Math.log10(Math.max(...sizes) * 1.3),
    X = (s: number) => r1(L + ((Math.log10(s) - xlo) / (xhi - xlo || 1)) * (W - L - R));
  const fin = list.map((c) => psnrOf(c, o.kind)).filter(Number.isFinite),
    ylo = Math.floor(Math.min(o.limit - 4, ...fin) - 0.5),
    yhi = Math.ceil(Math.max(o.limit + 4, ...fin) + 0.5),
    yTop = T + 26,
    Y = (p: number) => r1(p === Infinity ? T + 6 : yTop + ((yhi - p) / (yhi - ylo || 1)) * (H - B - yTop)),
    step = [1, 2, 5, 10, 20].find((s) => (yhi - ylo) / s <= 8) ?? 20;
  g += `<rect class="fail" x="${L}" y="${Y(o.limit)}" width="${W - L - R}" height="${r1(H - B - Y(o.limit))}"/>`;
  for (let p = Math.ceil(ylo / step) * step; p <= yhi; p += step)
    g += `<line class="gd" x1="${L}" x2="${W - R}" y1="${Y(p)}" y2="${Y(p)}"/><text x="${L - 8}" y="${Y(p) + 4}" text-anchor="end">${p}</text>`;
  g += `<line class="gd" x1="${L}" x2="${W - R}" y1="${Y(Infinity)}" y2="${Y(Infinity)}"/><text x="${L - 8}" y="${Y(Infinity) + 4}" text-anchor="end">∞</text>`;
  for (const v of ticks125(10 ** xlo, 10 ** xhi))
    g += `<line class="gd" x1="${X(v)}" x2="${X(v)}" y1="${T}" y2="${H - B}"/><text x="${X(v)}" y="${H - B + 16}" text-anchor="middle">${fmt(v, 'B', 3)}</text>`;
  g += `<path class="ax" d="M${L} ${T - 4}V${H - B}H${W - R}"/>`;
  g += `<text x="${W - R}" y="${H - 2}" text-anchor="end">大きさ</text><text x="${L - 8}" y="${T - 14}" text-anchor="end">PSNR dB</text>`;
  g += `<line class="lim" x1="${L}" x2="${W - R}" y1="${Y(o.limit)}" y2="${Y(o.limit)}"/><text class="limt" x="${W - R - 4}" y="${Y(o.limit) - 6}" text-anchor="end">下限 ${o.limit} dB</text>`;
  for (const c of list) {
    const p = psnrOf(c, o.kind);
    g += SHAPE[formatName(c.spec) as FmtName](X(c.size), Y(p), 5, p < o.limit ? ' bad' : '');
  }
  if (best) g += `<circle class="best" cx="${X(best.size)}" cy="${Y(psnrOf(best, o.kind))}" r="10"/>`;
  html('#plot', g);
}
function drawTable(): void {
  const o = opts(),
    rows = [...cands.values()].filter((c) => allowed(c.spec, o)).sort((a, b) => a.size - b.size);
  html(
    '#cand tbody',
    rows
      .map((c) => {
        const p = psnrOf(c, o.kind),
          cls = c === best ? 'best' : p < o.limit ? 'bad' : '';
        return `<tr${cls ? ` class="${cls}"` : ''}><td><span class="fm">${icon(c.spec)}${formatName(c.spec)}</span></td><td>${esc(labelOf(c.spec))}</td><td class="n">${bytesT(c.size)}</td><td class="n">${minus(dbT(p))}</td></tr>`;
      })
      .join(''),
  );
}

/* ---------- 画像 ---------- */
const cv = $<HTMLCanvasElement>('#cv-img'),
  cx = ctx2d(cv),
  iv = $('#iv');
/** 拡大する所の中心 [画素] */
let zc: [number, number] = [0, 0];
let memo: { key: string; d: Uint8ClampedArray } | null = null;
function layer(kind: string): Uint8ClampedArray | null {
  if (!img) return null;
  if (kind === 'org' || !shown) return img.rgba;
  if (kind === 'opt') return shown.rgba;
  const key = `${shown.cand.key}:${gain$.value}:${bg$.value}`;
  if (memo?.key === key) return memo.d;
  const d = diffImage(orgComp ?? composite(img.rgba, bgRgb()), shown.comp, Number(gain$.value));
  memo = { key, d };
  return d;
}
function drawMain(): void {
  const d = layer(view$.value);
  if (!d || !img) return;
  if (cv.width !== img.w || cv.height !== img.h) {
    cv.width = img.w;
    cv.height = img.h;
  }
  cx.putImageData(imageData(d, img.w, img.h), 0, 0);
  const v = view$.value;
  html(
    '#iv-lg',
    v === 'diff'
      ? `DIFF <b>×${gain$.value}</b>（灰色が 0）`
      : v === 'org' || !shown
        ? '元の画像'
        : `${formatName(shown.cand.spec)} <b>${esc(labelOf(shown.cand.spec).split(' · ')[0])}</b>`,
  );
}
function fitView(): void {
  if (!img) return;
  iv.style.setProperty('--ar', String(img.w / img.h));
  iv.classList.toggle('smooth', cv.clientWidth > 0 && cv.clientWidth < img.w);
}
new ResizeObserver(fitView).observe(iv);

function zoomOrigin(): [number, number] {
  const S = Number(zoom$.value),
    w = img?.w ?? 0,
    h = img?.h ?? 0;
  return [
    Math.max(0, Math.min(Math.max(0, w - S), Math.round(zc[0] - S / 2))),
    Math.max(0, Math.min(Math.max(0, h - S), Math.round(zc[1] - S / 2))),
  ];
}
const rectAttr = (el: Element, r: readonly number[]) => {
  el.setAttribute('x', String(r[0]));
  el.setAttribute('y', String(r[1]));
  el.setAttribute('width', String(r[2]));
  el.setAttribute('height', String(r[3]));
};
function drawOverlay(): void {
  if (!img) return;
  $('#ov-img').setAttribute('viewBox', `0 0 ${img.w} ${img.h}`);
  const S = Number(zoom$.value),
    [x0, y0] = zoomOrigin();
  rectAttr($('#ov-zo'), [x0, y0, S, S]);
  rectAttr($('#ov-zi'), [x0, y0, S, S]);
}
function crop(d: Uint8ClampedArray, x0: number, y0: number, S: number): ImageData {
  const o = new ImageData(S, S);
  if (!img) return o;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const sx = x0 + x,
        sy = y0 + y;
      if (sx >= img.w || sy >= img.h) continue;
      const i = (sy * img.w + sx) * 4,
        j = (y * S + x) * 4;
      o.data[j] = d[i];
      o.data[j + 1] = d[i + 1];
      o.data[j + 2] = d[i + 2];
      o.data[j + 3] = d[i + 3];
    }
  return o;
}
function drawZoom(): void {
  if (!img) return;
  const S = Number(zoom$.value),
    [x0, y0] = zoomOrigin(),
    right = view$.value === 'diff' ? 'diff' : 'opt';
  txt('#zc1', right === 'diff' ? `差 ×${gain$.value}` : '最適化後');
  [img.rgba, layer(right)].forEach((d, i) => {
    const c = $<HTMLCanvasElement>(`#cv-z${i}`);
    c.width = S;
    c.height = S;
    if (d) ctx2d(c).putImageData(crop(d, x0, y0, S), 0, 0);
  });
}
function pointAt(e: PointerEvent, el: HTMLElement, sx: number, sy: number, ox: number, oy: number): void {
  const r = el.getBoundingClientRect();
  zc = [ox + ((e.clientX - r.left) / r.width) * sx, oy + ((e.clientY - r.top) / r.height) * sy];
  drawOverlay();
  drawZoom();
}
iv.addEventListener('pointerdown', (e) => {
  if (img) pointAt(e, iv, img.w, img.h, 0, 0);
});
for (const z of document.querySelectorAll<HTMLElement>('.zw'))
  z.addEventListener('pointerdown', (e) => {
    const S = Number(zoom$.value),
      [x0, y0] = zoomOrigin();
    pointAt(e, z, S, S, x0, y0);
  });
iv.addEventListener('keydown', (e) => {
  if (!img) return;
  const d = Number(zoom$.value) / 4,
    m: Record<string, [number, number]> = {
      ArrowLeft: [-d, 0],
      ArrowRight: [d, 0],
      ArrowUp: [0, -d],
      ArrowDown: [0, d],
    },
    v = m[e.key];
  if (!v) return;
  e.preventDefault();
  zc = [Math.max(0, Math.min(img.w, zc[0] + v[0])), Math.max(0, Math.min(img.h, zc[1] + v[1]))];
  drawOverlay();
  drawZoom();
});

/* ---------- 画像を読み込む ---------- */
function setImage(i: Img): void {
  img = i;
  memo = null;
  resetCands();
  zc = [i.w / 2, i.h / 2];
  txt('#iv-sz', `${i.w}×${i.h}`);
  fitView();
  drawMain();
  drawOverlay();
  drawZoom();
  restart();
}
function sampleImage(): Img {
  const c = document.createElement('canvas');
  c.width = SAMPLE_W;
  c.height = SAMPLE_H;
  const x = ctx2d(c);
  drawSample(x);
  return {
    id: ++nextImg,
    w: SAMPLE_W,
    h: SAMPLE_H,
    rgba: x.getImageData(0, 0, SAMPLE_W, SAMPLE_H).data,
    name: 'sample',
    base: SAMPLE_W * SAMPLE_H * 3,
    fromFile: false,
  };
}
const msg = (text: string, kind = ''): void => {
  const m = $('#m-file');
  m.className = kind ? `msg ${kind}` : 'msg';
  m.textContent = text;
};
async function loadBlob(f: File): Promise<void> {
  msg('読み込み中…');
  try {
    const r = await loadPixels(f, { maxSide: Number.POSITIVE_INFINITY });
    if (r.w * r.h > MAX_PIXELS) {
      msg(`${f.name} は ${r.w}×${r.h} 画素で大きすぎます。${MAX_MP} M 画素までの画像にしてください。`, 'er');
      return;
    }
    msg(`${f.name} · ${r.w}×${r.h} · ${bytesT(f.size)}`);
    setImage({ id: ++nextImg, w: r.w, h: r.h, rgba: r.rgba, name: r.name, base: f.size, fromFile: true });
  } catch {
    msg(`${f.name} を画像として読めませんでした`, 'er');
  }
}
const pastedName = (type: string): string => `貼り付けた画像.${type.split('/')[1]?.replace('jpeg', 'jpg') || 'png'}`;
/* 貼り付け: ページのどこでも Ctrl+V（⌘V）を受ける。文字の入力欄の中は除く */
document.addEventListener('paste', (e) => {
  const t = e.target as HTMLElement | null;
  if (t?.closest('input, textarea, [contenteditable="true"]')) return;
  const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/'));
  if (!f) return;
  e.preventDefault();
  void loadBlob(f.name && f.name !== 'image.png' ? f : new File([f], pastedName(f.type), { type: f.type }));
});
$('#pasteBtn').addEventListener('click', async () => {
  try {
    for (const it of await navigator.clipboard.read()) {
      const type = it.types.find((x) => x.startsWith('image/'));
      if (type) {
        const b = await it.getType(type);
        await loadBlob(new File([b], pastedName(type), { type }));
        return;
      }
    }
    msg('クリップボードに画像がありません。', 'er');
  } catch {
    msg('Ctrl+V（Mac は ⌘V）で貼り付けてください。');
  }
});
const fin = $<HTMLInputElement>('#fileIn');
bindFileInput($('#fileBtn'), fin, [$('.a-in'), $('.a-img')], (f) => void loadBlob(f));

/* ---------- 保存とコピー ---------- */
/* ---------- 保存の分割ボタンのメニュー ---------- */
const moreBtn = $<HTMLButtonElement>('#moreBtn'),
  menu = $('#io-menu'),
  items = (): HTMLButtonElement[] => [...menu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
function openMenu(): void {
  menu.hidden = false;
  moreBtn.setAttribute('aria-expanded', 'true');
  items()[0]?.focus();
}
/** メニューを閉じる。focus なら ▾ へ戻す */
function closeMenu(focus = true): void {
  if (menu.hidden) return;
  menu.hidden = true;
  moreBtn.setAttribute('aria-expanded', 'false');
  if (focus) moreBtn.focus();
}
moreBtn.addEventListener('click', () => (menu.hidden ? openMenu() : closeMenu()));
moreBtn.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' && menu.hidden && !moreBtn.disabled) {
    e.preventDefault();
    openMenu();
  }
});
menu.addEventListener('keydown', (e) => {
  const list = items(),
    i = list.indexOf(document.activeElement as HTMLButtonElement);
  if (e.key === 'Escape') {
    e.preventDefault();
    closeMenu();
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    list[(i + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length]?.focus();
  } else if (e.key === 'Home' || e.key === 'End') {
    e.preventDefault();
    list[e.key === 'Home' ? 0 : list.length - 1]?.focus();
  } else if (e.key === 'Tab') closeMenu(false);
});
/* 項目を押したら閉じる。メニューの外を押しても閉じる */
menu.addEventListener('click', (e) => {
  if ((e.target as Element).closest('[role="menuitem"]')) closeMenu();
});
document.addEventListener('pointerdown', (e) => {
  if (!menu.hidden && !(e.target as Element).closest('.io-split')) closeMenu(false);
});

$('#saveBtn').addEventListener('click', () => {
  if (best && img) saveBytes(best.bytes, mimeOf(best.spec), `${img.name}-${fileTag(best.spec)}.${extOf(best.spec)}`);
});
function base64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
$('#uriBtn').addEventListener('click', () => {
  if (!best) return;
  const uri = `data:${mimeOf(best.spec)};base64,${base64(best.bytes)}`;
  navigator.clipboard.writeText(uri).then(
    () => toast(`データ URI をコピーしました（${bytesT(uri.length)}）`),
    () => toast('コピーできませんでした'),
  );
});
/** 選んだ候補の画素を PNG にする（PNG の候補はそのまま） */
function pngBlob(): Promise<Blob> {
  const s = shown;
  if (!s || !img) return Promise.reject(new Error('画像がありません'));
  if (s.cand.spec.f !== 'jpeg' && s.cand.spec.f !== 'webp')
    return Promise.resolve(new Blob([s.cand.bytes as Uint8Array<ArrayBuffer>], { type: 'image/png' }));
  const c = document.createElement('canvas');
  c.width = img.w;
  c.height = img.h;
  ctx2d(c).putImageData(imageData(s.rgba, img.w, img.h), 0, 0);
  return new Promise((ok, ng) => c.toBlob((b) => (b ? ok(b) : ng(new Error('PNG にできません'))), 'image/png'));
}
$('#copyBtn').addEventListener('click', () => {
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
    toast('このブラウザは画像をコピーできません');
    return;
  }
  navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob() })]).then(
    () => toast('画像をコピーしました（PNG の画素として渡ります）'),
    () => toast('画像をコピーできませんでした'),
  );
});

/* ---------- 始める ---------- */
setImage(sampleImage());
void canWebp().then((ok) => {
  webpOk = ok;
  if (!ok) {
    fmt$.disable('webp');
    if (fmt$.value === 'webp') fmt$.set('auto');
  }
  ready = true;
  restart();
});
