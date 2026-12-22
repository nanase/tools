/**
 * 雷鳴のページの断面（canvas）: 横から見た夜の景色に、放電路・音の波・今届いている音・聞き手を描く。
 * 重い部分（空と雲・放電路と光）は裏の canvas に一度だけ描き、光らせている間は波と届いている所だけを重ねる。
 * 計算が届く前は、放電路の形を灰で描く
 */

import { mix } from '@lib/gfx/color';
import { clamp } from '@lib/num/clamp';
import { roundStep } from '@lib/plot/axis';
import { cssVars } from '@lib/ui/theme';
import type { Branch } from './channel';
import { fmtKm, NOW, type Pts } from './fig';
import { bloom, Coarse, type G, Layer, sizeCanvas } from './layer';
import { cliff, cliffWidth, clouds, house, neighbors, person, ridges, sky } from './scenery';
import type { Reply } from './worker';

/** 凡例と合わせる色（style.css の .th-dk）。景色だけの色は scenery.ts にある */
export interface SecPal {
  /** 音が届く早さ: 早い・中ほど・遅い */
  arrive: [string, string, string];
  direct: string;
  echo: string;
  accent: string;
  mono: string;
}
export function sectionPalette(el: Element): SecPal {
  const v = cssVars(el);
  return {
    arrive: [v('--th-t0'), v('--th-t1'), v('--th-t2')],
    direct: v('--th-dir'),
    echo: v('--th-echo'),
    accent: v('--accent'),
    mono: v('--mono'),
  };
}

/** 断面の座標の窓: x は落雷点から [m]、z は高さ [m] */
export interface View {
  x0: number;
  x1: number;
  z1: number;
  w: number;
  h: number;
  sx(x: number): number;
  sz(z: number): number;
  /** 画面の x [px] から距離 [m] */
  ix(px: number): number;
  kx: number;
  kz: number;
}
/** 地面の下（距離の目盛り）と、上の余白の高さ [px] */
const GROUND = 30,
  TOP = 8;
/** 図の幅がこれより狭ければ、低くして線を細かくする [px]（style.css の th-sec の高さと合わせる） */
export const NARROW = 560;
/** 断面の高さ [px] */
export const sectionHeight = (w: number): number => (w < NARROW ? 300 : 430);
/**
 * 窓の端: 放電路・聞き手・山が入り、聞き手と山はドラッグして少し先まで動かせる幅。
 * d は聞き手の x、hill は山の崖の x（なしは null）。どちらも負なら落雷点の左
 */
export function sectionView(w: number, h: number, d: number, hill: number | null, xmin: number, xmax: number): View {
  const far = (x: number) => x * 1.25 + Math.sign(x) * 800,
    ends = [d, hill ?? 0].map(far),
    x0 = Math.min(-1500, xmin - 300, ...ends),
    x1 = Math.max(3500, xmax + 300, ...ends),
    z1 = 3000,
    kx = w / (x1 - x0),
    kz = (h - GROUND - TOP) / z1;
  return {
    x0,
    x1,
    z1,
    w,
    h,
    kx,
    kz,
    sx: (x) => (x - x0) * kx,
    sz: (z) => h - GROUND - z * kz,
    ix: (px) => x0 + px / kx,
  };
}

export interface Section {
  branches: readonly Branch[];
  /** 直接届く点と、山で返って届く点（計算が届く前は null で、放電路を灰で描く） */
  pts: Pts | null;
  echo: Pts | null;
  /** 計算の結果（聞き手の光の強さに、届く量を使う） */
  r: Reply | null;
  view: View;
  base: number;
  /** 聞き手の x [m]（負なら落雷点の左） */
  dist: number;
  /** 地面で返すか */
  ground: boolean;
  /** 山の崖の x [m]（聞き手の後ろ）と高さ [m] */
  hill: { x: number; h: number } | null;
  /** 周囲の反響と地形の反響の設定（景色に描く） */
  env: string;
  terrain: string;
  /** 放電の時刻 [s] */
  strokes: number[];
  pal: SecPal;
  /** 波面の音速 [m/s] */
  c: number;
}
export interface Live {
  /** 光ってからの時間 [s]（null は止まっている） */
  tau: number | null;
  /** ドラッグしているもの（していなければ null） */
  drag: 'lis' | 'hill' | null;
}

