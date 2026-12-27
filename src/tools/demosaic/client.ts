/**
 * デモザイクのページのエントリポイント: テスト画像（か手持ちの画像）をベイヤー配列で 1 画素 1 色にし、選んだ手法で復元して描く。
 * 押した画素は拡大鏡に映し、その画素で足りない色をどう求めたかを「画素の計算」に出す。
 * 「手法の比較」の表は 6 手法をすべて計算して、少しずつ埋める
 */

import { fillCells } from '@lib/gfx/pixel-cells';
import { bindFileInput, loadImageElement } from '@lib/imgfmt/file';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, $$ } from '@lib/ui/dom';
import { reserveHeight } from '@lib/ui/keep-height';
import { cssVars } from '@lib/ui/theme';
import {
  ahdSteps,
  blur,
  type Ch,
  cfaColor,
  DIRS,
  demosaic,
  haDirections,
  haGrad,
  METHODS,
  type Method,
  MHC,
  type Mosaic,
  medianChroma,
  mhcKernel,
  mosaic,
  newRgb,
  type Pattern,
  type Rgb,
  reflect,
  type Score,
  score,
  srgbToLab,
  vngPixel,
} from './demosaic';
import {
  IMG_H as H,
  LOUPE,
  LP_SIGMA,
  MED_TIMES,
  METHOD_L,
  methodTitle,
  type SceneName,
  type SrcName,
  type View,
  IMG_W as W,
} from './params';

initToolPage();

const CN = ['R', 'G', 'B'] as const;
const S = {
  src: 'street' as SrcName,
  pat: 'RGGB' as Pattern,
  lp: false,
  med: false,
  view: 'out' as View,
  method: 'ahd' as Method,
  /* 押した画素。初めは街角の柵の杭の縁 */
  px: 22,
  py: 183,
  /** 「画素の計算」で求める色（-1 なら G か最初の足りない色） */
  tgt: -1,
};

/* ---------- 画像 ---------- */
function fromRGBA(d: Uint8ClampedArray, w: number, h: number): Rgb {
  const o = newRgb(w, h);
  for (let i = 0; i < w * h; i++) {
    o.r[i] = d[4 * i] / 255;
    o.g[i] = d[4 * i + 1] / 255;
    o.b[i] = d[4 * i + 2] / 255;
  }
  return o;
}
/** 384 × 256 に切り抜いて縮める（短い辺を合わせる） */
function cover(im: HTMLImageElement): Rgb | null {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const cg = c.getContext('2d');
  if (!cg) return null;
  const s = Math.max(W / im.naturalWidth, H / im.naturalHeight),
    w = im.naturalWidth * s,
    h = im.naturalHeight * s;
  cg.imageSmoothingQuality = 'high';
  cg.drawImage(im, (W - w) / 2, (H - h) / 2, w, h);
  return fromRGBA(cg.getImageData(0, 0, W, H).data, W, H);
}
/** 読めた画像。テスト画像は選んだときに読む */
const IMG: Partial<Record<SrcName, Rgb>> = {};
/** 画像ごとの押した画素。ない画像は、前の画像の位置のまま */
const SPOT: Partial<Record<SrcName, [px: number, py: number]>> = { desk: [49, 192] };
/** 元の画像が変わるたびに増やす（キャッシュのキーに入れる） */
let gen = 0;
/** 画像を 1 度でも表示したか。それまでは何も計算しない */
let shown = false;
const base = () => IMG[S.src] as Rgb;

