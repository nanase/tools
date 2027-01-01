/** 波形の図（canvas）: 選んだ 1 ビットのデータ線の電圧と、Low を出力している側・コンデンサの充電・読み取る時刻 */
import { disc, type G, round, seg } from '@lib/gfx/board-parts';
import { clearedSurface } from '@lib/gfx/wave-canvas';
import { clamp } from '@lib/num/clamp';
import { T_MASTER } from './line';
import { COL, text } from './paint';
import { V_DIODE, VDD } from './sensor';
import { at, type Rec, readTimes, type Slot, slotAt, voltAt } from './sim';
import { heading } from './story';

/** 波形の左の余白（名前の欄）と右の余白 */
const LEFT = 88,
  RIGHT = 10;

/** 時刻 t に線を動かしている側の色 */
const colorAt = (r: Rec, t: number): string => {
  const m = at(r.master, t);
  return m === 1 ? COL.m : at(r.low, t) ? COL.s : m === 2 ? COL.ch1 : COL.ch2;
};
/** a〜b の電圧の線。線を動かしている側が変わる所で色を変える */
export function trace(
  g: G,
  r: Rec,
  [a, b]: readonly [number, number],
  X: (t: number) => number,
  Y: (v: number) => number,
  step: number,
  width: number,
): void {
  let col = '';
  g.lineJoin = 'round';
  g.lineWidth = width;
  for (let q = a; q <= b; q += step) {
    const c = colorAt(r, q),
      x = X(q),
      y = Y(voltAt(r, q));
    if (c === col) {
      g.lineTo(x, y);
      continue;
    }
    if (col) {
      g.lineTo(x, y);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(x, y);
    g.strokeStyle = c;
    col = c;
  }
  g.stroke();
}

/** ビットの図に出す最後の時刻。測定では、強いプルアップを終えた後の待機を映さない */
export const lastOf = (s: Slot): number => s.end - 1 - (s.kind === 'convert' ? T_MASTER.settle : 0);
/** i 番目のビットの図に出す時刻の範囲。始まりの少し前から映す */
function span(r: Rec, i: number): [number, number] {
  const s = r.slots[i];
  return [s.kind === 'convert' ? s.t : s.t - (s.end - s.t) * 0.05, lastOf(s)];
}
/** 図の上の x（左端から）に当たる時刻。i 番目のビットの中に収める */
export function timeAt(r: Rec, i: number, x: number, w: number): number {
  const [a, b] = span(r, i),
    s = r.slots[i];
  return clamp(a + ((x - LEFT) / (w - LEFT - RIGHT)) * (b - a), s.t, b);
}

/** 一定の条件の間だけ塗るバー。再生位置より後は薄くする */
function bar(
  g: G,
  X: (t: number) => number,
  [a, b, t, step]: readonly [number, number, number, number],
  y: number,
  h: number,
  col: string,
  on: (t: number) => boolean,
): void {
  const fill = (from: number, to: number, alpha: number) => {
    g.globalAlpha = alpha;
    round(g, X(from), y, X(to) - X(from), h, 2, col);
    g.globalAlpha = 1;
  };
  let from = Number.NaN;
  for (let q = a; q <= b + step; q += step) {
    const now = q <= b && on(q);
    if (now && Number.isNaN(from)) from = q;
    if (now || Number.isNaN(from)) continue;
    const to = Math.min(q, b);
    fill(from, to, 0.28);
    if (t > from) fill(from, Math.min(to, t), 1);
    from = Number.NaN;
  }
}

/** titled は、見出しを図の中に書くか */
export function drawWave(cv: HTMLCanvasElement, r: Rec, t: number, titled: boolean): void {
  const sf = clearedSurface(cv);
  if (!sf) return;
  const { g, w, h } = sf,
    now = slotAt(r, t),
    i = Math.max(0, now),
    s = r.slots[i],
    [a, b] = span(r, i),
    n = r.c.n,
    right = w - RIGHT,
    X = (q: number) => LEFT + ((q - a) / (b - a)) * (right - LEFT),
    laneH = w < 500 ? 13 : 15,
    /* 下のバー: マイコン・センサ・コンデンサ充電 */
    lanes: [string, string, (q: number) => boolean][] = [
      ['マイコン', COL.m, (q) => at(r.master, q) === 1],
      ...r.vc.map((_, k): [string, string, (q: number) => boolean] => [
        n === 1 ? 'センサ' : `センサ ${k + 1}`,
        COL.s,
        (q) => !!(at(r.low, q) & (1 << k)),
      ]),
      ['コンデンサ充電', COL.ch1, (q) => r.vc.some((vc) => at(r.v, q) - V_DIODE > at(vc, q))],
    ],
    yHigh = titled ? 58 : 30,
    yLow = h - 20 - lanes.length * laneH - 12,
    yLanes = yLow + 12,
    yEnd = yLanes + lanes.length * laneH,
    Y = (v: number) => yLow - (v / VDD) * (yLow - yHigh),
    step = Math.max(0.5, (b - a) / (right - LEFT) / 1.2);

  if (titled) text(g, heading(r, now), 14, 15, 14, COL.ink);
  for (const [name, v] of [
    ['High', VDD],
    ['Low', 0],
  ] as const) {
    seg(g, LEFT, Y(v), right, Y(v), COL.grid2, 1);
    text(g, name, LEFT - 10, Y(v), 12, COL.sink, { align: 'right', mono: true });
  }
  g.globalAlpha = 0.26;
  trace(g, r, [a, b], X, Y, step, 3.2);
  g.globalAlpha = 1;
  if (t > a) trace(g, r, [a, Math.min(b, t)], X, Y, step, 3.2);

  lanes.forEach(([name, col, on], k) => {
    const y = yLanes + k * laneH;
    text(g, name, LEFT - 10, y + laneH / 2, 10.8, col, { align: 'right' });
    round(g, LEFT, y + 2, right - LEFT, laneH - 4, 2, COL.grid);
    bar(g, X, [a, b, t, step], y + 2, laneH - 4, col, on);
  });

  /* 時刻の目盛り */
  if (s.kind === 'convert')
    text(g, '750 ms（短縮表示）', LEFT + (right - LEFT) * 0.82, yEnd + 11, 11.5, COL.sink, { align: 'center' });
  else {
    const ticks = s.kind === 'reset' ? [0, 480, 960] : [0, 15, 30, 60];
    ticks.forEach((q, k) => {
      const x = X(s.t + q);
      seg(g, x, yEnd, x, yEnd + 4, COL.sink, 1);
      text(g, `${q}${k === ticks.length - 1 ? ' µs' : ''}`, clamp(x, LEFT + 4, right - 14), yEnd + 12, 11, COL.sink, {
        align: 'center',
        mono: true,
      });
    });
  }

  /* 値を読み取る時刻 */
  const times = readTimes(r, i),
    reader = s.kind === 'write' ? COL.s : COL.m,
    yName = yHigh - 16;
  times.forEach((q, k) => {
    const x = X(s.t + q),
      y = Y(at(r.v, s.t + q));
    g.setLineDash([4, 3]);
    seg(g, x, yName + 7, x, yEnd, reader, 1.4);
    g.setLineDash([]);
    if (!k)
      text(g, s.kind === 'reset' ? 'プレゼンスパルス' : '読み取り', x + (times.length > 1 ? 4 : 0), yName, 12, reader, {
        align: 'center',
      });
    disc(g, x, y, 6, COL.screen);
    disc(g, x, y, 4.6, t >= s.t + q ? reader : COL.grid2);
  });

  /* 再生位置 */
  if (t >= a && t <= b + 1) {
    const x = X(Math.min(t, b));
    g.fillStyle = COL.ink;
    g.fillRect(x - 0.8, yHigh - 8, 1.6, yEnd - yHigh + 8);
    disc(g, x, yEnd + 1, 7.5, COL.ink);
    disc(g, x, yEnd + 1, 3.2, COL.screen);
  }
}