/** 山のある向き（崖から見て落雷点と反対。右なら 1） */
export const hillDir = (hill: number, dist: number): 1 | -1 => (hill < dist ? -1 : 1);
/** 画面の点 (px, py) が山の絵の上か（左右に 8 px、上に 12 px の余裕） */
export function overHill(v: View, hill: { x: number; h: number }, dist: number, px: number, py: number): boolean {
  const hx = v.sx(hill.x),
    end = hx + hillDir(hill.x, dist) * cliffWidth(v.sz(0) - v.sz(hill.h));
  return px >= Math.min(hx, end) - 8 && px <= Math.max(hx, end) + 8 && py >= v.sz(hill.h) - 12;
}

/* ---------- 放電路 ---------- */

/** 頂点ごとの、放電が光ってから聞き手に届くまでの時間 [s] と、その最小・最大 */
interface Arrive {
  t: Float64Array[];
  lo: number;
  hi: number;
}
let arriveOf: { branches: readonly Branch[]; dist: number; val: Arrive } | null = null;
function arrive(s: Section): Arrive {
  if (arriveOf?.branches === s.branches && arriveOf.dist === s.dist) return arriveOf.val;
  let lo = Number.POSITIVE_INFINITY,
    hi = 0;
  const t = s.branches.map(({ p }) => {
    const o = new Float64Array(p.length / 3);
    for (let i = 0; i < o.length; i++) {
      o[i] = Math.hypot(p[3 * i] - s.dist, p[3 * i + 1], p[3 * i + 2]) / s.c;
      lo = Math.min(lo, o[i]);
      hi = Math.max(hi, o[i]);
    }
    return o;
  });
  arriveOf = { branches: s.branches, dist: s.dist, val: { t, lo, hi } };
  return arriveOf.val;
}

/** 届く早さの色の段数 */
const NC = 48;
const ramp = ([a, b, c]: SecPal['arrive']): string[] =>
  Array.from({ length: NC }, (_, k) => {
    const u = (2 * k) / (NC - 1);
    return u < 1 ? mix(a, b, u) : mix(b, c, u - 1);
  });
/** 放電路を折れ線で描く。cols は届く時刻の段ごとの色、wid は枝ごとの太さ（0 なら描かない） */
function channel(g: G, s: Section, cols: readonly string[], al: number, wid: (b: Branch) => number): void {
  const { t, lo, hi } = arrive(s),
    v = s.view,
    n = cols.length,
    bin = (x: number) => clamp(Math.floor(((x - lo) / Math.max(1e-3, hi - lo)) * n), 0, n - 1);
  g.globalAlpha = al;
  s.branches.forEach(({ p }, j) => {
    const w = wid(s.branches[j]),
      m = p.length / 3;
    if (!w || m < 2) return;
    g.lineWidth = w;
    for (let i = 0; i < m - 1; ) {
      const c = bin(t[j][i]);
      g.strokeStyle = cols[c];
      g.beginPath();
      g.moveTo(v.sx(p[3 * i]), v.sz(p[3 * i + 2]));
      do {
        i++;
        g.lineTo(v.sx(p[3 * i]), v.sz(p[3 * i + 2]));
      } while (i < m - 1 && bin(t[j][i]) === c);
      g.stroke();
    }
  });
  g.globalAlpha = 1;
}
/** 電流が流れた道（止まった枝は描かない）と、止まった枝 */
const main =
  (w: number, dead = 0) =>
  (b: Branch) =>
    b.k ? dead : w;

/** 光った瞬間の明るさが消えるまで [s]（放電の間隔より短く、1 回ずつ瞬いて見える長さ） */
const FLASH = 0.09;
/** 光った瞬間の明るさ 0〜1（放電ごと。2 回目からは少し弱く） */
function flash(s: Section, tau: number | null): number {
  if (tau == null) return 0;
  let a = 0;
  s.strokes.forEach((ts, k) => {
    const u = tau - ts;
    if (u >= 0 && u < FLASH) a = Math.max(a, (k ? 0.7 : 1) * (1 - u / FLASH));
  });
  return a;
}

/* ---------- 音の波 ---------- */

/** 波面の描き方: 直接・地面で返った波・山で返った波 */
type Wave = 'direct' | 'ground' | 'hill';
/**
 * 波面: 放電路の頂点から半径 c·(τ − 放電の時刻)（縦横の縮尺が違うので楕円）。返った波は鏡像の点から。
 * 頂点は step おきに間引き、止まった枝と 2 回目からの放電はさらに間引く
 */
