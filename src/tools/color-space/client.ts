/**
 * 色空間のページのエントリポイント。画像の画素を色の立体・色度図・分布に並べ、追加した色と選んだ範囲をどの図でも同じに示す。
 * 立体は stage.ts、色度図・分布・画像の上のマークは charts.ts、計算は color.ts・pixels.ts・solid.ts が受け持つ
 */

import { pixelRatio } from '@lib/gfx/canvas';
import { perfNow } from '@lib/num/clock';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, setHtml, setText } from '@lib/ui/dom';
import { RM } from '@lib/ui/motion';
import { forget, store, storeToggle } from '@lib/ui/store';
import { storedNumber } from '@lib/ui/stored';
import { Toggle } from '@lib/ui/toggle';
import {
  drawHist,
  drawPicMarks,
  drawXY,
  type HistMap,
  histMap,
  horseshoe,
  type PicRect,
  picRect,
  readFonts,
  type XyMap,
  xyMap,
} from './charts';
import { hex2rgb, normHex, rgb2hex, rgb2oklab } from './color';
import {
  analyze,
  autoPick,
  axesOf,
  fitSize,
  type PickedColor,
  type SelKey,
  samplePoints,
  selectMask,
  snapRange,
  snapXY,
} from './pixels';
import { SAMPLES } from './samples';
import { keyOf, type Shape, type Space } from './solid';
import { coords, fix, SPACES, TABLE_COLS } from './spaces';
import { Stage } from './stage';
import { type Img, MAXCOLS, type St, selAfterRemove, VIEW0, type View, ZMAX, ZMIN } from './state';

initToolPage();
readFonts();

/** 形が変わる動きの長さ [ms]。動きを減らす設定では動かさずに替える */
const DUR = 1400;
/** 自動切り替えで、形が変わり終えてから次へ移るまで [ms] */
const TOUR_WAIT = 2200;
/** 自動の回転の速さ [rad/s] */
const SPIN = 0.35;

const st: St = {
  sp: 'rgb',
  shape: 'cyl',
  view: 'pix',
  shade: true,
  ...VIEW0,
  from: 'rgb',
  to: 'rgb',
  t0: 0,
  dur: RM.matches ? 0 : DUR,
  spin: false,
  tour: false,
  tourAt: 0,
  cut: false,
  cutY: 0.5,
  cols: [],
  sel: 0,
  selK: null,
  mask: null,
  selN: 0,
};
let im: Img | null = null;
let D = 1;

const cv = $<HTMLCanvasElement>('#cs-cv'),
  stage = new Stage(cv, st),
  xyc = $<HTMLCanvasElement>('#cs-xy'),
  xctx = xyc.getContext('2d') as CanvasRenderingContext2D,
  hHue = $<HTMLCanvasElement>('#cs-hue'),
  hLt = $<HTMLCanvasElement>('#cs-lt'),
  pic = $<HTMLCanvasElement>('#cs-pic'),
  pctx = pic.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D,
  dim = $<HTMLCanvasElement>('#cs-dim'),
  mk = $<HTMLCanvasElement>('#cs-mk'),
  grid = $('#cs-grid');

/* ---------- 設定（色空間・形・表示・サンプル画像は Choice が保存する） ---------- */

const spC = new Choice<Space>($('#cs-sp'), (v) => go(v, st.shape));
const shC = new Choice<Shape>($('#cs-sh'), (v) => go(st.sp, v));
const vwC = new Choice<View>($('#cs-vw'), (v) => {
  st.view = v;
  syncUI();
});
const smpC = new Choice<string>($('#cs-smp'), (v) => void loadSample(v));
st.sp = spC.value;
st.shape = shC.value;
st.view = vwC.value;
st.from = st.to = keyOf(st.sp, st.shape);

const spinBtn = $('#cs-spin'),
  tourBtn = $('#cs-tour'),
  cutBtn = $('#cs-cut'),
  shadeBtn = $('#cs-shade'),
  cutIn = $<HTMLInputElement>('#cs-cuty');
/* 回転と自動切り替えは動作の状態なので保存しない */
new Toggle(spinBtn, {
  onChange: (on) => {
    st.spin = on;
    lastNow = 0;
    kick();
  },
});
new Toggle(tourBtn, {
  onChange: (on) => {
    st.tour = on;
    st.tourAt = perfNow() + 600;
    kick();
  },
});
new Toggle(shadeBtn, {
  onChange: (on) => {
    st.shade = on;
    kick();
  },
});
storeToggle(shadeBtn);
st.shade = shadeBtn.getAttribute('aria-pressed') === 'true';
const cutT = new Toggle(cutBtn, {
  key: 'cut',
  onChange: (on) => {
    st.cut = on;
    cutIn.disabled = !on;
    kick();
  },
});
st.cut = cutT.on;
st.cutY = storedNumber('cutY', (v) => v >= 0.02 && v <= 0.98) ?? 0.5;
cutIn.value = String(st.cutY);
cutIn.disabled = !st.cut;
cutIn.addEventListener('input', () => {
  st.cutY = +cutIn.value;
  if (st.cutY === 0.5) forget('cutY');
  else store('cutY', st.cutY);
  syncCut();
  kick();
});

