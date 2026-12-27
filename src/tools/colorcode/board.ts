/** 抵抗器を差し込んだ基板と、周りの部品の絵（色の帯や本数では変わらない。DOM に依存しない） */
import { dd, f1, type Pt } from '@lib/gfx/iso';

const YAW = (-17 * Math.PI) / 180,
  PITCH = (38 * Math.PI) / 180,
  cy = Math.cos(YAW),
  cp = Math.cos(PITCH),
  sp = Math.sin(PITCH);
const sy = Math.sin(YAW);
/** 視線の余弦（抵抗器の軸との向き） */
export const AXIS = Math.abs(sy) * cp;
/** 図の幅と、基板の絵の高さ */
export const VW = 320,
  FH = 128,
  /** 広いパネルの端まで見せるために、図の左右の外へ描き足す幅 */
  OUT = 180;
/** 原点は抵抗器の真下 */
const OX = 158,
  OY = 84;
/** 基板の上の (x 右, y 奥, z 上) から画面へ */
export const P = (x: number, y: number, z = 0): Pt => [OX + x * cy + y * sy, OY - (z * cp + (y * cy - x * sy) * sp)];
/** 基板の面に描いたものを画面へ移す変換 */
const PLANE = `matrix(${[cy, sy * sp, sy, -cy * sp, OX, OY].map((v) => v.toFixed(4)).join(' ')})`;

/** 抵抗器のリード線を差し込む位置 */
export const FX = 106;

/* ---------- 銅はくの配線（基板の面の座標） ---------- */
/*
 * 抵抗器と小さなコンデンサをつないだ節を IC の足へ戻す、RC の回路。
 * 線はすべて同じ太さで、縦・横・45 度だけで引く。端は必ず部品の足かグランドの面に着くか、図の外へ出る
 */
const IC_Y = 104,
  PIN_Y = 90,
  PITCH_X = 20,
  /** IC の手前の足の x */
  PINS = Array.from({ length: 7 }, (_, i) => -65 + i * PITCH_X),
  C1: Pt = [-146, 62],
  C1R = 30,
  /** 電解コンデンサの足（本体に隠れる） */
  C1_LEGS: readonly Pt[] = [
    [-150, 62],
    [-130, 62],
  ],
  /** 小さなコンデンサの円板の中央と半径 */
  DISC = { x: 142.5, y: 31, z: 34, r: 22 },
  C2_Y = 34,
  C2: readonly Pt[] = [
    [128, C2_Y],
    [157, C2_Y],
  ];
/** グランドの面の奥の端 */
export const GND_Y = -20;
/** 配線の折れ点 */
export const TRACES: readonly (readonly Pt[])[] = [
  /* IC の 1 番 → 抵抗器の左の足 */
  [
    [PINS[0], PIN_Y],
    [-118, PIN_Y - PINS[0] - 118],
    [-118, 12],
    [-FX, 0],
  ],
  /* 抵抗器の右の足 → 小さなコンデンサ → IC の 2 番 */
  [
    [FX, 0],
    [128, 22],
    [128, C2_Y],
    [PINS[1] + PIN_Y - C2_Y, C2_Y],
    [PINS[1], PIN_Y],
  ],
  /* 3〜7 番は 5 本そろえて右へ */
  ...PINS.slice(2).map((x, i): Pt[] => {
    const y = 50 + 7.5 * i;
    return [
      [x, PIN_Y],
      [x + PIN_Y - y, y],
      [440, y],
    ];
  }),
  /* 小さなコンデンサ・電解コンデンサ → グランド */
  [C2[1], [157, GND_Y - 8]],
  [C1_LEGS[1], [-130, GND_Y]],
  /* 電解コンデンサのもう一方の足は左へ */
  [C1_LEGS[0], [-150, 28], [-172, 6], [-440, 6]],
];
/** 部品の足の穴・IC の足・グランドの面のビア */
export const HOLES: readonly Pt[] = [[-FX, 0], [FX, 0], ...C1_LEGS, ...C2];
export const LANDS: readonly Pt[] = PINS.map((x) => [x, PIN_Y]);
const VIAS: readonly Pt[] = [
  [-92, -34],
  [74, -62],
  [134, -62],
];
/** 手前に広がるグランドの面。抵抗器の足の周りだけ空ける */
const POUR: readonly Pt[] = [
  [-480, -6],
  [-126, -6],
  [-112, GND_Y],
  [-94, GND_Y],
  [-86, -12],
  [-86, 20],
  [86, 20],
  [86, -12],
  [94, GND_Y],
  [480, GND_Y],
  [480, -300],
  [-480, -300],
];

