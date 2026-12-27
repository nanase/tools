/**
 * 画像の拡大縮小のページのエントリポイント。単独は結果の画像と拡大鏡、比較は同じ範囲を手法ごとに並べ、一覧は手法 × 画像の表にする。
 * 画面の 1 画素に出力の 1 画素が対応するよう、キャンバスは端末の画素の大きさで描く
 */

import { pixelRatio, resizeCanvas } from '@lib/gfx/canvas';
import { bindFileInput, loadPixels } from '@lib/imgfmt/file';
import { clamp } from '@lib/num/clamp';
import { perfNow } from '@lib/num/clock';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$, esc } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { store, stored } from '@lib/ui/store';
import { storedNumber, storedString } from '@lib/ui/stored';
import { cssVars, onThemeChange } from '@lib/ui/theme';
import { plotKernel } from './kernel-plot';
import { mountMech } from './mech';
import {
  type Img,
  METHODS,
  type Method,
  methodOf,
  metric,
  mkImg,
  outSize,
  type Px,
  resample,
  type Win,
} from './resample';
import { type Center, SAMPLES, type Sample } from './samples';

initToolPage();

const BASE = import.meta.env.BASE_URL;
const MIN_S = 1 / 8;
const MAX_S = 8;
/** 拡大鏡の 1 辺の出力の画素数 */
const LENS = 30;
/** ファイルの長辺の上限 */
const FILE_MAX = 1024;
/** 比較に並べる上限 */
const CMP_MAX = 9;
/** 倍率の再生の速さ [オクターブ/秒] */
const SWEEP = 0.55;
const SNAP = 0.09;

type Mode = 'one' | 'cmp' | 'list';

const dpr = (): number => pixelRatio(Infinity);
const cssv = (n: string): string => cssVars()(n);
/** 分数は 1/n、それ以外は末尾の 0 を落とす */
const scaleText = (s: number): string =>
  s < 1 && Math.abs(1 / s - Math.round(1 / s)) < 1e-3 ? `1/${Math.round(1 / s)}` : `${+s.toFixed(s < 1 ? 3 : 2)}`;
const psnrText = (v: number | null): string => (v === null ? '–' : v === Infinity ? '∞' : v.toFixed(1));

/* ---------- 画像 ---------- */
interface Entry extends Omit<Sample, 'c'> {
  c?: Center;
  img?: Img;
  cv?: HTMLCanvasElement;
  loading?: boolean;
  failed?: boolean;
}
const images: Entry[] = SAMPLES.map((s) => ({ ...s }));
/** 画像ファイルのサンプル画像を読み終える前の代わり。大きさはサンプル画像と同じにして、操作と大きさの表示を先に使えるようにする */
const BLANK = mkImg(768, 512, new Uint8ClampedArray(768 * 512 * 4));
const entry = (id: string): Entry => images.find((e) => e.id === id) ?? images[0];
/** 画像ファイルのサンプル画像は、選んだときに読む */
function load(e: Entry): void {
  if (!e.file || e.img || e.loading) return;
  e.loading = true;
  e.failed = false;
  const el = new Image();
  el.onload = () => {
    const cv = document.createElement('canvas');
    cv.width = el.width;
    cv.height = el.height;
    const c = cv.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
    c.drawImage(el, 0, 0);
    e.img = mkImg(el.width, el.height, c.getImageData(0, 0, el.width, el.height).data);
    e.loading = false;
    schedule();
  };
  el.onerror = () => {
    e.loading = false;
    e.failed = true;
    if (S.img === e.id) $('#rz-msg').textContent = 'この画像を読み込めませんでした。';
    schedule();
  };
  el.src = `${BASE}image-resize/${e.file}.webp`;
}
function imgOf(id: string): Img {
  const e = entry(id);
  if (!e.img && e.gen) e.img = e.gen();
  return e.img ?? BLANK;
}
const ready = (id: string): boolean => {
  const e = entry(id);
  return !!(e.img || e.gen);
};
/** まだ描けない画像で、PSNR の位置に出す文言 */
const waitText = (id: string): string => {
  const e = entry(id);
  return e.loading ? '読み込み中…' : e.failed ? '読み込み失敗' : '';
};
/** 初めの中心と拡大鏡の位置。ファイルから開いた画像は真ん中 */
const centerOf = (id: string): Center => {
  const { c, img } = entry(id);
  return c ?? (img ? [img.w / 2, img.h / 2, img.w / 2, img.h / 2] : [0, 0, 0, 0]);
};
function srcCanvas(id: string): HTMLCanvasElement {
  const e = entry(id),
    img = imgOf(id);
  if (e.cv) return e.cv;
  const k = document.createElement('canvas');
  k.width = img.w;
  k.height = img.h;
  (k.getContext('2d') as CanvasRenderingContext2D).putImageData(new ImageData(img.d, img.w, img.h), 0, 0);
  if (e.img) e.cv = k;
  return k;
}

