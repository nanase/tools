/**
 * 画像の破損のページのエントリポイント: サンプルかファイル → 3 形式に符号化（Worker）→
 * 同じ操作で壊して独自のデコーダで描く。ブラウザの表示は img で切り替える
 */

import { bindFileInput, loadImage } from '@lib/imgfmt/file';
import { loadStill, SAMPLE_H, SAMPLE_W } from '@lib/imgfmt/jpeg/sample';
import type { FilterMode } from '@lib/imgfmt/png/filter';
import {
  CHART_H,
  CHART_W,
  chart,
  ISLAND_H,
  ISLAND_W,
  island,
  PHOTO_H,
  PHOTO_W,
  photo,
  SCREEN_H,
  SCREEN_W,
  SODA_H,
  SODA_W,
  screen,
  soda,
} from '@lib/imgfmt/png/samples';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $ } from '@lib/ui/dom';
import { latestWorker } from '@lib/ui/latest-worker';
import { onThemeChange } from '@lib/ui/theme';
import { ENCODE_DEFAULTS, type EncodeOpts, type Fmt, type Source } from './codec';
import type { OpKind, Outcome, Place, Plan } from './model';
import { MAX_SIDE } from './params';
import { drawStrip } from './strip';
import { type Job, type Reply, type RunJob, Runner } from './worker';

initToolPage();

const cnt = (v: number): string => v.toLocaleString('en');
const hex6 = (v: number): string => v.toString(16).toUpperCase().padStart(6, '0');
const pct = (r: number): string => (r === 0 ? '0' : r < 0.01 ? '<1' : String(Math.round(r * 100)));
const MIME: Record<Fmt, string> = { png: 'image/png', jpeg: 'image/jpeg', gif: 'image/gif' };

/* ---------- サンプル画像 ---------- */
/** 透明・半透明の所を白に重ねる（読み込んだファイルと同じ）。JPEG と GIF は半透明を持てず、市松模様は読めなかった画素に使うため */
function onWhite(d: Uint8ClampedArray): Uint8ClampedArray {
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3] / 255;
    for (let c = 0; c < 3; c++) d[i + c] = 255 + (d[i + c] - 255) * a;
    d[i + 3] = 255;
  }
  return d;
}
const DRAW: Record<string, () => Source | Promise<Source>> = {
  photo: () => ({ w: PHOTO_W, h: PHOTO_H, rgba: photo() }),
  illust: () => ({ w: ISLAND_W, h: ISLAND_H, rgba: onWhite(island()) }),
  soda: () => ({ w: SODA_W, h: SODA_H, rgba: onWhite(soda()) }),
  screen: () => ({ w: SCREEN_W, h: SCREEN_H, rgba: screen() }),
  chart: () => ({ w: CHART_W, h: CHART_H, rgba: chart() }),
  /* 置いてある画像なので、選んだときに読み込む */
  jpeg: async () => ({ w: SAMPLE_W, h: SAMPLE_H, rgba: await loadStill('still') }),
};
const smpCache: Record<string, Source | undefined> = {};

/* ---------- 入力 ---------- */
let src: Source | null = null,
  imgId = 0,
  seed = 1,
  posV = 300,
  widthV = 0,
  heightV = 0;

const smp$ = new Choice($('#p-smp'), () => void setSample());
const place$ = new Choice<Place>($('#p-place'), () => {
  syncRows();
  request();
});
const op$ = new Choice<OpKind>($('#p-op'), () => {
  syncRows();
  request();
});
const n$ = new Choice($('#p-n'), () => request());
const view$ = new Choice($('#p-view'), () => request());
const level$ = new Choice($('#p-level'), () => request());
const filter$ = new Choice($('#p-filter'), () => request());
const dri$ = new Choice($('#p-dri'), () => request());
const il$ = new Choice($('#p-il'), () => request());

const range = $<HTMLInputElement>('#pos');
const browser = (): boolean => view$.value === '1';

