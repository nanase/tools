/**
 * 全体図（SVG）: 上から見た機材を、塗装した金属・布・木の質感で描く。光は左上から当て、影は右下に落とす。
 * 素材の色は配色によらず、床・ケーブル・文字の色だけを配色で変える（style.css）
 */
import { KINDS, type Kind } from './pedals';
import { COILS, MAX_PEDALS, type Pedal, PU_POS, PU_SEL, type Rack, type StageId } from './rig';
import {
  BODY,
  FIX_AT,
  GC,
  GK,
  GUARD,
  GX0,
  GY0,
  JACK,
  type Layout,
  NUT,
  PH,
  PW,
  pedalX,
  ROW,
  r1,
  SADDLE,
  type Sec,
  spline,
  TILT,
} from './rig-geo';

/** ドラッグ中のペダルと落とす所 */
export type Drag = { id: number; x: number; y: number; to: { sec: Sec; i: number; x: number; y: number } | null };
type Pt = readonly [number, number];

const EAR_PATH = 'M3 9a5 5 0 0 1 10 0v4h-2.5V9.5H13M3 9v4h2.5V9.5H3';
/** 試聴のアイコン */
const ear = (x: number, y: number) =>
  `<g class="eg-earb" transform="translate(${r1(x)} ${r1(y)})"><circle r="15"/><g transform="translate(-9 -9) scale(1.125)"><path d="${EAR_PATH}"/></g></g>`;
/** 0〜1 のつまみの値（ディレイの時間は 50〜1000 ms を 0〜1 に） */
const knobV = (p: Pedal, k: string): number =>
  k === 'time' ? (Number(p.v.time) - 0.05) / 0.95 : k === 'fb' && p.k === 'dly' ? Number(p.v.fb) / 0.9 : Number(p.v[k]);
/** つまみの線の向き（値 0〜1 → 上から時計回りの角度 [rad]） */
const knobA = (v: number): number => ((-135 + 270 * v) * Math.PI) / 180;

/** 折れ線の角を半径 rad で丸めた道 */
function route(p: readonly Pt[], rad: number): string {
  let d = `M${r1(p[0][0])} ${r1(p[0][1])}`;
  for (let i = 1; i < p.length - 1; i++) {
    const [ax, ay] = p[i - 1],
      [bx, by] = p[i],
      [cx, cy] = p[i + 1],
      la = Math.hypot(ax - bx, ay - by),
      lc = Math.hypot(cx - bx, cy - by),
      r = Math.min(rad, la / 2, lc / 2),
      a = r / la,
      c = r / lc;
    d += `L${r1(bx + (ax - bx) * a)} ${r1(by + (ay - by) * a)}Q${r1(bx)} ${r1(by)} ${r1(bx + (cx - bx) * c)} ${r1(by + (cy - by) * c)}`;
  }
  const e = p[p.length - 1];
  return `${d}L${r1(e[0])} ${r1(e[1])}`;
}
/** 6 角形（ナット） */
const hex = (cx: number, cy: number, R: number): string =>
  `M${Array.from({ length: 6 }, (_, k) => {
    const a = (k * Math.PI) / 3 + Math.PI / 6;
    return `${r1(cx + R * Math.cos(a))} ${r1(cy + R * Math.sin(a))}`;
  }).join('L')}Z`;

const wave = (f: (u: number) => number, n = 48, w = 52): string =>
  Array.from({ length: n + 1 }, (_, i) => `${i ? 'L' : 'M'}${r1(-w / 2 + (w * i) / n)} ${r1(-f(i / n))}`).join('');
const sin = (t: number) => Math.sin(2 * Math.PI * t);
/** ペダルの働きを表す絵記号（原点が中心、幅 52・高さ 16 の線） */
const ICON: Record<Kind, string> = {
  /* 大きい振れを抑える */
  comp: 'M-26 -7H-12L-4 -3M-26 7H-12L-4 3M4 -3H26M4 3H26',
  wah: wave((u) => 14 * Math.exp(-(((u - 0.5) / 0.13) ** 2)) - 6),
  od: wave((u) => 8 * Math.tanh(1.8 * sin(2 * u))),
  ds: wave((u) => 7 * Math.max(-1, Math.min(1, 3 * sin(2 * u))), 96),
  fuzz: wave((u) => (sin(2 * u + 0.02) > 0.35 ? 8 : -4), 104),
  chorus: `${wave((u) => 6 * sin(2 * u) + 1)}${wave((u) => 6 * sin(2 * u - 0.14) - 1)}`,
  phaser: wave((u) => 6 - 13 * (Math.exp(-(((u - 0.28) / 0.06) ** 2)) + Math.exp(-(((u - 0.7) / 0.06) ** 2))), 96),
  flanger: wave((u) => 7 * Math.abs(Math.cos(5 * Math.PI * u)) ** 0.6 * 2 - 7, 104),
  trem: wave((u) => 8 * Math.abs(Math.sin(2 * Math.PI * u)) * sin(12 * u), 120),
  dly: [0, 1, 2, 3, 4].map((k) => `M${-22 + 11 * k} 8V${r1(8 - 16 * 0.68 ** k)}`).join(''),
  spring: wave((u) => 7 * sin(8 * u), 120),
  room: 'M-14 -8L-26 8M-14 -8H14L26 8H-26M-14 -8V2H14V-8M-14 2L-26 8M14 2L26 8',
};

