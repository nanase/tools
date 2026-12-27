/** 2 つの部屋と扉の図。部屋の色・壁の厚み・引き戸だけの絵に、顔だけの悪魔を置く */
import { clamp } from '@lib/num/clamp';
import { COL, font, kelvin, surface } from './fig';
import { type Demon, type Gas, type Judge, MS } from './gas';
import { EYE_Y, eyeAt, HEAD, imp, type Pose, TALL } from './imp';
import { ROOM_NAME } from './params';
import type { Door, Rect } from './rooms';

type G = CanvasRenderingContext2D;
type Map1 = (v: number) => number;
type RGB = readonly [number, number, number];
interface Look {
  wall: string;
  /** 縦の仕切りで悪魔が立つ台 */
  ledge: string;
  door: string;
  /** 部屋の色。300 K・冷たい・熱い */
  room: RGB;
  cold: RGB;
  hot: RGB;
}
const DARK: Look = {
  wall: '#7e8a92',
  ledge: '#4d575e',
  door: '#eeb27d',
  room: [27, 33, 38],
  cold: [20, 82, 116],
  hot: [146, 66, 34],
};
const LIGHT: Look = {
  wall: '#98a3ab',
  ledge: '#7b868e',
  door: '#d98f54',
  room: [234, 237, 232],
  cold: [150, 208, 230],
  hot: [247, 178, 138],
};

const BOX_TOP = 40;
/** 箱の高さを幅から決める（幅 : 高さ = 2 : 1、上に判断の欄） */
export function fitBox(c: HTMLCanvasElement, max: number): void {
  const want = Math.round(Math.min(max, (c.clientWidth - 16) / 2 + BOX_TOP + 8));
  if (want > 0 && Math.abs(c.clientHeight - want) > 1) c.style.height = `${want}px`;
}
/** 今の判断を図に出しておく時間 */
const FRESH = 0.45;
const freshOf = (gas: Gas, d: Demon): Judge | null =>
  d.last && gas.policy() && gas.t - d.last.t < FRESH && d.last.i < gas.n ? d.last : null;
/** 判断の文字。右左だけで決める側では速さを書かない */
function verdict(gas: Gas, L: Judge): string {
  const p = gas.policy(),
    v = `${Math.round(L.v * MS)} m/s`,
    from = `${ROOM_NAME[gas.rooms.layout][L.s]}から`,
    ok = L.ok ? '通す' : '通さない',
    bySpeed = p && p[L.s][0] !== p[L.s][1],
    bySide = p && (p[0][0] !== p[1][0] || p[0][1] !== p[1][1]);
  if (gas.mode === 'rule' && bySpeed && bySide) return `${from} ${v} → ${ok}`;
  return bySpeed ? `${v} → ${ok}` : `${from} → ${ok}`;
}

const isLight = (c: string): boolean => {
  const h = c.length === 4 ? c[1] : c.slice(1, 3);
  return Number.parseInt(h, 16) > (c.length === 4 ? 8 : 128);
};
const css = (c: RGB): string => `rgb(${c.map(Math.round).join(' ')})`;
/** 部屋の色。300 K で無色、冷えるほど青、熱いほど橙 */
function roomColor(T: number, P: Look): string {
  if (!T) return css(P.room);
  const v = Math.log2(T) / 1.2,
    a = Math.min(1, Math.abs(v)) * 0.85,
    to = v < 0 ? P.cold : P.hot;
  return css(P.room.map((q, i) => q + (to[i] - q) * a) as unknown as RGB);
}

/* ---------- 動き ---------- */
/** 記録を消した赤みが残る時間 [秒] */
const FLUSH = 0.4;
function poseOf(gas: Gas, j: number, dx: number, dy: number, look: boolean): Pose {
  const l = Math.hypot(dx, dy) || 1,
    /* 気体の時刻で 1.1 秒に 1 回まばたきする。悪魔ごとにずらす */
    b = Math.abs(((gas.t * 0.9 + j * 0.31) % 1) - 0.5) * 2,
    h = (gas.t - gas.demons[j].erasedAt) / FLUSH;
  return {
    gx: look ? dx / l : 0,
    gy: look ? dy / l : 0,
    look,
    sleep: gas.mode === 'none',
    pull: gas.mode === 'none' ? 0 : gas.ajar(j),
    blink: look ? 0 : clamp(1 - b * 12, 0, 1),
    hot: h >= 0 && h < 1 ? 1 - h * h : 0,
  };
}