function encOpts(): EncodeOpts {
  const f = filter$.value;
  return {
    ...ENCODE_DEFAULTS,
    level: Number(level$.value),
    filter: (f === 'adaptive' ? 'adaptive' : Number(f)) as FilterMode,
    dri: Number(dri$.value),
    interlace: il$.value === '1',
  };
}
function plan(): Plan {
  return {
    place: place$.value,
    op: op$.value,
    n: Number(n$.value),
    seed,
    pos: posV / 1000,
    width: widthV,
    height: heightV,
  };
}

/** つまみと選択肢を場所に合わせる */
function syncRows(): void {
  const p = place$.value,
    dim = p === 'width' || p === 'height';
  op$.setOff(dim);
  n$.setOff(dim || op$.value === 'cut');
  $<HTMLButtonElement>('#again').disabled = dim || op$.value === 'cut';
  const s = src;
  if (dim && s) {
    const whole = p === 'width' ? s.w : s.h;
    range.min = '1';
    range.max = String(whole * 2);
    range.value = String(p === 'width' ? widthV : heightV);
    $('#pos-l').textContent = p === 'width' ? '幅' : '高さ';
  } else {
    range.min = '0';
    range.max = '999';
    range.value = String(posV);
    $('#pos-l').textContent = '位置';
  }
  syncRange();
}
function syncRange(): void {
  const lo = Number(range.min),
    hi = Number(range.max),
    v = Number(range.value);
  range.style.setProperty('--p', String((v - lo) / (hi - lo)));
  const p = place$.value;
  $('#pos-v').textContent = p === 'width' || p === 'height' ? `${cnt(v)} px` : `${(v / 10).toFixed(1)} %`;
}
range.addEventListener('input', () => {
  const v = Number(range.value),
    p = place$.value;
  if (p === 'width') widthV = v;
  else if (p === 'height') heightV = v;
  else posV = v;
  syncRange();
  request();
});
$('#again').addEventListener('click', () => {
  seed++;
  request();
});

/* ---------- 計算（Web Worker） ---------- */
const local = new Runner();
let jobId = 0;
const lw = latestWorker<Reply | null>({
  spawn: () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
  onReply: (r) => done(r),
  onSpawn: () => {
    if (src) sendImg(src);
  },
  onFail: () => {
    if (src) local.setImage(imgId, src);
    request();
  },
});
function sendImg(s: Source): void {
  local.setImage(imgId, s);
  if (!lw.alive) return;
  const c = s.rgba.slice();
  lw.send({ kind: 'img', img: imgId, src: { w: s.w, h: s.h, rgba: c } } satisfies Job, [c.buffer]);
}
function request(): void {
  if (!src) return;
  lw.request(
    (): RunJob => ({ kind: 'run', id: ++jobId, img: imgId, enc: encOpts(), plan: plan(), bytes: browser() }),
    (j) => {
      const r = local.run(j);
      if (r) done(r);
      else if (lw.settle()) request();
    },
  );
}
function done(r: Reply | null): void {
  lw.release();
  if (r && r.img === imgId) draw(r);
  if (lw.settle()) request();
}
/* ---------- 描く ---------- */
/** 大きさが変わっても元と同じ縮尺で描き、表示領域に入らない分だけ縮める。表示領域の幅に対する幅 */
function fitWidth(dw: number, dh: number, W: number, H: number): string {
  return `${((dw * Math.min(1, W / dw, H / dh)) / W) * 100}%`;
}

