/**
 * 手書き文字認識のページの入口。升目に描くと 16×16 に縮めて 3 方式で認識し、「正解」の文字を押すと 3 方式とも学習する。
 * 学習データの枠は選んだ方式の図（平均と重みは文字ごとの絵と内訳、近傍は散布図）を出す。
 * 取り消しは直前の学習・消去・初期データに戻すを 1 回だけ戻す。学習データは保存しない（選んだ方式だけ保存する）
 */
import { $, $$, esc } from '../../lib/dom';
import { forget, store, stored } from '../../lib/store';
import { initToolPage } from '../../lib/tool-page';
import { PRESET, PRESET_LABELS } from './data';
import {
  D,
  decode,
  K,
  Learner,
  type Method,
  N,
  type Near,
  normalize,
  type Pca,
  pca2,
  project,
  type Score,
  type Snapshot,
  unit,
  type Vec,
} from './model';

initToolPage();

const DIGITS = '0123456789';
const PX = 512;
const SAMPLES = decode(PRESET, PRESET_LABELS);
const NAME: Record<Method, { val: string }> = { mean: { val: '類似度' }, weight: { val: '得点' }, knn: { val: '票' } };

const cv = $<HTMLCanvasElement>('#hw-cv'),
  ctx = cv.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D,
  seen = $<HTMLCanvasElement>('#hw-seen'),
  big = $('#hw-big'),
  chips = $('#hw-chips'),
  mths = $$<HTMLButtonElement>('#hw-mths button'),
  vh = $('#hw-vh'),
  cands = $$('#hw-cl .hw-cd'),
  undoBtn = $<HTMLButtonElement>('#hw-undo'),
  presetBtn = $<HTMLButtonElement>('#hw-preset'),
  lt = $('#hw-lt'),
  lm = $('#hw-lm'),
  tilesBox = $('#hw-tiles'),
  dh = $('#hw-dh'),
  ov = $<HTMLCanvasElement>('#hw-ov'),
  lg = $('#hw-lg'),
  map = $<HTMLCanvasElement>('#hw-map'),
  cnt = $('#hw-cnt'),
  nl = $('#hw-nl');

const L = new Learner();
L.load(DIGITS, SAMPLES);
const st = {
  m: (['mean', 'weight', 'knn'].includes(stored('m') as string) ? stored('m') : 'mean') as Method,
  strokes: [] as [number, number][][],
  x: null as Vec | null,
  all: {} as Record<Method, Score[]>,
  near: [] as Near[],
  pca: null as Pca | null,
  undo: null as (Snapshot & { strokes?: [number, number][][] }) | null,
  flash: '',
};

