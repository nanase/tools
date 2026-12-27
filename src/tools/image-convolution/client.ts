/**
 * 画像の畳み込みのページのエントリポイント: 画像とカーネル → 出力の画像を計算し、走査線より上を出力・下を入力にした 1 枚の画像、
 * 止めている間だけ窓に付く拡大鏡、窓の積和、カーネルの係数（上下のドラッグで編集）と |H| を描く。
 * 「入力ごとに配る」では、入力の画素ごとにカーネルのコピーを配って足していく（Smith の図 24-14）
 */

import { bindFileInput, loadImageElement } from '@lib/imgfmt/file';
import { initToolPage } from '@lib/page/tool-page';
import { Choice } from '@lib/ui/choice';
import { $, setHtml as html, setText as txt } from '@lib/ui/dom';
import { frameLoop } from '@lib/ui/frame-loop';
import { RM } from '@lib/ui/motion';
import { ParamGroup } from '@lib/ui/param';
import { type Bar, barTable, type Layers, layerSize, layers, surface } from './figs';
import {
  conv2,
  conv2sep,
  type Edge,
  extend,
  fromRGBA,
  gradMag,
  type Img,
  type Kernel,
  kernel,
  kspec,
  ksum,
  median,
  type Show,
  separate,
  terms,
  toRGBA,
} from './image';
import { H, type KindName, PAD, PARAMS, type ParamKey, SPEEDS, type SrcName, USES, W } from './params';

initToolPage();

const BASE = import.meta.env.BASE_URL;
const N = W * H,
  PW = W + 2 * PAD,
  PH = H + 2 * PAD;

/* ---------- 状態 ---------- */
const S = {
  src: 'chart' as SrcName,
  edge: 'clamp' as Edge,
  kn: 'gauss' as KindName,
  /** 係数を編集したカーネル（例のままなら null） */
  kern: null as Kernel | null,
  corr: false,
  /** 「出力ごとに集める」の位置（出力の画素の番号） */
  pos: 64 * W,
  /** 「入力ごとに配る」の位置（外にカーネルの半幅を足した入力の画素の番号） */
  q: 0,
  play: false,
  view: 'out' as 'out' | 'in',
  brush: 'pick' as 'pick' | 'w' | 'k',
};
let V = {} as Record<ParamKey, number>;
let ready = false;

/* ---------- 画像 ---------- */
const SRCIMG: Partial<Record<SrcName, Img>> = {};
/** テスト画像が届くまでと、届かなかったときの絵 */
const SUB = drawImg();
let SRC = SUB;
function fromCanvas(draw: (g: CanvasRenderingContext2D) => void): Img {
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d');
  if (!g) return { w: W, h: H, v: new Float32Array(N) };
  g.fillStyle = '#808080';
  g.fillRect(0, 0, W, H);
  g.imageSmoothingQuality = 'high';
  draw(g);
  return fromRGBA(g.getImageData(0, 0, W, H).data, W, H);
}
/** 手描きの最初の絵。点・線・縁: カーネルがそのまま点像・線像・縁の応答として見える。下は市松と円 */
function drawImg(): Img {
  const v = new Float32Array(N).fill(0.08),
    set = (r: number, c: number, a: number) => {
      if (r >= 0 && r < H && c >= 0 && c < W) v[r * W + c] = a;
    };
  set(48, 48, 1);
  for (let r = 20; r < 80; r++) set(r, 128, 1);
  for (let r = 20; r < 80; r++) for (let c = 200; c < 248; c++) set(r, c, 1);
  for (let r = 110; r < 176; r++)
    for (let c = 20; c < 92; c++) if (((r - 110) >> 3) % 2 === ((c - 20) >> 3) % 2) set(r, c, 0.9);
  for (let r = 110; r < 176; r++)
    for (let c = 110; c < 236; c++) if ((c - 172) ** 2 + (r - 143) ** 2 < 900) set(r, c, 0.75);
  return { w: W, h: H, v };
}
/** 画像を 256 × 192 に切り抜いて縮める（短い辺を合わせる） */
function cover(im: HTMLImageElement): Img {
  return fromCanvas((g) => {
    const s = Math.max(W / im.naturalWidth, H / im.naturalHeight),
      w = im.naturalWidth * s,
      h = im.naturalHeight * s;
    g.drawImage(im, (W - w) / 2, (H - h) / 2, w, h);
  });
}
function useSrc(): void {
  if (S.src === 'draw' && !SRCIMG.draw) SRCIMG.draw = drawImg();
  SRC = SRCIMG[S.src] ?? SRCIMG.chart ?? SUB;
}
function loadImage(url: string, done: (im: HTMLImageElement) => void, fail?: () => void): void {
  const im = new Image();
  im.onload = () => done(im);
  im.onerror = () => fail?.();
  im.src = url;
}