/* ---------- 状態 ---------- */
const savedS = storedNumber('rz-s'),
  savedM = storedString('rz-m'),
  savedC = stored('rz-c'),
  savedI = storedString('rz-i');
const S = {
  mode: 'one' as Mode,
  img: savedI !== undefined && SAMPLES.some((x) => x.id === savedI) ? savedI : 'scene',
  m: savedM !== undefined && METHODS.some((x) => x.id === savedM) ? savedM : 'lanczos3',
  s: savedS !== undefined && savedS >= MIN_S && savedS <= MAX_S ? savedS : 4,
  zoom: 1,
  aa: true,
  lin: false,
  cmp:
    Array.isArray(savedC) && savedC.length
      ? (savedC as string[]).filter((id) => METHODS.some((x) => x.id === id)).slice(0, CMP_MAX)
      : ['nearest', 'box', 'bilinear', 'bspline', 'mitchell', 'catrom', 'lanczos2', 'lanczos3', 'scale2x'],
  cx: 0,
  cy: 0,
  lx: 0,
  ly: 0,
  playing: false,
};
function resetCenter(): void {
  [S.cx, S.cy, S.lx, S.ly] = centerOf(S.img);
}
resetCenter();
const opt = (): { aa: boolean; lin: boolean } => ({ aa: S.aa, lin: S.lin });
/** 正解との PSNR。画像を読み終えるまでは出さない */
const psnr = (id: string, m: Method): number | null => (ready(id) ? metric(id, imgOf(id), S.s, m, opt()) : null);

/* ---------- 描画の部品 ---------- */
function sizeCv(cv: HTMLCanvasElement): [number, number] {
  const r = cv.getBoundingClientRect();
  resizeCanvas(cv, r.width, r.height, dpr(), 1);
  return [cv.width, cv.height];
}
const ctx = (cv: HTMLCanvasElement): CanvasRenderingContext2D => cv.getContext('2d') as CanvasRenderingContext2D;
const tmp = document.createElement('canvas'),
  tmpC = tmp.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
/** 大きいまま使い回すと描くたびの転送が重いので、必要な大きさだけ用意する */
function blit(c: CanvasRenderingContext2D, rgba: Px, w: number, h: number, dx: number, dy: number, z: number): void {
  if (!w || !h) return;
  if (tmp.width !== w || tmp.height !== h) {
    tmp.width = w;
    tmp.height = h;
  }
  tmpC.putImageData(new ImageData(rgba, w, h), 0, 0);
  c.imageSmoothingEnabled = false;
  c.drawImage(tmp, 0, 0, w, h, dx, dy, w * z, h * z);
}
interface View {
  win: Win;
  ow: number;
  oh: number;
  dx: number;
  dy: number;
  z: number;
}
/** 中心 (cx, cy)・倍率 s で画面 (cw, ch) に出す窓 */
function viewOf(img: Img, s: number, cx: number, cy: number, cw: number, ch: number, z: number): View {
  const [ow, oh] = outSize(img, s),
    vw = Math.ceil(cw / z),
    vh = Math.ceil(ch / z),
    win = { x: 0, y: 0, w: Math.min(ow, vw), h: Math.min(oh, vh) };
  if (ow > vw) win.x = clamp(Math.round(cx * s - vw / 2), 0, ow - vw);
  if (oh > vh) win.y = clamp(Math.round(cy * s - vh / 2), 0, oh - vh);
  return {
    win,
    ow,
    oh,
    dx: ow > vw ? 0 : Math.round((cw - ow * z) / 2),
    dy: oh > vh ? 0 : Math.round((ch - oh * z) / 2),
    z,
  };
}
function drawView(cv: HTMLCanvasElement, img: Img, s: number, m: Method, cx: number, cy: number, z: number): View {
  const [W, H] = sizeCv(cv),
    c = ctx(cv),
    v = viewOf(img, s, cx, cy, W, H, z),
    out = resample(img, s, m, v.win, opt());
  c.fillStyle = '#000';
  c.fillRect(0, 0, W, H);
  blit(c, out, v.win.w, v.win.h, v.dx, v.dy, v.z);
  return v;
}
/** どの色の画像でも見える黒と白の枠線 */
function dualRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  c.lineWidth = 3;
  c.strokeStyle = '#000';
  c.strokeRect(x, y, w, h);
  c.lineWidth = 1;
  c.strokeStyle = '#fff';
  c.strokeRect(x, y, w, h);
}