/* ---------- 絵 ---------- */
export function drawBox(c: HTMLCanvasElement, gas: Gas): void {
  const s0 = surface(c);
  if (!s0) return;
  const { g, w, h } = s0,
    P = isLight(COL.screen) ? LIGHT : DARK,
    /* 外の壁の厚み。壁は図の左右の端まで届く */
    pad = 8,
    bw = Math.min(w - 2 * pad, (h - BOX_TOP - pad) * 2),
    bh = bw / 2,
    x0 = (w - bw) / 2,
    y0 = BOX_TOP,
    s = bw / 2,
    X: Map1 = (v) => x0 + v * s,
    Y: Map1 = (v) => y0 + v * s,
    { list, solids, layout, inner, half } = gas.rooms,
    /* 厚みのない仕切りも、板に見える太さで描く */
    wh = solids.length ? 0 : clamp(bw / 95, 4, 7),
    { N, T } = gas.stats(),
    tone = (k: 0 | 1) => (N[k] ? roomColor(T[k], P) : css(P.room));

  /* 部屋の色 */
  g.fillStyle = tone(0);
  g.fillRect(x0, y0, bw, bh);
  g.fillStyle = tone(1);
  if (inner) {
    const a = half;
    g.fillRect(X(inner.x0 - a), Y(inner.y0 - a), (inner.x1 - inner.x0 + 2 * a) * s, (inner.y1 - inner.y0 + 2 * a) * s);
  } else g.fillRect(X(1), y0, bw / 2, bh);

  /* 分子。数が少ないときは大きく描く */
  const rr = Math.max(2.6, gas.r * s) * (gas.n <= 4 ? 2.4 : gas.n <= 20 ? 1.7 : gas.n <= 150 ? 1.25 : 1),
    rw = Math.max(gas.r, rr / s),
    off = clearOf(gas.r, rw + wh / s),
    px = new Float64Array(gas.n),
    py = new Float64Array(gas.n);
  for (let i = 0; i < gas.n; i++) {
    px[i] = X(clamp(solids.length ? gas.x[i] : 1 + off(gas.x[i] - 1), rw, 2 - rw));
    py[i] = Y(clamp(gas.y[i], rw, 1 - rw));
  }
  const all = Array.from({ length: gas.n }, (_, i) => i);
  molecules(g, gas, all, px, py, rr);

  /* 外の壁と仕切り */
  g.fillStyle = P.wall;
  g.beginPath();
  g.rect(x0 - pad, y0 - pad, bw + 2 * pad, bh + 2 * pad);
  g.rect(x0, y0, bw, bh);
  g.fill('evenodd');
  g.beginPath();
  for (const q of boardsOf(gas, X, Y, wh)) g.rect(q.x0, q.y0, q.x1 - q.x0, q.y1 - q.y0);
  g.fill();
  g.fillStyle = P.door;
  list.forEach((_, j) => {
    door(g, gas, j, X, Y, s, wh);
  });

  const top = layout === 'half' && list.length === 1,
    fresh = gas.demons.map((d) => freshOf(gas, d)),
    tail = Math.min(...list.map((d) => d.tail)),
    at = (d: Door) => {
      if (top) {
        const k = clamp(bw / 450, 0.8, 1.45);
        return { x: X(1), y: y0 + (TALL + 3) * k, k };
      }
      const k = clamp((tail * s) / (TALL + 2), 0.46, 1),
        gap = d.hw * s;
      /* 長い通路の上の扉では、頭が箱の上の文字にかからない高さまで、壁の面の上に下げる */
      return d.ny
        ? { x: X(d.x) + gap + 17 * k, y: Math.max(Y(d.y - half), y0 + TALL * k), k }
        : { x: X(d.x), y: Y(d.y) + gap + (TALL + 1) * k, k };
    },
    spots = list.map(at);

  /* 悪魔、目から伸びる線、見ている分子、そのマーク、番号の順に重ねる */
  const poses = spots.map((q, j) => {
    const L = fresh[j];
    return poseOf(gas, j, L ? px[L.i] - q.x : 0, L ? py[L.i] - q.y - EYE_Y * q.k : 0, !!L);
  });
  list.forEach((d, j) => {
    if (gas.mode === 'none' && !top) return;
    const q = spots[j];
    if (!d.ny) {
      /* 縦の仕切りでは、足もとに台を付ける */
      g.fillStyle = P.ledge;
      g.beginPath();
      g.roundRect(q.x - 13 * q.k, q.y, 26 * q.k, Math.max(2.5, 4 * q.k), 2);
      g.fill();
    }
    imp(g, q.x, q.y, q.k, poses[j]);
  });
  fresh.forEach((L, j) => {
    if (!L) return;
    const q = spots[j],
      [ex, ey] = eyeAt(poses[j]);
    gaze(g, q.x + ex * q.k, q.y + ey * q.k, px[L.i], py[L.i], rr + 4, clamp((FRESH - (gas.t - L.t)) / 0.12, 0, 1));
  });
  const seen = fresh.flatMap((L) => (L ? [L.i] : []));
  molecules(g, gas, seen, px, py, rr);
  g.strokeStyle = COL.ink;
  g.lineWidth = 2;
  for (const i of seen) {
    g.beginPath();
    g.arc(px[i], py[i], rr + 4, 0, 2 * Math.PI);
    g.stroke();
  }
  if (list.length > 1)
    list.forEach((_, j) => {
      const q = spots[j],
        L = fresh[j];
      if (gas.mode === 'none') return;
      tag(g, j, q.x + (HEAD + 2.5) * q.k, q.y - 7 * q.k);
      if (L) tag(g, j, ...tagAt(px[L.i], py[L.i], rr + 7, spots));
    });
  words(g, gas, w, x0, y0, bw, N, T);
}

