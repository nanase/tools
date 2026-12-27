/**
 * 見取り図の SVG（DOM に依存しない文字列）。広場を斜め上から見たミニチュアのように描き、距離は対数の目盛り。
 * 動かない部分（mapStatic）はビルド時に出し、画角・ピント・立っている物・撮影者（mapDynamic）を操作のたびに描く。
 * 立っている物は、ピントの面の手前と奥に分かれるように、面と一緒に遠い順に並べる
 */
import { AX, AZ, HOUSES, LAMPS, PX, PZ, TREES, Z } from './plaza';
import { num } from './plot';
import { BOARDS, SKY, STRINGS } from './scene';

export interface MapIn {
  /** 方位 [°] */
  pan: number;
  /** 水平の半画角 [°] */
  hfov: number;
  /** ピントの距離・被写界深度の近い端と遠い端 [m]（Infinity は無限遠） */
  fd: number;
  near: number;
  far: number;
}

/** 図の大きさ、撮影者の位置、遠景までの半径 R、対数の目盛りの基準 r0 と遠景の距離 far [m]、縦の縮み k */
export const MAP = { w: 400, h: 214, cx: 200, cy: 204, R: 190, r0: 0.4, far: 40, k: 0.6 } as const;
const { cx: CX, cy: CY, R, far: FAR, k: K } = MAP;
const deg = Math.PI / 180;
const n1 = (x: number) => x.toFixed(1);
type P2 = [number, number];
const line = (p: P2[]) => p.map(([x, y]) => `${n1(x)} ${n1(y)}`).join('L');
const up = (p: P2[], d: number): P2[] => p.map(([x, y]) => [x, y - d]);
const rho = (r: number) => (R * Math.log(1 + Math.min(r, FAR) / MAP.r0)) / Math.log(1 + FAR / MAP.r0);
/** 方位角 a [rad]（前が 0、右が正）と水平距離 r [m] の床の点 */
const at = (a: number, r: number): P2 => [CX + rho(r) * Math.sin(a), CY - rho(r) * Math.cos(a) * K];
const xz = (x: number, z: number): P2 => at(Math.atan2(x, z), Math.hypot(x, z));
/** 床の上の線分。対数の目盛りでは曲がるので 12 等分する */
const seg = (x0: number, z0: number, x1: number, z1: number): P2[] =>
  Array.from({ length: 13 }, (_, i) => xz(x0 + ((x1 - x0) * i) / 12, z0 + ((z1 - z0) * i) / 12));

/** 天体の小さな絵 */
function planet(id: string, x: number, y: number, k = 1): string {
  const c = (r: number, f: string, dx = 0, dy = 0) =>
    `<circle cx="${n1(x + dx * k)}" cy="${n1(y + dy * k)}" r="${n1(r * k)}" fill="${f}"/>`;
  switch (id) {
    case 'moon':
      return (
        `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(11 * k)}" fill="url(#mp-mg)"/>` +
        c(5.4, '#efe9d6') +
        c(1.5, '#cfc7b0', -1.6, -1.2) +
        c(1.1, '#cfc7b0', 1.8, 0.9) +
        c(0.8, '#cfc7b0', -0.6, 2.4)
      );
    case 'venus':
      return c(3.2, '#f5e3b0') + c(2, '#fff4d2', -0.7, -0.7);
    case 'mars':
      return c(3.2, '#c9653c') + c(1.2, '#8d3f27', 0.6, 0.6) + c(0.7, '#f3e2d2', 0, -2.4);
    case 'uranus':
      return c(3.2, '#8fd6dc') + c(1.7, '#c2eff0', -0.8, -0.8);
    case 'jupiter':
      return (
        c(4.6, '#dcc3a0') +
        [-2.1, -0.2, 1.8]
          .map((d) => {
            const h = Math.sqrt(4.6 ** 2 - d * d) * k;
            return `<path d="M${n1(x - h)} ${n1(y + d * k)}H${n1(x + h)}" stroke="#a5714d" stroke-width="${n1(0.9 * k)}"/>`;
          })
          .join('') +
        c(0.9, '#b04c30', 1.6, 1.4)
      );
    default: {
      const e = (a: string) =>
        `<path d="M${n1(x - 7 * k)} ${n1(y + 1.2 * k)}A${n1(7 * k)} ${n1(2.3 * k)} -10 0 ${a} ${n1(x + 7 * k)} ${n1(y - 1.2 * k)}" fill="none" stroke="#cdb487" stroke-width="${n1(1.3 * k)}"/>`;
      return e('1') + c(3.6, '#e3cb95') + e('0');
    }
  }
}