/* ---------- 色 ---------- */
type RGB = [number, number, number];
const COL = {
  scr: [0, 0, 0] as RGB,
  ink: [0, 0, 0] as RGB,
  ink3: [0, 0, 0] as RGB,
  a: [0, 0, 0] as RGB,
  b: [0, 0, 0] as RGB,
  acc: [0, 0, 0] as RGB,
  hw: [] as RGB[],
};
function toRGB(s: string): RGB {
  s = s.trim();
  if (s[0] === '#') {
    if (s.length === 4) s = `#${[...s.slice(1)].map((c) => c + c).join('')}`;
    const n = parseInt(s.slice(1, 7), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const m = s.match(/[\d.]+/g);
  return m ? [Number(m[0]), Number(m[1]), Number(m[2])] : [0, 0, 0];
}
function readColors(): void {
  const cs = getComputedStyle(document.documentElement),
    g = (k: string) => toRGB(cs.getPropertyValue(k));
  Object.assign(COL, {
    scr: g('--screen'),
    ink: g('--ink'),
    ink3: g('--ink-3'),
    a: g('--ch1'),
    b: g('--ch2'),
    acc: g('--accent'),
  });
  COL.hw = Array.from({ length: 12 }, (_, k) => g(`--hw-${k}`));
}
const rgb = (c: RGB): string => `rgb(${c.map(Math.round).join(',')})`;
/** 地の色に色を重ねる: [色, 割合] の並び */
function blend(parts: [RGB, number][]): RGB {
  const o: RGB = [...COL.scr];
  for (const [c, t] of parts) {
    if (t <= 0) continue;
    const k = Math.min(1, t);
    for (let j = 0; j < 3; j++) o[j] += (c[j] - COL.scr[j]) * k;
  }
  return o;
}
/** 16×16 の canvas を塗る。alpha のときは色の 4 番目を不透明度にする */
function paint(c: HTMLCanvasElement, f: (i: number) => RGB | [number, number, number, number], alpha = false): void {
  const g = c.getContext('2d') as CanvasRenderingContext2D,
    im = g.createImageData(N, N);
  for (let i = 0; i < D; i++) {
    const p = f(i);
    im.data.set([p[0], p[1], p[2], alpha ? Math.round(255 * Math.min(1, p[3] ?? 1)) : 255], i * 4);
  }
  g.putImageData(im, 0, 0);
}
const pxCanvas = (): HTMLCanvasElement =>
  Object.assign(document.createElement('canvas'), { width: N, height: N, className: 'hw-px' });
/** 散布図の文字の色（13 個目からは線の色） */
const labCol = (l: string): RGB => {
  const i = L.labels.indexOf(l);
  return i >= 0 && i < COL.hw.length ? COL.hw[i] : COL.ink3;
};
/** 縮めた絵は最も濃いマスでも 0.3 ほど（長さ 1 にそろえたため）。表示では濃さを 3.2 倍にする */
const INK = 3.2;

/* ---------- 描く ---------- */
function redrawPad(): void {
  ctx.clearRect(0, 0, PX, PX);
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.lineWidth = 36;
  ctx.strokeStyle = rgb(COL.ink);
  for (const s of st.strokes) {
    ctx.beginPath();
    ctx.moveTo(s[0][0], s[0][1]);
    for (const p of s.slice(1)) ctx.lineTo(p[0], p[1]);
    if (s.length === 1) ctx.lineTo(s[0][0] + 0.1, s[0][1]);
    ctx.stroke();
  }
}
function readPad(): void {
  const d = ctx.getImageData(0, 0, PX, PX).data,
    a = new Float32Array(PX * PX);
  for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] / 255;
  const v = normalize(a, PX, PX);
  st.x = v ? unit(v) : null;
}
const pos = (e: PointerEvent): [number, number] => {
  const r = cv.getBoundingClientRect();
  return [((e.clientX - r.left) / r.width) * PX, ((e.clientY - r.top) / r.height) * PX];
};
let drawing = false,
  raf = 0;
const live = (): void => {
  if (raf) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    readPad();
    update();
  });
};
cv.addEventListener('pointerdown', (e) => {
  drawing = true;
  cv.setPointerCapture(e.pointerId);
  st.strokes.push([pos(e)]);
  redrawPad();
  live();
});
cv.addEventListener('pointermove', (e) => {
  if (!drawing) return;
  st.strokes[st.strokes.length - 1].push(pos(e));
  redrawPad();
  live();
});
for (const t of ['pointerup', 'pointercancel'] as const) cv.addEventListener(t, () => (drawing = false));
function clearPad(): void {
  st.strokes = [];
  st.x = null;
  redrawPad();
  update();
}
$('#hw-clear').addEventListener('click', clearPad);

/* ---------- 学習データの操作（取り消しは 1 回分） ---------- */
function changed(): void {
  st.pca = null;
  buildChips();
}
function teach(l: string): void {
  if (!st.x) return;
  st.undo = { ...L.snapshot(), strokes: st.strokes.map((s) => s.slice()) };
  L.teach(st.x, l);
  st.flash = l;
  changed();
  clearPad();
  setTimeout(() => {
    st.flash = '';
    update();
  }, 500);
}
undoBtn.addEventListener('click', () => {
  const u = st.undo;
  if (!u) return;
  st.undo = null;
  L.restore(u);
  changed();
  if (u.strokes) {
    st.strokes = u.strokes;
    redrawPad();
    readPad();
  }
  update();
});
$('#hw-wipe').addEventListener('click', () => {
  st.undo = L.snapshot();
  L.clear();
  L.dirty = true;
  changed();
  update();
});
presetBtn.addEventListener('click', () => {
  st.undo = L.snapshot();
  L.load(DIGITS, SAMPLES);
  changed();
  update();
});

