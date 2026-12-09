/**
 * 変速機のページの図の共通部（色・部品の当たり判定・描く道具）。図は section.ts（展開図）・side.ts（右から見た図）・
 * cut.ts（遠心クラッチの拡大図）・drum.ts（ドラム）・graph.ts（回転数のグラフ）にある。
 * 図の関数の引数は、f は Model.snap() の写し、prev は 1 コマ前の写し、C は色、o は表示の設定。
 * o: path は伝達経路の色、flow は伝達経路の点線、blur はモーションブラー、cut は遠心クラッチの拡大図、hl は強調する部品。
 * 描くたびに部品の当たり判定（画面の座標）を作り直し、hitsOf で引ける
 */

import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { perfNow } from '@lib/num/clock';
import { comma } from '@lib/num/format';
import { cssVars } from '@lib/ui/theme';
import { type Snap, SPEC } from './model';

export const TAU = Math.PI * 2;
export const fmt = (x: number): string => comma(Math.round(x));

export interface Colors {
  ink: string;
  ink2: string;
  ink3: string;
  line: string;
  line2: string;
  surface: string;
  inset: string;
  bg: string;
  screen: string;
  grid: string;
  grid2: string;
  sink: string;
  ch1: string;
  ch2: string;
  accent: string;
  ledOff: string;
  pow: string;
  powBg: string;
  slip: string;
  fric: string;
  mono: string;
  sans: string;
  /** 文字の縁取りの色 */
  halo: string;
}
export interface View {
  path?: boolean;
  flow?: boolean;
  blur?: boolean;
  cut?: boolean;
  labels?: boolean;
  hl?: string | null;
}
/** 部品の当たり判定。t = 'r' は長方形 [x0, y0, x1, y1]、'c' は円環 [cx, cy, 外の半径, 内の半径] */
export interface Hit {
  id: string;
  name: string;
  sub: string;
  t: 'r' | 'c';
  a: [number, number, number, number];
}
export const HITS = new WeakMap<HTMLCanvasElement, Hit[]>();
export const hitsOf = (cv: HTMLCanvasElement): Hit[] => HITS.get(cv) ?? [];