const DEFS =
  `<defs><radialGradient id="mp-lg"><stop offset="0" stop-color="#ffd38a" stop-opacity=".95"/><stop offset=".25" stop-color="#ffb654" stop-opacity=".45"/><stop offset="1" stop-color="#ffb654" stop-opacity="0"/></radialGradient>` +
  `<radialGradient id="mp-mg"><stop offset=".35" stop-color="#f4ecd2" stop-opacity=".5"/><stop offset="1" stop-color="#f4ecd2" stop-opacity="0"/></radialGradient>` +
  `<radialGradient id="mp-tr" cx=".35" cy=".3"><stop offset="0" stop-color="#7fae5b"/><stop offset=".6" stop-color="#4c7a3b"/><stop offset="1" stop-color="#2d4f2b"/></radialGradient>` +
  `<radialGradient id="mp-gr" gradientUnits="userSpaceOnUse" cx="${CX}" cy="${CY}" r="${R}"><stop class="mp-g0" offset="0"/><stop class="mp-g1" offset=".7"/><stop class="mp-g2" offset="1"/></radialGradient>` +
  `<radialGradient id="mp-fv" gradientUnits="userSpaceOnUse" cx="${CX}" cy="${CY}" r="${R}"><stop offset="0" stop-color="#dbe6ff" stop-opacity=".36"/><stop offset="1" stop-color="#dbe6ff" stop-opacity=".12"/></radialGradient>` +
  `<linearGradient id="mp-sky" x2="0" y2="1"><stop class="mp-s0" offset="0"/><stop class="mp-s1" offset=".4"/><stop class="mp-s2" offset=".56"/><stop class="mp-s0" offset=".8"/></linearGradient>` +
  `<linearGradient id="mp-fs" x2="0" y2="1"><stop offset="0" stop-color="#ffd23c" stop-opacity=".1"/><stop offset="1" stop-color="#ffd23c" stop-opacity=".3"/></linearGradient></defs>`;

const RINGS = [0.5, 1, 2, 5, 10, 20];
/** 動かない部分: 空と天体、山並み、床、距離の環 */
export function mapStatic(): string {
  let s = `${DEFS}<rect fill="url(#mp-sky)" x="-30" y="-30" width="${MAP.w + 60}" height="${MAP.h + 60}"/>`;
  const hill: P2[] = Array.from({ length: 73 }, (_, i) => {
    const a = (-90 + i * 2.5) * deg,
      p = at(a, FAR);
    return [p[0], p[1] - 5 - 2.6 * Math.sin(2.3 * a + 0.7) - 1.6 * Math.sin(5.9 * a + 2.1)];
  });
  s += `<path class="mp-hill" d="M${line(hill)}L${CX + R} ${CY}H${CX - R}Z"/>`;
  s += `<path fill="url(#mp-gr)" d="M${CX - R} ${CY}A${R} ${n1(R * K)} 0 0 1 ${CX + R} ${CY}Z"/>`;
  /* 台の厚み */
  s += `<path class="mp-base" d="M${CX - R} ${CY}H${CX + R}V${CY + 7}H${CX - R}Z"/><path class="mp-edge" d="M${CX - R} ${CY}H${CX + R}"/>`;
  for (const r of RINGS) {
    const p = rho(r);
    s += `<path class="mp-ring" d="M${n1(CX - p)} ${CY}A${n1(p)} ${n1(p * K)} 0 0 1 ${n1(CX + p)} ${CY}"/>`;
  }
  /* 天体は方位の向きに、仰角が高いほど上に置く。名前は左半分で左、右半分で右 */
  for (const b of SKY) {
    const [x, y0] = at(b.az * deg, FAR),
      y = y0 - 12 - b.el * 1.9,
      l = b.az < 0;
    s += planet(b.id, x, y, 1.15);
    s += `<text class="mp-t" x="${n1(x + (l ? -9 : 9))}" y="${n1(y + 3.5)}"${l ? ' text-anchor="end"' : ''}>${b.name}</text>`;
  }
  return `${s}<text class="mp-t" x="${CX}" y="11" text-anchor="middle">遠景（山並み・∞）</text>`;
}