/* 正解の文字と、文字を足す欄 */
function buildChips(): void {
  chips.textContent = '';
  for (const l of L.labels) {
    const b = Object.assign(document.createElement('button'), { type: 'button', className: 'chip', textContent: l });
    b.setAttribute('aria-label', `正解は ${l}`);
    b.addEventListener('click', () => teach(l));
    chips.append(b);
  }
  const a = Object.assign(document.createElement('button'), {
    type: 'button',
    className: 'chip hw-add',
    textContent: '＋',
  });
  a.setAttribute('aria-label', '文字を追加');
  a.addEventListener('click', () => openNew(a));
  chips.append(a);
}
function openNew(btn: HTMLButtonElement): void {
  const w = Object.assign(document.createElement('span'), { className: 'hw-new' }),
    inp = Object.assign(document.createElement('input'), {
      id: 'hw-newl',
      maxLength: 2,
      placeholder: 'あ',
      autocomplete: 'off',
    }),
    ok = Object.assign(document.createElement('button'), { type: 'button', className: 'chip', textContent: '追加' });
  inp.setAttribute('aria-label', '追加する文字');
  const done = (): void => {
    if (L.addLabel(inp.value.trim())) changed();
    else buildChips();
    update();
  };
  ok.addEventListener('click', done);
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) done();
    if (e.key === 'Escape') buildChips();
  });
  w.append(inp, ok);
  btn.replaceWith(w);
  inp.focus();
}

/* 方式の切り替え（3 方式の 1 位を並べ、押した方式の候補と図を出す） */
for (const b of mths)
  b.addEventListener('click', () => {
    st.m = b.dataset.m as Method;
    if (st.m === 'mean') forget('m');
    else store('m', st.m);
    update();
  });

/* ---------- 表示 ---------- */
const tiles = new Map<string, HTMLElement>();
function update(): void {
  for (const m of ['mean', 'weight', 'knn'] as const) st.all[m] = L.scores(m, st.x);
  st.near = st.x && L.S.length ? L.near(st.x) : [];
  const sc = st.all[st.m],
    top = sc[0];
  undoBtn.disabled = !st.undo;
  presetBtn.disabled = !L.dirty;
  paint(seen, (i) => (st.x ? blend([[COL.ink, st.x[i] * INK]]) : COL.scr));
  big.textContent = top ? top.l : '—';
  for (const b of mths) {
    const m = b.dataset.m as Method,
      t = st.all[m][0];
    b.setAttribute('aria-pressed', String(m === st.m));
    ($('b', b) as HTMLElement).textContent = t ? t.l : '—';
    b.classList.toggle('diff', !!t && !!top && t.l !== top.l);
  }
  vh.textContent = NAME[st.m].val;
  const mx = Math.max(1e-6, ...sc.map((o) => o.s));
  cands.forEach((r, i) => {
    const o = sc[i];
    r.classList.toggle('blank', !o);
    ($('b', r) as HTMLElement).textContent = o ? o.l : '';
    ($('i', r) as HTMLElement).style.width =
      `${o ? (Math.max(0, o.s / (st.m === 'knn' ? K : mx)) * 100).toFixed(1) : 0}%`;
    ($('.v', r) as HTMLElement).textContent = o ? (st.m === 'knn' ? `${o.s}/${K}` : o.s.toFixed(2)) : '';
  });
  lt.hidden = st.m === 'knn';
  lm.hidden = st.m !== 'knn';
  if (st.m === 'knn') drawMap();
  else drawTiles(top);
}

