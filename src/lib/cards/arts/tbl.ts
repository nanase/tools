import { ease, mod, P, r1 } from '../draw';

/* 管の上端のふたを、ハンマーの面で斜め上から叩く。音が広がる */
export const loop = 2.4;
/** 管の中心、半径、ふたの中央の高さ */
const X = [13, 36, 59],
  R = 8,
  Y = 25,
  LAST = X.length - 1,
  /** 頭の直径と長さ、当たったときの傾き [度]、引く角度 [度]、頭の中央から手首までの長さ */
  D = 17,
  L = 29,
  TILT = 24,
  BACK = 21,
  ARM = 56;
/* 原点は当たる面の中央。頭は右へ伸び、柄はその中央から直角に下へ出る */
const H = D / 2,
  M = L / 2,
  THICK = D * 0.2,
  THIN = D * 0.15,
  HEAD = `M1.2 ${-H}H${L - 1.2}q1.2 0 1.2 1.2V${H - 1.2}q0 1.2 -1.2 1.2H1.2q-1.2 0 -1.2 -1.2V${1.2 - H}q0 -1.2 1.2 -1.2Z`,
  GRIP = `M${M - THIN} ${H}C${M - THIN} ${H + 9} ${M - THICK} ${H + 9} ${M - THICK} ${H + 22}V${H + 70}H${M + THICK}V${H + 22}C${M + THICK} ${H + 9} ${M + THIN} ${H + 9} ${M + THIN} ${H}Z`,
  RINGS = [D * 0.17, L - D * 0.17 - 1.5].map((x) => `M${r1(x)} ${-H}h1.5v${D}h-1.5Z`).join('');
/** ハンマーを引いた量（0〜1）。叩いてすぐ跳ね返り、少し引いてから速さを上げて当たる */
const pull = (u: number): number =>
  u < 0.7
    ? (0.86 * (1 - Math.exp(-6 * u))) / (1 - Math.exp(-4.2))
    : u < 1.7
      ? 0.86 + 0.14 * ease(u - 0.7)
      : 1 - ((u - 1.7) / 0.7) ** 2.2;

/** 上端から広がる音の波 */
function waves(u: number): string {
  let s = '';
  for (let k = 0; k < 3; k++) {
    const q = mod(u / loop + k / 3 + 0.07, 1),
      r = 9 + 48 * q,
      e = Math.sqrt(r * r - 25),
      o = Math.min(1, 1.3 * (1 - q), 9 * q).toFixed(2);
    s += P('b', `M${r1(X[LAST] - e)} ${Y - 7}A${r1(r)} ${r1(r)} 0 0 1 ${r1(X[LAST] + e)} ${Y - 7}`, ` opacity="${o}"`);
  }
  return s;
}
/** 管 k。叩かれた管は光って揺れる */
function pipe(k: number, u: number): string {
  const x = X[k],
    on = k === LAST ? Math.exp(-1.9 * u) : 0,
    sway = k === LAST ? -1.3 * Math.exp(-2.6 * u) * Math.sin(13 * u) : 0,
    w = R + 1.4,
    body = `M${x - R} ${Y}V50H${x + R}V${Y}Z`,
    left = `M${r1(x - w)} ${Y - 2}`,
    cap = `${left}v5a${w} 2.6 0 0 0 ${2 * w} 0v-5a${w} 2.6 0 0 0 ${-2 * w} 0Z`,
    top = `${left}a${w} 2.6 0 0 1 ${2 * w} 0a${w} 2.6 0 0 1 ${-2 * w} 0Z`,
    fill = (v: number): string => ` fill-opacity="${v.toFixed(2)}"`;
  return `<g transform="rotate(${r1(sway)} ${x} 60)">${[
    P('hd', body),
    P('fa', body, fill(0.22 + 0.7 * on)),
    P('a', `M${x - R} ${Y}V50M${x + R} ${Y}V50`),
    P('hd', cap),
    P('fa', cap, fill(0.4 + 0.6 * on)),
    P('a', cap),
    P('hd', top),
    P('fa', top, fill(0.55)),
    P('a', top),
  ].join('')}</g>`;
}
export const art = (t: number): string => {
  const u = mod(t, loop),
    a = (TILT * Math.PI) / 180,
    /* 傾けた面の中央より下を、ふたの角に当てる */
    low = H * 0.35,
    x = X[LAST] + R + 1.8 - low * Math.sin(a),
    y = Y - 1.6 - low * Math.cos(a),
    at = `<g transform="translate(${r1(x)} ${r1(y)}) rotate(${-TILT}) rotate(${(BACK * pull(u)).toFixed(2)} ${M} ${ARM})">`,
    end = X[LAST] + R + 5,
    rail = `M1 ${Y + 16}H${end}v5.5H1`;
  return [
    waves(u),
    P('hd', `${rail}Z`),
    P('fc', `${rail}Z`, ' fill-opacity=".3"'),
    P('c', rail),
    /* 縁取りは管より先に描き、叩かれた管のふたを削らない */
    `${at}${P('hl', GRIP)}${P('hl', HEAD)}</g>`,
    ...X.map((_, k) => pipe(k, u)),
    at,
    P('hd', GRIP),
    P('fc', GRIP, ' style="opacity:.4"'),
    P('c', GRIP),
    P('hd', HEAD),
    P('fc', HEAD, ' style="opacity:.95"'),
    P('hd', RINGS),
    '</g>',
  ].join('');
};