/* ---------- カーネルと計算 ---------- */
const isNC = () => !S.kern && (S.kn === 'median' || S.kn === 'grad');
const isMedian = () => !S.kern && S.kn === 'median';
const isGrad = () => !S.kern && S.kn === 'grad';
function curK(): Kernel {
  if (S.kern) return S.kern;
  if (S.kn === 'median') return { w: V.m, h: V.m, v: new Float32Array(V.m * V.m) };
  if (S.kn === 'grad') return kernel('sobelx');
  return kernel(S.kn, V.n, V.s, V.kk);
}
/** 表示の幅の切りのよい値 */
function nice(v: number): number {
  const e = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (v <= m * e * 1.0001) return m * e;
  return 10 * e;
}
let OUT: Img = SRC,
  SHOW: Show = 'clip',
  GAIN = 1,
  IN_RGBA: Uint8ClampedArray = new Uint8ClampedArray(PW * PH * 4),
  OUT_RGBA: Uint8ClampedArray = new Uint8ClampedArray(N * 4);
function compute(): void {
  const k = curK();
  if (isMedian()) OUT = median(SRC, V.m, S.edge);
  else if (isGrad())
    OUT = gradMag(conv2(SRC, kernel('sobelx'), S.edge, S.corr), conv2(SRC, kernel('sobely'), S.edge, S.corr));
  else {
    /* 分離できる大きいカーネルは横 → 縦の 2 回で（相関は直接） */
    const sp = !S.corr && k.w * k.h > 9 ? separate(k) : null;
    OUT = sp ? conv2sep(SRC, sp.a, sp.b, S.edge) : conv2(SRC, k, S.edge, S.corr);
  }
  SHOW = isGrad() ? 'abs' : !isNC() && Math.abs(ksum(k)) < 1e-6 ? 'signed' : 'clip';
  let m = 0;
  for (const v of OUT.v) m = Math.max(m, Math.abs(v));
  GAIN = SHOW === 'clip' ? 1 : nice(Math.max(0.05, m));
  IN_RGBA = toRGBA(extend(SRC, PAD, S.edge), 'clip');
  OUT_RGBA = toRGBA(OUT, SHOW, GAIN);
  ACC = null;
}
/** 計算し直して描く。カーネルが変わったときは係数・|H|・行の出し入れも */
function recompute(kchanged = false): void {
  if (!ready) return;
  compute();
  setPos(curPos());
  if (kchanged) kernelUI();
  render();
}
const shade = (v: number) => {
  const u = SHOW === 'clip' ? v : SHOW === 'abs' ? Math.abs(v) / GAIN : 0.5 + v / (2 * GAIN);
  return Math.round(Math.min(1, Math.max(0, u)) * 255);
};

/** 画像の外の座標（image.ts の idx と同じ決まり。0 のときは −1） */
function ix(i: number, n: number): number {
  if (i >= 0 && i < n) return i;
  if (S.edge === 'zero') return -1;
  if (S.edge === 'clamp') return i < 0 ? 0 : n - 1;
  if (S.edge === 'wrap') return ((i % n) + n) % n;
  const p = 2 * n;
  let j = ((i % p) + p) % p;
  if (j >= n) j = p - 1 - j;
  return j;
}
const px = (r: number, c: number) => {
  const rr = ix(r, H),
    cc = ix(c, W);
  return rr < 0 || cc < 0 ? 0 : SRC.v[rr * W + cc];
};

/* ---------- 入力ごとに配る: 入力の画素ごとにカーネルのコピーを足す（外の画素も配り終えると出力と同じ） ---------- */
let ACC: Float32Array | null = null,
  ACCQ = 0;
const kr = (): [number, number] => {
  const k = curK();
  return [(k.w - 1) / 2, (k.h - 1) / 2];
};
const EW = () => W + 2 * kr()[0],
  EH = () => H + 2 * kr()[1];
const scatter = () => S.view === 'in' && !isNC();
const total = () => (scatter() ? EW() * EH() : N);
const curPos = () => (scatter() ? S.q : S.pos);
function setPos(p: number): void {
  const v = Math.max(0, Math.min(total() - 1, p));
  if (scatter()) S.q = v;
  else S.pos = v;
}
/** 今の位置の画素（配るときは、外を含む入力の画素） */
function curRC(): [number, number] {
  const p = curPos();
  if (!scatter()) return [Math.floor(p / W), p % W];
  const [cx, cy] = kr(),
    ew = EW();
  return [Math.floor(p / ew) - cy, (p % ew) - cx];
}
function stamp(q: number, acc: Float32Array): void {
  const k = curK(),
    [cx, cy] = kr(),
    ew = EW(),
    sr = Math.floor(q / ew) - cy,
    sc = (q % ew) - cx,
    v = px(sr, sc);
  if (v === 0) return;
  for (let j = 0; j < k.h; j++)
    for (let i = 0; i < k.w; i++) {
      const g = k.v[j * k.w + i];
      if (!g) continue;
      const dy = j - cy,
        dx = i - cx,
        r = S.corr ? sr - dy : sr + dy,
        c = S.corr ? sc - dx : sc + dx;
      if (r >= 0 && r < H && c >= 0 && c < W) acc[r * W + c] += g * v;
    }
}
function accTo(q: number): Float32Array {
  if (!ACC || q < ACCQ - 1) {
    ACC = new Float32Array(N);
    ACCQ = 0;
  }
  while (ACCQ <= q) stamp(ACCQ++, ACC);
  return ACC;
}