/* ---------- 計算のキャッシュ ---------- */
const memo = new Map<string, unknown>();
function keep<T>(k: string, f: () => T): T {
  const key = `${gen}|${S.pat}|${S.lp}|${S.med}|${k}`;
  let v = memo.get(key) as T | undefined;
  if (v === undefined) {
    v = f();
    memo.set(key, v);
  }
  return v;
}
const src = () => keep('src', () => (S.lp ? blur(base(), LP_SIGMA) : base()));
const mos = () => keep<Mosaic>('mos', () => mosaic(src(), S.pat));
const raw = (k: Method) => keep(`raw|${k}`, () => demosaic(mos(), k));
const out = (k: Method) => keep(`out|${k}`, () => (S.med ? medianChroma(mos(), raw(k), MED_TIMES) : raw(k)));
const sc = (k: Method) => keep<Score>(`sc|${k}`, () => score(src(), out(k)));
const ahdInfo = () => keep('ahd-steps', () => ahdSteps(mos()));
const haDir = () => keep('ha-dir', () => haDirections(mos()));
function clearMemo(): void {
  memo.clear();
}

/* ---------- 描画 ---------- */
const cv = $<HTMLCanvasElement>('#cv'),
  g = cv.getContext('2d'),
  lc = $<HTMLCanvasElement>('#lc'),
  lg = lc.getContext('2d'),
  stage = $('#st'),
  loupe = $('#lp');
/** 表示する画像をキャンバスの大きさの ImageData にする */
function pixels(v: View): ImageData {
  return keep(`img|${v}|${S.method}`, () => {
    const id = new ImageData(W, H),
      d = id.data;
    if (v === 'mos') {
      const m = mos();
      for (let i = 0; i < m.v.length; i++) {
        d[4 * i + m.c[i]] = m.v[i] * 255;
        d[4 * i + 3] = 255;
      }
      return id;
    }
    const a = v === 'src' ? src() : out(S.method);
    const b = v === 'err' ? src() : null;
    for (let i = 0; i < W * H; i++) {
      if (b) {
        d[4 * i] = Math.abs(a.r[i] - b.r[i]) * 4 * 255;
        d[4 * i + 1] = Math.abs(a.g[i] - b.g[i]) * 4 * 255;
        d[4 * i + 2] = Math.abs(a.b[i] - b.b[i]) * 4 * 255;
      } else {
        d[4 * i] = a.r[i] * 255;
        d[4 * i + 1] = a.g[i] * 255;
        d[4 * i + 2] = a.b[i] * 255;
      }
      d[4 * i + 3] = 255;
    }
    return id;
  });
}
function paint(): void {
  const id = pixels(S.view);
  g?.putImageData(id, 0, 0);
  drawLoupe(id);
}
/** 拡大鏡: クリックした画素の周り 16 × 16 を、画素の格子とクリックした画素の枠線を付けて描く */
function drawLoupe(id: ImageData): void {
  if (!lg) return;
  const n = LOUPE,
    s = lc.width / n,
    x0 = S.px - (n >> 1),
    y0 = S.py - (n >> 1);
  lg.fillStyle = '#000';
  lg.fillRect(0, 0, lc.width, lc.height);
  fillCells(lg, id.data, n, n, s, {
    at: (x, y) => {
      const X = x0 + x,
        Y = y0 + y;
      return X < 0 || Y < 0 || X >= W || Y >= H ? -1 : 4 * (Y * W + X);
    },
  });
  /* 画素の間を黒く空ける */
  lg.lineWidth = s * 0.11;
  lg.strokeStyle = '#000';
  lg.beginPath();
  for (let k = 0; k <= n; k++) {
    lg.moveTo(k * s, 0);
    lg.lineTo(k * s, n * s);
    lg.moveTo(0, k * s);
    lg.lineTo(n * s, k * s);
  }
  lg.stroke();
  /* 押した画素は、黒いすき間の外をオレンジで囲む。画素の色には重ねない */
  const c = (n >> 1) * s,
    i = 4 * (S.py * W + S.px);
  for (const [style, o] of [
    [cssVars()('--vf-accent', '#ff8a4c'), s * 0.24],
    ['#000', s * 0.12],
    [`rgb(${id.data[i]},${id.data[i + 1]},${id.data[i + 2]})`, 0],
  ] as const) {
    lg.fillStyle = style;
    lg.fillRect(c - o, c - o, s + 2 * o, s + 2 * o);
  }
  placeLoupe();
}
/** 拡大鏡は押した画素の右に置き、はみ出すなら左へ */
function placeLoupe(): void {
  const r = cv.getBoundingClientRect();
  if (!r.width) return;
  const sx = r.width / W,
    lw = loupe.offsetWidth || 172,
    lh = loupe.offsetHeight || 172;
  const x = (S.px + 0.5) * sx,
    y = (S.py + 0.5) * sx,
    gap = Math.max(16, sx * 3);
  loupe.style.left = `${x + gap + lw > r.width ? Math.max(0, x - gap - lw) : x + gap}px`;
  loupe.style.top = `${Math.min(Math.max(0, y - lh / 2), Math.max(0, r.height - lh))}px`;
}