/** クラッチの状態の名前 */
export function cfLabel(f: Snap): string {
  const touch = f.rpm > SPEC.cfIn;
  if (touch && f.rpm - f.drpm > 30) return '接触（滑走）';
  if (touch && Math.abs(f.rpm - f.drpm) <= 30) return '接触（伝達）';
  if (f.Tow < -0.05 || (f.drpm > 5 && f.drpm >= f.rpm - 5)) return 'ワンウェイ（伝達）';
  return '切断';
}
export function mpLabel(f: Snap): string {
  if (f.eng < 0.05) return '切断';
  if (Math.abs(f.drpm / SPEC.p - f.mrpm) > 15) return '接触（滑走）';
  return '接触（伝達）';
}
export function readColors(): Colors {
  const v = cssVars();
  const bg = v('--bg', '#e9ebe7');
  return {
    ink: v('--ink', '#15191c'),
    ink2: v('--ink-2', '#48505a'),
    ink3: v('--ink-3', '#687078'),
    line: v('--line', '#d5d9d3'),
    line2: v('--line-2', '#abb2aa'),
    surface: v('--surface', '#fafbf8'),
    inset: v('--inset', '#f0f2ed'),
    bg,
    screen: v('--screen', '#f6f7f2'),
    grid: v('--grid', '#dde1d8'),
    grid2: v('--grid-2', '#b3baad'),
    sink: v('--screen-ink', '#4a535a'),
    ch1: v('--ch1', '#9a6c00'),
    ch2: v('--ch2', '#0a6e8a'),
    accent: v('--accent', '#bf4308'),
    ledOff: v('--led-off', '#b3b9b2'),
    pow: v('--tm-pow', '#b8322a'),
    powBg: v('--tm-pow-bg', '#f3d9d4'),
    slip: v('--tm-slip', '#9a6c00'),
    fric: v('--tm-fric', '#8a6a4a'),
    mono: v('--mono', 'monospace'),
    sans: v('--sans', 'sans-serif'),
    halo: bg,
  };
}
/** 部品の名前から、図をまたいで共通の ID を決める */
export function idOf(name: string): string {
  const g = name.match(/^(メイン|カウンター)シャフトの (\d) 速ギア/);
  if (g) return (g[1] === 'メイン' ? 'M' : 'C') + g[2];
  const fk = name.match(/（(M2|C3) 用）/);
  if (fk) return `fork${fk[1]}`;
  const tab: [string, string][] = [
    ['クランク', 'crank'],
    ['遠心クラッチのドラム', 'drum'],
    ['クラッチシュー', 'shoe'],
    ['ワンウェイ', 'ow'],
    ['プライマリドライブギア', 'p19'],
    ['クラッチアウター', 'co65'],
    ['多板クラッチ', 'plates'],
    ['ドライブスプロケット', 'sp14'],
    ['ドリブンスプロケット', 'sp38'],
    ['チェーン', 'chain'],
  ];
  for (const [k, v] of tab) if (name.startsWith(k)) return v;
  return name;
}
/** 指している部品を黄色で囲む */
export function drawHL(
  cv: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  hl: string | null | undefined,
  C: Colors,
): void {
  if (!hl) return;
  ctx.save();
  ctx.strokeStyle = C.ch1;
  ctx.lineWidth = 2.5;
  ctx.fillStyle = C.ch1;
  for (const h of hitsOf(cv)) {
    if (h.id !== hl) continue;
    ctx.globalAlpha = 0.22;
    ctx.beginPath();
    if (h.t === 'r') ctx.rect(h.a[0] - 2, h.a[1] - 2, h.a[2] - h.a[0] + 4, h.a[3] - h.a[1] + 4);
    else {
      ctx.arc(h.a[0], h.a[1], h.a[2] + 2, 0, TAU);
      if (h.a[3] > 0) {
        ctx.moveTo(h.a[0] + Math.max(0, h.a[3] - 2), h.a[1]);
        ctx.arc(h.a[0], h.a[1], Math.max(0, h.a[3] - 2), 0, TAU, true);
      }
    }
    ctx.fill('evenodd');
    ctx.globalAlpha = 1;
    ctx.stroke();
  }
  ctx.restore();
}
/** キャンバスの解像度を CSS の大きさと画素比に合わせ、消して 2D の文脈を返す */
export function prep(cv: HTMLCanvasElement): { ctx: CanvasRenderingContext2D; W: number; H: number } {
  const W = cv.clientWidth,
    H = cv.clientHeight,
    ctx = fitContext(cv, W, H, pixelRatio(Infinity));
  if (!ctx) throw new Error('2d context');
  ctx.clearRect(0, 0, W, H);
  return { ctx, W, H };
}
export interface Fit {
  ctx: CanvasRenderingContext2D;
  W: number;
  H: number;
  s: number;
  sx: number;
  X: (x: number) => number;
  Y: (y: number) => number;
  hits: Hit[];
  hR: (name: string, sub: string, x0: number, y0: number, x1: number, y1: number) => void;
  hC: (name: string, sub: string, cx: number, cy: number, r1: number, r0?: number) => void;
}
/** 世界座標の箱 [x0, y0, x1, y1] をキャンバスの中央に置く（kx は横の伸ばし） */
export function fitBox(cv: HTMLCanvasElement, box: [number, number, number, number], pad = 6, kx = 1): Fit {
  const { ctx, W, H } = prep(cv);
  const [x0, y0, x1, y1] = box,
    s = Math.min((W - 2 * pad) / ((x1 - x0) * kx), (H - 2 * pad) / (y1 - y0)),
    sx = s * kx;
  const ox = (W - sx * (x1 - x0)) / 2 - sx * x0,
    oy = (H - s * (y1 - y0)) / 2 - s * y0;
  const hits: Hit[] = [];
  HITS.set(cv, hits);
  const X = (x: number) => ox + sx * x,
    Y = (y: number) => oy + s * y;
  /* 当たり判定: 長方形と円環（どちらも世界座標で渡す） */
  const hR = (name: string, sub: string, a0: number, b0: number, a1: number, b1: number) =>
    hits.push({
      id: idOf(name),
      name,
      sub,
      t: 'r',
      a: [Math.min(X(a0), X(a1)), Math.min(Y(b0), Y(b1)), Math.max(X(a0), X(a1)), Math.max(Y(b0), Y(b1))],
    });
  const hC = (name: string, sub: string, cx: number, cy: number, r1: number, r0 = 0) =>
    hits.push({ id: idOf(name), name, sub, t: 'c', a: [X(cx), Y(cy), r1 * s, r0 * s] });
  return { ctx, W, H, s, sx, X, Y, hits, hR, hC };
}
interface TextOpt {
  size?: number;
  w?: number;
  col?: string;
  align?: CanvasTextAlign;
  base?: CanvasTextBaseline;
  mono?: boolean;
  halo?: boolean;
  C: Colors;
}
export function text(ctx: CanvasRenderingContext2D, str: string, x: number, y: number, o: TextOpt): void {
  const { size = 13, w = 500, col, align = 'left', base = 'middle', mono = false, C, halo = true } = o;
  ctx.font = `${w} ${size}px ${mono ? C.mono : C.sans}`;
  ctx.textAlign = align;
  ctx.textBaseline = base;
  if (halo) {
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = C.halo;
    ctx.lineJoin = 'round';
    ctx.strokeText(str, x, y);
  }
  ctx.fillStyle = col ?? C.ink;
  ctx.fillText(str, x, y);
}
/** 部品の状態: 動力の伝達・空転・停止 */
export type St = 'pow' | 'spin' | 'stop';
export const style = (C: Colors, st: St) =>
  st === 'pow'
    ? { f: C.powBg, s: C.pow, w: 2 }
    : st === 'spin'
      ? { f: C.surface, s: C.ink3, w: 1.2 }
      : { f: C.inset, s: C.line2, w: 1 };