/** 追加ボタン（＋）・試聴のアイコン（ギター・アンプ・キャビ）・列の名前 */
function marks(L: Layout, listen: StageId, menu: { sec: Sec; i: number } | null): string {
  let s = '';
  for (const sl of L.slots) {
    const on = menu && menu.sec === sl.sec && menu.i === sl.i;
    s += `<g class="eg-plus${on ? ' on' : ''}" data-slot="${sl.sec}:${sl.i}" role="button" tabindex="0" aria-label="機材を追加"><title>機材を追加</title><circle cx="${r1(sl.x)}" cy="${sl.y}" r="11"/><path d="M${r1(sl.x - 5)} ${sl.y}H${r1(sl.x + 5)}M${r1(sl.x)} ${sl.y - 5}V${sl.y + 5}"/></g>`;
  }
  if (listen === 'pu') s += ear(FIX_AT.pu[0] + 290, FIX_AT.pu[1] + 2);
  else if (listen === 'amp') s += ear(FIX_AT.amp[0] + 278, FIX_AT.amp[1] + 2);
  else if (listen === 'cab') s += ear(FIX_AT.cab[0] + 278, FIX_AT.cab[1] + 2);
  return s;
}

/* ---------- 素材 ---------- */
const stops = (l: readonly (readonly [number, string, number?])[]) =>
  l
    .map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a === undefined ? '' : ` stop-opacity="${a}"`}/>`)
    .join('');
const lin = (id: string, l: Parameters<typeof stops>[0], x2 = 0, y2 = 1) =>
  `<linearGradient id="egd-${id}" x2="${x2}" y2="${y2}">${stops(l)}</linearGradient>`;
const rad = (id: string, l: Parameters<typeof stops>[0], at = '') =>
  `<radialGradient id="egd-${id}" ${at}>${stops(l)}</radialGradient>`;

const guitarAt = (q: readonly [number, number]): [number, number] => [GX0 + GK * q[0], GY0 + GK * q[1]];
const BODY_D = `${spline(BODY.map(guitarAt))}Z`,
  GUARD_D = `${spline(GUARD.map(guitarAt))}Z`;

const DEFS = `<defs>${
  /* 塗装の明暗（種類の色の上に重ねる） */
  lin('paint', [
    [0, '#fff', 0.14],
    [0.45, '#fff', 0],
    [1, '#000', 0.24],
  ])
}${lin(
  'rim',
  [
    [0, '#fff', 0.16],
    [0.3, '#000', 0.18],
    [1, '#000', 0.5],
  ],
  0.5,
)}${lin(
  'steel',
  [
    [0, '#d7dbdd'],
    [0.5, '#9aa1a6'],
    [1, '#5c6368'],
  ],
  0.7,
)}${rad(
  'dome',
  [
    [0, '#eef0f0'],
    [0.5, '#aeb5b9'],
    [1, '#656c71'],
  ],
  'cx=".5" cy=".5" r=".55" fx=".34" fy=".3"',
)}${lin(
  'cap',
  [
    [0, '#5a5d61'],
    [1, '#1d1f22'],
  ],
  0.5,
)}${lin(
  'ivory',
  [
    [0, '#ece2c8'],
    [1, '#ab9f82'],
  ],
  0.5,
)}${lin('rubber', [
  [0, '#3a3d40'],
  [1, '#1f2123'],
])}${lin(
  'tolex',
  [
    [0, '#8a4a3a'],
    [1, '#5c2b22'],
  ],
  0.1,
)}${lin('panel', [
  [0, '#cfc6ae'],
  [0.5, '#b9af95'],
  [1, '#9c9279'],
])}${rad(
  'burst',
  [
    [0, '#d99a45'],
    [0.42, '#c47a32'],
    [0.72, '#8c3f1d'],
    [0.92, '#43170f'],
    [1, '#2d0f0b'],
  ],
  'cx=".46" cy=".5" r=".56"',
)}${lin('board', [
  [0, '#6a4632'],
  [1, '#432a1e'],
])}${lin('maple', [
  [0, '#dcae6e'],
  [1, '#a87840'],
])}${rad(
  'cone',
  [
    [0, '#4b4640'],
    [0.28, '#2c2824'],
    [0.3, '#5a534a'],
    [0.8, '#38332d'],
    [0.86, '#191613'],
    [1, '#26221e'],
  ],
  'cx=".5" cy=".5" r=".5"',
)}<pattern id="egd-cloth" width="5" height="5" patternUnits="userSpaceOnUse"><rect width="5" height="5" fill="#9b8a66"/><path d="M0 1.2H2.5M2.5 3.7H5" stroke="#c4b189" stroke-width="1.5"/><path d="M1.2 2.5V5M3.7 0V2.5" stroke="#6d5f43" stroke-width="1.3"/></pattern><pattern id="egd-grain" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M.5 1h1M2.5 3h1" stroke="#fff" stroke-width=".7" opacity=".13"/><path d="M.5 1.8h1M2.5 3.8h1" stroke="#000" stroke-width=".7" opacity=".22"/></pattern><clipPath id="egd-cb"><path d="${BODY_D}"/></clipPath></defs>`;