/* ---------- 結果のバー ---------- */
const fmt = (v: number) => (v === Infinity ? '∞' : v.toFixed(1));
/* 手法の説明は長さが違い、短いと CPSNR と同じ行に入る。いちばん高くなる組み合わせの高さをバーに確保する */
reserveHeight(
  $('.dm-sbar'),
  METHOD_L.map(
    ([, , t]) =>
      `<span class="dm-st-n">${t}</span><span>CPSNR <b class="hw" data-ph="00.0 dB">00.0 dB</b></span><span>ΔE <b class="hw" data-ph="0.00">0.00</b></span>`,
  ),
  { html: true },
);
function status(): void {
  const s = sc(S.method);
  $('#s-name').textContent = methodTitle(S.method);
  $('#s-ps').textContent = `${fmt(s.cpsnr)} dB`;
  $('#s-de').textContent = s.de.toFixed(2);
}

/* ---------- 画素の計算 ---------- */
const b8 = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
const sw = (c: readonly number[]) => `<i class="dm-sw" style="background:rgb(${c.map(b8).join(',')})"></i>`;
const tgtEl = $('#p-tgt'),
  sten = $('#sten'),
  ex = $('#ex'),
  cmpSvg = $<SVGSVGElement>('#cmpss'),
  cmpW = $('#cmpw');
/* 狭い画面では計算の行が格子の下に回り、手法と色差メディアンで行の数が変わる。いちばん多い AHD の行数を取っておく */
{
  const g = sw([0.5, 0.5, 0.5]),
    e = (s: string) => `<span class="eq">${s}</span>`,
    tail = `${e('色差メディアン → <b>255</b>')}<span class="eq dm-res">元 ${g} 復元 ${g} ΔE <b>99.9</b></span>`;
  reserveHeight(
    ex,
    [
      e(`横 ${g} 均質 <b>18</b>`) + e(`縦 ${g} 均質 <b>18</b>`) + e('→ 平均　R = <b>255</b>') + tail,
      e('G = (255 + 255 + 255 + 255) / 4 = <b>255</b>') + tail,
    ],
    { html: true },
  );
}
sten.innerHTML = Array.from(
  { length: 25 },
  () => '<div class="dm-c"><span class="cn"></span><span class="cv"></span><span class="cw"></span></div>',
).join('');
const cells = $$('.dm-c', sten);
tgtEl.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>('button[data-v]');
  if (!b || !shown) return;
  S.tgt = Number(b.dataset.v);
  calc();
});