export const stName = (st: St) => (st === 'pow' ? '動力の伝達' : st === 'spin' ? '空転' : '停止');
export const subOf = (st: St, rpm: number) => `${stName(st)}・${fmt(Math.abs(rpm))} rpm`;

/**
 * 回転の残像: dphi は 1 コマで回った角、per は模様の周期の角。draw(phi) を何回か重ねる。
 * 速すぎるときは smear で模様をぼかした輪にする
 */
export function spun(
  ctx: CanvasRenderingContext2D,
  phi: number,
  dphi: number,
  per: number,
  draw: (ph: number) => void,
  smear: (() => void) | null,
  on: boolean,
): void {
  const a = Math.abs(dphi);
  if (!on || a < per * 0.18) {
    draw(phi);
    return;
  }
  if (a >= per * 1.5 && smear) {
    smear();
    /* 実際の回転は速すぎて止まって見えるので、回る向きへ 1 秒に模様 4 つ分だけ流れる模様を重ねる */
    ctx.globalAlpha = 0.55;
    draw(Math.sign(dphi) * (perfNow() / 1000) * per * 4);
    ctx.globalAlpha = 1;
    return;
  }
  const K = Math.min(9, Math.ceil(a / (per * 0.12)));
  for (let k = 0; k < K; k++) {
    ctx.globalAlpha = (0.25 + (0.75 * (k + 1)) / K) * Math.min(1, 2.2 / K);
    draw(phi - (dphi * (K - 1 - k)) / K);
  }
  ctx.globalAlpha = 1;
}

/** 白黒に 4 分割した丸（衝突試験のダミー人形の印のような）を部品と同じ角度で回す */
export function rotMark(
  ctx: CanvasRenderingContext2D,
  C: Colors,
  cx: number,
  cy: number,
  ang: number,
  d: number,
  blur: boolean,
  r = 10,
): void {
  const draw = (ph: number) => {
    for (let q = 0; q < 4; q++) {
      ctx.fillStyle = q % 2 ? C.surface : C.ink;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, ph + (q * Math.PI) / 2, ph + ((q + 1) * Math.PI) / 2);
      ctx.closePath();
      ctx.fill();
    }
  };
  spun(
    ctx,
    -ang,
    -d,
    Math.PI,
    draw,
    () => {
      ctx.fillStyle = C.ink3;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, TAU);
      ctx.fill();
    },
    blur,
  );
  ctx.strokeStyle = C.ink2;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.stroke();
}
/** 横から見た回る部品の面に、回転とともに上下へ流れる線を n 本描く（溝のない部品でも回っているのが分かるように） */
export function faceLines(
  c: Fit,
  x0: number,
  x1: number,
  cy: number,
  r: number,
  n: number,
  phi: number,
  dphi: number,
  col: string,
  blur: boolean,
): void {
  const { ctx, X, Y } = c;
  ctx.strokeStyle = col;
  ctx.lineWidth = 1.2;
  const draw = (ph: number) => {
    for (let k = 0; k < n; k++) {
      const a = ph + (k * TAU) / n;
      if (Math.sin(a) <= 0) continue;
      const y = cy - r * Math.cos(a);
      ctx.beginPath();
      ctx.moveTo(X(x0) + 1, Y(y));
      ctx.lineTo(X(x1) - 1, Y(y));
      ctx.stroke();
    }
  };
  spun(
    ctx,
    phi,
    dphi,
    TAU / n,
    draw,
    () => {
      ctx.globalAlpha *= 0.4;
      for (let y = cy - r; y <= cy + r; y += 2.5) {
        ctx.beginPath();
        ctx.moveTo(X(x0) + 1, Y(y));
        ctx.lineTo(X(x1) - 1, Y(y));
        ctx.stroke();
      }
      ctx.globalAlpha /= 0.4;
    },
    blur,
  );
}
