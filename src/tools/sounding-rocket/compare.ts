/** 飛び方の比較。高度の軌跡と、着いた位置の地図に、打ち上げた条件を重ねる。どちらも背景の色が明暗の配色によらない */
import { arrival } from './events';
import { DOWN } from './flight';
import type { Flight } from './track';

export interface Run {
  f: Flight;
  name: string;
  /** 色と番号。0〜5。-1 はまだ打ち上げていない条件 */
  n: number;
}
/** 番号の順の色。色だけで見分けなくてよいように、図と一覧に番号も出す */
export const COLS = ['#f2c230', '#3987e5', '#f0643c', '#4fd0a0', '#d55181', '#9085e9'];
export const col = (r: Run): string => COLS[r.n] ?? '#fff';
const HALO = 'rgb(6 10 18 / .8)';
function size(cv: HTMLCanvasElement): { c: CanvasRenderingContext2D; W: number; H: number } | null {
  const r = Math.min(2, devicePixelRatio || 1),
    W = cv.clientWidth,
    H = cv.clientHeight,
    c = cv.getContext('2d');
  if (!c || !W) return null;
  cv.width = Math.round(W * r);
  cv.height = Math.round(H * r);
  c.setTransform(r, 0, 0, r, 0, 0);
  c.clearRect(0, 0, W, H);
  c.lineCap = c.lineJoin = 'round';
  return { c, W, H };
}
const nice = (v: number, n: number): number => {
  const s = v / n,
    p = 10 ** Math.floor(Math.log10(s)),
    m = s / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
};
const along = (f: Flight, t: number): [number, number] => {
  const s = f.at(t),
    p = s.pos;
  return [(p[0] * DOWN[0] + p[2] * DOWN[2]) / 1e3, s.alt / 1e3];
};
/** 目盛りの数。足し算の誤差を落とす */
const num = (v: number) => String(+v.toFixed(3)).replace('-', '−');
/** 縁取りのある文字 */
const word = (c: CanvasRenderingContext2D, t: string, x: number, y: number, ink = '#fff') => {
  c.strokeStyle = HALO;
  c.lineWidth = 3.5;
  c.strokeText(t, x, y);
  c.fillStyle = ink;
  c.fillText(t, x, y);
};
/** 縁取りのある軌跡 */
const trace = (c: CanvasRenderingContext2D, r: Run, on: boolean, p: (t: number) => [number, number]) => {
  /* 選んでいない条件は少し薄くする */
  c.globalAlpha = on ? 1 : 0.6;
  c.beginPath();
  for (let i = 0; i <= 400; i++) c.lineTo(...p((i / 400) * r.f.land));
  c.strokeStyle = HALO;
  c.lineWidth = on ? 7 : 4.6;
  c.stroke();
  c.strokeStyle = col(r);
  c.lineWidth = on ? 3.4 : 2;
  if (r.n < 0) c.setLineDash([7, 5]);
  c.stroke();
  c.setLineDash([]);
  c.globalAlpha = 1;
};
/** 番号の入った丸。まだ打ち上げていない条件は番号なし */
const badge = (c: CanvasRenderingContext2D, r: Run, x: number, y: number) => {
  c.beginPath();
  c.arc(x, y, r.n < 0 ? 5 : 8.5, 0, 7);
  c.fillStyle = col(r);
  c.strokeStyle = HALO;
  c.lineWidth = 3;
  c.stroke();
  c.fill();
  if (r.n < 0) return;
  c.font = '700 12px system-ui,sans-serif';
  c.textAlign = 'center';
  c.fillStyle = '#0a0f16';
  c.fillText(String(r.n + 1), x, y + 4.3);
};
/** 高度 [km] ごとの空の色。空気の濃さに合わせて、青から黒へ変える */
const SKY: readonly [number, string][] = [
  [0, '#a9cdea'],
  [3, '#7fb2df'],
  [8, '#4b88c6'],
  [14, '#2a62a4'],
  [22, '#173f7a'],
  [32, '#0c244d'],
  [45, '#061229'],
  [65, '#030814'],
  [100, '#010206'],
];
/** 横から見た図。縦と横は同じ縮尺。now は選んでいる条件 */
export function side(cv: HTMLCanvasElement, runs: readonly Run[], now: Run): void {
  const o = size(cv);
  if (!o) return;
  const { c, W, H } = o,
    all = [...runs, now],
    L = 46,
    B = 42,
    T = 34,
    top = Math.max(...all.map((r) => r.f.top)) / 1e3,
    xs = all.flatMap((r) => Array.from({ length: 101 }, (_, i) => along(r.f, (i / 100) * r.f.land)[0])),
    x0 = Math.min(0, ...xs),
    x1 = Math.max(1, ...xs),
    k = Math.min((H - B - T) / (top * 1.04), (W - L - 22) / Math.max(1, (x1 - x0) * 1.08)),
    mid = (x0 + x1) / 2,
    X = (x: number) => L + (W - L - 22) / 2 + (x - mid) * k,
    Y = (y: number) => H - B - y * k,
    sy = nice((H - B - T) / k, 5),
    sx = nice((W - L - 22) / k, 6),
    /* 画面の上の端の高度 */
    ceil = (H - B) / k,
    g = c.createLinearGradient(0, H - B, 0, 0);
  for (const [i, [h, q]] of SKY.entries()) {
    if (h <= ceil) g.addColorStop(h / ceil, q);
    else {
      /* 端の高度の色を、前後の色から混ぜる */
      const [h0, q0] = SKY[i - 1],
        u = (ceil - h0) / (h - h0),
        v = (a: string, j: number) => Number.parseInt(a.slice(1 + 2 * j, 3 + 2 * j), 16);
      g.addColorStop(1, `rgb(${[0, 1, 2].map((j) => Math.round(v(q0, j) * (1 - u) + v(q, j) * u)).join(' ')})`);
      break;
    }
  }
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
  c.fillStyle = '#5d4b38';
  c.fillRect(0, H - B, W, B);
  c.font = '600 12px system-ui,sans-serif';
  c.lineWidth = 1;
  for (let y = 0; Y(y) > T - 8; y += sy) {
    c.fillStyle = 'rgb(255 255 255 / .2)';
    if (y) c.fillRect(L, Math.round(Y(y)), W - L, 1);
    c.textAlign = 'right';
    word(c, num(y), L - 8, Y(y) + 4);
  }
  c.textAlign = 'center';
  for (let x = Math.ceil((L - X(0)) / k / sx) * sx; X(x) < W - 14; x += sx) {
    if (X(x) < L) continue;
    c.fillStyle = 'rgb(255 255 255 / .6)';
    c.fillRect(Math.round(X(x)), H - B, 1, 5);
    word(c, num(x), X(x), H - B + 18);
  }
  c.textAlign = 'left';
  word(c, '高度 [km]', 8, 18);
  c.textAlign = 'right';
  word(c, `発射地点からの距離 [km]${W > 420 ? '（発射の向きがプラス）' : ''}`, W - 10, H - 7);
  /* 宇宙との境の目安 */
  if (Y(100) > T) {
    c.setLineDash([5, 4]);
    c.strokeStyle = 'rgb(255 255 255 / .7)';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(L, Y(100));
    c.lineTo(W, Y(100));
    c.stroke();
    c.setLineDash([]);
    word(c, '宇宙の境界（カーマンライン）', W - 10, Y(100) - 6);
  }
  for (const r of all)
    trace(c, r, r === now, (t) => {
      const [x, y] = along(r.f, t);
      return [X(x), Y(y)];
    });
  for (const r of all) {
    const [x, y] = along(r.f, r.f.topT);
    badge(c, r, X(x), Y(y));
  }
}
/** 上から見た地図。中心は発射台。e は画像の半分の幅 [km] */
export function map(
  cv: HTMLCanvasElement,
  runs: readonly Run[],
  now: Run,
  img: readonly { e: number; i: CanvasImageSource }[],
): void {
  const o = size(cv);
  if (!o) return;
  const { c, W, H } = o,
    all = [...runs, now],
    pts = all.flatMap((r) => [0, 0.5, 1].map((u) => r.f.at(r.f.land * u).pos)).concat([[0, 0, 0]]),
    xs = pts.map((p) => p[0] / 1e3),
    zs = pts.map((p) => p[2] / 1e3),
    cx = (Math.min(...xs) + Math.max(...xs)) / 2,
    cz = (Math.min(...zs) + Math.max(...zs)) / 2,
    half = Math.max(
      7,
      (Math.max(...xs) - Math.min(...xs)) * 0.75,
      ((Math.max(...zs) - Math.min(...zs)) * 0.75 * W) / H,
    ),
    k = W / 2 / half,
    X = (x: number) => W / 2 + (x - cx) * k,
    Y = (z: number) => H / 2 + (z - cz) * k;
  c.fillStyle = '#6b5c48';
  c.fillRect(0, 0, W, H);
  c.imageSmoothingQuality = 'high';
  for (const m of [...img].sort((a, b) => b.e - a.e)) c.drawImage(m.i, X(-m.e), Y(-m.e), 2 * m.e * k, 2 * m.e * k);
  for (const r of all)
    trace(c, r, r === now, (t) => {
      const p = r.f.at(t).pos;
      return [X(p[0] / 1e3), Y(p[2] / 1e3)];
    });
  c.fillStyle = '#fff';
  c.fillRect(X(0) - 5, Y(0) - 5, 10, 10);
  c.fillStyle = '#111';
  c.fillRect(X(0) - 3, Y(0) - 3, 6, 6);
  for (const r of all) {
    const p = r.f.at(r.f.land).pos;
    badge(c, r, X(p[0] / 1e3), Y(p[2] / 1e3));
  }
  c.font = '600 12px system-ui,sans-serif';
  const tag = (t: string, x: number, y: number) => {
    const w = c.measureText(t).width;
    c.textAlign = 'left';
    word(c, t, Math.min(W - w - 10, Math.max(10, x)), Math.min(H - 10, Math.max(18, y)));
  };
  /* 2 つの名前が重ならないように、互いに反対の側へ置く */
  const e = now.f.at(now.f.land).pos,
    low = e[2] > 0;
  tag('発射地点', X(0) + (e[0] > 0 ? -62 : 13), Y(0) + 4);
  tag(arrival(now.f), X(e[0] / 1e3) - 12, Y(e[2] / 1e3) + (low ? 25 : -15));
  const s = nice(half * 2, 5);
  c.fillStyle = HALO;
  c.fillRect(W - 15 - s * k, H - 15, s * k + 2, 5);
  c.fillStyle = '#fff';
  c.fillRect(W - 14 - s * k, H - 14, s * k, 3);
  c.textAlign = 'right';
  word(c, `${num(s)} km`, W - 14, H - 21);
  c.textAlign = 'left';
  word(c, '北 ↑', 10, H - 11);
}