/* ---------- 立っている物: 撮影者からの距離 [m]・方位 [rad]・絵 ---------- */
type Obj = [number, number, string];
/** 物の足元の影 */
const base = (x: number, y: number, r: number) =>
  `<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="${r}" ry="${n1(r * K)}" fill="#000" fill-opacity=".35"/>`;
/** 円柱: 右側を暗くし、上の面を明るくする */
function drum(x: number, y: number, r: number, h: number, c: string): string {
  const ry = n1(r * K),
    t = n1(y - h),
    end = `A${r} ${ry} 0 0 0 ${n1(x + r)} ${n1(y)}V${t}Z"/>`,
    lid = `<ellipse cx="${n1(x)}" cy="${t}" rx="${r}" ry="${ry}"`;
  return (
    `<path fill="${c}" d="M${n1(x - r)} ${t}V${n1(y)}${end}` +
    `<path fill="#000" fill-opacity=".28" d="M${n1(x + r * 0.25)} ${t}V${n1(y + r * K * 0.95)}${end}` +
    `${lid} fill="${c}"/>${lid} fill="#fff" fill-opacity=".25"/>`
  );
}
/** 店の壁と屋根の色（plaza.ts の HOUSES の順） */
const SHOP = [
  ['#8fa9ab', '#6b5148'],
  ['#cda06b', '#8a4a38'],
  ['#c7c1b0', '#4d5661'],
  ['#c77a5b', '#50545c'],
  ['#d6c79b', '#8f4b39'],
  ['#86a3ad', '#525a66'],
];
function houses(): Obj[] {
  return HOUSES.map(([x, x1, tall], hi) => {
    /* 左の端の店は遠景の環からはみ出すので、環の中だけを描く */
    const x0 = Math.max(x, -29),
      r = Math.hypot((x0 + x1) / 2, Z),
      H = Math.min((tall * rho(r) * 0.62) / r, 26),
      [wall, tile] = SHOP[hi];
    const f = seg(x0, Z, x1, Z);
    const back = up(seg(x0, Z + 7, x1, Z + 7), H + 8);
    let g = `<path fill="${wall}" d="M${line(f)}L${line(up(f, H).reverse())}Z"/><path fill="#000" fill-opacity=".12" d="M${line(f)}L${line(up(f, H * 0.42).reverse())}Z"/>`;
    g += `<path fill="${tile}" d="M${line(up(f, H))}L${line([...back].reverse())}Z"/><path fill="none" stroke="#fff" stroke-opacity=".28" stroke-width=".8" d="M${line(up(f, H))}"/>`;
    /* 窓の灯り */
    const wide = Math.hypot(f[12][0] - f[0][0], f[12][1] - f[0][1]),
      n = Math.max(2, Math.round(wide / 7));
    for (let i = 0; i < n; i++)
      for (let j = 0; j < 2; j++) {
        const t = ((i + 0.5) / n) * 12,
          q = Math.min(11, Math.floor(t)),
          x = f[q][0] + (f[q + 1][0] - f[q][0]) * (t - q),
          y = f[q][1] + (f[q + 1][1] - f[q][1]) * (t - q);
        const w = j ? 2.6 : 4.2;
        if ((i * 3 + j * 5 + n) % 7 !== 0)
          g += `<rect x="${n1(x - w / 2)}" y="${n1(y - H * (j ? 0.84 : 0.4))}" width="${w}" height="${n1(H * 0.27)}" fill="#ffd27a"/>`;
      }
    return [r, Math.atan2((x0 + x1) / 2, Z), g];
  });
}
function lamp(x: number, y: number): string {
  const [X, Y, T] = [x, y, y - 15.5].map(n1);
  return `<ellipse cx="${X}" cy="${Y}" rx="10" ry="6" fill="url(#mp-lg)" opacity=".7"/><path d="M${X} ${Y}v-14" stroke="#22272b" stroke-width="1.3"/><circle cx="${X}" cy="${T}" r="9" fill="url(#mp-lg)"/><circle cx="${X}" cy="${T}" r="2.1" fill="#fff3d6"/>`;
}
const tree = (x: number, y: number): string =>
  `${base(x, y, 6)}<path d="M${n1(x)} ${n1(y)}v-8" stroke="#5a3d28" stroke-width="2"/><circle cx="${n1(x)}" cy="${n1(y - 13)}" r="7" fill="url(#mp-tr)"/>`;