/* ---------- 部品 ---------- */
/** つまみ: 黒い裾と、線の入った頭 */
function knob(cx: number, cy: number, r: number, v: number, cap = 'cap'): string {
  const a = knobA(v),
    p = (k: number) => `${r1(cx + r * k * Math.sin(a))} ${r1(cy - r * k * Math.cos(a))}`;
  return `<circle cx="${r1(cx + 1.4)}" cy="${r1(cy + 2.4)}" r="${r}" fill="#000" opacity=".32"/><circle cx="${r1(cx)}" cy="${r1(cy)}" r="${r}" fill="${cap === 'cap' ? '#17181a' : '#2a2620'}"/><circle cx="${r1(cx)}" cy="${r1(cy)}" r="${r1(r * 0.76)}" fill="url(#egd-${cap})"/><path d="M${p(0.1)}L${p(0.95)}" stroke="${cap === 'cap' ? '#fdf8ea' : '#2b2013'}" stroke-width="2.2" stroke-linecap="round"/>`;
}
const led = (cx: number, cy: number, on: boolean, r = 4.2) =>
  `<circle cx="${cx}" cy="${cy}" r="${r + 1.8}" fill="#15161a" opacity=".75"/><circle class="eg-led${on ? ' on' : ''}" cx="${cx}" cy="${cy}" r="${r}"/>${on ? `<circle cx="${cx - 1}" cy="${cy - 1}" r="${r1(r * 0.42)}" fill="#fff1dc"/>` : ''}`;
/** フットスイッチ: 座金・6 角のナット・丸い頭 */
const foot = (id: number, st: string, cx: number, cy: number, R: number, hit: number) =>
  `<g class="eg-fsw" data-fs="p${id}" role="button" aria-label="${st}"><title>${st}</title><circle class="eg-fsh" cx="${cx}" cy="${cy}" r="${hit}"/><circle cx="${cx + 2}" cy="${cy + 3.5}" r="${r1(R * 1.05)}" fill="#000" opacity=".32"/><path class="eg-nut" d="${hex(cx, cy, R)}" fill="url(#egd-steel)"/><circle cx="${cx}" cy="${cy}" r="${r1(R * 0.7)}" fill="#50565b"/><circle cx="${cx}" cy="${r1(cy - 0.6)}" r="${r1(R * 0.62)}" fill="url(#egd-dome)"/></g>`;
/** 差し込んだプラグ。dir は本体から外へ向かう向き（−1 は左、1 は右） */
const plug = (x: number, y: number, dir: -1 | 1) =>
  `<rect x="${dir < 0 ? x - 5 : x}" y="${y - 6}" width="5" height="12" rx="1.2" fill="url(#egd-steel)"/>`;
/** ケーブルと、信号の向きの矢じり [x, y, 向き [度]] */
function cable(d: string, heads: readonly (readonly [number, number, number])[]): string {
  return `<path class="eg-cbl-s" d="${d}"/><path class="eg-cbl" d="${d}"/><path class="eg-cbl-h" d="${d}"/>${heads.map((h) => arrow(...h)).join('')}`;
}
const arrow = (x: number, y: number, a: number, k = 1) =>
  `<path class="eg-arh" d="M-6 -7L7 0L-6 7L-3 0Z" transform="translate(${r1(x)} ${r1(y)}) rotate(${a}) scale(${k})"/>`;
const open = (id: StageId, nm: string, cls: string, sel: boolean) =>
  `<g class="eg-dev${cls}${sel ? ' eg-sel' : ''}" data-dev="${id}" role="button" tabindex="0" aria-label="${nm}">`;