/** 押した画素の位置と、足りない 2 色のボタンを書き、計算を出す色を返す。画像が読める前でも書ける */
function targets(): Ch {
  const own = cfaColor(S.pat, S.px, S.py),
    miss = ([0, 1, 2] as Ch[]).filter((c) => c !== own);
  if (!miss.includes(S.tgt as Ch)) S.tgt = miss.includes(1) ? 1 : miss[0];
  const t = S.tgt as Ch;
  tgtEl.innerHTML = miss
    .map((c) => `<button type="button" data-v="${c}" aria-pressed="${c === t}">${CN[c]} の計算</button>`)
    .join('');
  $('#o-px').textContent = `(${S.px}, ${S.py}) · ${CN[own]} の画素`;
  return t;
}
/** フィルタの色 c に値 v を掛けた色の上の文字の色。中くらいの明るさの緑と純色の赤は、比の上では黒が勝つが、白のほうが読みやすい */
const textOn = (c: Ch, v: number) => ([0.2126, 0.7152, 0.0722][c] * (v / 255) ** 2.2 > 0.25 ? '#000' : '#fff');
function calc(): void {
  const m = mos(),
    k = S.method,
    { px, py } = S,
    i = py * W + px;
  const t = targets(),
    nm = CN[t];
  const at = (dx: number, dy: number) => {
    const j = reflect(py + dy, H) * W + reflect(px + dx, W);
    return { c: m.c[j] as Ch, v: m.v[j] };
  };
  /* 使う画素のマークと、その上に書く係数 */
  const use = new Map<string, string>();
  const key = (dx: number, dy: number) => `${dx},${dy}`;
  const lines: string[] = [];
  const o = out(k),
    res = [o.r[i], o.g[i], o.b[i]];
  const r0 = raw(k),
    resRaw = [r0.r[i], r0.g[i], r0.b[i]];
  cmpW.hidden = true;
  const eq = (s: string) => lines.push(`<span class="eq">${s}</span>`);
  if (k === 'nearest') {
    let dx = 0,
      dy = 0;
    if (t === 1) dx = (px ^ 1) - px;
    else
      for (let j = 0; j < 4; j++) {
        const xx = (px & ~1) + (j & 1),
          yy = (py & ~1) + (j >> 1);
        if (cfaColor(S.pat, xx, yy) === t) {
          dx = xx - px;
          dy = yy - py;
          break;
        }
      }
    use.set(key(dx, dy), '');
    eq(`${nm} = <b>${b8(resRaw[t])}</b>`);
    lines.push('<span class="dm-aux">同じ 2 × 2 の区画の値</span>');
  } else if (k === 'bilinear') {
    const vs: number[] = [];
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++)
        if ((dx || dy) && at(dx, dy).c === t) {
          use.set(key(dx, dy), '');
          vs.push(b8(at(dx, dy).v));
        }
    eq(`${nm} = (${vs.join(' + ')}) / ${vs.length} = <b>${b8(resRaw[t])}</b>`);
  } else if (k === 'mhc') {
    const kn = mhcKernel(m, px, py, t);
    if (kn) {
      const c = MHC[kn];
      for (let j = 0; j < 25; j++) if (c[j]) use.set(key((j % 5) - 2, Math.floor(j / 5) - 2), String(c[j]));
    }
    eq(`${nm} = Σ 係数 × 値 / 8 = <b>${b8(resRaw[t])}</b>`);
  } else if (k === 'ha') {
    if (t === 1) {
      const gr = haGrad(m, px, py),
        d = haDir()[i];
      for (const dd of [-2, -1, 1, 2]) {
        if (d & 1) use.set(key(dd, 0), '');
        if (d & 2) use.set(key(0, dd), '');
      }
      eq(`Δ<sub>横</sub> = <b>${b8(gr.h)}</b>　Δ<sub>縦</sub> = <b>${b8(gr.v)}</b>`);
      eq(`→ ${d === 1 ? '横' : d === 2 ? '縦' : '平均'}　G = <b>${b8(resRaw[1])}</b>`);
    } else {
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && at(dx, dy).c === t) use.set(key(dx, dy), '');
      eq(`${nm} = G + (${nm} − G の平均) = <b>${b8(resRaw[t])}</b>`);
    }
  } else if (k === 'vng') {
    const info = vngPixel(m, px, py);
    for (const d of info.sel) {
      const [, dy, dx] = DIRS[d];
      use.set(key(dx, dy), '');
    }
    const mx = Math.max(...info.grad, 1e-6),
      R = 44;
    let bars = '';
    info.grad.forEach((gv, d) => {
      const [nmD, dy, dx] = DIRS[d],
        n = Math.hypot(dx, dy),
        l = 8 + (gv / mx) * R,
        on = info.sel.includes(d) ? ' on' : '';
      bars += `<line x1="60" y1="60" x2="${(60 + (dx / n) * l).toFixed(1)}" y2="${(60 + (dy / n) * l).toFixed(1)}" class="cb${on}"/>`;
      bars += `<text x="${(60 + (dx / n) * 56).toFixed(1)}" y="${(63 + (dy / n) * 54).toFixed(1)}" class="cl${on}">${nmD}</text>`;
    });
    cmpSvg.innerHTML = `<circle cx="60" cy="60" r="${(8 + (info.t / mx) * R).toFixed(1)}" class="ct"/>${bars}`;
    cmpW.hidden = false;
    eq(`しきい値 T = <b>${b8(info.t)}</b>`);
    eq(`T 以下の ${info.sel.length} 方向　${nm} = <b>${b8(resRaw[t])}</b>`);
  } else {
    const s = ahdInfo(),
      d = s.dir[i];
    for (const dd of [-2, -1, 1, 2]) {
      if (d & 1) use.set(key(dd, 0), '');
      if (d & 2) use.set(key(0, dd), '');
    }
    eq(`横 ${sw([s.h.r[i], s.h.g[i], s.h.b[i]])} 均質 <b>${s.hh[i]}</b>`);
    eq(`縦 ${sw([s.v.r[i], s.v.g[i], s.v.b[i]])} 均質 <b>${s.hv[i]}</b>`);
    eq(`→ ${d === 1 ? '横' : d === 2 ? '縦' : '平均'}　${nm} = <b>${b8(resRaw[t])}</b>`);
  }
  if (S.med) lines.push(`<span class="eq">色差メディアン → <b>${b8(res[t])}</b></span>`);
  const s0 = src(),
    ref = [s0.r[i], s0.g[i], s0.b[i]];
  const l1 = srgbToLab(ref[0], ref[1], ref[2]),
    l2 = srgbToLab(res[0], res[1], res[2]);
  const de = Math.hypot(l1[0] - l2[0], l1[1] - l2[1], l1[2] - l2[2]);
  lines.push(`<span class="eq dm-res">元 ${sw(ref)} 復元 ${sw(res)} ΔE <b>${de.toFixed(1)}</b></span>`);
  ex.innerHTML = lines.join('');
  let j = 0;
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++) {
      const a = at(dx, dy),
        v = b8(a.v),
        u = use.get(key(dx, dy)),
        el = cells[j++];
      el.style.setProperty('--c', a.c === 0 ? `rgb(${v},0,0)` : a.c === 1 ? `rgb(0,${v},0)` : `rgb(0,0,${v})`);
      el.style.setProperty('--t', textOn(a.c, v));
      el.className = `dm-c${dx === 0 && dy === 0 ? ' cen' : u === undefined ? ' dim' : ''}`;
      (el.children[0] as HTMLElement).textContent = CN[a.c];
      (el.children[1] as HTMLElement).textContent = String(v);
      (el.children[2] as HTMLElement).textContent = u ? `× ${u.replace('-', '−')}` : '';
    }
}