/* 動きを減らす設定: 形は動かさずに替え、自動の回転は止めて押せなくする */
function syncMotion(): void {
  st.dur = RM.matches ? 0 : DUR;
  spinBtn.toggleAttribute('disabled', RM.matches);
  spinBtn.title = RM.matches ? '動きを減らす設定のため停止しています' : '';
  if (RM.matches && st.spin) {
    st.spin = false;
    spinBtn.setAttribute('aria-pressed', 'false');
  }
}
syncMotion();
RM.addEventListener('change', () => {
  syncMotion();
  kick();
});

/* ---------- 立体を描く回し ---------- */

let raf = 0,
  lastNow = 0,
  tourTimer = 0;
function kick(): void {
  if (!raf) raf = requestAnimationFrame(frame);
}
function frame(): void {
  raf = 0;
  const now = perfNow(),
    dt = lastNow ? Math.min(0.05, (now - lastNow) / 1000) : 0;
  lastNow = now;
  if (st.spin && !stage.dragging) st.yaw += dt * SPIN;
  if (st.tour && !stage.moving && now >= st.tourAt) tourNext(now);
  stage.frame(now);
  setText('#cs-zv', `×${st.zoom.toFixed(1)}`);
  clearTimeout(tourTimer);
  if (stage.moving || st.spin) kick();
  else {
    lastNow = 0;
    if (st.tour) tourTimer = window.setTimeout(kick, Math.max(16, st.tourAt - now));
  }
}

/** 色空間と形を替える。形が変われば、今の形から動き始める */
function go(sp: Space, sh: Shape, now = perfNow()): void {
  if (sp !== st.sp && im) Object.assign(im, axesOf(im.P, sp));
  st.sp = sp;
  st.shape = sh;
  const k = keyOf(sp, sh);
  if (k !== st.to) {
    stage.go(k, now);
    lastNow = 0;
    st.tourAt = now + st.dur + TOUR_WAIT;
  }
  syncUI();
  kick();
}
/** 自動切り替えの順 */
function tourNext(now: number): void {
  const seq: [Space, Shape][] = [
    ['rgb', 'cyl'],
    ['hsv', 'cyl'],
    ['hsv', 'cone'],
    ['hsl', 'cone'],
    ['lab', st.shape],
    ['ok', st.shape],
  ];
  const k = keyOf(st.sp, st.shape),
    i = seq.findIndex(([s, h]) => keyOf(s, h) === k),
    [s, h] = seq[(i + 1) % seq.length];
  go(s, h, now);
}

/* ---------- 立体の操作: 回転（1 本指・マウス）、移動（Shift か 2 本指）、拡大・縮小（ホイール・ピンチ・ボタン） ---------- */

const ptrs = new Map<number, { x: number; y: number }>();
let drag: { x: number; y: number; pan: boolean } | null = null,
  pinch: { d: number; mx: number; my: number } | null = null;
function zoomAt(mx: number, my: number, f: number): void {
  const z = Math.min(ZMAX, Math.max(ZMIN, st.zoom * f)),
    g = z / st.zoom,
    r = cv.getBoundingClientRect(),
    cx = r.width / 2 + st.panX,
    cy = r.height / 2 + st.panY;
  st.panX += (mx - cx) * (1 - g);
  st.panY += (my - cy) * (1 - g);
  st.zoom = z;
  kick();
}
function resetView(): void {
  Object.assign(st, VIEW0);
  kick();
}
const clampPitch = (p: number): number => Math.max(-1.45, Math.min(1.45, p));
/** マウスは主ボタン（左）だけを受ける（右クリックのメニューや中ボタンで図を動かさない） */
const primary = (ev: PointerEvent): boolean => ev.pointerType !== 'mouse' || ev.button === 0;
cv.addEventListener('pointerdown', (ev) => {
  if (!primary(ev)) return;
  cv.setPointerCapture(ev.pointerId);
  ptrs.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  if (ptrs.size === 2) {
    const [a, b] = [...ptrs.values()];
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
    drag = null;
  } else if (ptrs.size === 1) {
    drag = { x: ev.clientX, y: ev.clientY, pan: ev.shiftKey };
    cv.classList.add('cs-drag');
  }
  stage.dragging = true;
});
cv.addEventListener('pointermove', (ev) => {
  if (!ptrs.has(ev.pointerId)) return;
  ptrs.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  if (pinch && ptrs.size >= 2) {
    const [a, b] = [...ptrs.values()],
      d = Math.hypot(a.x - b.x, a.y - b.y),
      mx = (a.x + b.x) / 2,
      my = (a.y + b.y) / 2,
      r = cv.getBoundingClientRect();
    st.panX += mx - pinch.mx;
    st.panY += my - pinch.my;
    zoomAt(mx - r.left, my - r.top, d / (pinch.d || 1));
    pinch = { d, mx, my };
    return;
  }
  if (!drag) return;
  const dx = ev.clientX - drag.x,
    dy = ev.clientY - drag.y;
  drag.x = ev.clientX;
  drag.y = ev.clientY;
  if (drag.pan) {
    st.panX += dx;
    st.panY += dy;
  } else {
    st.yaw += dx * 0.01;
    st.pitch = clampPitch(st.pitch + dy * 0.01);
  }
  kick();
});
const endPtr = (ev: PointerEvent): void => {
  ptrs.delete(ev.pointerId);
  if (ptrs.size < 2) pinch = null;
  if (!ptrs.size) {
    drag = null;
    stage.dragging = false;
    cv.classList.remove('cs-drag');
  }
  kick();
};
cv.addEventListener('pointerup', endPtr);
cv.addEventListener('pointercancel', endPtr);
cv.addEventListener(
  'wheel',
  (ev) => {
    /* 拡大・縮小の端ではページをスクロールする */
    if ((ev.deltaY > 0 && st.zoom <= ZMIN + 1e-6) || (ev.deltaY < 0 && st.zoom >= ZMAX - 1e-6)) return;
    ev.preventDefault();
    const r = cv.getBoundingClientRect();
    zoomAt(ev.clientX - r.left, ev.clientY - r.top, Math.exp(-ev.deltaY * (ev.deltaMode ? 0.05 : 0.0015)));
  },
  { passive: false },
);
cv.addEventListener('dblclick', resetView);
const zoomMid = (f: number): void => {
  const r = cv.getBoundingClientRect();
  zoomAt(r.width / 2, r.height / 2, f);
};
$('#cs-zin').addEventListener('click', () => zoomMid(1.25));
$('#cs-zout').addEventListener('click', () => zoomMid(0.8));
$('#cs-zrst').addEventListener('click', resetView);
cv.addEventListener('keydown', (ev) => {
  const m = (
    { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] } as Record<string, number[]>
  )[ev.key];
  if (m) {
    ev.preventDefault();
    st.yaw += m[0];
    st.pitch = clampPitch(st.pitch + m[1]);
    kick();
    return;
  }
  if (ev.key === '+' || ev.key === '=') zoomMid(1.25);
  else if (ev.key === '-') zoomMid(0.8);
  else if (ev.key === '0') resetView();
});