/* ---------- ペダル ---------- */
function pedal(p: Pedal, x: number, y: number, sel: boolean, listen: boolean): string {
  const K = KINDS[p.k],
    w = PW,
    h = PH,
    cx = x + w / 2,
    st = `${K.name}のオンとスルー`;
  let s = `${open(`p${p.id}`, K.name, ` g-${K.g}${p.on ? '' : ' eg-byp'}`, sel)}<rect class="eg-hit" x="${x}" y="${y}" width="${w}" height="${h + 24}"/>`;
  s += plug(x, y + 64, -1) + plug(x + w, y + 64, 1);
  if (p.k === 'wah') {
    /* 踏み板は、踏む位置に応じて前後へ動く */
    const pos = p.v.mode === 'manual' ? Number(p.v.pedal) : 0.5,
      ty = y + 5 + (1 - pos) * 8,
      by = y + h - 32,
      out = `M${x + 17} ${y}H${x + w - 17}Q${x + w - 11} ${y} ${x + w - 10} ${y + 6}L${x + w} ${y + h - 9}Q${x + w} ${y + h} ${x + w - 9} ${y + h}H${x + 9}Q${x} ${y + h} ${x} ${y + h - 9}L${x + 10} ${y + 6}Q${x + 11} ${y} ${x + 17} ${y}Z`,
      tread = `M${x + 20} ${r1(ty)}H${x + w - 20}Q${x + w - 16} ${r1(ty)} ${x + w - 15.5} ${r1(ty + 4)}L${x + w - 9} ${by - 5}Q${x + w - 9} ${by} ${x + w - 14} ${by}H${x + 14}Q${x + 9} ${by} ${x + 9} ${by - 5}L${x + 15.5} ${r1(ty + 4)}Q${x + 16} ${r1(ty)} ${x + 20} ${r1(ty)}Z`;
    s += `<path class="eg-sh" d="${out}"/><path class="eg-pc" d="${out}"/><path d="${out}" fill="url(#egd-paint)"/><path d="${tread}" fill="#000" opacity=".35" transform="translate(2 5)"/><path d="${tread}" fill="url(#egd-steel)"/><path d="${tread}" fill="url(#egd-rubber)" transform="translate(${r1(cx * 0.06)} ${r1((ty + by) * 0.02)}) scale(.94 .96)"/>`;
    for (let i = 0; i < 9; i++) {
      const yy = ty + 9 + i * ((by - ty - 17) / 8),
        k = (yy - y) / h,
        hw = 28 + 9 * k;
      s += `<path d="M${r1(cx - hw)} ${r1(yy)}H${r1(cx + hw)}" stroke="#0d0e0f" stroke-width="3.4" stroke-linecap="round"/><path d="M${r1(cx - hw)} ${r1(yy + 1.8)}H${r1(cx + hw)}" stroke="#5a5e62" stroke-width="1" stroke-linecap="round"/>`;
    }
    s += `<path class="eg-off" d="${out}"/>${led(x + 20, y + h - 16, p.on)}${p.on ? '' : `<text class="eg-byt" x="${cx}" y="${y + h - 12}">スルー</text>`}${foot(p.id, st, x + w - 22, y + h - 16, 10, 14)}<path class="eg-ol" d="${out}"/>`;
  } else {
    const box = `x="${x}" y="${y}" width="${w}" height="${h}" rx="10"`,
      ks = K.knobs;
    s += `<rect class="eg-sh" ${box}/><rect class="eg-pc" ${box}/><rect ${box} fill="url(#egd-rim)"/><rect class="eg-pc" x="${x + 4}" y="${y + 3}" width="${w - 8}" height="${h - 9}" rx="8"/><rect x="${x + 4}" y="${y + 3}" width="${w - 8}" height="${h - 9}" rx="8" fill="url(#egd-paint)"/><path d="M${x + 5} ${y + 13}Q${x + 5} ${y + 4} ${x + 13} ${y + 4}H${x + w - 14}" class="eg-hl"/>`;
    s += `<rect class="eg-off" ${box}/>`;
    s += `<g class="eg-kn">${ks.map((d, i) => knob(x + (w / (ks.length + 1)) * (i + 1), y + 26, 11, knobV(p, d.k))).join('')}</g>`;
    s += led(cx, y + 50, p.on);
    s += p.on
      ? `<path class="eg-ic" d="${ICON[p.k]}" transform="translate(${cx} ${y + 70})"/>`
      : `<text class="eg-byt" x="${cx}" y="${y + 74}">スルー</text>`;
    s += `${foot(p.id, st, cx, y + 105, 17, 24)}<rect class="eg-ol" ${box}/>`;
  }
  s += `<text class="eg-dl${K.short.length > 6 ? ' eg-dl-s' : ''}" x="${cx}" y="${y + h + 19}">${K.short}</text>`;
  if (listen) s += ear(x + w - 2, y + 2);
  return `${s}</g>`;
}

