/**
 * 空の図の文字の置き場所。どの緯度・日付・幅でも重ならないよう、動かせない文字（高度・方位）、日の出と日の入り、
 * 夏至と冬至、時刻の順に置き、後の文字は先に置いた文字をよける。
 * 今の太陽はよけない（再生中に文字が動き回るため）。代わりに、太陽が通る今日の道すじから夏至・冬至を離す
 */
import { type Day, STEP } from './day';

/** 16 方位の名前。北から東回り */
export const DIR16 = [
  '北',
  '北北東',
  '北東',
  '東北東',
  '東',
  '東南東',
  '南東',
  '南南東',
  '南',
  '南南西',
  '南西',
  '西南西',
  '西',
  '西北西',
  '北西',
  '北北西',
];

export interface SkyFrame {
  w: number;
  h: number;
  /** 方位の横の位置と、高度の縦の位置 [CSS px] */
  X: (az: number) => number;
  Y: (alt: number) => number;
}
export interface Label {
  kind: 'alt' | 'dir' | 'event' | 'solstice' | 'hour';
  s: string;
  /** 文字の真ん中 [CSS px] */
  x: number;
  y: number;
  size: number;
  /** 文字の幅 [CSS px] */
  tw: number;
}
export interface LabelInput {
  frame: SkyFrame;
  day: Day;
  /** 6 月と 12 月の道すじと、その名前 */
  solstice: readonly [readonly [Day, string], readonly [Day, string]];
  /** 図の下の端の高度 [°]。道すじがこれより下だけなら名前を出さない */
  floor: number;
  fmt: (ms: number) => string;
  measure: (s: string, size: number) => number;
}
export interface Box {
  l: number;
  r: number;
  t: number;
  b: number;
}
interface Pt {
  x: number;
  y: number;
  /** 前の点から線でつながる（左右の端で折り返さない） */
  join: boolean;
  /** 道すじの上側を向く、長さ 1 の法線 */
  nx: number;
  ny: number;
}

/** 太陽のマークの半径 [px]。地平線の上では光を含み、下では破線の丸だけ */
const SUN_R = 14;
const SUN_R_DOWN = 8;

/** 文字が占める四角。縁取りの分だけ広げる */
export const boxOf = (l: Label): Box => ({
  l: l.x - l.tw / 2 - 2,
  r: l.x + l.tw / 2 + 2,
  t: l.y - l.size / 2 - 1,
  b: l.y + l.size / 2 + 1,
});
export const overlaps = (a: Box, b: Box): boolean => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;

/** 線分が四角に掛かるか */
function hits(p: Pt, q: Pt, b: Box): boolean {
  let t0 = 0;
  let t1 = 1;
  for (const [a, d, lo, hi] of [
    [p.x, q.x - p.x, b.l, b.r],
    [p.y, q.y - p.y, b.t, b.b],
  ]) {
    if (d === 0) {
      if (a < lo || a > hi) return false;
      continue;
    }
    const u = (lo - a) / d;
    const v = (hi - a) / d;
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
    if (t0 > t1) return false;
  }
  return true;
}
const crosses = (line: readonly Pt[], b: Box): boolean =>
  line.some((q, i) => i > 0 && q.join && hits(line[i - 1], q, b));

function lineOf(d: Day, f: SkyFrame, floor: number): Pt[] {
  const p: Pt[] = [];
  for (let i = 0; i <= d.N; i++) {
    const x = f.X(d.azs[i]);
    const y = f.Y(Math.max(floor, d.hs[i]));
    p.push({ x, y, join: i > 0 && Math.abs(x - p[i - 1].x) <= f.w / 2, nx: 0, ny: -1 });
  }
  for (let i = 0; i <= d.N; i++) {
    const a = p[i].join ? p[i - 1] : p[i];
    const b = p[i + 1]?.join ? p[i + 1] : p[i];
    const n = Math.hypot(b.x - a.x, b.y - a.y);
    if (!n) continue;
    const s = b.x >= a.x ? 1 : -1;
    p[i].nx = (s * (b.y - a.y)) / n;
    p[i].ny = (-s * (b.x - a.x)) / n;
  }
  return p;
}