function drawTiles(top: Score | undefined): void {
  const m0 = st.m;
  lg.innerHTML =
    m0 === 'mean'
      ? '<span><i class="hw-k-ink"></i>両方</span><span><i class="hw-k-a"></i>入力だけ</span><span><i class="hw-k-b"></i>平均だけ</span>'
      : '<span><i class="hw-k-a"></i>加点</span><span><i class="hw-k-b"></i>減点</span>';
  for (const [k, t] of tiles)
    if (!L.labels.includes(k)) {
      t.remove();
      tiles.delete(k);
    }
  for (const l of L.labels) {
    let t = tiles.get(l);
    if (!t) {
      t = Object.assign(document.createElement('div'), { className: 'hw-tile' });
      t.append(pxCanvas());
      t.insertAdjacentHTML('beforeend', `<div class="hw-tl"><span>${esc(l)}</span><span class="hw-tn"></span></div>`);
      tiles.set(l, t);
    }
    tilesBox.append(t);
    const c = $<HTMLCanvasElement>('canvas', t),
      tn = $('.hw-tn', t);
    if (m0 === 'mean') {
      const n = L.n.get(l) ?? 0,
        s = L.sum.get(l) as Vec;
      let m = 0;
      for (let i = 0; i < D; i++) m = Math.max(m, s[i]);
      paint(c, (i) => blend([[COL.ink, m ? s[i] / m : 0]]));
      tn.textContent = `${n} 件`;
      t.classList.toggle('nodata', n === 0);
    } else {
      const w = L.W.get(l) as Vec;
      let m = 0;
      for (let i = 0; i < D; i++) m = Math.max(m, Math.abs(w[i]));
      paint(c, (i) => blend(w[i] > 0 ? [[COL.a, m ? (w[i] / m) * 1.3 : 0]] : [[COL.b, m ? (-w[i] / m) * 1.3 : 0]]));
      const s = st.all.weight.find((o) => o.l === l);
      tn.textContent = s ? s.s.toFixed(1) : '';
      t.classList.toggle('nodata', m === 0);
    }
    t.classList.toggle('top', !!top && top.l === l);
    t.classList.toggle('flash', st.flash === l);
  }
  if (!top || !st.x) {
    dh.textContent = m0 === 'mean' ? '入力と平均の重なり' : '得点の内訳';
    paint(ov, () => COL.scr);
    return;
  }
  const x = st.x;
  let xm = 0;
  for (let i = 0; i < D; i++) xm = Math.max(xm, x[i]);
  if (m0 === 'mean') {
    dh.textContent = `入力と ${top.l} の平均`;
    const s = L.sum.get(top.l) as Vec;
    let m = 0;
    for (let i = 0; i < D; i++) m = Math.max(m, s[i]);
    paint(ov, (i) => {
      const a = x[i] / xm,
        b = s[i] / m,
        both = Math.min(a, b);
      return blend([
        [COL.ink, both],
        [COL.a, a - both],
        [COL.b, b - both],
      ]);
    });
  } else {
    dh.textContent = `${top.l} の得点の内訳`;
    const w = L.W.get(top.l) as Vec;
    let m = 0;
    for (let i = 0; i < D; i++) m = Math.max(m, Math.abs(w[i] * x[i]));
    paint(ov, (i) => {
      const c = (w[i] * x[i]) / (m || 1);
      return blend(c > 0 ? [[COL.a, c * 1.4]] : [[COL.b, -c * 1.4]]);
    });
  }
}

