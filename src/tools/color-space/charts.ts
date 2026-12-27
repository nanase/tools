/**
 * 色度図・分布・画像の上のマークを描く。追加した色のマークと番号のラベルは、立体・色度図・分布・画像で同じ形にする（stage.ts も使う）
 */
import {
  clamp01,
  GAMUTS,
  gam,
  hsv2rgb,
  lab2linrgb,
  M_XR,
  mul,
  oklab2linrgb,
  rgb2hex,
  rgb2oklab,
  rgb2xy,
  type Vec3,
  W65,
} from './color';
import { dominant, LOCUS } from './locus';
import { GRAYC, histogram, snapRange } from './pixels';
import { heightOf, hueIn, type Space } from './solid';
import { FIG, type Img, type St, TXT, TXT2 } from './state';

/** 図の目盛りの文字の大きさ（CSS の px） */
export const TICK = 11.5;
/** 図の文字の書体（site.css の --mono・--sans。始めに読む） */
export const font = { mono: 'monospace', sans: 'sans-serif' };
export function readFonts(): void {
  const s = getComputedStyle(document.body);
  font.mono = s.getPropertyValue('--mono').trim() || font.mono;
  font.sans = s.getPropertyValue('--sans').trim() || font.sans;
}

type Box = [number, number, number, number];
const overlap = (b: Box, q: Box): boolean => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1];

/**
 * 番号のラベルの場所。前のラベルと重ならないよう右上・右下・左上・左下の順で探し、だめなら外へずらす。
 * s は画素の倍率、cw・ch は図の大きさ、avoid は避ける箱
 */
export function layTags(
  items: readonly { x: number; y: number; sel: boolean }[],
  s: number,
  cw: number,
  ch: number,
  avoid: readonly Box[] = [],
): [number, number][] {
  const boxes = avoid.slice();
  return items.map((it) => {
    const r = (it.sel ? 8 : 6) * s;
    let best: [number, number, Box] | null = null,
      first: [number, number, Box] | null = null;
    for (let k = 0; k < 6 && !best; k++)
      for (const [ux, uy] of [
        [1, -1],
        [1, 1],
        [-1, -1],
        [-1, 1],
      ]) {
        const tx = it.x + ux * (r + 9 * s + k * 16 * s),
          ty = it.y + uy * (r + 4 * s),
          b: Box = [tx - 7 * s, ty - 8 * s, tx + 7 * s, ty + 8 * s];
        if (b[0] < 0 || b[2] > cw || b[1] < 0 || b[3] > ch) continue;
        if (!first) first = [tx, ty, b];
        if (!boxes.some((q) => overlap(b, q))) {
          best = [tx, ty, b];
          break;
        }
      }
    const got = best ?? first ?? [it.x + r + 9 * s, it.y - r - 4 * s, [0, 0, 0, 0] as Box];
    boxes.push(got[2]);
    return [got[0], got[1]];
  });
}

