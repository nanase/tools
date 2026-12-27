/**
 * 地点から見た空: 方位 360° × 高度 −20°〜90° のパノラマに、今日の太陽の道すじと夏至・冬至の道すじ、
 * 日の出・日の入りの方位、今の太陽を描く。地点の数値の文言もここで作る。色はテーマに依らない
 */
import { type Day, STEP } from './day';
import { drawSunMark, fitCanvas, haloFont, haloText, type RGB, rgb } from './map';
import { boxOf, DIR16, type Label, placeLabels, type SkyFrame } from './sky-labels';
import { apparent, band } from './sun';

/** 段ごとの空と地面の色 */
const SKY: readonly RGB[] = [
  [160, 202, 230],
  [112, 130, 184],
  [74, 88, 142],
  [46, 56, 100],
  [22, 28, 56],
];
const GROUND: readonly RGB[] = [
  [104, 110, 90],
  [70, 76, 72],
  [50, 54, 60],
  [38, 42, 50],
  [26, 30, 38],
];
const SUN_LINE = '#ffd23a';
/** 小数 d 桁の数。−0 を出さず、負の記号は U+2212 */
export function num(v: number, d: number): string {
  const s = v.toFixed(d);
  return Number(s) === 0 ? (0).toFixed(d) : s.replace('-', '−');
}
/** 6 月と 12 月の至点の道すじのラベル。南半球では 12 月が夏至 */
export const solsticeNames = (lat: number): [string, string] => (lat >= 0 ? ['夏至', '冬至'] : ['冬至', '夏至']);
const p2 = (n: number) => String(n).padStart(2, '0');
const dir16 = (az: number): string => DIR16[Math.round(az / 22.5) % 16];

/** パノラマの真ん中の方位: 北半球は南（180°）、南半球は北（0°） */
export const skyCenter = (lat: number): 0 | 180 => (lat >= 0 ? 180 : 0);

/** 方位 az の横の位置（真ん中が center、幅 width で 360°） */
export function skyX(az: number, center: number, left: number, width: number): number {
  const rel = ((((az - center + 540) % 360) + 360) % 360) - 180;
  return left + ((rel + 180) / 360) * width;
}

function duration(ms: number): string {
  const m = Math.round(ms / 6e4);
  return `${Math.floor(m / 60)}時間${p2(m % 60)}分`;
}

/** 地点の数値: 高度・方位・日の出・南中・日の入り・昼の長さ */
export function factsOf(day: Day, now: { h: number; az: number }, fmt: (ms: number) => string): [string, string][] {
  const len =
    day.polar === 'day' ? '24時間00分（白夜）' : day.polar === 'night' ? '0時間00分（極夜）' : duration(day.len);
  return [
    ['高度', `${num(now.h, 1)}°`],
    ['方位', `${Math.round(now.az) % 360}°（${dir16(now.az)}）`],
    ['日の出', day.rise === null ? '—' : fmt(day.rise)],
    ['南中', `${fmt(day.transit)}（${num(apparent(day.maxH), 0)}°）`],
    ['日の入り', day.set === null ? '—' : fmt(day.set)],
    ['昼の長さ', len],
  ];
}

export interface SkyInput {
  day: Day;
  /** 夏至と冬至の日 */
  solstice: [Day, Day];
  /** 今の太陽（h は見かけ、hGeo は大気差なし） */
  now: { h: number; hGeo: number; az: number };
  lat: number;
  fmt: (ms: number) => string;
  /** 小さく出す（目盛りと文字を省き、図をいっぱいに描く） */
  mini?: boolean;
}

const A0 = -20;
const A1 = 90;

/** 前に置いた文字。その日・大きさ・時刻の表し方が同じ間は置き直さない */
const placed = new WeakMap<HTMLCanvasElement, { key: readonly unknown[]; labels: Label[] }>();
function labelsOf(cv: HTMLCanvasElement, ctx: CanvasRenderingContext2D, frame: SkyFrame, o: SkyInput): Label[] {
  const key = [o.day, o.solstice, frame.w, frame.h, o.fmt(o.day.d0), o.fmt(o.day.d1)];
  const c = placed.get(cv);
  if (c?.key.every((v, i) => v === key[i])) return c.labels;
  const [nJun, nDec] = solsticeNames(o.lat);
  const labels = placeLabels({
    frame,
    day: o.day,
    solstice: [
      [o.solstice[0], nJun],
      [o.solstice[1], nDec],
    ],
    floor: A0,
    fmt: o.fmt,
    measure: (s, size) => {
      ctx.font = haloFont(size);
      return ctx.measureText(s).width;
    },
  });
  placed.set(cv, { key, labels });
  return labels;
}