function fronts(g: G, s: Section, tau: number, wave: Wave, step: number, col: string, al: number): void {
  const v = s.view,
    gy = v.sz(0),
    hl = wave === 'hill' ? s.hill : null;
  if (wave === 'hill' && !hl) return;
  const dir = hl ? hillDir(hl.x, s.dist) : 1,
    hx = hl ? v.sx(hl.x) : v.w;
  g.save();
  g.beginPath();
  g.rect(dir > 0 ? 0 : hx, 0, dir > 0 ? hx : v.w - hx, gy);
  g.clip();
  g.strokeStyle = col;
  for (const b of s.branches) {
    const r = s.c * (tau - b.t);
    if (r <= 0) continue;
    /* 広がるほど弱くなる */
    g.globalAlpha = al * Math.min(1, Math.sqrt(1600 / r));
    const by = 3 * step * (b.t > 0 ? 3 : b.k ? 2 : 1);
    for (let i = 0; i < b.p.length; i += by) {
      const x = b.p[i],
        z = b.p[i + 2];
      if (hl) {
        /* 崖の向こうの点の音は返らない */
        if ((x - hl.x) * (s.dist - hl.x) <= 0) continue;
        g.save();
        clipEcho(g, s, hl, dir, x, z);
      }
      g.beginPath();
      g.ellipse(v.sx(hl ? 2 * hl.x - x : x), v.sz(wave === 'ground' ? -z : z), r * v.kx, r * v.kz, 0, 0, 2 * Math.PI);
      g.stroke();
      if (hl) g.restore();
    }
  }
  g.restore();
}
/** 崖で返った波は、崖の鏡像の点から崖の上端と下端を通る 2 本の線の間にだけある */
function clipEcho(g: G, s: Section, hl: { x: number; h: number }, dir: number, x: number, z: number): void {
  const v = s.view,
    ix = 2 * hl.x - x,
    far = dir > 0 ? v.x0 - 1000 : v.x1 + 1000,
    at = (zc: number) => z + ((zc - z) * (far - ix)) / (hl.x - ix);
  g.beginPath();
  g.moveTo(v.sx(hl.x), v.sz(hl.h));
  g.lineTo(v.sx(far), v.sz(at(hl.h)));
  g.lineTo(v.sx(far), v.sz(at(0)));
  g.lineTo(v.sx(hl.x), v.sz(0));
  g.closePath();
  g.clip();
}

/* ---------- 今届いている音 ---------- */