/* ---------- 少しずつ描く（マスの多い表のため） ---------- */
let jobs: (() => void)[] = [],
  jobRun = false;
function runJobs(): void {
  const t0 = perfNow();
  while (jobs.length && perfNow() - t0 < 14) (jobs.shift() as () => void)();
  if (jobs.length) setTimeout(runJobs, 0);
  else jobRun = false;
}
function setJobs(j: (() => void)[]): void {
  jobs = j;
  if (!jobRun && j.length) {
    jobRun = true;
    setTimeout(runJobs, 0);
  }
}

/* ---------- 単独 ---------- */
const root = $('#rz'),
  mainCv = $<HTMLCanvasElement>('#rz-cv'),
  lensCv = $<HTMLCanvasElement>('#rz-lens'),
  ovCv = $<HTMLCanvasElement>('#rz-ov'),
  kCv = $<HTMLCanvasElement>('#rz-k');
let mainView: View | null = null;

function drawOne(): void {
  const img = imgOf(S.img),
    m = methodOf(S.m),
    v = drawView(mainCv, img, S.s, m, S.cx, S.cy, S.zoom);
  mainView = v;
  dualRect(
    ctx(mainCv),
    Math.round(v.dx + (S.lx * S.s - LENS / 2 - v.win.x) * v.z) + 0.5,
    Math.round(v.dy + (S.ly * S.s - LENS / 2 - v.win.y) * v.z) + 0.5,
    LENS * v.z,
    LENS * v.z,
  );
  /* 拡大鏡 */
  const [lw, lh] = sizeCv(lensCv),
    lc = ctx(lensCv),
    win = {
      x: clamp(Math.round(S.lx * S.s - LENS / 2), 0, Math.max(0, v.ow - LENS)),
      y: clamp(Math.round(S.ly * S.s - LENS / 2), 0, Math.max(0, v.oh - LENS)),
      w: Math.min(LENS, v.ow),
      h: Math.min(LENS, v.oh),
    };
  lc.fillStyle = '#000';
  lc.fillRect(0, 0, lw, lh);
  blit(lc, resample(img, S.s, m, win, opt()), win.w, win.h, 0, 0, lw / LENS);
  /* 元の画像と表示の範囲 */
  const [ow, oh] = sizeCv(ovCv),
    oc = ctx(ovCv),
    k = Math.min(ow / img.w, oh / img.h),
    ox = (ow - img.w * k) / 2,
    oy = (oh - img.h * k) / 2;
  oc.fillStyle = '#000';
  oc.fillRect(0, 0, ow, oh);
  oc.imageSmoothingEnabled = S.img !== 'pixel' || k < 1;
  oc.imageSmoothingQuality = 'high';
  oc.drawImage(srcCanvas(S.img), ox, oy, img.w * k, img.h * k);
  const [W, H] = [mainCv.width, mainCv.height],
    sw = Math.min(img.w, W / v.z / S.s),
    sh = Math.min(img.h, H / v.z / S.s);
  dualRect(
    oc,
    Math.round(ox + (v.win.x / S.s) * k) + 0.5,
    Math.round(oy + (v.win.y / S.s) * k) + 0.5,
    Math.max(4, sw * k),
    Math.max(4, sh * k),
  );
  $('#rz-tag').textContent = `${m.n}　${scaleText(S.s)} 倍`;
}