/* ---------- 表記 ---------- */
const f2 = (v: number) => (Math.abs(v) < 5e-4 ? '0.00' : v.toFixed(2));
const f3 = (v: number) => (Math.abs(v) < 5e-4 ? '0.000' : v.toFixed(3));
/** カーネルの係数（整数はそのまま、小数は先頭の 0 を省く） */
const fw = (v: number) =>
  Math.abs(v) < 1e-9
    ? '0'
    : Math.abs(v - Math.round(v)) < 1e-6
      ? String(Math.round(v))
      : (Math.abs(v) < 0.1 ? v.toFixed(3) : v.toFixed(2)).replace(/^(-?)0\./, '$1.');
const gray = (b: number) => `rgb(${b},${b},${b})`;

/* ---------- 画像（1 枚に重ねる） ---------- */
const stage = $('#st'),
  cv = $<HTMLCanvasElement>('#cv'),
  ov = $('#ov'),
  loupe = $('#loupe'),
  ctx = cv.getContext('2d');
const IMD = ctx?.createImageData(PW, PH);
/** 走査した所までは出力、その先は入力。配るときは、配り始めた所から出力（足しかけの値） */
function paint(): void {
  if (!ctx || !IMD) return;
  const d = IMD.data;
  d.set(IN_RGBA);
  if (scatter()) {
    const acc = accTo(S.q),
      ew = EW();
    for (let r = 0; r < H; r++)
      for (let c = 0; c < W; c++) {
        if (r * ew + c > S.q) continue;
        const o = 4 * ((r + PAD) * PW + c + PAD),
          b = shade(acc[r * W + c]);
        d[o] = d[o + 1] = d[o + 2] = b;
      }
  } else {
    const lim = Math.min(S.pos, N - 1);
    for (let i = 0; i <= lim; i++) {
      const r = Math.floor(i / W),
        o = 4 * ((r + PAD) * PW + (i % W) + PAD);
      d[o] = OUT_RGBA[4 * i];
      d[o + 1] = OUT_RGBA[4 * i + 1];
      d[o + 2] = OUT_RGBA[4 * i + 2];
    }
  }
  ctx.putImageData(IMD, 0, 0);
}
function overlay(): void {
  const k = curK(),
    [r, c] = curRC();
  let s = `<rect class="ov-img" x="${PAD}" y="${PAD}" width="${W}" height="${H}"/>`;
  s += `<path class="ov-out" fill-rule="evenodd" d="M0 0H${PW}V${PH}H0Z M${PAD} ${PAD}V${PAD + H}H${PAD + W}V${PAD}Z"/>`;
  const sy = (scatter() ? Math.min(H - 1, Math.max(0, r + kr()[1])) : r) + 0.5;
  s += `<line class="ov-scan" x1="${PAD}" x2="${PAD + W}" y1="${PAD + sy}" y2="${PAD + sy}"/>`;
  s += `<rect class="ov-win${scatter() ? ' dash' : ''}" x="${PAD + c - (k.w - 1) / 2}" y="${PAD + r - (k.h - 1) / 2}" width="${k.w}" height="${k.h}"/>`;
  ov.innerHTML = s;
}

/* ---------- 窓に付く小さな拡大鏡 ---------- */
let loupeKey = '',
  loupeCells: HTMLElement[] = [];
/** 窓の中と、まわり 1 画素。マスの幅は cs。橙の四角がカーネルの範囲 */
function magnifier(cs: number): void {
  const k = curK(),
    [r0, c0] = curRC(),
    sh = Math.min(k.w, 9),
    sv = Math.min(k.h, 9),
    cols = sh + 2,
    rows = sv + 2,
    key = `${cols}x${rows}|${cs}`;
  if (loupeKey !== key) {
    loupeKey = key;
    const mg = document.createElement('div');
    mg.className = 'ic-mg';
    mg.style.gridTemplateColumns = `repeat(${cols},${cs}px)`;
    loupeCells = [];
    for (let i = 0; i < cols * rows; i++) {
      const c = document.createElement('div');
      c.className = 'mc';
      c.style.width = c.style.height = `${cs}px`;
      mg.appendChild(c);
      loupeCells.push(c);
    }
    const kov = document.createElement('div');
    kov.className = 'kov';
    Object.assign(kov.style, {
      left: `${1 + (cs + 1)}px`,
      top: `${1 + (cs + 1)}px`,
      width: `${sh * (cs + 1) - 1}px`,
      height: `${sv * (cs + 1) - 1}px`,
    });
    mg.appendChild(kov);
    loupe.querySelector('.ic-mg')?.remove();
    loupe.prepend(mg);
  }
  loupeCells.forEach((e, n) => {
    const r = r0 + Math.floor(n / cols) - (sv + 1) / 2,
      c = c0 + (n % cols) - (sh + 1) / 2;
    e.style.background = gray(Math.round(Math.min(1, Math.max(0, px(r, c))) * 255));
    e.classList.toggle('cen', r === r0 && c === c0);
  });
}
/** 再生中は窓が速く動いて追えないので、止めている間だけ出す */
function placeLoupe(): void {
  const show = !scatter() && !S.play;
  loupe.hidden = !show;
  if (!show) return;
  const sw = stage.clientWidth,
    sh = stage.clientHeight,
    cs = Math.max(5, Math.min(12, Math.round(sw / 48)));
  magnifier(cs);
  let s = loupe.querySelector<HTMLElement>('.lsum');
  if (!s) {
    s = document.createElement('div');
    s.className = 'lsum';
    loupe.appendChild(s);
  }
  const [r, c] = curRC();
  txt(s, `(${c}, ${r}) → ${f3(OUT.v[r * W + c] ?? 0)}`);
  const lw = loupe.offsetWidth,
    lh = loupe.offsetHeight,
    x = ((c + PAD) / PW) * sw,
    y = ((r + PAD) / PH) * sh;
  loupe.style.left = `${Math.min(sw - lw - 6, Math.max(6, x + 18))}px`;
  loupe.style.top = `${Math.min(sh - lh - 6, Math.max(6, y > sh / 2 ? y - lh - 14 : y + 14))}px`;
}