/**
 * 厚みのない仕切りからの距離を、描く距離に直す。計算では仕切りから r の所で跳ね返る分子を、板の外の w の所で跳ね返るように描く。
 * r より近いのは扉を抜けている分子だけなので、0 から w までをつないで、抜ける前後で位置を飛ばさない
 */
export const clearOf = (r: number, w: number) => {
  const far = 4 * w;
  return (d: number): number => {
    const a = Math.abs(d);
    if (a >= far) return d;
    return Math.sign(d) * (a < r ? (a * w) / r : w + ((a - r) * (far - w)) / (far - r));
  };
};

/** ids の分子を、色ごとにまとめて描く */
function molecules(g: G, gas: Gas, ids: readonly number[], px: Float64Array, py: Float64Array, r: number): void {
  for (const fast of [true, false]) {
    g.fillStyle = fast ? COL.ch1 : COL.ch2;
    g.beginPath();
    for (const i of ids) {
      if (gas.speed(i) > gas.vth !== fast) continue;
      g.moveTo(px[i] + r, py[i]);
      g.arc(px[i], py[i], r, 0, 7);
    }
    g.fill();
  }
}

/** 仕切りの板 [px]。厚みのない仕切りは、扉のあいだを半分の厚み wh の板でつなぐ */
function boardsOf(gas: Gas, X: Map1, Y: Map1, wh: number): Rect[] {
  const { list, solids } = gas.rooms;
  if (solids.length) return solids.map((q) => ({ x0: X(q.x0), x1: X(q.x1), y0: Y(q.y0), y1: Y(q.y1) }));
  const out: Rect[] = [];
  let from = 0;
  for (const d of [...list, null]) {
    out.push({ x0: X(1) - wh, x1: X(1) + wh, y0: Y(from), y1: Y(d ? d.y - d.hw : 1) });
    if (d) from = d.y + d.hw;
  }
  return out;
}
/** 両引きの扉。開くと 2 枚が壁の上へ滑り、分子の通る口があく */
function door(g: G, gas: Gas, j: number, X: Map1, Y: Map1, s: number, wh: number): void {
  const { list, layout, half } = gas.rooms,
    d = list[j],
    L = d.hw * s,
    /* 滑って入る長さ。隣の扉と壁を分け合う */
    room = Math.min(d.hw, d.tail * (layout === 'half' && list.length > 1 ? 0.46 : 0.94)) * s,
    near = 0.9 * L * gas.ajar(j),
    /* 壁に入りきらない分は縮める */
    far = Math.min(L + near, L + room),
    len = far - near - 0.6,
    t = clamp((wh || half * s) * 0.62, 2.5, 5),
    cx = X(d.x),
    cy = Y(d.y);
  for (const a of [-far, near + 0.6]) {
    g.beginPath();
    if (d.ny) g.roundRect(cx + a, cy - t, len, 2 * t, 1.5);
    else g.roundRect(cx - t, cy + a, 2 * t, len, 1.5);
    g.fill();
  }
}