/* ---------- ギター ---------- */
function guitar(R: Rack, sel: boolean): string {
  const [gx, gy] = FIX_AT.pu,
    k = GK,
    X = (x: number) => r1(GX0 + k * x),
    Y = (y: number) => r1(GY0 + k * y),
    xOf = (d: number) => SADDLE + (d / 0.648) * (NUT - SADDLE);
  /* 指板とヘッド。指板はボディの上へ 24 フレットの先まで重なる */
  const neck = `M${X(26)} ${Y(-3.2)}L${X(NUT)} ${Y(-2.6)}V${Y(2.6)}L${X(26)} ${Y(3.2)}Z`,
    head = `M${X(NUT)} ${Y(-2.6)}C${X(NUT + 2)} ${Y(-2.8)} ${X(NUT + 2.4)} ${Y(-5)} ${X(NUT + 5)} ${Y(-5.2)}L${X(NUT + 14)} ${Y(-4.4)}Q${X(NUT + 17)} ${Y(-3.4)} ${X(NUT + 15.6)} ${Y(0)}Q${X(NUT + 17)} ${Y(3.4)} ${X(NUT + 14)} ${Y(4.4)}L${X(NUT + 5)} ${Y(5.2)}C${X(NUT + 2.4)} ${Y(5)} ${X(NUT + 2)} ${Y(2.8)} ${X(NUT)} ${Y(2.6)}Z`;
  let s = `${open('pu', 'ギター', '', sel)}<rect class="eg-hit" x="${gx}" y="${gy}" width="300" height="170"/><g transform="rotate(${TILT} ${r1(GC[0])} ${GC[1]})">`;
  /* 影（傾けた図の中なので、右下へ落ちるよう向きを戻す） */
  s += `<g class="eg-gsh" transform="translate(2 8)"><path d="${BODY_D}"/><path d="${neck}"/><path d="${head}"/></g>`;
  /* 糸巻き */
  for (const i of [0, 1, 2])
    for (const sg of [-1, 1])
      s += `<rect x="${r1(GX0 + k * (NUT + 5.2 + i * 3.7) - 1.2)}" y="${r1(GY0 + (sg < 0 ? -k * 7.2 : k * 4.6))}" width="2.4" height="${r1(k * 2.6)}" fill="#8e959a"/><rect x="${r1(GX0 + k * (NUT + 5.2 + i * 3.7) - 3.4)}" y="${r1(GY0 + (sg < 0 ? -k * 8.6 : k * 6.8))}" width="6.8" height="5.4" rx="2.4" fill="url(#egd-steel)"/>`;
  s += `<path d="${head}" fill="url(#egd-maple)"/>`;
  /* ボディ: 木の色のぼかし塗り、上の縁の光と下の縁の陰 */
  s += `<path d="${BODY_D}" fill="url(#egd-burst)"/><g clip-path="url(#egd-cb)"><path d="${BODY_D}" fill="none" stroke="#000" stroke-width="6" opacity=".35" transform="translate(-1 -2)"/><path d="${BODY_D}" fill="none" stroke="#ffd9a0" stroke-width="3" opacity=".55" transform="translate(1.2 1.8)"/></g>`;
  s += `<path d="${GUARD_D}" fill="#000" opacity=".35" transform="translate(1 1.8)"/><path d="${GUARD_D}" fill="#d8cfb6" stroke="#5b5342" stroke-width=".8"/>`;
  s += `<path d="${neck}" fill="#000" opacity=".3" transform="translate(.6 2)"/><path d="${neck}" fill="url(#egd-board)"/>`;
  let fr = '',
    dots = '';
  for (let m = 1; m <= 22; m++) {
    const at = (n: number) => SADDLE + (NUT - SADDLE) * 2 ** (-n / 12),
      x = at(m);
    fr += `M${X(x)} ${Y(-2.6 - (0.6 * (NUT - x)) / (NUT - 26))}V${Y(2.6 + (0.6 * (NUT - x)) / (NUT - 26))}`;
    if ([3, 5, 7, 9, 12, 15, 17].includes(m))
      for (const dy of m === 12 ? [-1.6, 1.6] : [0])
        dots += `<circle cx="${X((x + at(m - 1)) / 2)}" cy="${Y(dy)}" r="1.5" fill="#e9e0c8"/>`;
  }
  s += `<path d="${fr}" stroke="#c9cdce" stroke-width="1.1" fill="none"/>${dots}<rect x="${X(NUT - 0.3)}" y="${Y(-2.6)}" width="2.6" height="${r1(5.2 * k)}" fill="#efe6cf"/>`;
  /* ピックアップ: 鳴らしているものは水色 */
  const coil = COILS[R.pu.coil],
    on = PU_SEL[R.pu.sel];
  for (const p of ['neck', 'mid', 'bridge'] as const) {
    if (R.pu.coil === 'hum' && p === 'mid') continue;
    const x = xOf(PU_POS[p]),
      w = coil.gap ? 7 : 3.2,
      h = coil.gap ? 13.4 : 12.6,
      o = on.includes(p);
    s += `<rect x="${X(x - w / 2)}" y="${r1(GY0 - (h / 2) * k + 1.5)}" width="${r1(w * k)}" height="${r1(h * k)}" rx="${coil.gap ? 2.5 : 4.6}" fill="#000" opacity=".35"/><rect class="eg-pu${o ? ' on' : ''}" x="${X(x - w / 2)}" y="${Y(-h / 2)}" width="${r1(w * k)}" height="${r1(h * k)}" rx="${coil.gap ? 2.5 : 4.6}"/>`;
    for (const c of coil.gap ? [-1.7, 1.7] : [0])
      for (let j = 0; j < 6; j++) s += `<circle cx="${X(x + c)}" cy="${Y((j - 2.5) * 1.8)}" r="1.15" fill="#dfe3e4"/>`;
  }
  /* 駒 */
  s += `<rect x="${X(-0.6)}" y="${r1(GY0 - 5.8 * k + 1.8)}" width="${r1(4.4 * k)}" height="${r1(11.6 * k)}" rx="2" fill="#000" opacity=".35"/><rect x="${X(-0.6)}" y="${Y(-5.8)}" width="${r1(4.4 * k)}" height="${r1(11.6 * k)}" rx="2" fill="url(#egd-steel)"/>`;
  for (let j = 0; j < 6; j++)
    s += `<rect x="${X(0.7 + (j % 2) * 0.4)}" y="${Y((j - 2.5) * 1.8 - 0.65)}" width="6.6" height="${r1(1.3 * k)}" rx="1" fill="#eceeee" stroke="#565c61" stroke-width=".5"/>`;
  /* 弦: 6 弦（上）が太い */
  for (let j = 0; j < 6; j++) {
    const y = j - 2.5,
      t = 1.15 - j * 0.12,
      px = NUT + 5.2 + (j < 3 ? j : 5 - j) * 3.7,
      py = y < 0 ? -3.4 : 3.4,
      d = `M${X(1.8)} ${Y(y * 1.8)}L${X(NUT)} ${Y(y * 0.86)}L${X(px)} ${Y(py)}`;
    s += `<path d="${d}" stroke="#000" stroke-width="1" opacity=".3" fill="none" transform="translate(0 1.4)"/><path d="${d}" stroke="#e3e6e6" stroke-width="${t.toFixed(2)}" fill="none"/><circle cx="${X(px)}" cy="${Y(py)}" r="2" fill="url(#egd-dome)"/>`;
  }
  /* つまみ 3 つと、セレクターのレバー（選んだ位置へ倒す） */
  s += [
    [4, 12.6, R.pu.vol],
    [10.6, 13.5, R.pu.tone],
    [17.2, 12.6, R.pu.tone],
  ]
    .map(([x, y, v]) => knob(GX0 + k * x, GY0 + k * y, 6.6, v, 'ivory'))
    .join('');
  const u = { bridge: 0, nb: 0.25, mid: 0.5, nm: 0.75, neck: 1 }[R.pu.sel];
  s += `<path d="M${X(20.6)} ${Y(9.8)}L${X(24.8)} ${Y(8.4)}" stroke="#191512" stroke-width="2.6" stroke-linecap="round"/><circle cx="${X(20.8 + 3.8 * u)}" cy="${Y(9.75 - 1.3 * u)}" r="2.7" fill="#f0e7d0" stroke="#3a3128" stroke-width=".7"/>`;
  s += `<path class="eg-ol" d="${BODY_D}"/></g>`;
  /* ジャックに差したプラグ */
  s += `<circle cx="${r1(JACK[0])}" cy="${r1(JACK[1])}" r="5.4" fill="url(#egd-steel)"/><rect x="${r1(JACK[0] - 15)}" y="${r1(JACK[1] - 4)}" width="15" height="8" rx="2" fill="url(#egd-rubber)"/>`;
  return `${s}<text class="eg-dl" x="${gx + 232}" y="${gy + 128}">ギター</text></g>`;
}