/* ---------- 塗り ---------- */
const MASK = '#216d4d',
  COPPER = '#35936a',
  HOLE = '#12301f',
  SHADE = '#04180f',
  /** 影の濃さ。銅のない所の色より、はっきり暗くする */
  SHADE_O = 0.55;
const xy = (ps: readonly Pt[]) => `M${ps.map((p) => `${f1(p[0])} ${f1(p[1])}`).join('L')}`;
const poly = (ps: readonly Pt[], fill: string) => `<path d="${dd(ps)}" fill="${fill}"/>`;
const dot = (x: number, y: number, r: number, fill: string) =>
  `<circle cx="${f1(x)}" cy="${f1(y)}" r="${r}" fill="${fill}"/>`;
/** 箱。見える面は上・手前・左 */
const box = (x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, c: readonly string[]) =>
  poly([P(x0, y0, z0), P(x0, y1, z0), P(x0, y1, z1), P(x0, y0, z1)], c[2]) +
  poly([P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1)], c[1]) +
  poly([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], c[0]);
/** 立てた円柱の側面。手前の側だけ、面ごとに塗る */
const wall = ([x, y]: Pt, r: number, h: number, cols: readonly string[]) => {
  const at = (i: number, z: number) => P(x + r * Math.cos((Math.PI * i) / 12), y + r * Math.sin((Math.PI * i) / 12), z);
  let s = '';
  for (let i = 10; i < 23; i++) {
    const k = Math.floor(((i - 10) / 13) * cols.length);
    s += poly([at(i, 0), at(i + 1.15, 0), at(i + 1.15, h), at(i, h)], cols[k]);
  }
  return s;
};
/** 高さ z の水平な円 */
const lid = ([x, y]: Pt, r: number, z: number, fill: string) =>
  poly(
    Array.from({ length: 28 }, (_, i) =>
      P(x + r * Math.cos((i * Math.PI) / 14), y + r * Math.sin((i * Math.PI) / 14), z),
    ),
    fill,
  );
const METAL = ['#e6eaed', '#aab2b8', '#7d868c'];

/** 足元のはんだの山。k は大きさ */
export const solder = (x: number, y: number, k = 1): string => {
  const [u, v] = P(x, y);
  return (
    `<g transform="translate(${f1(u)} ${f1(v)})${k === 1 ? '' : ` scale(${k})`}"><path d="M-7 0Q-3.4-2-3.4-9H3.4Q3.4-2 7 0A7 4.2 0 0 1-7 0Z" fill="#8d969d"/>` +
    '<path d="M-5.8.4Q-2.7-2-2.7-9H1.2Q1.2-1 1.6 3.6Q-3.6 3.6-5.8.4Z" fill="#c3cad0"/><path d="M-4.6.4Q-1.9-2-1.9-9H-.4Q-.6-1-2 2.6Z" fill="#f3f6f8"/></g>'
  );
};