/** 今届いている放電路の点（止まった枝なら d が 1） */
interface Now {
  x: number;
  z: number;
  d: number;
}
function now(q: Pts, tau: number): Now[] {
  const o: Now[] = [];
  let lo = 0,
    hi = q.n;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (q.t[m] < tau - NOW) lo = m + 1;
    else hi = m;
  }
  for (let i = lo; i < q.n && q.t[i] < tau + NOW; i++) o.push({ x: q.x[i], z: q.z[i], d: q.d[i] });
  return o;
}
/** 点 (x, z) の音が山の崖で返る高さ [m]（崖より高い所で返るなら null） */
function bounce(s: Section, x: number, z: number): number | null {
  if (!s.hill) return null;
  /* 崖の鏡像 (2H − x, z) と聞き手を結ぶ線が崖を横切る高さ */
  const H = s.hill.x,
    zh = z - (z * (x - H)) / (s.dist - (2 * H - x));
  return zh > s.hill.h || zh < 0 ? null : zh;
}
/** 放電路の点から聞き手の耳 ly [px] までの道すじ。echo なら山で返る（返らない点は描かない） */
function path(g: G, s: Section, x: number, z: number, ly: number, echo: boolean): void {
  const v = s.view,
    zh = echo ? bounce(s, x, z) : null;
  if (echo && zh == null) return;
  g.beginPath();
  g.moveTo(v.sx(x), v.sz(z));
  if (s.hill && zh != null) g.lineTo(v.sx(s.hill.x), v.sz(zh));
  g.lineTo(v.sx(s.dist), ly);
  g.stroke();
}
const soft = new Coarse();
/** 点のまわりのやわらかい光。近い点が重なっても白く飛ばないよう、明るいほうを残して重ねる */
function glow(g: G, v: View, q: readonly Now[], col: string, r: number): void {
  const c = soft.draw(v.w, v.h, 0.5, (b) => {
    b.globalCompositeOperation = 'lighten';
    const done: [number, number][] = [];
    for (const { x, z, d } of q) {
      const X = v.sx(x),
        Y = v.sz(z),
        R = d ? r * 0.7 : r;
      if (done.some(([a, e]) => Math.hypot(a - X, e - Y) < R * 0.3)) continue;
      done.push([X, Y]);
      const gr = b.createRadialGradient(X, Y, 0, X, Y, R);
      for (const [o, k] of [
        [0, 0.75],
        [0.35, 0.36],
        [0.65, 0.12],
        [1, 0],
      ])
        gr.addColorStop(o, mix('#000000', col, k));
      b.fillStyle = gr;
      b.beginPath();
      b.arc(X, Y, R, 0, 2 * Math.PI);
      b.fill();
    }
  });
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = 0.9;
  g.drawImage(c, 0, 0, v.w, v.h);
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;
}
/** 道すじの線は多くてもこの本数にする */
const RAYS = 40;
function arriving(g: G, s: Section, q: readonly Now[], ly: number, col: string, echo: boolean): void {
  if (!q.length) return;
  const v = s.view,
    st = Math.ceil(q.length / RAYS),
    al = Math.min(0.75, 4.5 / Math.ceil(q.length / st));
  g.strokeStyle = col;
  g.lineWidth = 1.2;
  for (let i = 0; i < q.length; i += st) {
    g.globalAlpha = q[i].d ? al / 2 : al;
    path(g, s, q[i].x, q[i].z, ly, echo);
  }
  glow(g, v, q, col, v.w < NARROW ? 18 : 28);
  g.fillStyle = col;
  for (const { x, z, d } of q) {
    g.beginPath();
    g.arc(v.sx(x), v.sz(z), d ? 1.2 : 2.4, 0, 2 * Math.PI);
    g.fill();
  }
}
/** 今届いている音の量 0〜1（N 波の量の図の、前後 2 つずつの平均） */
function level(r: Reply | null, tau: number | null): number {
  if (tau == null || !r) return 0;
  const k = Math.floor((tau - r.h0) / r.dt);
  let v = 0,
    mx = 1e-30;
  for (let i = 0; i < r.hist[0].length; i++) {
    const q = r.hist[0][i] + r.hist[1][i] + r.hist[2][i] + r.hist[3][i];
    mx = Math.max(mx, q);
    if (Math.abs(i - k) <= 2) v += q / 5;
  }
  return Math.min(1, 1.3 * Math.sqrt(v / mx));
}

/* ---------- 描く ---------- */

const back = new Layer(),
  cloud = new Layer(),
  cloudLit = new Layer(),
  lit = new Layer(),
  halo = new Layer(),
  bolt = new Layer(),
  waves = new Coarse();
/** 目盛りの文字の色 */
const LABEL = 'rgb(214 224 238 / .72)';