/* ---------- アンプとキャビネット ---------- */
/** 革張りの箱（四隅の金具つき） */
function shell(x: number, y: number, w: number, h: number): string {
  const at = `x="${x}" y="${y}" width="${w}" height="${h}" rx="8"`,
    c = (px: number, py: number, sx: number, sy: number) =>
      `<path d="M0 8Q0 0 8 0H15Q14 14 0 15Z" transform="translate(${px} ${py}) scale(${sx} ${sy})" fill="url(#egd-steel)"/>`;
  return `<rect class="eg-sh" ${at}/><rect ${at} fill="url(#egd-tolex)"/><rect ${at} fill="url(#egd-grain)"/>${c(x, y, 1, 1)}${c(x + w, y, -1, 1)}${c(x, y + h, 1, -1)}${c(x + w, y + h, -1, -1)}`;
}
const AMP_JACK = [44, FIX_AT.amp[1] + 38] as const;
function amp(R: Rack, sel: boolean): string {
  const [ax, ay] = FIX_AT.amp,
    a = R.amp,
    AN = { clean: 'クリーン', crunch: 'クランチ', high: 'ハイゲイン' } as const;
  let s = `${open('amp', 'アンプ', '', sel)}<rect class="eg-hit" x="${ax}" y="${ay - 8}" width="280" height="82"/>`;
  /* 取っ手 */
  s += `<path d="M${ax + 98} ${ay + 2}Q${ax + 100} ${ay - 9} ${ax + 114} ${ay - 9}H${ax + 166}Q${ax + 180} ${ay - 9} ${ax + 182} ${ay + 2}" fill="none" stroke="#4a3a30" stroke-width="7"/><path d="M${ax + 104} ${ay - 7}Q${ax + 108} ${ay - 11} ${ax + 114} ${ay - 11}H${ax + 166}" fill="none" stroke="#a08a78" stroke-width="1.6"/>`;
  s += shell(ax, ay, 280, 74);
  s += `<rect x="${ax + 10}" y="${ay + 11}" width="260" height="52" rx="4" fill="#000" opacity=".45"/><rect x="${ax + 11}" y="${ay + 13}" width="258" height="50" rx="3" fill="url(#egd-panel)"/>`;
  s += [a.gain, a.bass, a.mid, a.treble, a.master].map((v, i) => knob(ax + 62 + i * 32, ay + 38, 12, v)).join('');
  s += `<circle cx="${AMP_JACK[0]}" cy="${AMP_JACK[1]}" r="6.5" fill="url(#egd-steel)"/>`;
  s += `${led(ax + 261, ay + 22, true, 4)}<text class="eg-dl eg-pt" x="${ax + 234}" y="${ay + 40}">アンプ</text><text class="eg-dl eg-dls eg-pt" x="${ax + 234}" y="${ay + 55}">${AN[a.type]}</text>`;
  return `${s}<rect class="eg-ol" x="${ax}" y="${ay}" width="280" height="74" rx="8"/></g>`;
}
/** マイクの頭の位置（スピーカなしのときは null） */
function micAt(R: Rack): [number, number] | null {
  const [cx, cy] = FIX_AT.cab,
    c = R.cab;
  if (c.type === 'off') return null;
  const four = c.type === '4x12',
    x = four ? cx + 62 : cx + 108,
    y = four ? cy + 29 : cy + 48,
    r = four ? 17 : 34;
  return [x + (c.mic === 'edge' ? r * 0.72 : 0), y];
}
function cab(R: Rack, sel: boolean): string {
  const [cx, cy] = FIX_AT.cab,
    c = R.cab,
    four = c.type === '4x12';
  let s = `${open('cab', 'キャビネット', '', sel)}<rect class="eg-hit" x="${cx}" y="${cy}" width="280" height="106"/>${shell(cx, cy, 280, 96)}`;
  s += `<rect x="${cx + 10}" y="${cy + 9}" width="204" height="78" rx="4" fill="#120f0c"/>`;
  const spk: number[][] = four
    ? [
        [62, 29, 17],
        [162, 29, 17],
        [62, 67, 17],
        [162, 67, 17],
      ]
    : c.type === '1x12'
      ? [[108, 48, 34]]
      : [];
  s += `<rect x="${cx + 12}" y="${cy + 11}" width="200" height="75" rx="3" fill="url(#egd-cloth)" opacity="${spk.length ? 0.92 : 0.6}"/>`;
  /* 布の奥に透けるスピーカ */
  for (const [x, y, r] of spk)
    s += `<circle cx="${cx + x}" cy="${cy + y}" r="${r}" fill="url(#egd-cone)" opacity=".78"/>`;
  s += `<path d="M${cx + 12} ${cy + 15}V${cy + 11}H${cx + 212}V${cy + 15}Z" fill="#000" opacity=".35"/>`;
  if (!spk.length) s += `<text class="eg-dl eg-dls eg-nt" x="${cx + 112}" y="${cy + 53}">スピーカなし</text>`;
  s += `<text class="eg-dl eg-nt" x="${cx + 246}" y="${cy + 53}">キャビ</text>`;
  const m = micAt(R);
  if (m) {
    /* マイクはスタンドから、スピーカへ斜め上に向ける */
    const [mx, my] = m,
      tx = mx + 30,
      ty = my + 26;
    s += `<ellipse cx="${r1(mx + 20)}" cy="${cy + 104}" rx="19" ry="5" fill="#000" opacity=".3"/><ellipse cx="${r1(mx + 17)}" cy="${cy + 101}" rx="17" ry="5" fill="url(#egd-steel)"/><path d="M${r1(mx + 17)} ${cy + 101}V${r1(my + 17)}" stroke="#2c3034" stroke-width="4.4"/><path d="M${r1(mx + 16)} ${cy + 100}V${r1(my + 17)}" stroke="#a5acb0" stroke-width="1.6"/>`;
    s += `<g transform="translate(${r1(mx)} ${my}) rotate(${r1((Math.atan2(ty - my, tx - mx) * 180) / Math.PI)})"><path d="M2 5L34 7V-1L2 -3Z" fill="#000" opacity=".35"/><path d="M4 -5.6L36 -3.6V3.6L4 5.6Z" fill="url(#egd-cap)"/><rect x="3" y="-6.4" width="4" height="12.8" rx="1" fill="#8b9297"/><circle r="8" fill="url(#egd-dome)"/><path d="M-6 -4L4 6M-7 0L0 7M-3 -7L7 3M0 -8L8 0M-6 4L4 -6M-7 0L0 -7M-3 7L7 -3" stroke="#454b50" stroke-width=".7"/></g>`;
  }
  return `${s}<rect class="eg-ol" x="${cx}" y="${cy}" width="280" height="96" rx="8"/></g>`;
}