/** 基板の面: 銅はく・足の穴・ビア・影 */
function plane(): string {
  let s = `<path d="${xy(POUR)}Z" fill="${COPPER}"/>`;
  s += `<path d="${TRACES.map(xy).join('')}" fill="none" stroke="${COPPER}" stroke-width="4.6" stroke-linejoin="round" stroke-linecap="round"/>`;
  /* 白い印刷: 電解コンデンサの外形 */
  s += `<circle cx="${C1[0]}" cy="${C1[1]}" r="${C1R + 4}" fill="none" stroke="#dfe8e0" stroke-opacity=".6" stroke-width="1.6"/>`;
  for (const [x, y] of HOLES) s += dot(x, y, 10, COPPER) + dot(x, y, 8, '#c9ced2');
  for (const [x] of LANDS) s += `<rect x="${x - 5.5}" y="${PIN_Y - 7}" width="11" height="17" rx="1" fill="#c9ced2"/>`;
  for (const [x, y] of VIAS) s += dot(x, y, 5.6, '#b9c0c4') + dot(x, y, 2.8, HOLE);
  /* 周りの部品の影。光は左の奥の上から */
  const disc = Array.from({ length: 30 }, (_, i): Pt => {
    const a = (i * Math.PI) / 15,
      z = DISC.z + DISC.r * Math.sin(a);
    return [DISC.x + DISC.r * Math.cos(a) + z * 0.385, DISC.y - z * 0.577];
  });
  s +=
    `<g fill="${SHADE}" stroke="${SHADE}" opacity="${SHADE_O}"><path d="M${PINS[0] - 4} ${IC_Y - 14}H${PINS[6] + 20}v50H${PINS[0] - 4}ZM${xy(disc).slice(1)}Z" stroke="none"/>` +
    `<path d="M${C1[0]} ${C1[1]}l18-27" stroke-width="${2 * C1R}" stroke-linecap="round"/><path d="${C2.map(([x, y]) => `M${x} ${y}l7-11`).join('')}" stroke-width="4"/></g>`;
  return s;
}

/** 周りの部品: IC・電解コンデンサ・セラミックコンデンサ */
function parts(): string {
  let s = '';
  for (const x of PINS) {
    /* 足の先は面に寝て、本体の手前で立ち上がる */
    s +=
      box(x - 3.4, IC_Y - 17, x + 3.4, IC_Y - 5, 0, 2.5, METAL) + box(x - 3.4, IC_Y - 7, x + 3.4, IC_Y, 0, 13, METAL);
  }
  s += box(PINS[0] - 11, IC_Y, PINS[6] + 11, IC_Y + 70, 4, 24, ['#3a3f45', '#23272b', '#191c1f']);
  s += wall(C1, C1R, 72, ['#4a5f9a', '#3a4d85', '#2f4072', '#26345e', '#1f2b50']);
  s += lid(C1, C1R, 72, '#c7cdd3') + lid(C1, C1R - 5, 72, '#dbe0e4');
  for (const [x, y] of C2) s += box(x - 2, y - 1, x + 2, y + 1, 2, 26, METAL) + solder(x, y, 0.75);
  const ring = (y: number, r: number) =>
    Array.from({ length: 30 }, (_, i) =>
      P(DISC.x + r * Math.cos((i * Math.PI) / 15), y, DISC.z + r * Math.sin((i * Math.PI) / 15)),
    );
  return (
    s +
    poly(ring(DISC.y + 9, DISC.r), '#8f5a1c') +
    poly(ring(DISC.y + 6, DISC.r), '#a5691f') +
    poly(ring(DISC.y + 3, DISC.r), '#a5691f') +
    poly(ring(DISC.y, DISC.r), '#d08c33') +
    poly(ring(DISC.y, DISC.r - 6), '#dc9b45')
  );
}

/** 基板と周りの部品。shadow は抵抗器の影（基板の面の座標の図形） */
export const boardSvg = (shadow: string): string =>
  `<rect x="${-OUT}" width="${VW + 2 * OUT}" height="${FH}" fill="${MASK}"/>` +
  `<g transform="${PLANE}">${plane()}<g opacity="${SHADE_O}" fill="${SHADE}" stroke="${SHADE}">${shadow}</g></g>${parts()}`;