/* ---------- 画像 ---------- */

let loadSeq = 0;
/** サンプル画像を読む。写真はホワイトバランスのページの写真を同じ URL で読み、320 × 200 に縮める */
async function loadSample(id: string): Promise<void> {
  const s = SAMPLES.find((x) => x.id === id) ?? SAMPLES[0],
    seq = ++loadSeq;
  if (s.draw) {
    const draw = s.draw;
    setImage((c) => draw(c), 320, 200, s.name);
    return;
  }
  try {
    const img = new Image();
    img.src = `${import.meta.env.BASE_URL}white-balance/${s.photo}.jpg`;
    await img.decode();
    if (seq !== loadSeq) return;
    const [w, h] = fitSize(img.naturalWidth, img.naturalHeight);
    setImage(img, w, h, s.name);
  } catch {
    if (seq === loadSeq) failName(s.name);
  }
}
/** 読み込めなかったことを画像の上に表示する。画像・名前・大きさは前の画像のまま残す（食い違わないように） */
const perr = $('#cs-perr');
function failName(name: string): void {
  setText(perr, `${name} を画像として読めませんでした。前の画像を表示しています。`);
  perr.hidden = false;
}
/** 手元の画像を読む（読み込みのボタンと、ページへのドラッグ＆ドロップ） */
async function loadFile(file: File | undefined): Promise<void> {
  if (!file) return;
  const seq = ++loadSeq;
  try {
    let bmp: ImageBitmap | HTMLImageElement;
    try {
      bmp = await createImageBitmap(file);
    } catch {
      const url = URL.createObjectURL(file);
      try {
        const img = new Image();
        img.src = url;
        await img.decode();
        bmp = img;
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 0);
      }
    }
    if (seq !== loadSeq) return;
    if (!bmp.width || !bmp.height) throw new Error('empty');
    const [w, h] = fitSize(bmp.width, bmp.height);
    setImage(bmp, w, h, file.name);
    smpC.set('');
  } catch {
    if (seq === loadSeq) failName(file.name);
  }
}

/** 画像を画素の表にし、図に描く点・追加する色を決め直す */
function setImage(
  src: CanvasImageSource | ((c: CanvasRenderingContext2D) => void),
  w: number,
  h: number,
  name: string,
): void {
  pic.width = dim.width = w;
  pic.height = dim.height = h;
  pctx.clearRect(0, 0, w, h);
  if (typeof src === 'function') src(pctx);
  else pctx.drawImage(src, 0, 0, w, h);
  const P = analyze(pctx.getImageData(0, 0, w, h).data, w, h),
    pts = samplePoints(P);
  im = { P, name, ...pts, ...axesOf(P, st.sp) };
  /* 追加した色: 前の画像から取った色は外し、空なら色相のまとまりから 4 色を選ぶ */
  st.cols = st.cols.filter((c) => !c.px);
  if (!st.cols.length) st.cols = autoPick(P);
  st.sel = 0;
  clearSelection(false);
  stage.setCloud(im);
  const el = $('#cs-pname');
  setText(el, name);
  el.title = name;
  perr.hidden = true;
  const tr = P.cnt < P.n ? ` · 透明 ${(((P.n - P.cnt) / P.n) * 100).toFixed(1)} %` : '';
  setText('#cs-psz', `${w} × ${h} · ${P.cnt.toLocaleString('en-US')} 画素${tr}`);
  layoutPic();
  syncList();
  syncTable();
  drawLinked();
  kick();
}

