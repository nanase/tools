/**
 * 全体図の座標: 機材の置き場所・足す所・落とす所・ギターの輪郭。塗り方は rig-art.ts が決める
 */
import { MAX_PEDALS, type Rack, type StageId } from './rig';

export const r1 = (v: number) => Math.round(v * 10) / 10;
/** ペダルの大きさと間隔、各列の頭の位置（viewBox 0 0 1000 440） */
export const PW = 104,
  PH = 136,
  STEP = 118,
  ROW = { pre: { x: 560, y: 40 }, post: { x: 342, y: 262 } } as const;
/** 機材の置き場所 [x, y, 幅, 高さ]。ギターは右上、アンプとキャビネットは左 */
export const FIX_AT = { pu: [680, 30, 300, 150], amp: [20, 222, 280, 74], cab: [20, 300, 280, 96] } as const;
export type Sec = 'pre' | 'post';
/**
 * ペダルの左端。アンプの前の列はギターから左へ並べる（信号は右から左。実物のペダルも入力が右）。
 * マイクの後ろの列は左から右へ
 */
export const pedalX = (sec: Sec, i: number): number => (sec === 'pre' ? ROW.pre.x - i * STEP : ROW.post.x + i * STEP);
/** 足す所の中心: 列の i 番目のペダルの手前（信号の上流の側）のすき間 */
const slotX = (sec: Sec, i: number): number =>
  sec === 'pre' ? ROW.pre.x - i * STEP + PW + (STEP - PW) / 2 : ROW.post.x + i * STEP - (STEP - PW) / 2;
export interface Layout {
  /** ペダルの左上 */
  at: Map<number, { x: number; y: number; sec: Sec; i: number }>;
  /** 足す所（＋）: 列・入れる位置・中心 */
  slots: { sec: Sec; i: number; x: number; y: number }[];
  outX: number;
}
export function layout(R: Rack): Layout {
  const at = new Map<number, { x: number; y: number; sec: Sec; i: number }>(),
    slots: Layout['slots'] = [];
  for (const sec of ['pre', 'post'] as const) {
    const { y } = ROW[sec],
      list = R[sec],
      cy = y + 64;
    list.forEach((p, i) => {
      at.set(p.id, { x: pedalX(sec, i), y, sec, i });
    });
    if (list.length < MAX_PEDALS)
      for (let i = 0; i <= list.length; i++) slots.push({ sec, i, x: slotX(sec, i), y: cy });
  }
  return { at, slots, outX: ROW.post.x + R.post.length * STEP + 8 };
}
/** 設定の窓を出す位置（viewBox の座標）: 機材の下の中央 */
export function anchorOf(L: Layout, id: StageId): { x: number; y: number } | null {
  if (id === 'pu' || id === 'amp' || id === 'cab') {
    const [x, y, w, h] = FIX_AT[id];
    return { x: x + w / 2, y: y + h + (id === 'pu' ? 20 : 4) };
  }
  const p = L.at.get(Number(id.slice(1)));
  return p ? { x: p.x + PW / 2, y: p.y + PH + 24 } : null;
}
/** ドラッグで落とす所: いちばん近い足す所（同じ列の上限は除く。動かすペダルの今の位置も候補） */
export function dropSlot(
  R: Rack,
  x: number,
  y: number,
  moving: number,
): { sec: Sec; i: number; x: number; y: number } | null {
  let best: { sec: Sec; i: number; x: number; y: number } | null = null,
    bd = 1e9;
  for (const sec of ['pre', 'post'] as const) {
    const list = R[sec],
      has = list.some((p) => p.id === moving);
    if (!has && list.length >= MAX_PEDALS) continue;
    const y0 = ROW[sec].y;
    for (let i = 0; i <= list.length; i++) {
      const sx = slotX(sec, i),
        sy = y0 + 64,
        d = Math.hypot(sx - x, (sy - y) * 1.5);
      if (d < bd) {
        bd = d;
        best = { sec, i, x: sx, y: sy };
      }
    }
  }
  return bd < 160 ? best : null;
}

/** 点を通るなめらかな線（Catmull-Rom を 3 次ベジエに） */
export function spline(pts: [number, number][]): string {
  const m = pts.length,
    at = (i: number) => pts[Math.max(0, Math.min(m - 1, i))];
  let d = `M${r1(pts[0][0])} ${r1(pts[0][1])}`;
  for (let i = 0; i < m - 1; i++) {
    const p0 = at(i - 1),
      p1 = at(i),
      p2 = at(i + 1),
      p3 = at(i + 2);
    d += `C${r1(p1[0] + (p2[0] - p0[0]) / 6)} ${r1(p1[1] + (p2[1] - p0[1]) / 6)} ${r1(p2[0] - (p3[0] - p1[0]) / 6)} ${r1(p2[1] - (p3[1] - p1[1]) / 6)} ${r1(p2[0])} ${r1(p2[1])}`;
  }
  return d;
}
/** 上から見たソリッドボディ（ネックは +x、駒の近くが原点。特定の製品の形ではない。カードの図柄と同じ） */
export const BODY: [number, number][] = [
  [29, -3],
  [26.2, -5.2],
  [27, -8.6],
  [31.5, -12.2],
  [36.5, -14.4],
  [39.2, -15.4],
  [39, -17.2],
  [36.4, -18],
  [32.6, -17.4],
  [28.5, -15.6],
  [23.5, -14],
  [17, -15.2],
  [9, -16.8],
  [1, -16],
  [-4.5, -11.5],
  [-6.8, -5],
  [-7, 1],
  [-5.8, 7.5],
  [-2, 13.8],
  [5, 16.9],
  [13, 16.4],
  [20, 14.2],
  [25.5, 14.6],
  [30.5, 15.6],
  [33.6, 14.4],
  [32.2, 11.4],
  [28.6, 8.6],
  [26.2, 5.2],
  [29, 3],
];
export const GUARD: [number, number][] = [
  [26, -3.4],
  [24, -8],
  [17, -11.4],
  [9, -12],
  [3, -9],
  [1.5, -5],
  [1.5, 3],
  [6, 7],
  [13, 8.5],
  [17.5, 12],
  [23, 10.6],
  [25.5, 7],
  [26, 3.4],
];
export const NUT = 78,
  SADDLE = 3;
/** ギターの図の倍率・原点と、傾ける角度 [度]（ヘッドを上げる） */
export const GK = 2.9,
  GX0 = FIX_AT.pu[0] + 40,
  GY0 = FIX_AT.pu[1] + 72,
  TILT = -15,
  /** 回す中心（ボディとネックのつなぎ目のあたり） */
  GC = [GX0 + GK * 40, GY0] as const;
/** ギターの図の点（傾けたあと） */
export function gPt(x: number, y: number): [number, number] {
  const a = (TILT * Math.PI) / 180,
    dx = GX0 + GK * x - GC[0],
    dy = GY0 + GK * y - GC[1];
  return [GC[0] + dx * Math.cos(a) - dy * Math.sin(a), GC[1] + dx * Math.sin(a) + dy * Math.cos(a)];
}
/** ギターのジャック（ケーブルの出口） */
export const JACK = gPt(-1.8, 14.6);