/* ---------- 比較の表 ---------- */
const rows = $$<HTMLTableRowElement>('#cmp tbody tr');
let tableJob = 0;
/** 6 手法を 1 つずつ計算して表を埋める（間に描画をはさむ） */
function fillTable(): void {
  const job = ++tableJob;
  for (const r of rows) r.classList.toggle('sel', r.dataset.v === S.method);
  const step = (n: number) => {
    if (job !== tableJob) return;
    if (n < METHODS.length) {
      sc(METHODS[n]);
      setTimeout(() => step(n + 1), 0);
      return;
    }
    /* バーは最も悪い手法より 3 dB 下を 0 にして、差を見やすくする */
    const all = METHODS.map((k) => sc(k)),
      fin = all.map((s) => s.cpsnr).filter((v) => v < Infinity),
      hi = Math.max(...fin, 1),
      lo = Math.min(...fin, hi) - 3;
    rows.forEach((r, j) => {
      const s = all[j],
        td = r.cells,
        f = s.cpsnr === Infinity ? 1 : (s.cpsnr - lo) / (hi - lo);
      (td[1].querySelector('.dm-bar-v') as HTMLElement).style.width = `${Math.max(0.03, f) * 55}%`;
      (td[1].querySelector('b') as HTMLElement).textContent = `${fmt(s.cpsnr)} dB`;
      (td[2].firstElementChild as HTMLElement).textContent = s.de.toFixed(2);
      (td[3].firstElementChild as HTMLElement).textContent = `${(s.bad * 100).toFixed(1)}%`;
    });
  };
  /* まだ計算していない手法の行は空けておく */
  rows.forEach((r) => {
    const k = r.dataset.v as Method,
      key = `${gen}|${S.pat}|${S.lp}|${S.med}|sc|${k}`;
    if (!memo.has(key)) {
      (r.cells[1].querySelector('b') as HTMLElement).textContent = '';
      (r.cells[1].querySelector('.dm-bar-v') as HTMLElement).style.width = '0';
      (r.cells[2].firstElementChild as HTMLElement).textContent = '';
      (r.cells[3].firstElementChild as HTMLElement).textContent = '';
    }
  });
  setTimeout(() => step(0), 0);
}
for (const r of rows)
  r.addEventListener('click', () => {
    const k = r.dataset.v as Method;
    if (k === S.method) return;
    S.method = k;
    mCh.choose(k);
    render();
  });