$<HTMLInputElement>('#cs-file').addEventListener('change', (ev) => {
  const inp = ev.currentTarget as HTMLInputElement;
  void loadFile(inp.files?.[0]);
  inp.value = '';
});
let dragDepth = 0;
const hasFiles = (ev: DragEvent): boolean => [...(ev.dataTransfer?.types ?? [])].includes('Files');
document.addEventListener('dragenter', (ev) => {
  if (!hasFiles(ev)) return;
  dragDepth++;
  grid.classList.add('cs-drop');
});
document.addEventListener('dragleave', (ev) => {
  if (!hasFiles(ev)) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) grid.classList.remove('cs-drop');
});
document.addEventListener('dragover', (ev) => {
  if (hasFiles(ev)) ev.preventDefault();
});
document.addEventListener('drop', (ev) => {
  if (!hasFiles(ev)) return;
  ev.preventDefault();
  dragDepth = 0;
  grid.classList.remove('cs-drop');
  void loadFile(ev.dataTransfer?.files[0]);
});

/* 画像の上: 選んだ画素のほかを暗くし、追加した色のマークを表示する */
let PR: PicRect | null = null;
function layoutPic(): void {
  if (!im) return;
  const box = mk.getBoundingClientRect();
  PR = picRect(box.width, box.height, im.P.w, im.P.h);
  /* 画像の canvas を画像の表示範囲に合わせる（背景の市松模様を画像の内側だけに表示する） */
  for (const c of [pic, dim]) {
    const t = c.style;
    /* 小さい画像を大きく出すときは、画素の境界を保つ（ぼかすと、押しても取れない中間の色が見える） */
    t.imageRendering = PR.s > 1.5 ? 'pixelated' : '';
    t.left = `${PR.x}px`;
    t.top = `${PR.y}px`;
    t.width = `${im.P.w * PR.s}px`;
    t.height = `${im.P.h * PR.s}px`;
  }
  mk.width = Math.round(box.width * D);
  mk.height = Math.round(box.height * D);
  drawMarks();
}
function drawDim(): void {
  if (!im) return;
  const c = dim.getContext('2d') as CanvasRenderingContext2D,
    P = im.P;
  c.clearRect(0, 0, P.w, P.h);
  if (!st.mask) return;
  const d = c.createImageData(P.w, P.h),
    p = d.data;
  for (let i = 0; i < P.n; i++) if (!st.mask[i] && P.vis[i]) p[i * 4 + 3] = 190;
  c.putImageData(d, 0, 0);
}
function drawMarks(): void {
  if (PR) drawPicMarks(mk.getContext('2d') as CanvasRenderingContext2D, D, PR, st, picDrag);
}

/* ---------- 色度図と分布 ---------- */

let XM: XyMap | null = null,
  shoe: HTMLCanvasElement | null = null;
let xyDrag: { x0: number; y0: number; x1: number; y1: number; sx: number; sy: number } | null = null,
  hDrag: { kind: 'hue' | 'lt'; a: number; b: number; sx: number } | null = null;
const hmap = (c: HTMLCanvasElement, kind: 'hue' | 'lt'): HistMap => histMap(c.width, c.height, D, kind);
function drawXYNow(): void {
  if (!im || !XM || !shoe) return;
  drawXY(xctx, xyc.width, xyc.height, D, XM, shoe, st, im, xyDrag);
}
function drawHistNow(c: HTMLCanvasElement, kind: 'hue' | 'lt'): void {
  if (!im || !c.width) return;
  const drg = hDrag?.kind === kind ? hDrag : null,
    g = drawHist(c.getContext('2d') as CanvasRenderingContext2D, hmap(c, kind), D, kind, st, im, drg);
  if (kind === 'hue') setText('#cs-gray', `低クロマ ${(g * 100).toFixed(1)} %`);
}
function drawLinked(): void {
  drawXYNow();
  drawHistNow(hHue, 'hue');
  drawHistNow(hLt, 'lt');
  drawDim();
  drawMarks();
}

/* ---------- 選択 ---------- */

/** 指で触る画面か（選び方の案内を切り替える） */
const COARSE = matchMedia('(pointer:coarse)');
const selT = $('#cs-selt'),
  selX = $<HTMLButtonElement>('#cs-selx'),
  selX2 = $<HTMLButtonElement>('#cs-selx2');
const lohi = (a: number, b: number): [number, number] => [Math.min(a, b), Math.max(a, b)];
/**
 * 選択の行の文（HTML）。語の途中で折らないよう、意味のかたまりごとに nowrap にする。
 * 折れるのはかたまりの間（空白か全角の括弧の前）と「·」の後ろだけ（「·」は前のかたまりに付けて行頭に来ないようにする）。
 * 狭い画面の .cs-selt は flex なので、全体を 1 つの span にまとめる
 */