export function placeLabels(o: LabelInput): Label[] {
  const { w, h, X, Y } = o.frame;
  const out: Label[] = [];
  const make = (kind: Label['kind'], s: string, x: number, y: number, size: number): Label => ({
    kind,
    s,
    x,
    y,
    size,
    tw: o.measure(s, size),
  });
  const free = (l: Label): boolean => {
    const b = boxOf(l);
    return b.l >= 0 && b.r <= w && b.t >= 0 && b.b <= h && !out.some((q) => overlaps(b, boxOf(q)));
  };

  for (const a of [30, 60]) {
    const l = make('alt', `${a}°`, 0, Y(a), 13);
    l.x = 32 - l.tw / 2;
    out.push(l);
  }
  /* 狭い図では 4 方位だけ */
  for (let i = 0; i < 8; i += w < 520 ? 2 : 1) out.push(make('dir', DIR16[i * 2], X(i * 45), h - 12, 13));

  /* 日の出・日の入り: 図の端からはみ出さず、互いに重ならない所まで左右へ寄せる */
  const { rise, riseAz, set, setAz } = o.day;
  const ev: Label[] = [];
  if (rise !== null && riseAz !== null) ev.push(make('event', `日の出 ${o.fmt(rise)}`, X(riseAz), Y(0) + 18, 15));
  if (set !== null && setAz !== null) ev.push(make('event', `日の入り ${o.fmt(set)}`, X(setAz), Y(0) + 18, 15));
  ev.sort((a, b) => a.x - b.x);
  const clamp = (l: Label) => {
    l.x = Math.max(l.tw / 2 + 4, Math.min(w - l.tw / 2 - 4, l.x));
  };
  ev.forEach(clamp);
  if (ev.length === 2) {
    const [a, b] = ev;
    const need = (a.tw + b.tw) / 2 + 10;
    if (b.x - a.x < need) {
      const m = Math.max(a.tw / 2 + 4, Math.min(w - b.tw / 2 - 4 - need, (a.x + b.x - need) / 2));
      a.x = m;
      b.x = m + need;
    }
  }
  out.push(...ev);

  const today = lineOf(o.day, o.frame, o.floor);
  const lines = o.solstice.map(([d]) => lineOf(d, o.frame, o.floor));
  /** 道すじの点 p から法線の向き（side = 1 が上側）に gap だけ離して置く */
  const beside = (l: Label, p: Pt, side: number, gap: number): Label => {
    const d = gap + (Math.abs(p.nx) * l.tw) / 2 + (Math.abs(p.ny) * l.size) / 2;
    return { ...l, x: p.x + side * p.nx * d, y: p.y + side * p.ny * d };
  };

  /* 夏至・冬至: 高いほうは道すじの上、低いほうは下。頂点の近くから、文字にも線にも掛からない所を探す */
  const tops = o.solstice.map(([d]) => Math.max(...d.hs));
  for (const [k, [d, name]] of o.solstice.entries()) {
    if (tops[k] <= o.floor) continue;
    const line = lines[k];
    const im = d.hs.indexOf(tops[k]);
    const up = tops[k] >= tops[1 - k] ? 1 : -1;
    const base = make('solstice', name, 0, 0, 13);
    let best: Label | null = null;
    let cost = Infinity;
    for (let j = im % 3; j <= d.N; j += 3) {
      if (d.hs[j] <= o.floor) continue;
      const p = line[j];
      const far = Math.hypot(p.x - line[im].x, p.y - line[im].y) / 60 + (d.hs[j] < 0 ? 1 : 0);
      if (far >= cost) continue;
      const sun = d.hs[j] > 0 ? SUN_R : SUN_R_DOWN;
      for (const side of [up, -up])
        for (const gap of [4, sun + 2]) {
          let c = far + (side === up ? 0 : 0.6) + (gap === 4 ? 0 : 0.3);
          if (c >= cost) continue;
          const l = beside(base, p, side, gap);
          if (!free(l)) continue;
          const b = boxOf(l);
          const wide = { l: b.l - sun, r: b.r + sun, t: b.t - sun, b: b.b + sun };
          if (crosses(today, wide)) c += 2;
          if (crosses(today, b)) c += 2;
          if (lines.some((q) => crosses(q, b))) c += 1.5;
          if (b.t < Y(0) && b.b > Y(0)) c += 1;
          /* 方位の並びに入ると、方位の名前に見える */
          if (b.b > h - 20) c += 1.5;
          if (c < cost) {
            cost = c;
            best = l;
          }
        }
    }
    if (best) out.push(best);
  }

  /* 3 時間ごとの時刻: 点の上、道すじの外側、内側の順に試し、置けなければ省く */
  const per = 36e5 / STEP;
  for (let i = 0; i < o.day.N; i += 3 * per) {
    if (o.day.hs[i] <= 0) continue;
    const p = today[i];
    const base = make('hour', o.fmt(o.day.d0 + i * STEP).replace(/:00$/, '時'), p.x, p.y - 11, 13);
    const all = [base, beside(base, p, 1, 5), beside(base, p, -1, 5)].filter(free);
    const l = all.find((q) => !crosses(today, boxOf(q))) ?? all[0];
    if (l) out.push(l);
  }
  return out;
}