/** 丸い郵便ポスト */
const post = (x: number, y: number): string =>
  `${base(x, y, 5)}${drum(x, y, 3.9, 13, '#c23626')}<path fill="#d9513f" d="M${n1(x - 4.8)} ${n1(y - 13)}Q${n1(x)} ${n1(y - 20)} ${n1(x + 4.8)} ${n1(y - 13)}Q${n1(x)} ${n1(y - 10.4)} ${n1(x - 4.8)} ${n1(y - 13)}Z"/><path d="M${n1(x - 2.2)} ${n1(y - 8.6)}h4.4" stroke="#3b0d08" stroke-width="1.2"/>`;
/** 広告塔 */
const column = (x: number, y: number): string =>
  `${base(x, y, 6)}${drum(x, y, 5, 16, '#e0d3b0')}<path fill="#b8453a" d="M${n1(x - 3.6)} ${n1(y - 12)}h5v9h-5z"/><path fill="#2f7268" d="M${n1(x - 6.2)} ${n1(y - 16)}L${n1(x)} ${n1(y - 25)}L${n1(x + 6.2)} ${n1(y - 16)}Q${n1(x)} ${n1(y - 12.6)} ${n1(x - 6.2)} ${n1(y - 16)}Z"/>`;
/** 解像チャートの板。目盛りの間隔は近いほど狭いので、板も近いほど小さくして前後の板と重ねない */
function board(b: (typeof BOARDS)[number]): Obj {
  const [x, y] = xz(b.c[0], b.c[2]),
    k = 0.4 + 0.62 * (rho(b.c[2]) / R),
    w = 13 * k,
    h = 15.5 * k,
    t = y - 3.5 * k - h;
  let g = `<ellipse cx="${n1(x)}" cy="${n1(y)}" rx="${n1(4 * k)}" ry="${n1(2 * k)}" fill="#15181b"/><path d="M${n1(x)} ${n1(y)}v${n1(-4.5 * k)}" stroke="#15181b" stroke-width="1.5"/>`;
  g += `<path fill="#5d3a20" d="M${n1(x - w / 2 + 1.3)} ${n1(t - 1.1)}h${n1(w)}v${n1(h)}h${n1(-w)}Z"/><rect x="${n1(x - w / 2)}" y="${n1(t)}" width="${n1(w)}" height="${n1(h)}" fill="#a46c3e"/><rect x="${n1(x - w / 2 + 0.8)}" y="${n1(t + 0.8)}" width="${n1(w - 1.6)}" height="${n1(h - 1.6)}" fill="#faf7ee"/>`;
  const cy = t + h * 0.42,
    q = w * 0.36;
  let d = '';
  for (let i = 0; i < 8; i++) {
    const a = (i * 45 * Math.PI) / 180,
      e = a + 22.5 * deg;
    d += `M${n1(x)} ${n1(cy)}L${n1(x + q * Math.cos(a))} ${n1(cy + q * Math.sin(a))}L${n1(x + q * Math.cos(e))} ${n1(cy + q * Math.sin(e))}Z`;
  }
  g += `<path fill="#22272b" d="${d}"/><path d="M${n1(x - 1.8 * k)} ${n1(t + h * 0.86)}h${n1(3.6 * k)}" stroke="#22272b" stroke-width="${n1(1.4 * k)}"/>`;
  return [Math.hypot(b.c[0], b.c[2]) + 0.01, Math.atan2(b.c[0], b.c[2]), g];
}
/** 支柱の間に張った遠と中の電飾 */
function strings(): Obj[] {
  return STRINGS.slice(0, 2).map((S) => {
    const r = S[0].c[2],
      px = 9 / S[0].c[1];
    let g = '';
    const p = S.map((b) => {
      const [x, y] = xz(b.c[0], b.c[2]);
      return [x, y - b.c[1] * px * 1.9] as P2;
    });
    for (const e of [0, S.length - 1]) {
      const [x, y] = xz(S[e].c[0], r);
      g += `<path d="M${n1(x)} ${n1(y)}L${n1(p[e][0])} ${n1(p[e][1] - 1)}" stroke="#2a2f33" stroke-width="1.1"/>`;
    }
    g += `<path d="M${line(p)}" fill="none" stroke="#2a2f33" stroke-width=".8"/>`;
    S.forEach((b, i) => {
      const mx = Math.max(...b.e),
        c = b.e.map((v) => Math.round(150 + (105 * v) / mx));
      g += `<circle cx="${n1(p[i][0])}" cy="${n1(p[i][1])}" r="1.5" fill="rgb(${c.join(' ')})"/>`;
    });
    return [r, 0, g];
  });
}
/** 手前のテーブルと 7 つのろうそく */
function table(): Obj {
  const S = STRINGS[2],
    p = S.map((b) => xz(b.c[0], b.c[2])),
    a = p[0],
    b = p[p.length - 1];
  let g = `<path fill="#7a5130" d="M${n1(a[0] - 2)} ${n1(a[1] - 6)}L${n1(b[0] + 3)} ${n1(b[1] - 6)}V${n1(b[1] - 2)}L${n1(a[0] - 2)} ${n1(a[1] - 2)}Z"/><path fill="#b07a48" d="M${n1(a[0] - 2)} ${n1(a[1] - 6)}l2 -3.4L${n1(b[0] + 5)} ${n1(b[1] - 9.4)}l-2 3.4Z"/>`;
  for (const q of p) g += `<circle cx="${n1(q[0] + 1)}" cy="${n1(q[1] - 9)}" r="1.3" fill="#ffe6b0"/>`;
  return [0.86, 0, g];
}
const spot = (x: number, z: number, art: (x: number, y: number) => string): Obj => [
  Math.hypot(x, z),
  Math.atan2(x, z),
  art(...xz(x, z)),
];
/** 立っている物（遠い順） */
const OBJS: Obj[] = [
  ...houses(),
  ...LAMPS.filter(([, z]) => z < FAR).map(([x, z]) => spot(x, z, lamp)),
  ...TREES.filter(([, z]) => z < 30).map(([x, z]) => spot(x, z, tree)),
  spot(PX, PZ, post),
  spot(AX, AZ, column),
  ...BOARDS.map(board),
  ...strings(),
  table(),
].sort((p, q) => q[0] - p[0]);