/* ---------- 窓の計算 ---------- */
const magBox = $('#mag');
/** 画素の板と、その上に浮かせたカーネルの板。板の回転は、畳み込みと相関を切り替えたときだけ動かす。途中で切り替えたら、その角度から折り返す */
let LAY: Layers | null = null,
  turnNow = -1,
  turnTo = -1,
  turnRaf = 0;
function layerFig(avail: number): void {
  const k = curK(),
    sc = scatter(),
    [r0, c0] = curRC(),
    sh = Math.min(k.w, 7),
    sv = Math.min(k.h, 7),
    cols = sh + 2,
    key = `${sh}x${sv}|${avail}`,
    to = !isMedian() && (sc ? S.corr : !S.corr) ? Math.PI : 0;
  let L = LAY;
  if (!L || L.key !== key) {
    L?.svg.remove();
    L = LAY = layers(sh, sv, avail, key);
    magBox.prepend(L.svg);
    cancelAnimationFrame(turnRaf);
    turnRaf = 0;
    turnNow = turnTo = to;
    L.turn(to);
  }
  if (turnTo !== to) {
    turnTo = to;
    cancelAnimationFrame(turnRaf);
    const from = turnNow,
      t0 = performance.now(),
      step = (t: number): void => {
        const x = RM.matches ? 1 : Math.min(1, Math.max(0, (t - t0) / 700)),
          e = 1 - (1 - x) ** 3;
        turnNow = x < 1 ? from + (to - from) * e : to;
        LAY?.turn(turnNow);
        turnRaf = x < 1 ? requestAnimationFrame(step) : 0;
      };
    turnRaf = requestAnimationFrame(step);
  }
  const acc = sc ? accTo(S.q) : null,
    ox = (k.w - sh) / 2,
    oy = (k.h - sv) / 2,
    num = (v: number) => (avail < 330 ? f2(v).replace(/^(-?)0\./, '$1.') : f2(v));
  L.svg.classList.toggle('icv-wl-in', sc);
  L.cells.forEach((e, n) => {
    const r = r0 + Math.floor(n / cols) - (sv + 1) / 2,
      c = c0 + (n % cols) - (sh + 1) / 2,
      inside = r >= 0 && r < H && c >= 0 && c < W,
      v = acc ? (inside ? acc[r * W + c] : 0) : px(r, c),
      b = acc ? (inside ? shade(v) : 128) : Math.round(Math.min(1, Math.max(0, v)) * 255);
    e.p.style.fill = gray(b);
    e.t.style.fill = b > 118 ? '#101418' : '#f2f4f5';
    e.h.style.display = inside ? 'none' : '';
    txt(e.t, sc && !inside ? '' : num(v));
  });
  let mx = 0;
  for (const v of k.v) mx = Math.max(mx, Math.abs(v));
  const v0 = sc ? px(r0, c0) : 1;
  let len = 0;
  L.plate.forEach((e, n) => {
    const w = k.v[(Math.floor(n / sh) + oy) * k.w + (n % sh) + ox],
      v = w * v0;
    e.p.style.setProperty('--a', `${Math.round(isMedian() ? 0 : (Math.abs(w) / (mx || 1)) * 62)}%`);
    e.p.classList.toggle('icv-neg', w < 0);
    const t = isMedian() ? '' : fw(sc ? Math.round(v * 1000) / 1000 : v);
    len = Math.max(len, t.length);
    txt(e.t, t);
  });
  /* 負の小数（-.055 など）が並ぶときは、隣の数値とつながって見えないよう字間を詰める */
  L.svg.classList.toggle('icv-wl-tight', len > 4 && sh > 5);
}
function windowPanel(): void {
  const k = curK(),
    avail = Math.min(420, (magBox.clientWidth || 360) - 2);
  /* 図の高さはカーネルの大きさで変わる。この幅でいちばん高くなるときの高さを取っておく（CSS の --mg-h） */
  let h0 = 0;
  for (const n of [1, 3, 5, 7]) h0 = Math.max(h0, layerSize(n, n, avail).h);
  magBox.style.setProperty('--mg-h', `${Math.ceil(h0)}px`);
  layerFig(avail);
  let t = magBox.querySelector<HTMLElement>('.terms'),
    s = magBox.querySelector<HTMLElement>('.sumline');
  if (!t || !s) {
    t = document.createElement('div');
    t.className = 'terms';
    s = document.createElement('div');
    s.className = 'sumline';
    magBox.append(t, s);
  }
  const [r, c] = curRC(),
    y = OUT.v[r * W + c] ?? 0,
    pxb = (b: number) => `<span class="px" style="background:${gray(b)}"></span>`;
  if (scatter()) {
    const v = px(r, c);
    /* 積の表は消しても場所を残す（配る見方に替えても下を動かさない） */
    t.style.visibility = 'hidden';
    html(
      s,
      `<span>入力 (${c}, ${r})</span>${pxb(Math.round(Math.min(1, Math.max(0, v)) * 255))}<b>${f2(v)}</b><span>× カーネル${S.corr ? '（反転）' : ''}</span><span class="eq">→</span><span>出力に足す</span>`,
    );
    return;
  }
  t.style.visibility = '';
  if (isMedian()) {
    const vals: number[] = [],
      h = (V.m - 1) / 2;
    for (let j = -h; j <= h; j++) for (let i = -h; i <= h; i++) vals.push(px(r + j, c + i));
    vals.sort((a, b) => a - b);
    const mid = (vals.length - 1) / 2,
      shown = vals.length > 9 ? vals.slice(mid - 4, mid + 5) : vals;
    t.className = 'terms med';
    t.style.gridTemplateColumns = '';
    html(
      t,
      `${vals.length > 9 ? `<em>小さい ${mid - 4} 個</em>` : ''}${shown.map((v, i) => `<span${(vals.length > 9 ? i === 4 : i === mid) ? ' class="on"' : ''}>${f2(v)}</span>`).join('')}${vals.length > 9 ? `<em>大きい ${mid - 4} 個</em>` : ''}`,
    );
    html(s, `<span>${vals.length} 個の中央値</span><span class="eq">=</span>${pxb(shade(y))}<b>${f3(y)}</b>`);
    return;
  }
  const T = terms(SRC, k, r, c, S.edge, S.corr),
    tw = Math.min(k.w, 5),
    th = Math.min(k.h, 5),
    tx = (k.w - tw) / 2,
    ty = (k.h - th) / 2;
  t.className = 'terms';
  t.style.gridTemplateColumns = `repeat(${tw},minmax(0,1fr))`;
  let h = '';
  for (let j = 0; j < th; j++)
    for (let i = 0; i < tw; i++) {
      const n = (j + ty) * k.w + i + tx;
      h += `<span class="${k.v[n] === 0 ? 'z' : ''}">${fw(k.v[n])}×${f2(T.xs[n])}</span>`;
    }
  html(t, h);
  const big = k.w > 5 || k.h > 5 ? '（表は中央 5×5）' : '';
  if (isGrad()) {
    const gy = terms(SRC, kernel('sobely'), r, c, S.edge, S.corr).sum;
    html(
      s,
      `<span><i>G</i>x ${f3(T.sum)}</span><span><i>G</i>y ${f3(gy)}</span><span class="eq">→</span><span>√(<i>G</i>x² + <i>G</i>y²)</span>${pxb(shade(y))}<b>${f3(y)}</b>`,
    );
  } else html(s, `<span>Σ 係数 × 画素値${big}</span><span class="eq">=</span>${pxb(shade(y))}<b>${f3(T.sum)}</b>`);
}