const blobs: Partial<Record<Fmt, string>> = {};
function drawOne(o: Outcome, W: number, H: number): void {
  const f = o.fmt,
    d = o.d,
    box = $(`#fr-${f}`),
    cv = $<HTMLCanvasElement>(`#cv-${f}`),
    im = $<HTMLImageElement>(`#im-${f}`),
    no = $(`#no-${f}`);
  box.style.aspectRatio = `${W} / ${H}`;
  cv.width = Math.max(1, d.w);
  cv.height = Math.max(1, d.h);
  cv.style.width = fitWidth(d.w || W, d.h || H, W, H);
  if (d.w && d.h)
    (cv.getContext('2d') as CanvasRenderingContext2D).putImageData(
      new ImageData(d.rgba as Uint8ClampedArray<ArrayBuffer>, d.w, d.h),
      0,
      0,
    );
  const on = browser();
  cv.hidden = on;
  no.hidden = true;
  im.hidden = !on;
  if (on && o.bytes) {
    const old = blobs[f];
    if (old) URL.revokeObjectURL(old);
    const u = URL.createObjectURL(new Blob([o.bytes as Uint8Array<ArrayBuffer>], { type: MIME[f] }));
    blobs[f] = u;
    im.onload = () => {
      im.style.width = fitWidth(im.naturalWidth, im.naturalHeight, W, H);
    };
    im.onerror = () => {
      im.hidden = true;
      no.hidden = false;
    };
    im.src = u;
  }
  $(`#rd-${f}`).textContent = on ? '—' : `${pct(o.ratio)} %`;
  $(`#hit-${f}`).textContent = `${o.part} · 位置 ${hex6(o.hit)}`;
  const iss = $(`#iss-${f}`);
  iss.textContent = iss.title = d.issues.join(' · ');
  $(`#sh-${f}`).textContent = `${cnt(o.dataStart)} B`;
  $(`#sd-${f}`).textContent = `データ ${cnt(o.dataEnd - o.dataStart)} B`;
}
let shown: Outcome[] = [];
const drawStrips = (): void => {
  for (const o of shown) drawStrip($<HTMLCanvasElement>(`#st-${o.fmt}`), o);
};
function draw(r: Reply): void {
  for (const o of r.r) drawOne(o, r.w, r.h);
  shown = r.r;
  drawStrips();
}
onThemeChange(drawStrips);
/* 図の大きさは中身で変わらないので、通知の中で描き直してもよい */
new ResizeObserver(drawStrips).observe($('.ic-tri'));

/* ---------- 画像を変える ---------- */
function setSource(s: Source): void {
  src = s;
  imgId++;
  widthV = s.w + 8;
  heightV = Math.round(s.h * 0.75);
  sendImg(s);
  syncRows();
  request();
}
/** 表示しているサンプル画像。ファイルなら空、まだ何も表示していなければ null */
let shownSmp: string | null = null;
async function setSample(): Promise<void> {
  const id = smp$.value;
  let s = smpCache[id];
  if (!s) {
    try {
      s = await DRAW[id]();
    } catch {
      if (smp$.value !== id) return;
      /* 表示中の画像に選択を戻す（もう一度クリックすれば読み直せる）。まだ何も表示していなければ、描いて作るサンプル画像にする */
      smp$.set(shownSmp ?? 'photo');
      if (shownSmp === null) await setSample();
      $('#m-file').textContent = 'サンプル画像を読み込めませんでした。';
      return;
    }
    smpCache[id] = s;
  }
  /* 読み込む間に別のサンプル画像かファイルを選んでいたら、そちらを残す */
  if (smp$.value !== id) return;
  $('#fileBtn').setAttribute('aria-pressed', 'false');
  $('#m-file').textContent = '';
  shownSmp = id;
  setSource(s);
}
const fileBtn = $('#fileBtn');
bindFileInput(fileBtn, $<HTMLInputElement>('#fileIn'), [$('#ic-root')], (f) => {
  $('#m-file').textContent = '';
  loadImage(f, { maxSide: MAX_SIDE, bg: '#ffffff' })
    .then((im) => {
      fileBtn.setAttribute('aria-pressed', 'true');
      /* サンプル画像の選択を外す（どのサンプルを選んでも戻れるように） */
      smp$.set('');
      shownSmp = '';
      $('#m-file').textContent = `${f.name} · ${im.w}×${im.h}`;
      setSource({ w: im.w, h: im.h, rgba: im.rgba });
    })
    .catch(() => {
      $('#m-file').textContent = 'この画像は読めません。';
    });
});

void setSample();