function drawKernel(): void {
  const m = methodOf(S.m),
    [W, H] = sizeCv(kCv),
    d = dpr(),
    w = W / d,
    h = H / d,
    c = ctx(kCv),
    fs = S.aa && S.s < 1 && m.id !== 'nearest' ? 1 / S.s : 1,
    range = Math.min(16, Math.max(3.5, 3.5 * Math.max(1, (S.aa && S.s < 1 ? 1 / S.s : 1) * 0.6))),
    x0 = 8,
    x1 = w - 8,
    y1 = 24,
    y0 = h - 28,
    X = (x: number): number => (x0 + x1) / 2 + (x / range) * ((x1 - x0) / 2),
    top = m.pix ? 1 : m.k(0) / fs,
    Y = (v: number): number => y0 - (v / Math.max(0.2, top)) * (y0 - y1);
  c.setTransform(d, 0, 0, d, 0, 0);
  c.clearRect(0, 0, w, h);
  c.font = '500 13px "Fira Mono",ui-monospace,Consolas,monospace';
  c.strokeStyle = cssv('--line-2');
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(x0, Y(0) + 0.5);
  c.lineTo(x1, Y(0) + 0.5);
  c.stroke();
  c.fillStyle = cssv('--ink-3');
  c.textAlign = 'center';
  const stepT = range > 8 ? 4 : range > 4.5 ? 2 : 1;
  for (let i = -Math.floor(range / stepT) * stepT; i <= range; i += stepT) {
    c.fillRect(X(i) - 0.5, Y(0), 1, 4);
    c.fillText(String(i), X(i), h - 12);
  }
  c.textAlign = 'right';
  c.fillText('距離 [元の画素]', x1, 15);
  c.textAlign = 'left';
  if (!m.pix) {
    const R = m.r * fs;
    plotKernel({
      c,
      k: (x) => (Math.abs(x) <= R ? m.k(x / fs) / fs : 0),
      range,
      X,
      Y,
      a: cssv('--ch1'),
      n: cssv('--rz-k'),
    });
  }
  c.fillStyle = cssv('--ch1');
  c.fillText(m.pix ? `${m.n}（カーネルなし）` : m.n, x0, 15);
}

/* ---------- 比較 ---------- */
const cmpHost = $('#rz-cmp');
let cmpKey = '';
function drawCmp(): void {
  const img = imgOf(S.img),
    list = S.cmp.map(methodOf);
  if (cmpKey !== S.cmp.join()) {
    cmpKey = S.cmp.join();
    cmpHost.replaceChildren(
      ...list.map((m) => {
        const el = document.createElement('div'),
          head = document.createElement('div'),
          cv = document.createElement('canvas');
        el.className = 'rz-cell';
        el.dataset.m = m.id;
        head.className = 'rz-cl';
        head.innerHTML = '<span class="r"></span><b></b><span class="v"></span>';
        (head.querySelector('b') as HTMLElement).textContent = m.n;
        cv.setAttribute('role', 'img');
        cv.setAttribute('aria-label', `${m.n}の結果`);
        el.append(head, cv);
        bindView(cv);
        return el;
      }),
    );
  }
  const ps = list.map((m) => (S.playing ? null : psnr(S.img, m))),
    order = ps.filter((x): x is number => x !== null).sort((a, b) => b - a);
  list.forEach((m, i) => {
    const el = cmpHost.querySelector(`[data-m="${m.id}"]`) as HTMLElement,
      rank = ps[i] === null ? 0 : order.indexOf(ps[i] as number) + 1,
      r = el.querySelector('.r') as HTMLElement;
    drawView(el.querySelector('canvas') as HTMLCanvasElement, img, S.s, m, S.cx, S.cy, S.zoom);
    r.textContent = rank ? String(rank) : '';
    r.classList.toggle('top', rank === 1);
    const pv = el.querySelector('.v') as HTMLElement;
    pv.textContent = ps[i] === null ? waitText(S.img) : `${psnrText(ps[i])} dB`;
    pv.title = '正解との PSNR。拡大では縮めて戻した画像と元の画像の差、縮小では Lanczos8 の結果との差';
  });
}