function selHtml(...segs: string[][]): string {
  const seg = (g: string[]): string =>
    /* 全角の括弧で始まるかたまりの前には空白を入れない（和文は空白なしでも括弧の前で折れる） */
    g.map((c, i) => `${i && !/^[「（]/.test(c) ? ' ' : ''}<span class="cs-nw">${c}</span>`).join('');
  return `<span>${segs.map(seg).join('\u00a0· ')}</span>`;
}
/** 選んだ条件の文言（HTML） */
function selText(k: SelKey, pct: string): string {
  if (k.k === 'xy') {
    const [x0, x1] = lohi(k.x0, k.x1),
      [y0, y1] = lohi(k.y0, k.y1);
    return selHtml(['CIE 1931', `x ${x0.toFixed(3)}–${x1.toFixed(3)}`], [`y ${y0.toFixed(3)}–${y1.toFixed(3)}`], [pct]);
  }
  if (k.k === 'hue') {
    const [a, b] = lohi(k.a, k.b);
    return selHtml([SPACES[k.sp].hueSel, `${a.toFixed(0)}°–${b.toFixed(0)}°`], [pct]);
  }
  if (k.k === 'lt') {
    const [a, b] = lohi(k.a, k.b),
      f = (v: number): string => (k.sp === 'lab' ? (v * 100).toFixed(1) : v.toFixed(2));
    return selHtml([SPACES[k.sp].ltSel, `${f(a)}–${f(b)}`], [pct]);
  }
  if (k.k === 'pic') {
    const [x0, x1] = lohi(k.x0, k.x1),
      [y0, y1] = lohi(k.y0, k.y1);
    return selHtml(['画像の範囲', `${x1 - x0 + 1} × ${y1 - y0 + 1} 画素`], [pct]);
  }
  return selHtml([`${k.n + 1} 番の色に近い色`, '（ΔE OK &lt; 0.05）'], [pct]);
}
/** 範囲を選ぶ。立体は画素の表示に替えて、選んだ画素を浮かせる */
function setSelection(k: SelKey): void {
  if (!im) return;
  const { mask, count } = selectMask(im.P, k, im.hue, im.hgt);
  st.selK = k;
  st.mask = mask;
  st.selN = count;
  st.view = 'pix';
  setHtml(selT, selText(k, `${((count / Math.max(1, im.P.cnt)) * 100).toFixed(1)} %`));
  selT.classList.remove('cs-none');
  selX.disabled = false;
  selX2.hidden = false;
  syncUI();
  kick();
}
function clearSelection(redraw = true): void {
  st.selK = null;
  st.mask = null;
  st.selN = 0;
  /* 指で触る画面の案内も、語の途中で折らない（selHtml） */
  if (COARSE.matches) setHtml(selT, selHtml(['なし'], ['指で選ぶときは', '「範囲の選択」をオンにします']));
  else setText(selT, 'なし');
  selT.classList.add('cs-none');
  selX.disabled = true;
  selX2.hidden = true;
  if (redraw) {
    syncList();
    drawLinked();
    kick();
  }
}
selX.addEventListener('click', () => clearSelection());
selX2.addEventListener('click', () => clearSelection());
function nearSel(n: number): void {
  const o = rgb2oklab(...st.cols[n].rgb);
  setSelection({ k: 'near', n, L: o[0], A: o[1], B: o[2] });
}
/** n 番の色が替わった・消えたとき、近い色の選択を合わせる（替われば選び直し、消えれば解除、前が消えれば番号を詰める） */
function colsChanged(n: number, removed: boolean): void {
  const k = st.selK;
  if (k?.k !== 'near') return;
  if (removed) {
    if (k.n === n) clearSelection(false);
    else if (k.n > n) nearSel(k.n - 1);
  } else if (k.n === n) nearSel(n);
}

/*
 * 指で範囲を選ぶ切り替え（指で触る画面だけに出す。2 つのボタンは同じ状態）。
 * 色度図と画像は縦にも横にも範囲を取るので、オフの間は縦のスワイプでページをスクロールし、オンの間だけ指でなぞって選ぶ
 */
const brBtns = [...document.querySelectorAll<HTMLButtonElement>('.cs-br')];
const brushOn = (): boolean => brBtns[0]?.getAttribute('aria-pressed') === 'true';
for (const b of brBtns)
  b.addEventListener('click', () => {
    const on = b.getAttribute('aria-pressed') !== 'true';
    for (const x of brBtns) x.setAttribute('aria-pressed', String(on));
    grid.classList.toggle('cs-brush', on);
  });