/** 幅 w・高さ h の図で、方位と高度を置く位置。小さな図は余白を取らない */
export function skyFrame(w: number, h: number, lat: number, mini = false): SkyFrame {
  const L = mini ? 0 : 34;
  const T = mini ? 0 : 8;
  const pw = w - L - (mini ? 0 : 6);
  const ph = h - T - (mini ? 0 : 30);
  const center = skyCenter(lat);
  return { w, h, X: (az) => skyX(az, center, L, pw), Y: (a) => T + ((A1 - a) / (A1 - A0)) * ph };
}

/** 空の図を描く。高さは CSS で決める */
export function drawSky(cv: HTMLCanvasElement, o: SkyInput): void {
  const { ctx, w, h, dpr } = fitCanvas(cv);
  const mini = !!o.mini;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  /* 空と地面の境目の行は塗りが画素を覆いきらないので、消さないと前に描いた色が残る */
  ctx.clearRect(0, 0, w, h);
  const frame = skyFrame(w, h, o.lat, mini);
  const { X, Y } = frame;
  const k = band(o.now.hGeo);
  ctx.fillStyle = rgb(SKY[k]);
  ctx.fillRect(0, 0, w, Y(0));
  ctx.fillStyle = rgb(GROUND[k]);
  ctx.fillRect(0, Y(0), w, h - Y(0));
  for (const a of [30, 60]) {
    ctx.strokeStyle = 'rgba(255,255,255,.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(mini ? 0 : 34, Y(a));
    ctx.lineTo(w - (mini ? 0 : 6), Y(a));
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,255,255,.8)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(0, Y(0));
  ctx.lineTo(w, Y(0));
  ctx.stroke();
  for (let az = 0; az < 360; az += 45) {
    const x = X(az);
    ctx.strokeStyle = 'rgba(255,255,255,.7)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, Y(0));
    ctx.lineTo(x, Y(0) + 5);
    ctx.stroke();
  }
  /* 道すじ: 地平線の上は実線、下は破線。左右の端で折り返す所は線をつながない。
     図の下の端より低い所は、今日の道すじだけ下の端の線にする */
  const trace = (d: Day, floor: boolean) => {
    ctx.beginPath();
    let px: number | null = null;
    for (let i = 0; i <= d.N; i++) {
      const x = X(d.azs[i]);
      const y = Y(Math.max(A0, d.hs[i]));
      if (!floor && d.hs[i] < A0) {
        px = null;
        continue;
      }
      if (px === null || Math.abs(x - px) > w / 2) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
      px = x;
    }
    ctx.stroke();
  };
  const path = (d: Day, color: string, width: number, above: number[], below: number[], floor: boolean) => {
    for (const [top, dash, alpha] of [
      [true, above, 1],
      [false, below, 0.55],
    ] as const) {
      ctx.save();
      ctx.beginPath();
      if (top) ctx.rect(0, 0, w, Y(0));
      else ctx.rect(0, Y(0), w, h);
      ctx.clip();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.globalAlpha = alpha;
      ctx.setLineDash(dash);
      trace(d, floor);
      ctx.restore();
    }
  };
  const [jun, dec] = o.solstice;
  path(jun, 'rgba(255,255,255,.75)', 1.2, [3, 4], [3, 4], false);
  path(dec, 'rgba(255,255,255,.75)', 1.2, [3, 4], [3, 4], false);
  const d = o.day;
  path(d, SUN_LINE, 2.5, [], [5, 4], true);
  /* 1 時間ごとの点 */
  const per = 36e5 / STEP;
  for (let i = 0; i <= d.N; i += per) {
    const a = d.hs[i];
    if (a < A0) continue;
    const x = X(d.azs[i]);
    const y = Y(a);
    ctx.beginPath();
    ctx.arc(x, y, 2.6, 0, 2 * Math.PI);
    ctx.fillStyle = SUN_LINE;
    ctx.fill();
  }
  /* 日の出・日の入りの方位のマーク */
  for (const az of [d.riseAz, d.setAz]) {
    if (az === null) continue;
    const x = X(az);
    ctx.fillStyle = SUN_LINE;
    ctx.beginPath();
    ctx.moveTo(x, Y(0) - 1);
    ctx.lineTo(x - 5, Y(0) + 8);
    ctx.lineTo(x + 5, Y(0) + 8);
    ctx.fill();
  }
  const sx = X(o.now.az);
  const sy = Y(Math.max(A0, o.now.h));
  if (!mini)
    for (const l of labelsOf(cv, ctx, frame, o)) {
      /* 太陽のマークに掛かる時刻は、通り過ぎるまで消す */
      const b = boxOf(l);
      if (l.kind === 'hour' && sx > b.l - 14 && sx < b.r + 14 && sy > b.t - 14 && sy < b.b + 14) continue;
      haloText(ctx, l.s, l.x, l.y, l.size, 'center');
    }
  if (o.now.h >= 0) drawSunMark(ctx, sx, sy, 8);
  else {
    ctx.beginPath();
    ctx.arc(sx, sy, 7, 0, 2 * Math.PI);
    ctx.setLineDash([2, 2]);
    ctx.strokeStyle = SUN_LINE;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.setLineDash([]);
  }
}
