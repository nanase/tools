/**
 * 変速機のページの図の共通部（色・部品の当たり判定・描く道具）。図は section.ts（展開図）・side.ts（右から見た図）・
 * cut.ts（遠心クラッチの拡大図）・slide.ts（歯車の横の動き）・drum.ts（ドラム）・graph.ts（回転数のグラフ）にある。
 * 図の関数の引数は、f は Model.snap() のスナップショット、prev は 1 フレーム前のスナップショット、C は色、o は表示の設定。
 * o: path は伝達経路の色、flow は伝達経路の点線、blur はモーションブラー、cut は遠心クラッチの拡大図、hl は強調する部品。
 * 描くたびに、名前を出す部品の形を描いた順に登録し直す。pick で引き、drawHL で縁取る
 */

import { fitContext, pixelRatio } from '@lib/gfx/canvas';
import { nowS } from '@lib/num/clock';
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
  /** 部品の基本の色（伝達・空転・停止）。凡例の見本と同じ */
  mPow: string;
  mSpin: string;
  mStop: string;
  mFric: string;
  slip: string;
  /** 指している部品の縁取りと、その外の細い線 */
  hl: string;
  hlEdge: string;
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
/** 部品の輪郭を、今の道に足す（画面の座標） */
export type Trace = (g: CanvasRenderingContext2D) => void;
/** 名前を出す部品。描いた順に並び、後のものが手前。name が空なら、奥の部品を隠すだけ */
export interface Hit {
  id: string;
  name: string;
  sub: string;
  parts: Trace[];
}
const HITS = new WeakMap<HTMLCanvasElement, Hit[]>();
export const hitsOf = (cv: HTMLCanvasElement): Hit[] => HITS.get(cv) ?? [];
export type AddHit = (name: string, sub: string, ...parts: Trace[]) => void;
/** 図の部品の一覧を空にし、足す関数を返す */
export function newHits(cv: HTMLCanvasElement): AddHit {
  const hits: Hit[] = [];
  HITS.set(cv, hits);
  return (name, sub, ...parts) => hits.push({ id: idOf(name), name, sub, parts });
}
const trace = (g: CanvasRenderingContext2D, h: Hit) => {
  g.beginPath();
  for (const p of h.parts) p(g);
};
/** 画面の点 (x, y) にある、いちばん手前の部品 */
export function pick(cv: HTMLCanvasElement, x: number, y: number): Hit | null {
  const g = cv.getContext('2d'),
    d = cv.width / cv.clientWidth;
  if (!g) return null;
  const h = hitsOf(cv).findLast((q) => {
    trace(g, q);
    return g.isPointInPath(x * d, y * d);
  });
  return h?.name ? h : null;
}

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
    mPow: v('--tm-m-pow', '#d85244'),
    mSpin: v('--tm-m-spin', '#929faa'),
    mStop: v('--tm-m-stop', '#dadeda'),
    mFric: v('--tm-m-fric', '#a07a54'),
    slip: v('--tm-slip', '#9a6c00'),
    hl: v('--tm-hl', '#ffc21a'),
    hlEdge: v('--tm-hl-edge', '#4a3500'),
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
/** 強調に使う、画面に出さない 2 枚のキャンバス（図ごと） */
const LAYERS = new WeakMap<HTMLCanvasElement, [HTMLCanvasElement, HTMLCanvasElement]>();
/**
 * 指している部品を、見えている形のまま黄色で縁取る。
 * 描いた順に、指している部品は塗り、ほかの部品は消していくと、手前の部品に隠れた分を除いた形が残る
 */
export function drawHL(
  cv: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  hl: string | null | undefined,
  C: Colors,
): void {
  const hits = hitsOf(cv);
  if (!hl || !hits.some((h) => h.id === hl)) return;
  let ls = LAYERS.get(cv);
  if (!ls) {
    ls = [document.createElement('canvas'), document.createElement('canvas')];
    LAYERS.set(cv, ls);
  }
  const d = cv.width / cv.clientWidth,
    [shape, rim] = ls,
    g = fitContext(shape, cv.clientWidth, cv.clientHeight, d),
    q = fitContext(rim, cv.clientWidth, cv.clientHeight, d);
  if (!g || !q) return;
  g.clearRect(0, 0, cv.clientWidth, cv.clientHeight);
  g.fillStyle = C.hl;
  for (const h of hits) {
    g.globalCompositeOperation = h.id === hl ? 'source-over' : 'destination-out';
    trace(g, h);
    g.fill();
  }
  /* 縁: 形を 8 方向へずらして太らせ、元の形で抜く。外側に暗い細い線を添え、明るい部品の上でも見分けられるようにする */
  q.setTransform(1, 0, 0, 1, 0, 0);
  q.globalCompositeOperation = 'source-over';
  q.clearRect(0, 0, rim.width, rim.height);
  const grow = (r: number) => {
    for (let k = 0; k < 8; k++) q.drawImage(shape, r * d * Math.cos((k * TAU) / 8), r * d * Math.sin((k * TAU) / 8));
  };
  grow(3.4);
  q.globalCompositeOperation = 'source-in';
  q.fillStyle = C.hlEdge;
  q.fillRect(0, 0, rim.width, rim.height);
  q.globalCompositeOperation = 'source-over';
  grow(2.4);
  q.globalCompositeOperation = 'destination-out';
  q.drawImage(shape, 0, 0);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(rim, 0, 0);
  ctx.globalAlpha = 0.24;
  ctx.drawImage(shape, 0, 0);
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
/** 図の周りの余白 [px] */
const PAD = 4;
/** 余白を除いて、図を描く大きさがあるか。隠れている間の大きさは 0 で、そのまま描くと縮尺が負になる */
export const drawable = (cv: HTMLCanvasElement): boolean => Math.min(cv.clientWidth, cv.clientHeight) > 2 * PAD;
export interface Fit {
  ctx: CanvasRenderingContext2D;
  W: number;
  H: number;
  s: number;
  sx: number;
  X: (x: number) => number;
  Y: (y: number) => number;
  hit: AddHit;
}
/** 世界座標の箱 [x0, y0, x1, y1] をキャンバスの中央に置く（kx は横の伸ばし） */
export function fitBox(cv: HTMLCanvasElement, box: [number, number, number, number], kx = 1): Fit {
  const { ctx, W, H } = prep(cv);
  const [x0, y0, x1, y1] = box,
    s = Math.min((W - 2 * PAD) / ((x1 - x0) * kx), (H - 2 * PAD) / (y1 - y0)),
    sx = s * kx;
  const ox = (W - sx * (x1 - x0)) / 2 - sx * x0,
    oy = (H - s * (y1 - y0)) / 2 - s * y0;
  return { ctx, W, H, s, sx, X: (x) => ox + sx * x, Y: (y) => oy + s * y, hit: newHits(cv) };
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
export const stName = (st: St) => (st === 'pow' ? '動力の伝達' : st === 'spin' ? '空転' : '停止');
export const subOf = (st: St, rpm: number) => `${stName(st)}・${fmt(Math.abs(rpm))} rpm`;

/**
 * 回転の残像: dphi は 1 フレームで回った角、per は模様の周期の角。draw(phi) を何回か重ねる。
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
    draw(Math.sign(dphi) * nowS() * per * 4);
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

/** 白黒に 4 分割した丸（衝突試験のダミー人形のマークのような）を部品と同じ角度で回す */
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