/** key は放電路・計算・窓・景色の設定が同じ間は変わらない文字列（裏の canvas を使い回す） */
export function drawSection(cv: HTMLCanvasElement, s: Section, lv: Live, key: string): void {
  const [g, w, h] = sizeCanvas(cv, s.view.h),
    v = s.view,
    gy = v.sz(0),
    by = v.sz(s.base),
    lx = v.sx(s.dist),
    ly = gy - 24,
    narrow = w < NARROW,
    { tau } = lv,
    { pts, pal } = s,
    fl = flash(s, tau),
    cols = pts ? ramp(pal.arrive) : ['#6b7783'];
  g.drawImage(
    back.get(key, w, h, (b) => {
      sky(b, w, h, by, gy);
      b.drawImage(
        cloud.get('', w, h, (c) => clouds(c, w, by, false)),
        0,
        0,
        w,
        h,
      );
      ridges(b, s.terrain, w, h, gy);
      if (pts)
        bloom(
          b,
          w,
          h,
          [
            [1 / 32, 0.2],
            [1 / 12, 0.1],
          ],
          (q) => channel(q, s, cols, 1, main(26)),
        );
    }),
    0,
    0,
    w,
    h,
  );
  if (fl > 0) {
    g.globalAlpha = fl;
    g.drawImage(
      lit.get(key, w, h, (b) => litCloud(b, s, w, h, by, gy), 1),
      0,
      0,
      w,
      h,
    );
    g.globalAlpha = 1;
  }
  heights(g, v, pal.mono);
  if (tau != null && tau > 0 && pts) {
    const st = narrow ? 3 : 1,
      c = waves.draw(w, gy, 0.4, (b) => {
        b.globalCompositeOperation = 'lighter';
        b.lineWidth = narrow ? 5 : 8;
        fronts(b, s, tau, 'direct', 5 * st, pal.direct, 0.0135);
        if (s.ground) fronts(b, s, tau, 'ground', 6 * st, pal.echo, 0.0105);
        fronts(b, s, tau, 'hill', 7 * st, pal.echo, 0.032);
      });
    g.globalCompositeOperation = 'lighter';
    g.imageSmoothingQuality = 'high';
    g.drawImage(c, 0, 0, w, gy);
  }
  /* 放電路: まわりの光を足し、色の線と白い芯は上書きする（足すと波と重なって白く飛ぶ） */
  g.globalCompositeOperation = 'lighter';
  const hl = halo.get(key, w, h, (b) => {
    if (pts)
      bloom(
        b,
        w,
        h,
        [
          [1 / 12, 0.4],
          [1 / 4, 0.3],
        ],
        (q) => channel(q, s, cols, 1, main(5, 1.2)),
      );
  });
  g.drawImage(hl, 0, 0, w, h);
  g.globalCompositeOperation = 'source-over';
  g.drawImage(
    bolt.get(key, w, h, (b) => {
      channel(b, s, cols, 0.75, main(0, narrow ? 0.8 : 1.1));
      channel(b, s, cols, 1, main(2.8));
      if (pts) channel(b, s, ['#fff'], 0.55, main(0.9));
    }),
    0,
    0,
    w,
    h,
  );
  if (fl > 0) {
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = fl;
    g.drawImage(hl, 0, 0, w, h);
    g.lineCap = g.lineJoin = 'round';
    channel(g, s, ['#fff'], fl, main(2.8, 1.1));
    g.restore();
  }
  if (tau != null && pts) {
    arriving(g, s, now(pts, tau), ly, pal.accent, false);
    if (s.hill && s.echo) arriving(g, s, now(s.echo, tau), ly, pal.echo, true);
  } else if (pts?.n) {
    /* 止まっているとき: 最初に届く音の道すじと、山で返る音の道すじ（返って届く点の真ん中の時刻のもの） */
    g.setLineDash([2, 5]);
    g.lineWidth = 1.2;
    g.strokeStyle = 'rgb(220 230 245 / .5)';
    path(g, s, pts.x[0], pts.z[0], ly, false);
    if (s.hill && s.echo?.n) {
      const m = s.echo.n >> 1;
      g.strokeStyle = pal.echo;
      path(g, s, s.echo.x[m], s.echo.z[m], ly, true);
    }
    g.setLineDash([]);
  }
  if (s.hill) {
    const hx = v.sx(s.hill.x),
      top = v.sz(s.hill.h),
      held = lv.drag === 'hill';
    cliff(g, hx, gy, top, hillDir(s.hill.x, s.dist));
    g.strokeStyle = held ? pal.accent : 'rgb(214 200 180 / .7)';
    g.lineWidth = held ? 2 : 1.4;
    g.beginPath();
    g.moveTo(hx, gy);
    g.lineTo(hx, top);
    g.stroke();
  }
  neighbors(g, s.env, lx, gy, narrow ? 0.7 : 1);
  ground(g, s, w, h, gy, fl);
  listener(g, s, w, gy, lx, level(s.r, tau), lv.drag === 'lis');
}

/** 光った瞬間に足す絵: 稲妻の近くだけ、雲を中から照らす */
function litCloud(b: G, s: Section, w: number, h: number, by: number, gy: number): void {
  b.drawImage(
    cloudLit.get('', w, h, (c) => clouds(c, w, by, true), 1),
    0,
    0,
    w,
    h,
  );
  const near = new Coarse().draw(w, h, 1, (q) =>
    bloom(
      q,
      w,
      h,
      [
        [1 / 64, 1],
        [1 / 24, 1],
      ],
      (z) => channel(z, s, ['#fff'], 1, main(80)),
    ),
  );
  b.globalCompositeOperation = 'destination-in';
  b.drawImage(near, 0, 0, w, h);
  b.globalCompositeOperation = 'lighter';
  bloom(
    b,
    w,
    h,
    [
      [1 / 40, 0.3],
      [1 / 10, 0.4],
    ],
    (z) => channel(z, s, ['#c9d8ff'], 1, main(12)),
  );
  /* 雲の下の空も明るくする */
  const gr = b.createLinearGradient(0, by - 20, 0, gy);
  gr.addColorStop(0, 'rgb(150 175 230 / 0)');
  gr.addColorStop(0.25, 'rgb(150 175 230 / .24)');
  gr.addColorStop(1, 'rgb(150 175 230 / .12)');
  b.fillStyle = gr;
  b.fillRect(0, by - 20, w, gy - by + 20);
}