/* ---------- 一覧 ---------- */
const listT = $<HTMLTableElement>('#rz-t');
let listKey = '';
function drawList(): void {
  const key = images.map((e) => e.id).join();
  if (key !== listKey) {
    listKey = key;
    const cols = images
        .map(
          (i) =>
            `<th scope="col"><button type="button" data-col="${i.id}" title="この画像を比較">${esc(i.n)}</button></th>`,
        )
        .join(''),
      rows = METHODS.map(
        (m) =>
          `<tr><th scope="row"><button type="button" data-row="${m.id}" title="この手法を単独で表示">${m.n}</button></th>${images.map((i) => `<td><button type="button" class="rz-c" data-m="${m.id}" data-i="${i.id}" aria-label="${m.n}と${esc(i.n)}"><canvas></canvas><i></i></button></td>`).join('')}</tr>`,
      ).join('');
    listT.innerHTML = `<thead><tr><th></th>${cols}</tr></thead><tbody>${rows}</tbody>`;
  }
  const j: (() => void)[] = [],
    best: Record<string, number> = {};
  for (const i of images) {
    if (!ready(i.id)) {
      for (const el of $$(`[data-i="${i.id}"] i`, listT)) el.textContent = waitText(i.id);
      continue;
    }
    j.push(() => {
      best[i.id] = Math.max(...METHODS.map((m) => psnr(i.id, m) ?? -1));
    });
    for (const m of METHODS)
      j.push(() => {
        const img = imgOf(i.id),
          el = listT.querySelector(`[data-m="${m.id}"][data-i="${i.id}"]`) as HTMLElement,
          cv = el.querySelector('canvas') as HTMLCanvasElement,
          [W, H] = sizeCv(cv),
          [ow, oh] = outSize(img, S.s),
          /* 小さい画像はマスに収まる整数倍で見せる */
          z = Math.max(1, Math.floor(Math.min(W / ow, H / oh))),
          c = centerOf(i.id);
        drawView(cv, img, S.s, m, c[0], c[1], z);
        const p = psnr(i.id, m),
          lb = el.querySelector('i') as HTMLElement;
        lb.textContent = psnrText(p);
        lb.classList.toggle('top', p !== null && p >= best[i.id] - 1e-6);
      });
  }
  setJobs(j);
}

/* ---------- 全体の描画 ---------- */
let raf = 0;
function render(): void {
  raf = 0;
  barRefresh();
  $('#rz-busy').hidden = !entry(S.img).loading;
  if (S.mode === 'one') {
    drawOne();
    drawKernel();
  } else if (S.mode === 'cmp') drawCmp();
  else drawList();
  $('#rz-mx').textContent = S.mode === 'cmp' ? `${S.cmp.length} / ${CMP_MAX}` : '';
}
function schedule(): void {
  if (!raf) raf = requestAnimationFrame(render);
}