/* 色度図と分布の上のドラッグで範囲を選ぶ（分布は横だけなので、縦のスワイプでページをスクロールする） */
function brush(c: HTMLCanvasElement, kind: 'xy' | 'hue' | 'lt'): void {
  const at = (ev: PointerEvent): [number, number] => {
    const r = c.getBoundingClientRect();
    return [(ev.clientX - r.left) * D, (ev.clientY - r.top) * D];
  };
  c.addEventListener('pointerdown', (ev) => {
    if (!im || !primary(ev)) return;
    /* 色度図は縦にも範囲を取るので、指では「範囲の選択」がオンの間だけ選ぶ（オフの間はページをスクロールする） */
    if (kind === 'xy' && ev.pointerType === 'touch' && !brushOn()) return;
    c.setPointerCapture(ev.pointerId);
    const [px, py] = at(ev);
    if (kind === 'xy') {
      if (!XM) return;
      xyDrag = { x0: XM.ix(px), y0: XM.iy(py), x1: XM.ix(px), y1: XM.iy(py), sx: px, sy: py };
    } else {
      const v = hmap(c, kind).iv(px);
      hDrag = { kind, a: v, b: v, sx: px };
    }
  });
  c.addEventListener('pointermove', (ev) => {
    const [px, py] = at(ev);
    if (kind === 'xy' && xyDrag && XM) {
      xyDrag.x1 = XM.ix(px);
      xyDrag.y1 = XM.iy(py);
      drawXYNow();
    } else if (hDrag && hDrag.kind === kind) {
      hDrag.b = hmap(c, kind).iv(px);
      drawHistNow(c, kind);
    }
  });
  c.addEventListener('pointerup', (ev) => {
    const [px, py] = at(ev);
    if (kind === 'xy' && xyDrag) {
      const d = xyDrag;
      xyDrag = null;
      if (Math.hypot(px - d.sx, py - d.sy) > 5 * D)
        setSelection({ k: 'xy', x0: snapXY(d.x0), y0: snapXY(d.y0), x1: snapXY(d.x1), y1: snapXY(d.y1) });
      else drawXYNow();
    } else if (kind !== 'xy' && hDrag && hDrag.kind === kind) {
      const d = hDrag;
      hDrag = null;
      if (Math.abs(px - d.sx) > 4 * D) {
        const [a, b] = snapRange(kind, d.a, d.b);
        setSelection({ k: kind, sp: st.sp, a, b });
      } else drawHistNow(c, kind);
    }
  });
  c.addEventListener('pointercancel', () => {
    xyDrag = null;
    hDrag = null;
    drawLinked();
  });
}
brush(xyc, 'xy');
brush(hHue, 'hue');
brush(hLt, 'lt');

/* 画像: クリックすると画素の色を追加する（6 色あれば選んだ色を置き換える）。ドラッグすると囲んだ範囲の画素を選ぶ */
let picDrag: {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  cx: number;
  cy: number;
  moved: boolean;
  /** 範囲を選べるか（指では「範囲の選択」を入れた間だけ。切りの間は押すだけで色を載せる） */
  area: boolean;
} | null = null;
const picXY = (ev: PointerEvent): [number, number] => {
  const r = mk.getBoundingClientRect(),
    R = PR as PicRect;
  return [Math.floor((ev.clientX - r.left - R.x) / R.s), Math.floor((ev.clientY - r.top - R.y) / R.s)];
};
const clampPic = ([x, y]: [number, number]): [number, number] => {
  const P = (im as Img).P;
  return [Math.max(0, Math.min(P.w - 1, x)), Math.max(0, Math.min(P.h - 1, y))];
};
pic.addEventListener('pointerdown', (ev) => {
  if (!im || !PR || !primary(ev)) return;
  const [x, y] = picXY(ev);
  if (x < 0 || y < 0 || x >= im.P.w || y >= im.P.h) return;
  const area = ev.pointerType !== 'touch' || brushOn();
  if (area) pic.setPointerCapture(ev.pointerId);
  picDrag = { x0: x, y0: y, x1: x, y1: y, cx: ev.clientX, cy: ev.clientY, moved: false, area };
});
pic.addEventListener('pointermove', (ev) => {
  if (!picDrag) return;
  if (Math.hypot(ev.clientX - picDrag.cx, ev.clientY - picDrag.cy) > 6) {
    /* 範囲を選べない指の動きは、色を載せる押し方でもないので捨てる */
    if (!picDrag.area) {
      picDrag = null;
      return;
    }
    picDrag.moved = true;
  }
  if (picDrag.moved) {
    [picDrag.x1, picDrag.y1] = clampPic(picXY(ev));
    drawMarks();
  }
});
pic.addEventListener('pointerup', () => {
  const d = picDrag;
  picDrag = null;
  if (!d || !im) return;
  if (d.moved) {
    setSelection({ k: 'pic', x0: d.x0, y0: d.y0, x1: d.x1, y1: d.y1 });
    return;
  }
  const P = im.P,
    i = d.y0 * P.w + d.x0;
  /* 透明の画素には色が無い */
  if (!P.vis[i]) return;
  setColor({ rgb: [P.rgb[i * 3], P.rgb[i * 3 + 1], P.rgb[i * 3 + 2]], px: [d.x0, d.y0] });
});
pic.addEventListener('pointercancel', () => {
  picDrag = null;
  drawMarks();
});

/* ---------- 追加した色 ---------- */

function refreshCols(): void {
  syncList();
  syncTable();
  drawLinked();
  kick();
}
/** 色を載せる。6 色あれば選んだ行の色と置き換える */
function setColor(c: PickedColor): void {
  let n: number;
  if (st.cols.length < MAXCOLS) {
    st.cols.push(c);
    n = st.sel = st.cols.length - 1;
  } else {
    n = st.sel;
    st.cols[n] = c;
  }
  colsChanged(n, false);
  refreshCols();
}
/* 色の追加: 色を選ぶ窓を開いている間は、同じ行の色を替え続ける */
const addIn = $<HTMLInputElement>('#cs-add');
let adding = -1;
addIn.addEventListener('input', () => {
  const c: PickedColor = { rgb: hex2rgb(addIn.value), px: null };
  if (adding >= 0 && st.cols[adding]) {
    st.cols[adding] = c;
    colsChanged(adding, false);
    refreshCols();
  } else {
    setColor(c);
    adding = st.sel;
  }
});
addIn.addEventListener('change', () => {
  adding = -1;
});