/** 向きの前後の距離 d の面（床の上の線）を、画角の中で折れ線にする */
const plane = (m: MapIn, d: number): P2[] =>
  Array.from({ length: 25 }, (_, i) => {
    const a = m.hfov * deg * (i / 12 - 1);
    return at(m.pan * deg + a, Number.isFinite(d) ? d / Math.cos(a) : FAR);
  });
/** 三脚に載せたカメラを後ろの上から。レンズは向いている方位へ伸びる */
function camera(pan: number): string {
  const y = CY - 9,
    dx = Math.sin(pan * deg),
    dy = -Math.cos(pan * deg) * K;
  const tube = (a: number, b: number, c: string) =>
    `<path d="M${n1(CX + dx * a)} ${n1(y - 3 + dy * a)}L${n1(CX + dx * b)} ${n1(y - 3 + dy * b)}" stroke="${c}" stroke-width="7.6"/>`;
  let s = `<path d="M${CX - 6} ${CY}L${CX} ${y}L${CX + 6} ${CY}M${CX} ${y}V${CY + 2}" fill="none" stroke="#15181b" stroke-width="1.7" stroke-linecap="round"/>`;
  s += tube(0, 11.5, '#20252a') + tube(6.5, 8.5, '#7d8790');
  return `${s}<g transform="rotate(${n1(pan * 0.35)} ${CX} ${y})"><path d="M${CX - 4} ${y - 5}l1.6 -3h4.8l1.6 3z" fill="#5d666e"/><rect x="${CX - 9}" y="${y - 5.5}" width="18" height="10.5" rx="2" fill="#454d54"/><rect x="${CX - 9}" y="${y - 5.5}" width="18" height="2.5" rx="1.2" fill="#6d777f"/><rect x="${CX - 6}" y="${y - 2.4}" width="9" height="5.8" rx=".8" fill="#8cc4e0"/><circle cx="${CX + 6.2}" cy="${y}" r="1.2" fill="#c8ced2"/></g>`;
}