/** 悪魔の目から分子のマークへ引く線。測っていることを示す。a は濃さ */
function gaze(g: G, x: number, y: number, tx: number, ty: number, r: number, a: number): void {
  const l = Math.hypot(tx - x, ty - y),
    dx = (tx - x) / l,
    dy = (ty - y) / l;
  if (l < r + 4 || a <= 0) return;
  g.save();
  g.globalAlpha = 0.8 * a;
  g.strokeStyle = COL.dm;
  g.lineWidth = 1.5;
  g.lineCap = 'round';
  g.beginPath();
  /* 目に重ねず、少し離して引き始める */
  g.moveTo(x + dx * 5, y + dy * 5);
  g.lineTo(tx - dx * r, ty - dy * r);
  g.stroke();
  g.restore();
}

/** 悪魔の番号。扉のわきの悪魔・見ている分子・記憶の欄で対になる */
function tag(g: CanvasRenderingContext2D, j: number, x: number, y: number): void {
  g.save();
  g.font = font(700, 12, true);
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.lineWidth = 3;
  g.lineJoin = 'round';
  g.strokeStyle = COL.screen;
  g.strokeText(String(j + 1), x, y);
  g.fillStyle = COL.dm;
  g.fillText(String(j + 1), x, y);
  g.restore();
}
/** 輪の番号の置き場所。悪魔に重なるときは、輪の反対側へ逃がす */
function tagAt(x: number, y: number, r: number, imps: { x: number; y: number; k: number }[]): [number, number] {
  const spots: [number, number][] = [
    [x + r, y - r + 2],
    [x - r - 8, y - r + 2],
    [x + r, y + r],
    [x - r - 8, y + r],
  ];
  return (
    spots.find(([a, b]) =>
      imps.every((q) => Math.abs(a + 4 - q.x) > 15 * q.k + 5 || b < q.y - TALL * q.k - 6 || b > q.y + 7),
    ) ?? spots[0]
  );
}

/** 今の判断と、部屋ごとの温度・分子の数 */
function words(
  g: G,
  gas: Gas,
  w: number,
  x0: number,
  y0: number,
  bw: number,
  N: readonly number[],
  T: readonly number[],
): void {
  const { list, inner, layout } = gas.rooms,
    names = ROOM_NAME[layout],
    j = gas.latest(),
    L = j < 0 ? null : freshOf(gas, gas.demons[j]),
    at = w / 2,
    ty = 15;
  g.textBaseline = 'middle';
  g.font = font(700, 14);
  g.textAlign = 'center';
  if (gas.mode === 'none') {
    g.fillStyle = COL.ink3;
    g.fillText('扉は開いたまま', at, ty);
  } else if (gas.mode === 'hand') {
    g.fillStyle = gas.hand ? COL.ink : COL.ink3;
    g.fillText(gas.hand ? '開いている' : '閉じている', at, ty);
  } else if (L) {
    g.fillStyle = COL.ink;
    g.fillText(`${list.length > 1 ? `悪魔 ${j + 1}: ` : ''}${verdict(gas, L)}`, at, ty);
  }
  g.textBaseline = 'top';
  /* 真ん中の部屋では、部屋の中に書くと分子が隠れるので箱の上に出す。狭い幅では上の数値の欄に任せる */
  if (inner && bw < 480) return;
  for (const k of [0, 1] as const) {
    const lab = `${names[k]} ${N[k] ? `${kelvin(T[k])} K` : '—'}`;
    g.font = font(700, 15, true);
    if (inner) {
      const x = k ? x0 + bw : x0,
        tw = g.measureText(lab).width;
      g.textAlign = k ? 'right' : 'left';
      g.fillStyle = COL.ink;
      g.fillText(lab, x, 6);
      g.font = font(500, 13);
      g.fillStyle = COL.ink2;
      g.fillText(`${N[k]} 個`, x + (k ? -tw - 8 : tw + 8), 8);
      continue;
    }
    const tx = k ? x0 + bw - 10 : x0 + 10,
      yy = y0 + 10,
      tw = Math.max(52, g.measureText(lab).width) + 10;
    g.textAlign = k ? 'right' : 'left';
    g.fillStyle = COL.screen;
    g.globalAlpha = 0.8;
    g.beginPath();
    g.roundRect(k ? tx + 5 - tw : tx - 5, yy - 4, tw, 40, 4);
    g.fill();
    g.globalAlpha = 1;
    g.fillStyle = COL.ink;
    g.fillText(lab, tx, yy);
    g.font = font(500, 13);
    g.fillStyle = COL.ink2;
    g.fillText(`${N[k]} 個`, tx, yy + 19);
  }
}