/* ---------- まとめて描く ---------- */
function render(table = false): void {
  if (!shown) {
    targets();
    return;
  }
  paint();
  status();
  calc();
  if (table) fillTable();
  else for (const r of rows) r.classList.toggle('sel', r.dataset.v === S.method);
}
function changed(): void {
  render(true);
}

/* ---------- 入力 ---------- */
const viewCh = new Choice<View>($('#p-view'), (v) => {
  S.view = v;
  render();
});
const patCh = new Choice<Pattern>($('#p-pat'), (v) => {
  S.pat = v;
  changed();
});
const lpCh = new Choice<'off' | 'on'>($('#p-lp'), (v) => {
  S.lp = v === 'on';
  changed();
});
const medCh = new Choice<'off' | 'on'>($('#p-med'), (v) => {
  S.med = v === 'on';
  changed();
});
const mCh = new Choice<Method>($('#p-m'), (v) => {
  S.method = v;
  render();
});
/** 画像を読めなかったときのメッセージ */
const mFile = $('#m-file'),
  busy = $('#cv-busy');
/** ファイルを選ぶか、テスト画像を押すたびに増やす。その後に届いた前のファイルは、成功も失敗も画面に出さない */
let picked = 0;
/** テスト画像を押すか、ファイルを表示するたびに増やす。その後に届いた前のテスト画像は、読めても表示しない */
let sceneJob = 0;
/** 読めた画像に切り替えて描く */
function show(v: SrcName): void {
  SPOT[S.src] = [S.px, S.py];
  [S.px, S.py] = SPOT[v] ?? [S.px, S.py];
  S.src = v;
  srcCh.set(v);
  busy.hidden = true;
  loupe.hidden = false;
  shown = true;
  gen++;
  clearMemo();
  changed();
}
/** テスト画像を表示する。初めて選んだときに読み込む */
function openScene(v: SceneName): void {
  const id = ++sceneJob;
  if (IMG[v]) {
    show(v);
    return;
  }
  const fail = (): void => {
    if (id !== sceneJob) return;
    busy.hidden = true;
    srcCh.set(S.src);
    mFile.textContent = 'テスト画像を読み込めませんでした。もう一度クリックすると再読み込みします。';
    /* 待つ間に前のテスト画像が届いていたら、それを出す */
    if (!shown && IMG[S.src]) show(S.src);
  };
  busy.hidden = false;
  const im = new Image();
  im.onload = () => {
    const o = cover(im);
    if (!o) {
      fail();
      return;
    }
    IMG[v] = o;
    if (id === sceneJob) show(v);
  };
  im.onerror = fail;
  im.src = `${import.meta.env.BASE_URL}demosaic/${v}.webp`;
}
const srcCh = new Choice<SrcName>($('#p-src'), (v) => {
  if (v === 'own') {
    /* 画像を読めるまで、選択は前のまま。選択の窓は下の bindFileInput が開く */
    srcCh.set(S.src);
    return;
  }
  openScene(v);
});
/* テスト画像をクリックしたら、ファイルの読み込みを取り消してメッセージを消す。表示中のものなら、ほかのテスト画像の読み込みも取り消す。
   選んでいる種類の押し直しは Choice が知らせないので、押下で受ける */