/* ---------- 文字の欄 ---------- */

const list = $('#cs-list');
/** 行の数が同じなら作り直さず中身だけ替える（入力中の 16 進の欄と、押しかけたボタンを消さないため） */
let listRows = -1;
const NEAR_ICON =
  '<svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4.2"/><circle cx="6" cy="6" r="1.3"/></svg>';
function syncList(): void {
  const ax = SPACES[st.sp].axes,
    nk = st.selK?.k === 'near' ? st.selK.n : -1;
  if (listRows === st.cols.length) {
    list.querySelectorAll('.cs-ax').forEach((e, k) => {
      setText(e, ax[k]);
    });
    list.querySelectorAll<HTMLElement>('.cs-row[data-n]').forEach((row) => {
      const n = +(row.dataset.n as string),
        c = st.cols[n],
        hex = rgb2hex(...c.rgb),
        inp = row.querySelector('input') as HTMLInputElement;
      row.classList.toggle('cs-on', n === st.sel);
      (row.querySelector('.cs-sw i') as HTMLElement).style.background = hex;
      if (document.activeElement !== inp) inp.value = hex.toUpperCase();
      const v = coords(st.sp, c.rgb);
      row.querySelectorAll('.cs-v').forEach((e, k) => {
        setText(e, v[k]);
      });
      row.querySelector('.cs-n button')?.setAttribute('aria-pressed', String(n === nk));
    });
    syncAddLabels();
    return;
  }
  listRows = st.cols.length;
  let h = `<div class="cs-hd cs-nn">近い色</div><div class="cs-hd cs-l"></div><div class="cs-hd cs-l">sRGB</div>${ax
    .map((a) => `<div class="cs-hd cs-ax">${a}</div>`)
    .join('')}<div class="cs-hd"></div>`;
  for (let n = 0; n < MAXCOLS; n++) {
    const c = st.cols[n];
    if (!c) {
      h += `<div class="cs-row cs-empty"><span class="cs-n">${n + 1}</span><span class="cs-sw"><i></i></span><span class="cs-hx"></span><span class="cs-v">—</span><span class="cs-v">—</span><span class="cs-v">—</span><span class="cs-x"></span></div>`;
      continue;
    }
    const hex = rgb2hex(...c.rgb),
      v = coords(st.sp, c.rgb);
    h +=
      `<div class="cs-row${n === st.sel ? ' cs-on' : ''}" data-n="${n}">` +
      `<span class="cs-n"><button type="button" aria-pressed="${n === nk}" title="近い色の画素の選択" aria-label="${n + 1} 番の色と近い色の画素の選択">${NEAR_ICON}${n + 1}</button></span>` +
      `<span class="cs-sw"><i style="background:${hex}"></i></span>` +
      `<span class="cs-hx"><input value="${hex.toUpperCase()}" maxlength="7" spellcheck="false" autocomplete="off" aria-label="${n + 1} 番の色の 16 進"></span>` +
      `${v.map((x) => `<span class="cs-v">${x}</span>`).join('')}` +
      `<span class="cs-x"><button type="button" aria-label="${n + 1} 番の色の削除" title="削除">×</button></span></div>`;
  }
  setHtml(list, h);
  syncAddLabels();
}
/** 6 色あると、新しい色は選んだ行の色と置き換わる */
function syncAddLabels(): void {
  const full = st.cols.length >= MAXCOLS;
  setText('#cs-addl', full ? '色の置き換え' : '色の追加');
  addIn.setAttribute('aria-label', full ? `${st.sel + 1} 番の色の置き換え` : '色の追加');
  setText('#cs-padd', full ? '画素の色で置き換え' : '画素の色の追加');
}
list.addEventListener('click', (ev) => {
  const t = ev.target as Element,
    row = t.closest<HTMLElement>('.cs-row');
  if (!row || row.classList.contains('cs-empty')) return;
  const n = +(row.dataset.n as string);
  if (t.closest('.cs-x button')) {
    st.cols.splice(n, 1);
    st.sel = selAfterRemove(st.sel, n, st.cols.length);
    colsChanged(n, true);
  } else if (t.closest('.cs-n button')) {
    st.sel = n;
    if (st.selK?.k === 'near' && st.selK.n === n) clearSelection(false);
    else nearSel(n);
  } else st.sel = n;
  if (!t.closest('input')) syncList();
  else {
    for (const r of list.querySelectorAll('.cs-row')) r.classList.toggle('cs-on', r === row);
    syncAddLabels();
  }
  syncTable();
  drawLinked();
  kick();
});
list.addEventListener('keydown', (ev) => {
  const t = ev.target as HTMLElement;
  if (t.matches('.cs-hx input') && ev.key === 'Enter') t.blur();
});
list.addEventListener('change', (ev) => {
  const t = ev.target as HTMLInputElement;
  if (!t.matches('.cs-hx input')) return;
  const n = +((t.closest('.cs-row') as HTMLElement).dataset.n as string),
    hex = normHex(t.value);
  if (hex) {
    st.cols[n] = { rgb: hex2rgb(hex), px: null };
    st.sel = n;
    colsChanged(n, false);
  }
  refreshCols();
});

