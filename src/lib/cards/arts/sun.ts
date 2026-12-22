import { gbDot, mod, P, pl, r1, TAU } from '../draw';

export const loop = 6;

const HY = 35.5,
  LAT = (35 * TAU) / 360,
  D = TAU / 360;
/** 赤緯 dec・時角 h の太陽の位置（方位は南が 0、西が正） */
const pos = (dec: number, h: number): [number, number] => {
  const sa = Math.sin(LAT) * Math.sin(dec) + Math.cos(LAT) * Math.cos(dec) * Math.cos(h),
    az = Math.atan2(
      Math.cos(dec) * Math.sin(h),
      Math.sin(LAT) * Math.cos(dec) * Math.cos(h) - Math.cos(LAT) * Math.sin(dec),
    );
  return [60 + (az / D) * 0.42, HY - (Math.asin(sa) / D) * 0.37];
};
/** 地平線の上の道すじ。両端は地平線にそろえる */
const path = (dec: number): [number, number][] => {
  const h0 = Math.acos(-Math.tan(LAT) * Math.tan(dec)),
    p: [number, number][] = [];
  for (let i = 0; i <= 40; i++) p.push(pos(dec, h0 * (i / 20 - 1)));
  return p;
};
const DEC = [23.44 * D, -23.44 * D],
  ARC = DEC.map(path);

/** 太陽が地面に隠れきる時角（地平線の下 13.5°）。昼の動きはこの間だけを描く */
const HS = DEC.map((d) =>
  Math.acos((Math.sin(-13.5 * D) - Math.sin(LAT) * Math.sin(d)) / (Math.cos(LAT) * Math.cos(d))),
);
/** 1 日の長さと、夏と冬を入れ替える時間 [s] */
const DAY = 3,
  SW = 0.3;

/* 日の出と日の入り: 北緯 35° の地点の空。左が東、右が西で、真ん中が南。夏至は北東から昇って高く、冬至は南東から昇って低い。
   地平線の三角は、その日の日の出と日の入りの方位。夜は省き、0.3 秒で夏と冬の道すじを入れ替える */
export function art(t: number): string {
  const w = mod(t + 0.66, loop),
    k = Math.floor(w / DAY),
    v = w - k * DAY,
    f = Math.max(0, (v - (DAY - SW)) / SW);
  let s = '',
    tri = '';
  [0, 1].forEach((i) => {
    const c = ARC[i],
      q = i === k ? 1 - f : f,
      o = q < 1 ? ` opacity="${r1(q)}"` : '';
    if (q < 1) s += P('c d', pl(c), ` style="opacity:${r1(0.7 * (1 - q))}"`);
    if (q > 0) {
      s += `<g${o}>${P('fa', `${pl(c)}Z`, ' opacity=".18"')}${P('a', pl(c))}</g>`;
      tri += `<g${o}>${P('fa', [c[0], c[40]].map(([x]) => `M${r1(x)} ${HY + 1}l-3.6 6h7.2Z`).join(''))}</g>`;
    }
  });
  if (f === 0) {
    const [x, y] = pos(DEC[k], HS[k] * ((2 * v) / (DAY - SW) - 1)),
      /* 地平線の近くでは光の線を縮める */
      z = Math.max(0, Math.min(1, (HY + 5 - y) / 6));
    let ray = '';
    /* 隠れきる手前では、光の線の端が地平線の上に残るので描かない */
    for (let i = 0; z > 0.1 && i < 8; i++) {
      const a = (i * TAU) / 8 + 0.2;
      ray += `M${r1(x + (4.7 + 2.1 * z) * Math.cos(a))} ${r1(y + (4.7 + 2.1 * z) * Math.sin(a))}L${r1(x + (4.7 + 4.3 * z) * Math.cos(a))} ${r1(y + (4.7 + 4.3 * z) * Math.sin(a))}`;
    }
    /* 地平線から下は切り抜いて、沈んだ太陽を隠す */
    s += `<svg width="120" height="${HY}" viewBox="0 0 120 ${HY}">${gbDot('hd', x, y, 6)}${P('hl', ray)}${gbDot('fa', x, y, 4.7)}${P('a', ray)}</svg>`;
  }
  return `${s}${P('fc', `M4 ${HY}H116V45H4Z`, ' style="opacity:.3"')}${P('c', `M4 ${HY}H116`)}${tri}`;
}