/** 追加した色のマークと番号のラベル。hid は面や断面に隠れたマークで、破線の輪だけを薄く描く */
export function marker(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  n: number,
  rgb: Vec3,
  sel: boolean,
  s: number,
  hid: boolean,
  tag: [number, number],
): void {
  const r = (sel ? 8 : 6) * s;
  c.save();
  if (hid) {
    c.globalAlpha = 0.85;
    c.setLineDash([2.5 * s, 2 * s]);
    c.beginPath();
    c.arc(x, y, r + 0.6 * s, 0, 7);
    c.lineWidth = 3 * s;
    c.strokeStyle = 'rgba(0,0,0,.6)';
    c.stroke();
    c.lineWidth = 1.4 * s;
    c.strokeStyle = '#fff';
    c.stroke();
    c.setLineDash([]);
    c.globalAlpha = 0.6;
  } else {
    c.beginPath();
    c.arc(x, y, r + 2.5 * s, 0, 7);
    c.fillStyle = '#111';
    c.fill();
    c.beginPath();
    c.arc(x, y, r + 1.2 * s, 0, 7);
    c.fillStyle = sel ? '#fff' : '#cfd3d6';
    c.fill();
    c.beginPath();
    c.arc(x, y, r - 0.6 * s, 0, 7);
    c.fillStyle = rgb2hex(...rgb);
    c.fill();
  }
  c.font = `700 ${11 * s}px ${font.mono}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const [tx, ty] = tag;
  c.fillStyle = 'rgba(17,17,17,.85)';
  c.fillRect(tx - 7 * s, ty - 8 * s, 14 * s, 16 * s);
  c.fillStyle = '#fff';
  c.fillText(String(n + 1), tx, ty + 0.5 * s);
  c.restore();
}

/* ---------- 色度図 ---------- */

/** 色度図の範囲 */
const XR = [-0.09, 0.8],
  YR = [-0.03, 0.9];
export interface XyMap {
  s: number;
  x: (v: number) => number;
  y: (v: number) => number;
  ix: (px: number) => number;
  iy: (py: number) => number;
}
export function xyMap(W: number, H: number, d: number): XyMap {
  const l = 34 * d,
    b = 26 * d,
    t = 10 * d,
    r = 10 * d,
    s = Math.min((W - l - r) / (XR[1] - XR[0]), (H - t - b) / (YR[1] - YR[0]));
  return {
    s,
    x: (x) => l + (x - XR[0]) * s,
    y: (y) => H - b - (y - YR[0]) * s,
    ix: (px) => (px - l) / s + XR[0],
    iy: (py) => (H - b - py) / s + YR[0],
  };
}

/** 色度の点を結ぶ道（beginPath の後に呼ぶ） */
function pathTo(c: CanvasRenderingContext2D, M: XyMap, pts: readonly (readonly number[])[]): void {
  pts.forEach(([x, y], k) => {
    if (k) c.lineTo(M.x(x), M.y(y));
    else c.moveTo(M.x(x), M.y(y));
  });
}

/** 軌跡の内を、その色度の色（明るさは最大にそろえ、sRGB の外は切り詰め）で塗った画像。暗くして背景に使う */
export function horseshoe(W: number, H: number, M: XyMap): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d') as CanvasRenderingContext2D,
    d = g.createImageData(W, H),
    p = d.data;
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const x = M.ix(i + 0.5),
        y = M.iy(j + 0.5);
      if (y <= 0.001 || x < 0 || x + y > 1) continue;
      const rgb = mul(M_XR, x / y, 1, (1 - x - y) / y).map((v) => Math.max(0, v)),
        mx = Math.max(...rgb),
        o = (j * W + i) * 4;
      for (let k = 0; k < 3; k++) p[o + k] = gam(rgb[k] / mx) * 255;
      p[o + 3] = 255;
    }
  g.putImageData(d, 0, 0);
  g.globalCompositeOperation = 'destination-in';
  g.beginPath();
  pathTo(g, M, LOCUS);
  g.closePath();
  g.fill();
  return c;
}

/** 色度図を描く。drag はドラッグ中の範囲（無ければ選んだ範囲） */
export function drawXY(
  c: CanvasRenderingContext2D,
  W: number,
  H: number,
  d: number,
  M: XyMap,
  shoe: HTMLCanvasElement,
  st: St,
  im: Img,
  drag: { x0: number; y0: number; x1: number; y1: number } | null,
): void {
  c.fillStyle = FIG;
  c.fillRect(0, 0, W, H);
  /* 目盛り */
  c.font = `${TICK * d}px ${font.mono}`;
  c.fillStyle = TXT2;
  c.strokeStyle = 'rgba(214,217,220,.08)';
  c.lineWidth = d;
  for (let k = 0; k <= 8; k++) {
    const v = k / 10;
    c.beginPath();
    c.moveTo(M.x(v), M.y(YR[0]));
    c.lineTo(M.x(v), M.y(0.9));
    c.stroke();
    c.textAlign = 'center';
    c.textBaseline = 'top';
    c.fillText(v.toFixed(1), M.x(v), M.y(YR[0]) + 6 * d);
  }
  for (let k = 0; k <= 9; k++) {
    const v = k / 10;
    c.beginPath();
    c.moveTo(M.x(XR[0]), M.y(v));
    c.lineTo(M.x(0.8), M.y(v));
    c.stroke();
    c.textAlign = 'right';
    c.textBaseline = 'middle';
    c.fillText(v.toFixed(1), M.x(XR[0]) - 5 * d, M.y(v));
  }
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  c.fillText('x', M.x(0.8) - 10 * d, M.y(YR[0]) - 5 * d);
  c.fillText('y', M.x(XR[0]) + 5 * d, M.y(0.9) + 12 * d);
  c.globalAlpha = st.mask ? 0.22 : 0.32;
  c.drawImage(shoe, 0, 0);
  c.globalAlpha = 1;
  /* スペクトルの軌跡と純紫軌跡、波長の目盛り */
  const last = LOCUS[LOCUS.length - 1];
  c.strokeStyle = 'rgba(230,232,228,.85)';
  c.lineWidth = 1.4 * d;
  c.beginPath();
  pathTo(c, M, LOCUS);
  c.stroke();
  c.setLineDash([2 * d, 3 * d]);
  c.beginPath();
  c.moveTo(M.x(LOCUS[0][0]), M.y(LOCUS[0][1]));
  c.lineTo(M.x(last[0]), M.y(last[1]));
  c.stroke();
  c.setLineDash([]);
  c.font = `${TICK * d}px ${font.mono}`;
  c.fillStyle = 'rgba(230,232,228,.85)';
  c.textBaseline = 'middle';
  for (let nm = 450; nm <= 650; nm += 10) {
    const i = nm - 380,
      [x, y] = LOCUS[i],
      a = LOCUS[Math.max(0, i - 2)],
      b = LOCUS[Math.min(LOCUS.length - 1, i + 2)];
    let nx = b[1] - a[1],
      ny = -(b[0] - a[0]);
    const l = Math.hypot(nx, ny) || 1;
    nx /= l;
    ny /= l;
    /* 外向き（白色点の反対側）にそろえる */
    if ((x - W65[0]) * nx + (y - W65[1]) * ny < 0) {
      nx = -nx;
      ny = -ny;
    }
    const big = nm % 20 === 0 && nm >= 460 && nm <= 620,
      len = (big ? 6 : 3.5) * d;
    const X0 = M.x(x),
      Y0 = M.y(y),
      ux = nx * M.s,
      uy = -ny * M.s,
      ul = Math.hypot(ux, uy),
      dx = ux / ul,
      dy = uy / ul;
    c.beginPath();
    c.moveTo(X0, Y0);
    c.lineTo(X0 + dx * len, Y0 + dy * len);
    c.stroke();
    if (big) {
      c.textAlign = dx > 0.3 ? 'left' : dx < -0.3 ? 'right' : 'center';
      c.fillText(String(nm), X0 + dx * (len + 4 * d), Y0 + dy * (len + 5 * d));
    }
  }
  /* 色域の三角 */
  for (const G of GAMUTS) {
    c.setLineDash(G.dash.map((v) => v * d));
    c.lineWidth = 1.3 * d;
    c.strokeStyle = G.dash.length ? 'rgba(230,232,228,.6)' : 'rgba(255,255,255,.9)';
    c.beginPath();
    pathTo(c, M, G.prim);
    c.closePath();
    c.stroke();
  }
  c.setLineDash([]);
  /* 画像の画素。選んだ画素は縁を付けて上に描く */
  const P = im.P,
    m = st.mask,
    r0 = 1.3 * d,
    r1 = 1.9 * d;
  const css = (i: number): string => rgb2hex(P.rgb[i * 3], P.rgb[i * 3 + 1], P.rgb[i * 3 + 2]);
  for (const i of im.xy) {
    if (m?.[i] || Number.isNaN(P.X[i])) continue;
    c.globalAlpha = m ? 0.12 : 0.85;
    c.fillStyle = css(i);
    c.fillRect(M.x(P.X[i]) - r0, M.y(P.Y[i]) - r0, 2 * r0, 2 * r0);
  }
  c.globalAlpha = 1;
  if (m)
    for (const i of im.xy)
      if (m[i] && !Number.isNaN(P.X[i])) {
        const X = M.x(P.X[i]),
          Y = M.y(P.Y[i]);
        c.fillStyle = '#000';
        c.fillRect(X - r1 - d * 0.7, Y - r1 - d * 0.7, 2 * r1 + d * 1.4, 2 * r1 + d * 1.4);
        c.fillStyle = css(i);
        c.fillRect(X - r1, Y - r1, 2 * r1, 2 * r1);
      }
  /* 選んでいる行の色の主波長（D65 から引いた線と、軌跡に当たった点） */
  const sc = st.cols[st.sel];
  if (sc) dominantLine(c, M, d, sc.rgb);
  /* 選んだ範囲 */
  const R = drag ?? (st.selK?.k === 'xy' ? st.selK : null);
  if (R) {
    const x0 = M.x(Math.min(R.x0, R.x1)),
      x1 = M.x(Math.max(R.x0, R.x1)),
      y0 = M.y(Math.max(R.y0, R.y1)),
      y1 = M.y(Math.min(R.y0, R.y1));
    c.setLineDash([4 * d, 3 * d]);
    c.strokeStyle = '#fff';
    c.lineWidth = 1.2 * d;
    c.strokeRect(x0, y0, x1 - x0, y1 - y0);
    c.setLineDash([]);
  }
  const its: { n: number; rgb: Vec3; x: number; y: number; sel: boolean }[] = [];
  st.cols.forEach((col, n) => {
    const p = rgb2xy(...col.rgb);
    if (p) its.push({ n, rgb: col.rgb, x: M.x(p[0]), y: M.y(p[1]), sel: n === st.sel });
  });
  /* D65 のマークは追加した色のマークの上に描く（白や灰色のマークと重なっても白色点と分かるよう、十字をマークの外まで伸ばす） */
  const wx = M.x(W65[0]),
    wy = M.y(W65[1]),
    wl: Box = [wx - 34 * d, wy + 4 * d, wx - 4 * d, wy + 18 * d];
  const tags = layTags(its, d, W, H, [wl]);
  /* 選んでいる行のマークを最後（いちばん上）に描く */
  for (const k of its.map((_, k) => k).sort((a, b) => Number(its[a].sel) - Number(its[b].sel)))
    marker(c, its[k].x, its[k].y, its[k].n, its[k].rgb, its[k].sel, d, false, tags[k]);
  c.lineCap = 'round';
  for (const [w, col] of [
    [3.2 * d, '#000'],
    [1.4 * d, '#fff'],
  ] as const) {
    c.lineWidth = w;
    c.strokeStyle = col;
    c.beginPath();
    c.moveTo(wx - 12 * d, wy);
    c.lineTo(wx + 12 * d, wy);
    c.moveTo(wx, wy - 12 * d);
    c.lineTo(wx, wy + 12 * d);
    c.stroke();
  }
  c.lineCap = 'butt';
  c.beginPath();
  c.arc(wx, wy, 3 * d, 0, 7);
  c.fillStyle = '#fff';
  c.fill();
  c.lineWidth = 1.4 * d;
  c.strokeStyle = '#000';
  c.stroke();
  c.font = `${TICK * d}px ${font.mono}`;
  c.textAlign = 'right';
  c.textBaseline = 'top';
  c.fillStyle = 'rgba(27,27,27,.75)';
  c.fillRect(wl[0], wl[1], wl[2] - wl[0], wl[3] - wl[1]);
  c.fillStyle = TXT;
  c.fillText('D65', wl[2] - 2 * d, wl[1] + 1.5 * d);
}

/**
 * 主波長の線。D65 から色の点を通って軌跡に当たる所までを細い線で引き、当たった点と波長を書く。
 * 補色主波長（純紫軌跡の側の色）は、色の点から D65 を通って逆向きに当たる所までを破線で引く
 */
function dominantLine(c: CanvasRenderingContext2D, M: XyMap, d: number, rgb: Vec3): void {
  const p = rgb2xy(...rgb),
    dm = p && dominant(p[0], p[1]);
  if (!p || !dm) return;
  const wx = M.x(W65[0]),
    wy = M.y(W65[1]),
    hx = M.x(dm.x),
    hy = M.y(dm.y);
  c.save();
  if (dm.comp) c.setLineDash([3 * d, 3 * d]);
  /* 明るい地でも見えるよう、暗い縁を付けた細い線 */
  for (const [w, col] of [
    [2.6 * d, 'rgba(0,0,0,.45)'],
    [d, 'rgba(255,255,255,.85)'],
  ] as const) {
    c.lineWidth = w;
    c.strokeStyle = col;
    c.beginPath();
    c.moveTo(dm.comp ? M.x(p[0]) : wx, dm.comp ? M.y(p[1]) : wy);
    c.lineTo(hx, hy);
    c.stroke();
  }
  c.setLineDash([]);
  c.beginPath();
  c.arc(hx, hy, 2.6 * d, 0, 7);
  c.fillStyle = '#fff';
  c.fill();
  /* 波長の数字は、当たった点から白色点の反対側へ離して書く */
  const ux = hx - wx,
    uy = hy - wy,
    l = Math.hypot(ux, uy) || 1,
    tx = hx + (ux / l) * 14 * d,
    ty = hy + (uy / l) * 12 * d,
    txt = `${dm.comp ? '補色 ' : ''}${dm.nm.toFixed(0)} nm`;
  c.font = `600 ${TICK * d}px ${font.mono}`;
  c.textAlign = ux > 0.3 * l ? 'left' : ux < -0.3 * l ? 'right' : 'center';
  c.textBaseline = 'middle';
  const tw = c.measureText(txt).width,
    x0 = c.textAlign === 'left' ? tx : c.textAlign === 'right' ? tx - tw : tx - tw / 2;
  c.fillStyle = 'rgba(27,27,27,.8)';
  c.fillRect(x0 - 3 * d, ty - 8 * d, tw + 6 * d, 16 * d);
  c.fillStyle = '#fff';
  c.fillText(txt, tx, ty);
  c.restore();
}

/* ---------- 分布 ---------- */

export interface HistMap {
  w: number;
  h: number;
  l: number;
  r: number;
  t: number;
  b: number;
  max: number;
  x: (v: number) => number;
  iv: (px: number) => number;
}
export function histMap(w: number, h: number, d: number, kind: 'hue' | 'lt'): HistMap {
  const l = 10 * d,
    r = 10 * d,
    t = 36 * d,
    b = 22 * d,
    max = kind === 'hue' ? 360 : 1;
  return {
    w,
    h,
    l,
    r,
    t,
    b,
    max,
    x: (v) => l + (v / max) * (w - l - r),
    iv: (px) => clamp01((px - l) / (w - l - r)) * max,
  };
}

/** 色相のバーの色（空間ごとの同じ明るさの色の輪） */
function hueColor(sp: Space, h: number): string {
  const t = (h * Math.PI) / 180;
  if (sp === 'lab')
    return rgb2hex(...(lab2linrgb(65, 55 * Math.cos(t), 55 * Math.sin(t)).map((v) => gam(clamp01(v))) as Vec3));
  if (sp === 'ok')
    return rgb2hex(...(oklab2linrgb(0.72, 0.13 * Math.cos(t), 0.13 * Math.sin(t)).map((v) => gam(clamp01(v))) as Vec3));
  return rgb2hex(...hsv2rgb(h, 0.8, 0.92));
}
/** 明るさのバーの灰色（その高さの無彩色） */
function grayFor(sp: Space, v: number): number {
  if (sp === 'lab') return gam(clamp01(lab2linrgb(v * 100, 0, 0)[0]));
  if (sp === 'ok') return gam(clamp01(oklab2linrgb(v, 0, 0)[0]));
  return v;
}

/** 分布を描く。低クロマの割合を返す（色相の分布の見出しに出す） */
export function drawHist(
  c: CanvasRenderingContext2D,
  M: HistMap,
  d: number,
  kind: 'hue' | 'lt',
  st: St,
  im: Img,
  drag: { a: number; b: number } | null,
): number {
  const sp = st.sp,
    m = st.mask,
    { all, sel, gray } = histogram(im.P, kind, im.hue, im.hgt, m),
    nb = all.length;
  c.fillStyle = FIG;
  c.fillRect(0, 0, M.w, M.h);
  const top = Math.max(1, ...all),
    bw = (M.w - M.l - M.r) / nb,
    base = M.h - M.b,
    hh = base - M.t;
  for (let k = 0; k < nb; k++) {
    const x = M.l + k * bw,
      v = (k + 0.5) / nb,
      g = grayFor(sp, v),
      col = kind === 'hue' ? hueColor(sp, v * 360) : rgb2hex(g, g, g);
    const ha = (all[k] / top) * hh;
    c.globalAlpha = m ? 0.28 : 1;
    c.fillStyle = col;
    c.fillRect(x + 0.5 * d, base - ha, bw - d, ha);
    /* 明るさのバーは背景と同じ暗さにもなるので、縁を明るく引く */
    if (kind === 'lt' && all[k]) {
      c.strokeStyle = 'rgba(214,217,220,.32)';
      c.lineWidth = d;
      c.strokeRect(x + d, base - ha + 0.5 * d, bw - 2 * d, ha - 0.5 * d);
      c.fillStyle = 'rgba(214,217,220,.7)';
      c.fillRect(x + 0.5 * d, base - ha - d, bw - d, 1.5 * d);
      c.fillStyle = col;
    }
    if (m && sel[k]) {
      const hs = (sel[k] / top) * hh;
      c.globalAlpha = 1;
      c.fillRect(x + 0.5 * d, base - hs, bw - d, hs);
      c.lineWidth = d;
      c.strokeStyle = 'rgba(255,255,255,.85)';
      c.strokeRect(x + d, base - hs + 0.5 * d, bw - 2 * d, hs - 0.5 * d);
    }
  }
  c.globalAlpha = 1;
  if (kind === 'lt') {
    c.fillStyle = 'rgba(255,255,255,.18)';
    c.fillRect(M.l, base, M.w - M.l - M.r, d);
  }
  c.font = `${TICK * d}px ${font.mono}`;
  c.fillStyle = TXT2;
  c.textBaseline = 'top';
  const ticks = kind === 'hue' ? [0, 60, 120, 180, 240, 300, 360] : [0, 0.25, 0.5, 0.75, 1];
  ticks.forEach((v, k) => {
    c.textAlign = k === 0 ? 'left' : k === ticks.length - 1 ? 'right' : 'center';
    const s = kind === 'hue' ? `${v}°` : sp === 'lab' ? String(v * 100) : String(v);
    c.fillText(s, M.x(v), base + 5 * d);
  });
  /* 縦軸: いちばん高いバーの画素数を上端に書く */
  c.strokeStyle = 'rgba(214,217,220,.22)';
  c.lineWidth = d;
  c.setLineDash([2 * d, 3 * d]);
  c.beginPath();
  c.moveTo(M.l, M.t + 0.5 * d);
  c.lineTo(M.w - M.r, M.t + 0.5 * d);
  c.stroke();
  c.setLineDash([]);
  const topTxt = `${Math.max(...all).toLocaleString('en-US')} 画素`,
    tw = c.measureText(topTxt).width + 6 * d;
  /* 左端と右端のうち、下のバーが低い方に置く（高いバーを隠さない） */
  const under = (x0: number): number => {
    let h = 0;
    for (let k = Math.max(0, Math.floor((x0 - M.l) / bw)); k < nb && M.l + k * bw < x0 + tw; k++)
      h = Math.max(h, all[k]);
    return h;
  };
  const xl = M.l,
    xr = M.w - M.r - tw,
    tx = under(xr) < under(xl) ? xr : xl;
  c.fillStyle = 'rgba(27,27,27,.78)';
  c.fillRect(tx, M.t + 2 * d, tw, 15 * d);
  c.fillStyle = TXT2;
  c.textAlign = 'left';
  c.fillText(topTxt, tx + 3 * d, M.t + 4 * d);
  /* 選んだ範囲（ドラッグ中も、選んだときと同じバーの境界にそろえて描く） */
  const R = drag ?? (st.selK && st.selK.k === kind && st.selK.sp === sp ? st.selK : null);
  if (R) {
    const [ra, rb] = drag ? snapRange(kind, R.a, R.b) : [Math.min(R.a, R.b), Math.max(R.a, R.b)],
      a = M.x(ra),
      b = M.x(rb);
    c.setLineDash([4 * d, 3 * d]);
    c.strokeStyle = '#fff';
    c.lineWidth = 1.2 * d;
    c.strokeRect(a, M.t - 4 * d, b - a, base - M.t + 4 * d);
    c.setLineDash([]);
  }
  /* 追加した色のマーク。1 段に並べ、ラベルまで含めた幅が重なるときは横へずらす（軸の上の本当の位置からは折れ線で結ぶ） */
  const k = d * 0.8,
    lw = 34 * k,
    my = M.t - 17 * d;
  const ms = st.cols
    .map((col, n) => ({
      col,
      n,
      x: M.x(kind === 'hue' ? hueIn(sp, ...col.rgb) : heightOf(sp, ...col.rgb)),
      p: 0,
    }))
    /* 色相の分布に数えない低クロマの色（OKLCH の C < GRAYC）にはマークを付けない */
    .filter((o) => kind !== 'hue' || Math.hypot(...rgb2oklab(...o.col.rgb).slice(1)) >= GRAYC)
    .sort((a, b) => a.x - b.x);
  const lo = M.l + 10 * k,
    hi = M.w - M.r - 26 * k;
  ms.forEach((o, i) => {
    o.p = Math.max(lo, o.x, i ? ms[i - 1].p + lw : -1e9);
  });
  for (let i = ms.length - 1; i >= 0; i--) ms[i].p = Math.min(ms[i].p, i < ms.length - 1 ? ms[i + 1].p - lw : hi);
  /* 選んでいる行のマークを最後（いちばん上）に描く */
  for (const o of [...ms.filter((o) => o.n !== st.sel), ...ms.filter((o) => o.n === st.sel)]) {
    c.strokeStyle = 'rgba(255,255,255,.5)';
    c.lineWidth = d;
    c.setLineDash([2 * d, 2 * d]);
    c.beginPath();
    c.moveTo(o.x, base);
    c.lineTo(o.x, M.t - 2 * d);
    c.lineTo(o.p, my + 8 * k);
    c.stroke();
    c.setLineDash([]);
    const sel = o.n === st.sel,
      r = (sel ? 8 : 6) * k;
    marker(c, o.p, my, o.n, o.col.rgb, sel, k, false, [
      o.p + r + 9 * k,
      my - r - 4 * k < 0 ? my + r + 4 * k : my - r - 4 * k,
    ]);
  }
  return gray / Math.max(1, im.P.cnt);
}

/* ---------- 画像の上のマーク ---------- */

/** 画像の表示範囲（CSS の px）。画像は枠線の内側 PAD に収め、縦横の比を保って真ん中に置く */
export interface PicRect {
  bw: number;
  bh: number;
  x: number;
  y: number;
  s: number;
}
export function picRect(bw: number, bh: number, w: number, h: number): PicRect {
  const PAD = 10,
    iw = bw - 2 * PAD,
    ih = bh - 2 * PAD,
    s = Math.min(iw / w, ih / h);
  return { bw, bh, s, x: PAD + (iw - w * s) / 2, y: PAD + (ih - h * s) / 2 };
}

/** 画像の上のマークと、選んだ範囲の枠線。c は画像に重ねた canvas（画素は CSS の px × d） */
export function drawPicMarks(
  c: CanvasRenderingContext2D,
  d: number,
  R: PicRect,
  st: St,
  drag: { x0: number; y0: number; x1: number; y1: number } | null,
): void {
  const cw = c.canvas.width,
    chh = c.canvas.height;
  c.clearRect(0, 0, cw, chh);
  const its: { n: number; rgb: Vec3; x: number; y: number; sel: boolean }[] = [];
  st.cols.forEach((col, n) => {
    if (col.px)
      its.push({
        n,
        rgb: col.rgb,
        sel: n === st.sel,
        x: (R.x + (col.px[0] + 0.5) * R.s) * d,
        y: (R.y + (col.px[1] + 0.5) * R.s) * d,
      });
  });
  const tags = layTags(its, d * 0.85, cw, chh);
  for (const k of its.map((_, k) => k).sort((a, b) => Number(its[a].sel) - Number(its[b].sel)))
    marker(c, its[k].x, its[k].y, its[k].n, its[k].rgb, its[k].sel, d * 0.85, false, tags[k]);
  const B = drag ?? (st.selK?.k === 'pic' ? st.selK : null);
  if (B) {
    const x0 = (R.x + Math.min(B.x0, B.x1) * R.s) * d,
      y0 = (R.y + Math.min(B.y0, B.y1) * R.s) * d,
      x1 = (R.x + (Math.max(B.x0, B.x1) + 1) * R.s) * d,
      y1 = (R.y + (Math.max(B.y0, B.y1) + 1) * R.s) * d;
    c.lineWidth = 2.5 * d;
    c.strokeStyle = 'rgba(0,0,0,.6)';
    c.strokeRect(x0, y0, x1 - x0, y1 - y0);
    c.setLineDash([4 * d, 3 * d]);
    c.lineWidth = 1.2 * d;
    c.strokeStyle = '#fff';
    c.strokeRect(x0, y0, x1 - x0, y1 - y0);
    c.setLineDash([]);
  }
}