/* ---------- 画像の操作（移動・倍率） ---------- */
function setScale(s: number): void {
  S.s = clamp(s, MIN_S, MAX_S);
  if (!S.playing) store('rz-s', S.s);
  schedule();
}
function bindView(
  cv: HTMLCanvasElement,
  hooks: { move?: (e: PointerEvent) => void; tap?: (e: PointerEvent) => void } = {},
): void {
  const pts = new Map<number, { x: number; y: number }>();
  let start: { x: number; y: number; cx: number; cy: number } | null = null,
    pinch: { d: number; s: number } | null = null,
    moved = false;
  const dist = (): number => {
    const [a, b] = [...pts.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  cv.addEventListener('pointerdown', (e) => {
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    cv.setPointerCapture(e.pointerId);
    if (pts.size === 2) {
      pinch = { d: dist(), s: S.s };
      start = null;
    } else {
      start = { x: e.clientX, y: e.clientY, cx: S.cx, cy: S.cy };
      moved = false;
    }
  });
  cv.addEventListener('pointermove', (e) => {
    if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pts.size === 2) {
      setScale(pinch.s * (dist() / Math.max(1, pinch.d)));
      return;
    }
    if (!start) {
      if (!pts.size) hooks.move?.(e);
      return;
    }
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 3) moved = true;
    if (!moved) return;
    const img = imgOf(S.img),
      k = dpr() / (S.s * S.zoom);
    S.cx = clamp(start.cx - (e.clientX - start.x) * k, 0, img.w);
    S.cy = clamp(start.cy - (e.clientY - start.y) * k, 0, img.h);
    cv.classList.add('drag');
    schedule();
  });
  const up = (e: PointerEvent): void => {
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = null;
    if (start && !moved && e.type === 'pointerup') hooks.tap?.(e);
    if (!pts.size) start = null;
    cv.classList.remove('drag');
  };
  cv.addEventListener('pointerup', up);
  cv.addEventListener('pointercancel', up);
  cv.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (bar.playing) barStop();
      setScale(2 ** (Math.log2(S.s) - Math.sign(e.deltaY) * 0.25));
    },
    { passive: false },
  );
}
function lensAt(e: PointerEvent): void {
  if (!mainView) return;
  const r = mainCv.getBoundingClientRect(),
    d = dpr(),
    v = mainView,
    img = imgOf(S.img);
  S.lx = clamp(((e.clientX - r.left) * d - v.dx) / v.z / S.s + v.win.x / S.s, 0, img.w);
  S.ly = clamp(((e.clientY - r.top) * d - v.dy) / v.z / S.s + v.win.y / S.s, 0, img.h);
  schedule();
}
bindView(mainCv, { move: lensAt, tap: lensAt });
mainCv.addEventListener('keydown', (e) => {
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (!d) return;
  e.preventDefault();
  const img = imgOf(S.img),
    st = 40 / (S.s * S.zoom);
  S.cx = clamp(S.cx + d[0] * st, 0, img.w);
  S.cy = clamp(S.cy + d[1] * st, 0, img.h);
  schedule();
});
ovCv.addEventListener('pointerdown', (e) => {
  const r = ovCv.getBoundingClientRect(),
    img = imgOf(S.img),
    k = Math.min(r.width / img.w, r.height / img.h);
  S.cx = S.lx = clamp((e.clientX - r.left - (r.width - img.w * k) / 2) / k, 0, img.w);
  S.cy = S.ly = clamp((e.clientY - r.top - (r.height - img.h * k) / 2) / k, 0, img.h);
  schedule();
});

/* ---------- 倍率のバー ---------- */
const trk = $('#tp-trk'),
  pp = $<HTMLButtonElement>('#tp-pp');
const bar = { playing: false, dir: 1 };
function barRefresh(): void {
  const p = ((Math.log2(S.s) + 3) / 6) * 100,
    img = imgOf(S.img),
    [ow, oh] = outSize(img, S.s);
  $('#tp-fill').style.width = `${p}%`;
  $('#tp-th').style.left = `${p}%`;
  trk.setAttribute('aria-valuenow', S.s.toFixed(3));
  trk.setAttribute('aria-valuetext', `${scaleText(S.s)} 倍`);
  $('#rz-size').textContent = `${img.w} × ${img.h} → ${ow} × ${oh} px`;
  $('#rz-sv').textContent = `${scaleText(S.s)} 倍`;
  for (const b of $$('#rz-tk button')) b.classList.toggle('on', Math.abs(Number(b.dataset.t) - S.s) < 1e-3);
}
function barStop(): void {
  bar.playing = false;
  S.playing = false;
  pp.classList.remove('on');
  pp.title = '倍率の変化を再生';
  pp.setAttribute('aria-label', '倍率の変化を再生');
  barFrames.cancel();
  store('rz-s', S.s);
  schedule();
}
const barFrames = frameLoop(barStep, { maxDt: 0.1 });
function barStep(dt: number): boolean {
  if (!bar.playing) return false;
  let u = Math.log2(S.s) + bar.dir * dt * SWEEP;
  if (u >= 3) {
    u = 3;
    bar.dir = -1;
  }
  if (u <= -3) {
    u = -3;
    bar.dir = 1;
  }
  S.s = 2 ** u;
  schedule();
  return true;
}
pp.addEventListener('click', () => {
  if (bar.playing) {
    barStop();
    return;
  }
  bar.playing = true;
  S.playing = true;
  pp.classList.add('on');
  pp.title = '一時停止';
  pp.setAttribute('aria-label', '一時停止');
  if (S.s >= MAX_S) bar.dir = -1;
  if (S.s <= MIN_S) bar.dir = 1;
  barFrames.resume();
});
$('#tp-home').addEventListener('click', () => {
  if (bar.playing) barStop();
  setScale(1);
});
$('#rz-tk').addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('button[data-t]');
  if (!b) return;
  if (bar.playing) barStop();
  setScale(Number(b.dataset.t));
});
{
  let drag = false;
  const from = (e: PointerEvent): void => {
    const r = trk.getBoundingClientRect(),
      u = clamp((e.clientX - r.left) / r.width, 0, 1) * 6 - 3,
      near = Math.round(u);
    /* 2 のべき乗の近くでは吸い付く */
    setScale(2 ** (Math.abs(u - near) < SNAP ? near : Math.round(u * 12) / 12));
  };
  trk.addEventListener('pointerdown', (e) => {
    if (bar.playing) barStop();
    drag = true;
    trk.setPointerCapture(e.pointerId);
    from(e);
  });
  trk.addEventListener('pointermove', (e) => {
    if (drag) from(e);
  });
  trk.addEventListener('pointerup', () => {
    drag = false;
  });
  trk.addEventListener('pointercancel', () => {
    drag = false;
  });
  trk.addEventListener('keydown', (e) => {
    const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    if (bar.playing) barStop();
    setScale(2 ** (Math.log2(S.s) + d / 4));
  });
}