/* ---------- 出力（モニタースピーカ） ---------- */
function output(x: number, y: number, sel: boolean): string {
  const at = `x="${x + 3}" y="${y - 32}" width="44" height="66" rx="5"`;
  return `${open('out', '出力', '', sel)}<rect class="eg-hit" x="${x}" y="${y - 34}" width="50" height="96"/><rect class="eg-sh" ${at}/><rect ${at} fill="url(#egd-cap)"/><circle cx="${x + 25}" cy="${y - 19}" r="6.5" fill="#101113"/><circle cx="${x + 25}" cy="${y - 19}" r="3" fill="url(#egd-dome)"/><circle cx="${x + 25}" cy="${y + 11}" r="16" fill="#101113"/><circle cx="${x + 25}" cy="${y + 11}" r="14.4" fill="url(#egd-cone)"/><rect class="eg-ol" ${at}/><text class="eg-dl" x="${x + 25}" y="${y + 53}">出力</text></g>`;
}

/**
 * 全体図の SVG の中身。sel は選んだ段、listen は試聴している段（'out' は出力）、
 * menu は開いている足す所、drag はドラッグ中のペダルと落とす所
 */
export function rigSvg(
  R: Rack,
  L: Layout,
  sel: StageId | null,
  listen: StageId,
  menu: { sec: Sec; i: number } | null,
  drag: Drag | null,
): string {
  const preY = ROW.pre.y + 64,
    postY = ROW.post.y + 64,
    [, cy] = FIX_AT.cab;
  /* 追加ボタンがあるときは、出力を右へずらして矢じりを入れる */
  const roomy = R.post.length < MAX_PEDALS,
    ox = L.outX + (roomy ? 16 : 0);
  let s = `${DEFS}<rect class="eg-floor" width="1000" height="440" rx="6"/>`;
  /* ギターのジャックから左へ出て、アンプの前の列へ */
  const lead: [number, number][] = [
    [JACK[0] - 14, JACK[1]],
    [694, JACK[1]],
    [694, preY],
  ];
  let x = 0,
    /* 追加ボタンがない列では、ペダルのあいだに向きを出す */
    gaps = '';
  R.pre.forEach((_, i) => {
    const nx = pedalX('pre', i) + PW;
    if (i) {
      s += cable(`M${x} ${preY}H${nx}`, []);
      if (R.pre.length >= MAX_PEDALS) gaps += arrow((x + nx) / 2 + 2, preY, 180, 0.8);
    } else s += cable(route([...lead, [nx + 4, preY]], 16), [[694, 142, -90]]);
    x = pedalX('pre', i) - 4;
  });
  /* 列の左の端から下りて、アンプの前面のジャックへ */
  const down: [number, number][] = [
    [AMP_JACK[0], preY],
    [AMP_JACK[0], AMP_JACK[1] - 12],
  ];
  const toAmp = cable(route(R.pre.length ? [[x, preY], ...down] : [...lead, ...down], 24), [
    [AMP_JACK[0], 176, 90],
    ...(R.pre.length
      ? []
      : ([
          [694, 142, -90],
          [380, preY, 180],
        ] as [number, number, number][])),
  ]);
  /* アンプからキャビネットへのスピーカのケーブル */
  if (R.cab.type !== 'off') s += cable('M296 268C312 270 312 322 296 324', []);
  s += guitar(R, sel === 'pu') + cab(R, sel === 'cab') + amp(R, sel === 'amp');
  s += `${toAmp}<rect x="${AMP_JACK[0] - 4}" y="${AMP_JACK[1] - 15}" width="8" height="17" rx="2.5" fill="url(#egd-rubber)"/><circle cx="${AMP_JACK[0]}" cy="${AMP_JACK[1]}" r="4.4" fill="url(#egd-cap)"/>`;
  /* マイク（スピーカなしのときはアンプ）からマイクの後ろの列へ */
  const m = micAt(R),
    first = R.post.length ? ROW.post.x - 4 : ox + 4,
    from: [number, number][] = m
      ? [
          [m[0] + 28, m[1] + 24],
          [m[0] + 44, m[1] + 38],
          [m[0] + 48, cy + 113],
          [320, cy + 113],
          [320, postY],
        ]
      : [
          [298, 256],
          [320, 256],
          [320, postY],
        ];
  s += cable(route([...from, [first, postY]], 14), [m ? [320, 372, -90] : [320, 292, 90]]);
  R.post.forEach((_, i) => {
    x = ROW.post.x + i * 118 + PW + 4;
    const last = i === R.post.length - 1,
      to = last ? ox + 4 : x + 6;
    s += cable(`M${x} ${postY}H${to}`, []);
    if (R.post.length >= MAX_PEDALS) gaps += arrow((x + to) / 2, postY, 0, 0.8);
  });
  if (roomy) gaps += arrow(L.outX + 7, postY, 0, 0.9);
  s += output(ox, postY, sel === 'out');
  for (const p of [...R.pre, ...R.post]) {
    const a = L.at.get(p.id);
    if (a && drag?.id !== p.id) s += pedal(p, a.x, a.y, sel === `p${p.id}`, listen === `p${p.id}`);
  }
  s += `${gaps}<text class="eg-sec" x="${ROW.pre.x}" y="24">アンプの前</text><text class="eg-sec" x="${ROW.post.x}" y="248">マイクの後ろ</text>`;
  s += marks(L, listen, menu);
  if (drag) {
    const p = [...R.pre, ...R.post].find((q) => q.id === drag.id);
    if (drag.to) s += `<path class="eg-drop" d="M${r1(drag.to.x)} ${drag.to.y - 70}V${drag.to.y + 70}"/>`;
    if (p) s += `<g class="eg-drag">${pedal(p, r1(drag.x - PW / 2), r1(drag.y - PH / 2), true, false)}</g>`;
  }
  return s;
}