$('#p-src').addEventListener('click', (e) => {
  const v = (e.target as Element).closest<HTMLElement>('button[data-v]')?.dataset.v as SrcName | undefined;
  if (!v || v === 'own') return;
  picked++;
  mFile.textContent = '';
  if (v !== S.src) return;
  if (shown) {
    sceneJob++;
    busy.hidden = true;
  } else openScene(v);
});
S.view = viewCh.value;
S.pat = patCh.value;
S.lp = lpCh.value === 'on';
S.med = medCh.value === 'on';
S.method = mCh.value;

/** 手持ちの画像を読んで表示する */
function ownImage(f: File): void {
  const id = ++picked;
  mFile.textContent = '';
  const fail = (): void => {
    if (id === picked) mFile.textContent = `${f.name} を画像として読めませんでした。`;
  };
  if (!f.type.startsWith('image/')) {
    fail();
    return;
  }
  loadImageElement(f).then((im) => {
    if (id !== picked) return;
    const o = cover(im);
    if (!o) return;
    IMG.own = o;
    mFile.textContent = '';
    sceneJob++;
    show('own');
  }, fail);
}
/* 選んでいるボタンを押しても Choice は知らせないので、選択のダイアログはボタンから直接開く */
bindFileInput($('#p-src button[data-v="own"]'), $<HTMLInputElement>('#fileIn'), [stage], ownImage, {
  strictDrag: false,
});

/* 画像を押すとその画素へ。ドラッグで動かす */
function pick(e: PointerEvent): void {
  if (!shown) return;
  const b = cv.getBoundingClientRect();
  const x = Math.floor(((e.clientX - b.left) / b.width) * W),
    y = Math.floor(((e.clientY - b.top) / b.height) * H);
  const nx = Math.min(W - 1, Math.max(0, x)),
    ny = Math.min(H - 1, Math.max(0, y));
  if (nx === S.px && ny === S.py) return;
  S.px = nx;
  S.py = ny;
  drawLoupe(pixels(S.view));
  calc();
}
cv.addEventListener('pointerdown', (e) => {
  cv.setPointerCapture(e.pointerId);
  pick(e);
});
cv.addEventListener('pointermove', (e) => {
  if (cv.hasPointerCapture(e.pointerId)) pick(e);
});
stage.addEventListener('keydown', (e) => {
  const st = e.shiftKey ? 8 : 1;
  const d: Record<string, [number, number]> = {
    ArrowLeft: [-st, 0],
    ArrowRight: [st, 0],
    ArrowUp: [0, -st],
    ArrowDown: [0, st],
  };
  const m = d[e.key];
  if (!m || !shown) return;
  e.preventDefault();
  S.px = Math.min(W - 1, Math.max(0, S.px + m[0]));
  S.py = Math.min(H - 1, Math.max(0, S.py + m[1]));
  drawLoupe(pixels(S.view));
  calc();
});

let rw = 0;
new ResizeObserver(([e]) => {
  if (Math.abs(e.contentRect.width - rw) < 1) return;
  rw = e.contentRect.width;
  placeLoupe();
}).observe(stage);

targets();
openScene('street');