/* ---------- 手法 ---------- */
const chips = $$<HTMLButtonElement>('#rz-m button[data-v]');
function chipsRefresh(): void {
  for (const b of chips)
    b.setAttribute(
      'aria-pressed',
      String(S.mode === 'cmp' ? S.cmp.includes(b.dataset.v as string) : S.m === b.dataset.v),
    );
}
$('#rz-m').addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>('button[data-v]');
  if (!b) return;
  const id = b.dataset.v as string;
  if (S.mode === 'cmp') {
    const i = S.cmp.indexOf(id);
    if (i >= 0) {
      if (S.cmp.length > 1) S.cmp.splice(i, 1);
    } else if (S.cmp.length < CMP_MAX) S.cmp.push(id);
    store('rz-c', S.cmp);
  } else {
    S.m = id;
    store('rz-m', id);
  }
  chipsRefresh();
  schedule();
});

/* ---------- 画像の選択 ---------- */
const imgHost = $('#rz-i'),
  fileIn = $<HTMLInputElement>('#rz-file');
function drawThumb(cv: HTMLCanvasElement, id: string): void {
  const { file } = entry(id),
    c = ctx(cv),
    W = 140,
    H = 92;
  cv.width = W;
  cv.height = H;
  if (file) {
    const el = new Image();
    el.onload = () => c.drawImage(el, (W - el.width) / 2, (H - el.height) / 2);
    el.src = `${BASE}image-resize/${file}-s.webp`;
    return;
  }
  const img = imgOf(id),
    k = Math.min(W / img.w, H / img.h);
  c.fillStyle = '#000';
  c.fillRect(0, 0, W, H);
  c.imageSmoothingEnabled = id !== 'pixel' || k < 1;
  c.imageSmoothingQuality = 'high';
  c.drawImage(srcCanvas(id), (W - img.w * k) / 2, (H - img.h * k) / 2, img.w * k, img.h * k);
}
function imgButtons(): void {
  for (const b of $$<HTMLButtonElement>('button[data-i]', imgHost))
    b.setAttribute('aria-pressed', String(b.dataset.i === S.img));
}
function addFileButton(id: string, name: string): void {
  const b = document.createElement('button'),
    cv = document.createElement('canvas');
  b.type = 'button';
  b.className = 'rz-ib';
  b.dataset.i = id;
  b.append(cv, name);
  $('#rz-fb').before(b);
  drawThumb(cv, id);
}
function pickImage(id: string): void {
  S.img = id;
  $('#rz-msg').textContent = '';
  load(entry(id));
  if (SAMPLES.some((x) => x.id === id)) store('rz-i', id);
  resetCenter();
  imgButtons();
  schedule();
}
imgHost.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>('button');
  if (!b) return;
  if (b.id === 'rz-fb') fileIn.click();
  else if (b.dataset.i) pickImage(b.dataset.i);
});
bindFileInput(null, fileIn, [], async (f) => {
  const msg = $('#rz-msg');
  msg.textContent = '';
  try {
    const r = await loadPixels(f, { maxSide: FILE_MAX, bitmap: {}, smoothing: 'low' });
    const id = `file${images.length}`;
    images.push({ id, n: f.name, img: mkImg(r.w, r.h, r.rgba) });
    addFileButton(id, 'ファイル');
    listKey = '';
    pickImage(id);
  } catch {
    msg.textContent = 'この画像を読み込めませんでした。';
  }
});
/* 重いサンプル画像は 1 枚ずつ、画面を止めないように作る */
{
  const thumbs = $$<HTMLButtonElement>('button[data-i]', imgHost).map(
      (b) => [b.querySelector('canvas') as HTMLCanvasElement, b.dataset.i as string] as const,
    ),
    next = (i: number): void => {
      if (i >= thumbs.length) return;
      drawThumb(thumbs[i][0], thumbs[i][1]);
      setTimeout(() => next(i + 1), 0);
    };
  setTimeout(() => next(0), 0);
}