/* ---------- カーネルの係数と |H| ---------- */
const kgBox = $('#kg'),
  kmeta = $('#o-km'),
  kreset = $<HTMLButtonElement>('#b-kreset'),
  cvH = $<HTMLCanvasElement>('#cv-h'),
  hcap = $('#o-hcap');
let kgKey = '';
let bars: Bar[] = [],
  barH = 0;
function editK(n: number, v: number): void {
  if (isMedian()) return;
  const base = curK();
  S.kern = S.kern ?? { w: base.w, h: base.h, v: Float32Array.from(base.v) };
  const nv = Math.round(v * 8) / 8;
  if (S.kern.v[n] === nv) return;
  S.kern.v[n] = nv;
  knCh.set('' as KindName);
  recompute(true);
}
/** 係数のマスに、上下のドラッグと矢印キーの編集を付ける */
function bindCell(c: SVGGElement, n: number): void {
  c.setAttribute('tabindex', '0');
  c.dataset.n = String(n);
  c.setAttribute('role', 'spinbutton');
  let y0: number | null = null,
    v0 = 0;
  c.addEventListener('pointerdown', (ev) => {
    const e = ev as PointerEvent;
    c.setPointerCapture(e.pointerId);
    y0 = e.clientY;
    v0 = curK().v[n];
  });
  c.addEventListener('pointermove', (ev) => {
    const e = ev as PointerEvent;
    if (y0 != null && Math.abs(e.clientY - y0) > 3) editK(n, v0 + (y0 - e.clientY) / 40);
  });
  const up = () => {
    y0 = null;
  };
  c.addEventListener('pointerup', up);
  c.addEventListener('pointercancel', up);
  c.addEventListener('keydown', (ev) => {
    const e = ev as KeyboardEvent;
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    editK(n, curK().v[n] + (e.key === 'ArrowUp' ? 0.125 : -0.125));
  });
}
function kernelGrid(): void {
  const k = curK(),
    sh = Math.min(k.w, 7),
    sv = Math.min(k.h, 7),
    ox = (k.w - sh) / 2,
    oy = (k.h - sv) / 2,
    key = `${k.w}x${k.h}`;
  if (kgKey !== key) {
    kgKey = key;
    kgBox.innerHTML = '';
    ({ bars, hmax: barH } = barTable(kgBox, sh, sv, Math.min(346, kgBox.parentElement?.clientWidth ?? 340)));
    bars.forEach((e, q) => {
      bindCell(e.g, (Math.floor(q / sh) + oy) * k.w + (q % sh) + ox);
    });
  }
  let mx = 0;
  for (const v of k.v) mx = Math.max(mx, Math.abs(v));
  let len = 0;
  bars.forEach((e) => {
    const n = Number(e.g.dataset.n),
      v = isMedian() ? 0 : k.v[n],
      a = Math.abs(v) / (mx || 1);
    e.set(Math.abs(v) < 1e-9 ? 0 : Math.sign(v) * barH * a);
    e.g.style.setProperty('--a', `${Math.round(18 + 82 * a)}%`);
    e.g.classList.toggle('icv-zero', Math.abs(v) < 1e-9);
    e.g.classList.toggle('icv-hi', a > 0.42);
    const t = isMedian() ? '·' : fw(v);
    len = Math.max(len, t.length);
    txt(e.text, t);
    e.g.setAttribute('aria-label', `${Math.floor(n / k.w) + 1} 行 ${(n % k.w) + 1} 列`);
    e.g.setAttribute('aria-valuenow', String(v));
    e.g.toggleAttribute('aria-disabled', isMedian());
  });
  kgBox.classList.toggle('icv-kb-tight', len > 4 && sh > 5);
}
function kernelUI(): void {
  const k = curK();
  kernelGrid();
  const sep = isMedian() ? null : separate(k);
  let m: string[];
  if (isMedian()) m = [`${k.w}×${k.h} の窓`, '中央値', '非線形'];
  else if (isGrad()) m = ['Sobel x・y', '√(Gx² + Gy²)', '非線形'];
  else {
    const n = k.w * k.h,
      ops = sep && n > 9 ? `積和 ${k.w + k.h} 回/画素（直接なら ${n} 回）` : `積和 ${n} 回/画素`;
    m = [
      `${k.w}×${k.h}${k.w > 7 || k.h > 7 ? '（中央 7×7）' : ''}`,
      `係数の和 ${fw(ksum(k))}`,
      sep ? '分離可能' : '分離不可',
      ops,
    ];
  }
  /* 区切りの所でだけ折り返す */
  html(kmeta, m.map((x) => `<span>${x}</span>`).join(' · '));
  kreset.disabled = !S.kern;
  /* 数値の行は例のカーネルのときだけ */
  for (const p of PARAMS) $(`#p-${p.k}`).hidden = !!S.kern || !(USES[S.kn] ?? []).includes(p.k as ParamKey);
  viewCh.disable('in', isNC());
  paintH();
  txt($('#o-op'), isMedian() ? 'メディアン' : isGrad() ? '勾配強度' : S.corr ? '相関' : '畳み込み');
}
/** カーネルの周波数特性 |H|（0 の周波数を中央に、直線の目盛り） */
function paintH(): void {
  const g = cvH.getContext('2d');
  if (!g) return;
  const n = 64,
    hk = isNC() ? null : kspec(curK(), n),
    r = Math.min(3, devicePixelRatio || 1),
    w = Math.round(cvH.clientWidth * r),
    h = Math.round(cvH.clientHeight * r);
  let top = 1;
  if (hk) for (const v of hk) top = Math.max(top, v);
  if (cvH.width !== w || cvH.height !== h) {
    cvH.width = w;
    cvH.height = h;
  }
  surface(g, w, h, hk, n, top);
  txt(hcap, hk ? `周波数特性 |H|（上端 = ${top === 1 ? '1' : f2(top)}）` : '|H| なし（非線形）');
}