const art = (o: Obj[]): string => o.map(([, , g]) => g).join('');
/** 動く部分: 画角・被写界深度・ピントの面・立っている物・撮影者。m がないとき（ビルド時）は物と撮影者だけ */
export function mapDynamic(m?: MapIn): string {
  let s = '';
  if (m) {
    const edge = plane(m, Infinity),
      lo = plane(m, m.fd),
      pane = `d="M${line(lo)}L${line(up(lo, 24).reverse())}Z"/>`,
      /* ピントが店より遠いときも、面を店の手前に出す */
      fd = Math.min(m.fd, Z - 1),
      /* 面は向きに垂直なので、方位ごとに距離が違う。画角の外は端の距離で比べる */
      behind = ([r, a]: Obj) => {
        const w = m.hfov * deg;
        return r * Math.cos(Math.max(-w, Math.min(w, a - m.pan * deg))) > fd;
      };
    s =
      `<path fill="url(#mp-fv)" d="M${CX} ${CY}L${line(edge)}Z"/>` +
      `<path class="mp-dof" d="M${line(plane(m, m.near))}L${line(plane(m, m.far).reverse())}Z"/>` +
      `<path class="mp-fov" d="M${line([edge[0], [CX, CY], edge[24]])}"/>` +
      `${art(OBJS.filter(behind))}<path fill="url(#mp-fs)" ${pane}<path class="mp-pane" ${pane}<path class="mp-fp" d="M${line(lo)}"/>${art(OBJS.filter((o) => !behind(o)))}`;
  } else s = art(OBJS);
  s += camera(m?.pan ?? 0);
  /* 距離の数字は物に隠れないように最後に描く */
  for (const r of RINGS) s += `<text class="mp-t" x="${n1(CX - rho(r) + 2)}" y="${CY - 3}">${r}</text>`;
  return `${s}<text class="mp-t" x="${CX + R - 4}" y="${CY - 3}" text-anchor="end">m</text>`;
}

/** 見取り図の読み上げ */
export const mapLabel = (m: MapIn): string =>
  `斜め上から見た見取り図。撮影者は手前の中央で、方位 ${num(m.pan)}°、水平の画角 ${num(2 * m.hfov)}°。` +
  `ピントは ${Number.isFinite(m.fd) ? `${num(m.fd)} m` : '無限遠'}、被写界深度は ${num(m.near)} m から ${Number.isFinite(m.far) ? `${num(m.far)} m` : '無限遠'} まで。` +
  `空に ${SKY.map((b) => `${b.name}（方位 ${num(b.az)}°・仰角 ${b.el}°）`).join('、')}`;