/* ---------- 表示と設定 ---------- */
const coarse = matchMedia('(pointer:coarse)').matches;
function hint(): void {
  $('#rz-hint').textContent =
    S.mode === 'one'
      ? coarse
        ? 'タップで拡大鏡　ドラッグで移動　2 本指で倍率を変更'
        : 'マウスを乗せて拡大鏡　ドラッグで移動　ホイールで倍率を変更'
      : coarse
        ? 'ドラッグですべての画像を移動'
        : 'ドラッグですべての画像を移動　ホイールで倍率を変更';
}
function setMode(v: Mode): void {
  S.mode = v;
  root.dataset.mode = v;
  $('#rz-one').hidden = v !== 'one';
  cmpHost.hidden = v !== 'cmp';
  $('#rz-list').hidden = v !== 'list';
  /* 一覧の表は全部を描き直すので再生しない */
  if (v === 'list' && bar.playing) barStop();
  if (v === 'list') for (const e of images) load(e);
  pp.disabled = v === 'list';
  hint();
  chipsRefresh();
  render();
}
const modeCh = new Choice<Mode>($('#rz-mode'), setMode);
new Choice<string>($('#rz-zoom'), (v) => {
  S.zoom = Number(v);
  schedule();
});
const aaCh = new Choice<string>($('#p-aa'), (v) => {
    S.aa = v === 'on';
    schedule();
  }),
  linCh = new Choice<string>($('#p-lin'), (v) => {
    S.lin = v === 'lin';
    schedule();
  });
S.aa = aaCh.value === 'on';
S.lin = linCh.value === 'lin';

listT.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>('button');
  if (!b) return;
  const go = (m: Mode): void => {
    modeCh.set(m);
    store('c:rz-mode', m);
    setMode(m);
  };
  if (b.dataset.col) {
    pickImage(b.dataset.col);
    go('cmp');
  } else if (b.dataset.row) {
    S.m = b.dataset.row;
    store('rz-m', S.m);
    go('one');
  } else if (b.dataset.m && b.dataset.i) {
    S.m = b.dataset.m;
    store('rz-m', S.m);
    pickImage(b.dataset.i);
    go('one');
  }
});

/* ---------- 大きさと配色の変化 ---------- */
let lastW = innerWidth;
addEventListener('resize', () => {
  /* スマートフォンのスクロールで高さだけ変わるときは描き直さない */
  if (innerWidth === lastW) return;
  lastW = innerWidth;
  schedule();
});
new ResizeObserver(() => {
  if (S.mode === 'one') drawKernel();
}).observe(kCv);
onThemeChange(() => {
  if (S.mode === 'one') drawKernel();
});

imgButtons();
mountMech($('#rz-how'));
load(entry(S.img));
setMode(modeCh.value);
