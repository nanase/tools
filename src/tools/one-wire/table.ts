/**
 * 通信の一覧（canvas）。広い画面では 1 行に 1 バイトの表、狭い画面では 2 段に並べた区間と今のバイトの 8 ビットを描く。
 * 描いたビットの位置を返し、クリックした位置のビットを hitAt で調べる
 */
import { type G, round } from '@lib/gfx/board-parts';
import { clearedSurface } from '@lib/gfx/wave-canvas';
import { COL, outline, text } from './paint';
import type { Box } from './parts';
import { VDD } from './sensor';
import {
  type Byte,
  byteAt,
  expected,
  type Group,
  hex2,
  known,
  type Name,
  partial,
  type Rec,
  slotAt,
  weight,
} from './sim';
import { heading, partialText, weightText } from './story';
import { trace } from './waveform';

/** 押せる範囲と、選ぶビットの番号 */
export interface Hit extends Box {
  i: number;
}
export const hitAt = (hits: readonly Hit[], x: number, y: number): number =>
  hits.find((h) => x >= h.x && x < h.x + h.w && y >= h.y && y < h.y + h.h)?.i ?? -1;

const sideColor = (side: Byte['side']): string => (side === 'm' ? COL.m : side === 's' ? COL.s : COL.sink);
const isWait = (b: Byte): boolean => b.n === 1;

/** 1 ビットのマス。小さな波形・値・重み（温度のビットだけ）を描く。slim は波形を省いた低いマス */
function cell(g: G, r: Rec, i: number, t: number, b: Box, slim = false): void {
  const now = slotAt(r, t),
    s = r.slots[i],
    { side } = byteAt(r, i),
    done = now >= i && known(r, i, t),
    mid = b.x + b.w / 2,
    temp = side === 's';
  if (done && s.bit && temp) round(g, b.x + 1.5, b.y + 1, b.w - 3, b.h - 2, 4, COL.dark ? '#24523a' : '#cfe9d8');
  outline(g, b.x + 1.5, b.y + 1, b.w - 3, b.h - 2, 4, i === now ? COL.ink : COL.grid2, i === now ? 2.4 : 1);
  if (!slim) {
    const x0 = b.x + 4,
      w = b.w - 8,
      y0 = b.y + b.h - 6,
      amp = Math.min(13, b.h * 0.4),
      len = s.end - s.t;
    g.globalAlpha = done || i === now ? 1 : 0.3;
    trace(
      g,
      r,
      [s.t, s.end],
      (q) => x0 + ((q - s.t) / len) * w,
      (v) => y0 - (v / VDD) * amp,
      len / w / 1.5,
      1.8,
    );
    g.globalAlpha = 1;
  }
  if (side === 'x') return;
  if (done || slim)
    text(
      g,
      done ? String(s.bit) : '·',
      mid,
      b.y + (slim ? b.h / 2 + 0.5 : temp ? 24 : 14),
      slim ? 13 : 16,
      temp && s.bit !== expected(r, i) ? COL.warn : done && s.bit && temp ? COL.ink : sideColor(side),
      { align: 'center', mono: true },
    );
  if (temp)
    text(g, weightText(weight(r, i)), mid, b.y + 9.5, b.w < 24 ? 8 : b.w < 38 ? 9 : 10, COL.sink, {
      align: 'center',
      mono: true,
    });
}

const HEAD = 24,
  GAP = 4;
const rowHeight = (b: Byte): number => (b.side === 's' ? 56 : b.name === 'ROM コード' ? 24 : isWait(b) ? 38 : 44);
/** 表の高さ [px]。バイトの数で変わる */
export const tableHeight = (r: Rec): number => r.bytes.reduce((a, b) => a + rowHeight(b) + GAP, HEAD + 2);

/** 行の右の値。温度のバイトは、そのバイトまでの温度 */
function temperature(r: Rec, b: Byte, t: number): string {
  if (!known(r, b.from, t)) return '--';
  return `${partialText(partial(r, Math.min(t, r.slots[b.from + b.n - 1].end)))} °C`;
}
export function drawTable(cv: HTMLCanvasElement, r: Rec, t: number, hint: string): Hit[] {
  const sf = clearedSurface(cv),
    hits: Hit[] = [];
  if (!sf) return hits;
  const { g, w } = sf,
    now = slotAt(r, t),
    narrow = w < 400,
    pick = <T>(a: T, b: T): T => (narrow ? a : b),
    cw = (w - pick(96, 112) - 12) / 8,
    xn = 12 + cw * 8,
    small = pick(11, 12),
    plain = { weight: 500 } as const;
  text(g, '下位ビットから順に送信 →', 8, 12, small, COL.sink, plain);
  text(g, hint, w - 8, 12, small, COL.sink, { align: 'right', ...plain });
  let y = HEAD;
  r.bytes.forEach((b, k) => {
    const h = rowHeight(b),
      slim = h < 30,
      last = b.from + b.n - 1,
      here = now >= b.from && now <= last,
      done = now >= b.from && known(r, last, t),
      ink = done ? COL.ink : COL.sink,
      value = done ? hex2(b.value) : '--';
    if (here) round(g, 2, y - 2, w - 4, h + 4, 5, COL.grid);
    for (let j = 0; j < b.n; j++) {
      const box: Box = { x: 6 + j * cw, y, w: isWait(b) ? cw * 8 : cw, h };
      cell(g, r, b.from + j, t, box, slim);
      hits.push({ ...box, y: y - GAP / 2, h: h + GAP, i: b.from + j });
    }
    if (b.side === 's') {
      text(g, temperature(r, b, t), xn, y + 19, pick(13, 15), COL.ink, { mono: true });
      text(g, here && t < r.dur ? '途中の値' : b.name, xn, y + 39, small, COL.sink, plain);
    } else if (isWait(b))
      text(g, b.name, xn, y + h / 2 + 1, small + 0.5, now >= b.from ? COL.ink : COL.sink, { weight: 600 });
    else if (slim) {
      text(g, value, xn, y + h / 2 + 0.5, 13, ink, { mono: true });
      /* 名前は 8 行の先頭だけに書く */
      if (r.bytes[k - 1].name !== b.name) text(g, b.name, xn + 26, y + h / 2 + 0.5, pick(9.5, 10.5), COL.sink, plain);
    } else {
      text(g, value, xn, y + 13, 15, ink, { mono: true });
      text(g, b.name, xn, y + 31, small, ink, plain);
    }
    y += h + GAP;
  });
  return hits;
}