function syncTable(): void {
  const cur = st.sp;
  let h = `<thead><tr><th>色</th>${TABLE_COLS.map(
    ([k, n, a]) => `<th class="cs-c${k}${k === cur ? ' cs-cur' : ''}">${n}<small>${a}</small></th>`,
  ).join('')}</tr></thead><tbody>`;
  for (let n = 0; n < MAXCOLS; n++) {
    const c = st.cols[n];
    if (!c) {
      h += `<tr class="cs-empty"><td><span><em>${n + 1}</em><i></i>—</span></td>${TABLE_COLS.map(
        ([k]) => `<td${k === cur ? ' class="cs-cur"' : ''}>—</td>`,
      ).join('')}</tr>`;
      continue;
    }
    const hex = rgb2hex(...c.rgb);
    h += `<tr><td><span><em>${n + 1}</em><i style="background:${hex}"></i>${hex.toUpperCase()}</span></td>${TABLE_COLS.map(
      ([k]) => `<td${k === cur ? ' class="cs-cur"' : ''}>${coords(k, c.rgb).join('  ')}</td>`,
    ).join('')}</tr>`;
  }
  setHtml('#cs-tbl', `${h}</tbody>`);
}

function syncCut(): void {
  setText('#cs-cutv', SPACES[st.sp].cut(st.cutY));
  cutIn.style.setProperty('--p', fix((st.cutY - 0.02) / 0.96, 4));
}
function syncUI(): void {
  spC.set(st.sp);
  shC.set(st.shape);
  vwC.set(st.view);
  const poly = st.sp === 'hsv' || st.sp === 'hsl';
  shC.disable('cyl', !poly);
  shC.disable('cone', !poly);
  shC.root.classList.toggle('cs-off', !poly);
  /* 形を選べない空間では、どちらも選んでいない見た目にする（st.shape は戻ったときのために残す） */
  if (!poly) for (const b of shC.root.querySelectorAll('button')) b.setAttribute('aria-pressed', 'false');
  const cone = $('#cs-sh button[data-v="cone"]');
  setText(cone, st.sp === 'hsl' ? '双円錐' : '円錐');
  shadeBtn.toggleAttribute('disabled', st.view === 'net');
  // 折り返すときは「·」の区切りで折る（語の途中で折らない）
  setHtml(
    '#cs-leg',
    SPACES[st.sp]
      .leg(st.shape === 'cone')
      .split(' · ')
      .map((t) => `<span class="cs-nw">${t}</span>`)
      .join(' · '),
  );
  setHtml('#cs-hhue', SPACES[st.sp].hue);
  setText('#cs-hlt', SPACES[st.sp].lt);
  cv.setAttribute('aria-label', `${SPACES[st.sp].name} の色の立体。ドラッグで回転、ホイールとピンチで拡大・縮小`);
  syncCut();
  syncList();
  syncTable();
  drawLinked();
  kick();
}

/* ---------- 大きさ ---------- */

function fitCanvas(c: HTMLCanvasElement): boolean {
  const r = c.getBoundingClientRect(),
    w = Math.round(r.width * D),
    h = Math.round(r.height * D);
  if (c.width === w && c.height === h) return false;
  c.width = w;
  c.height = h;
  return true;
}
function resize(): void {
  const d0 = D;
  D = pixelRatio(2);
  fitCanvas(cv);
  stage.W = cv.width;
  stage.H = cv.height;
  stage.d = D;
  const z = $('.cs-zoom').getBoundingClientRect(),
    c = cv.getBoundingClientRect();
  stage.zoomBox = [
    (z.left - c.left - 6) * D,
    (z.top - c.top - 4) * D,
    (z.right - c.left + 4) * D,
    (z.bottom - c.top + 4) * D,
  ];
  /* 操作の案内は、指とマウスで見える方の文だけ */
  const tip = [...document.querySelectorAll<HTMLElement>('.cs-tip > span')].find((e) => e.offsetWidth > 0);
  if (tip) {
    const t = tip.getBoundingClientRect();
    stage.tipBox = [
      (t.left - c.left - 4) * D,
      (t.top - c.top - 3) * D,
      (t.right - c.left + 4) * D,
      (t.bottom - c.top + 3) * D,
    ];
  } else stage.tipBox = null;
  if ((fitCanvas(xyc) || !shoe || d0 !== D) && xyc.width > 0) {
    XM = xyMap(xyc.width, xyc.height, D);
    shoe = horseshoe(xyc.width, xyc.height, XM);
  }
  fitCanvas(hHue);
  fitCanvas(hLt);
  layoutPic();
  drawLinked();
  kick();
}

/* ---------- 始め ---------- */

resize();
syncUI();
void loadSample(smpC.value);
new ResizeObserver(() => resize()).observe($('main'));