/* 近傍の散布図（主成分 2 つの平面。文字ごとに色を分ける） */
const thumbs = new WeakMap<Vec, { cv: HTMLCanvasElement; tag: string }>();
function thumb(v: Vec, c: RGB): HTMLCanvasElement {
  const tag = rgb(c),
    o = thumbs.get(v);
  if (o && o.tag === tag) return o.cv;
  const t = pxCanvas();
  paint(t, (i) => [c[0], c[1], c[2], v[i] * INK], true);
  thumbs.set(v, { cv: t, tag });
  return t;
}
function drawMap(): void {
  const W = map.clientWidth,
    H = map.clientHeight,
    dpr = Math.min(2, devicePixelRatio || 1);
  if (!W) return;
  if (map.width !== Math.round(W * dpr)) {
    map.width = Math.round(W * dpr);
    map.height = Math.round(H * dpr);
  }
  const g = map.getContext('2d') as CanvasRenderingContext2D;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  g.imageSmoothingEnabled = false;
  const counts = new Map<string, number>();
  for (const s of L.S) counts.set(s.l, (counts.get(s.l) ?? 0) + 1);
  cnt.innerHTML = L.labels
    .map(
      (l) =>
        `<span><b><i style="background:${rgb(labCol(l))}"></i>${esc(l)}</b><small>${counts.get(l) ?? 0} 件</small></span>`,
    )
    .join('');
  nl.textContent = '';
  if (!st.pca) st.pca = pca2(L.S.map((s) => s.v));
  const p = st.pca;
  if (!p) {
    g.fillStyle = rgb(COL.ink3);
    g.font = '13px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText(L.S.length ? '3 件以上で散布図を表示します。' : '学習データがありません。', W / 2, H / 2);
    L.S.forEach((s, i) => {
      g.drawImage(thumb(s.v, labCol(s.l)), W / 2 - 26 + i * 30, H / 2 + 14, 24, 24);
    });
    drawNear();
    return;
  }
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity;
  for (const [a, b] of p.P) {
    x0 = Math.min(x0, a);
    x1 = Math.max(x1, a);
    y0 = Math.min(y0, b);
    y1 = Math.max(y1, b);
  }
  const sz = 22,
    pad = 16,
    X = (a: number) => pad + ((a - x0) / (x1 - x0 || 1)) * (W - 2 * pad - sz),
    Y = (b: number) => pad + ((b - y0) / (y1 - y0 || 1)) * (H - 2 * pad - sz);
  const nearSet = new Set(st.near.map((o) => o.s));
  L.S.forEach((s, i) => {
    if (!nearSet.has(s)) g.drawImage(thumb(s.v, labCol(s.l)), X(p.P[i][0]), Y(p.P[i][1]), sz, sz);
  });
  if (st.x) {
    const [a, b] = project(p, st.x),
      ix = X(a) + sz / 2,
      iy = Y(b) + sz / 2;
    g.strokeStyle = rgb(COL.acc);
    g.lineWidth = 1.5;
    for (const o of st.near) {
      const k = L.S.indexOf(o.s);
      g.beginPath();
      g.moveTo(ix, iy);
      g.lineTo(X(p.P[k][0]) + sz / 2, Y(p.P[k][1]) + sz / 2);
      g.stroke();
    }
    for (const o of st.near) {
      const k = L.S.indexOf(o.s),
        px = X(p.P[k][0]),
        py = Y(p.P[k][1]);
      g.fillStyle = rgb(COL.scr);
      g.fillRect(px - 2, py - 2, sz + 4, sz + 4);
      g.strokeRect(px - 2, py - 2, sz + 4, sz + 4);
      g.drawImage(thumb(o.s.v, labCol(o.s.l)), px, py, sz, sz);
    }
    g.fillStyle = rgb(COL.acc);
    g.beginPath();
    g.arc(ix, iy, 6, 0, 7);
    g.fill();
    g.fillStyle = rgb(COL.scr);
    g.beginPath();
    g.arc(ix, iy, 2.5, 0, 7);
    g.fill();
  }
  drawNear();
}
function drawNear(): void {
  for (const o of st.near) {
    const d = Object.assign(document.createElement('div'), { className: 'hw-nn' }),
      c = pxCanvas(),
      lc = labCol(o.s.l);
    paint(c, (i) => blend([[lc, o.s.v[i] * INK]]));
    d.append(c);
    d.insertAdjacentHTML('beforeend', `<b>${esc(o.s.l)}</b><span>${o.d.toFixed(2)}</span>`);
    nl.append(d);
  }
}

/* ---------- 起動 ---------- */
const recolor = (): void => {
  readColors();
  redrawPad();
  update();
};
new MutationObserver(recolor).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', recolor);
new ResizeObserver(() => {
  if (st.m === 'knn') drawMap();
}).observe(map);
readColors();
buildChips();
clearPad();