/* ---------- まとめて描く ---------- */
const trk = $('#trk'),
  trkF = $('#trk-f'),
  trkT = $('#trk-t'),
  ppBtn = $('#b-pp'),
  oPl = $('#o-pl'),
  oY = $('#o-y'),
  sShow = $('#s-show'),
  sLg = $('#s-lg'),
  sSt = $('#s-st');
function render(): void {
  paint();
  overlay();
  placeLoupe();
  windowPanel();
  const [r, c] = curRC(),
    p = curPos() / Math.max(1, total() - 1);
  html(oPl, scatter() ? `入力 <b>(${c}, ${r})</b>` : `画素 <b>(${c}, ${r})</b>`);
  txt(oY, scatter() ? '—' : f3(OUT.v[r * W + c] ?? 0));
  txt(sShow, SHOW === 'clip' ? '0〜1' : SHOW === 'abs' ? `0〜${GAIN}` : `±${GAIN}（0 が灰色）`);
  txt(sLg, scatter() ? '線より上: 途中の出力　下: 入力' : '線より上: 出力　下: 入力');
  txt(sSt, S.view === 'in' && isNC() ? '「入力ごとに配る」を使えるのは線形のカーネルだけです' : '');
  trkF.style.width = `${p * 100}%`;
  trkT.style.left = `${p * 100}%`;
  trk.setAttribute('aria-valuenow', String(Math.round(p * 100)));
  trk.setAttribute('aria-valuetext', `${scatter() ? '入力' : '画素'} (${c}, ${r})`);
  ppBtn.classList.toggle('on', S.play);
  ppBtn.setAttribute('aria-label', S.play ? '一時停止' : '再生');
  ppBtn.title = S.play ? '一時停止' : '再生';
}