/** 高さの目盛り（3 km は凡例と重なるので出さない） */
function heights(g: G, v: View, mono: string): void {
  g.font = `11px ${mono}`;
  g.lineWidth = 1;
  g.strokeStyle = 'rgb(200 215 235 / .16)';
  g.fillStyle = LABEL;
  g.setLineDash([1, 5]);
  for (const k of [1, 2]) {
    const y = Math.round(v.sz(k * 1000)) + 0.5;
    g.beginPath();
    g.moveTo(52, y);
    g.lineTo(v.w, y);
    g.stroke();
    g.fillText(`${k} km`, 14, y + 4);
  }
  g.setLineDash([]);
}

/** 地面・落雷点の家・地面に届いた所の光・距離の目盛り（左も落雷点からの距離） */
function ground(g: G, s: Section, w: number, h: number, gy: number, fl: number): void {
  const v = s.view,
    gr = g.createLinearGradient(0, gy, 0, h);
  gr.addColorStop(0, '#141a1f');
  gr.addColorStop(1, '#0b0f13');
  g.fillStyle = gr;
  g.fillRect(0, gy, w, h - gy);
  g.fillStyle = fl ? `rgb(190 210 255 / ${0.25 + 0.6 * fl})` : 'rgb(150 170 195 / .28)';
  g.fillRect(0, gy, w, 1);
  house(g, v.sx(0), gy);
  if (s.pts)
    for (const b of s.branches) {
      const n = b.p.length;
      if (b.k || b.t || n <= 3 || b.p[n - 1] > 0) continue;
      const R = 46,
        q = g.createRadialGradient(0, 0, 0, 0, 0, R);
      q.addColorStop(0, `rgb(255 226 150 / ${0.6 + 0.4 * fl})`);
      q.addColorStop(1, 'rgb(255 214 110 / 0)');
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.translate(v.sx(b.p[n - 3]), gy);
      g.scale(1, 0.34);
      g.fillStyle = q;
      g.fillRect(-R, -R, 2 * R, 2 * R);
      g.restore();
    }
  g.font = `10.5px ${s.pal.mono}`;
  g.textAlign = 'center';
  const stp = roundStep((v.x1 - v.x0) / 6);
  for (let k = Math.ceil(v.x0 / stp); k * stp <= v.x1; k++) {
    const x = v.sx(k * stp);
    if (x < 14 || x > w - 40) continue;
    g.fillStyle = 'rgb(200 214 232 / .35)';
    g.fillRect(x, gy + 1, 1, 5);
    g.fillStyle = LABEL;
    g.fillText(`${Math.abs(k * stp) / 1000}`, x, gy + 19);
  }
  g.textAlign = 'right';
  g.fillText('km', w - 12, gy + 19);
  g.textAlign = 'left';
}

/** 聞き手と距離。lev は今届いている音の量で、まわりの光を強くする */
function listener(g: G, s: Section, w: number, gy: number, lx: number, lev: number, held: boolean): void {
  const { accent, mono } = s.pal,
    R = 24 + 26 * lev,
    cy = gy - 14,
    gr = g.createRadialGradient(lx, cy, 0, lx, cy, R);
  gr.addColorStop(0, `rgb(255 138 76 / ${0.32 + 0.4 * lev})`);
  gr.addColorStop(1, 'rgb(255 138 76 / 0)');
  g.fillStyle = gr;
  g.fillRect(lx - R, cy - R, 2 * R, R + 14);
  person(g, lx, gy, held ? 34 : 29, mix(accent, '#ffffff', 0.1));
  g.font = `600 12px ${mono}`;
  const t = `${fmtKm(Math.abs(s.dist))} km`,
    tw = g.measureText(t).width + 16,
    x = clamp(lx - tw / 2, 4, w - tw - 4),
    y = gy - (held ? 62 : 56);
  g.beginPath();
  g.roundRect(x, y, tw, 20, 10);
  g.fillStyle = 'rgb(12 17 23 / .82)';
  g.fill();
  g.strokeStyle = accent;
  g.lineWidth = 1;
  g.stroke();
  g.fillStyle = '#fff';
  g.fillText(t, x + 8, y + 14.2);
}