/** 狭い画面の区間の短い名前。ほかは 16 進の値を書く */
const SHORT: Partial<Record<Name, string>> = {
  リセット: 'リセット',
  温度の測定: '測定',
  'ROM コード': 'ROM',
  '温度（下位）': '温度',
  '温度（上位）': '温度',
};
/** 1 段の高さ。押せる大きさを保つ */
const LANE = 44;
/** 段の見出しの高さと文字。通信は前半で温度を測り、後半で読み取る */
const CAP = 19;
const HALVES = ['温度の測定', '温度の読み取り'];
/** 文字の長い区間を広くする */
const share = (q: Group): number => (q.side === 'x' || q.name === 'ROM コード' ? 1.35 : 1);

export function drawStrip(cv: HTMLCanvasElement, r: Rec, t: number): Hit[] {
  const sf = clearedSurface(cv),
    hits: Hit[] = [];
  if (!sf) return hits;
  const { g, w, h } = sf,
    now = slotAt(r, t),
    i = Math.max(0, now),
    /* 上の段は測定、下の段は読み取り。どちらもリセットから始まる。通信の前はどちらも選ばれていない */
    half = r.groups.findIndex((q) => q.to >= r.second - 1);
  [r.groups.slice(0, half), r.groups.slice(half)].forEach((row, k) => {
    const unit = (w - 8) / row.reduce((a, q) => a + share(q), 0),
      y = CAP + k * (CAP + LANE),
      live = now >= row[0].from && now <= row[row.length - 1].to;
    if (live) round(g, 0, y - CAP + 1, w, CAP + LANE, 5, COL.grid);
    text(g, HALVES[k], 6, y - CAP / 2 + 1.5, 11.5, live ? COL.ink : COL.sink);
    let x = 4;
    for (const q of row) {
      const wide = unit * share(q),
        here = now >= q.from && now <= q.to,
        past = now > q.to || (here && t >= r.slots[q.to].end - 1.5),
        done = past ? 1 : here ? (now - q.from + 1) / (q.to - q.from + 1) : 0,
        label = SHORT[q.name] ?? q.code;
      hits.push({ x, y, w: wide, h: LANE, i: q.from });
      round(g, x + 1, y + 2, wide - 2, LANE - 4, 4, here || live ? COL.grid2 : COL.grid);
      if (done) {
        g.globalAlpha = 0.85;
        round(g, x + 1, y + LANE - 7, (wide - 2) * done, 5, 2, sideColor(q.side));
        g.globalAlpha = 1;
      }
      if (here) outline(g, x + 1.5, y + 2.5, wide - 3, LANE - 5, 4, COL.ink, 2);
      text(g, label, x + wide / 2, y + LANE / 2 - 1, 11.5, here || past ? COL.ink : COL.sink, {
        align: 'center',
        mono: !SHORT[q.name],
      });
      x += wide;
    }
  });

  /* 今のバイト */
  const b = byteAt(r, i),
    yh = 2 * (CAP + LANE) + 14,
    top = yh + 12,
    cw = (w - 8) / 8,
    end = { align: 'right', mono: true } as const;
  text(g, heading(r, now), 6, yh, w < 300 ? 11.5 : 12.5, COL.ink);
  if (now >= 0 && b.side === 's')
    text(g, `${t < r.dur && w >= 330 ? '途中の値 ' : ''}${partialText(partial(r, t))} °C`, w - 6, yh, 13, COL.s, end);
  else if (now >= 0 && b.side === 'm' && known(r, b.from + 7, t)) text(g, hex2(b.value), w - 6, yh, 14, COL.m, end);
  for (let j = 0; j < b.n; j++) {
    const box: Box = { x: 4 + j * cw, y: top, w: isWait(b) ? w - 8 : cw, h: h - top - 4 };
    cell(g, r, b.from + j, t, box);
    hits.push({ ...box, y: top - 4, h: box.h + 8, i: b.from + j });
  }
  return hits;
}