/* ---------- 入力 ---------- */
const P = new ParamGroup<ParamKey>(PARAMS, (v) => {
  V = v;
  recompute(true);
});
V = P.values();
/** 画像として読めなかったファイルと、取得できなかった月面の画像のメッセージ */
const mFile = $('#m-file');
/** ファイルを選ぶか、手持ちでない画像の種類を押すか、手描きで描くたびに増やす。その後に届いた前の読み込みは、成功も失敗も画面に出さない */
let picked = 0;
/** 選んだファイルを読めなかったメッセージを表示している。後から届いた同梱の画像の失敗で消さない */
let unread = false;
/** 取得できなかった画像。選んでいる間は、代わりの画像を表示していることを知らせる */
const failed = { chart: false, moon: false };
function failNote(): void {
  const alt = failed.chart ? '点と線の絵' : 'テスト画像';
  if (S.src === 'moon' && failed.moon)
    mFile.textContent = `月面の画像を取得できませんでした。代わりに${alt}を表示しています。`;
  if (S.src === 'chart' && failed.chart)
    mFile.textContent = `テスト画像を取得できませんでした。代わりに${alt}を表示しています。`;
}
const srcCh = new Choice<SrcName>($('#p-src'), (v) => {
  if (v === 'own') {
    /* 画像を読めるまで、選択は前のまま。選択の窓は下の bindFileInput が開く */
    srcCh.set(S.src);
    return;
  }
  S.src = v;
  $('#g-brush').hidden = v !== 'draw';
  useSrc();
  recompute();
});
/* 手持ちでない画像の種類を押したら、読み込みを取り消してメッセージを消す。選んでいる種類の押し直しは Choice が知らせないので、押下で受ける */
$('#p-src').addEventListener('click', (e) => {
  const v = (e.target as Element).closest<HTMLElement>('button[data-v]')?.dataset.v;
  if (!v || v === 'own') return;
  picked++;
  mFile.textContent = '';
  unread = false;
  failNote();
});
const edgeCh = new Choice<Edge>($('#p-edge'), (v) => {
  S.edge = v;
  recompute();
});
const knCh = new Choice<KindName>($('#p-kn'), (v) => {
  if (!v) return;
  S.kn = v;
  S.kern = null;
  kgKey = '';
  if (scatter()) S.q = 0;
  recompute(true);
});
const viewCh = new Choice<'out' | 'in'>($('#p-view'), (v) => {
  S.view = v;
  S.q = 0;
  ACC = null;
  S.play = !RM.matches;
  render();
});
new Choice<'pick' | 'w' | 'k'>($('#p-brush'), (v) => {
  S.brush = v;
});
const spdCh = new Choice<string>($('#p-spd'));
S.edge = edgeCh.value;
S.kn = knCh.value || 'gauss';

function ownImage(f: File): void {
  const id = ++picked;
  mFile.textContent = '';
  unread = false;
  const fail = (): void => {
    if (id !== picked) return;
    mFile.textContent = `${f.name} を画像として読めませんでした。`;
    unread = true;
  };
  if (!f.type.startsWith('image/')) {
    fail();
    return;
  }
  loadImageElement(f).then((im) => {
    if (id !== picked) return;
    SRCIMG.own = cover(im);
    S.src = 'own';
    srcCh.set('own');
    $('#g-brush').hidden = true;
    useSrc();
    recompute();
  }, fail);
}
/* 選んでいるボタンを押しても Choice は知らせないので、選択のダイアログはボタンから直接開く */
bindFileInput($('#p-src button[data-v="own"]'), $<HTMLInputElement>('#fileIn'), [stage], ownImage, {
  strictDrag: false,
});
$('#b-clear').addEventListener('click', () => {
  picked++;
  SRCIMG.draw = drawImg();
  useSrc();
  recompute();
});
const opCh = new Choice<'conv' | 'corr'>($('#p-op'), (v) => {
  S.corr = v === 'corr';
  recompute(true);
});
S.corr = opCh.value === 'corr';
kreset.addEventListener('click', () => {
  S.kern = null;
  kgKey = '';
  knCh.set(S.kn);
  recompute(true);
});

