/** 映像の一番下の時間の目盛り。流れる表示は現在を真ん中に固定し、全体の表示は打ち上げから着地までを 1 本に収める */
import type { Ev } from './events';
import type { Flight } from './track';

export type Mode = 'flow' | 'all';
const FONT = '600 12px system-ui,sans-serif',
  HOT = '#ff8a4c',
  LANES = [15, 31];
/** 速く再生するほど、流れる表示で広い範囲を見せる */
const zoom = (rate: number): number => 1 / rate ** 0.4;
export const clock = (t: number): string => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
/** 時刻から目盛りの上の位置 [px] への対応。出来事が続く所は広く、少ない所は狭くとり、幅はなめらかに変える */
export class Warp {
  private readonly s: Float64Array;
  private readonly D = 0.25;
  constructor(evs: readonly Ev[], end: number) {
    const n = Math.ceil(end / this.D) + 1,
      ts = [0, ...evs.map((e) => e.t).filter((t) => t > 0.01), end],
      need = new Float64Array(n);
    for (let i = 0, j = 0; i < n; i++) {
      while (j < ts.length - 2 && ts[j + 1] <= i * this.D) j++;
      need[i] = Math.min(64, Math.max(12, 46 / Math.max(0.1, ts[j + 1] - ts[j])));
    }
    /* 前後 2 秒の大きいほうにそろえてから、3 秒の幅で 3 回ならす */
    const wide = need.map((_, i) => Math.max(...need.subarray(Math.max(0, i - 8), i + 9)));
    let a = wide;
    for (let k = 0; k < 3; k++) {
      const c = new Float64Array(n + 1);
      for (let i = 0; i < n; i++) c[i + 1] = c[i] + a[i];
      a = a.map((_, i) => {
        const l = Math.max(0, i - 6),
          r = Math.min(n, i + 7);
        return (c[r] - c[l]) / (r - l);
      });
    }
    this.s = new Float64Array(n);
    for (let i = 1; i < n; i++) this.s[i] = this.s[i - 1] + ((a[i - 1] + a[i]) / 2) * this.D;
  }
  at(t: number): number {
    const { s, D } = this,
      i = Math.min(s.length - 2, Math.max(0, Math.floor(t / D)));
    return s[i] + (s[i + 1] - s[i]) * (t / D - i);
  }
  /** 位置から時刻を引く */
  back(p: number): number {
    const { s, D } = this;
    let a = 0,
      b = s.length - 2;
    while (a < b) {
      const m = (a + b + 1) >> 1;
      if (s[m] <= p) a = m;
      else b = m - 1;
    }
    return (a + (p - s[a]) / (s[a + 1] - s[a])) * D;
  }
}
/** 流れる表示で、t から目盛りを dx だけ引いたときの時刻 */
export const pull = (w: Warp, t: number, dx: number, rate: number): number => w.back(w.at(t) - dx / zoom(rate));
interface Put {
  e: Ev;
  /** 目盛りの上の位置と、文字の左端 [px] */
  x: number;
  l: number;
  w: number;
  lane: number;
}
/** 大事なものから順に 2 段へ置き、入らない文字は省く（点は残る） */
function place(
  c: CanvasRenderingContext2D,
  evs: readonly Ev[],
  X: (t: number) => number,
  lo: number,
  hi: number,
): Put[] {
  const used: [number, number][][] = LANES.map(() => []);
  c.font = FONT;
  return [...evs]
    .sort((a, b) => b.w - a.w || a.t - b.t)
    .map((e) => {
      const x = X(e.t),
        w = c.measureText(e.name).width,
        l = Math.min(hi - w, Math.max(lo, x - w / 2)),
        lane = LANES.findIndex(
          (_, k) =>
            !used[k].some(([a, b]) => l < b + 10 && l + w > a - 10) &&
            /* 上の段の文字から下りる線が、下の段の文字を横切らないようにする */
            (k > 0 || !used[1].some(([a, b]) => x > a - 4 && x < b + 4)),
        );
      if (lane >= 0) used[lane].push([l, l + w]);
      return { e, x, l, w, lane };
    });
}
let memo: { evs: readonly Ev[]; k: number; put: Put[] } | null = null;
const GAPS = [1, 5, 10, 30, 60, 300];
export function drawLine(
  cv: HTMLCanvasElement,
  f: Flight,
  evs: readonly Ev[],
  warp: Warp,
  t: number,
  mode: Mode,
  rate: number,
): void {
  const r = Math.min(3, devicePixelRatio || 1),
    W = cv.clientWidth,
    H = cv.clientHeight,
    c = cv.getContext('2d');
  if (!c || !W) return;
  if (cv.width !== Math.round(W * r) || cv.height !== Math.round(H * r)) {
    cv.width = Math.round(W * r);
    cv.height = Math.round(H * r);
  }
  c.setTransform(r, 0, 0, r, 0, 0);
  c.clearRect(0, 0, W, H);
  const y = 44,
    pad = 16,
    flow = mode === 'flow',
    k = flow ? zoom(rate) : (W - 2 * pad) / f.end,
    o = flow ? W / 2 - warp.at(t) * k : pad,
    X = (s: number) => o + (flow ? warp.at(s) : s) * k;
  c.lineCap = 'round';
  c.lineWidth = 4;
  const bar = (a: number, b: number, col: string) => {
    a = Math.max(-9, a);
    b = Math.min(W + 9, b);
    if (b <= a) return;
    c.strokeStyle = col;
    c.beginPath();
    c.moveTo(a, y);
    c.lineTo(b, y);
    c.stroke();
  };
  bar(X(0), X(f.end), 'rgb(255 255 255 / .28)');
  if (t > 0) bar(X(0), X(t), HOT);
  /* 時刻。きりのよい時刻ほど、間がつまった所でも残す */
  c.font = '500 11px system-ui,sans-serif';
  c.textAlign = 'center';
  const s0 = flow ? Math.max(0, Math.floor(warp.back((-40 - o) / k))) : 0,
    s1 = flow ? Math.min(f.end, warp.back((W + 40 - o) / k)) : f.end;
  for (let s = s0; s <= s1; s++) {
    const g = s ? (GAPS.findLast((q) => s % q === 0) as number) : 300,
      x = X(s),
      room = Math.min(x - X(s - g), X(s + g) - x);
    if (s && room < 46) continue;
    c.fillStyle = 'rgb(255 255 255 / .62)';
    c.fillText(clock(s), Math.max(x, flow ? -99 : 16), 60);
    c.fillStyle = 'rgb(255 255 255 / .4)';
    c.fillRect(x - 0.5, y + 3, 1, 4);
  }
  /* 出来事 */
  let put: Put[];
  if (flow) {
    if (memo?.evs !== evs || memo.k !== k) memo = { evs, k, put: place(c, evs, (s) => warp.at(s) * k, -1e9, 1e9) };
    put = memo.put.map((p) => ({ ...p, x: p.x + o, l: p.l + o }));
  } else
    put = place(
      c,
      evs.filter((e) => e.big),
      X,
      6,
      W - 6,
    );
  c.font = FONT;
  c.textAlign = 'left';
  for (const { e, x, l, lane } of put) {
    if (x < -120 || x > W + 120) continue;
    const old = e.t <= t;
    c.fillStyle = old ? '#ffc3a0' : '#fff';
    if (lane >= 0) {
      /* 上の段から下りる線は、下の段の文字の所で切る */
      const cut = lane === 0 && put.some((p) => p.lane === 1 && x > p.l - 4 && x < p.l + p.w + 4);
      c.globalAlpha = 0.45;
      if (cut) {
        c.fillRect(x - 0.5, LANES[0] + 4, 1, 1);
        c.fillRect(x - 0.5, LANES[1] + 3, 1, y - LANES[1] - 7);
      } else c.fillRect(x - 0.5, LANES[lane] + 4, 1, y - LANES[lane] - 8);
      c.globalAlpha = 1;
      c.fillText(e.name, l, LANES[lane]);
    }
    /* 名前の出ない小さな出来事は、短い線だけにする */
    if (lane >= 0) c.fillRect(x - 1, y - 5, 2, 10);
    else c.fillRect(x - 0.5, y - 4, 1, 8);
  }
  if (flow) {
    /* 両端は、続きがあることがわかるように少しずつ薄くして消す。全体の表示の両端は打ち上げと着地なので消さない */
    const e = Math.min(110, W * 0.2),
      g = c.createLinearGradient(0, 0, W, 0);
    for (const [p, a] of [
      [0, 1],
      [0.35, 0.55],
      [1, 0],
    ]) {
      g.addColorStop((p * e) / W, `rgb(0 0 0 / ${a})`);
      g.addColorStop(1 - (p * e) / W, `rgb(0 0 0 / ${a})`);
    }
    c.globalCompositeOperation = 'destination-out';
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'source-over';
  }
  /* 現在 */
  const x = X(t);
  c.fillStyle = HOT;
  c.strokeStyle = '#fff';
  c.lineWidth = 2;
  c.beginPath();
  c.arc(x, y, 7, 0, 7);
  c.fill();
  c.stroke();
}