/* 走査の操作 */
$('#b-pp').addEventListener('click', () => {
  S.play = !S.play;
  if (S.play && curPos() >= total() - 1) setPos(0);
  carry = 0;
  render();
});
$('#b-home').addEventListener('click', () => {
  S.play = false;
  setPos(0);
  render();
});
$('#b-step').addEventListener('click', () => {
  S.play = false;
  setPos(curPos() + 1);
  render();
});
function seek(e: PointerEvent): void {
  const b = trk.getBoundingClientRect();
  S.play = false;
  setPos(Math.round(Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)) * (total() - 1)));
  render();
}
trk.addEventListener('pointerdown', (e) => {
  trk.setPointerCapture(e.pointerId);
  seek(e);
});
trk.addEventListener('pointermove', (e) => {
  if (trk.hasPointerCapture(e.pointerId)) seek(e);
});
/** 矢印キーで動かす: ← → は 1 画素、↑ ↓ は 1 行 */
function keyMove(e: KeyboardEvent): void {
  const row = scatter() ? EW() : W,
    d: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -row,
      ArrowDown: row,
      PageUp: -16 * row,
      PageDown: 16 * row,
    };
  let p: number | null = null;
  if (e.key in d) p = curPos() + d[e.key];
  else if (e.key === 'Home') p = 0;
  else if (e.key === 'End') p = total() - 1;
  if (p == null) return;
  e.preventDefault();
  S.play = false;
  setPos(p);
  render();
}
trk.addEventListener('keydown', keyMove);
stage.addEventListener('keydown', keyMove);

/* 画像を押すとその画素へ（手描きでは白・黒で塗る） */
function at(e: PointerEvent): [number, number] {
  const b = cv.getBoundingClientRect();
  return [
    Math.floor(((e.clientY - b.top) / b.height) * PH) - PAD,
    Math.floor(((e.clientX - b.left) / b.width) * PW) - PAD,
  ];
}
function pick(e: PointerEvent): void {
  const [r, c] = at(e);
  if (S.src === 'draw' && S.brush !== 'pick') {
    picked++;
    const v = S.brush === 'w' ? 1 : 0.08;
    for (let j = 0; j < 2; j++)
      for (let i = 0; i < 2; i++)
        if (r + j >= 0 && r + j < H && c + i >= 0 && c + i < W) SRC.v[(r + j) * W + c + i] = v;
    recompute();
    return;
  }
  if (r < 0 || r >= H || c < 0 || c >= W) return;
  S.play = false;
  if (scatter()) {
    const [cx, cy] = kr();
    S.q = (r + cy) * EW() + c + cx;
  } else S.pos = r * W + c;
  render();
}
cv.addEventListener('pointerdown', (e) => {
  cv.setPointerCapture(e.pointerId);
  pick(e);
});
cv.addEventListener('pointermove', (e) => {
  if (cv.hasPointerCapture(e.pointerId)) pick(e);
});

/* ---------- 走査 ---------- */
let carry = 0;
function tick(dt: number): void {
  if (S.play) {
    carry += dt * (SPEEDS.find((s) => s[0] === spdCh.value)?.[2] ?? 900);
    const n = Math.floor(carry);
    carry -= n;
    if (n > 0) {
      const p = curPos() + n;
      if (p >= total() - 1) S.play = false;
      setPos(p);
      render();
    }
  }
}
let rsz = 0,
  rw = 0;
new ResizeObserver(([e]) => {
  /* 幅が変わったときだけ（中身で高さが変わるたびには作り直さない） */
  if (Math.abs(e.contentRect.width - rw) < 1) return;
  rw = e.contentRect.width;
  cancelAnimationFrame(rsz);
  rsz = requestAnimationFrame(() => {
    kgKey = '';
    if (ready) {
      kernelGrid();
      paintH();
      render();
    }
  });
}).observe($('.tgrid'));

useSrc();
ready = true;
recompute(true);
frameLoop(tick, { maxDt: 0.05 }).start();
/** 同梱の画像を読み、表示する画像が変われば描き直す（月面が届くまではテスト画像を表示している） */
function bundled(k: 'chart' | 'moon', file: string): void {
  loadImage(
    `${BASE}image-convolution/${file}`,
    (im) => {
      SRCIMG[k] = cover(im);
      const was = SRC;
      useSrc();
      if (SRC !== was) recompute();
    },
    () => {
      failed[k] = true;
      if (!unread) failNote();
    },
  );
}
bundled('chart', 'chart.webp');
bundled('moon', 'moon.jpg');
